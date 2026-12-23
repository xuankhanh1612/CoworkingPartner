/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import {
  LEGACY_HISTORY_STORAGE_KEY,
  MIGRATED_LEGACY_KEY,
  buildProject,
  createProject,
  deleteProject,
  getOrCreateGuestIdentity,
  getProject,
  inTx,
  listProjects,
  migrateLegacyHistory,
  patchProject,
  renameProject,
  req,
  setIndexedDBFactory,
} from './projectsDb.ts';

// fake-indexeddb needs a global key range for compound indexes in some paths.
(globalThis as unknown as { IDBKeyRange?: typeof IDBKeyRange }).IDBKeyRange ??= IDBKeyRange;

let currentFactory: globalThis.IDBFactory;

function resetDb(): void {
  // A fresh in-memory factory per test keeps every case isolated.
  currentFactory = new IDBFactory() as unknown as globalThis.IDBFactory;
  setIndexedDBFactory(currentFactory);
}

/** Drop the cached connection but keep the data: a reopened tab. */
function reopenDb(): void {
  setIndexedDBFactory(currentFactory);
}

function fakeStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(seed));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
  } as Storage;
}

test('guest identity is created once and survives parallel reads', async () => {
  resetDb();
  const [a, b, c] = await Promise.all([
    getOrCreateGuestIdentity(),
    getOrCreateGuestIdentity(),
    getOrCreateGuestIdentity(),
  ]);
  assert.equal(a.ownerId, b.ownerId);
  assert.equal(b.ownerId, c.ownerId);
  assert.match(a.ownerId, /^[0-9a-f-]{36}$/);
  const later = await getOrCreateGuestIdentity();
  assert.equal(later.ownerId, a.ownerId);
  assert.equal(later.createdAt, a.createdAt);
});

test('each project is stored under the guest owner id and supports list, rename, delete', async () => {
  resetDb();
  const guest = await getOrCreateGuestIdentity();
  const project = buildProject({
    ownerId: guest.ownerId,
    kind: 'session',
    language: 'vi',
    session: { focus: 'design', focusLabel: 'Thiết kế' },
    cocreator: { mode: 'image', prompt: 'Poster ra mắt studio', promptTouched: true },
  });
  assert.match(project.id, /^[0-9a-f-]{36}$/);
  assert.equal(project.name, 'Poster ra mắt studio');

  await createProject(project);
  const listed = await listProjects(guest.ownerId);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, project.id);
  assert.equal(listed[0].status, 'active');

  await renameProject(project.id, '  Poster v2  ');
  assert.equal((await getProject(project.id))?.name, 'Poster v2');
  assert.equal(await renameProject(project.id, '   '), null);

  await deleteProject(project.id);
  assert.equal(await getProject(project.id), null);
  assert.equal((await listProjects(guest.ownerId)).length, 0);
});

test('ending a session keeps its recap and Co-Creator state resumable', async () => {
  resetDb();
  const guest = await getOrCreateGuestIdentity();
  const project = buildProject({ ownerId: guest.ownerId, kind: 'session', language: 'en' });
  await createProject(project);

  const pin = {
    id: 'pin-1',
    imageUrl: 'data:image/jpeg;base64,AAAA',
    timestampSec: 252,
    captions: [{ speaker: 'gemini' as const, text: 'Drop the title to 500.' }],
  };
  const belief = {
    entities: [{ id: 'subject', name: 'Core Subject', kind: 'subject' as const, attributes: [] }],
    relationships: [],
    summary: 'summary',
  };
  const endedAt = new Date().toISOString();
  const ended = await patchProject(project.id, {
    endedAt,
    status: 'ended',
    session: {
      durationSec: 840,
      pins: [pin],
      takeaways: ['Keep the primary dark button on the recommended tier.'],
      transcript: [{ id: 1, speaker: 'gemini', text: 'Hello', timestampSec: 1 }],
      sources: [],
    },
    cocreator: {
      mode: 'story',
      prompt: 'Three-act launch script',
      promptTouched: true,
      belief,
      clarifications: [{ id: 'q1', question: 'Tone?', options: ['Warm', 'Cool'], answer: 'Warm' }],
      advice: {
        title: 'Advice',
        summary: 'Summary',
        recommendations: ['One'],
        risks: [],
        nextSteps: ['Ship'],
        engine: 'local',
        generatedAt: endedAt,
      },
      refinedPrompt: 'Refined brief',
      chat: [
        { role: 'user' as const, text: 'Does the pricing card hierarchy feel off?' },
        { role: 'assistant' as const, text: 'Drop the title to 500 and keep the price at 600.' },
      ],
    },
  });

  assert.ok(ended);
  assert.equal(ended?.status, 'ended');
  assert.equal(ended?.endedAt, endedAt);

  // Simulate closing the tab and reopening: a fresh connection, same data.
  reopenDb();
  const reopened = await getProject(project.id);
  assert.equal(reopened?.session.pins.length, 1);
  assert.equal(reopened?.session.takeaways[0], 'Keep the primary dark button on the recommended tier.');
  assert.equal(reopened?.cocreator.mode, 'story');
  assert.equal(reopened?.cocreator.advice?.title, 'Advice');
  assert.equal(reopened?.cocreator.clarifications[0].answer, 'Warm');
  assert.equal(reopened?.cocreator.refinedPrompt, 'Refined brief');
  assert.equal(reopened?.cocreator.chat.length, 2);
  assert.equal(reopened?.cocreator.chat[0].role, 'user');
  assert.match(reopened?.cocreator.chat[1].text ?? '', /Drop the title/);

  const summary = (await listProjects(guest.ownerId))[0];
  assert.equal(summary.pinCount, 1);
  assert.equal(summary.takeawayCount, 1);
  assert.equal(summary.status, 'ended');
});

test('legacy Co-Creator localStorage history migrates once into projects', async () => {
  resetDb();
  const guest = await getOrCreateGuestIdentity();
  const belief = { entities: [], relationships: [], summary: 'legacy' };
  const legacy = [
    {
      id: 'cc-2',
      createdAt: '2026-12-18T10:05:00.000Z',
      mode: 'video',
      prompt: 'Storyboard for launch',
      refinedPrompt: 'Refined storyboard',
      belief,
      clarifications: [],
      advice: null,
    },
    {
      id: 'cc-1',
      createdAt: '2026-12-17T09:00:00.000Z',
      mode: 'image',
      prompt: 'Launch poster',
      refinedPrompt: null,
      belief,
      clarifications: [],
      advice: null,
    },
    {
      id: 'cc-3',
      createdAt: '2026-12-18T10:06:00.000Z',
      mode: 'video',
      prompt: 'Storyboard for launch',
      refinedPrompt: null,
      belief,
      clarifications: [],
      advice: null,
    },
    { id: 'bad', createdAt: 'x', mode: 'nope', prompt: 'ignored' },
  ];
  const storage = fakeStorage({ [LEGACY_HISTORY_STORAGE_KEY]: JSON.stringify(legacy) });

  const first = await migrateLegacyHistory(guest.ownerId, storage);
  assert.equal(first.migrated, 3);

  const projects = await listProjects(guest.ownerId);
  assert.equal(projects.length, 2);
  assert.ok(projects.every((p) => p.kind === 'cocreator'));
  const storyboard = projects.find((p) => p.prompt === 'Storyboard for launch');
  assert.ok(storyboard);
  assert.equal(storyboard?.historyCount, 2);
  const poster = projects.find((p) => p.prompt === 'Launch poster');
  assert.equal(poster?.mode, 'image');

  // localStorage is left untouched for rollback.
  assert.ok(storage.getItem(LEGACY_HISTORY_STORAGE_KEY));

  // Second run is a no-op thanks to meta.migratedLocalStorage.
  const second = await migrateLegacyHistory(guest.ownerId, storage);
  assert.equal(second.migrated, 0);
  assert.equal((await listProjects(guest.ownerId)).length, 2);
  const marker = await inTx(['meta'], 'readonly', (tx) =>
    req(tx.objectStore('meta').get(MIGRATED_LEGACY_KEY)),
  );
  assert.equal((marker as { key: string } | undefined)?.key, MIGRATED_LEGACY_KEY);
});

test('speaker names and an edited transcript survive in the project', async () => {
  resetDb();
  const project = buildProject({ ownerId: 'names-owner' });
  assert.equal('speakerNames' in project.session, false);
  await createProject(project);
  const transcript = [{ id: 1, speaker: 'you' as const, text: 'sửa', timestampSec: 3 }];
  await patchProject(project.id, { session: { transcript } });
  await patchProject(project.id, { session: { speakerNames: { you: 'Lan' } } });
  const stored = await getProject(project.id);
  assert.deepEqual(stored?.session.transcript, transcript);
  assert.deepEqual(stored?.session.speakerNames, { you: 'Lan' });
});
