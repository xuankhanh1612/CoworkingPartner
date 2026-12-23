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
import { screenPromptLine, withVisibleScreen, type Screenshot } from './screenVision.ts';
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
import type { SpeakerNames } from './projectsDb.ts';
import {
  fitLines,
  pickEvenly,
  RECAP_NOTHING,
  recapWholeSession,
  shorten,
  splitLongLine,
} from './recapParts.ts';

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
      screenPromptLine(code, hasScreen),
      contextVi,
    ].filter(Boolean).join(' ');
  }

  if (code === 'ja') {
    const focusJa: Record<FocusId, string> = {
      design: 'レイアウト、配色、タイポグラフィ、UX',
      slides: 'スライドの構成と伝え方',
      brainstorm: 'アイデア出しと視点の拡張',
    };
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
      screenPromptLine(code, hasScreen),
      contextJa,
    ].filter(Boolean).join(' ');
  }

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
    screenPromptLine(code, hasScreen),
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
  /** Used instead of `system` when the whole request had to be shortened. */
  shortSystem = system,
): Promise<string> {
  const singleLinePrompt = prompt.replace(/\r?\n+/g, ' | ').trim();
  const tooLong = urlLength(singleLinePrompt) > freeAiPromptRoom(system);
  const urlSystem = tooLong ? shortSystem : system;
  const room = freeAiPromptRoom(urlSystem);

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
    `?model=${FREE_AI_MODEL}&system=${encodeForUrl(urlSystem)}`;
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
  /** Instructions given up first when the request is too long for the keyless AI. */
  extraSystem?: string;
  /** Room for longer replies; only the Gemini key path has such a limit. */
  maxOutputTokens?: number;
  history: FreeAiTurn[];
  input: string;
  language: LanguageCode;
  signal?: AbortSignal;
  /** Current screen frame. Only ever sent to Google, with the user's own key. */
  screenshot?: Screenshot;
}): Promise<FreeAiReply> {
  const { history, input, language, signal, screenshot } = params;
  const system = [params.system, params.extraSystem].filter(Boolean).join(' ');

  const apiKey = getUserApiKey();

  // 1. Smarter mode: the user's own Gemini key answers first.
  if (apiKey) {
    try {
      const { prompt } = buildChatPrompt({ history, input, max: MAX_GEMINI_PROMPT_CHARS });
      const raw = await generateGeminiText({
        apiKey,
        prompt,
        system: screenshot ? withVisibleScreen(system, language) : system,
        image: screenshot,
        signal,
        maxOutputTokens: params.maxOutputTokens,
      });
      return { ...readReply(raw), engine: 'gemini-key' };
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof GeminiRestError && err.invalidKey) {
        throw new Error(`GEMINI_KEY_INVALID:${err.message}`);
      }
      // Quota or transient failure: fall back to keyless AI below, which gets
      // neither the screenshot nor a prompt claiming to see it.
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
  const raw = await freeAiPollinationsComplete(system, prompt, signal, params.system);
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
    items.push(`${label}: ${pickEvenly(userLines, 3).join(' · ')}`);
  }

  // Miko's ideas are labelled, so they never read as the user's decisions.
  const suggested = code === 'ja' ? 'Mikoの提案' : code === 'vi' ? 'Miko gợi ý' : 'Miko suggested';
  // Spread over the session, so a long one is not reduced to its last minutes.
  for (const line of pickEvenly(partnerLines, 2)) {
    items.push(`${suggested}: ${shorten(line, 180)}`);
  }
  return items;
}

/** Room left for the transcript under each engine's own prompt limit. */
const FREE_RECAP_CHARS = 1600;
const KEY_RECAP_CHARS = 7500;

export async function generateFreeRecap(params: {
  /** Kept for callers; the mode is not a topic, so it never reaches the AI. */
  focus?: FocusId;
  language: LanguageCode;
  transcript: TranscriptEntry[];
  speakerNames?: SpeakerNames;
  signal?: AbortSignal;
}): Promise<string[]> {
  const { language, speakerNames, signal } = params;
  if (params.transcript.length === 0) return [];

  const code = normalizeLanguage(language);
  const lang = getLanguageInfo(code);
  const nothing =
    code === 'ja'
      ? 'このセッションには、まとめられるはっきりした内容がありませんでした。'
      : code === 'vi'
        ? 'Phiên này chưa có nội dung rõ ràng để tổng kết.'
        : 'This session had no clear content to summarize.';

  const spoken = params.transcript
    .map((entry) => ({ ...entry, text: stripEmoji(entry.text) }))
    .filter((entry) => /[\p{L}\p{N}]/u.test(entry.text));
  // Miko's greeting names the chosen mode, not anything the user brought up.
  const firstUser = spoken.findIndex((entry) => entry.speaker === 'you');
  if (firstUser < 0) return [nothing];
  const transcript = spoken.slice(firstUser);

  const custom = speakerNames?.you !== speakerNames?.gemini ? speakerNames : undefined;
  const user = custom?.you || 'User';
  const partner = custom?.gemini || 'Miko';
  const crowded =
    transcript.reduce((sum, entry) => sum + entry.text.length + 10, 0) > FREE_RECAP_CHARS;
  const lines = transcript.flatMap((entry) =>
    entry.speaker === 'you'
      ? splitLongLine(user, entry.text)
      : // When room is short it goes to the user's own words.
        splitLongLine(partner, crowded ? shorten(entry.text, 200) : entry.text),
  );

  const rules =
    code === 'ja'
      ? `「${user}」は利用者、「${partner}」はAIです。会話に実際に出てきた内容だけを書き、利用者の発言を優先してください。AIの提案は利用者の決定として書かず、必要なら「${partner}の提案」と明記してください。推測(「かもしれない」など)や会話の雰囲気の説明は禁止です。内容が少なければ1つだけでも構いません。はっきりした内容がなければ ${RECAP_NOTHING} とだけ出力してください。`
      : code === 'vi'
        ? `"${user}" là người dùng, "${partner}" là AI. Chỉ ghi điều thật sự có trong lời thoại, ưu tiên lời của người dùng. Đề xuất của AI không phải quyết định của người dùng; nếu cần nêu thì ghi rõ "${partner} gợi ý". Không suy đoán (như "có thể người dùng..."), không tả không khí hay cách trò chuyện. Ít nội dung thì chỉ ghi 1 ý, không thêm cho đủ. Nếu không có nội dung rõ ràng, chỉ trả lời ${RECAP_NOTHING}.`
        : `"${user}" is the user, "${partner}" is the AI. Write only what was actually said, putting the user's words first. AI suggestions are not user decisions; if one matters, write "${partner} suggested". Never guess ("the user may be...") and never describe the mood or style of the chat. If there is little content, one point is enough; do not pad. If there is no clear content, answer only ${RECAP_NOTHING}.`;
  const finalSystem =
    code === 'ja'
      ? `会話のまとめ役です。重要なポイントを最大5個の短い文にまとめ、" | "で区切って出力してください。記号は使わないでください。(1/4)のような番号は会話の順番です。最初から最後まで偏りなく扱い、番号は書かないでください。${rules}`
      : code === 'vi'
        ? `Bạn tóm tắt lời thoại của một phiên. Xuất ra tối đa 5 ý chính ngắn gọn bằng tiếng Việt, phân tách bằng dấu " | ". Không dùng markdown hay dấu đầu dòng. Số như (1/4) là thứ tự các phần của phiên: lấy ý đều từ đầu đến cuối và không ghi lại số đó. ${rules}`
        : `You summarize the transcript of a session in ${lang.englishName} (${lang.nativeName}). Output at most 5 concise key takeaways separated by " | ". No bullets or markdown. Numbers like (1/4) give the order of the session parts: cover them from start to end and do not repeat the numbers. ${rules}`;
  const partSystem =
    code === 'ja'
      ? `長い会話の一部です。この部分の重要な点を最大3個の短い文にまとめ、" | "で区切って出力してください。記号は使わないでください。${rules}`
      : code === 'vi'
        ? `Đây là một phần lời thoại của một phiên dài. Ghi lại tối đa 3 ý quan trọng của phần này bằng tiếng Việt, mỗi ý một câu ngắn, phân tách bằng dấu " | ". Không dùng markdown. ${rules}`
        : `This is one part of the transcript of a long session. Write at most 3 of its most important points in ${lang.englishName} (${lang.nativeName}), one short sentence each, separated by " | ". No markdown. ${rules}`;

  let apiKey = getUserApiKey();
  try {
    const useNano = !apiKey && isNanoLanguage(code) && (await isGeminiNanoReady());
    const ask = async (system: string, input: string[]): Promise<string> => {
      if (apiKey) {
        try {
          const prompt = fitLines(input, KEY_RECAP_CHARS);
          return await generateGeminiText({ apiKey, prompt, system, signal, temperature: 0.2 });
        } catch (err) {
          if (signal?.aborted) throw err;
          // Do not spend a failing key call on every remaining part.
          apiKey = '';
        }
      }
      const prompt = fitLines(input, FREE_RECAP_CHARS);
      return useNano
        ? completeWithGeminiNano(system, prompt, code)
        : freeAiComplete(system, prompt, signal);
    };
    const items = await recapWholeSession({
      lines,
      partChars: apiKey ? KEY_RECAP_CHARS : FREE_RECAP_CHARS,
      finalSystem,
      partSystem,
      userPrefix: `${user}: `,
      ask,
      signal,
    });
    if (items) return items.length > 0 ? items : [nothing];
  } catch {
    // Fall through to deterministic transcript summary so recap never fails.
  }

  return buildLocalFallbackTakeaways(transcript, code);
}
