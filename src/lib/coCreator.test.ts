import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CO_CREATOR_MODES,
  DEFAULT_CO_CREATOR_PROMPTS,
  GAME_PORTAL_ORDERS,
  NON_CRYPTO_RAILS,
  appendCoCreatorChatTurn,
  buildCoCreatorPartnerContext,
  buildLiveConversationContext,
  buildLocalAdvice,
  buildLocalBeliefState,
  buildLocalClarifications,
  buildLocalRefinedPrompt,
  formatLiveConversationForBrief,
  evaluateB2bPricing,
  evaluateVoodooGate,
  extractJsonObject,
  sanitizeNoCryptoText,
} from './coCreator.ts';
import { getCoCreatorStrings } from './coCreatorI18n.ts';

const BANNED_PATTERN = /solana|pump\.fun|raydium|usdc|usdt|crypto/i;

test('excludes Solana and cryptocurrency across modes, rails, orders, prompts, and UI copy', () => {
  assert.deepEqual(CO_CREATOR_MODES, ['image', 'story', 'video', 'game-portal']);
  assert.deepEqual(NON_CRYPTO_RAILS, ['Credit Card', 'Bank Transfer', 'Portal Credits']);

  for (const order of GAME_PORTAL_ORDERS) {
    assert.ok(NON_CRYPTO_RAILS.includes(order.rail));
    assert.equal(BANNED_PATTERN.test(JSON.stringify(order)), false);
  }

  for (const lang of ['vi', 'ja', 'en'] as const) {
    const strings = getCoCreatorStrings(lang);
    assert.equal(BANNED_PATTERN.test(JSON.stringify(strings)), false, `leak in ${lang} strings`);
    assert.equal(
      BANNED_PATTERN.test(JSON.stringify(DEFAULT_CO_CREATOR_PROMPTS[lang])),
      false,
      `leak in ${lang} prompts`,
    );
    const advice = buildLocalAdvice('Game portal review', 'game-portal', buildLocalBeliefState('test', 'game-portal', lang), [], lang);
    assert.equal(BANNED_PATTERN.test(JSON.stringify(advice)), false, `leak in ${lang} advice`);
  }
});

test('sanitizeNoCryptoText strips banned tokens cleanly', () => {
  const cleaned = sanitizeNoCryptoText('Accept Solana USDC and USDT via Pump.fun or Raydium crypto rails.');
  assert.equal(BANNED_PATTERN.test(cleaned), false);
});

test('local belief graph, clarifications, refiner, and advice build coherently', () => {
  const belief = buildLocalBeliefState('Launch poster in forest green', 'image', 'en');
  assert.equal(belief.entities.length, 4);
  assert.equal(belief.relationships.length, 3);

  const lowQs = buildLocalClarifications('image', 'low', 'vi');
  const highQs = buildLocalClarifications('image', 'high', 'vi');
  assert.equal(lowQs.length, 2);
  assert.equal(highQs.length, 4);

  const refined = buildLocalRefinedPrompt(
    'Launch poster',
    'image',
    belief,
    [{ ...lowQs[0], answer: '16:9 landscape' }],
    'en',
  );
  assert.ok(refined.includes('16:9 landscape'));
});

test('fiat B2B pricing and Voodoo Gate calculations are accurate', () => {
  const bank = evaluateB2bPricing({
    sessionsCount: 50,
    testerRewardUsd: 4.5,
    studioPricePerSession: 12,
    payoutRail: 'bank-transfer',
  });
  assert.equal(bank.grossRevenue, 600);
  assert.equal(bank.testerPayouts, 225);
  assert.equal(bank.railFee, 6.3);
  assert.equal(bank.netMargin, 368.7);

  const pass = evaluateVoodooGate({
    crashRate: 1.0,
    completionRate: 72,
    d1Retention: 35,
    avgSessionMin: 5.5,
  });
  assert.equal(pass.passed, true);
  assert.equal(pass.score, 100);

  const hold = evaluateVoodooGate({
    crashRate: 2.4,
    completionRate: 72,
    d1Retention: 35,
    avgSessionMin: 5.5,
  });
  assert.equal(hold.passed, false);
  assert.equal(hold.checks.crashOk, false);
  assert.equal(hold.score, 75);
});

test('extractJsonObject parses raw and fenced JSON blocks', () => {
  assert.deepEqual(extractJsonObject('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(extractJsonObject('Prefix {"score":42} suffix'), { score: 42 });
  assert.equal(extractJsonObject('no json here'), null);
});

test('live chat turns sync into the Co-Creator: bounded, sanitized, formatted for briefs', () => {
  let turns = appendCoCreatorChatTurn([], { role: 'user', text: 'Make the hero poster Solana themed' });
  assert.equal(turns.length, 1);
  assert.equal(BANNED_PATTERN.test(turns[0].text), false, 'user turn sanitized');
  turns = appendCoCreatorChatTurn(turns, { role: 'assistant', text: 'Warm studio light, mustard accent.' });
  turns = appendCoCreatorChatTurn(turns, { role: 'user', text: '   ' });
  assert.equal(turns.length, 2, 'blank turns are ignored');

  const pairContext = buildLiveConversationContext(turns);
  assert.match(pairContext, /User: Make the hero poster/);
  assert.match(pairContext, /Miko: Warm studio light/);

  for (let i = 0; i < 40; i++) {
    turns = appendCoCreatorChatTurn(turns, { role: 'user', text: `turn ${i}` });
  }
  assert.equal(turns.length, 24, 'thread stays bounded');
  const context = buildLiveConversationContext(turns.slice(-3));
  assert.match(context, /User: turn 37/);
  assert.equal(context.includes('Warm studio light'), false, 'oldest turns roll off');

  const brief = formatLiveConversationForBrief(
    [
      { role: 'user', text: 'Launch poster direction?' },
      { role: 'assistant', text: 'Deep forest mat, mustard title.' },
    ],
    'en',
  );
  assert.match(brief, /Live conversation with Miko/);
  assert.match(brief, /- You: Launch poster direction\?/);
  assert.match(brief, /- Miko: Deep forest mat, mustard title\./);
});

test('shared partner context surfaces brief, answers and advice for Miko', () => {
  const advice = buildLocalAdvice(
    'Launch poster',
    'image',
    buildLocalBeliefState('Launch poster', 'image', 'en'),
    [],
    'en',
  );
  const ctx = buildCoCreatorPartnerContext(
    {
      mode: 'image',
      prompt: 'Launch poster with Solana accents',
      promptTouched: true,
      refinedPrompt: 'Refined: Launch poster, 16:9',
      clarifications: [
        { id: 'q1', question: 'Aspect ratio?', options: ['16:9'], answer: '16:9' },
        { id: 'q2', question: 'Skipped?', options: ['a'], skipped: true },
      ],
      advice,
    },
    'en',
  );
  assert.match(ctx, /Mode: Image/);
  assert.match(ctx, /Brief: Launch poster with/);
  assert.equal(BANNED_PATTERN.test(ctx), false, 'context sanitized');
  assert.match(ctx, /Clarifications: Aspect ratio\? -> 16:9/);
  assert.equal(ctx.includes('Skipped?'), false);
  assert.match(ctx, /Advice:/);

  // Nothing touched yet: no context leaks into Miko's prompt.
  assert.equal(
    buildCoCreatorPartnerContext({ mode: 'story', prompt: 'default starter', promptTouched: false }, 'vi'),
    '',
  );
  assert.equal(buildCoCreatorPartnerContext(null, 'en'), '');
});
