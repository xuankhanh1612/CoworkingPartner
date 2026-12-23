import assert from 'node:assert/strict';
import test from 'node:test';
import type { TranscriptEntry } from './captions.js';
import { generateFreeRecap } from './freeAi.ts';
import {
  fitLines,
  parseRecapItems,
  pickEvenly,
  recapWholeSession,
  splitIntoParts,
  splitLongLine,
  stripEmoji,
} from './recapParts.ts';

const manyLines = (count: number, size = 80) =>
  Array.from({ length: count }, (_, i) => `User: L${i}. ${'chữ '.repeat(size / 4)}`);

const base = { partChars: 1600, finalSystem: 'FINAL', partSystem: 'PART' };

test('parts are consecutive, bounded in number and hold every line', () => {
  assert.equal(splitIntoParts(['a', 'b'], 100).length, 1);
  assert.deepEqual(splitIntoParts([], 100), []);
  for (const count of [25, 60, 700]) {
    const lines = manyLines(count);
    const parts = splitIntoParts(lines, 1600);
    assert.ok(parts.length >= 2 && parts.length <= 4);
    assert.deepEqual(parts.flat(), lines);
  }
});

test('fitLines respects the limit and keeps both ends', () => {
  for (const count of [2, 30, 900]) {
    const text = fitLines(manyLines(count, 400), 1600);
    assert.ok(text.length <= 1600);
    assert.match(text, /L0\./);
    assert.ok(text.includes(`L${count - 1}.`));
  }
  assert.equal(fitLines(['a', 'b'], 10), 'a | b');
});

test('small helpers', () => {
  assert.deepEqual(pickEvenly([1, 2, 3, 4, 5, 6, 7], 3), [1, 4, 7]);
  assert.deepEqual(pickEvenly([1, 2], 3), [1, 2]);
  const pieces = splitLongLine('Lan', 'từ '.repeat(500));
  assert.ok(pieces.length > 2 && pieces.every((p) => p.startsWith('Lan: ') && p.length <= 510));
  assert.deepEqual(parseRecapItems('1. Một ý | - **Hai** ý\n16px grid | 1.5x scale | ok'), [
    'Một ý', 'Hai ý', '16px grid', '1.5x scale',
  ]);
});

test('a long session is read in parts, then combined, in at most five calls', async () => {
  const lines = manyLines(400);
  const calls: Array<[string, string[]]> = [];
  const items = await recapWholeSession({
    ...base,
    lines,
    ask: async (system, input) => {
      calls.push([system, input]);
      return system === 'PART' ? `ghi chú ${calls.length}` : 'Ý đầu | Ý giữa | Ý cuối';
    },
  });
  assert.deepEqual(items, ['Ý đầu', 'Ý giữa', 'Ý cuối']);
  assert.deepEqual(calls.map(([s]) => s), ['PART', 'PART', 'PART', 'PART', 'FINAL']);
  assert.deepEqual(calls.slice(0, 4).flatMap(([, l]) => l), lines);
  assert.match(calls[4][1].join(), /ghi chú 1.*ghi chú 4/);
});

test('waits once for a rate limit, then stops calling and covers the rest on device', async () => {
  let calls = 0;
  const waits: number[] = [];
  const items = await recapWholeSession({
    ...base,
    lines: manyLines(400),
    wait: async (ms) => void waits.push(ms),
    ask: async () => {
      calls++;
      if (calls >= 2) throw new Error('RATE_LIMIT:12');
      return 'AI một | AI hai';
    },
  });
  assert.deepEqual(waits, [12_000]);
  assert.equal(calls, 3);
  assert.equal(items?.length, 5);
  assert.equal(items?.[0], 'AI một');
  assert.match(items![4], /L3\d\d\./, 'the last part is represented');
});

test('gives up after repeated failures or the deadline, and propagates abort', async () => {
  let calls = 0;
  const fail = async () => {
    calls++;
    throw new Error('offline');
  };
  assert.equal(await recapWholeSession({ ...base, lines: manyLines(400), ask: fail }), null);
  assert.equal(calls, 2);

  let clock = 0;
  calls = 0;
  await recapWholeSession({
    ...base,
    lines: manyLines(400),
    now: () => clock,
    ask: async () => {
      calls++;
      clock += 50_000;
      return 'ghi chú';
    },
  });
  assert.equal(calls, 2);

  const controller = new AbortController();
  await assert.rejects(
    recapWholeSession({
      ...base,
      lines: manyLines(400),
      signal: controller.signal,
      ask: async () => {
        setTimeout(() => controller.abort(new Error('stop')), 5);
        throw new Error('RATE_LIMIT:30');
      },
    }),
    /stop/,
  );
});

test('generateFreeRecap reads the whole session and falls back across all of it', async (t) => {
  const transcript: TranscriptEntry[] = Array.from({ length: 120 }, (_, i) => ({
    id: i + 1,
    speaker: i % 2 ? 'gemini' : 'you',
    text: `câu số ${i} ${'nội dung '.repeat(8)}`,
    timestampSec: i * 5,
  }));
  const prompts: string[] = [];
  let online = true;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!online) throw new Error('offline');
    prompts.push(decodeURIComponent(new URL(url).pathname));
    return new Response('Ý thứ nhất | Ý thứ hai | Ý thứ ba');
  });
  const params = { focus: 'design' as const, language: 'vi' as const, transcript, speakerNames: { you: 'Lan' } };
  assert.deepEqual(await generateFreeRecap(params), ['Ý thứ nhất', 'Ý thứ hai', 'Ý thứ ba']);
  assert.equal(prompts.length, 5);
  assert.match(prompts[0], /Lan: câu số 0 /);
  assert.match(prompts[3], /câu số 119 /);
  assert.ok(prompts.every((p) => p.length <= 1801));

  online = false;
  const local = await generateFreeRecap(params);
  assert.match(local[0], /câu số 0 .*câu số 118 /);
  assert.match(local[local.length - 1], /^Miko gợi ý: câu số 119 /);
});

test('guesses, mood remarks and emoji are dropped, real points stay', () => {
  assert.deepEqual(
    parseRecapItems(
      'Có thể người dùng đang tìm kiếm phản hồi | Cuộc trò chuyện diễn ra thân thiện | Có thể đổi nền sang xanh',
    ),
    ['Có thể đổi nền sang xanh'],
  );
  assert.deepEqual(parseRecapItems('The user might be testing | The conversation was friendly | Use 16px'), ['Use 16px']);
  assert.equal(stripEmoji('Chào 👋🏽 bạn 👨‍👩‍👧 1️⃣ số 16 ❤️ 🇻🇳!'), 'Chào bạn số 16 !');
});

test('the recap prompt is grounded in the user and never mentions the mode', async (t) => {
  const systems: string[] = [];
  const prompts: string[] = [];
  let answer = 'Lan muốn trồng cà chua';
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const parsed = new URL(url);
    systems.push(parsed.searchParams.get('system') ?? '');
    prompts.push(decodeURIComponent(parsed.pathname));
    return new Response(answer);
  });
  const entry = (id: number, speaker: 'you' | 'gemini', text: string) => ({ id, speaker, text, timestampSec: id });
  const params = {
    focus: 'design' as const,
    language: 'vi' as const,
    speakerNames: { you: 'Lan' },
    transcript: [
      entry(1, 'gemini', 'Chào bạn! Bạn đang chỉnh bố cục nào?'),
      entry(2, 'you', 'mình muốn trồng cà chua 🍅'),
      entry(3, 'gemini', '😊 Thử chậu lớn nhé!'),
    ],
  };
  assert.deepEqual(await generateFreeRecap(params), ['Lan muốn trồng cà chua']);
  assert.equal(prompts[0], '/Lan: mình muốn trồng cà chua | Miko: Thử chậu lớn nhé!');
  assert.doesNotMatch(systems[0], /design|thiết kế/i);
  assert.match(systems[0], /"Lan" là người dùng/);

  answer = 'NONE';
  assert.deepEqual(await generateFreeRecap(params), ['Phiên này chưa có nội dung rõ ràng để tổng kết.']);
  // Only guesses came back: show what was really said instead.
  answer = 'Có thể người dùng đang thử nghiệm';
  assert.deepEqual(await generateFreeRecap(params), [
    'Chủ đề đã trao đổi: mình muốn trồng cà chua',
    'Miko gợi ý: Thử chậu lớn nhé!',
  ]);
  const before = prompts.length;
  assert.match((await generateFreeRecap({ ...params, transcript: params.transcript.slice(0, 1) }))[0], /chưa có nội dung/);
  assert.equal(prompts.length, before, 'nothing said, nothing asked');
});
