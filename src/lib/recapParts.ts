/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Recap of a whole session, however long: the transcript is cut into a few
// consecutive parts, each part is summarized, then the notes are combined.
// Keyless AI is rate limited, so the number of calls and the total time are
// capped, and any part the AI could not read is covered by on-device notes.

export const RECAP_MAX_PARTS = 4;
export const RECAP_MAX_ITEMS = 5;
export const RECAP_DEADLINE_MS = 90_000;
/** Longest rate-limit wait worth sitting through; happens at most once. */
export const RECAP_MAX_WAIT_SEC = 35;

const SEPARATOR = ' | ';
const MIN_LINE_CHARS = 40;
const LONG_LINE_CHARS = 500;

export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  // Keep both ends: conclusions tend to come last.
  const tail = Math.floor((max - 3) * 0.4);
  return `${text.slice(0, max - 3 - tail).trimEnd()} … ${text.slice(text.length - tail).trimStart()}`;
}

/** `count` items spread evenly from first to last. */
export function pickEvenly<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items.slice();
  if (count <= 1) return items.slice(0, Math.max(0, count));
  return Array.from(
    { length: count },
    (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))],
  );
}

/** Joins lines within `maxChars`, trimming long lines before giving up any line. */
export function fitLines(lines: string[], maxChars: number): string {
  const joined = lines.join(SEPARATOR);
  if (joined.length <= maxChars) return joined;
  const sizeAt = (cap: number) =>
    lines.reduce((sum, line) => sum + Math.min(line.length, cap) + SEPARATOR.length, -SEPARATOR.length);
  if (sizeAt(MIN_LINE_CHARS) > maxChars) {
    const count = Math.max(1, Math.floor(maxChars / (MIN_LINE_CHARS + SEPARATOR.length)));
    return pickEvenly(lines, count)
      .map((line) => shorten(line, MIN_LINE_CHARS))
      .join(SEPARATOR);
  }
  let low = MIN_LINE_CHARS;
  let high = maxChars;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (sizeAt(middle) <= maxChars) low = middle;
    else high = middle - 1;
  }
  return lines.map((line) => shorten(line, low)).join(SEPARATOR);
}

/** One very long turn must not count as a single unsplittable line. */
export function splitLongLine(label: string, text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const pieces: string[] = [];
  let rest = clean;
  while (rest.length > LONG_LINE_CHARS) {
    const space = rest.lastIndexOf(' ', LONG_LINE_CHARS);
    const cut = space > LONG_LINE_CHARS / 2 ? space : LONG_LINE_CHARS;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces.map((piece) => `${label}: ${piece}`);
}

/** Consecutive parts of similar size that together hold every line. */
export function splitIntoParts(lines: string[], partChars: number, maxParts = RECAP_MAX_PARTS): string[][] {
  const total = lines.reduce((sum, line) => sum + line.length + SEPARATOR.length, 0);
  if (total - SEPARATOR.length <= partChars) return lines.length > 0 ? [lines] : [];
  const count = Math.min(maxParts, Math.max(2, Math.ceil(total / (partChars * 0.9))));
  const parts: string[][] = Array.from({ length: count }, () => []);
  let used = 0;
  for (const line of lines) {
    const size = line.length + SEPARATOR.length;
    parts[Math.min(count - 1, Math.floor(((used + size / 2) * count) / total))].push(line);
    used += size;
  }
  return parts.filter((part) => part.length > 0);
}

/** What the AI answers when a session or a part holds nothing to report. */
export const RECAP_NOTHING = 'NONE';

export function saysNothing(raw: string): boolean {
  return /^[\s"'`*.[(]*none[\s"'`*.\])]*$/i.test(raw);
}

/** Pictures are decoration: read as content they make the AI invent a topic. */
export function stripEmoji(text: string): string {
  return text
    .replace(/[0-9#*]\uFE0F?\u20E3/g, ' ')
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0F]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Guesses about the user and remarks on the mood of the chat are not takeaways. */
const NOT_A_TAKEAWAY = [
  /^(?:có thể|có lẽ|có vẻ|dường như|hình như)(?: là| như)? (?:người dùng|bạn ấy|họ)(?=\s)/iu,
  /^người dùng (?:có thể|có lẽ|có vẻ|dường như|hình như)(?=\s)/iu,
  /(?:trò chuyện|hội thoại|trao đổi) (?:đã |đang )?(?:diễn ra|mang (?:tính|không khí))(?=\s)/iu,
  /^(?:perhaps|maybe|possibly|it (?:seems|appears|looks like))\b/i,
  /^(?:the )?user (?:may|might|could|possibly|probably|seems|appears)\b/i,
  /^the (?:conversation|chat|discussion|session) (?:was|is|had|has|felt|remained) (?:a |an |very )?(?:friendly|casual|warm|positive|pleasant|relaxed|light)/i,
  /ユーザーは.*(?:かもしれ|ようです|と思われ)/,
  /会話は.*(?:和やか|友好的|楽し)/,
];

export function parseRecapItems(raw: string, max = RECAP_MAX_ITEMS): string[] {
  return raw
    .split(/\s*\|\s*|\r?\n+/)
    .map((line) =>
      line
        .replace(/\*\*/g, '')
        // List markers only: "16px grid" and "1.5x" keep their numbers.
        .replace(/^\s*(?:[-*•–]+(?!\d)|\d{1,2}[.)](?!\d))\s*/, '')
        .trim(),
    )
    .filter((line) => line.length >= 4 && !line.startsWith('http') && !saysNothing(line))
    .filter((line) => !NOT_A_TAKEAWAY.some((pattern) => pattern.test(line)))
    .slice(0, max);
}

function rateLimitSeconds(error: unknown): number | null {
  const match = error instanceof Error ? error.message.match(/^RATE_LIMIT:(\d+)/) : null;
  return match ? Number(match[1]) : null;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface WholeRecapOptions {
  /** "Speaker: text" lines in time order. */
  lines: string[];
  partChars: number;
  /** Instructions for a session (or combined notes) and for one part of it. */
  finalSystem: string;
  partSystem: string;
  /** Starts every line of the user, whose words come first in fallbacks. */
  userPrefix?: string;
  ask: (system: string, lines: string[]) => Promise<string>;
  signal?: AbortSignal;
  wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
}

/**
 * Null when the AI gave nothing usable, so the caller can fall back; an empty
 * list when it read everything and found nothing to report.
 */
export async function recapWholeSession(options: WholeRecapOptions): Promise<string[] | null> {
  const { lines, partChars, finalSystem, partSystem, ask, signal } = options;
  const wait = options.wait ?? sleep;
  const now = options.now ?? Date.now;
  const parts = splitIntoParts(lines, partChars);
  if (parts.length === 0) return null;
  if (parts.length === 1) {
    const raw = await ask(finalSystem, parts[0]);
    if (saysNothing(raw)) return [];
    const items = parseRecapItems(raw);
    return items.length > 0 ? items : null;
  }

  const deadline = now() + RECAP_DEADLINE_MS;
  let waited = false;
  let failures = 0;
  let stopped = false;

  /** Null: no usable answer. Empty: the AI says there is nothing here. */
  const tryAsk = async (system: string, input: string[]): Promise<string[] | null> => {
    if (stopped || now() >= deadline) return null;
    try {
      const raw = await ask(system, input);
      failures = 0;
      if (saysNothing(raw)) return [];
      const items = parseRecapItems(raw);
      return items.length > 0 ? items : null;
    } catch (error) {
      if (signal?.aborted) throw error;
      const seconds = rateLimitSeconds(error);
      if (seconds !== null) {
        if (waited || seconds > RECAP_MAX_WAIT_SEC || now() + seconds * 1000 >= deadline) {
          stopped = true;
          return null;
        }
        waited = true;
        await wait(seconds * 1000, signal);
        return tryAsk(system, input);
      }
      failures++;
      if (failures >= 2) stopped = true;
      return null;
    }
  };

  const notes: string[][] = [];
  let answered = 0;
  for (const part of parts) {
    const items = await tryAsk(partSystem, part);
    if (items) answered++;
    const kept = items ?? localNotes(part, options.userPrefix);
    if (kept.length > 0) notes.push(kept);
  }
  if (answered === 0) return null;
  if (notes.length === 0) return [];

  const combined = await tryAsk(
    finalSystem,
    notes.map((items, i) => `(${i + 1}/${notes.length}) ${items.join('; ')}`),
  );
  if (combined) return combined;

  // Combining failed: one note from every part first, then the spare room.
  const quota = notes.map(() => 1);
  let room = RECAP_MAX_ITEMS - notes.length;
  for (let i = 0; room > 0 && i < notes.length; i++) {
    if (notes[i].length > 1) {
      quota[i]++;
      room--;
    }
  }
  return notes.flatMap((items, i) => items.slice(0, quota[i]));
}

/** Stand-in for a part the AI did not summarize: its most substantial line. */
function localNotes(part: string[], userPrefix = ''): string[] {
  const own = part.filter((line) => line.startsWith(userPrefix));
  const from = own.length > 0 ? own : part;
  const longest = from.reduce((best, line) => (line.length > best.length ? line : best), from[0]);
  return [shorten(longest, 180)];
}
