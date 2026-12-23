/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Free, zero-API-key AI client adapted from khanhlx6/CoworkingPartner & aituber-onair.
// Prefers Chrome's built-in on-device Gemini Nano when available, then falls back
// to the anonymous Pollinations text endpoint directly from the browser across all 24 languages.

import type { LiveExpression } from 'mesh-avatar';
import type { TranscriptEntry } from './captions.js';
import { generateGeminiText, GeminiRestError } from './geminiRest.ts';
import { getUserApiKey } from './userApiKey.ts';
import { getLanguageInfo, normalizeLanguage, type LanguageCode } from './languages.js';
import {
  buildChatPrompt,
  clipMiddle,
  encodeForUrl,
  MAX_FREE_AI_URL,
  MAX_GEMINI_PROMPT_CHARS,
  MAX_NANO_PROMPT_CHARS,
  urlLength,
} from './promptBudget.ts';
import { stripEmoji, toSpokenText } from './spokenText.ts';
import type { FocusId } from './voices.js';

export const FREE_AI_ENDPOINT = 'https://text.pollinations.ai';
export const FREE_AI_MODEL = 'openai-fast';
export const FREE_AI_TIMEOUT_MS = 30_000;
export const FREE_AI_LABEL = 'Free AI (Gemini Nano / Pollinations)';

export type FreeAiEngineKind = 'gemini-key' | 'gemini-nano' | 'pollinations' | 'local';
export type PartnerEmotion =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'relaxed'
  | 'neutral';

export interface FreeAiTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface FreeAiReply {
  text: string;
  emotion: PartnerEmotion;
  expression: LiveExpression;
  engine: FreeAiEngineKind;
}

interface LanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}

interface LanguageModelAPI {
  availability(options?: Record<string, unknown>): Promise<string>;
  create(options?: Record<string, unknown>): Promise<LanguageModelSession>;
}

const EMOTION_TO_EXPRESSION: Record<PartnerEmotion, LiveExpression> = {
  happy: 'smile',
  sad: 'sad',
  angry: 'angry',
  surprised: 'surprise',
  relaxed: 'halfLidded',
  neutral: 'neutral',
};

const NANO_SUPPORTED_LANGUAGES = new Set(['de', 'en', 'es', 'fr', 'ja']);

function getLanguageModelApi(): LanguageModelAPI | undefined {
  return (globalThis as Record<string, unknown>).LanguageModel as
    | LanguageModelAPI
    | undefined;
}

export function emotionToExpression(emotion?: string): LiveExpression {
  const key = (emotion || '').toLowerCase() as PartnerEmotion;
  return EMOTION_TO_EXPRESSION[key] ?? 'neutral';
}

export function parseEmotionTaggedReply(raw: string): {
  text: string;
  emotion: PartnerEmotion;
  expression: LiveExpression;
} {
  const cleaned = raw.trim();
  const match = cleaned.match(
    /^\s*\[(happy|sad|angry|surprised|relaxed|neutral)\]\s*/i,
  );
  const emotion = (match?.[1]?.toLowerCase() as PartnerEmotion) || 'neutral';
  return {
    text: stripEmoji(match ? cleaned.slice(match[0].length) : cleaned),
    emotion,
    expression: EMOTION_TO_EXPRESSION[emotion],
  };
}

/** Share of the request the project below may take, URL encoded. */
const MAX_CONTEXT_URL = 1_500;

export function buildPartnerSystemPrompt(
  focus: FocusId,
  language: LanguageCode,
  hasScreen: boolean,
  coCreatorContext = '',
): string {
  const code = normalizeLanguage(language);
  const lang = getLanguageInfo(code);
  // Long briefs must not push the conversation itself out of the request.
  const background = clipMiddle(coCreatorContext, MAX_CONTEXT_URL, urlLength);

  const focusEn: Record<FocusId, string> = {
    design: 'layout, color, typography and UX',
    slides: 'slide structure and storytelling',
    brainstorm: 'exploring ideas and angles',
  };

  if (code === 'vi') {
    const focusVi: Record<FocusId, string> = {
      design: 'bố cục, màu sắc, kiểu chữ, trải nghiệm người dùng',
      slides: 'cấu trúc và cách kể chuyện của bài trình bày',
      brainstorm: 'gợi mở ý tưởng, mở rộng góc nhìn',
    };
    const screenVi = hasScreen
      ? 'Người dùng đang chia sẻ màn hình trong phòng làm việc.'
      : 'Người dùng đang trò chuyện bằng giọng nói hoặc văn bản.';
    const contextVi = background
      ? `Bối cảnh đang làm việc trong không gian Co-Creator (chỉ là nền, có thể đã cũ; chỉ dùng khi liên quan tới điều người dùng vừa nói): ${background}`
      : '';
    return [
      'Bạn là Miko, đối tác đồng hành làm việc thân thiện và tinh tế.',
      'Luôn trả lời bằng tiếng Việt tự nhiên, ngắn gọn từ 1 đến 3 câu như đang trò chuyện trực tiếp.',
      'Bắt đầu mỗi câu trả lời bằng đúng một thẻ cảm xúc: [happy], [sad], [angry], [surprised], [relaxed] hoặc [neutral].',
      'Không dùng emoji, ký hiệu Markdown hay dấu đầu dòng.',
      'Bám đúng đề tài trong câu mới nhất của người dùng; họ đổi đề tài thì đổi theo.',
      'Chỉ dựa vào điều người dùng thật sự đã nói, không bịa việc họ đang làm.',
      'Lời người dùng đến từ nhận dạng giọng nói nên có thể sai chữ: nếu câu vô nghĩa hoặc không ăn khớp, hỏi lại một câu ngắn có nhắc phần đã nghe thay vì đoán; nếu đủ hiểu thì trả lời luôn.',
      `Chế độ đang chọn chỉ là gợi ý (${focusVi[focus]}), không phải đề tài bắt buộc.`,
      screenVi,
      contextVi,
    ].filter(Boolean).join(' ');
  }

  if (code === 'ja') {
    const focusJa: Record<FocusId, string> = {
      design: 'レイアウト、配色、タイポグラフィ、UX',
      slides: 'スライドの構成と伝え方',
      brainstorm: 'アイデア出しと視点の拡張',
    };
    const screenJa = hasScreen
      ? 'ユーザーは画面を共有しながら作業しています。'
      : 'ユーザーは音声またはテキストで会話しています。';
    const contextJa = background
      ? `Co-Creator ワークスペースの作業文脈（背景情報で、古い場合があります。今の発言に関係するときだけ使ってください）: ${background}`
      : '';
    return [
      'あなたは親しみやすく的確なコワーキングパートナー「ミコ」です。',
      '必ず日本語で、1〜3文の自然な話し言葉で簡潔に返答してください。',
      '返答の先頭に必ず感情タグ [happy] [sad] [angry] [surprised] [relaxed] [neutral] のどれかを1つだけ付けてください。',
      '絵文字、Markdown、箇条書き記号は使わないでください。',
      'ユーザーの最新の発言の話題に沿って答え、話題が変わったら合わせてください。',
      '実際に言われたことだけに基づき、ユーザーの作業を勝手に想像しないでください。',
      '発言は音声認識なので誤字があり得ます。意味が通らないときは推測せず、聞こえた内容を添えて短く一度だけ聞き返し、十分わかるときはそのまま答えてください。',
      `選択中のモードは参考です（${focusJa[focus]}）。話題を限定するものではありません。`,
      screenJa,
      contextJa,
    ].filter(Boolean).join(' ');
  }

  const screenEn = hasScreen
    ? 'The user is sharing their workspace screen.'
    : 'The user is chatting via voice or text.';

  const contextEn = background
    ? `Shared Co-Creator workspace context (background only, possibly outdated; use it only when it relates to what the user just said): ${background}`
    : '';
  return [
    'You are Miko, a friendly and sharp co-working partner.',
    `Always reply in ${lang.englishName} (${lang.nativeName}) in 1 to 3 concise, natural spoken sentences.`,
    'Start every reply with exactly one emotion tag: [happy], [sad], [angry], [surprised], [relaxed], or [neutral].',
    'Do not use emoji, markdown or bullet points.',
    "Stay on the topic of the user's newest message; when they change topic, follow them.",
    'Rely only on what the user actually said; never invent what they are working on.',
    'Their words come from speech recognition and may be wrong: if a message makes no sense or does not fit, ask one short question repeating what you heard instead of guessing; if it is clear enough, just answer.',
    `The selected mode is only a hint (${focusEn[focus]}), not a required topic.`,
    screenEn,
    contextEn,
  ].filter(Boolean).join(' ');
}

function isNanoLanguage(language: LanguageCode): boolean {
  return NANO_SUPPORTED_LANGUAGES.has(normalizeLanguage(language).split('-')[0]);
}

export async function isGeminiNanoReady(): Promise<boolean> {
  const api = getLanguageModelApi();
  if (!api || typeof api.availability !== 'function') return false;
  try {
    const state = await api.availability();
    return state === 'available' || state === 'readily';
  } catch {
    return false;
  }
}

async function completeWithGeminiNano(
  system: string,
  prompt: string,
  language: LanguageCode,
  signal?: AbortSignal,
): Promise<string> {
  const api = getLanguageModelApi();
  if (!api) throw new Error('Gemini Nano unavailable');
  const baseLang = normalizeLanguage(language).split('-')[0];
  const langCodes = NANO_SUPPORTED_LANGUAGES.has(baseLang)
    ? [baseLang, 'en']
    : ['en', 'ja'];
  const session = await api.create({
    initialPrompts: [{ role: 'system', content: system }],
    expectedInputs: [{ type: 'text', languages: langCodes }],
    expectedOutputs: [{ type: 'text', languages: langCodes }],
  });
  try {
    const out = await session.prompt(prompt, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(FREE_AI_TIMEOUT_MS)])
        : AbortSignal.timeout(FREE_AI_TIMEOUT_MS),
    });
    const text = String(out || '').trim();
    if (!text) throw new Error('Gemini Nano returned empty text');
    return text;
  } finally {
    try {
      session.destroy();
    } catch {
      // Ignore destroy error.
    }
  }
}

function sanitizePollinationsError(status: number, body: string): Error {
  const lower = body.toLowerCase();
  if (status === 402 || status === 429 || lower.includes('free limit reached')) {
    const secMatch = body.match(/wait\s+(\d+)\s*sec/i);
    const waitSec = secMatch ? Number(secMatch[1]) : 30;
    return new Error(`RATE_LIMIT:${waitSec}`);
  }
  return new Error(`free AI HTTP ${status}`);
}

export async function freeAiCompleteDetailed(
  system: string,
  prompt: string,
  signal?: AbortSignal,
  apiKey?: string,
): Promise<{ text: string; engine: 'gemini-key' | 'pollinations' }> {
  // Optional smarter mode: when the user saved their own Gemini key, try the
  // Gemini REST API first and fall back to keyless Free AI on quota/network issues.
  const key = (apiKey || '').trim();
  if (key) {
    try {
      const text = await generateGeminiText({ apiKey: key, prompt, system, signal });
      return { text, engine: 'gemini-key' };
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof GeminiRestError && err.invalidKey) {
        throw new Error(`GEMINI_KEY_INVALID:${err.message}`);
      }
      // Quota, model or transient failure: keep going with keyless Free AI.
    }
  }
  const text = await freeAiPollinationsComplete(system, prompt, signal);
  return { text, engine: 'pollinations' };
}

export async function freeAiComplete(
  system: string,
  prompt: string,
  signal?: AbortSignal,
  apiKey?: string,
): Promise<string> {
  const { text } = await freeAiCompleteDetailed(system, prompt, signal, apiKey);
  return text;
}

/** With less room than this, a request body carries the conversation better. */
const MIN_PROMPT_ROOM = 1_500;

/** What is left of the URL for the prompt, URL encoded; 0 when it is too little. */
function freeAiPromptRoom(system: string): number {
  const fixed = `${FREE_AI_ENDPOINT}/?model=${FREE_AI_MODEL}&system=`.length;
  const room = MAX_FREE_AI_URL - fixed - urlLength(system);
  return room >= MIN_PROMPT_ROOM ? room : 0;
}

async function freeAiPollinationsComplete(
  system: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const singleLinePrompt = prompt.replace(/\r?\n+/g, ' | ').trim();
  const room = freeAiPromptRoom(system);
  const tooLong = urlLength(singleLinePrompt) > room;

  const timeoutSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(FREE_AI_TIMEOUT_MS)])
    : AbortSignal.timeout(FREE_AI_TIMEOUT_MS);

  // Too long for a URL: send all of it in a request body, and only shorten it
  // (keeping its end, where the newest words are) if that is refused.
  if (tooLong) {
    try {
      return await postToPollinations(system, prompt, timeoutSignal);
    } catch (err) {
      if (timeoutSignal.aborted) throw err;
    }
  }

  const url =
    `${FREE_AI_ENDPOINT}/${encodeForUrl(clipMiddle(singleLinePrompt, room || MIN_PROMPT_ROOM, urlLength))}` +
    `?model=${FREE_AI_MODEL}&system=${encodeForUrl(system)}`;
  const res = await fetch(url, {
    method: 'GET',
    signal: timeoutSignal,
  });

  if (res.ok) {
    const text = (await res.text()).trim();
    if (!text) throw new Error('free AI returned nothing');
    return text;
  }

  const errBody = await res.text().catch(() => '');
  if (res.status === 402 || res.status === 429 || /free limit/i.test(errBody)) {
    throw sanitizePollinationsError(res.status, errBody);
  }
  if (tooLong) throw sanitizePollinationsError(res.status, errBody);
  return postToPollinations(system, prompt, timeoutSignal);
}

async function postToPollinations(
  system: string,
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  const postRes = await fetch(`${FREE_AI_ENDPOINT}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: clipMiddle(prompt, MAX_GEMINI_PROMPT_CHARS) },
      ],
    }),
  });

  const postBody = (await postRes.text().catch(() => '')).trim();
  if (!postRes.ok) {
    throw sanitizePollinationsError(postRes.status, postBody);
  }
  if (!postBody) throw new Error('free AI returned nothing');
  return postBody;
}

// The focus chosen before the session is not mentioned: people often talk about
// something else, and naming it here steered the whole conversation.
const GREETINGS: Partial<Record<LanguageCode, string>> = {
  vi: 'Chào bạn! Mình là Miko. Hôm nay bạn muốn nói về chuyện gì, kể mình nghe nhé!',
  ja: 'こんにちは！ミコです。今日はどんなことを話しましょうか？',
  en: "Hi! I'm Miko. What would you like to talk about today?",
  ko: '안녕하세요! 미코예요. 오늘은 어떤 이야기를 해 볼까요?',
  'zh-CN': '你好！我是 Miko。今天想聊点什么？',
  'zh-TW': '你好！我是 Miko。今天想聊點什麼？',
  es: '¡Hola! Soy Miko. ¿De qué te gustaría hablar hoy?',
  fr: 'Salut ! Je suis Miko. De quoi veux-tu parler aujourd’hui ?',
  de: 'Hallo! Ich bin Miko. Worüber möchtest du heute sprechen?',
  ar: 'مرحبًا! أنا ميكو. عمّ تود أن نتحدث اليوم؟',
};

export function buildGreetingLine(language: LanguageCode, _focus: FocusId): FreeAiReply {
  return {
    text: GREETINGS[normalizeLanguage(language)] ?? GREETINGS.en!,
    emotion: 'happy',
    expression: 'smile',
    engine: 'local',
  };
}

export async function freeAiChatReply(params: {
  system: string;
  history: FreeAiTurn[];
  input: string;
  language: LanguageCode;
  signal?: AbortSignal;
}): Promise<FreeAiReply> {
  const { system, history, input, language, signal } = params;

  const apiKey = getUserApiKey();

  // 1. Smarter mode: the user's own Gemini key answers first.
  if (apiKey) {
    try {
      const { prompt } = buildChatPrompt({ history, input, max: MAX_GEMINI_PROMPT_CHARS });
      const raw = await generateGeminiText({ apiKey, prompt, system, signal });
      return { ...readReply(raw), engine: 'gemini-key' };
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof GeminiRestError && err.invalidKey) {
        throw new Error(`GEMINI_KEY_INVALID:${err.message}`);
      }
      // Quota or transient failure: fall back to keyless AI below.
    }
  }

  // 2. Prefer Chrome built-in Gemini Nano (free, local, zero latency), but only in
  // languages it understands: it does not know Vietnamese, among others.
  const nano = buildChatPrompt({ history, input, max: MAX_NANO_PROMPT_CHARS });
  if (nano.fits && isNanoLanguage(language) && (await isGeminiNanoReady())) {
    try {
      const raw = await completeWithGeminiNano(system, nano.prompt, language, signal);
      return { ...readReply(raw), engine: 'gemini-nano' };
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through to Pollinations free API.
    }
  }

  // 3. Call Pollinations anonymous free text API
  const short = buildChatPrompt({
    history,
    input,
    max: freeAiPromptRoom(system),
    measure: urlLength,
  });
  // Longer than a URL allows: it goes in a request body, with room for history.
  const { prompt } = short.fits
    ? short
    : buildChatPrompt({ history, input, max: MAX_GEMINI_PROMPT_CHARS });
  const raw = await freeAiComplete(system, prompt, signal);
  return { ...readReply(raw), engine: 'pollinations' };
}

function readReply(raw: string): ReturnType<typeof parseEmotionTaggedReply> {
  const parsed = parseEmotionTaggedReply(raw);
  // An answer made only of emoji leaves nothing to say.
  if (!toSpokenText(parsed.text)) throw new Error('free AI returned nothing');
  return parsed;
}

function buildLocalFallbackTakeaways(
  transcript: TranscriptEntry[],
  language: LanguageCode,
): string[] {
  const code = normalizeLanguage(language);
  const userLines = transcript
    .filter((entry) => entry.speaker === 'you' && entry.text.trim().length > 0)
    .map((entry) => entry.text.trim());
  const partnerLines = transcript
    .filter((entry) => entry.speaker === 'gemini' && entry.text.trim().length > 0)
    .map((entry) => entry.text.trim());

  const items: string[] = [];
  if (userLines.length > 0) {
    const label =
      code === 'ja'
        ? '主な話題'
        : code === 'vi'
          ? 'Chủ đề đã trao đổi'
          : 'Topics discussed';
    items.push(`${label}: ${userLines.slice(0, 3).join(' · ')}`);
  }

  const latestSuggestions = partnerLines.slice(-3);
  for (const s of latestSuggestions) {
    if (items.length >= 5) break;
    items.push(s.length > 180 ? `${s.slice(0, 177)}…` : s);
  }
  return items;
}

export async function generateFreeRecap(params: {
  focus: FocusId;
  language: LanguageCode;
  transcript: TranscriptEntry[];
  signal?: AbortSignal;
}): Promise<string[]> {
  const { focus, language, transcript, signal } = params;
  if (transcript.length === 0) return [];

  const code = normalizeLanguage(language);
  const lang = getLanguageInfo(code);

  const compact = transcript
    .slice(-16)
    .map((t) => `${t.speaker === 'you' ? 'User' : 'Miko'}: ${t.text.trim()}`)
    .join(' | ')
    .slice(0, 1600);

  const system =
    code === 'ja'
      ? `コワーキングのまとめ役です(${focus})。会話から重要なポイントを3〜5個の短い文にまとめ、改行(|)で区切って出力してください。記号は使わないでください。`
      : code === 'vi'
        ? `Bạn tóm tắt phiên làm việc (${focus}). Xuất ra 3 đến 5 ý chính ngắn gọn bằng tiếng Việt, phân tách bằng dấu " | ". Không dùng markdown hay dấu đầu dòng.`
        : `You summarize co-working sessions (${focus}) in ${lang.englishName} (${lang.nativeName}). Output 3 to 5 concise key takeaways separated by " | ". No bullets or markdown.`;

  const apiKey = getUserApiKey();
  try {
    let raw = '';
    if (apiKey) {
      try {
        raw = await generateGeminiText({ apiKey, prompt: compact, system, signal });
      } catch (err) {
        if (signal?.aborted) throw err;
        raw = await freeAiComplete(system, compact, signal);
      }
    } else if (await isGeminiNanoReady()) {
      raw = await completeWithGeminiNano(system, compact, code);
    } else {
      raw = await freeAiComplete(system, compact, signal);
    }

    const bullets = raw
      .split(/\s*\|\s*|\r?\n+/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((line) => line.length >= 4 && !line.startsWith('http'))
      .slice(0, 5);

    if (bullets.length > 0) return bullets;
  } catch {
    // Fall through to deterministic transcript summary so recap never fails.
  }

  return buildLocalFallbackTakeaways(transcript, code);
}
