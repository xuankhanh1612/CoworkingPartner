/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { appendCaption, createCaptionState, getFullTranscript } from './captions.js';
import { dropLatestUserRow, dropLatestUserTurns } from './chatCorrection.ts';
import { stripEcho } from './echoGuard.ts';
import { buildGreetingLine, buildPartnerSystemPrompt, freeAiChatReply, parseEmotionTaggedReply } from './freeAi.ts';
import { generateGeminiText, GeminiRestError } from './geminiRest.ts';
import { buildRepeatQuestion, isHesitation, judgeHearing, looksUnfinished, readConfidence } from './hearing.ts';
import { buildChatPrompt, clipMiddle, encodeForUrl, MAX_FREE_AI_URL, urlLength } from './promptBudget.ts';
import { stripEmoji, toSpokenText } from './spokenText.ts';
import { createUtteranceAssembler, PAUSE_MS, UNFINISHED_PAUSE_MS, type Utterance } from './utterance.ts';

const LONG = 'Mình muốn nói về cổng game giáo dục, phụ huynh trả phí theo tháng. '.repeat(5).trim();
const HISTORY = Array.from({ length: 12 }, (_, i) => ({
  role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
  text: `lượt-${i} ${LONG}`,
}));
const NEWEST = 'Còn mô hình doanh thu thì giống Netflix, bạn thấy sao?';

interface Call { url: string; method: string; body: string }
async function withFetch(reply: (call: Call) => Response, run: (calls: Call[]) => Promise<void>) {
  const original = globalThis.fetch;
  const calls: Call[] = [];
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const call = { url: String(url), method: init?.method ?? 'GET', body: String(init?.body ?? '') };
    calls.push(call);
    return reply(call);
  }) as typeof fetch;
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test('history is cut oldest first and the newest message always survives', () => {
  const { prompt, fits } = buildChatPrompt({ history: HISTORY, input: NEWEST, max: 4000, measure: urlLength });
  assert.ok(fits);
  assert.ok(urlLength(prompt) <= 4000);
  assert.ok(prompt.endsWith(`User: ${NEWEST} | Assistant:`));
  assert.ok(prompt.includes('lượt-11'));
  assert.equal(prompt.includes('lượt-0 '), false);
  assert.ok(prompt.indexOf('lượt-10') < prompt.indexOf('lượt-11'), 'order is kept');
  const only = buildChatPrompt({ history: HISTORY, input: LONG, max: 100 });
  assert.deepEqual(only, { prompt: `User: ${LONG} | Assistant:`, fits: false });
});

test('clipping keeps both ends within the limit and never breaks URL encoding', () => {
  const clipped = clipMiddle(`ĐẦU ${LONG} CUỐI`, 300, urlLength);
  assert.ok(urlLength(clipped) <= 300);
  assert.match(clipped, /^ĐẦU.*\[…\].*CUỐI$/);
  assert.equal(clipMiddle('ngắn', 300), 'ngắn');
  assert.equal(encodeForUrl('a\ud83d'), 'a');
});

test('the keyless request carries the newest message, even an oversized one', async () => {
  const system = buildPartnerSystemPrompt('design', 'vi', false, `Brief: ${LONG.repeat(3)}`);
  await withFetch(() => new Response('[happy] Ừ'), async (calls) => {
    await freeAiChatReply({ system, history: HISTORY, input: NEWEST, language: 'vi' });
    assert.equal(calls[0].method, 'GET');
    assert.ok(calls[0].url.length <= MAX_FREE_AI_URL);
    assert.ok(decodeURIComponent(calls[0].url).includes(NEWEST));
    assert.ok(decodeURIComponent(calls[0].url).includes('lượt-11'));
  });
  const speech = `${LONG.repeat(6)} HẾT`;
  await withFetch(() => new Response('[happy] Ừ'), async (calls) => {
    await freeAiChatReply({ system, history: HISTORY, input: speech, language: 'vi' });
    assert.equal(calls[0].method, 'POST');
    assert.ok(JSON.parse(calls[0].body).messages[1].content.includes(speech), 'sent whole');
  });
  // The body is refused: shortened in the middle, still ending in the newest words.
  await withFetch(
    (call) => (call.method === 'POST' ? new Response('no', { status: 500 }) : new Response('[happy] Ừ')),
    async (calls) => {
      await freeAiChatReply({ system, history: HISTORY, input: speech, language: 'vi' });
      const url = decodeURIComponent(calls[1].url.split('?')[0]);
      assert.ok(calls[1].url.length <= MAX_FREE_AI_URL);
      assert.ok(url.endsWith('HẾT | Assistant:'));
    },
  );
});

test('Gemini Nano answers only in languages it knows', async () => {
  const asked: string[] = [];
  const g = globalThis as Record<string, unknown>;
  g.LanguageModel = {
    availability: async () => 'available',
    create: async () => ({
      prompt: async (p: string) => { asked.push(p); return '[happy] nano'; },
      destroy() {},
    }),
  };
  try {
    await withFetch(() => new Response('[happy] Ừ'), async () => {
      const vi = await freeAiChatReply({ system: 's', history: [], input: NEWEST, language: 'vi' });
      assert.equal(vi.engine, 'pollinations');
      const en = await freeAiChatReply({ system: 's', history: HISTORY, input: 'Newest words', language: 'en' });
      assert.equal(en.engine, 'gemini-nano');
      assert.ok(asked[0].endsWith('User: Newest words | Assistant:'));
    });
  } finally {
    delete g.LanguageModel;
  }
});

test('the user key path keeps the end of a long prompt and survives other 400 errors', async () => {
  await withFetch(
    () => Response.json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }),
    async (calls) => {
      const { prompt } = buildChatPrompt({ history: HISTORY.map((t) => ({ ...t, text: t.text.repeat(3) })), input: NEWEST, max: 24_000 });
      assert.ok(prompt.length > 8000);
      await generateGeminiText({ apiKey: 'k', prompt });
      assert.ok(JSON.parse(calls[0].body).contents[0].parts[0].text.includes(NEWEST));
    },
  );
  await withFetch(
    () => Response.json({ error: { message: 'User location is not supported for the API use.' } }, { status: 400 }),
    async () => {
      await assert.rejects(
        () => generateGeminiText({ apiKey: 'k', prompt: 'x' }),
        (err: unknown) => err instanceof GeminiRestError && !err.invalidKey,
      );
    },
  );
});

test('the mode is a hint and the greeting does not pick a topic', () => {
  const prompt = buildPartnerSystemPrompt('design', 'vi', false, '');
  assert.equal(prompt.includes('Tập trung góp ý bố cục'), false);
  assert.match(prompt, /chỉ là gợi ý/);
  assert.doesNotMatch(buildGreetingLine('vi', 'design').text, /bố cục|màu sắc/);
});

test('emoji and stage directions never reach voice, captions or storage', () => {
  assert.equal(parseEmotionTaggedReply('[happy] Tuyệt quá 😊😉 bạn thử nhé 😏').text, 'Tuyệt quá bạn thử nhé');
  assert.equal(stripEmoji('Xong 👍🏽! 👨‍👩‍👧 🇻🇳 1️⃣ ☺️'), 'Xong! 1');
  assert.equal(stripEmoji('Giá 5 © 2026™, tỷ lệ 16:9 lúc 10:30'), 'Giá 5 © 2026™, tỷ lệ 16:9 lúc 10:30');
  assert.equal(stripEmoji('Hay quá :) nhé'), 'Hay quá nhé');
  assert.equal(stripEmoji('क्‍ष'), 'क्‍ष', 'joiners inside words stay');
  assert.equal(toSpokenText('[happy] *mỉm cười* Chào bạn (nháy mắt) nhé'), 'Chào bạn nhé');
  assert.equal(toSpokenText('Đây là *quan trọng* (theo mình)'), 'Đây là quan trọng (theo mình)');
  assert.equal(toSpokenText('[happy] Ừ, hay đó. | User: Vậy đổi màu nhé | Assistant: Ừ'), 'Ừ, hay đó.');
  assert.equal(toSpokenText('😊'), '');
  const spoken = toSpokenText('[happy] Bạn thử hỏi phụ huynh trước nhé 😉');
  assert.equal(stripEcho('bạn thử hỏi phụ huynh trước nhé', spoken), '');
});

test('a marked block with several lines survives until the reply is shown', () => {
  const block = '[[BRIEF]]Cổng game giáo dục\nNgười dùng: học sinh tiểu học\n- Thu phí theo tháng[[/BRIEF]]';
  assert.equal(parseEmotionTaggedReply(`[happy] Mình đề xuất thế này 😊 ${block}`).text, `Mình đề xuất thế này ${block}`);
});

test('a very long system prompt moves the conversation to a request body', async () => {
  await withFetch(() => new Response('[happy] Ừ'), async (calls) => {
    await freeAiChatReply({ system: LONG.repeat(9), history: HISTORY, input: NEWEST, language: 'vi' });
    assert.equal(calls[0].method, 'POST');
    const content = JSON.parse(calls[0].body).messages[1].content;
    assert.ok(content.includes(NEWEST) && content.includes('lượt-0 '));
  });
});

test('hearing: missing confidence is unknown, poor hearing is checked but not repeatedly', () => {
  assert.equal(readConfidence(0), undefined);
  assert.equal(readConfidence(undefined), undefined);
  assert.equal(readConfidence(0.4), 0.4);
  const judge = (text: string, confidence?: number, turnsSinceCheck = Infinity) =>
    judgeHearing({ text, confidence, language: 'vi', turnsSinceCheck });
  assert.equal(judge('mình muốn gọi vốn'), 'clear');
  assert.equal(judge('mình muốn gọi vốn', 0.9), 'clear');
  assert.equal(judge('mình muốn gọi vốn', 0.55), 'doubtful');
  assert.equal(judge('cổng ghê giao dụ', 0.3), 'ask');
  assert.equal(judge('cổng ghê giao dụ', 0.3, 1), 'doubtful');
  assert.equal(judge('đúng rồi', 0.3), 'doubtful', 'short answers are not questioned');
  assert.equal(judge('mô hình doanh thu của'), 'cut-off');
  assert.ok(isHesitation('ừm'));
  assert.equal(isHesitation('ừ'), false, '"ừ" means yes');
  assert.ok(looksUnfinished('bởi vì', 'vi'));
  assert.equal(looksUnfinished('phương án một', 'vi'), false);
  assert.match(buildRepeatQuestion('cổng ghê', 'vi')!, /“cổng ghê”/);
  assert.equal(buildRepeatQuestion('x', 'fr'), null);
});

test('phrases split by a short pause become one message', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent: Utterance[] = [];
  const u = createUtteranceAssembler((x) => sent.push(x), () => 'vi');
  u.add('mình nghĩ về doanh thu của', 0.9);
  t.mock.timers.tick(PAUSE_MS + 500);
  assert.equal(sent.length, 0, 'waits longer after an open ending');
  u.interim('cổng game');
  t.mock.timers.tick(UNFINISHED_PAUSE_MS + 100);
  assert.equal(sent.length, 0, 'waits while the user is speaking');
  u.interim('');
  u.add('cổng game giáo dục', 0.5);
  for (let i = 0; i < 9; i++) {
    u.interim('');
    t.mock.timers.tick(PAUSE_MS / 10);
  }
  assert.equal(sent.length, 0);
  t.mock.timers.tick(PAUSE_MS / 10);
  assert.deepEqual(sent, [{ text: 'mình nghĩ về doanh thu của cổng game giáo dục', confidence: 0.5 }]);
  u.add('còn nữa');
  assert.deepEqual(u.take(), { text: 'còn nữa' });
  t.mock.timers.tick(10_000);
  assert.equal(sent.length, 1, 'taken words are not sent again');
});

test('correcting the latest message removes it and the answer to it', () => {
  const turns = [
    { role: 'assistant' as const, text: 'chào' },
    { role: 'user' as const, text: 'cổng gem' },
    { role: 'user' as const, text: 'giáo dục' },
    { role: 'assistant' as const, text: 'đá quý à?' },
  ];
  assert.deepEqual(dropLatestUserTurns(turns), turns.slice(0, 1));
  assert.deepEqual(dropLatestUserTurns(turns.slice(0, 1)), turns.slice(0, 1));
  let state = createCaptionState();
  const say = (speaker: 'you' | 'gemini', text: string, nowMs: number) => {
    state = appendCaption(state, { speaker, text, nowMs, sessionStartMs: 0 });
  };
  say('gemini', 'chào', 0);
  say('you', 'cổng gem giáo dục', 3000);
  say('gemini', 'đá quý à?', 6000);
  state = dropLatestUserRow(state);
  say('you', 'cổng game giáo dục', 9000);
  assert.deepEqual(getFullTranscript(state).map((r) => r.text), ['chào', 'cổng game giáo dục']);
});
