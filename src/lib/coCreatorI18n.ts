/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Localized UI strings for Proactive Co-Creator & non-crypto Game Portal Ops (vi / ja / en).

import { normalizeLanguage, type LanguageCode } from './languages.js';

export interface CoCreatorProjectStrings {
  heading: string;
  subtitle: string;
  empty: string;
  openBtn: string;
  renameBtn: string;
  saveRenameBtn: string;
  cancelRenameBtn: string;
  deleteBtn: string;
  renameInputLabel: string;
  activeTag: string;
  endedTag: string;
  draftTag: string;
  historyMeta: (pins: number, notes: number) => string;
  updatedMeta: (when: string) => string;
  savedHint: string;
}

export interface CoCreatorStrings {
  badge: string;
  title: string;
  subtitle: string;
  freeBadge: string;
  historyBtn: string;
  sendToPartnerBtn: string;
  syncTitle: string;
  syncHint: string;
  syncChatBadge: (count: number) => string;
  syncFromChatBtn: string;
  syncFollowTag: string;
  chatEmptyHint: string;
  syncYouLabel: string;
  modes: {
    image: string;
    story: string;
    video: string;
    'game-portal': string;
  };
  proactivenessLabel: string;
  proactivenessLevels: {
    low: string;
    medium: string;
    high: string;
  };
  briefLabel: string;
  briefPlaceholder: string;
  analyzeBtn: string;
  analyzingBtn: string;
  refineBtn: string;
  refiningBtn: string;
  adviceBtn: string;
  advisingBtn: string;
  tabs: {
    clarify: string;
    graph: string;
    attributes: string;
  };
  clarifyEmpty: string;
  questionProgress: (current: number, total: number) => string;
  customAnswerPlaceholder: string;
  saveAnswerBtn: string;
  skipBtn: string;
  prevBtn: string;
  nextBtn: string;
  answeredTag: string;
  skippedTag: string;
  graphHint: string;
  selectedNodeLabel: string;
  addAttributeBtn: string;
  attrNamePlaceholder: string;
  attrValuePlaceholder: string;
  relationshipsLabel: string;
  adviceHeading: string;
  adviceEmpty: string;
  adviceRecommendations: string;
  adviceRisks: string;
  adviceNextSteps: string;
  copyAdviceBtn: string;
  copiedLabel: string;
  engineLabels: {
    'gemini-key': string;
    'gemini-nano': string;
    pollinations: string;
    local: string;
  };
  reviewModalTitle: string;
  reviewOriginalLabel: string;
  reviewRefinedLabel: string;
  applyBriefBtn: string;
  closeBtn: string;
  historyModalTitle: string;
  historyEmpty: string;
  restoreBtn: string;
  deleteBtn: string;
  exportJsonBtn: string;
  clearAllBtn: string;
  projects: CoCreatorProjectStrings;
  ops: {
    title: string;
    subtitle: string;
    subTabs: {
      ledger: string;
      pricing: string;
      gate: string;
    };
    kpis: {
      totalRevenue: string;
      ordersCount: string;
      delayedOrders: string;
      paymentRails: string;
    };
    filterAll: string;
    filterDelayed: string;
    reconcileAllBtn: string;
    reconcileOneBtn: string;
    tableHeaders: {
      id: string;
      city: string;
      item: string;
      rail: string;
      amount: string;
      status: string;
      action: string;
    };
    statusSettled: string;
    statusDelayed: string;
    pricingSessions: string;
    pricingReward: string;
    pricingStudioPrice: string;
    pricingRail: string;
    pricingGross: string;
    pricingPayouts: string;
    pricingFee: string;
    pricingNet: string;
    bankTransferLabel: string;
    creditCardLabel: string;
    gatePass: string;
    gateHold: string;
    gateCrash: string;
    gateCompletion: string;
    gateRetention: string;
    gateSession: string;
    applySpecsBtn: string;
  };
}

const VI_STRINGS: CoCreatorStrings = {
  badge: 'Co-Creator, Chỉ tiền pháp định',
  title: 'Không gian phân tích & tư vấn AI miễn phí',
  subtitle:
    'Tách ý tưởng thành biểu đồ niềm tin, đặt câu hỏi làm rõ và nhận tư vấn thực tế ngay dưới màn hình làm việc — không cần API key.',
  freeBadge: 'AI miễn phí, Không cần key',
  historyBtn: 'Lịch sử',
  sendToPartnerBtn: 'Gửi tới Miko AI',
  syncTitle: 'Đồng bộ với cuộc trò chuyện trực tiếp',
  syncHint:
    'Miko ở trên đọc cùng brief, câu trả lời và tư vấn này. Cuộc trò chuyện tự cập nhật brief bên dưới cho đến khi bạn tự sửa brief.',
  syncChatBadge: (count: number) => `${count} lượt trò chuyện đã đồng bộ`,
  syncFromChatBtn: 'Cho Brief theo cuộc trò chuyện',
  syncFollowTag: 'Đang tự cập nhật từ cuộc trò chuyện',
  chatEmptyHint:
    'Chưa có lượt trò chuyện nào. Hãy nhắn cho Miko ở phía trên — nội dung sẽ tự đồng bộ xuống đây.',
  syncYouLabel: 'Bạn',
  modes: {
    image: 'Hình ảnh',
    story: 'Câu chuyện',
    video: 'Video',
    'game-portal': 'Cổng Game',
  },
  proactivenessLabel: 'Độ chủ động',
  proactivenessLevels: {
    low: 'Nhẹ',
    medium: 'Cân bằng',
    high: 'Sâu',
  },
  briefLabel: 'Mô tả / Brief đang phân tích',
  briefPlaceholder: 'Nhập ý tưởng, kịch bản hoặc kế hoạch cần phân tích…',
  analyzeBtn: 'Phân tích & Làm rõ',
  analyzingBtn: 'Đang phân tích…',
  refineBtn: 'Tinh chỉnh Brief',
  refiningBtn: 'Đang tinh chỉnh…',
  adviceBtn: 'Tư vấn AI miễn phí',
  advisingBtn: 'Đang tư vấn…',
  tabs: {
    clarify: 'Làm rõ',
    graph: 'Biểu đồ niềm tin',
    attributes: 'Thuộc tính',
  },
  clarifyEmpty: 'Bấm "Phân tích & Làm rõ" để tạo câu hỏi gợi mở cho brief của bạn.',
  questionProgress: (current, total) => `Câu ${current}/${total}`,
  customAnswerPlaceholder: 'Hoặc nhập câu trả lời riêng…',
  saveAnswerBtn: 'Lưu trả lời',
  skipBtn: 'Bỏ qua',
  prevBtn: 'Trước',
  nextBtn: 'Tiếp',
  answeredTag: 'Đã trả lời',
  skippedTag: 'Đã bỏ qua',
  graphHint: 'Chạm vào nút bất kỳ để xem hoặc chỉnh sửa thuộc tính trực tiếp.',
  selectedNodeLabel: 'Nút đang chọn',
  addAttributeBtn: 'Thêm thuộc tính',
  attrNamePlaceholder: 'Tên thuộc tính',
  attrValuePlaceholder: 'Giá trị mới',
  relationshipsLabel: 'Mối liên hệ',
  adviceHeading: 'Tư vấn từ AI miễn phí',
  adviceEmpty: 'Bấm "Tư vấn AI miễn phí" để nhận đề xuất, rủi ro cần lưu ý và bước tiếp theo.',
  adviceRecommendations: 'Đề xuất chính',
  adviceRisks: 'Lưu ý & Rủi ro',
  adviceNextSteps: 'Bước tiếp theo',
  copyAdviceBtn: 'Sao chép tư vấn',
  copiedLabel: 'Đã sao chép',
  engineLabels: {
    'gemini-key': 'Gemini AI (API key của bạn)',
    'gemini-nano': 'Gemini Nano (trên máy)',
    pollinations: 'Pollinations Free AI',
    local: 'Bộ phân tích cục bộ',
  },
  reviewModalTitle: 'So sánh & áp dụng Brief đã tinh chỉnh',
  reviewOriginalLabel: 'Bản gốc',
  reviewRefinedLabel: 'Bản đã tinh chỉnh',
  applyBriefBtn: 'Áp dụng vào Brief',
  closeBtn: 'Đóng',
  historyModalTitle: 'Lịch sử phiên Co-Creator',
  historyEmpty: 'Chưa có phiên nào được lưu. Mỗi lần phân tích hoặc tư vấn sẽ tự lưu tại đây.',
  restoreBtn: 'Khôi phục',
  deleteBtn: 'Xóa',
  exportJsonBtn: 'Xuất JSON',
  clearAllBtn: 'Xóa tất cả',
  projects: {
    heading: 'Dự án đã lưu',
    subtitle:
      'Mỗi phiên làm việc tạo một dự án lưu trong IndexedDB theo mã khách ẩn danh của thiết bị. Mở lại bất cứ lúc nào để tiếp tục với Co-Creator.',
    empty: 'Chưa có dự án nào. Bắt đầu một phiên hoặc chỉnh sửa brief trong Co-Creator để tạo dự án đầu tiên.',
    openBtn: 'Mở lại',
    renameBtn: 'Đổi tên',
    saveRenameBtn: 'Lưu tên',
    cancelRenameBtn: 'Hủy',
    deleteBtn: 'Xóa',
    renameInputLabel: 'Tên dự án',
    activeTag: 'Đang mở',
    endedTag: 'Đã kết thúc',
    draftTag: 'Bản nháp Co-Creator',
    historyMeta: (pins, notes) => `${pins} ảnh chụp, ${notes} điểm chính`,
    updatedMeta: (when) => `Cập nhật ${when}`,
    savedHint: 'Tự động lưu vào dự án',
  },
  ops: {
    title: 'Vận hành Cổng Game (Chỉ Fiat)',
    subtitle: 'Quản lý sổ đơn hàng bằng thẻ tín dụng, chuyển khoản ngân hàng và điểm cổng game.',
    subTabs: {
      ledger: 'Sổ cái 2026',
      pricing: 'Tính giá B2B',
      gate: 'Voodoo Gate',
    },
    kpis: {
      totalRevenue: 'Tổng doanh thu',
      ordersCount: 'Tổng đơn hàng',
      delayedOrders: 'Đơn đang trễ',
      paymentRails: 'Kênh thanh toán',
    },
    filterAll: 'Tất cả',
    filterDelayed: 'Đang trễ',
    reconcileAllBtn: 'Đối soát tất cả đơn trễ',
    reconcileOneBtn: 'Đối soát',
    tableHeaders: {
      id: 'Mã đơn',
      city: 'Thị trường',
      item: 'Gói sản phẩm',
      rail: 'Kênh Fiat',
      amount: 'Số tiền',
      status: 'Trạng thái',
      action: 'Thao tác',
    },
    statusSettled: 'Đã tất toán',
    statusDelayed: 'Đang trễ',
    pricingSessions: 'Số phiên playtest',
    pricingReward: 'Thù lao tester (USD)',
    pricingStudioPrice: 'Giá thu studio (USD/phiên)',
    pricingRail: 'Kênh thanh toán',
    pricingGross: 'Doanh thu gộp',
    pricingPayouts: 'Chi trả tester',
    pricingFee: 'Phí cổng thanh toán',
    pricingNet: 'Biên lợi nhuận ròng',
    bankTransferLabel: 'Chuyển khoản ngân hàng (0.8% + $1.50)',
    creditCardLabel: 'Thẻ tín dụng (2.9% + $0.30/phiên)',
    gatePass: 'ĐẠT NGƯỠNG — Sẵn sàng mở rộng',
    gateHold: 'TẠM GIỮ — Cần cải thiện chỉ số',
    gateCrash: 'Tỷ lệ lỗi (Crash Rate ≤ 1.5%)',
    gateCompletion: 'Tỷ lệ hoàn thành (≥ 65%)',
    gateRetention: 'Giữ chân D1 (≥ 32%)',
    gateSession: 'Thời lượng trung bình (≥ 4.5 phút)',
    applySpecsBtn: 'Áp dụng thông số vào Brief',
  },
};

const JA_STRINGS: CoCreatorStrings = {
  badge: 'Co-Creator, 法定通貨のみ',
  title: '無料AI 分析＆相談ワークスペース',
  subtitle:
    '作業画面のすぐ下でアイデアをビリーフグラフに整理し、確認質問や実践アドバイスを受け取れます（APIキー不要）。',
  freeBadge: '無料AI, キー不要',
  historyBtn: '履歴',
  sendToPartnerBtn: 'Miko AIへ送信',
  syncTitle: 'ライブ会話と同期',
  syncHint:
    '上のミコは同じブリーフ・回答・アドバイスを共有します。ブリーフは手動で編集するまで会話に合わせて自動更新されます。',
  syncChatBadge: (count: number) => `${count} 件の会話を同期済み`,
  syncFromChatBtn: 'ブリーフを会話に合わせる',
  syncFollowTag: '会話から自動更新中',
  chatEmptyHint: '会話はまだありません。上でミコに話しかけると自動的にここへ同期されます。',
  syncYouLabel: 'あなた',
  modes: {
    image: '画像',
    story: 'ストーリー',
    video: '動画',
    'game-portal': 'ゲームポータル',
  },
  proactivenessLabel: '提案の積極度',
  proactivenessLevels: {
    low: '控えめ',
    medium: '標準',
    high: '詳細',
  },
  briefLabel: '分析中のブリーフ / 要望',
  briefPlaceholder: 'アイデア、脚本、運営計画などを入力してください…',
  analyzeBtn: '分析して整理',
  analyzingBtn: '分析中…',
  refineBtn: 'ブリーフを改善',
  refiningBtn: '改善中…',
  adviceBtn: '無料AIアドバイス',
  advisingBtn: '生成中…',
  tabs: {
    clarify: '質問で整理',
    graph: 'ビリーフグラフ',
    attributes: '属性',
  },
  clarifyEmpty: '「分析して整理」を押して確認質問を生成してください。',
  questionProgress: (current, total) => `質問 ${current}/${total}`,
  customAnswerPlaceholder: 'または自由に入力…',
  saveAnswerBtn: '回答を保存',
  skipBtn: 'スキップ',
  prevBtn: '前へ',
  nextBtn: '次へ',
  answeredTag: '回答済み',
  skippedTag: 'スキップ',
  graphHint: 'ノードをクリックして属性を確認・編集できます。',
  selectedNodeLabel: '選択中のノード',
  addAttributeBtn: '属性を追加',
  attrNamePlaceholder: '属性名',
  attrValuePlaceholder: '値',
  relationshipsLabel: '関係性',
  adviceHeading: '無料AIからのアドバイス',
  adviceEmpty: '「無料AIアドバイス」を押すと推奨策・注意点・次の行動を表示します。',
  adviceRecommendations: '主な提案',
  adviceRisks: '注意点・リスク',
  adviceNextSteps: '次のステップ',
  copyAdviceBtn: '提案をコピー',
  copiedLabel: 'コピー済み',
  engineLabels: {
    'gemini-key': 'Gemini AI（あなたのAPIキー）',
    'gemini-nano': 'Gemini Nano（ローカル）',
    pollinations: 'Pollinations Free AI',
    local: 'ローカル分析エンジン',
  },
  reviewModalTitle: '改善ブリーフの確認と適用',
  reviewOriginalLabel: '元のブリーフ',
  reviewRefinedLabel: '改善後のブリーフ',
  applyBriefBtn: 'ブリーフに反映',
  closeBtn: '閉じる',
  historyModalTitle: 'Co-Creator セッション履歴',
  historyEmpty: '保存されたセッションはまだありません。',
  restoreBtn: '復元',
  deleteBtn: '削除',
  exportJsonBtn: 'JSON出力',
  clearAllBtn: 'すべて削除',
  projects: {
    heading: '保存されたプロジェクト',
    subtitle:
      '作業セッションごとに 1 つのプロジェクトが端末の匿名ゲスト ID に紐づいて IndexedDB に保存されます。いつでも開き直して Co-Creator を続けられます。',
    empty: 'プロジェクトはまだありません。セッションを始めるか Co-Creator でブリーフを編集すると作成されます。',
    openBtn: '開く',
    renameBtn: '名前を変更',
    saveRenameBtn: '名前を保存',
    cancelRenameBtn: 'キャンセル',
    deleteBtn: '削除',
    renameInputLabel: 'プロジェクト名',
    activeTag: '開いています',
    endedTag: '終了済み',
    draftTag: 'Co-Creator ドラフト',
    historyMeta: (pins, notes) => `スナップショット ${pins} 件、要点 ${notes} 件`,
    updatedMeta: (when) => `更新日時 ${when}`,
    savedHint: 'プロジェクトに自動保存',
  },
  ops: {
    title: 'ゲームポータル運営（法定通貨のみ）',
    subtitle: 'クレジットカード、銀行振込、ポータルクレジットで注文台帳を管理。',
    subTabs: {
      ledger: '2026台帳',
      pricing: 'B2B価格試算',
      gate: 'Voodoo Gate',
    },
    kpis: {
      totalRevenue: '総売上',
      ordersCount: '注文件数',
      delayedOrders: '遅延件数',
      paymentRails: '決済手段',
    },
    filterAll: 'すべて',
    filterDelayed: '遅延中',
    reconcileAllBtn: '遅延注文をすべて照合',
    reconcileOneBtn: '照合',
    tableHeaders: {
      id: '注文ID',
      city: '市場',
      item: '商品名',
      rail: '決済方法',
      amount: '金額',
      status: '状態',
      action: '操作',
    },
    statusSettled: '精算済',
    statusDelayed: '遅延',
    pricingSessions: 'プレイテスト回数',
    pricingReward: 'テスター報酬 (USD)',
    pricingStudioPrice: 'スタジオ単価 (USD/回)',
    pricingRail: '決済手段',
    pricingGross: '総売上',
    pricingPayouts: '報酬総額',
    pricingFee: '決済手数料',
    pricingNet: '純利益',
    bankTransferLabel: '銀行振込 (0.8% + $1.50)',
    creditCardLabel: 'クレジットカード (2.9% + $0.30/回)',
    gatePass: '合格 — スケール準備完了',
    gateHold: '保留 — 指標の改善が必要',
    gateCrash: 'クラッシュ率 (≤ 1.5%)',
    gateCompletion: '完了率 (≥ 65%)',
    gateRetention: 'D1継続率 (≥ 32%)',
    gateSession: '平均プレイ時間 (≥ 4.5分)',
    applySpecsBtn: '数値をブリーフへ適用',
  },
};

const EN_STRINGS: CoCreatorStrings = {
  badge: 'Co-Creator, Fiat Only',
  title: 'Free AI analysis & consultation studio',
  subtitle:
    'Map your brief into a belief graph, answer focused clarifying questions, and get practical advice right beneath your live workspace — no API key needed.',
  freeBadge: 'Free AI, No key',
  historyBtn: 'History',
  sendToPartnerBtn: 'Send to Miko AI',
  syncTitle: 'Synced with the live conversation',
  syncHint:
    'Miko above reads the same brief, answers and advice. The conversation keeps the brief below up to date until you edit it yourself.',
  syncChatBadge: (count: number) => `${count} chat turns synced`,
  syncFromChatBtn: 'Let brief follow conversation',
  syncFollowTag: 'Updating from the conversation',
  chatEmptyHint: 'No conversation yet. Message Miko above and it will sync down here automatically.',
  syncYouLabel: 'You',
  modes: {
    image: 'Image',
    story: 'Story',
    video: 'Video',
    'game-portal': 'Game Portal',
  },
  proactivenessLabel: 'Proactiveness',
  proactivenessLevels: {
    low: 'Light',
    medium: 'Balanced',
    high: 'Deep',
  },
  briefLabel: 'Active brief',
  briefPlaceholder: 'Describe the concept, script, or operations plan to analyze…',
  analyzeBtn: 'Analyze & Clarify',
  analyzingBtn: 'Analyzing…',
  refineBtn: 'Refine Brief',
  refiningBtn: 'Refining…',
  adviceBtn: 'Free AI Advice',
  advisingBtn: 'Thinking…',
  tabs: {
    clarify: 'Clarifications',
    graph: 'Belief Graph',
    attributes: 'Attributes',
  },
  clarifyEmpty: 'Click "Analyze & Clarify" to generate targeted questions for this brief.',
  questionProgress: (current, total) => `Question ${current}/${total}`,
  customAnswerPlaceholder: 'Or write your own answer…',
  saveAnswerBtn: 'Save answer',
  skipBtn: 'Skip',
  prevBtn: 'Previous',
  nextBtn: 'Next',
  answeredTag: 'Answered',
  skippedTag: 'Skipped',
  graphHint: 'Select any node to inspect or edit its attributes directly.',
  selectedNodeLabel: 'Selected node',
  addAttributeBtn: 'Add attribute',
  attrNamePlaceholder: 'Attribute name',
  attrValuePlaceholder: 'Value',
  relationshipsLabel: 'Relationships',
  adviceHeading: 'Free AI Advice',
  adviceEmpty: 'Click "Free AI Advice" for tailored recommendations, risks, and next steps.',
  adviceRecommendations: 'Recommendations',
  adviceRisks: 'Risks & watchouts',
  adviceNextSteps: 'Next steps',
  copyAdviceBtn: 'Copy advice',
  copiedLabel: 'Copied',
  engineLabels: {
    'gemini-key': 'Gemini AI (your API key)',
    'gemini-nano': 'Gemini Nano (on-device)',
    pollinations: 'Pollinations Free AI',
    local: 'Local analyzer',
  },
  reviewModalTitle: 'Review Refined Brief',
  reviewOriginalLabel: 'Original brief',
  reviewRefinedLabel: 'Refined brief',
  applyBriefBtn: 'Apply to brief',
  closeBtn: 'Close',
  historyModalTitle: 'Co-Creator Session History',
  historyEmpty: 'No saved sessions yet. Each analysis or advice run is stored locally.',
  restoreBtn: 'Restore',
  deleteBtn: 'Delete',
  exportJsonBtn: 'Export JSON',
  clearAllBtn: 'Clear all',
  projects: {
    heading: 'Saved projects',
    subtitle:
      'Each work session creates one project stored in IndexedDB under this device’s anonymous guest ID. Reopen any of them to keep working with the Co-Creator.',
    empty: 'No projects yet. Start a session or edit a brief in the Co-Creator to create your first project.',
    openBtn: 'Open',
    renameBtn: 'Rename',
    saveRenameBtn: 'Save name',
    cancelRenameBtn: 'Cancel',
    deleteBtn: 'Delete',
    renameInputLabel: 'Project name',
    activeTag: 'Open now',
    endedTag: 'Ended',
    draftTag: 'Co-Creator draft',
    historyMeta: (pins, notes) => `${pins} snapshots, ${notes} takeaways`,
    updatedMeta: (when) => `Updated ${when}`,
    savedHint: 'Auto-saved to project',
  },
  ops: {
    title: 'Game Portal Ops (Fiat Only)',
    subtitle: 'Reconcile orders settled via Credit Card, Bank Transfer, and Portal Credits.',
    subTabs: {
      ledger: '2026 Ledger',
      pricing: 'B2B Pricing',
      gate: 'Voodoo Gate',
    },
    kpis: {
      totalRevenue: 'Gross revenue',
      ordersCount: 'Orders',
      delayedOrders: 'Delayed',
      paymentRails: 'Payment rails',
    },
    filterAll: 'All',
    filterDelayed: 'Delayed',
    reconcileAllBtn: 'Reconcile all delayed',
    reconcileOneBtn: 'Reconcile',
    tableHeaders: {
      id: 'Order ID',
      city: 'Market',
      item: 'Item',
      rail: 'Fiat Rail',
      amount: 'Amount',
      status: 'Status',
      action: 'Action',
    },
    statusSettled: 'Settled',
    statusDelayed: 'Delayed',
    pricingSessions: 'Playtest sessions',
    pricingReward: 'Tester reward (USD)',
    pricingStudioPrice: 'Studio price (USD/session)',
    pricingRail: 'Settlement rail',
    pricingGross: 'Gross revenue',
    pricingPayouts: 'Tester payouts',
    pricingFee: 'Payment fee',
    pricingNet: 'Net margin',
    bankTransferLabel: 'Bank Transfer (0.8% + $1.50)',
    creditCardLabel: 'Credit Card (2.9% + $0.30/session)',
    gatePass: 'PASS — Ready to scale',
    gateHold: 'HOLD — Tune key metrics',
    gateCrash: 'Crash rate (≤ 1.5%)',
    gateCompletion: 'Completion rate (≥ 65%)',
    gateRetention: 'D1 retention (≥ 32%)',
    gateSession: 'Avg session (≥ 4.5 min)',
    applySpecsBtn: 'Apply specs to brief',
  },
};

export function getCoCreatorStrings(language: LanguageCode): CoCreatorStrings {
  const code = normalizeLanguage(language);
  if (code === 'vi') return VI_STRINGS;
  if (code === 'ja') return JA_STRINGS;
  return EN_STRINGS;
}
