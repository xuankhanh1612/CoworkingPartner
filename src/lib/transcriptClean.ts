/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// On-device transcript cleanup: drops hesitation sounds and collapses obvious
// stutters. It never calls an AI and prefers leaving a line alone over breaking
// it: Vietnamese reduplication ("xanh xanh", "từ từ") must survive.

import type { TranscriptEntry } from './captions.js';
import { normalizeLanguage } from './languages.js';

export interface CleanTextResult {
  text: string;
  removedWords: number;
}

export interface CleanTranscriptResult {
  entries: TranscriptEntry[];
  removedWords: number;
  changedLines: number;
  removedLines: number;
}

type GapKind = 'plain' | 'pause' | 'strong' | 'other';

const WORD_PATTERN = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;

/** Sounds that carry no meaning in any supported language ("ừ" = yes is not one). */
const FILLER_PATTERN = /^(?:ờ+m*|ừ+m+|uh+m*|um{2,}|erm+)$/u;
/** "ậm ờ", "ỡm ờ" are real words that end in "ờ". */
const BEFORE_REAL_O = new Set(['ậm', 'ầm', 'ỡm', 'ú']);
/** "uh huh" (yes) and "uh oh" are answers, not hesitation. */
const AFTER_REAL_UH = new Set(['huh', 'oh']);
/** "um tùm", "um sùm": real Vietnamese words that start with "um". */
const AFTER_REAL_UM = new Set(['tùm', 'sùm', 'xùm', 'tum']);
/** "um" is an ordinary word here (German "at/around", Portuguese "one"). */
const UM_IS_A_WORD = new Set(['de', 'pt']);

/** Repeating a digit is dictation, not a stutter. */
const NUMBER_WORDS = new Set(
  ('một hai ba bốn tư năm lăm sáu bảy bẩy tám chín mười mươi linh lẻ trăm nghìn ngàn triệu ' +
    'zero one two three four five six seven eight nine ten hundred thousand million ' +
    'いち に さん よん ご ろく なな はち きゅう ゼロ').split(' '),
);
/** Vietnamese "không" is both "no" and "zero". */
const MAYBE_ZERO = new Set(['không', 'oh', 'o']);

/** Laughter and singing: long runs are intended. */
const SOUNDS = new Set('ha haha hehe hihi hì hí hê he hi la na lá bla blah'.split(' '));
const LAUGHTER = new Set('ha haha hehe hihi hì hí'.split(' '));

/** Words whose doubled form is itself a word: a long run falls back to the pair. */
const REDUPLICATED = new Set(
  ('từ luôn dần mãi thường xanh đỏ vàng trắng đen tím hồng nâu xám xinh hay ngày người nhà đời nơi ' +
    'sáng chiều tối đêm xa gần đều lâu nhè nhẹ ầm ào ngoan hiền cao thấp mập béo gầy tròn vuông vui ' +
    'buồn hơi chậm nhanh mau sớm đi ai đâu gì song khăng rưng hằm lăm oang chang đùng ngọt chua cay ' +
    'mặn nhạt mềm cứng dài ngắn to nhỏ bye knock').split(' '),
);
/** "very, very good" is emphasis. */
const INTENSIFIERS = new Set('rất very really many much long'.split(' '));

const fold = (word: string) => word.normalize('NFC').toLowerCase();

function gapKind(gap: string): GapKind {
  const withoutEllipsis = gap.replace(/\.{2,}|…/g, '');
  if (/[.!?。！？:：]/.test(withoutEllipsis)) return 'strong';
  if (/[^\s,，、;；]/.test(withoutEllipsis)) return 'other';
  return /[^\s]/.test(gap) ? 'pause' : 'plain';
}

/** Japanese has no spaces, so its hesitation sounds are matched in place. */
function dropJapaneseFillers(text: string): CleanTextResult {
  let removedWords = 0;
  const drop = (_match: string, before = '') => {
    removedWords++;
    return before;
  };
  const stripped = text
    // えーと / えーっと / えっと, but not 「えーと言った」 or 「ねえっと」.
    .replace(/(^|[^ねへえげせてめれけべぜ考])(?:えー+っ?と|えっと)[ーぉ]*(?![言い思])(?:[\s、,，…]|\.{2,})*/gu, drop)
    // ええと and あのう can start real words, so they need a break on both sides.
    .replace(/(^|[\s、,，。.!?！？…])(?:ええっ?と|あのう)(?:(?:[\s、,，…]|\.{2,})+|(?=[。.!?！？]|$))/gu, drop)
    .replace(/(^|[\s、,，。.!?！？…])あの[ー〜]+(?:[\s、,，…]|\.{2,})*/gu, drop);
  if (removedWords === 0) return { text, removedWords };
  return {
    text: stripped
      .replace(/[\s、,，]+(?=[。.!?！？])/g, '')
      .replace(/^[\s、,，。.!?！？…]+|[\s、,，]+$/g, ''),
    removedWords,
  };
}

export function cleanTranscriptText(input: string, language?: string): CleanTextResult {
  const lang = normalizeLanguage(language ?? 'en');
  const ja = dropJapaneseFillers(input);
  const source = ja.text;
  let removedWords = ja.removedWords;

  const words: string[] = [];
  const gaps: string[] = [];
  let cursor = 0;
  for (const match of source.matchAll(WORD_PATTERN)) {
    gaps.push(source.slice(cursor, match.index));
    words.push(match[0]);
    cursor = match.index + match[0].length;
  }
  gaps.push(source.slice(cursor));
  // A removed hesitation is itself a pause: "nó ờ nó" is a stutter.
  const paused: boolean[] = gaps.map(() => false);
  const kindAt = (i: number): GapKind => {
    const kind = gapKind(gaps[i]);
    return kind === 'plain' && paused[i] ? 'pause' : kind;
  };

  const isFiller = (i: number): boolean => {
    const word = fold(words[i]);
    const before = i === 0 && !gaps[0].trim() ? 'strong' : kindAt(i);
    const after = i === words.length - 1 && !gaps[i + 1].trim() ? 'strong' : kindAt(i + 1);
    if (before === 'other' || after === 'other') return false;
    const prev = i > 0 ? fold(words[i - 1]) : '';
    const next = i < words.length - 1 ? fold(words[i + 1]) : '';
    if (word === 'um') {
      if (UM_IS_A_WORD.has(lang) || AFTER_REAL_UM.has(next)) return false;
      if (lang === 'en') return true;
      return before !== 'plain' && (lang === 'vi' || lang === 'ja' || after !== 'plain');
    }
    if (!FILLER_PATTERN.test(word)) return false;
    if (word === 'ờ' && before === 'plain' && BEFORE_REAL_O.has(prev)) return false;
    return !(word === 'uh' && after !== 'strong' && AFTER_REAL_UH.has(next));
  };

  const removeWord = (i: number) => {
    const before = gaps[i];
    const after = gaps[i + 1];
    const beforeKind = gapKind(before);
    const afterKind = gapKind(after);
    const opensSentence = i === 0 || beforeKind === 'strong';
    let merged: string;
    if (i === 0) merged = before + after.replace(/^[\s,，、;；.…?!。？！]+/, '');
    else if (beforeKind === 'strong') merged = i === words.length - 1 ? before.trimEnd() : before;
    else if (i === words.length - 1 || afterKind === 'strong') merged = after;
    else merged = beforeKind === 'pause' || afterKind === 'plain' ? before : after;

    const next = words[i + 1];
    if (next && opensSentence && /^\p{Lu}/u.test(words[i])) {
      const [first] = next;
      words[i + 1] = first.toLocaleUpperCase() + next.slice(first.length);
    }
    words.splice(i, 1);
    gaps.splice(i, 2, merged);
    paused.splice(i, 2, true);
    removedWords++;
  };

  for (let i = 0; i < words.length; ) {
    if (isFiller(i)) removeWord(i);
    else i++;
  }

  const isNumber = (i: number) => {
    const word = words[i] === undefined ? '' : fold(words[i]);
    return /^\p{N}/u.test(word) || NUMBER_WORDS.has(word);
  };

  for (let start = 0; start < words.length; start++) {
    const word = fold(words[start]);
    // Sizes of the space-only groups between pauses: "từ từ, từ từ" -> [2, 2].
    const groups = [1];
    let end = start + 1;
    while (end < words.length && fold(words[end]) === word) {
      const kind = kindAt(end);
      if (kind === 'plain') groups[groups.length - 1]++;
      else if (kind === 'pause') groups.push(1);
      else break;
      end++;
    }
    const total = end - start;
    const keep = keepCount(word, groups, total, {
      number: isNumber(start) || (MAYBE_ZERO.has(word) && (isNumber(start - 1) || isNumber(end))),
    });
    if (keep < total) {
      words.splice(start + keep, total - keep);
      gaps.splice(start + 1, total - 1, ...(keep === 2 ? [' '] : []));
      paused.splice(start + 1, total - 1, ...(keep === 2 ? [false] : []));
      removedWords += total - keep;
    }
    start += keep - 1;
  }

  if (removedWords === 0) return { text: input, removedWords };
  if (words.length === 0) return { text: '', removedWords };
  const text = words.reduce((out, word, i) => out + gaps[i] + word, '') + gaps[words.length];
  return { text: text.trim(), removedWords };
}

/** How many copies of a repeated word survive. */
function keepCount(
  word: string,
  groups: number[],
  total: number,
  context: { number: boolean },
): number {
  if (total < 2 || context.number) return total;
  if (groups.length === 1) {
    if (total === 2 || SOUNDS.has(word)) return total;
    return REDUPLICATED.has(word) ? 2 : 1;
  }
  if (LAUGHTER.has(word)) return total;
  if (total === 2) return INTENSIFIERS.has(word) ? 2 : 1;
  const hasPair = groups.some((size) => size > 1);
  if (hasPair && (REDUPLICATED.has(word) || groups.every((size) => size === 2))) return 2;
  return 1;
}

/** Cleans every line; lines left with nothing to say are dropped. */
export function cleanTranscript(
  transcript: TranscriptEntry[],
  language?: string,
): CleanTranscriptResult {
  const result: CleanTranscriptResult = {
    entries: [],
    removedWords: 0,
    changedLines: 0,
    removedLines: 0,
  };
  for (const entry of transcript) {
    const { text, removedWords } = cleanTranscriptText(entry.text, language);
    result.removedWords += removedWords;
    if (!text.trim()) {
      result.removedLines++;
      continue;
    }
    if (removedWords > 0) result.changedLines++;
    result.entries.push(removedWords > 0 ? { ...entry, text } : entry);
  }
  return result;
}
