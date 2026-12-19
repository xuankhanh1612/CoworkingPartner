/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Supported languages for Co-working Partner (UI localization, Gemini Live voice, and Recap).

export const DEFAULT_LANGUAGE = 'en';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', shortCode: 'EN', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { code: 'vi', shortCode: 'VI', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', dir: 'ltr' },
  { code: 'ja', shortCode: 'JA', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { code: 'ko', shortCode: 'KO', nativeName: '한국어', englishName: 'Korean', dir: 'ltr' },
  { code: 'zh-CN', shortCode: '简中', nativeName: '简体中文', englishName: 'Simplified Chinese', dir: 'ltr' },
  { code: 'zh-TW', shortCode: '繁中', nativeName: '繁體中文', englishName: 'Traditional Chinese', dir: 'ltr' },
  { code: 'es', shortCode: 'ES', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { code: 'fr', shortCode: 'FR', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { code: 'de', shortCode: 'DE', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { code: 'pt', shortCode: 'PT', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr' },
  { code: 'it', shortCode: 'IT', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr' },
  { code: 'nl', shortCode: 'NL', nativeName: 'Nederlands', englishName: 'Dutch', dir: 'ltr' },
  { code: 'pl', shortCode: 'PL', nativeName: 'Polski', englishName: 'Polish', dir: 'ltr' },
  { code: 'ru', shortCode: 'RU', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr' },
  { code: 'uk', shortCode: 'UK', nativeName: 'Українська', englishName: 'Ukrainian', dir: 'ltr' },
  { code: 'tr', shortCode: 'TR', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr' },
  { code: 'ar', shortCode: 'AR', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  { code: 'hi', shortCode: 'HI', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
  { code: 'bn', shortCode: 'BN', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr' },
  { code: 'th', shortCode: 'TH', nativeName: 'ไทย', englishName: 'Thai', dir: 'ltr' },
  { code: 'id', shortCode: 'ID', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', dir: 'ltr' },
  { code: 'ms', shortCode: 'MS', nativeName: 'Bahasa Melayu', englishName: 'Malay', dir: 'ltr' },
  { code: 'sv', shortCode: 'SV', nativeName: 'Svenska', englishName: 'Swedish', dir: 'ltr' },
  { code: 'fil', shortCode: 'FIL', nativeName: 'Filipino', englishName: 'Filipino', dir: 'ltr' },
];

const LANGUAGE_MAP = new Map(SUPPORTED_LANGUAGES.map((lang) => [lang.code.toLowerCase(), lang]));

export function normalizeLanguage(rawCode) {
  if (typeof rawCode !== 'string') return DEFAULT_LANGUAGE;
  const cleaned = rawCode.trim().replace(/_/g, '-').toLowerCase();
  if (!cleaned) return DEFAULT_LANGUAGE;

  const exact = LANGUAGE_MAP.get(cleaned);
  if (exact) return exact.code;

  if (cleaned.startsWith('zh')) {
    if (cleaned.includes('hant') || cleaned.includes('tw') || cleaned.includes('hk') || cleaned.includes('mo')) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }

  if (cleaned === 'tl' || cleaned.startsWith('tl-')) {
    return 'fil';
  }

  const base = cleaned.split('-')[0];
  const byBase = LANGUAGE_MAP.get(base);
  if (byBase) return byBase.code;

  return DEFAULT_LANGUAGE;
}

export function getLanguageInfo(rawCode) {
  const code = normalizeLanguage(rawCode);
  return LANGUAGE_MAP.get(code.toLowerCase()) || SUPPORTED_LANGUAGES[0];
}
