/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
export type FocusId = 'design' | 'slides' | 'brainstorm';

export interface FocusMode {
  id: FocusId;
  label: string;
  guidance: string;
}

export const DEFAULT_VOICE: string;
export const DEFAULT_FOCUS: FocusId;
export const FOCUS_MODES: FocusMode[];
export const FOCUS_IDS: Set<string>;

export function getFocusMode(focusId: string): FocusMode;
export function buildSystemInstruction(
  focusId: string,
  options?: { hasScreen?: boolean; enableSearch?: boolean; language?: string }
): string;
