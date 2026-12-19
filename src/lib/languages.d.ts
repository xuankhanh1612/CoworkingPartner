/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
export type LanguageCode =
  | 'en'
  | 'vi'
  | 'ja'
  | 'ko'
  | 'zh-CN'
  | 'zh-TW'
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'
  | 'it'
  | 'nl'
  | 'pl'
  | 'ru'
  | 'uk'
  | 'tr'
  | 'ar'
  | 'hi'
  | 'bn'
  | 'th'
  | 'id'
  | 'ms'
  | 'sv'
  | 'fil';

export interface LanguageInfo {
  code: LanguageCode;
  shortCode: string;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
}

export const DEFAULT_LANGUAGE: LanguageCode;
export const SUPPORTED_LANGUAGES: LanguageInfo[];

export function normalizeLanguage(rawCode: unknown): LanguageCode;
export function getLanguageInfo(rawCode: unknown): LanguageInfo;
