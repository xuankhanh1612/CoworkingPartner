import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveQueue, hasGeneratedName, hasProjectChanges } from './projectSync.ts';
import { buildProject } from './projectsDb.ts';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('schedule collapses bursts and writes never overlap', async () => {
  let running = 0;
  let peak = 0;
  let saves = 0;
  const queue = createSaveQueue(async () => {
    peak = Math.max(peak, ++running);
    await wait(20);
    running--;
    saves++;
  }, 5);
  queue.schedule();
  queue.schedule();
  await wait(10); // first save is now in flight
  queue.schedule();
  await wait(10); // second one is due while the first may still run
  await queue.run(async () => {
    peak = Math.max(peak, ++running);
    running--;
  });
  assert.equal(saves, 2);
  assert.equal(peak, 1);
});

test('flush saves pending work at once, cancel drops it, failures do not block', async () => {
  let saves = 0;
  const queue = createSaveQueue(async () => {
    saves++;
    throw new Error('storage blocked');
  }, 10_000);
  queue.schedule();
  await queue.flush();
  assert.equal(saves, 1);
  await queue.flush();
  assert.equal(saves, 1, 'nothing pending');
  queue.schedule();
  queue.cancel();
  await queue.flush();
  assert.equal(saves, 1);
  assert.equal(await queue.run(async () => 'ok'), 'ok');
});

test('change detection ignores the clock but sees chat, pins and edits', () => {
  const row = buildProject({ ownerId: 'o', cocreator: { prompt: 'Poster' } });
  const session = { durationSec: 90, pins: [], transcript: [] };
  assert.equal(hasProjectChanges(row, row.cocreator, null), false);
  assert.equal(hasProjectChanges(row, row.cocreator, session), false);
  assert.equal(hasProjectChanges(row, { ...row.cocreator, prompt: 'Poster 2' }, null), true);
  const transcript = [{ id: 1, speaker: 'you' as const, text: 'hi', timestampSec: 1 }];
  assert.equal(hasProjectChanges(row, row.cocreator, { ...session, transcript }), true);
  const markers = [{ id: 'm', timestampSec: 5 }];
  assert.equal(hasProjectChanges(row, row.cocreator, { ...session, markers: [] }), false);
  assert.equal(hasProjectChanges(row, row.cocreator, { ...session, markers }), true);
  assert.equal(hasGeneratedName(row), true);
  assert.equal(hasGeneratedName({ ...row, name: 'Mine' }), false);
});
