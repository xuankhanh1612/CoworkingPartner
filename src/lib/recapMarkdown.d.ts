/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import type { GroundingSource } from './grounding.js';
import type { Speaker } from './captions.js';

export interface PinnedFrame {
  id: string;
  imageUrl: string;
  timestampSec: number;
  captions: Array<{ speaker: Speaker; text: string }>;
}

export function formatClock(totalSeconds: number): string;
export function formatDurationMinutes(totalSeconds: number, language?: string): string;
export function formatRecapMeta(
  focusLabel: string,
  durationSec: number,
  pinCount: number,
  language?: string
): string;
export function buildRecapMarkdown(params: {
  focusLabel: string;
  durationSec: number;
  takeaways: string[];
  sources: GroundingSource[];
  pins: PinnedFrame[];
  language?: string;
  speakerNames?: { you?: string; gemini?: string };
}): string;
