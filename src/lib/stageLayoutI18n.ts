/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Strings for the live stage layouts (vi / ja / en; other languages use en).

import { normalizeLanguage, type LanguageCode } from './languages.js';
import type { StageLayout } from './stageLayout.ts';

export interface StageLayoutStrings {
  group: string;
  options: Record<StageLayout, string>;
}

const STRINGS: Record<'vi' | 'ja' | 'en', StageLayoutStrings> = {
  vi: { group: 'Bố cục', options: { miko: 'Miko lớn', duo: 'Hai avatar', screen: 'Màn hình lớn' } },
  ja: { group: 'レイアウト', options: { miko: 'ミコを大きく', duo: '2人並び', screen: '画面を大きく' } },
  en: { group: 'Layout', options: { miko: 'Big Miko', duo: 'Two avatars', screen: 'Big screen' } },
};

export function getStageLayoutStrings(language: LanguageCode): StageLayoutStrings {
  const code = normalizeLanguage(language);
  return code === 'vi' || code === 'ja' ? STRINGS[code] : STRINGS.en;
}
