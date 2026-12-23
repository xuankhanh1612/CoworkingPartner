/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Proactive Co-Creator pure logic + keyless free AI integration (zero AI API key).
// Strictly excludes cryptocurrency / Solana / USDC / USDT / Pump.fun / Raydium rails.

import { FREE_AI_TIMEOUT_MS, freeAiCompleteDetailed, type FreeAiEngineKind } from './freeAi.ts';
import { clipMiddle } from './promptBudget.ts';
import { getUserApiKey } from './userApiKey.ts';
import { getLanguageInfo, normalizeLanguage, type LanguageCode } from './languages.js';
import { getCoCreatorStrings } from './coCreatorI18n.ts';

export type CoCreatorMode = 'image' | 'story' | 'video' | 'game-portal';
export type Proactiveness = 'low' | 'medium' | 'high';
export type FiatPaymentRail = 'Credit Card' | 'Bank Transfer' | 'Portal Credits';

export const CO_CREATOR_MODES: readonly CoCreatorMode[] = [
  'image',
  'story',
  'video',
  'game-portal',
] as const;

export const NON_CRYPTO_RAILS: readonly FiatPaymentRail[] = [
  'Credit Card',
  'Bank Transfer',
  'Portal Credits',
] as const;

export const CO_CREATOR_HISTORY_KEY = 'coworking-cocreator-history-v1';

export interface BeliefAttribute {
  name: string;
  value: string;
  /** Added by hand in the panel, so Miko must be told about it. */
  byUser?: boolean;
}

export interface BeliefEntity {
  id: string;
  name: string;
  kind: 'subject' | 'style' | 'context' | 'constraint' | 'goal';
  attributes: BeliefAttribute[];
}

export interface BeliefRelationship {
  id: string;
  source: string;
  target: string;
  label: string;
}

export interface BeliefState {
  entities: BeliefEntity[];
  relationships: BeliefRelationship[];
  summary: string;
}

export interface ClarificationItem {
  id: string;
  question: string;
  options: string[];
  answer?: string;
  skipped?: boolean;
}

export interface AdviceCard {
  title: string;
  summary: string;
  recommendations: string[];
  risks: string[];
  nextSteps: string[];
  engine: FreeAiEngineKind;
  generatedAt: string;
}

export interface GamePortalOrder {
  id: string;
  city: string;
  game: string;
  item: string;
  rail: FiatPaymentRail;
  amount: number;
  status: 'Settled' | 'Delayed';
  rating: number;
  receiptRef: string;
}

export interface B2bPricingInput {
  sessionsCount: number;
  testerRewardUsd: number;
  studioPricePerSession: number;
  payoutRail: 'bank-transfer' | 'credit-card';
}

export interface B2bPricingResult {
  grossRevenue: number;
  testerPayouts: number;
  railFee: number;
  netMargin: number;
  marginPercent: number;
}

export interface VoodooGateInput {
  crashRate: number;
  completionRate: number;
  d1Retention: number;
  avgSessionMin: number;
}

export interface VoodooGateResult {
  passed: boolean;
  checks: {
    crashOk: boolean;
    completionOk: boolean;
    retentionOk: boolean;
    sessionOk: boolean;
  };
  score: number;
}

export interface CoCreatorHistoryEntry {
  id: string;
  createdAt: string;
  mode: CoCreatorMode;
  prompt: string;
  refinedPrompt: string | null;
  belief: BeliefState;
  clarifications: ClarificationItem[];
  advice: AdviceCard | null;
}

/** One turn of the live conversation with Miko, mirrored into the Co-Creator. */
export interface CoCreatorChatTurn {
  /** Stable list key; missing on turns stored by earlier versions. */
  id?: string;
  role: 'user' | 'assistant';
  text: string;
}

/** Working context the live partner (Miko) and the Co-Creator share. */
export interface CoCreatorContextState {
  mode: CoCreatorMode;
  prompt: string;
  promptTouched?: boolean;
  refinedPrompt?: string | null;
  belief?: BeliefState | null;
  clarifications?: ClarificationItem[];
  advice?: AdviceCard | null;
}

export const GAME_PORTAL_ORDERS: readonly GamePortalOrder[] = [
  { id: 'GP-2026-9024', city: 'Los Angeles', game: 'Drift Horizon', item: 'Season Apex Bundle', rail: 'Credit Card', amount: 149.0, status: 'Settled', rating: 5, receiptRef: 'rcpt_9a4f...c12e' },
  { id: 'GP-2026-9023', city: 'TP.HCM', game: 'CyberQuest RPG', item: '12,000 Cyber Gems', rail: 'Bank Transfer', amount: 99.99, status: 'Settled', rating: 5, receiptRef: 'rcpt_8b1d...7f02' },
  { id: 'GP-2026-9022', city: 'TP.HCM', game: 'CyberQuest RPG', item: 'Mythic Relic Pack', rail: 'Bank Transfer', amount: 115.0, status: 'Delayed', rating: 2, receiptRef: 'pending_sync_01' },
  { id: 'GP-2026-9021', city: 'Seoul', game: 'Pro League', item: 'Qualifier Escrow Pass', rail: 'Bank Transfer', amount: 249.0, status: 'Settled', rating: 5, receiptRef: 'rcpt_4c9e...22a1' },
  { id: 'GP-2026-9020', city: 'Tokyo', game: 'CyberQuest RPG', item: 'Guild Starter Pass', rail: 'Credit Card', amount: 74.0, status: 'Settled', rating: 5, receiptRef: 'rcpt_3e7a...901b' },
  { id: 'GP-2026-9019', city: 'Los Angeles', game: 'Drift Horizon', item: 'Turbo Kit + Skin', rail: 'Credit Card', amount: 89.9, status: 'Settled', rating: 4, receiptRef: 'rcpt_2d1c...55e4' },
  { id: 'GP-2026-9018', city: 'TP.HCM', game: 'CyberQuest RPG', item: '12,000 Cyber Gems', rail: 'Bank Transfer', amount: 99.99, status: 'Settled', rating: 5, receiptRef: 'rcpt_1f8b...44d9' },
  { id: 'GP-2026-9017', city: 'Tokyo', game: 'Drift Horizon', item: 'Battle Pass Pro', rail: 'Credit Card', amount: 60.0, status: 'Settled', rating: 4, receiptRef: 'rcpt_0a6d...18c3' },
  { id: 'GP-2026-9016', city: 'Los Angeles', game: 'CyberQuest RPG', item: 'Arena Ticket Pack', rail: 'Portal Credits', amount: 60.0, status: 'Settled', rating: 4, receiptRef: 'rcpt_7c3e...81a0' },
  { id: 'GP-2026-9015', city: 'Seoul', game: 'Drift Horizon', item: 'Creator Cup Entry', rail: 'Credit Card', amount: 123.0, status: 'Settled', rating: 4, receiptRef: 'rcpt_6b2f...09f1' },
  { id: 'GP-2026-9014', city: 'Tokyo', game: 'CyberQuest RPG', item: 'Collector Chest', rail: 'Credit Card', amount: 130.0, status: 'Delayed', rating: 1, receiptRef: 'pending_sync_02' },
  { id: 'GP-2026-9013', city: 'Seoul', game: 'CyberQuest RPG', item: 'Starter Credits', rail: 'Portal Credits', amount: 44.98, status: 'Settled', rating: 4, receiptRef: 'rcpt_5e0a...33b7' },
];

export const DEFAULT_CO_CREATOR_PROMPTS: Record<'vi' | 'ja' | 'en', Record<CoCreatorMode, string>> = {
  vi: {
    image:
      'Thiết kế poster ra mắt sản phẩm studio sáng tạo tối giản, ánh sáng studio ấm, điểm nhấn màu vàng nghệ trên nền xanh rừng sâu.',
    story:
      'Viết kịch bản mở đầu 3 hồi cho một nhà thiết kế độc lập hợp tác với cộng sự giọng nói AI trong một đêm trước ngày ra mắt.',
    video:
      'Lên ý tưởng storyboard 45 giây giới thiệu giao diện làm việc thời gian thực trên desktop và mobile với nhịp dựng nhanh, dễ hiểu.',
    'game-portal':
      'Đánh giá kế hoạch vận hành cổng game B2B 2026 tại TP.HCM, Tokyo, Seoul và Los Angeles với thanh toán thẻ tín dụng, chuyển khoản ngân hàng và điểm cổng game.',
  },
  ja: {
    image:
      '深いフォレストグリーン背景にマスタードイエローのアクセントを効かせた、ミニマルなクリエイティブスタジオの製品ポスター。',
    story:
      'ローンチ前夜に音声AIパートナーと協働するインディーズデザイナーの3幕構成オープニング脚本。',
    video:
      'デスクトップとモバイルでのリアルタイム共同作業UIを分かりやすく紹介する45秒のプロモーション動画絵コンテ。',
    'game-portal':
      'クレジットカード、銀行振込、ポータルクレジットのみで決済する2026年B2Bゲームポータル運営計画を分析。',
  },
  en: {
    image:
      'Minimalist creative studio launch poster on a deep forest cutting-mat background with warm studio lighting and crisp mustard-yellow accents.',
    story:
      'Write a three-act opening scene about an indie product designer collaborating with a live voice partner the night before launch.',
    video:
      'Plan a crisp 45-second storyboard showcasing a real-time co-working workspace across desktop and mobile with clean motion pacing.',
    'game-portal':
      'Analyze our 2026 B2B game portal operations across Ho Chi Minh City, Tokyo, Seoul, and Los Angeles using credit card, bank transfer, and portal credits.',
  },
};

export function getDefaultPrompt(mode: CoCreatorMode, language: LanguageCode): string {
  const code = normalizeLanguage(language);
  if (code === 'vi') return DEFAULT_CO_CREATOR_PROMPTS.vi[mode];
  if (code === 'ja') return DEFAULT_CO_CREATOR_PROMPTS.ja[mode];
  return DEFAULT_CO_CREATOR_PROMPTS.en[mode];
}

const BANNED_TOKEN_PATTERN = /\b(solana|pump\.fun|raydium|usdc|usdt|crypto(?:currency)?|spl\s*token|web3\s*wallet)\b/gi;

export function sanitizeNoCryptoText(input: string): string {
  return input
    .replace(BANNED_TOKEN_PATTERN, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();
}

export function extractJsonObject<T>(raw: string): T | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const candidates: string[] = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.unshift(fenced[1].trim());

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    candidates.push(trimmed.slice(start, end + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as T;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // Try next candidate.
    }
  }
  return null;
}

export function evaluateB2bPricing(input: B2bPricingInput): B2bPricingResult {
  const sessions = Math.max(1, Math.round(input.sessionsCount));
  const reward = Math.max(0, input.testerRewardUsd);
  const price = Math.max(0, input.studioPricePerSession);
  const grossRevenue = Number((sessions * price).toFixed(2));
  const testerPayouts = Number((sessions * reward).toFixed(2));
  const feeRate = input.payoutRail === 'credit-card' ? 0.029 : 0.008;
  const fixedFee = input.payoutRail === 'credit-card' ? 0.3 * sessions : 1.5;
  const railFee = Number((grossRevenue * feeRate + fixedFee).toFixed(2));
  const netMargin = Number((grossRevenue - testerPayouts - railFee).toFixed(2));
  const marginPercent =
    grossRevenue > 0 ? Number(((netMargin / grossRevenue) * 100).toFixed(1)) : 0;

  return { grossRevenue, testerPayouts, railFee, netMargin, marginPercent };
}

export function evaluateVoodooGate(input: VoodooGateInput): VoodooGateResult {
  const checks = {
    crashOk: input.crashRate <= 1.5,
    completionOk: input.completionRate >= 65,
    retentionOk: input.d1Retention >= 32,
    sessionOk: input.avgSessionMin >= 4.5,
  };
  const passedCount = Object.values(checks).filter(Boolean).length;
  return {
    passed: passedCount === 4,
    checks,
    score: passedCount * 25,
  };
}

function localizedLabel(language: LanguageCode, vi: string, ja: string, en: string): string {
  const code = normalizeLanguage(language);
  if (code === 'vi') return vi;
  if (code === 'ja') return ja;
  return en;
}

export const CO_CREATOR_CHAT_LIMIT = 24;

/** Keep the shared live chat thread bounded and free of banned token wording. */
export function appendCoCreatorChatTurn(
  turns: CoCreatorChatTurn[],
  turn: CoCreatorChatTurn,
  limit = CO_CREATOR_CHAT_LIMIT,
): CoCreatorChatTurn[] {
  const text = sanitizeNoCryptoText(turn.text || '').trim().slice(0, 2000);
  if (!text) return turns;
  return [...turns, { ...(turn.id ? { id: turn.id } : null), role: turn.role, text }].slice(-limit);
}

/** Compact transcript of the live conversation handed to the Co-Creator AI calls. */
export function buildLiveConversationContext(
  turns: CoCreatorChatTurn[],
  limit = 8,
): string {
  return turns
    .filter((turn) => turn && typeof turn.text === 'string' && turn.text.trim().length > 0)
    .slice(-limit)
    .map((turn) => `${turn.role === 'user' ? 'User' : 'Miko'}: ${sanitizeNoCryptoText(turn.text).trim().slice(0, 260)}`)
    .join(' | ');
}

/** The brief can follow the conversation only once the user has said something. */
export function hasUserTurn(turns: CoCreatorChatTurn[]): boolean {
  return turns.some((turn) => turn?.role === 'user' && Boolean(turn.text?.trim()));
}

/**
 * Format the live conversation as an editable brief so it can seed the
 * Co-Creator. Oldest lines drop first beyond `maxChars`: the free AI endpoint
 * truncates long prompts from the end, which would lose the newest turns.
 */
export function formatLiveConversationForBrief(
  turns: CoCreatorChatTurn[],
  language: LanguageCode,
  maxChars = 1200,
): string {
  const heading = localizedLabel(
    language,
    'Cuộc trò chuyện trực tiếp với Miko',
    'ミコとのライブ会話',
    'Live conversation with Miko',
  );
  const youLabel = localizedLabel(language, 'Bạn', 'あなた', 'You');
  const lines = turns
    .filter((turn) => turn && typeof turn.text === 'string' && turn.text.trim().length > 0)
    .slice(-12)
    .map((turn) => {
      const who = turn.role === 'user' ? youLabel : 'Miko';
      return `- ${who}: ${clipMiddle(sanitizeNoCryptoText(turn.text).trim(), turn.role === 'user' ? 600 : 280)}`;
    });
  while (lines.length > 1 && lines.join('\n').length > maxChars) lines.shift();
  return lines.length > 0 ? `${heading}:\n${lines.join('\n')}` : '';
}

/**
 * Swap in a freshly built question list (new language or question count)
 * without losing what the user already answered. Answers picked from the
 * options move to the same option of the new list. Answered questions that the
 * new list does not know (AI generated) are kept as they are.
 */
export function carryClarificationAnswers(
  current: ClarificationItem[],
  next: ClarificationItem[],
): ClarificationItem[] {
  const handled = current.filter((q) => q.answer || q.skipped);
  if (handled.length === 0) return next;
  const byId = new Map(handled.map((q) => [q.id, q]));
  if (!next.some((q) => byId.has(q.id))) return current;
  return next.map((q) => {
    const old = byId.get(q.id);
    if (!old) return q;
    const picked = old.answer ? old.options.indexOf(old.answer) : -1;
    const answer = picked >= 0 ? (q.options[picked] ?? old.answer) : old.answer;
    return {
      ...q,
      ...(answer ? { answer } : null),
      ...(old.skipped !== undefined ? { skipped: old.skipped } : null),
    };
  });
}

/**
 * Context block appended to Miko's system prompt and shared with the
 * Co-Creator: the active brief, refined draft, attributes added to the belief
 * graph, answered clarifications and the latest advice card. A brief that only
 * follows the conversation is left out, since Miko already has those turns.
 * Empty when nothing meaningful has been produced yet.
 */
export function buildCoCreatorPartnerContext(
  state: CoCreatorContextState | null | undefined,
  language: LanguageCode,
): string {
  if (!state) return '';
  const strings = getCoCreatorStrings(language);
  const parts: string[] = [];
  const brief = sanitizeNoCryptoText(state.prompt || '').trim();
  const briefActive = brief.length > 0 && (state.promptTouched ?? true);
  if (briefActive) {
    parts.push(`Mode: ${strings.modes[state.mode]} | Brief: ${brief.slice(0, 600)}`);
  }
  if (state.refinedPrompt) {
    parts.push(`Refined brief: ${sanitizeNoCryptoText(state.refinedPrompt).trim().slice(0, 600)}`);
  }
  const notes = (state.belief?.entities ?? [])
    .flatMap((entity) =>
      entity.attributes
        .filter((attr) => attr.byUser)
        .map((attr) => `${entity.name} / ${attr.name}: ${attr.value}`),
    )
    .slice(-6);
  if (notes.length > 0) {
    parts.push(`Details added by the user: ${sanitizeNoCryptoText(notes.join('; ')).slice(0, 400)}`);
  }
  const answers = (state.clarifications ?? [])
    .filter((q) => !q.skipped && q.answer && q.answer.trim().length > 0)
    .slice(0, 4)
    .map((q) => `${sanitizeNoCryptoText(q.question)} -> ${sanitizeNoCryptoText(q.answer!)}`);
  if (answers.length > 0) {
    parts.push(`Clarifications: ${answers.join(' | ')}`);
  }
  // Canned on-device advice is a template, not something about this project.
  const advice = state.advice;
  if (advice && advice.engine !== 'local') {
    const bits = [advice.title, advice.summary, ...advice.recommendations.slice(0, 2)].filter(Boolean);
    parts.push(`Advice: ${sanitizeNoCryptoText(bits.join(' — ')).slice(0, 500)}`);
  }
  return parts.join(' | ');
}

export function buildLocalBeliefState(
  prompt: string,
  mode: CoCreatorMode,
  language: LanguageCode,
): BeliefState {
  const clean = sanitizeNoCryptoText(prompt) || getDefaultPrompt(mode, language);
  const subjectText = clean.length > 72 ? `${clean.slice(0, 69)}…` : clean;

  if (mode === 'game-portal') {
    return {
      summary: localizedLabel(
        language,
        'Phân tích vận hành cổng game đa khu vực sử dụng thanh toán tiền pháp định (thẻ, chuyển khoản, điểm nội bộ).',
        'クレジットカード・銀行振込・ポータルクレジットのみを用いた多地域ゲームポータル運営分析。',
        'Multi-region game portal operations plan using fiat-only rails (card, bank transfer, portal credits).',
      ),
      entities: [
        {
          id: 'core',
          name: localizedLabel(language, 'Cổng Game B2B', 'B2Bゲームポータル', 'B2B Game Portal'),
          kind: 'subject',
          attributes: [
            { name: localizedLabel(language, 'Mục tiêu', '目的', 'Goal'), value: subjectText },
            { name: localizedLabel(language, 'Kênh thanh toán', '決済手段', 'Payment rails'), value: 'Credit Card / Bank Transfer / Portal Credits' },
          ],
        },
        {
          id: 'markets',
          name: localizedLabel(language, '4 Thị trường', '4つの市場', '4 Markets'),
          kind: 'context',
          attributes: [
            { name: localizedLabel(language, 'Khu vực', '地域', 'Regions'), value: 'TP.HCM, Tokyo, Seoul, Los Angeles' },
            { name: localizedLabel(language, 'Đơn mẫu', '注文サンプル', 'Sample ledger'), value: '12 orders' },
          ],
        },
        {
          id: 'gate',
          name: localizedLabel(language, 'Kiểm định chất lượng', '品質ゲート', 'Quality Gate'),
          kind: 'constraint',
          attributes: [
            { name: localizedLabel(language, 'Tỷ lệ lỗi', 'クラッシュ率', 'Crash rate'), value: '≤ 1.5%' },
            { name: 'D1 Retention', value: '≥ 32%' },
          ],
        },
        {
          id: 'delivery',
          name: localizedLabel(language, 'Đối soát hóa đơn', 'レシート照合', 'Receipt Sync'),
          kind: 'goal',
          attributes: [
            { name: localizedLabel(language, 'Trạng thái', '状態', 'Pending items'), value: '2 delayed receipts' },
            { name: localizedLabel(language, 'Ưu tiên', '優先度', 'Priority'), value: 'SLA < 24h' },
          ],
        },
      ],
      relationships: [
        { id: 'r1', source: 'core', target: 'markets', label: localizedLabel(language, 'phục vụ', '提供', 'serves') },
        { id: 'r2', source: 'core', target: 'gate', label: localizedLabel(language, 'tuân thủ', '準拠', 'enforces') },
        { id: 'r3', source: 'markets', target: 'delivery', label: localizedLabel(language, 'đối soát', '照合', 'reconciles') },
      ],
    };
  }

  const modeLabels: Record<CoCreatorMode, string> = {
    image: localizedLabel(language, 'Hình ảnh', '画像', 'Image'),
    story: localizedLabel(language, 'Câu chuyện', 'ストーリー', 'Story'),
    video: localizedLabel(language, 'Video', '動画', 'Video'),
    'game-portal': localizedLabel(language, 'Cổng Game', 'ゲームポータル', 'Game Portal'),
  };

  return {
    summary: localizedLabel(
      language,
      `Cấu trúc ý tưởng cho chế độ "${modeLabels[mode]}" từ mô tả hiện tại để đặt câu hỏi làm rõ và tư vấn tối ưu.`,
      `現在のプロンプトから「${modeLabels[mode]}」モードの構成要素を抽出し、確認質問と改善アドバイスを生成します。`,
      `Structured concept map for "${modeLabels[mode]}" mode to drive targeted clarifying questions and practical advice.`,
    ),
    entities: [
      {
        id: 'subject',
        name: localizedLabel(language, 'Chủ đề chính', 'メインテーマ', 'Core Subject'),
        kind: 'subject',
        attributes: [
          { name: localizedLabel(language, 'Nội dung', '内容', 'Brief'), value: subjectText },
          { name: localizedLabel(language, 'Chế độ', 'モード', 'Mode'), value: mode },
        ],
      },
      {
        id: 'style',
        name: localizedLabel(language, 'Phong cách & Nhịp điệu', 'トーン＆スタイル', 'Tone & Style'),
        kind: 'style',
        attributes: [
          { name: localizedLabel(language, 'Bảng màu / Cảm xúc', '配色・感情', 'Palette / Mood'), value: localizedLabel(language, 'Tối giản, rõ trọng tâm', 'ミニマル・明快', 'Minimal, focused') },
          { name: localizedLabel(language, 'Mức độ tương phản', 'コントラスト', 'Contrast'), value: localizedLabel(language, 'Cao, dễ đọc', '高め・可読性重視', 'High legibility') },
        ],
      },
      {
        id: 'audience',
        name: localizedLabel(language, 'Bối cảnh & Khán giả', 'ターゲット・文脈', 'Audience & Context'),
        kind: 'context',
        attributes: [
          { name: localizedLabel(language, 'Thiết bị', 'デバイス', 'Format'), value: 'Desktop + Mobile' },
          { name: localizedLabel(language, 'Ngôn ngữ', '言語', 'Language'), value: getLanguageInfo(language).nativeName },
        ],
      },
      {
        id: 'outcome',
        name: localizedLabel(language, 'Mục tiêu đầu ra', 'ゴール', 'Desired Outcome'),
        kind: 'goal',
        attributes: [
          { name: localizedLabel(language, 'Tiêu chí', '指標', 'Success metric'), value: localizedLabel(language, 'Truyền tải rõ trong 5 giây', '5秒で価値が伝わる', 'Clear within 5 seconds') },
        ],
      },
    ],
    relationships: [
      { id: 'r1', source: 'subject', target: 'style', label: localizedLabel(language, 'định hình', '表現', 'styled by') },
      { id: 'r2', source: 'subject', target: 'audience', label: localizedLabel(language, 'hướng tới', '対象', 'built for') },
      { id: 'r3', source: 'audience', target: 'outcome', label: localizedLabel(language, 'đo bằng', '評価', 'measured by') },
    ],
  };
}

export function buildLocalClarifications(
  mode: CoCreatorMode,
  proactiveness: Proactiveness,
  language: LanguageCode,
): ClarificationItem[] {
  const limit = proactiveness === 'low' ? 2 : proactiveness === 'high' ? 4 : 3;

  const banks: Record<CoCreatorMode, ClarificationItem[]> = {
    image: [
      {
        id: 'img-q1',
        question: localizedLabel(language, 'Tỷ lệ khung hình và kênh đăng chính là gì?', '主なアスペクト比と公開先はどこですか？', 'What is the primary aspect ratio and channel?'),
        options: [
          localizedLabel(language, '16:9 ngang cho desktop/slide', '16:9 横長（Web/スライド）', '16:9 landscape for web/slides'),
          localizedLabel(language, '9:16 dọc cho mobile story', '9:16 縦長（モバイル）', '9:16 vertical for mobile'),
          localizedLabel(language, '1:1 vuông cho mạng xã hội', '1:1 正方形（SNS）', '1:1 square for social feed'),
        ],
      },
      {
        id: 'img-q2',
        question: localizedLabel(language, 'Bạn muốn ưu tiên ánh sáng và cảm giác thị giác nào?', 'どのライティングと質感を優先しますか？', 'Which lighting and visual mood should lead?'),
        options: [
          localizedLabel(language, 'Ánh sáng studio ấm, bóng mềm', '暖かいスタジオ光・柔らかい影', 'Warm studio light with soft shadows'),
          localizedLabel(language, 'Tương phản cao, nét biên tập rõ', '高コントラスト・エディトリアル', 'High contrast editorial'),
          localizedLabel(language, 'Phẳng, sạch kiểu kỹ thuật số', 'クリーンなフラットデザイン', 'Clean flat graphic'),
        ],
      },
      {
        id: 'img-q3',
        question: localizedLabel(language, 'Có cần chừa khoảng trống đặt tiêu đề hay CTA không?', '見出しやCTA用の余白を確保しますか？', 'Should we reserve clean space for a headline or CTA?'),
        options: [
          localizedLabel(language, 'Có, chừa vùng 1/3 bên trái/trên', 'はい、左上または上部に余白', 'Yes, leave upper-third breathing room'),
          localizedLabel(language, 'Không, tập trung toàn bộ vào hình ảnh', 'いいえ、ビジュアル全面重視', 'No, keep focus full-bleed'),
        ],
      },
      {
        id: 'img-q4',
        question: localizedLabel(language, 'Mức độ chi tiết mong muốn của vật liệu nền?', '背景テクスチャの密度はどれくらいにしますか？', 'How textured should the background surface be?'),
        options: [
          localizedLabel(language, 'Lưới mảnh tinh tế, giữ độ sạch', '繊細なグリッドでクリーンに', 'Subtle fine grid, clean'),
          localizedLabel(language, 'Mịn trơn hoàn toàn', '完全な無地・スムース', 'Smooth solid surface'),
        ],
      },
    ],
    story: [
      {
        id: 'sty-q1',
        question: localizedLabel(language, 'Giọng kể nào phù hợp nhất với nhân vật và người xem?', '作品に最も合う語り口はどれですか？', 'Which narrative voice fits best?'),
        options: [
          localizedLabel(language, 'Gần gũi, thực tế, nhịp nhanh', '親しみやすくリアル・テンポ重視', 'Warm, grounded, brisk pacing'),
          localizedLabel(language, 'Kịch tính, giàu hình ảnh ẩn dụ', 'ドラマチック・情景重視', 'Cinematic and atmospheric'),
          localizedLabel(language, 'Hài hước nhẹ nhàng, dễ nhớ', '軽快で親しみやすいユーモア', 'Light humor and conversational'),
        ],
      },
      {
        id: 'sty-q2',
        question: localizedLabel(language, 'Xung đột trung tâm cần giải quyết trong cảnh đầu là gì?', '冒頭シーンで扱う中心的な課題は何ですか？', 'What central tension opens the story?'),
        options: [
          localizedLabel(language, 'Áp lực hạn chót trước giờ ra mắt', '公開直前の締め切りプレッシャー', 'Tight deadline before launch'),
          localizedLabel(language, 'Lựa chọn giữa đơn giản hay phức tạp', 'シンプルさか機能追加かの迷い', 'Simplicity vs. scope creep'),
        ],
      },
      {
        id: 'sty-q3',
        question: localizedLabel(language, 'Độ dài mong muốn cho bản nháp đầu?', '初稿の目標の長さはどれくらいですか？', 'What length do you want for the first draft?'),
        options: [
          localizedLabel(language, 'Ngắn gọn ~300 từ (đọc 2 phút)', '短め 約300語（2分）', 'Concise (~300 words)'),
          localizedLabel(language, 'Chi tiết ~700 từ (có lời thoại)', '詳細 約700語（セリフ入り）', 'Detailed (~700 words with dialogue)'),
        ],
      },
      {
        id: 'sty-q4',
        question: localizedLabel(language, 'Bạn muốn kết cảnh theo hướng mở hay rõ hành động?', 'シーンの結びはどうしますか？', 'How should the opening scene end?'),
        options: [
          localizedLabel(language, 'Mở ra bước ngoặt/câu hỏi', '次の展開への問いかけ', 'Hook with a turning question'),
          localizedLabel(language, 'Quyết định rõ ràng để chuyển cảnh', '明確な決断で次へつなぐ', 'Clear decision leading to action'),
        ],
      },
    ],
    video: [
      {
        id: 'vid-q1',
        question: localizedLabel(language, '3 giây đầu (hook) nên nhấn vào điều gì?', '冒頭3秒のフックで何を強調しますか？', 'What should the first 3-second hook show?'),
        options: [
          localizedLabel(language, 'Kết quả ấn tượng ngay từ đầu', '完成イメージを最初に提示', 'Final outcome right away'),
          localizedLabel(language, 'Nỗi đau thường gặp của người dùng', 'よくある課題から始める', 'A relatable user friction point'),
        ],
      },
      {
        id: 'vid-q2',
        question: localizedLabel(language, 'Nhịp dựng và âm thanh nền mong muốn?', '編集テンポとBGMの方向性は？', 'What editing pace and sound feel right?'),
        options: [
          localizedLabel(language, 'Gọn gàng 2–3 giây/cảnh, nhạc lo-fi rõ', '2〜3秒カット、落ち着いたBGM', 'Crisp 2–3s cuts, warm lo-fi bed'),
          localizedLabel(language, 'Nhanh, giàu chuyển động UI', 'テンポ早め、UIモーション中心', 'Fast UI-motion montage'),
        ],
      },
      {
        id: 'vid-q3',
        question: localizedLabel(language, 'Có cần phụ đề lớn cho người xem không bật tiếng?', 'ミュート視聴向けの大きめ字幕を入れますか？', 'Should captions carry the story on mute?'),
        options: [
          localizedLabel(language, 'Có, phụ đề 1–2 dòng ngắn', 'はい、1〜2行の短い字幕', 'Yes, tight 1–2 line captions'),
          localizedLabel(language, 'Không, ưu tiên lời thuyết minh', 'いいえ、ナレーション重視', 'No, narration-first'),
        ],
      },
      {
        id: 'vid-q4',
        question: localizedLabel(language, 'Hành động kêu gọi (CTA) cuối video?', '動画末尾のCTAは？', 'What is the closing call to action?'),
        options: [
          localizedLabel(language, 'Dùng thử ngay không cần đăng ký', '登録不要で今すぐ試す', 'Try live right away'),
          localizedLabel(language, 'Xem bản hướng dẫn chi tiết', '詳しいガイドを見る', 'Explore the full workflow'),
        ],
      },
    ],
    'game-portal': [
      {
        id: 'gp-q1',
        question: localizedLabel(language, 'Ưu tiên hàng đầu của cổng game trong quý này là gì?', '今四半期のゲームポータルの最優先事項は？', 'What is the top priority for the game portal this quarter?'),
        options: [
          localizedLabel(language, 'Giảm tỷ lệ đơn thẻ/chuyển khoản trễ', 'カード・銀行振込の遅延解消', 'Clear delayed card/bank orders'),
          localizedLabel(language, 'Tăng biên lợi nhuận gói test B2B', 'B2Bテスト枠の利益率改善', 'Grow B2B playtest margin'),
          localizedLabel(language, 'Nâng tỷ lệ giữ chân D1 vượt 35%', 'D1継続率を35%超へ引き上げ', 'Lift D1 retention above 35%'),
        ],
      },
      {
        id: 'gp-q2',
        question: localizedLabel(language, 'Phương thức thanh toán ưu tiên mở rộng cho studio?', 'スタジオ向けに優先拡大する決済方法は？', 'Which fiat settlement rail should studios prioritize?'),
        options: [
          localizedLabel(language, 'Chuyển khoản ngân hàng (phí thấp)', '銀行振込（低手数料）', 'Bank Transfer (lowest fee)'),
          localizedLabel(language, 'Thẻ tín dụng (đối soát tức thì)', 'クレジットカード（即時決済）', 'Credit Card (fast checkout)'),
          localizedLabel(language, 'Điểm cổng game (mua lặp lại)', 'ポータルクレジット（継続利用）', 'Portal Credits (repeat spend)'),
        ],
      },
      {
        id: 'gp-q3',
        question: localizedLabel(language, 'Thị trường nào cần phân tích sâu trước?', 'どの市場を先に深掘りしますか？', 'Which regional market should be audited first?'),
        options: [
          localizedLabel(language, 'TP.HCM (SEA — doanh thu cao nhất)', 'ホーチミン（SEA・売上トップ）', 'TP.HCM (highest ledger share)'),
          localizedLabel(language, 'Tokyo & Seoul (tỷ lệ đơn lặp lại cao)', '東京・ソウル（リピート重視）', 'Tokyo & Seoul (repeat payers)'),
          localizedLabel(language, 'Los Angeles (giá trị đơn hàng cao)', 'ロサンゼルス（高単価）', 'Los Angeles (high AOV)'),
        ],
      },
      {
        id: 'gp-q4',
        question: localizedLabel(language, 'Bạn muốn đặt ngưỡng cảnh báo lỗi (crash rate) bao nhiêu?', 'クラッシュ率の警告しきい値は？', 'What crash-rate gate threshold should trigger a hold?'),
        options: [
          localizedLabel(language, 'Chặt chẽ ≤ 1.0%', '厳格 ≤ 1.0%', 'Strict ≤ 1.0%'),
          localizedLabel(language, 'Chuẩn ≤ 1.5%', '標準 ≤ 1.5%', 'Standard ≤ 1.5%'),
        ],
      },
    ],
  };

  return banks[mode].slice(0, limit);
}

export function buildLocalRefinedPrompt(
  originalPrompt: string,
  mode: CoCreatorMode,
  belief: BeliefState,
  clarifications: ClarificationItem[],
  language: LanguageCode,
): string {
  const cleanOriginal = sanitizeNoCryptoText(originalPrompt);
  const answered = clarifications
    .filter((q) => !q.skipped && q.answer && q.answer.trim().length > 0)
    .map((q) => `- ${q.question} -> ${sanitizeNoCryptoText(q.answer!)}`);

  const entityLines = belief.entities
    .slice(0, 4)
    .map((e) => {
      const attrs = e.attributes.map((a) => `${a.name}: ${sanitizeNoCryptoText(a.value)}`).join('; ');
      return `- ${e.name} (${attrs})`;
    });

  const header = localizedLabel(
    language,
    `[Brief đã tinh chỉnh · Chế độ: ${mode}]`,
    `[改善ブリーフ · モード: ${mode}]`,
    `[Refined Brief · Mode: ${mode}]`,
  );
  const coreLabel = localizedLabel(language, 'Ý tưởng gốc:', '元の要望:', 'Core objective:');
  const graphLabel = localizedLabel(language, 'Cấu trúc niềm tin:', '整理された要素:', 'Key structure:');
  const decisionLabel = localizedLabel(language, 'Quyết định đã làm rõ:', '確定した条件:', 'Clarified decisions:');

  const parts = [header, `${coreLabel} ${cleanOriginal}`];
  if (entityLines.length > 0) {
    parts.push(`${graphLabel}\n${entityLines.join('\n')}`);
  }
  if (answered.length > 0) {
    parts.push(`${decisionLabel}\n${answered.join('\n')}`);
  }
  return sanitizeNoCryptoText(parts.join('\n\n'));
}

export function buildLocalAdvice(
  prompt: string,
  mode: CoCreatorMode,
  belief: BeliefState,
  clarifications: ClarificationItem[],
  language: LanguageCode,
): AdviceCard {
  const answeredCount = clarifications.filter((q) => Boolean(q.answer) && !q.skipped).length;
  const baseSummary = localizedLabel(
    language,
    `Đã phân tích ${belief.entities.length} nhóm yếu tố (${answeredCount}/${clarifications.length} câu trả lời đã chốt) cho bản thảo "${sanitizeNoCryptoText(prompt).slice(0, 64)}".`,
    `「${sanitizeNoCryptoText(prompt).slice(0, 64)}」について${belief.entities.length}要素・${answeredCount}/${clarifications.length}件の回答をもとに実践的な提案をまとめました。`,
    `Synthesized ${belief.entities.length} core entities and ${answeredCount}/${clarifications.length} clarified answers into an actionable plan.`,
  );

  if (mode === 'game-portal') {
    return {
      title: localizedLabel(
        language,
        'Bản tư vấn vận hành Cổng Game (Chỉ Fiat)',
        'ゲームポータル運営アドバイス（法定通貨のみ）',
        'Game Portal Operations Advice (Fiat Only)',
      ),
      summary: baseSummary,
      recommendations: [
        localizedLabel(language, 'Đối soát ngay 2 đơn Delayed (GP-2026-9022 và GP-2026-9014) để khôi phục điểm uy tín thanh toán.', '遅延中の2件（GP-2026-9022・GP-2026-9014）を優先照合し決済信頼度を回復。', 'Reconcile the 2 delayed orders (GP-2026-9022 and GP-2026-9014) first to recover settlement SLA.'),
        localizedLabel(language, 'Ưu tiên chuyển khoản ngân hàng cho gói B2B số lượng lớn nhằm tối ưu biên lợi nhuận sau phí.', '大口B2B枠は銀行振込を推奨して手数料率を抑え、粗利率を改善。', 'Steer larger B2B playtest packages to Bank Transfer to reduce fee drag and protect margin.'),
        localizedLabel(language, 'Khóa cổng phát hành tự động khi tỷ lệ lỗi > 1.5% hoặc giữ chân D1 < 32%.', 'クラッシュ率1.5%超またはD1継続率32%未満でリリースゲートを自動保留。', 'Hold releases automatically when crash rate exceeds 1.5% or D1 retention drops below 32%.'),
      ],
      risks: [
        localizedLabel(language, 'Phí thẻ tín dụng 2.9% + $0.30/phiên có thể bào mòn biên lợi nhuận gói giá thấp.', 'クレジットカード手数料（2.9%+$0.30）が低単価プランの利益を圧迫。', 'Credit card fees (2.9% + $0.30/session) can compress margin on lower-priced tiers.'),
        localizedLabel(language, 'Độ trễ đồng bộ biên lai ngân hàng tại SEA cần thông báo rõ trạng thái cho studio.', '銀行振込の反映待ち時間がスタジオ満足度を低下させる可能性。', 'Bank transfer reconciliation lag needs clear status updates for partner studios.'),
      ],
      nextSteps: [
        localizedLabel(language, 'Chạy thử bộ tính giá B2B bên dưới với số phiên mục tiêu.', '下のB2B価格計算ツールで目標セッション数を試算。', 'Run the B2B Pricing calculator below with your target session count.'),
        localizedLabel(language, 'Bấm "Áp dụng thông số vào Brief" sau khi tinh chỉnh ngưỡng Voodoo Gate.', 'Voodoo Gateのしきい値を調整後、ブリーフへ反映。', 'Click "Apply specs to brief" after tuning the Voodoo Gate sliders.'),
      ],
      engine: 'local',
      generatedAt: new Date().toISOString(),
    };
  }

  return {
    title: localizedLabel(
      language,
      'Tư vấn miễn phí từ AI Co-Creator',
      '無料AIコクリエーター提案',
      'Free AI Co-Creator Advice',
    ),
    summary: baseSummary,
    recommendations: [
      localizedLabel(language, 'Chốt 1 thông điệp duy nhất trước khi mở rộng chi tiết phụ để giữ bố cục sạch.', '細部を広げる前に、1つの核となるメッセージを明確化。', 'Lock one unmistakable core message before layering secondary details.'),
      localizedLabel(language, 'Giữ khoảng nghỉ thị giác 25–30% và độ tương phản cao giữa điểm nhấn chính và nền.', '余白を25〜30%確保し、主役と背景のコントラストを強化。', 'Preserve 25–30% visual breathing room and crisp figure-ground contrast.'),
      localizedLabel(language, 'Đẩy bản brief đã tinh chỉnh sang Miko AI ở khung phía trên để phản biện trực tiếp bằng giọng nói.', '上のMiko AIへ改善ブリーフを送り、音声やチャットで即座にレビュー。', 'Send the refined brief up to Miko AI for rapid interactive critique.'),
    ],
    risks: [
      localizedLabel(language, 'Nếu bỏ qua bước làm rõ ngữ cảnh thiết bị, bản cuối dễ thiếu cân đối trên màn hình nhỏ.', '利用デバイスの想定が曖昧だとモバイル表示が崩れやすい。', 'Skipping device/context constraints often causes crowded mobile layouts.'),
      localizedLabel(language, 'Quá nhiều mục tiêu trong cùng một brief sẽ làm giảm hiệu quả ở 5 giây đầu.', '1つのブリーフに目的を詰め込みすぎると訴求力が低下。', 'Packing multiple goals into one brief weakens the first 5-second impression.'),
    ],
    nextSteps: [
      localizedLabel(language, 'Trả lời các câu hỏi còn mở trong tab "Làm rõ" rồi bấm "Tinh chỉnh Brief".', '「質問で整理」タブの未回答に答えてブリーフを更新。', 'Answer the open prompts in Clarifications and generate a Refined Brief.'),
      localizedLabel(language, 'Kiểm tra biểu đồ niềm tin để chỉnh sửa trực tiếp thuộc tính từng thực thể.', 'ビリーフグラフでノードを選択し属性を直接微調整。', 'Click nodes in Belief Graph to refine entity attributes directly.'),
    ],
    engine: 'local',
    generatedAt: new Date().toISOString(),
  };
}

async function completeWithFreeAi(
  system: string,
  prompt: string,
  signal?: AbortSignal,
  timeoutMs = Math.min(FREE_AI_TIMEOUT_MS, 18_000),
): Promise<{ text: string; engine: FreeAiEngineKind }> {
  const timeoutSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  return freeAiCompleteDetailed(system, prompt, timeoutSignal, getUserApiKey());
}

export async function analyzePromptWithFreeAi(params: {
  prompt: string;
  mode: CoCreatorMode;
  proactiveness: Proactiveness;
  language: LanguageCode;
  liveContext?: string;
  signal?: AbortSignal;
}): Promise<{
  belief: BeliefState;
  clarifications: ClarificationItem[];
  engine: FreeAiEngineKind;
}> {
  const { prompt, mode, proactiveness, language, liveContext, signal } = params;
  const code = normalizeLanguage(language);
  const langName = getLanguageInfo(code).englishName;
  const cleanPrompt = sanitizeNoCryptoText(prompt);

  const system = [
    `You are a Proactive Co-Creator strategist replying in ${langName}.`,
    'Never mention cryptocurrency, Solana, USDC, USDT, Pump.fun, Raydium, or tokens. Use fiat payments only (Credit Card, Bank Transfer, Portal Credits).',
    'Return ONLY a valid JSON object matching:',
    '{"summary":"...","entities":[{"id":"e1","name":"...","kind":"subject|style|context|constraint|goal","attributes":[{"name":"...","value":"..."}]}],"relationships":[{"id":"r1","source":"e1","target":"e2","label":"..."}],"clarifications":[{"id":"q1","question":"...","options":["...","..."]}]}',
    'Provide 4 entities, 3 relationships, and 3 concise clarifying questions.',
  ].join(' ');

  try {
    const { text: raw, engine } = await completeWithFreeAi(
      system,
      `Mode: ${mode} | Proactiveness: ${proactiveness} | Brief: ${cleanPrompt}${liveContext ? ` | Live conversation with Miko: ${liveContext}` : ''}`,
      signal,
    );
    const parsed = extractJsonObject<{
      summary?: string;
      entities?: BeliefEntity[];
      relationships?: BeliefRelationship[];
      clarifications?: ClarificationItem[];
    }>(raw);

    if (
      parsed &&
      Array.isArray(parsed.entities) &&
      parsed.entities.length >= 2 &&
      Array.isArray(parsed.clarifications) &&
      parsed.clarifications.length >= 1
    ) {
      const belief: BeliefState = {
        summary: sanitizeNoCryptoText(parsed.summary || ''),
        entities: parsed.entities.slice(0, 6).map((e, i) => ({
          id: String(e.id || `e${i + 1}`),
          name: sanitizeNoCryptoText(String(e.name || `Node ${i + 1}`)),
          kind: (['subject', 'style', 'context', 'constraint', 'goal'].includes(e.kind)
            ? e.kind
            : 'context') as BeliefEntity['kind'],
          attributes: Array.isArray(e.attributes)
            ? e.attributes.slice(0, 4).map((a) => ({
                name: sanitizeNoCryptoText(String(a.name || 'Detail')),
                value: sanitizeNoCryptoText(String(a.value || '')),
              }))
            : [],
        })),
        relationships: Array.isArray(parsed.relationships)
          ? parsed.relationships.slice(0, 8).map((r, i) => ({
              id: String(r.id || `r${i + 1}`),
              source: String(r.source || ''),
              target: String(r.target || ''),
              label: sanitizeNoCryptoText(String(r.label || 'relates to')),
            }))
          : [],
      };
      const clarifications: ClarificationItem[] = parsed.clarifications.slice(0, 4).map((q, i) => ({
        id: String(q.id || `q${i + 1}`),
        question: sanitizeNoCryptoText(String(q.question || '')),
        options: Array.isArray(q.options)
          ? q.options.slice(0, 4).map((o) => sanitizeNoCryptoText(String(o)))
          : [],
      }));

      return { belief, clarifications, engine };
    }
  } catch {
    // Fall back cleanly to deterministic local analysis so the workspace always responds.
  }

  return {
    belief: buildLocalBeliefState(cleanPrompt, mode, code),
    clarifications: buildLocalClarifications(mode, proactiveness, code),
    engine: 'local',
  };
}

export async function generateFreeCoCreatorAdvice(params: {
  prompt: string;
  mode: CoCreatorMode;
  belief: BeliefState;
  clarifications: ClarificationItem[];
  language: LanguageCode;
  liveContext?: string;
  signal?: AbortSignal;
}): Promise<AdviceCard> {
  const { prompt, mode, belief, clarifications, language, liveContext, signal } = params;
  const code = normalizeLanguage(language);
  const langName = getLanguageInfo(code).englishName;
  const cleanPrompt = sanitizeNoCryptoText(prompt);

  const qaLines = clarifications
    .filter((q) => !q.skipped && q.answer)
    .map((q) => `${q.question} -> ${q.answer}`)
    .join(' | ');

  const system = [
    `You are a practical Free AI advisor replying in ${langName}.`,
    'Never mention cryptocurrency, Solana, USDC, USDT, Pump.fun, Raydium, or tokens. Use fiat payments only.',
    'Return ONLY JSON:',
    '{"title":"...","summary":"...","recommendations":["...","...","..."],"risks":["...","..."],"nextSteps":["...","..."]}',
  ].join(' ');

  try {
    const { text: raw, engine } = await completeWithFreeAi(
      system,
      `Mode: ${mode} | Brief: ${cleanPrompt} | Entities: ${belief.entities.map((e) => e.name).join(', ')} | Answers: ${qaLines || 'none'}${liveContext ? ` | Live conversation with Miko: ${liveContext}` : ''}`,
      signal,
    );
    const parsed = extractJsonObject<{
      title?: string;
      summary?: string;
      recommendations?: string[];
      risks?: string[];
      nextSteps?: string[];
    }>(raw);

    if (
      parsed &&
      Array.isArray(parsed.recommendations) &&
      parsed.recommendations.length >= 2
    ) {
      return {
        title: sanitizeNoCryptoText(parsed.title || 'Free AI Advice'),
        summary: sanitizeNoCryptoText(parsed.summary || ''),
        recommendations: parsed.recommendations
          .slice(0, 4)
          .map((item) => sanitizeNoCryptoText(String(item)))
          .filter(Boolean),
        risks: Array.isArray(parsed.risks)
          ? parsed.risks.slice(0, 3).map((item) => sanitizeNoCryptoText(String(item))).filter(Boolean)
          : [],
        nextSteps: Array.isArray(parsed.nextSteps)
          ? parsed.nextSteps.slice(0, 3).map((item) => sanitizeNoCryptoText(String(item))).filter(Boolean)
          : [],
        engine,
        generatedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Graceful local fallback below.
  }

  return buildLocalAdvice(cleanPrompt, mode, belief, clarifications, code);
}

export async function refineBriefWithFreeAi(params: {
  prompt: string;
  mode: CoCreatorMode;
  belief: BeliefState;
  clarifications: ClarificationItem[];
  language: LanguageCode;
  liveContext?: string;
  signal?: AbortSignal;
}): Promise<{ text: string; engine: FreeAiEngineKind }> {
  const { prompt, mode, belief, clarifications, language, liveContext, signal } = params;
  const code = normalizeLanguage(language);
  const langName = getLanguageInfo(code).englishName;
  const cleanPrompt = sanitizeNoCryptoText(prompt);

  const answers = clarifications
    .filter((q) => !q.skipped && q.answer)
    .map((q) => `${q.question}: ${q.answer}`)
    .join('; ');

  const system = [
    `Rewrite this creative/operational brief in ${langName} into a crisp, production-ready prompt.`,
    'Never mention cryptocurrency, Solana, USDC, USDT, or token rails. Plain text only, 1 short paragraph + 3 short bullets.',
  ].join(' ');

  try {
    const { text: raw, engine } = await completeWithFreeAi(
      system,
      `Mode: ${mode} | Original: ${cleanPrompt} | Clarifications: ${answers || 'none'} | Graph: ${belief.entities.map((e) => e.name).join(', ')}${liveContext ? ` | Live conversation with Miko: ${liveContext}` : ''}`,
      signal,
    );
    const cleaned = sanitizeNoCryptoText(raw);
    if (cleaned.length >= 24) {
      return { text: cleaned, engine };
    }
  } catch {
    // Fall back to deterministic structured brief.
  }

  return {
    text: buildLocalRefinedPrompt(cleanPrompt, mode, belief, clarifications, code),
    engine: 'local',
  };
}

export function loadCoCreatorHistory(): CoCreatorHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(CO_CREATOR_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CoCreatorHistoryEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          CO_CREATOR_MODES.includes((item as CoCreatorHistoryEntry).mode) &&
          typeof (item as CoCreatorHistoryEntry).prompt === 'string',
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveCoCreatorHistory(entries: CoCreatorHistoryEntry[]): void {
  try {
    window.localStorage.setItem(
      CO_CREATOR_HISTORY_KEY,
      JSON.stringify(entries.slice(0, 20)),
    );
  } catch {
    // Ignore storage quota errors.
  }
}
