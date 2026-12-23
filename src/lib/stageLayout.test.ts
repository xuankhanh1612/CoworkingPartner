import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_STAGE_LAYOUT,
  chooseStageLayout,
  parseStageLayout,
  resolveStageLayout,
} from './stageLayout.ts';
import { getStageLayoutStrings } from './stageLayoutI18n.ts';

test('unknown or damaged saved values fall back to two avatars', () => {
  for (const raw of [null, '', '{', '"miko"', '{"avatars":"x","bigScreen":"yes"}', 'null']) {
    assert.deepEqual(parseStageLayout(raw), DEFAULT_STAGE_LAYOUT);
  }
  const saved = { avatars: 'miko', bigScreen: true } as const;
  assert.deepEqual(parseStageLayout(JSON.stringify(saved)), saved);
});

test('the big screen only applies while sharing and returns with the next share', () => {
  let prefs = chooseStageLayout(DEFAULT_STAGE_LAYOUT, 'screen', true);
  assert.equal(resolveStageLayout(prefs, true), 'screen');
  assert.equal(resolveStageLayout(prefs, false), 'duo');
  prefs = chooseStageLayout(prefs, 'miko', false);
  assert.equal(resolveStageLayout(prefs, false), 'miko');
  assert.equal(resolveStageLayout(prefs, true), 'screen');
  prefs = chooseStageLayout(prefs, 'duo', true);
  assert.equal(resolveStageLayout(prefs, true), 'duo');
});

test('languages without their own strings use English', () => {
  assert.equal(getStageLayoutStrings('vi').options.miko, 'Miko lớn');
  assert.equal(getStageLayoutStrings('fr').options.duo, 'Two avatars');
});
