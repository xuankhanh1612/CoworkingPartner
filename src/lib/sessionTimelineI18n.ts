/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Interface text for markers and the session timeline (vi / ja / en).

import { normalizeLanguage, type LanguageCode } from './languages.js';
import type { TimelineKind } from './sessionTimeline.ts';

export interface SessionTimelineStrings {
  heading: string;
  hint: string;
  empty: string;
  lanes: Record<TimelineKind, string>;
  previous: string;
  next: string;
  goToLine: string;
  noLine: string;
  /** Live stage. */
  mark: string;
  markTitle: string;
  marked: (time: string) => string;
}

const EN: SessionTimelineStrings = {
  heading: 'Session timeline',
  hint: 'Select a point to jump to what was said then.',
  empty: 'Nothing was recorded in this session.',
  lanes: { you: 'You', gemini: 'Miko', pin: 'Snapshot', marker: 'Marker' },
  previous: 'Previous point',
  next: 'Next point',
  goToLine: 'Go to this line',
  noLine: 'No words were recorded around this moment.',
  mark: 'Mark',
  markTitle: 'Mark this moment as important',
  marked: (time) => `Marked ${time}`,
};

const VI: SessionTimelineStrings = {
  heading: 'Dòng thời gian của phiên',
  hint: 'Chọn một điểm để tới lời thoại lúc đó.',
  empty: 'Phiên này chưa ghi lại gì.',
  lanes: { you: 'Bạn', gemini: 'Miko', pin: 'Ảnh chụp', marker: 'Đánh dấu' },
  previous: 'Điểm trước',
  next: 'Điểm sau',
  goToLine: 'Tới dòng này',
  noLine: 'Không có lời thoại nào quanh thời điểm này.',
  mark: 'Đánh dấu',
  markTitle: 'Đánh dấu thời điểm quan trọng này',
  marked: (time) => `Đã đánh dấu ${time}`,
};

const JA: SessionTimelineStrings = {
  heading: 'セッションのタイムライン',
  hint: '点を選ぶと、そのときの発言に移動します。',
  empty: 'このセッションには記録がありません。',
  lanes: { you: 'あなた', gemini: 'ミコ', pin: '画像', marker: 'マーク' },
  previous: '前の点',
  next: '次の点',
  goToLine: 'この発言へ移動',
  noLine: 'この時点の発言は記録されていません。',
  mark: 'マーク',
  markTitle: 'この大事な瞬間に印を付ける',
  marked: (time) => `${time} に印を付けました`,
};

export function getSessionTimelineStrings(language: LanguageCode): SessionTimelineStrings {
  const code = normalizeLanguage(language);
  if (code === 'vi') return VI;
  if (code === 'ja') return JA;
  return EN;
}
