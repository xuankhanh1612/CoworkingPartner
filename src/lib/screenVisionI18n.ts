/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Interface text about whether Miko sees the shared screen (vi / ja / en).

import { normalizeLanguage, type LanguageCode } from './languages.js';

export interface ScreenVisionStrings {
  regionLabel: string;
  switchLabel: string;
  /** Live stage. */
  liveOn: string;
  liveSending: string;
  liveOff: string;
  liveNoKey: string;
  addKey: string;
  replyWithoutScreen: string;
  /** Setup stage. */
  setupOn: string;
  setupOff: string;
  setupNoKey: string;
  setupNoShare: string;
}

const EN: ScreenVisionStrings = {
  regionLabel: 'What Miko can see',
  switchLabel: 'Send screen images to Google',
  liveOn: 'Miko can see your screen: each message you send includes one image of it, sent to Google (Gemini).',
  liveSending: 'Sending an image of your screen to Google…',
  liveOff: 'Miko cannot see your screen. Sending screen images is off.',
  liveNoKey: 'Miko cannot see your screen; no image leaves this browser. Add your Gemini API key to turn this on.',
  addKey: 'Add API key',
  replyWithoutScreen: 'Miko answered that message without seeing your screen.',
  setupOn:
    'Talk with Miko and get a recap at the end. If you share a window, each message you send includes one image of it, sent to Google (Gemini) so Miko can see it. Your camera is never sent.',
  setupOff:
    'Talk with Miko and get a recap at the end. You can share a window to save snapshots, but Miko will not see it while sending screen images is off.',
  setupNoKey:
    'Talk with Miko and get a recap at the end. You can share a window to save snapshots, but free AI cannot see it. To let Miko see it, add your own Gemini API key.',
  setupNoShare: 'Talk with Miko by voice or text and get a recap at the end.',
};

const VI: ScreenVisionStrings = {
  regionLabel: 'Miko nhìn thấy gì',
  switchLabel: 'Gửi hình màn hình tới Google',
  liveOn: 'Miko đang thấy màn hình của bạn: mỗi tin nhắn gửi kèm một ảnh màn hình tới Google (Gemini).',
  liveSending: 'Đang gửi ảnh màn hình của bạn tới Google…',
  liveOff: 'Miko không thấy màn hình. Bạn đang tắt gửi hình màn hình.',
  liveNoKey: 'Miko không thấy màn hình; không có hình nào rời khỏi trình duyệt. Thêm API key Gemini của bạn để bật.',
  addKey: 'Thêm API key',
  replyWithoutScreen: 'Ở câu vừa rồi, Miko trả lời mà không thấy màn hình của bạn.',
  setupOn:
    'Trò chuyện với Miko và nhận tóm tắt sau phiên. Khi bạn chia sẻ cửa sổ, mỗi tin nhắn gửi kèm một ảnh của cửa sổ đó tới Google (Gemini) để Miko nhìn thấy. Hình camera không bao giờ được gửi.',
  setupOff:
    'Trò chuyện với Miko và nhận tóm tắt sau phiên. Bạn có thể chia sẻ cửa sổ để lưu ảnh chụp, nhưng Miko không thấy vì bạn đang tắt gửi hình màn hình.',
  setupNoKey:
    'Trò chuyện với Miko và nhận tóm tắt sau phiên. Bạn có thể chia sẻ cửa sổ để lưu ảnh chụp, nhưng AI miễn phí không nhìn thấy cửa sổ đó. Muốn Miko thấy, hãy thêm API key Gemini của bạn.',
  setupNoShare: 'Trò chuyện với Miko bằng giọng nói hoặc văn bản và nhận tóm tắt sau phiên.',
};

const JA: ScreenVisionStrings = {
  regionLabel: 'ミコに見えるもの',
  switchLabel: '画面の画像を Google に送信',
  liveOn: 'ミコはあなたの画面を見られます。メッセージごとに画面の画像が1枚 Google（Gemini）に送信されます。',
  liveSending: '画面の画像を Google に送信しています…',
  liveOff: 'ミコに画面は見えません。画面画像の送信はオフです。',
  liveNoKey: 'ミコに画面は見えません。画像はブラウザの外に送信されません。有効にするには Gemini API キーを追加してください。',
  addKey: 'API キーを追加',
  replyWithoutScreen: '直前の返答では、ミコに画面は見えていませんでした。',
  setupOn:
    'ミコと会話し、最後に要約を受け取れます。ウィンドウを共有すると、メッセージごとにその画像が1枚 Google（Gemini）に送信され、ミコが見られます。カメラ映像は送信されません。',
  setupOff:
    'ミコと会話し、最後に要約を受け取れます。ウィンドウを共有してスナップショットを保存できますが、画像の送信がオフのためミコには見えません。',
  setupNoKey:
    'ミコと会話し、最後に要約を受け取れます。ウィンドウを共有してスナップショットを保存できますが、無料 AI には見えません。ミコに見せるには Gemini API キーを追加してください。',
  setupNoShare: 'ミコと音声またはテキストで会話し、最後に要約を受け取れます。',
};

export function getScreenVisionStrings(language: LanguageCode): ScreenVisionStrings {
  const code = normalizeLanguage(language);
  if (code === 'vi') return VI;
  if (code === 'ja') return JA;
  return EN;
}
