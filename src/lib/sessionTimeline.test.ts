import test from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import {
  buildTimeline,
  createMarker,
  findLineAt,
  readMarkers,
  transcriptLineId,
} from './sessionTimeline.ts';
import {
  buildProject,
  createProject,
  getProject,
  patchProject,
  setIndexedDBFactory,
} from './projectsDb.ts';

const transcript = [
  { id: 1, speaker: 'gemini' as const, text: 'Hi', timestampSec: 2 },
  { id: 2, speaker: 'you' as const, text: 'Look', timestampSec: 10 },
  { id: 5, speaker: 'gemini' as const, text: 'Nice', timestampSec: 14 },
];

test('findLineAt picks the line being said, even after lines were removed', () => {
  assert.equal(findLineAt(transcript, 12)?.id, 2);
  assert.equal(findLineAt(transcript, 14)?.id, 5);
  assert.equal(findLineAt(transcript, 0)?.id, 1, 'before the first line');
  assert.equal(findLineAt(transcript.filter((l) => l.id !== 2), 12)?.id, 1);
  assert.equal(findLineAt([], 12), null);
  assert.equal(transcriptLineId(transcript[2]), 'transcript-line-5');
});

test('buildTimeline orders events, numbers them per kind and keeps them on the track', () => {
  const { durationSec, events } = buildTimeline({
    durationSec: 15,
    transcript,
    pins: [{ id: 'p', timestampSec: 20 }],
    markers: [
      { id: 'b', timestampSec: 11, label: '  key point ' },
      { id: 'a', timestampSec: 3 },
    ],
  });
  assert.equal(durationSec, 20, 'stretched to the last event');
  assert.deepEqual(
    events.map((e) => [e.key, e.index, e.line?.id]),
    [
      ['line-1', 1, 1],
      ['marker-a', 1, 1],
      ['line-2', 1, 2],
      ['marker-b', 2, 2],
      ['line-5', 2, 5],
      ['pin-p', 1, 5],
    ],
  );
  assert.equal(events[3].label, 'key point');
  assert.equal(events.at(-1)?.percent, 100);
  const empty = buildTimeline({ durationSec: 0, transcript: [], pins: [], markers: [] });
  assert.deepEqual(empty, { durationSec: 0, events: [] });
  const zero = buildTimeline({
    durationSec: 0,
    transcript: [],
    pins: [],
    markers: [{ id: 'z', timestampSec: 0 }],
  });
  assert.equal(zero.events[0].percent, 0);
  assert.equal(zero.events[0].line, null);
});

test('markers survive storage and older projects open without them', async () => {
  setIndexedDBFactory(new IDBFactory());
  const old = await createProject(buildProject({ ownerId: 'o' }));
  assert.equal('markers' in old.session, false);
  assert.deepEqual(readMarkers((await getProject(old.id))?.session.markers), []);

  const marker = createMarker(12.9);
  assert.equal(marker.timestampSec, 12);
  await patchProject(old.id, { session: { markers: [marker] } });
  assert.deepEqual(readMarkers((await getProject(old.id))?.session.markers), [marker]);
  // Recreating a deleted row must not lose them either.
  assert.deepEqual(buildProject({ ownerId: 'o', session: { markers: [marker] } }).session.markers, [marker]);
  assert.deepEqual(readMarkers([null, { id: 'x' }, marker]), [marker]);
  setIndexedDBFactory(null);
});
