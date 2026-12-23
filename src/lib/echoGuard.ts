/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Keeps the partner's own voice out of the conversation. With speakers on, the
// microphone hears the partner's speech and speech recognition reports it as
// if the user had said it. The microphone stays open so the user can still
// interrupt; only words that repeat what the partner is saying are removed.

/** Recognition reports words a little late, so speech counts for this long after it ends. */
export const ECHO_GRACE_MS = 600;

/** From this share of repeated words on, the rest is taken for misheard echo. */
const ECHO_SHARE = 0.6;
const MIN_RUN = 3;

interface Word {
  key: string;
  start: number;
  end: number;
}

export function splitWords(text: string): Word[] {
  const words: Word[] = [];
  const add = (raw: string, start: number) =>
    words.push({ key: raw.normalize('NFC').toLowerCase(), start, end: start + raw.length });
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    // Also splits languages written without spaces (Japanese, Chinese, Thai).
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) {
      if (part.isWordLike) add(part.segment, part.index);
    }
    return words;
  }
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) add(match[0], match.index);
  return words;
}

/** For each heard word, the index of the spoken word it repeats (in order), or -1. */
function alignWords(heard: Word[], spoken: Word[]): number[] {
  const best = Array.from({ length: heard.length + 1 }, () =>
    new Array<number>(spoken.length + 1).fill(0),
  );
  for (let i = heard.length - 1; i >= 0; i--) {
    for (let j = spoken.length - 1; j >= 0; j--) {
      best[i][j] =
        heard[i].key === spoken[j].key
          ? best[i + 1][j + 1] + 1
          : Math.max(best[i + 1][j], best[i][j + 1]);
    }
  }
  const matches = new Array<number>(heard.length).fill(-1);
  let i = 0;
  let j = 0;
  while (i < heard.length && j < spoken.length) {
    if (heard[i].key === spoken[j].key) matches[i++] = j++;
    else if (best[i][j + 1] >= best[i + 1][j]) j++;
    else i++;
  }
  return matches;
}

/** Remove the partner's words from what was heard. Empty when it was all echo. */
export function stripEcho(heardText: string, spokenText: string): string {
  const heard = splitWords(heardText);
  const spoken = splitWords(spokenText);
  if (heard.length === 0 || spoken.length === 0) return heardText.trim();
  const matches = alignWords(heard, spoken);
  const repeated = matches.filter((j) => j >= 0).length;

  if (repeated / heard.length >= ECHO_SHARE) {
    // Mostly echo. Words after it are the user's if the partner had finished,
    // or if there are enough of them not to be a misheard bit of the speech.
    const last = matches.findLastIndex((j) => j >= 0);
    const rest = heard.length - 1 - last;
    const finished = matches[last] === spoken.length - 1;
    if (rest === 0 || (!finished && rest < MIN_RUN)) return '';
    return heardText.slice(heard[last + 1].start).trim();
  }

  // Mostly the user: cut out only the longer stretches repeated word for word.
  let kept = '';
  let from = 0;
  for (let i = 0; i < heard.length; ) {
    let end = i + 1;
    if (matches[i] >= 0) {
      while (end < heard.length && matches[end] === matches[end - 1] + 1) end++;
      if (end - i >= MIN_RUN) {
        kept += heardText.slice(from, heard[i].start);
        from = end < heard.length ? heard[end].start : heardText.length;
      }
    }
    i = end;
  }
  return (kept + heardText.slice(from)).trim();
}

export interface SpokenLine {
  text: string;
  startedAt: number;
  /** Infinity while it is still being spoken. */
  endedAt: number;
}

/**
 * Clean one recognised phrase. Only speech that overlaps the phrase counts, so
 * an answer given after the partner stopped is kept even if it repeats words
 * from the question.
 */
export function removePartnerEcho(
  heard: string,
  heardFrom: number,
  lines: readonly SpokenLine[],
): string {
  return lines
    .filter((line) => heardFrom <= line.endedAt + ECHO_GRACE_MS)
    .reduce((text, line) => stripEcho(text, line.text), heard.trim());
}
