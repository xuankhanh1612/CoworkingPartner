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
import type { FocusId } from './voices.js';
import type { SpeakerNames } from './projectsDb.ts';
import { fitLines, pickEvenly, recapWholeSession, splitLongLine } from './recapParts.ts';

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
  const text = (match ? cleaned.slice(match[0].length) : cleaned).trim();
  return {
    text: text || cleaned,
    emotion,
    expression: EMOTION_TO_EXPRESSION[emotion],
  };
}

export function buildPartnerSystemPrompt(
  focus: FocusId,
  language: LanguageCode,
  hasScreen: boolean,
  coCreatorContext = '',
): string {
  const code = normalizeLanguage(language);
  const lang = getLanguageInfo(code);

  const focusEn: Record<FocusId, string> = {
    design: 'Focus on layout, visual hierarchy, color, typography, and UX.',
    slides: 'Focus on slide structure, clarity, conciseness, and storytelling.',
    brainstorm: 'Focus on sparking ideas, asking concise questions, and exploring angles.',
  };

  if (code === 'vi') {
    const focusVi: Record<FocusId, string> = {
      design: 'Tập trung góp ý bố cục, màu sắc, kiểu chữ và trải nghiệm người dùng.',
      slides: 'Tập trung góp ý cấu trúc bài trình bày, độ súc tích và cách kể chuyện.',
      brainstorm: 'Tập trung gợi mở ý tưởng mới, đặt câu hỏi ngắn và mở rộng góc nhìn.',
    };
    const contextVi = coCreatorContext
      ? `Bối cảnh đang làm việc trong không gian Co-Creator (hãy bám sát brief, câu trả lời làm rõ và tư vấn này): ${coCreatorContext}`
      : '';
    return [
      'Bạn là Miko, đối tác đồng hành làm việc thân thiện và tinh tế.',
      'Luôn trả lời bằng tiếng Việt tự nhiên, ngắn gọn từ 1 đến 3 câu như đang trò chuyện trực tiếp.',
      'Bắt đầu mỗi câu trả lời bằng đúng một thẻ cảm xúc: [happy], [sad], [angry], [surprised], [relaxed] hoặc [neutral].',
      'Không dùng ký hiệu Markdown hay dấu đầu dòng.',
      focusVi[focus],
      screenPromptLine(code, hasScreen),
      contextVi,
    ].filter(Boolean).join(' ');
  }

  if (code === 'ja') {
    const focusJa: Record<FocusId, string> = {
      design: 'レイアウト、配色、タイポグラフィ、UXを中心にフィードバックしてください。',
      slides: '構成、簡潔さ、ストーリーテリングを中心にフィードバックしてください。',
      brainstorm: '新しいアイデアの提案、短い問いかけ、視点の拡張を行ってください。',
    };
    const contextJa = coCreatorContext
      ? `Co-Creator ワークスペースの作業文脈（ブリーフ・確認回答・アドバイスに沿って答えてください）: ${coCreatorContext}`
      : '';
    return [
      'あなたは親しみやすく的確なコワーキングパートナー「ミコ」です。',
      '必ず日本語で、1〜3文の自然な話し言葉で簡潔に返答してください。',
      '返答の先頭に必ず感情タグ [happy] [sad] [angry] [surprised] [relaxed] [neutral] のどれかを1つだけ付けてください。',
      'Markdownや箇条書き記号は使わないでください。',
      focusJa[focus],
      screenPromptLine(code, hasScreen),
      contextJa,
    ].filter(Boolean).join(' ');
  }

  const contextEn = coCreatorContext
    ? `Shared Co-Creator workspace context (stay aligned with this brief, answers and advice): ${coCreatorContext}`
    : '';
  return [
    'You are Miko, a friendly and sharp co-working partner.',
    `Always reply in ${lang.englishName} (${lang.nativeName}) in 1 to 3 concise, natural spoken sentences.`,
    'Start every reply with exactly one emotion tag: [happy], [sad], [angry], [surprised], [relaxed], or [neutral].',
    'Do not use markdown or bullet points.',
    focusEn[focus],
    screenPromptLine(code, hasScreen),
    contextEn,
  ].filter(Boolean).join(' ');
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
      signal: AbortSignal.timeout(FREE_AI_TIMEOUT_MS),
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

async function freeAiPollinationsComplete(
  system: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const singleLinePrompt = prompt.replace(/\r?\n+/g, ' | ').trim().slice(0, 1800);
  const url =
    `${FREE_AI_ENDPOINT}/${encodeURIComponent(singleLinePrompt)}` +
    `?model=${FREE_AI_MODEL}&system=${encodeURIComponent(system)}`;

  const timeoutSignal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(FREE_AI_TIMEOUT_MS)])
    : AbortSignal.timeout(FREE_AI_TIMEOUT_MS);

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

  const postRes = await fetch(`${FREE_AI_ENDPOINT}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: timeoutSignal,
    body: JSON.stringify({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt.slice(0, 4000) },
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

const GREETINGS: Partial<Record<LanguageCode, Record<FocusId, string>>> = {
  vi: {
    design: 'Chào bạn! Mình là Miko. Bạn đang chỉnh bố cục hay màu sắc nào hôm nay, kể mình nghe nhé!',
    slides: 'Chào bạn! Mình là Miko. Hãy nói về slide bạn đang làm, mình sẽ góp ý cấu trúc và câu chữ.',
    brainstorm: 'Chào bạn! Mình là Miko. Hôm nay chúng ta cùng nghĩ ý tưởng gì nào?',
  },
  ja: {
    design: 'こんにちは！ミコです。今日はどのデザインやレイアウトを見ていきましょうか？',
    slides: 'こんにちは！ミコです。作っているスライドの相談、なんでも話してくださいね。',
    brainstorm: 'こんにちは！ミコです。今日はどんなアイデアを一緒に広げましょうか？',
  },
  en: {
    design: "Hi! I'm Miko. Tell me what layout or interface you're working on today.",
    slides: "Hi! I'm Miko. Share your slide topic and we can sharpen the structure together.",
    brainstorm: "Hi! I'm Miko. What idea would you like to bounce around today?",
  },
  ko: {
    design: '안녕하세요! 미코예요. 오늘 작업 중인 레이아웃이나 디자인을 들려주세요.',
    slides: '안녕하세요! 미코예요. 만들고 계신 슬라이드 주제와 구성을 같이 다듬어 봐요.',
    brainstorm: '안녕하세요! 미코예요. 오늘 어떤 아이디어를 함께 떠올려 볼까요?',
  },
  'zh-CN': {
    design: '你好！我是 Miko。告诉我你今天正在调整什么界面或布局吧。',
    slides: '你好！我是 Miko。分享你的幻灯片主题，我们一起来优化结构。',
    brainstorm: '你好！我是 Miko。今天想一起头脑风暴什么点子？',
  },
  'zh-TW': {
    design: '你好！我是 Miko。告訴我你今天正在調整什麼介面或版面吧。',
    slides: '你好！我是 Miko。分享你的簡報主題，我們一起來優化結構。',
    brainstorm: '你好！我是 Miko。今天想一起腦力激盪什麼點子？',
  },
  es: {
    design: '¡Hola! Soy Miko. Cuéntame en qué diseño o interfaz estás trabajando hoy.',
    slides: '¡Hola! Soy Miko. Comparte tu presentación y afinamos la estructura juntos.',
    brainstorm: '¡Hola! Soy Miko. ¿Qué idea te gustaría explorar hoy?',
  },
  fr: {
    design: 'Salut ! Je suis Miko. Dis-moi sur quelle interface ou mise en page tu travailles.',
    slides: 'Salut ! Je suis Miko. Parle-moi de tes diapositives et on affine la structure ensemble.',
    brainstorm: 'Salut ! Je suis Miko. Quelle idée veux-tu explorer aujourd’hui ?',
  },
  de: {
    design: 'Hallo! Ich bin Miko. Erzähl mir, an welchem Layout oder UI du heute arbeitest.',
    slides: 'Hallo! Ich bin Miko. Teil dein Folienthema und wir schärfen die Struktur zusammen.',
    brainstorm: 'Hallo! Ich bin Miko. Welche Idee möchtest du heute durchdenken?',
  },
  ar: {
    design: 'مرحبًا! أنا ميكو. أخبرني بالتصميم أو الواجهة التي تعمل عليها اليوم.',
    slides: 'مرحبًا! أنا ميكو. شاركني موضوع الشرائح لنحسّن بنيتها معًا.',
    brainstorm: 'مرحبًا! أنا ميكو. ما الفكرة التي تود استكشافها اليوم؟',
  },
};

export function buildGreetingLine(language: LanguageCode, focus: FocusId): FreeAiReply {
  const code = normalizeLanguage(language);
  const localized = GREETINGS[code] ?? GREETINGS.en!;
  return {
    text: localized[focus],
    emotion: 'happy',
    expression: 'smile',
    engine: 'local',
  };
}

export async function freeAiChatReply(params: {
  system: string;
  /** Room for longer replies; only the Gemini key path has such a limit. */
  maxOutputTokens?: number;
  history: FreeAiTurn[];
  input: string;
  language: LanguageCode;
  signal?: AbortSignal;
  /** Current screen frame. Only ever sent to Google, with the user's own key. */
  screenshot?: Screenshot;
}): Promise<FreeAiReply> {
  const { system, history, input, language, signal, screenshot } = params;
  const turns = history
    .slice(-6)
    .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
    .join(' | ');
  const prompt = turns
    ? `${turns} | User: ${input} | Assistant:`
    : `User: ${input} | Assistant:`;

  const apiKey = getUserApiKey();

  // 1. Smarter mode: the user's own Gemini key answers first.
  if (apiKey) {
    try {
      const raw = await generateGeminiText({
        apiKey,
        prompt,
        system: screenshot ? withVisibleScreen(system, language) : system,
        image: screenshot,
        signal,
        maxOutputTokens: params.maxOutputTokens,
      });
      const parsed = parseEmotionTaggedReply(raw);
      return { ...parsed, engine: 'gemini-key' };
    } catch (err) {
      if (signal?.aborted) throw err;
      if (err instanceof GeminiRestError && err.invalidKey) {
        throw new Error(`GEMINI_KEY_INVALID:${err.message}`);
      }
      // Quota or transient failure: fall back to keyless AI below, which gets
      // neither the screenshot nor a prompt claiming to see it.
    }
  }

  // 2. Prefer Chrome built-in Gemini Nano (free, local, zero latency)
  if (await isGeminiNanoReady()) {
    try {
      const raw = await completeWithGeminiNano(system, prompt, language);
      const parsed = parseEmotionTaggedReply(raw);
      return { ...parsed, engine: 'gemini-nano' };
    } catch {
      // Fall through to Pollinations free API.
    }
  }

  // 3. Call Pollinations anonymous free text API
  const raw = await freeAiComplete(system, prompt, signal);
  const parsed = parseEmotionTaggedReply(raw);
  return { ...parsed, engine: 'pollinations' };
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

  // Spread over the session, so a long one is not reduced to its last minutes.
  for (const s of pickEvenly(partnerLines, 3)) {
    if (items.length >= 5) break;
    items.push(s.length > 180 ? `${s.slice(0, 177)}…` : s);
  }
  return items;
}

/** Room left for the transcript under each engine's own prompt limit. */
const FREE_RECAP_CHARS = 1600;
const KEY_RECAP_CHARS = 7500;

export async function generateFreeRecap(params: {
  focus: FocusId;
  language: LanguageCode;
  transcript: TranscriptEntry[];
  speakerNames?: SpeakerNames;
  signal?: AbortSignal;
}): Promise<string[]> {
  const { focus, language, transcript, speakerNames, signal } = params;
  if (transcript.length === 0) return [];

  const code = normalizeLanguage(language);
  const lang = getLanguageInfo(code);
  const lines = transcript.flatMap((entry) =>
    splitLongLine(
      entry.speaker === 'you' ? speakerNames?.you || 'User' : speakerNames?.gemini || 'Miko',
      entry.text,
    ),
  );

  const finalSystem =
    code === 'ja'
      ? `コワーキングのまとめ役です(${focus})。会話から重要なポイントを3〜5個の短い文にまとめ、改行(|)で区切って出力してください。記号は使わないでください。(1/4)のような番号は会話の順番で、最初から最後まで偏りなく含めてください。`
      : code === 'vi'
        ? `Bạn tóm tắt phiên làm việc (${focus}). Xuất ra 3 đến 5 ý chính ngắn gọn bằng tiếng Việt, phân tách bằng dấu " | ". Không dùng markdown hay dấu đầu dòng. Số như (1/4) là thứ tự các phần của phiên; hãy lấy ý đều từ đầu đến cuối và không ghi lại số đó.`
        : `You summarize co-working sessions (${focus}) in ${lang.englishName} (${lang.nativeName}). Output 3 to 5 concise key takeaways separated by " | ". No bullets or markdown. Numbers like (1/4) give the order of the session parts: cover them from start to end and do not repeat the numbers.`;
  const partSystem =
    code === 'ja'
      ? `長い会話の一部です(${focus})。この部分の重要な点を2〜3個の短い文にまとめ、" | "で区切って出力してください。記号は使わないでください。`
      : code === 'vi'
        ? `Đây là một phần của phiên làm việc dài (${focus}). Ghi lại 2 đến 3 ý quan trọng của phần này bằng tiếng Việt, mỗi ý một câu ngắn, phân tách bằng dấu " | ". Không dùng markdown.`
        : `This is one part of a long co-working session (${focus}). Write its 2 to 3 most important points in ${lang.englishName} (${lang.nativeName}), one short sentence each, separated by " | ". No markdown.`;

  let apiKey = getUserApiKey();
  try {
    const useNano = !apiKey && (await isGeminiNanoReady());
    const ask = async (system: string, input: string[]): Promise<string> => {
      if (apiKey) {
        try {
          const prompt = fitLines(input, KEY_RECAP_CHARS);
          return await generateGeminiText({ apiKey, prompt, system, signal });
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
      ask,
      signal,
    });
    if (items) return items;
  } catch {
    // Fall through to deterministic transcript summary so recap never fails.
  }

  return buildLocalFallbackTakeaways(transcript, code);
}
