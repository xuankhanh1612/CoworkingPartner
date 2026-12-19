/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import type { Type } from '@google/genai';
import type { TranscriptEntry } from './captions.js';
import type { GroundingSource } from './grounding.js';
import type { FocusId } from './voices.js';

export const LIVE_MODEL: string;
export const RECAP_MODEL: string;
export const RECAP_MODEL_LABEL: string;

export function escapeXmlData(value: unknown): string;

export function buildRecapPrompt(params: {
  focus: string;
  transcript: Array<Pick<TranscriptEntry, 'speaker' | 'text'>>;
  sources?: GroundingSource[];
  language?: string;
}): {
  systemInstruction: string;
  prompt: string;
  hasContent: boolean;
  focus: FocusId;
};

export function getRecapResponseSchema(TypeEnum: typeof Type): {
  type: Type;
  properties: {
    takeaways: {
      type: Type;
      items: { type: Type };
    };
  };
  required: string[];
};

export function parseRecapResponse(rawText: string | undefined): string[];
