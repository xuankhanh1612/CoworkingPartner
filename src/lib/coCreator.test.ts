import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CO_CREATOR_MODES,
  DEFAULT_CO_CREATOR_PROMPTS,
  GAME_PORTAL_ORDERS,
  NON_CRYPTO_RAILS,
  buildLocalAdvice,
  buildLocalBeliefState,
  buildLocalClarifications,
  buildLocalRefinedPrompt,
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
