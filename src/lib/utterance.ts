/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Joins recognised phrases into one message. Speech recognition closes a phrase
// at every short pause; answering each one made the partner reply to halves of
// sentences and drop the first half's answer.

import { looksUnfinished } from './hearing.ts';
import type { LanguageCode } from './languages.js';

export const PAUSE_MS = 1_000;
/** After a word that calls for more ("of", "and", "because"). */
export const UNFINISHED_PAUSE_MS = 2_200;
/** Words still being recognised hold the message back for at most this long. */
export const INTERIM_HOLD_MS = 3_000;

export interface Utterance {
  text: string;
  /** 0..1, or undefined when the browser does not report it. */
  confidence?: number;
}

export interface UtteranceAssembler {
  /** A finished phrase. */
  add: (text: string, confidence?: number) => void;
  /** Words being recognised right now; empty when they end or are dropped. */
  interim: (text: string) => void;
  /** Words waiting to be sent. */
  pending: () => string;
  /** Hand over what is waiting, without sending it. */
  take: () => Utterance | null;
}

export function createUtteranceAssembler(
  send: (utterance: Utterance) => void,
  getLanguage: () => LanguageCode,
): UtteranceAssembler {
  let parts: Utterance[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;

  const pending = () => parts.map((part) => part.text).join(' ');
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const take = (): Utterance | null => {
    stopTimer();
    if (parts.length === 0) return null;
    const text = pending();
    // The least certain phrase decides: one garbled half spoils the sentence.
    const known = parts.flatMap((part) => (part.confidence === undefined ? [] : [part.confidence]));
    parts = [];
    return known.length > 0 ? { text, confidence: Math.min(...known) } : { text };
  };
  const wait = (ms: number) => {
    stopTimer();
    timer = setTimeout(() => {
      const utterance = take();
      if (utterance) send(utterance);
    }, ms);
  };
  const waitForMore = () => {
    held = false;
    wait(looksUnfinished(pending(), getLanguage()) ? UNFINISHED_PAUSE_MS : PAUSE_MS);
  };

  return {
    pending,
    take,
    add: (text, confidence) => {
      if (!text.trim()) return;
      parts.push({ text: text.trim(), confidence });
      waitForMore();
    },
    interim: (text) => {
      if (parts.length === 0) return;
      if (text.trim()) {
        held = true;
        wait(INTERIM_HOLD_MS);
      } else if (held) {
        waitForMore();
      }
    },
  };
}
