/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBriefCommandHint } from './briefProposal.ts';
import { buildCoCreatorPartnerContext } from './coCreator.ts';
import { buildPartnerSystemPrompt, freeAiChatReply } from './freeAi.ts';
import { MAX_FREE_AI_URL } from './promptBudget.ts';

const line = 'Mình nghĩ cổng game giáo dục nên gọi vốn theo từng studio, giống mô hình Netflix hơn. ';
const history = Array.from({ length: 12 }, (_, i) => ({
  role: i % 2 ? ('assistant' as const) : ('user' as const),
  text: `H${i}M ${line}${line}`,
}));

async function sentFor(briefChars: number, refuseBody: boolean) {
  const brief = line.repeat(30).slice(0, briefChars).trim();
  const state = { mode: 'image' as const, prompt: brief, promptTouched: true };
  const system = buildPartnerSystemPrompt('design', 'vi', false, buildCoCreatorPartnerContext(state, 'vi'));
  const original = globalThis.fetch;
  const sent: Array<{ post: boolean; url: string; all: string }> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const post = init?.method === 'POST';
    sent.push({ post, url: String(url), all: decodeURIComponent(String(url)) + String(init?.body ?? '') });
    return post && refuseBody ? new Response('no', { status: 500 }) : new Response('[happy] ok');
  }) as typeof fetch;
  try {
    await freeAiChatReply({
      system,
      extraSystem: buildBriefCommandHint(state, system),
      history,
      input: 'NEWEST học phí thì sao?',
      language: 'vi',
    });
  } finally {
    globalThis.fetch = original;
  }
  return { brief, last: sent[sent.length - 1] };
}

test('the newest words and the whole brief reach the AI together, whatever their length', async () => {
  for (const size of [100, 500, 700, 1000, 2400]) {
    const { brief, last } = await sentFor(size, false);
    assert.ok(last.all.includes('NEWEST'), `newest words with a ${size}-character brief`);
    assert.ok(last.all.includes(brief), `whole brief of ${size} characters`);
  }
});

test('when a long request is refused, the brief gives way to the conversation', async () => {
  const { last } = await sentFor(2400, true);
  assert.equal(last.post, false);
  assert.ok(last.url.length <= MAX_FREE_AI_URL);
  assert.ok(last.all.includes('NEWEST'));
  assert.ok(last.all.includes('H11M'), 'the latest reply stays');
  assert.equal(last.all.includes('[[BRIEF]]'), false, 'no rewriting of a brief it cannot see');
});
