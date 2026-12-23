/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Strings for brief changes proposed by Miko (vi / ja / en; other languages use en).

import { normalizeLanguage, type LanguageCode } from './languages.js';

export interface BriefProposalStrings {
  title: string;
  hint: string;
  followHint: string;
  staleHint: string;
  beforeLabel: string;
  afterLabel: string;
  applyBtn: string;
  applyAnywayBtn: string;
  dismissBtn: string;
  appliedMsg: string;
  undoBtn: string;
  noticeText: string;
  /** Said by Miko when the AI sent only the block, without a sentence. */
  spokenReady: string;
  /** Said by Miko when the block was unusable and nothing else was said. */
  spokenFailed: string;
}

const STRINGS: Record<'vi' | 'ja' | 'en', BriefProposalStrings> = {
  vi: {
    title: 'Miko đề xuất sửa brief',
    hint: 'Brief chỉ thay đổi khi bạn bấm Áp dụng.',
    followHint: 'Sau khi áp dụng, brief sẽ ngừng tự cập nhật theo cuộc trò chuyện.',
    staleHint:
      'Brief đã thay đổi sau khi Miko viết đề xuất này. Hãy so sánh lại, vì áp dụng sẽ thay toàn bộ brief hiện tại.',
    beforeLabel: 'Hiện tại',
    afterLabel: 'Đề xuất',
    applyBtn: 'Áp dụng',
    applyAnywayBtn: 'Vẫn áp dụng',
    dismissBtn: 'Bỏ',
    appliedMsg: 'Đã áp dụng đề xuất của Miko.',
    undoBtn: 'Hoàn tác',
    noticeText: 'Xem đề xuất brief của Miko',
    spokenReady: 'Mình đã soạn một bản brief mới, bạn xem thử ở bên dưới nhé.',
    spokenFailed: 'Mình chưa soạn xong bản brief mới, bạn nói lại giúp mình nhé.',
  },
  ja: {
    title: 'ミコからのブリーフ変更案',
    hint: '「適用」を押すまでブリーフは変わりません。',
    followHint: '適用すると、会話に合わせたブリーフの自動更新は止まります。',
    staleHint:
      'この提案のあとにブリーフが変更されました。適用すると現在のブリーフ全体が置き換わるため、もう一度比べてください。',
    beforeLabel: '現在',
    afterLabel: '提案',
    applyBtn: '適用',
    applyAnywayBtn: 'それでも適用',
    dismissBtn: '破棄',
    appliedMsg: 'ミコの提案を適用しました。',
    undoBtn: '元に戻す',
    noticeText: 'ミコのブリーフ案を見る',
    spokenReady: '新しいブリーフ案を用意しました。下で確認してくださいね。',
    spokenFailed: '新しいブリーフをうまくまとめられませんでした。もう一度お願いします。',
  },
  en: {
    title: 'Miko suggests a brief change',
    hint: 'The brief only changes when you press Apply.',
    followHint: 'Once applied, the brief stops updating from the conversation.',
    staleHint:
      'The brief changed after Miko wrote this suggestion. Compare again: applying replaces the whole current brief.',
    beforeLabel: 'Current',
    afterLabel: 'Suggested',
    applyBtn: 'Apply',
    applyAnywayBtn: 'Apply anyway',
    dismissBtn: 'Discard',
    appliedMsg: "Miko's suggestion was applied.",
    undoBtn: 'Undo',
    noticeText: "See Miko's brief suggestion",
    spokenReady: 'I drafted a new version of the brief. Take a look below.',
    spokenFailed: "I couldn't finish the new brief. Could you say that again?",
  },
};

export function getBriefProposalStrings(language: LanguageCode): BriefProposalStrings {
  const code = normalizeLanguage(language);
  return code === 'vi' || code === 'ja' ? STRINGS[code] : STRINGS.en;
}
