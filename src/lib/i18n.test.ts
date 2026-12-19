/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMessage, getTranslations, TRANSLATIONS } from './i18n.js';
import { DEFAULT_LANGUAGE, getLanguageInfo, normalizeLanguage, SUPPORTED_LANGUAGES } from './languages.js';
import { buildRecapPrompt } from './recap.js';
import { buildRecapMarkdown, formatDurationMinutes, formatRecapMeta } from './recapMarkdown.js';
import { buildSystemInstruction } from './voices.js';

test('supports all 24 languages with complete non-empty translation keys', () => {
  assert.equal(SUPPORTED_LANGUAGES.length, 24);
  const enKeys = Object.keys(TRANSLATIONS.en) as Array<keyof typeof TRANSLATIONS.en>;

  for (const lang of SUPPORTED_LANGUAGES) {
    const dict = TRANSLATIONS[lang.code];
    assert.ok(dict, `Missing translation dictionary for ${lang.code}`);
    for (const key of enKeys) {
      const value = dict[key];
      assert.equal(typeof value, 'string', `Missing key "${key}" in ${lang.code}`);
      assert.ok(value.trim().length > 0, `Empty translation for "${key}" in ${lang.code}`);
    }
  }
});

test('normalizeLanguage resolves exact codes, regional variants, and unknown fallback', () => {
  assert.equal(normalizeLanguage('vi'), 'vi');
  assert.equal(normalizeLanguage('vi-VN'), 'vi');
  assert.equal(normalizeLanguage('VI_vn'), 'vi');
  assert.equal(normalizeLanguage('zh-TW'), 'zh-TW');
  assert.equal(normalizeLanguage('zh-Hant-HK'), 'zh-TW');
  assert.equal(normalizeLanguage('zh-Hans'), 'zh-CN');
  assert.equal(normalizeLanguage('zh'), 'zh-CN');
  assert.equal(normalizeLanguage('tl-PH'), 'fil');
  assert.equal(normalizeLanguage('ar-SA'), 'ar');
  assert.equal(normalizeLanguage('unknown-xx'), DEFAULT_LANGUAGE);
  assert.equal(normalizeLanguage(undefined as unknown as string), DEFAULT_LANGUAGE);

  assert.equal(getLanguageInfo('ar').dir, 'rtl');
  assert.equal(getLanguageInfo('vi').dir, 'ltr');
});

test('formatMessage interpolates variables and falls back safely', () => {
  const t = getTranslations('vi');
  const formatted = formatMessage(t.languageCountLabel, { count: SUPPORTED_LANGUAGES.length });
  assert.ok(formatted.includes('24'));
});

test('buildSystemInstruction and buildRecapPrompt propagate preferred language', () => {
  const liveVi = buildSystemInstruction('design', {
    hasScreen: true,
    enableSearch: true,
    language: 'vi',
  });
  assert.match(liveVi, /Vietnamese/i);
  assert.match(liveVi, /Tiếng Việt/);

  const recapJa = buildRecapPrompt({
    focus: 'slides',
    transcript: [{ speaker: 'you', text: 'Slide density looks high' }],
    sources: [],
    language: 'ja',
  });
  assert.match(recapJa.systemInstruction, /Japanese/i);
  assert.match(recapJa.systemInstruction, /日本語/);
});

test('recapMarkdown localizes headings, duration, and snapshot counts', () => {
  const mdVi = buildRecapMarkdown({
    focusLabel: 'Thiết kế',
    durationSec: 420,
    takeaways: ['Giảm padding ở thẻ đầu tiên'],
    sources: [{ title: 'Spacing Scale', domain: 'example.com', uri: 'https://example.com', query: 'spacing scale' }],
    pins: [
      {
        id: 'pin-1',
        imageUrl: 'data:image/jpeg;base64,abc',
        timestampSec: 120,
        captions: [{ speaker: 'gemini', text: 'Thử tăng khoảng trắng.' }],
      },
    ],
    language: 'vi',
  });

  const tVi = getTranslations('vi');
  assert.ok(mdVi.includes(`# ${tVi.sessionRecap}`));
  assert.ok(mdVi.includes(`## ${tVi.takeaways}`));
  assert.ok(mdVi.includes(`## ${tVi.sourcesLabel}`));
  assert.ok(mdVi.includes(`## ${tVi.savedSnapshots}`));
  assert.ok(formatDurationMinutes(40, 'vi').includes('< 1'));
  assert.ok(formatRecapMeta('Thiết kế', 300, 2, 'vi').includes('2'));
});
