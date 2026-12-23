/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Brief changes the user asks Miko for out loud or in chat. Miko may answer
// with a marked block holding the new brief; the block is cut out before the
// reply is shown, spoken or stored, and becomes a proposal that only the user
// can apply.

import { sanitizeNoCryptoText, type CoCreatorMode } from './coCreator.ts';
import { getBriefProposalStrings } from './briefProposalI18n.ts';
import { parseEmotionTaggedReply, type FreeAiReply } from './freeAi.ts';
import type { LanguageCode } from './languages.js';

export const BRIEF_BLOCK_OPEN = '[[BRIEF]]';
export const BRIEF_BLOCK_CLOSE = '[[/BRIEF]]';

/** Longer briefs are not offered to Miko: the rewrite would come back cut off. */
export const MAX_EDITABLE_BRIEF_CHARS = 2400;
/** Room for a full rewrite of the longest editable brief plus the spoken reply. */
export const BRIEF_REPLY_MAX_TOKENS = 4096;
/** How much of the brief `buildCoCreatorPartnerContext` already sends. */
const CONTEXT_BRIEF_CHARS = 600;
const MAX_PROPOSAL_CHARS = 4000;
const MIN_PROPOSAL_CHARS = 8;

const FROM_BRIEF = 'the complete rewritten brief, keeping everything not asked to change';
const FROM_CHAT = 'a complete brief based on this conversation, with that change';

/** The instruction itself, repeated instead of a brief. */
const ECHOED_HINT = /^(?:the complete rewritten brief|a complete brief based on)/i;

/** The part of the workspace a proposal was written against. */
export interface BriefBase {
  mode: CoCreatorMode;
  prompt: string;
  /** False while the brief only mirrors the conversation. */
  promptTouched: boolean;
}

export interface BriefProposal {
  id: string;
  /** Which mounted Co-Creator workspace (project) it belongs to. */
  scope: number;
  text: string;
  base: BriefBase;
}

export function captureBriefBase(state: BriefBase | null | undefined): BriefBase | null {
  if (!state) return null;
  return { mode: state.mode, prompt: state.prompt, promptTouched: state.promptTouched };
}

function hasOwnBrief(base: BriefBase): boolean {
  return base.promptTouched && base.prompt.trim().length > 0;
}

function cleanBrief(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => sanitizeNoCryptoText(line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Appended to Miko's system prompt. Plain English on purpose: the free AI gets
 * its prompt in a URL, where accented or Japanese text grows several times.
 * A brief that only mirrors the chat is never sent; Miko writes one instead.
 */
export function buildBriefCommandHint(base: BriefBase | null): string {
  if (!base) return '';
  const own = hasOwnBrief(base);
  const brief = own ? sanitizeNoCryptoText(base.prompt) : '';
  if (brief.length > MAX_EDITABLE_BRIEF_CHARS) {
    return 'If the user asks you to change the brief, say it is too long for you to rewrite and must be edited in the box below.';
  }
  return [
    `Only if the user asks to change the brief: say in one sentence what you suggest, then append ${BRIEF_BLOCK_OPEN}${own ? FROM_BRIEF : FROM_CHAT}${BRIEF_BLOCK_CLOSE}.`,
    'It is a proposal the user must approve, so never say it is done. Otherwise never write that tag.',
    brief.length > CONTEXT_BRIEF_CHARS
      ? `The brief above continues: ${brief.slice(CONTEXT_BRIEF_CHARS)}`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
}

// Models bend the markers a little: spacing, case, one bracket, bold.
const OPEN_TAG = String.raw`(?:[\[<【]{1,3}\s*BRIEF\s*:?\s*[\]>】]{1,3})`;
const CLOSE_TAG = String.raw`(?:[\[<【]{1,3}\s*(?:\/|END[ _-]?)\s*BRIEF\s*[\]>】]{1,3})`;
// The body may not contain another opening tag, so an unclosed block never
// swallows the one after it.
const BLOCK = new RegExp(`${OPEN_TAG}((?:(?!${OPEN_TAG})[\\s\\S])*?)${CLOSE_TAG}`, 'gi');
const ANY_CLOSE = new RegExp(CLOSE_TAG, 'gi');
const LOOSE_OPEN = /\[\[|[[<【]\s*\/?\s*BRIEF\b/i;

/** The reply ended in the middle of a marker. */
const CUT_TAG = /\s*[[<【]{1,3}\s*\/?\s*(?:B(?:R(?:I(?:EF?)?)?)?)?\s*$/i;

function tidySpoken(text: string): string {
  return text
    .replace(/```[a-z]*\s*(?:```)?/gi, '')
    .replace(/\*{2,}\s*\*{2,}/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s*\n\s*\n\s*/g, '\n')
    .trim();
}

function tidyBlock(text: string): string {
  const inner = text
    .trim()
    .replace(/^\*\*(?=\s|$)|(?:^|\s)\*\*$/g, '')
    .trim()
    .replace(/^```[a-z]*\s*\n?|\n?```$/gi, '')
    .trim()
    .replace(/^["“「]([^"“”「」]*)["”」]$/, '$1');
  return cleanBrief(inner);
}

/**
 * Separate what Miko says from the brief block. Whatever cannot be read as a
 * complete block is dropped: a broken one must reach neither screen nor voice.
 */
export function extractBriefBlock(raw: string): {
  spoken: string;
  brief: string | null;
  /** A block was started, complete or not. */
  attempted: boolean;
} {
  let brief: string | null = null;
  let attempted = false;
  const whole = raw.replace(CUT_TAG, '');
  if (whole !== raw) attempted = true;
  let rest = whole.replace(BLOCK, (_match, body: string) => {
    attempted = true;
    const text = tidyBlock(body);
    if (
      text.length >= MIN_PROPOSAL_CHARS &&
      text.length <= MAX_PROPOSAL_CHARS &&
      !text.includes('[[') &&
      !ECHOED_HINT.test(text)
    ) {
      brief = text;
    }
    return ' ';
  });

  // Leftover markers: cut from an opening one to its end, or to the end of the
  // reply; with only a closing one, everything before it may be the brief.
  const start = rest.search(LOOSE_OPEN);
  const closes = [...rest.matchAll(ANY_CLOSE)];
  const lastClose = closes.at(-1);
  if (start >= 0 || lastClose) {
    attempted = true;
    const closeStart = lastClose?.index ?? -1;
    const closeEnd = lastClose ? closeStart + lastClose[0].length : rest.length;
    const from = start >= 0 && start < closeStart ? start : lastClose ? 0 : start;
    rest = `${rest.slice(0, from)} ${rest.slice(closeEnd)}`;
    const again = rest.search(LOOSE_OPEN);
    if (again >= 0) rest = rest.slice(0, again);
  }
  return { spoken: tidySpoken(rest), brief, attempted };
}

/** Turn a raw AI reply into what Miko says plus, when there is one, a proposed brief. */
export function splitBriefProposal(
  reply: FreeAiReply,
  base: BriefBase | null,
  language: LanguageCode,
): { reply: FreeAiReply; brief: string | null } {
  const { spoken, brief: found, attempted } = extractBriefBlock(reply.text);
  const canPropose = base !== null && !(hasOwnBrief(base) && base.prompt.length > MAX_EDITABLE_BRIEF_CHARS);
  const brief = canPropose && found && found !== cleanBrief(base.prompt) ? found : null;
  if (!attempted) return { reply, brief: null };

  // With the block first, the emotion tag only surfaces once it is gone.
  const tagged = /^\s*\[[a-z]+\]/i.test(spoken) ? parseEmotionTaggedReply(spoken) : null;
  const text = (tagged ? tagged.text : spoken).replace(/^\s*\[[a-z]+\]\s*$/i, '');
  const strings = getBriefProposalStrings(language);
  return {
    reply: {
      ...reply,
      ...(tagged ? { emotion: tagged.emotion, expression: tagged.expression } : null),
      text: text || (brief ? strings.spokenReady : strings.spokenFailed),
    },
    brief,
  };
}

/**
 * True when the brief is no longer the one Miko read. A brief that follows the
 * chat changes with every turn, so there only leaving that mode counts.
 */
export function isBriefProposalStale(base: BriefBase, current: BriefBase): boolean {
  if (base.mode !== current.mode || base.promptTouched !== current.promptTouched) return true;
  return base.promptTouched && base.prompt !== current.prompt;
}

export interface BriefSnapshot {
  prompt: string;
  promptTouched: boolean;
  refinedPrompt: string | null;
}

export interface BriefUndoStep {
  before: BriefSnapshot;
  applied: string;
}

/** An applied proposal can be undone until the brief is changed some other way. */
export function canUndoBrief(steps: readonly BriefUndoStep[], current: BriefBase): boolean {
  const last = steps.at(-1);
  return Boolean(last && current.promptTouched && current.prompt === last.applied);
}

export function pushBriefUndo(
  steps: readonly BriefUndoStep[],
  before: BriefSnapshot & BriefBase,
  applied: string,
): BriefUndoStep[] {
  const { prompt, promptTouched, refinedPrompt } = before;
  const kept = canUndoBrief(steps, before) ? steps.slice(-9) : [];
  return [...kept, { before: { prompt, promptTouched, refinedPrompt }, applied }];
}

export interface DiffPart {
  text: string;
  changed: boolean;
}

function splitTokens(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].map(
      (part) => part.segment,
    );
  }
  return text.match(/\s+|[^\s]+/g) ?? [];
}

function toParts(tokens: string[], kept: boolean[]): DiffPart[] {
  const parts: DiffPart[] = [];
  tokens.forEach((token, i) => {
    // A space between two changed words belongs to the change.
    const changed = /^\s+$/.test(token)
      ? !kept[i] || (kept[i - 1] === false && kept[i + 1] === false)
      : !kept[i];
    const last = parts.at(-1);
    if (last && last.changed === changed) last.text += token;
    else parts.push({ text: token, changed });
  });
  return parts;
}

/** Word-level comparison of two briefs, for highlighting what changes. */
export function diffBriefs(before: string, after: string): { before: DiffPart[]; after: DiffPart[] } {
  const a = splitTokens(before);
  const b = splitTokens(after);
  const keptA = new Array<boolean>(a.length).fill(false);
  const keptB = new Array<boolean>(b.length).fill(false);
  const width = b.length + 1;
  const plain = {
    before: [{ text: before, changed: false }],
    after: [{ text: after, changed: false }],
  };
  if (a.length * b.length > 4_000_000) return plain;
  const best = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i * width + j] =
        a[i] === b[j]
          ? best[(i + 1) * width + j + 1] + 1
          : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) {
      keptA[i++] = true;
      keptB[j++] = true;
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i++;
    else j++;
  }
  // Two texts with little in common read better plain than fully marked.
  const words = (tokens: string[], only?: boolean[]) =>
    tokens.filter((token, i) => /[\p{L}\p{N}]/u.test(token) && (!only || only[i])).length;
  if (words(b, keptB) < 0.3 * Math.max(words(a), words(b))) return plain;
  return { before: toParts(a, keptA), after: toParts(b, keptB) };
}
