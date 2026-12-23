/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Replaces the user's latest message when it was misheard. The answer to the
// wrong words goes with it, so neither reaches the AI, the brief or the recap.

import type { CaptionState } from './captions.js';

/** Drop the latest run of user turns and everything after it. */
export function dropLatestUserTurns<T extends { role: 'user' | 'assistant' }>(
  turns: readonly T[],
): T[] {
  const last = turns.findLastIndex((turn) => turn.role === 'user');
  if (last < 0) return [...turns];
  let first = last;
  while (first > 0 && turns[first - 1].role === 'user') first--;
  return turns.slice(0, first);
}

/** The same for captions, where one row holds a whole run of user turns. */
export function dropLatestUserRow(state: CaptionState): CaptionState {
  const index = state.rows.findLastIndex((row) => row.speaker === 'you');
  if (index < 0) return state;
  const rows = state.rows.slice(0, index);
  const above = rows.at(-1);
  if (above?.covered) rows[index - 1] = { ...above, covered: false, wordsSinceCovered: 0 };
  // With no active row, the corrected message starts a row of its own.
  return { ...state, rows, activeRowIds: { you: null, gemini: null } };
}
