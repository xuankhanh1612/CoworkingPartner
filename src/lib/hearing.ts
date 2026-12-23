/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Decides whether the user was heard well enough to be answered.

import { splitWords } from './echoGuard.ts';
import { normalizeLanguage, type LanguageCode } from './languages.js';

/** Below this, the partner checks what was said before answering. */
export const ASK_CONFIDENCE = 0.45;
/** Below this, the AI is told the words may be wrong. */
export const DOUBT_CONFIDENCE = 0.65;
/** User messages between two checks, so the partner does not keep asking. */
export const TURNS_BETWEEN_CHECKS = 3;

export type HearingVerdict = 'clear' | 'doubtful' | 'cut-off' | 'ask';

/** Many browsers send 0 or nothing when they have no estimate: that is unknown, not low. */
export function readConfidence(value: unknown): number | undefined {
  return typeof value === 'number' && value > 0 && value <= 1 ? value : undefined;
}

const HESITATION = /^(?:[ừờ]m+|hừm+|h*m+|u+h+|u+m+|er+m*|えっと|えーと|うーん)$/u;

/** Only a hesitation sound ("um"), which is not a message. */
export function isHesitation(text: string): boolean {
  const words = splitWords(text);
  return words.length === 0 || words.every((word) => HESITATION.test(word.key));
}

// Words that rarely end a sentence. Those that often do ("mà", "một", "to",
// "けど") are left out: waiting longer for them would slow ordinary answers.
const NEEDS_MORE: Partial<Record<string, RegExp>> = {
  vi: /(?:^|\s)(?:và|hoặc|hay là|của|với|nhưng|nhưng mà|bởi vì|tại vì|vì|nếu|để|cho nên|giống như|ví dụ như|bao gồm|những|các|là|thì)$/u,
  en: /(?:^|\s)(?:and|or|but|because|the|a|an|of|with|if|my|your|our|their|such as|for example)$/,
  ja: /(?:を|そして|それで|という)$/u,
};

/** True when the words stop where the sentence clearly continues. */
export function looksUnfinished(text: string, language: LanguageCode): boolean {
  const clean = text.normalize('NFC').toLowerCase().trim();
  return NEEDS_MORE[normalizeLanguage(language)]?.test(clean) ?? false;
}

function isStuttering(words: string[]): boolean {
  return words.length >= 5 && new Set(words).size <= words.length / 4;
}

export function judgeHearing(params: {
  text: string;
  confidence?: number;
  language: LanguageCode;
  /** User messages since the partner last asked to repeat; Infinity if never. */
  turnsSinceCheck: number;
}): HearingVerdict {
  const { text, confidence, language, turnsSinceCheck } = params;
  const words = splitWords(text).map((word) => word.key);
  const poor = (confidence !== undefined && confidence < ASK_CONFIDENCE) || isStuttering(words);
  // A one-word answer often scores low; the AI can place it from the conversation.
  if (poor && words.length >= 3 && turnsSinceCheck >= TURNS_BETWEEN_CHECKS) return 'ask';
  if (poor || (confidence !== undefined && confidence < DOUBT_CONFIDENCE)) return 'doubtful';
  return looksUnfinished(text, language) ? 'cut-off' : 'clear';
}

/**
 * The partner's own request to repeat, or null for languages it is not written
 * in (there the AI is asked to check instead, in the right language).
 */
export function buildRepeatQuestion(heard: string, language: LanguageCode): string | null {
  const short = heard.length > 90 ? `${heard.slice(0, 88).trimEnd()}…` : heard;
  switch (normalizeLanguage(language)) {
    case 'vi':
      return `Mình nghe chưa rõ lắm. Mình nghe được là “${short}”, có đúng không, hay bạn nói lại giúp mình nhé?`;
    case 'ja':
      return `すみません、よく聞き取れませんでした。「${short}」で合っていますか？違っていたら、もう一度お願いします。`;
    case 'en':
      return `Sorry, I didn't catch that well. I heard “${short}”. Is that right, or could you say it again?`;
    default:
      return null;
  }
}

/** Line added to the system prompt when the words may not be what was said. */
export function buildHearingNote(verdict: HearingVerdict): string {
  if (verdict === 'cut-off') {
    return 'Note: the newest message seems to stop mid-sentence. If the point is unclear, briefly invite the user to finish it; do not complete it for them.';
  }
  if (verdict === 'doubtful' || verdict === 'ask') {
    return 'Note: speech recognition was unsure about the newest message, so some words may be wrong. If it does not clearly make sense in this conversation, ask one short question that repeats what you heard; do not guess.';
  }
  return '';
}
