/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Device-local projects store (IndexedDB database `coworking-partner`).
//
// - One anonymous guest id (UUID) is created on first visit, read-or-create in
//   ONE readwrite transaction so StrictMode double mounts and parallel tabs
//   cannot fork two ids. It owns every work session.
// - Every work session creates exactly one project (projectId = UUID). The
//   project row carries the session recap (focus, duration, pins, sources,
//   takeaways, transcript) and its Co-Creator working state (mode, brief,
//   belief graph, clarifications, advice, refined draft, history), so a
//   project can be reopened long after its session ended.
// - The legacy localStorage history key (`coworking-cocreator-history-v1`) is
//   migrated once per device into the projects it implies (meta.migratedLocalStorage).
//
// Same shape as gamehub-backlog's src/lib/player/db.ts: helpers openDb, inTx
// (resolves on tx.oncomplete), req, and setIndexedDBFactory for tests.

import type {
  AdviceCard,
  BeliefState,
  ClarificationItem,
  CoCreatorChatTurn,
  CoCreatorHistoryEntry,
  CoCreatorMode,
  Proactiveness,
} from './coCreator.ts';
import type { Speaker, TranscriptEntry } from './captions.js';
import type { SessionMarker } from './sessionTimeline.ts';

export const PROJECTS_DB_NAME = 'coworking-partner';
export const PROJECTS_DB_VERSION = 1;

export type ProjectsStoreName = 'identity' | 'projects' | 'meta';

export const GUEST_IDENTITY_KEY = 'guest';
export const MIGRATED_LEGACY_KEY = 'migratedLocalStorage';

/** localStorage key of the pre-IndexedDB Co-Creator history (read once). */
export const LEGACY_HISTORY_STORAGE_KEY = 'coworking-cocreator-history-v1';

export const PROJECT_KINDS = ['session', 'cocreator'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export const PROJECT_STATUSES = ['active', 'ended'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface GuestIdentity {
  key: typeof GUEST_IDENTITY_KEY;
  ownerId: string;
  createdAt: string;
}

export interface ProjectPin {
  id: string;
  imageUrl: string;
  timestampSec: number;
  captions: Array<{ speaker: Speaker; text: string }>;
}

export interface ProjectSource {
  uri: string;
  title: string;
  domain: string;
  query: string;
}

export interface CoCreatorProjectState {
  mode: CoCreatorMode;
  proactiveness: Proactiveness;
  prompt: string;
  promptTouched: boolean;
  refinedPrompt: string | null;
  belief: BeliefState | null;
  clarifications: ClarificationItem[];
  activeQuestionIndex: number;
  advice: AdviceCard | null;
  history: CoCreatorHistoryEntry[];
  /** Shared live-conversation turns with Miko (kept in sync with the chat on top). */
  chat: CoCreatorChatTurn[];
}

/** Custom speaker labels; projects saved before this existed have none. */
export interface SpeakerNames {
  you?: string;
  gemini?: string;
}

export interface ProjectSession {
  focus: string;
  focusLabel: string;
  durationSec: number;
  pins: ProjectPin[];
  sources: ProjectSource[];
  takeaways: string[];
  transcript: TranscriptEntry[];
  speakerNames?: SpeakerNames;
  /** Moments the user marked. Absent in projects saved before markers existed. */
  markers?: SessionMarker[];
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  kind: ProjectKind;
  name: string;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  status: ProjectStatus;
  language: string;
  session: ProjectSession;
  cocreator: CoCreatorProjectState;
}

export interface ProjectSummary {
  id: string;
  ownerId: string;
  kind: ProjectKind;
  name: string;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  status: ProjectStatus;
  language: string;
  mode: CoCreatorMode;
  prompt: string;
  pinCount: number;
  takeawayCount: number;
  historyCount: number;
}

export interface MetaRow {
  key: string;
  at: string;
  ownerId?: string;
  count?: number;
}

let factory: IDBFactory | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;

/** Tests inject fake-indexeddb here; the browser uses the global. */
export function setIndexedDBFactory(next: IDBFactory | null): void {
  factory = next;
  dbPromise = null;
}

function idb(): IDBFactory {
  const f = factory ?? (typeof indexedDB !== 'undefined' ? indexedDB : null);
  if (!f) throw new Error('IndexedDB is not available');
  return f;
}

export function isProjectsDbAvailable(): boolean {
  try {
    return Boolean(factory ?? (typeof indexedDB !== 'undefined' ? indexedDB : null));
  } catch {
    return false;
  }
}

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = idb().open(PROJECTS_DB_NAME, PROJECTS_DB_VERSION);
    } catch (error) {
      reject(error);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('identity')) {
        db.createObjectStore('identity', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('projects')) {
        const store = db.createObjectStore('projects', { keyPath: 'id' });
        store.createIndex('by_owner', 'ownerId');
        store.createIndex('by_owner_updated', ['ownerId', 'updatedAt']);
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgrading the schema: let it, reopen on next use.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('IndexedDB open failed'));
    };
    request.onblocked = () => {
      // An old tab holds the previous version open; it will close on versionchange.
    };
  });
  return dbPromise;
}

/**
 * Run `work` inside ONE transaction and resolve with its result once the
 * transaction has committed (not merely when the last request succeeded), so
 * callers never report a write that a later abort undid.
 */
export async function inTx<T>(
  stores: ProjectsStoreName[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => T | Promise<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    let failed = false;
    tx.oncomplete = () => (failed ? undefined : resolve(result));
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    Promise.resolve()
      .then(() => work(tx))
      .then((value) => {
        result = value;
      })
      .catch((error) => {
        failed = true;
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
        reject(error);
      });
  });
}

/** Promise wrapper for a single request inside a transaction. */
export function req<T = unknown>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export function newProjectId(): string {
  const cryptoApi = typeof crypto !== 'undefined' ? crypto : null;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  // Deterministic fallback for very old engines: RFC 4122 v4 layout.
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}

/** Read the anonymous guest id, creating it on first visit. One transaction. */
export async function getOrCreateGuestIdentity(): Promise<GuestIdentity> {
  return inTx(['identity'], 'readwrite', async (tx) => {
    const store = tx.objectStore('identity');
    const existing = (await req(store.get(GUEST_IDENTITY_KEY))) as GuestIdentity | undefined;
    if (existing?.ownerId) return existing;
    const guest: GuestIdentity = {
      key: GUEST_IDENTITY_KEY,
      ownerId: newProjectId(),
      createdAt: new Date().toISOString(),
    };
    await req(store.put(guest));
    return guest;
  });
}

export async function readGuestIdentity(): Promise<GuestIdentity | null> {
  return inTx(['identity'], 'readonly', async (tx) => {
    const row = (await req(tx.objectStore('identity').get(GUEST_IDENTITY_KEY))) as
      | GuestIdentity
      | undefined;
    return row ?? null;
  });
}

// ---------------------------------------------------------------------------
// Legacy localStorage migration
// ---------------------------------------------------------------------------

export function parseLegacyHistory(raw: string | null): CoCreatorHistoryEntry[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CoCreatorHistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        (['image', 'story', 'video', 'game-portal'] as string[]).includes(
          (item as CoCreatorHistoryEntry).mode,
        ) &&
        typeof (item as CoCreatorHistoryEntry).prompt === 'string',
    );
  } catch {
    return [];
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function defaultCocreator(entry: Partial<CoCreatorProjectState> = {}): CoCreatorProjectState {
  return {
    mode: entry.mode ?? 'image',
    proactiveness: entry.proactiveness ?? 'medium',
    prompt: entry.prompt ?? '',
    promptTouched: entry.promptTouched ?? true,
    refinedPrompt: entry.refinedPrompt ?? null,
    belief: entry.belief ?? null,
    clarifications: entry.clarifications ?? [],
    activeQuestionIndex: entry.activeQuestionIndex ?? 0,
    advice: entry.advice ?? null,
    history: entry.history ?? [],
    chat: Array.isArray(entry.chat)
      ? entry.chat
          .filter(
            (turn): turn is CoCreatorChatTurn =>
              Boolean(turn) &&
              typeof turn === 'object' &&
              (turn.role === 'user' || turn.role === 'assistant') &&
              typeof turn.text === 'string',
          )
          .slice(-24)
      : [],
  };
}

function emptySession(entry: Partial<ProjectSession> = {}): ProjectSession {
  return {
    focus: entry.focus ?? 'design',
    focusLabel: entry.focusLabel ?? '',
    durationSec: entry.durationSec ?? 0,
    pins: entry.pins ?? [],
    sources: entry.sources ?? [],
    takeaways: entry.takeaways ?? [],
    transcript: entry.transcript ?? [],
    ...(entry.speakerNames ? { speakerNames: entry.speakerNames } : null),
    ...(entry.markers ? { markers: entry.markers } : null),
  };
}

export function buildProject(entry: {
  ownerId: string;
  kind?: ProjectKind;
  name?: string;
  language?: string;
  session?: Partial<ProjectSession>;
  cocreator?: Partial<CoCreatorProjectState>;
  id?: string;
  createdAt?: string;
  endedAt?: string | null;
}): ProjectRecord {
  const now = new Date().toISOString();
  const prompt = entry.cocreator?.prompt ?? '';
  return {
    id: entry.id ?? newProjectId(),
    ownerId: entry.ownerId,
    kind: entry.kind ?? 'session',
    name: entry.name?.trim() || deriveProjectName(prompt, entry.session?.focusLabel ?? ''),
    createdAt: entry.createdAt ?? now,
    updatedAt: now,
    endedAt: entry.endedAt ?? null,
    status: entry.endedAt ? 'ended' : 'active',
    language: entry.language ?? 'en',
    session: emptySession(entry.session),
    cocreator: defaultCocreator(entry.cocreator),
  };
}

export function deriveProjectName(prompt: string, fallback = ''): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (clean) return clean.length > 64 ? `${clean.slice(0, 61)}…` : clean;
  return fallback.trim() || 'Untitled project';
}

/**
 * One-time move of the pre-IndexedDB Co-Creator history into projects.
 * localStorage is left untouched so a rollback still finds it. Each legacy
 * history entry becomes (or joins) a project; a single marker in `meta`
 * guards against re-importing.
 */
export async function migrateLegacyHistory(
  ownerId: string,
  storage: Storage | null = safeLocalStorage(),
): Promise<{ migrated: number }> {
  return inTx(['meta', 'projects'], 'readwrite', async (tx) => {
    const meta = tx.objectStore('meta');
    const marker = (await req(meta.get(MIGRATED_LEGACY_KEY))) as MetaRow | undefined;
    if (marker) return { migrated: 0 };

    const entries = parseLegacyHistory(storage ? storage.getItem(LEGACY_HISTORY_STORAGE_KEY) : null);
    const projects = tx.objectStore('projects');
    const existing = (await req(projects.index('by_owner').getAll(ownerId))) as ProjectRecord[];
    const byPrompt = new Map<string, ProjectRecord>();
    for (const project of existing) {
      if (project.kind === 'cocreator') byPrompt.set(project.cocreator.prompt.trim(), project);
    }

    let migrated = 0;
    // Oldest first so createdAt ordering survives the move.
    const ordered = [...entries].reverse();
    for (const item of ordered) {
      const key = (item.prompt || '').trim();
      const current = byPrompt.get(key);
      if (current) {
        if (!current.cocreator.history.some((h) => h.id === item.id)) {
          current.cocreator.history = [...current.cocreator.history, item].slice(-40);
        }
        if (item.refinedPrompt && !current.cocreator.refinedPrompt) {
          current.cocreator.refinedPrompt = item.refinedPrompt;
        }
        if (item.advice && !current.cocreator.advice) current.cocreator.advice = item.advice;
        if (item.belief && !current.cocreator.belief) current.cocreator.belief = item.belief;
        if (item.clarifications?.length && current.cocreator.clarifications.length === 0) {
          current.cocreator.clarifications = item.clarifications;
        }
        current.cocreator.mode = item.mode;
        current.updatedAt = item.createdAt || new Date().toISOString();
        current.name = deriveProjectName(current.cocreator.prompt, current.session.focusLabel);
        await req(projects.put(current));
        byPrompt.set(key, current);
        migrated++;
        continue;
      }
      const createdAt = item.createdAt || new Date().toISOString();
      const project = buildProject({
        ownerId,
        kind: 'cocreator',
        name: deriveProjectName(item.prompt, 'Co-Creator'),
        createdAt,
        endedAt: createdAt,
        cocreator: {
          mode: item.mode,
          prompt: item.prompt,
          promptTouched: true,
          refinedPrompt: item.refinedPrompt,
          belief: item.belief,
          clarifications: item.clarifications ?? [],
          advice: item.advice,
          history: [item],
        },
      });
      project.updatedAt = createdAt;
      await req(projects.put(project));
      byPrompt.set(key, project);
      migrated++;
    }

    await req(
      meta.put({
        key: MIGRATED_LEGACY_KEY,
        at: new Date().toISOString(),
        ownerId,
        count: migrated,
      } satisfies MetaRow),
    );
    return { migrated };
  });
}

// ---------------------------------------------------------------------------
// Project CRUD
// ---------------------------------------------------------------------------

export async function createProject(project: ProjectRecord): Promise<ProjectRecord> {
  await inTx(['projects'], 'readwrite', async (tx) => {
    await req(tx.objectStore('projects').put(project));
  });
  return project;
}

export async function getProject(id: string): Promise<ProjectRecord | null> {
  return inTx(['projects'], 'readonly', async (tx) => {
    const row = (await req(tx.objectStore('projects').get(id))) as ProjectRecord | undefined;
    return row ?? null;
  });
}

export async function saveProject(project: ProjectRecord): Promise<ProjectRecord> {
  const next: ProjectRecord = {
    ...project,
    updatedAt: new Date().toISOString(),
    status: project.endedAt ? 'ended' : project.status,
  };
  await inTx(['projects'], 'readwrite', async (tx) => {
    await req(tx.objectStore('projects').put(next));
  });
  return next;
}

export async function patchProject(
  id: string,
  patch: Partial<Pick<ProjectRecord, 'kind' | 'name' | 'endedAt' | 'status' | 'language'>> & {
    session?: Partial<ProjectSession>;
    cocreator?: Partial<CoCreatorProjectState>;
  },
): Promise<ProjectRecord | null> {
  return inTx(['projects'], 'readwrite', async (tx) => {
    const store = tx.objectStore('projects');
    const current = (await req(store.get(id))) as ProjectRecord | undefined;
    if (!current) return null;
    const next: ProjectRecord = {
      ...current,
      ...('kind' in patch && patch.kind ? { kind: patch.kind } : null),
      ...('name' in patch && patch.name !== undefined ? { name: patch.name } : null),
      ...('language' in patch && patch.language !== undefined ? { language: patch.language } : null),
      ...('endedAt' in patch ? { endedAt: patch.endedAt ?? null } : null),
      ...('status' in patch && patch.status ? { status: patch.status } : null),
      session: { ...current.session, ...(patch.session ?? {}) },
      cocreator: { ...current.cocreator, ...(patch.cocreator ?? {}) },
      updatedAt: new Date().toISOString(),
    };
    await req(store.put(next));
    return next;
  });
}

export async function deleteProject(id: string): Promise<void> {
  await inTx(['projects'], 'readwrite', async (tx) => {
    await req(tx.objectStore('projects').delete(id));
  });
}

export async function renameProject(id: string, name: string): Promise<ProjectRecord | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  return patchProject(id, { name: trimmed.slice(0, 80) });
}

export async function listProjects(ownerId: string): Promise<ProjectSummary[]> {
  const rows = await inTx(['projects'], 'readonly', async (tx) => {
    return (await req(tx.objectStore('projects').index('by_owner').getAll(ownerId))) as ProjectRecord[];
  });
  return rows
    .map((row) => ({
      id: row.id,
      ownerId: row.ownerId,
      kind: row.kind,
      name: row.name,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      endedAt: row.endedAt,
      status: row.status,
      language: row.language,
      mode: row.cocreator.mode,
      prompt: row.cocreator.prompt,
      pinCount: row.session.pins.length,
      takeawayCount: row.session.takeaways.length,
      historyCount: row.cocreator.history.length,
    }))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

