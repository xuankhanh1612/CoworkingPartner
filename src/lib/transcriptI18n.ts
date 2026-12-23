/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// UI strings of the transcript editor (vi / ja / en; other languages use en).

import { normalizeLanguage, type LanguageCode } from './languages.js';

export interface TranscriptStrings {
  heading: string;
  empty: string;
  speakerNamesLabel: string;
  yourNameLabel: string;
  partnerNameLabel: string;
  cleanBtn: string;
  cleanHint: string;
  undoBtn: string;
  regenerateBtn: string;
  recapOutdated: string;
  downloadSrt: string;
  downloadVtt: string;
  timingNote: string;
  editLine: (time: string, speaker: string) => string;
  deleteLine: (time: string, speaker: string) => string;
  editKeysHint: string;
  cleaned: (words: number, lines: number) => string;
  cleanedLines: (lines: number) => string;
  nothingToClean: string;
  lineDeleted: string;
  lineSaved: string;
  undone: string;
}

const VI: TranscriptStrings = {
  heading: 'Lời thoại',
  empty: 'Phiên này chưa có lời thoại.',
  speakerNamesLabel: 'Tên người nói',
  yourNameLabel: 'Tên của bạn',
  partnerNameLabel: 'Tên đối tác AI',
  cleanBtn: 'Làm sạch lời thoại',
  cleanHint: 'Bỏ từ đệm và từ nói lắp, xử lý ngay trên máy.',
  undoBtn: 'Hoàn tác',
  regenerateBtn: 'Tạo lại tổng kết',
  recapOutdated: 'Lời thoại đã đổi. Tạo lại tổng kết để cập nhật các ý chính.',
  downloadSrt: 'Tải SRT',
  downloadVtt: 'Tải VTT',
  timingNote: 'Thời gian trong SRT và VTT là ước lượng theo độ dài câu, có thể lệch vài giây so với lúc nói.',
  editLine: (time, speaker) => `Sửa dòng ${time} của ${speaker}`,
  deleteLine: (time, speaker) => `Xoá dòng ${time} của ${speaker}`,
  editKeysHint: 'Enter để lưu, Esc để bỏ',
  cleaned: (words, lines) => `Đã bỏ ${words} từ thừa ở ${lines} dòng.`,
  cleanedLines: (lines) => `Đã xoá ${lines} dòng chỉ có từ đệm.`,
  nothingToClean: 'Không có từ đệm hay từ nói lắp nào để bỏ.',
  lineDeleted: 'Đã xoá dòng.',
  lineSaved: 'Đã lưu dòng.',
  undone: 'Đã hoàn tác.',
};

const JA: TranscriptStrings = {
  heading: '会話の記録',
  empty: 'このセッションには会話の記録がありません。',
  speakerNamesLabel: '話者名',
  yourNameLabel: 'あなたの名前',
  partnerNameLabel: 'AIパートナーの名前',
  cleanBtn: '記録を整える',
  cleanHint: 'つなぎ言葉と言いよどみを端末内で取り除きます。',
  undoBtn: '元に戻す',
  regenerateBtn: 'まとめを作り直す',
  recapOutdated: '記録が変わりました。まとめを作り直すと反映されます。',
  downloadSrt: 'SRTを保存',
  downloadVtt: 'VTTを保存',
  timingNote: 'SRTとVTTの時刻は文の長さから推定したもので、実際の発話と数秒ずれることがあります。',
  editLine: (time, speaker) => `${time} ${speaker}の行を編集`,
  deleteLine: (time, speaker) => `${time} ${speaker}の行を削除`,
  editKeysHint: 'Enterで保存、Escで取り消し',
  cleaned: (words, lines) => `${lines}行から不要な言葉を${words}個取り除きました。`,
  cleanedLines: (lines) => `つなぎ言葉だけの${lines}行を削除しました。`,
  nothingToClean: '取り除くつなぎ言葉や言いよどみはありません。',
  lineDeleted: '行を削除しました。',
  lineSaved: '行を保存しました。',
  undone: '元に戻しました。',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const EN: TranscriptStrings = {
  heading: 'Transcript',
  empty: 'This session has no transcript.',
  speakerNamesLabel: 'Speaker names',
  yourNameLabel: 'Your name',
  partnerNameLabel: 'AI partner name',
  cleanBtn: 'Clean up transcript',
  cleanHint: 'Removes filler words and stutters on this device.',
  undoBtn: 'Undo',
  regenerateBtn: 'Regenerate recap',
  recapOutdated: 'The transcript changed. Regenerate the recap to update the takeaways.',
  downloadSrt: 'Download SRT',
  downloadVtt: 'Download VTT',
  timingNote: 'SRT and VTT times are estimated from sentence length and can be a few seconds off.',
  editLine: (time, speaker) => `Edit line at ${time} by ${speaker}`,
  deleteLine: (time, speaker) => `Delete line at ${time} by ${speaker}`,
  editKeysHint: 'Enter to save, Esc to cancel',
  cleaned: (words, lines) =>
    `Removed ${plural(words, 'extra word', 'extra words')} from ${plural(lines, 'line', 'lines')}.`,
  cleanedLines: (lines) => `Deleted ${plural(lines, 'line', 'lines')} with only filler words.`,
  nothingToClean: 'No filler words or stutters to remove.',
  lineDeleted: 'Line deleted.',
  lineSaved: 'Line saved.',
  undone: 'Change undone.',
};

export function getTranscriptStrings(language: LanguageCode): TranscriptStrings {
  const code = normalizeLanguage(language);
  return code === 'vi' ? VI : code === 'ja' ? JA : EN;
}
