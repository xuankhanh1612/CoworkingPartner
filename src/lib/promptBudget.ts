/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Fits a conversation into what an AI endpoint accepts. The user's newest words
// always survive: the oldest turns are dropped first, and whole.

export interface PromptTurn {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * The keyless endpoint takes the whole request in its URL, so length is counted
 * after URL encoding (a Vietnamese letter can take 9 characters). Common servers
 * refuse request lines beyond 8 KB; this leaves some room below that.
 */
export const MAX_FREE_AI_URL = 7_000;
/** Limits of the other engines, in characters. */
export const MAX_GEMINI_PROMPT_CHARS = 24_000;
export const MAX_NANO_PROMPT_CHARS = 4_000;

export type Measure = (text: string) => number;

export const plainLength: Measure = (text) => text.length;

/** Half of a split emoji cannot be URL encoded and would throw. */
export const encodeForUrl = (text: string) => encodeURIComponent(text.replace(/\p{Surrogate}/gu, ''));

export const urlLength: Measure = (text) => encodeForUrl(text).length;

/** Keep the start and the end of an oversized text, and say that some is missing. */
export function clipMiddle(text: string, max: number, measure: Measure = plainLength): string {
  if (measure(text) <= max) return text;
  const chars = Array.from(text);
  const mark = ' […] ';
  const cut = (keep: number) => {
    const head = Math.floor(keep / 3);
    return chars.slice(0, head).join('') + mark + chars.slice(chars.length - (keep - head)).join('');
  };
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(cut(mid)) <= max) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? cut(low) : '';
}

const oneLine = (text: string) => text.replace(/\s*\r?\n+\s*/g, ' ').trim();

/**
 * Write the conversation as one prompt within `max`. The newest user message is
 * never shortened: `fits` is false when it alone is too long, so the caller can
 * pick another way to send it.
 */
export function buildChatPrompt(params: {
  history: readonly PromptTurn[];
  input: string;
  max: number;
  measure?: Measure;
}): { prompt: string; fits: boolean } {
  const { history, max, measure = plainLength } = params;
  const newest = `User: ${oneLine(params.input)} | Assistant:`;
  const intro = 'Earlier turns, oldest first: ';
  const bridge = ' | Reply to this newest message: ';

  let used = measure(newest);
  const fits = used <= max;
  used += measure(intro) + measure(bridge);
  const kept: string[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const text = oneLine(history[i].text);
    if (!text) continue;
    const line = `${history[i].role === 'user' ? 'User' : 'Assistant'}: ${text}`;
    const cost = measure(line) + (kept.length > 0 ? measure(' | ') : 0);
    if (used + cost > max) break;
    used += cost;
    kept.unshift(line);
  }
  return {
    prompt: kept.length > 0 ? `${intro}${kept.join(' | ')}${bridge}${newest}` : newest,
    fits,
  };
}
