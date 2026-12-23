/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Direct browser client for the Gemini text REST API. Only used when the user
// optionally pastes their own Gemini API key to switch to smarter replies.
// Falls back across known text models when one is unavailable.

export const GEMINI_REST_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_REST_TIMEOUT_MS = 30_000;

/** Text models tried in order; a 404 on one falls through to the next. */
export const GEMINI_TEXT_MODELS: readonly string[] = [
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

const INVALID_KEY_PATTERN =
  /api[_ ]?key|API_KEY_INVALID|API key not valid|permission|unauthenticated|unauthorized/i;

export interface GeminiRestErrorOptions {
  status?: number;
  invalidKey?: boolean;
  modelMissing?: boolean;
}

export class GeminiRestError extends Error {
  status: number;
  invalidKey: boolean;
  modelMissing: boolean;

  constructor(message: string, options: GeminiRestErrorOptions = {}) {
    super(message);
    this.name = 'GeminiRestError';
    this.status = options.status ?? 0;
    this.invalidKey = Boolean(options.invalidKey);
    this.modelMissing = Boolean(options.modelMissing);
  }
}

export interface GeminiGenerateOptions {
  apiKey: string;
  prompt: string;
  system?: string;
  /** Inline picture sent with the prompt; `data` is plain base64. */
  image?: { mimeType: string; data: string };
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiResponseShape {
  candidates?: Array<{
    content?: { parts?: GeminiCandidatePart[] };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

function extractErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    const message = parsed?.error?.message;
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // Non-JSON error body.
  }
  return raw.slice(0, 200);
}

async function postGenerateContent(
  model: string,
  payload: Record<string, unknown>,
  apiKey: string,
  signal: AbortSignal,
): Promise<{ ok: boolean; status: number; raw: string }> {
  const res = await fetch(`${GEMINI_REST_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(payload),
    signal,
  });
  const raw = await res.text().catch(() => '');
  return { ok: res.ok, status: res.status, raw };
}

function classifyFailure(status: number, raw: string, hasImage = false): GeminiRestError {
  const message = extractErrorMessage(raw);
  if (status === 404) {
    return new GeminiRestError(message || 'model not found', { status, modelMissing: true });
  }
  const invalidKey =
    status === 401 ||
    status === 403 ||
    // With a picture attached, a 400 may be about the picture: keep the user's key.
    (status === 400 && !hasImage) ||
    INVALID_KEY_PATTERN.test(message);
  return new GeminiRestError(message || `Gemini REST HTTP ${status}`, { status, invalidKey });
}

function buildGeneratePayload(options: GeminiGenerateOptions): Record<string, unknown> {
  const { image } = options;
  const payload: Record<string, unknown> = {
    contents: [
      {
        role: 'user',
        parts: [
          ...(image ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }] : []),
          { text: options.prompt.slice(0, 8000) },
        ],
      },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.8,
      maxOutputTokens: options.maxOutputTokens ?? 1024,
      ...(options.json ? { responseMimeType: 'application/json' } : null),
    },
  };
  if (options.system) {
    payload.systemInstruction = { parts: [{ text: options.system }] };
  }
  return payload;
}

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(GEMINI_REST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function readCandidateText(raw: string): string {
  let parsed: GeminiResponseShape;
  try {
    parsed = JSON.parse(raw) as GeminiResponseShape;
  } catch {
    throw new GeminiRestError('Gemini REST returned invalid JSON');
  }
  const parts = parsed?.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  if (!text) {
    const reason = parsed?.promptFeedback?.blockReason || parsed?.candidates?.[0]?.finishReason || '';
    throw new GeminiRestError(reason ? `Gemini REST blocked: ${reason}` : 'Gemini REST returned nothing');
  }
  return text;
}

/** Generates a plain-text reply with the user's own Gemini API key. */
export async function generateGeminiText(options: GeminiGenerateOptions): Promise<string> {
  if (!options.apiKey) throw new GeminiRestError('Missing Gemini API key', { invalidKey: true });
  const signal = withTimeout(options.signal);
  const payload = buildGeneratePayload(options);
  let lastError: GeminiRestError | null = null;

  for (const model of GEMINI_TEXT_MODELS) {
    const result = await postGenerateContent(model, payload, options.apiKey, signal);
    if (result.ok) return readCandidateText(result.raw);
    const error = classifyFailure(result.status, result.raw, Boolean(options.image));
    if (error.modelMissing) {
      lastError = error;
      continue;
    }
    throw error;
  }
  throw lastError ?? new GeminiRestError('No Gemini text model is available');
}

export type GeminiKeyVerifyResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'unreachable' };

/**
 * Checks a pasted key with a tiny request. Rejects only when Google clearly
 * reports the key as invalid; unreachable networks/timeouts do not block saving.
 */
export async function verifyGeminiApiKey(apiKey: string): Promise<GeminiKeyVerifyResult> {
  const key = apiKey.trim();
  if (!key) return { ok: false, reason: 'invalid' };
  const signal = withTimeout();
  const payload = buildGeneratePayload({
    apiKey: key,
    prompt: 'ping',
    temperature: 0,
    maxOutputTokens: 8,
  });
  let unreachable = false;

  for (const model of GEMINI_TEXT_MODELS) {
    let result: { ok: boolean; status: number; raw: string };
    try {
      result = await postGenerateContent(model, payload, key, signal);
    } catch {
      return { ok: false, reason: 'unreachable' };
    }
    if (result.ok) return { ok: true };
    const error = classifyFailure(result.status, result.raw);
    if (error.modelMissing) {
      unreachable = true;
      continue;
    }
    if (error.invalidKey) return { ok: false, reason: 'invalid' };
    unreachable = true;
  }
  return { ok: false, reason: unreachable ? 'unreachable' : 'invalid' };
}
