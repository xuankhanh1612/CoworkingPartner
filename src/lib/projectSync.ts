/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Ordering and change detection for writes into the project row that the live
// conversation (top) and the Co-Creator panel (bottom) share.

import {
  deriveProjectName,
  type CoCreatorProjectState,
  type ProjectRecord,
  type ProjectSession,
} from './projectsDb.ts';

export interface SaveQueue {
  /** Debounced save; repeated calls collapse into one. */
  schedule: () => void;
  /** Run a pending save now and wait until every queued write has settled. */
  flush: () => Promise<void>;
  /** Drop the pending save, if any. */
  cancel: () => void;
  /** Run a task after all earlier writes, never alongside them. */
  run: <T>(task: () => Promise<T>) => Promise<T>;
}

/**
 * Every write to the bound project goes through one queue, so a debounced save
 * can never overlap creating, switching or deleting that project (overlaps used
 * to leave duplicate rows). Do not call `flush` or `run` from inside a task.
 */
export function createSaveQueue(save: () => Promise<void>, delayMs = 350): SaveQueue {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let tail: Promise<unknown> = Promise.resolve();

  const run = <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const saveNow = () => run(save).catch(() => undefined);

  return {
    run,
    cancel,
    schedule: () => {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        void saveNow();
      }, delayMs);
    },
    flush: async () => {
      if (timer !== null) {
        cancel();
        await saveNow();
        return;
      }
      await tail;
    },
  };
}

export type LiveSessionSnapshot = Pick<
  ProjectSession,
  'durationSec' | 'pins' | 'transcript' | 'markers'
>;

/** True when saving would store something new (the ticking clock alone does not count). */
export function hasProjectChanges(
  row: ProjectRecord,
  cocreator: CoCreatorProjectState,
  session: LiveSessionSnapshot | null,
): boolean {
  if (JSON.stringify(row.cocreator) !== JSON.stringify(cocreator)) return true;
  if (!session) return false;
  return (
    row.session.pins.length !== session.pins.length ||
    JSON.stringify(row.session.markers ?? []) !== JSON.stringify(session.markers ?? []) ||
    JSON.stringify(row.session.transcript) !== JSON.stringify(session.transcript)
  );
}

/** A project still carries its generated name until the user renames it. */
export function hasGeneratedName(row: ProjectRecord): boolean {
  return row.name === deriveProjectName(row.cocreator.prompt, 'Co-Creator');
}
