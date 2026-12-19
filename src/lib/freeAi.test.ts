/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { getTranslationCatalog } from './avatarI18n.ts';
import {
  buildGreetingLine,
  buildPartnerSystemPrompt,
  emotionToExpression,
  parseEmotionTaggedReply,
} from './freeAi.ts';
import { SPEECH_LANG } from './freeSpeech.ts';
import { SUPPORTED_LANGUAGES } from './languages.js';

test('parseEmotionTaggedReply strips valid tag and maps to avatar expression', () => {
  const happy = parseEmotionTaggedReply('[happy] Great layout spacing!');
  assert.equal(happy.emotion, 'happy');
  assert.equal(happy.expression, 'smile');
  assert.equal(happy.text, 'Great layout spacing!');

  const surprised = parseEmotionTaggedReply('  [Surprised] Wait, check the header! ');
  assert.equal(surprised.emotion, 'surprised');
  assert.equal(surprised.expression, 'surprise');
  assert.equal(surprised.text, 'Wait, check the header!');

  const plain = parseEmotionTaggedReply('Looks balanced.');
  assert.equal(plain.emotion, 'neutral');
  assert.equal(plain.expression, 'neutral');
  assert.equal(plain.text, 'Looks balanced.');

  assert.equal(emotionToExpression('relaxed'), 'halfLidded');
  assert.equal(emotionToExpression('unknown'), 'neutral');
});

test('SPEECH_LANG covers all 24 supported languages with valid BCP-47 tags', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 24);
  for (const lang of SUPPORTED_LANGUAGES) {
    const tag = SPEECH_LANG[lang.code];
    assert.equal(typeof tag, 'string', `Missing SPEECH_LANG entry for ${lang.code}`);
    assert.match(tag, /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})+$/, `Invalid BCP-47 tag for ${lang.code}: ${tag}`);
  }
});

test('buildGreetingLine and buildPartnerSystemPrompt support all 24 languages', () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    const greeting = buildGreetingLine(lang.code, 'design');
    assert.ok(greeting.text.trim().length > 0, `Empty greeting for ${lang.code}`);
    assert.equal(greeting.engine, 'local');

    const prompt = buildPartnerSystemPrompt('slides', lang.code, true);
    if (lang.code === 'vi') {
      assert.match(prompt, /tiếng Việt/i);
    } else if (lang.code === 'ja') {
      assert.match(prompt, /日本語/);
    } else {
      assert.ok(prompt.includes(lang.englishName), `System prompt missing language name for ${lang.code}`);
    }
  }

  // Co-Creator context is injected into Miko's system prompt in every locale.
  const withCtx = buildPartnerSystemPrompt('design', 'en', false, 'Mode: Image | Brief: Launch poster');
  assert.match(withCtx, /Shared Co-Creator workspace context/);
  assert.match(withCtx, /Launch poster/);
  assert.equal(buildPartnerSystemPrompt('design', 'en', false, '').includes('Shared Co-Creator'), false);
  assert.match(buildPartnerSystemPrompt('design', 'vi', false, 'Brief: Poster'), /Bối cảnh đang làm việc/);
  assert.match(buildPartnerSystemPrompt('design', 'ja', false, 'Brief: Poster'), /Co-Creator ワークスペース/);

  assert.match(buildGreetingLine('vi', 'design').text, /Xin chào|chào/i);
  assert.match(buildGreetingLine('ja', 'slides').text, /こんにちは/);
  assert.match(buildGreetingLine('en', 'brainstorm').text, /Hi/i);
  assert.match(buildGreetingLine('ar', 'design').text, /[\u0600-\u06FF]/);
});

test('getTranslationCatalog provides complete avatar and free-AI labels across locales', () => {
  for (const code of ['en', 'vi', 'ja', 'ar', 'fr', 'sv'] as const) {
    const cat = getTranslationCatalog(code);
    assert.ok(cat.freeAiBadge.trim().length > 0);
    assert.ok(cat.startSession.trim().length > 0);
    assert.ok(cat.turnOffAvatar.trim().length > 0);
    assert.ok(cat.turnOnAvatar.trim().length > 0);
    assert.ok(cat.messagePlaceholder.trim().length > 0);
    assert.equal(cat.gemini, 'Miko');
  }
  assert.match(getTranslationCatalog('vi').freeAiBadge, /Không cần key/i);
  assert.match(getTranslationCatalog('ja').freeAiBadge, /キー不要/);
});
