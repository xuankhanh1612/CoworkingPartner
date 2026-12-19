/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
export type Speaker = 'you' | 'gemini';

export interface CaptionChunk {
  id: number;
  text: string;
  arrivedAt: number;
}

export interface CaptionRow {
  id: number;
  speaker: Speaker;
  text: string;
  rawText: string;
  chunks: CaptionChunk[];
  createdAt: number;
  lastUpdatedAt: number;
  timestampSec: number;
  covered: boolean;
  wordsSinceCovered: number;
  completed: boolean;
}

export interface CaptionAnnouncement {
  id: number;
  text: string;
}

export interface CaptionState {
  rows: CaptionRow[];
  activeRowIds: {
    you: number | null;
    gemini: number | null;
  };
  nextRowId: number;
  nextChunkId: number;
  completedAnnouncements: CaptionAnnouncement[];
  announcedRowIds: number[];
}

export interface TranscriptEntry {
  id: number;
  speaker: Speaker;
  text: string;
  timestampSec: number;
}

export const OVERLAP_SILENCE_MS: number;
export const OVERLAP_WORD_LIMIT: number;
export const MAX_VISIBLE_ROWS: number;

export function createCaptionState(): CaptionState;
export function countWords(text: string): number;
export function appendCaption(
  state: CaptionState,
  params: {
    speaker: Speaker;
    text: string;
    nowMs?: number;
    sessionStartMs?: number;
  }
): CaptionState;
export function announceCompletedSpeakerRow(
  state: CaptionState,
  speaker: Speaker
): CaptionState;
export function getVisibleRows(state: CaptionState): CaptionRow[];
export function getRecentCaptionPair(
  state: CaptionState
): Array<{ speaker: Speaker; text: string }>;
export function getFullTranscript(state: CaptionState): TranscriptEntry[];
