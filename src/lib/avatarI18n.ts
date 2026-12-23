/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Unified TranslationCatalog combining the 24-language core UI dictionary (src/lib/i18n.js)
// with the full Dual Avatar Studio, Inochi2D/VRM/Mesh controls, and Free AI speech labels.

import type { LiveExpression } from 'mesh-avatar';
import { formatMessage, getTranslations } from './i18n.js';
import { normalizeLanguage, type LanguageCode } from './languages.js';
import type { FocusId } from './voices.js';

export interface TranslationCatalog {
  appName: string;
  setupAria: string;
  liveAria: string;
  postAria: string;
  subtitleLine1: string;
  subtitleLine2: string;
  languages: string;
  workspaceFocus: string;
  focusLabels: Record<FocusId, string>;
  shareScreen: string;
  chooseScreen: string;
  shareMicOnly: string;
  selectScreenStep: string;
  allowMicStep: string;
  starting: string;
  screenShareDesktopOnly: string;
  noScreenShared: string;
  micBlockedBanner: string;
  disclaimer: string;
  recapBadge: string;
  sessionRecap: string;
  copyTakeaways: string;
  copied: string;
  savedSnapshots: string;
  noSnapshots: string;
  sources: string;
  noSearches: string;
  takeaways: string;
  generatingTakeaways: string;
  noTakeaways: string;
  newSession: string;
  downloadNotes: string;
  downloadImage: string;
  close: string;
  snapshotCount: (n: number) => string;
  durationLessThanMin: string;
  durationMinutes: (n: number) => string;
  you: string;
  gemini: string;
  ready: string;
  disconnected: string;
  captionsPlaceholder: string;
  mute: string;
  unmute: string;
  switchWindow: string;
  saveSnapshot: string;
  savedToRecap: (n: number) => string;
  saveSnapshotCount: (n: number) => string;
  saveSnapshotTitle: string;
  popOut: string;
  end: string;
  pipPlaceholder: string;
  bringBack: string;
  reconnect: string;
  showAvatar: string;
  hideAvatar: string;
  // Avatar Studio
  avatarTitle: string;
  avatarSample: string;
  avatarLoading: string;
  avatarReady: string;
  avatarOpenFile: string;
  avatarUseSample: string;
  avatarDropHint: string;
  avatarDropHere: string;
  avatarLoadError: string;
  inochiLoadError: string;
  vrmLoadError: string;
  avatarTooLarge: string;
  avatarCredit: string;
  avatarTerms: string;
  avatarPrivacy: string;
  camera: string;
  cameraDevice: string;
  defaultDevice: string;
  startCamera: string;
  stopCamera: string;
  calibrate: string;
  calibrated: string;
  calibrateHint: string;
  bodyTracking: string;
  bodyTrackingHint: string;
  mirror: string;
  sensitivity: string;
  smoothing: string;
  cameraPreview: string;
  cameraStates: {
    stopped: string;
    starting: string;
    running: string;
    tracking: string;
    lost: string;
    cameraBlocked: string;
    cameraUnavailable: string;
    modelError: string;
  };
  backgroundStopped: string;
  backgroundSlow: string;
  background: string;
  bgNone: string;
  bgStudio: string;
  bgGreen: string;
  bgBlue: string;
  bgCustom: string;
  framing: string;
  fitContain: string;
  fitCover: string;
  expression: string;
  expressionHint: string;
  expressions: Record<LiveExpression, string>;
  lightingTitle: string;
  lightingEnabled: string;
  lightingHeight: string;
  lightingReach: string;
  lightingIntensity: string;
  lightingAmbient: string;
  lightingColor: string;
  lightingAmbientColor: string;
  lightingMode: string;
  lightingSoft: string;
  lightingCel: string;
  lightingStrength: string;
  lightingSoftness: string;
  lightingSpecular: string;
  lightingRim: string;
  lightingDetail: string;
  lightingShadow: string;
  lightingReset: string;
  lightingHandle: string;
  lightingHint: string;
  lightingOn: string;
  micTest: string;
  micTestStop: string;
  micTestHint: string;
  micGain: string;
  effectsToggle: string;
  // Dual avatars & free AI (no API key)
  youAvatarTitle: string;
  partnerAvatarTitle: string;
  partnerName: string;
  partnerQipao: string;
  partnerClassic: string;
  freeAiBadge: string;
  noKeyNeeded: string;
  voiceReply: string;
  voiceOn: string;
  startSession: string;
  messagePlaceholder: string;
  fixHeard: string;
  fixHeardSend: string;
  send: string;
  listening: string;
  thinking: string;
  speaking: string;
  replay: string;
  stopSpeaking: string;
  rateLimitHint: (sec: number) => string;
  freeAiErrorHint: string;
  speechUnsupported: string;
  micStartHint: string;
  micStopHint: string;
  partnerAka: string;
  apiKey: string;
  addApiKey: string;
  selectApiKey: string;
  changeApiKey: string;
  keyModalTitleConnected: string;
  keyModalTitleMissing: string;
  smartAiBadge: string;
  keyModalOptional: string;
  keyModalPrivacy: string;
  keyModalSave: string;
  keyModalSaving: string;
  keyModalRemoveKey: string;
  keyModalInvalid: string;
  keyModalVerifyInvalid: string;
  keyModalGetKey: string;
  keyModalToggleVisibility: string;
  partnerMidori: string;
  partnerLeafBoy: string;
  partnerMale: string;
  partnerCreditAka: string;
  partnerCreditMidori: string;
  partnerCreditLeafBoy: string;
  partnerCreditMale: string;
  turnOffAvatar: string;
  turnOnAvatar: string;
  avatarOffLabel: string;
}

type AvatarExtras = Omit<
  TranslationCatalog,
  | 'appName'
  | 'setupAria'
  | 'liveAria'
  | 'postAria'
  | 'subtitleLine1'
  | 'subtitleLine2'
  | 'languages'
  | 'workspaceFocus'
  | 'focusLabels'
  | 'shareScreen'
  | 'chooseScreen'
  | 'shareMicOnly'
  | 'selectScreenStep'
  | 'allowMicStep'
  | 'starting'
  | 'screenShareDesktopOnly'
  | 'noScreenShared'
  | 'micBlockedBanner'
  | 'disclaimer'
  | 'recapBadge'
  | 'sessionRecap'
  | 'copyTakeaways'
  | 'copied'
  | 'savedSnapshots'
  | 'noSnapshots'
  | 'sources'
  | 'noSearches'
  | 'takeaways'
  | 'generatingTakeaways'
  | 'noTakeaways'
  | 'newSession'
  | 'downloadNotes'
  | 'downloadImage'
  | 'close'
  | 'apiKey'
  | 'addApiKey'
  | 'selectApiKey'
  | 'changeApiKey'
  | 'keyModalTitleConnected'
  | 'keyModalTitleMissing'
  | 'smartAiBadge'
  | 'keyModalOptional'
  | 'keyModalPrivacy'
  | 'keyModalSave'
  | 'keyModalSaving'
  | 'keyModalRemoveKey'
  | 'keyModalInvalid'
  | 'keyModalVerifyInvalid'
  | 'keyModalGetKey'
  | 'keyModalToggleVisibility'
  | 'snapshotCount'
  | 'durationLessThanMin'
  | 'durationMinutes'
  | 'you'
  | 'gemini'
  | 'ready'
  | 'disconnected'
  | 'captionsPlaceholder'
  | 'mute'
  | 'unmute'
  | 'switchWindow'
  | 'saveSnapshot'
  | 'savedToRecap'
  | 'saveSnapshotCount'
  | 'saveSnapshotTitle'
  | 'popOut'
  | 'end'
  | 'pipPlaceholder'
  | 'bringBack'
  | 'reconnect'
>;

const EXTRAS_EN: AvatarExtras = {
  showAvatar: 'Show avatar',
  hideAvatar: 'Hide avatar',
  avatarTitle: 'Avatar & Camera',
  avatarSample: 'Miko',
  avatarLoading: 'Loading avatar…',
  avatarReady: 'Ready',
  avatarOpenFile: '.vrm / .inx / .mavatar',
  avatarUseSample: 'Use Miko',
  avatarDropHint: 'Drop a .vrm, .inx, or .mavatar file here to switch character.',
  avatarDropHere: 'Drop .vrm / .inx / .mavatar file to open',
  avatarLoadError: 'Could not open this file. Choose a valid .mavatar archive.',
  inochiLoadError: 'Could not load the Inochi2D (.inx) avatar. Check WebGL2 support or switch to Miko (.mavatar).',
  vrmLoadError: 'Could not load the VRM (.vrm) avatar. Check the file or switch to another avatar.',
  avatarTooLarge: 'File exceeds the 128 MiB limit.',
  avatarCredit: 'Miko © Yuki Shindo (AITuber OnAir).',
  avatarTerms: 'Usage guidelines',
  avatarPrivacy: 'Camera frames and face tracking stay locally in your browser.',
  camera: 'Camera',
  cameraDevice: 'Camera device',
  defaultDevice: 'Default device',
  startCamera: 'Start camera',
  stopCamera: 'Stop camera',
  calibrate: 'Calibrate',
  calibrated: 'Neutral pose saved',
  calibrateHint: 'Look straight at the camera with relaxed eyes and a closed mouth, then calibrate.',
  bodyTracking: 'Track body movement (beta)',
  bodyTrackingHint: 'Uses visible shoulders, hips, elbows, and wrists.',
  mirror: 'Mirror',
  sensitivity: 'Sensitivity',
  smoothing: 'Smoothing',
  cameraPreview: 'Show camera preview',
  cameraStates: {
    stopped: 'Camera stopped',
    starting: 'Starting camera & model…',
    running: 'Camera ready',
    tracking: 'Tracking face',
    lost: 'Face lost, returning to idle',
    cameraBlocked: 'Camera access was blocked. Allow it in your browser.',
    cameraUnavailable: 'Camera unavailable or in use by another app.',
    modelError: 'Could not start face tracking (check WebGL support).',
  },
  backgroundStopped: 'Tracking stopped while this tab is hidden. Bring this window to the front.',
  backgroundSlow: 'Tracking is slow while this tab is hidden.',
  background: 'Background',
  bgNone: 'Transparent',
  bgStudio: 'Forest studio',
  bgGreen: 'Green (Chroma)',
  bgBlue: 'Blue (Chroma)',
  bgCustom: 'Custom color',
  framing: 'Framing',
  fitContain: 'Fit whole avatar',
  fitCover: 'Fill frame',
  expression: 'Expression',
  expressionHint: 'Keys 1–8 switch expressions (1 returns to neutral).',
  expressions: {
    neutral: 'Neutral',
    smile: 'Smile',
    shy: 'Shy',
    surprise: 'Surprised',
    halfLidded: 'Half-lidded',
    angry: 'Angry',
    sad: 'Sad',
    wink: 'Wink',
  },
  lightingTitle: 'Lighting & Shading',
  lightingEnabled: 'Enable lighting',
  lightingHeight: 'Light height',
  lightingReach: 'Light spread',
  lightingIntensity: 'Intensity',
  lightingAmbient: 'Ambient light',
  lightingColor: 'Light color',
  lightingAmbientColor: 'Ambient color',
  lightingMode: 'Shading',
  lightingSoft: 'Soft',
  lightingCel: 'Cel',
  lightingStrength: 'Strength',
  lightingSoftness: 'Smoothness',
  lightingSpecular: 'Gloss',
  lightingRim: 'Rim light',
  lightingDetail: 'Stroke relief',
  lightingShadow: 'Drop shadow',
  lightingReset: 'Reset lighting',
  lightingHandle: 'Light position',
  lightingHint: 'Drag the sun handle on the avatar preview to move the light.',
  lightingOn: 'ON',
  micTest: 'Mic lip-sync test',
  micTestStop: 'Stop mic test',
  micTestHint: 'Test local microphone lip-sync before starting a session.',
  micGain: 'Mic gain',
  effectsToggle: 'Effects & light',
  youAvatarTitle: 'You (Camera)',
  partnerAvatarTitle: 'Partner (AI)',
  partnerName: 'Miko',
  partnerQipao: 'Aka',
  partnerClassic: 'Miko',
  freeAiBadge: 'Free AI, No key',
  noKeyNeeded: 'Powered by free AI (Gemini Nano / Pollinations) — no API key needed.',
  voiceReply: 'Speak replies aloud',
  voiceOn: 'Voice on',
  startSession: 'Start conversation',
  messagePlaceholder: 'Type a message or speak into your mic…',
  fixHeard: 'Fix this',
  fixHeardSend: 'Send again',
  send: 'Send',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  replay: 'Replay',
  stopSpeaking: 'Stop',
  rateLimitHint: (sec) => `Free AI rate limit reached. Please wait about ${sec}s and send again.`,
  freeAiErrorHint: 'Could not reach the free AI right now. Please try again shortly.',
  speechUnsupported: 'Voice recognition is not supported in this browser. You can still type messages.',
  micStartHint: 'Start voice input',
  micStopHint: 'Pause microphone',
  partnerAka: 'Aka',
  partnerMidori: 'Midori',
  partnerLeafBoy: 'Leaf Boy',
  partnerMale: 'VRoid Man',
  partnerCreditAka: 'Aka © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditMidori: 'Midori © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditLeafBoy: 'Leaf Boy © Polygonal Mind (CC0, VRM).',
  partnerCreditMale: 'VRoid HairSample Male © Pixiv Inc. (CC0, VRM).',
  turnOffAvatar: 'Turn off avatar',
  turnOnAvatar: 'Turn on avatar',
  avatarOffLabel: 'Avatar is off',
};

const EXTRAS_VI: AvatarExtras = {
  showAvatar: 'Hiện avatar',
  hideAvatar: 'Ẩn avatar',
  avatarTitle: 'Nhân vật & Camera',
  avatarSample: 'Miko',
  avatarLoading: 'Đang tải avatar…',
  avatarReady: 'Sẵn sàng',
  avatarOpenFile: '.vrm / .inx / .mavatar',
  avatarUseSample: 'Dùng Miko',
  avatarDropHint: 'Kéo thả tệp .vrm, .inx hoặc .mavatar vào khung này để thay nhân vật.',
  avatarDropHere: 'Thả tệp .vrm / .inx / .mavatar để mở',
  avatarLoadError: 'Không thể mở tệp này. Hãy chọn tệp .mavatar hợp lệ.',
  inochiLoadError: 'Không thể tải avatar Inochi2D (.inx). Hãy kiểm tra WebGL2 hoặc đổi sang Miko (.mavatar).',
  vrmLoadError: 'Không thể tải avatar VRM (.vrm). Hãy kiểm tra tệp .vrm hoặc đổi sang avatar khác.',
  avatarTooLarge: 'Tệp lớn hơn giới hạn 128 MiB.',
  avatarCredit: 'Miko © Yuki Shindo (AITuber OnAir).',
  avatarTerms: 'Hướng dẫn sử dụng',
  avatarPrivacy: 'Camera và nhận diện khuôn mặt chạy hoàn toàn trên trình duyệt.',
  camera: 'Camera',
  cameraDevice: 'Thiết bị camera',
  defaultDevice: 'Thiết bị mặc định',
  startCamera: 'Mở camera',
  stopCamera: 'Tắt camera',
  calibrate: 'Căn chỉnh góc mặt',
  calibrated: 'Đã lưu tư thế chuẩn',
  calibrateHint: 'Nhìn thẳng camera với mắt thư giãn và khép miệng rồi bấm Căn chỉnh.',
  bodyTracking: 'Theo dõi thân người (thử nghiệm)',
  bodyTrackingHint: 'Theo dõi vai, hông và cánh tay khi nhìn thấy rõ.',
  mirror: 'Lật gương',
  sensitivity: 'Độ nhạy',
  smoothing: 'Độ mượt',
  cameraPreview: 'Hiện xem trước camera',
  cameraStates: {
    stopped: 'Camera đang tắt',
    starting: 'Đang mở camera & mô hình…',
    running: 'Camera sẵn sàng',
    tracking: 'Đang theo dõi khuôn mặt',
    lost: 'Chưa thấy khuôn mặt, về trạng thái nghỉ',
    cameraBlocked: 'Quyền camera bị chặn. Hãy cho phép trong trình duyệt.',
    cameraUnavailable: 'Không tìm thấy camera hoặc đang được ứng dụng khác sử dụng.',
    modelError: 'Không thể khởi chạy theo dõi khuôn mặt (kiểm tra WebGL).',
  },
  backgroundStopped: 'Theo dõi tạm dừng khi tab bị ẩn. Hãy đưa cửa sổ này lên trước.',
  backgroundSlow: 'Theo dõi chậm khi tab bị ẩn.',
  background: 'Nền',
  bgNone: 'Trong suốt',
  bgStudio: 'Xanh rừng studio',
  bgGreen: 'Xanh lá (Chroma)',
  bgBlue: 'Xanh dương (Chroma)',
  bgCustom: 'Màu tùy chỉnh',
  framing: 'Khung hình',
  fitContain: 'Toàn bộ avatar',
  fitCover: 'Lấp đầy khung',
  expression: 'Biểu cảm',
  expressionHint: 'Phím 1–8 đổi biểu cảm nhanh (1 về bình thường).',
  expressions: {
    neutral: 'Bình thường',
    smile: 'Mỉm cười',
    shy: 'Ngại ngùng',
    surprise: 'Ngạc nhiên',
    halfLidded: 'Lờ đờ',
    angry: 'Giận dỗi',
    sad: 'Buồn',
    wink: 'Nháy mắt',
  },
  lightingTitle: 'Ánh sáng & Đổ bóng',
  lightingEnabled: 'Bật hiệu ứng ánh sáng',
  lightingHeight: 'Độ cao đèn',
  lightingReach: 'Độ tỏa sáng',
  lightingIntensity: 'Cường độ sáng',
  lightingAmbient: 'Ánh sáng môi trường',
  lightingColor: 'Màu đèn',
  lightingAmbientColor: 'Màu môi trường',
  lightingMode: 'Kiểu đổ bóng',
  lightingSoft: 'Mềm mại',
  lightingCel: 'Hoạt hình (Cel)',
  lightingStrength: 'Độ đậm bóng',
  lightingSoftness: 'Độ mịn bóng',
  lightingSpecular: 'Độ bóng',
  lightingRim: 'Ánh sáng viền',
  lightingDetail: 'Độ nổi nét',
  lightingShadow: 'Đổ bóng nền',
  lightingReset: 'Đặt lại ánh sáng',
  lightingHandle: 'Vị trí nguồn sáng',
  lightingHint: 'Kéo biểu tượng mặt trời trên khung avatar để đổi hướng sáng.',
  lightingOn: 'BẬT',
  micTest: 'Thử nhép môi (Mic)',
  micTestStop: 'Dừng thử mic',
  micTestHint: 'Chế độ thử khẩu hình cục bộ bằng micro khi chưa bắt đầu phiên.',
  micGain: 'Độ khuếch đại mic',
  effectsToggle: 'Hiệu ứng & ánh sáng',
  youAvatarTitle: 'Bạn (Camera)',
  partnerAvatarTitle: 'Người đối thoại (AI)',
  partnerName: 'Miko',
  partnerQipao: 'Aka',
  partnerClassic: 'Miko',
  freeAiBadge: 'AI miễn phí, Không cần key',
  noKeyNeeded: 'Dùng AI miễn phí (Gemini Nano / Pollinations), không cần API key.',
  voiceReply: 'Đọc câu trả lời',
  voiceOn: 'Giọng đọc bật',
  startSession: 'Bắt đầu trò chuyện',
  messagePlaceholder: 'Nhập tin nhắn hoặc nói qua micro…',
  fixHeard: 'Sửa câu này',
  fixHeardSend: 'Gửi lại',
  send: 'Gửi',
  listening: 'Đang nghe…',
  thinking: 'Đang nghĩ…',
  speaking: 'Đang nói…',
  replay: 'Nghe lại',
  stopSpeaking: 'Dừng đọc',
  rateLimitHint: (sec) => `AI miễn phí đang giới hạn tốc độ. Vui lòng đợi khoảng ${sec} giây rồi gửi lại.`,
  freeAiErrorHint: 'Không kết nối được AI miễn phí lúc này. Hãy thử gửi lại sau ít giây.',
  speechUnsupported: 'Trình duyệt này chưa hỗ trợ nhận diện giọng nói tự động. Bạn vẫn có thể gõ tin nhắn.',
  micStartHint: 'Bật nhận diện giọng nói',
  micStopHint: 'Tạm dừng micro',
  partnerAka: 'Aka',
  partnerMidori: 'Midori',
  partnerLeafBoy: 'Leaf Boy',
  partnerMale: 'Nam VRoid',
  partnerCreditAka: 'Aka © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditMidori: 'Midori © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditLeafBoy: 'Leaf Boy © Polygonal Mind (CC0, VRM).',
  partnerCreditMale: 'VRoid HairSample Male © Pixiv Inc. (CC0, VRM).',
  turnOffAvatar: 'Tắt avatar',
  turnOnAvatar: 'Bật avatar',
  avatarOffLabel: 'Avatar đang tắt',
};

const EXTRAS_JA: AvatarExtras = {
  showAvatar: 'アバターを表示',
  hideAvatar: 'アバターを隠す',
  avatarTitle: 'アバター & カメラ',
  avatarSample: 'ミコ',
  avatarLoading: 'アバターを読み込み中…',
  avatarReady: '準備完了',
  avatarOpenFile: '.vrm / .inx / .mavatar',
  avatarUseSample: 'ミコを使う',
  avatarDropHint: '.vrm / .inx / .mavatar ファイルをここにドロップして切り替えます。',
  avatarDropHere: '.vrm / .inx / .mavatar をドロップして開く',
  avatarLoadError: 'ファイルを開けませんでした。有効な .mavatar を選択してください。',
  inochiLoadError: 'Inochi2D (.inx) を読み込めませんでした。WebGL2 を確認するかミコに切り替えてください。',
  vrmLoadError: 'VRM (.vrm) を読み込めませんでした。ファイルを確認するか別のアバターに切り替えてください。',
  avatarTooLarge: 'ファイルサイズが 128 MiB を超えています。',
  avatarCredit: 'ミコ © Yuki Shindo (AITuber OnAir).',
  avatarTerms: '利用ガイドライン',
  avatarPrivacy: 'カメラ映像と顔トラッキングはブラウザ内でのみ処理されます。',
  camera: 'カメラ',
  cameraDevice: 'カメラデバイス',
  defaultDevice: '既定のデバイス',
  startCamera: 'カメラ開始',
  stopCamera: 'カメラ停止',
  calibrate: 'ニュートラル調整',
  calibrated: '基準姿勢を保存しました',
  calibrateHint: '自然な表情で口を閉じ、カメラを正面から見て押してください。',
  bodyTracking: '上半身の動きを追う (beta)',
  bodyTrackingHint: '肩・腰・腕が映っている場合に連動します。',
  mirror: '左右反転',
  sensitivity: '感度',
  smoothing: 'なめらかさ',
  cameraPreview: 'カメラ映像を表示',
  cameraStates: {
    stopped: 'カメラ停止中',
    starting: 'カメラとモデルを起動中…',
    running: 'カメラ準備完了',
    tracking: '顔をトラッキング中',
    lost: '顔が見つかりません, 待機姿勢へ戻ります',
    cameraBlocked: 'カメラの許可が必要です。ブラウザ設定を確認してください。',
    cameraUnavailable: 'カメラが見つからないか他のアプリが使用中です。',
    modelError: '顔トラッキングを開始できません (WebGLを確認してください)。',
  },
  backgroundStopped: 'タブが非表示のため停止中。前面に戻してください。',
  backgroundSlow: 'タブが非表示のため低速で動作中です。',
  background: '背景',
  bgNone: '透過',
  bgStudio: 'フォレストスタジオ',
  bgGreen: 'グリーン (クロマ)',
  bgBlue: 'ブルー (クロマ)',
  bgCustom: 'カスタム色',
  framing: 'フレーム',
  fitContain: '全体を表示',
  fitCover: '枠いっぱいに表示',
  expression: '表情',
  expressionHint: 'キー 1〜8 で表情を切り替え（1 で通常）。',
  expressions: {
    neutral: '通常',
    smile: '笑顔',
    shy: '照れ',
    surprise: '驚き',
    halfLidded: 'じと目',
    angry: '怒り',
    sad: '悲しみ',
    wink: 'ウィンク',
  },
  lightingTitle: 'ライト & シェーディング',
  lightingEnabled: 'ライティングを有効にする',
  lightingHeight: 'ライトの高さ',
  lightingReach: '光の広がり',
  lightingIntensity: '強さ',
  lightingAmbient: '環境光',
  lightingColor: 'ライトの色',
  lightingAmbientColor: '環境光の色',
  lightingMode: '塗り方',
  lightingSoft: 'ソフト',
  lightingCel: 'セル',
  lightingStrength: '影の強さ',
  lightingSoftness: 'なめらかさ',
  lightingSpecular: 'つや',
  lightingRim: 'リムライト',
  lightingDetail: '描線の凹凸',
  lightingShadow: '背後の影',
  lightingReset: 'リセット',
  lightingHandle: '光源の位置',
  lightingHint: 'プレビュー上の光源アイコンをドラッグして向きを変えられます。',
  lightingOn: 'ON',
  micTest: 'リップシンクテスト',
  micTestStop: 'テスト停止',
  micTestHint: 'セッション開始前にマイク音量で口パクを試せます。',
  micGain: 'マイク感度',
  effectsToggle: 'エフェクト & 光源',
  youAvatarTitle: 'あなた (カメラ)',
  partnerAvatarTitle: '対話相手 (AI)',
  partnerName: 'ミコ',
  partnerQipao: 'Aka',
  partnerClassic: 'ミコ',
  freeAiBadge: '無料AI, キー不要',
  noKeyNeeded: '無料AI（Gemini Nano / Pollinations）を使用。APIキーは不要です。',
  voiceReply: '音声で読み上げる',
  voiceOn: '読み上げオン',
  startSession: 'セッション開始',
  messagePlaceholder: 'メッセージを入力、またはマイクで話す…',
  fixHeard: 'この文を直す',
  fixHeardSend: '送り直す',
  send: '送信',
  listening: '聞き取り中…',
  thinking: '考え中…',
  speaking: '話し中…',
  replay: 'もう一度聞く',
  stopSpeaking: '停止',
  rateLimitHint: (sec) => `無料AIの送信間隔制限中です。約${sec}秒後に再送信してください。`,
  freeAiErrorHint: '無料AIに接続できませんでした。少し待って再試行してください。',
  speechUnsupported: 'このブラウザは音声入力に未対応です。テキスト入力をご利用ください。',
  micStartHint: '音声入力を開始',
  micStopHint: 'マイクを一時停止',
  partnerAka: 'Aka',
  partnerMidori: 'Midori',
  partnerLeafBoy: 'Leaf Boy',
  partnerMale: '男性 VRoid',
  partnerCreditAka: 'Aka © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditMidori: 'Midori © seagetch (CC BY 4.0, Inochi2D).',
  partnerCreditLeafBoy: 'Leaf Boy © Polygonal Mind (CC0, VRM).',
  partnerCreditMale: 'VRoid HairSample Male © Pixiv Inc. (CC0, VRM).',
  turnOffAvatar: 'アバターオフ',
  turnOnAvatar: 'アバターオン',
  avatarOffLabel: 'アバターはオフです',
};

export function getTranslationCatalog(languageCode: LanguageCode): TranslationCatalog {
  const code = normalizeLanguage(languageCode);
  const base = getTranslations(code);
  const extras =
    code === 'vi'
      ? EXTRAS_VI
      : code === 'ja'
        ? EXTRAS_JA
        : EXTRAS_EN;

  return {
    ...extras,
    appName: base.appName,
    setupAria: base.setupRegionLabel,
    liveAria: base.liveRegionLabel,
    postAria: base.recapRegionLabel,
    subtitleLine1: base.setupSubtitleLine1,
    subtitleLine2: base.setupSubtitleLine2,
    languages: base.languageLabel,
    workspaceFocus: base.workspaceFocusLabel,
    focusLabels: {
      design: base.focusDesign,
      slides: base.focusSlides,
      brainstorm: base.focusBrainstorm,
    },
    shareScreen: base.shareScreen,
    chooseScreen: base.chooseScreen,
    shareMicOnly: base.shareMicOnly,
    selectScreenStep: base.selectingScreen,
    allowMicStep: base.allowingMic,
    starting: base.starting,
    screenShareDesktopOnly: base.desktopOnlyScreenNote,
    noScreenShared: base.noScreenSharedNote,
    micBlockedBanner: base.micBlockedBanner,
    disclaimer: base.privacyDisclaimer,
    recapBadge: base.postProcessedBy,
    sessionRecap: base.sessionRecap,
    copyTakeaways: base.copyTakeaways,
    copied: base.copied,
    savedSnapshots: base.savedSnapshots,
    noSnapshots: base.noSnapshots,
    sources: base.sourcesLabel,
    noSearches: base.noSearches,
    takeaways: base.takeaways,
    generatingTakeaways: formatMessage(base.generatingTakeaways, { model: '' }).replace(/\s*[….]+\s*$/, '').trim(),
    noTakeaways: base.noTakeaways,
    newSession: base.newSession,
    downloadNotes: base.downloadNotes,
    downloadImage: base.downloadImage,
    close: base.close,
    apiKey: base.apiKey,
    addApiKey: base.addApiKey,
    selectApiKey: base.selectApiKey,
    changeApiKey: base.changeApiKey,
    keyModalTitleConnected: base.keyModalTitleConnected,
    keyModalTitleMissing: base.keyModalTitleMissing,
    smartAiBadge: base.smartAiBadge,
    keyModalOptional: base.keyModalOptional,
    keyModalPrivacy: base.keyModalPrivacy,
    keyModalSave: base.keyModalSave,
    keyModalSaving: base.keyModalSaving,
    keyModalRemoveKey: base.keyModalRemoveKey,
    keyModalInvalid: base.keyModalInvalid,
    keyModalVerifyInvalid: base.keyModalVerifyInvalid,
    keyModalGetKey: base.keyModalGetKey,
    keyModalToggleVisibility: base.keyModalToggleVisibility,
    snapshotCount: (n: number) =>
      n === 1 ? base.snapshotSingle : formatMessage(base.snapshotPlural, { count: n }),
    durationLessThanMin: base.durationLtOneMin,
    durationMinutes: (n: number) => formatMessage(base.durationMin, { count: n }),
    you: base.speakerYou,
    gemini: 'Miko',
    ready: base.speakerReady,
    disconnected: base.speakerDisconnected,
    captionsPlaceholder: base.captionsEmpty,
    mute: base.mute,
    unmute: base.unmute,
    switchWindow: base.switchWindow,
    saveSnapshot: base.saveSnapshot,
    savedToRecap: (n: number) => formatMessage(base.savedToRecapCount, { count: n }),
    saveSnapshotCount: (n: number) => formatMessage(base.saveSnapshotCount, { count: n }),
    saveSnapshotTitle: base.saveSnapshotTitle,
    popOut: base.popOut,
    end: base.endSession,
    pipPlaceholder: base.pipPlaceholder,
    bringBack: base.bringBack,
    reconnect: base.reconnect,
  };
}
