/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Pure logic behind the session timeline: markers, event order and the
// transcript line each point leads to.

import type { TranscriptEntry } from './captions.js';

export interface SessionMarker {
  id: string;
  timestampSec: number;
  label?: string;
}

export type TimelineKind = 'you' | 'gemini' | 'pin' | 'marker';

export interface TimelineEvent {
  /** Stable across transcript edits. */
  key: string;
  kind: TimelineKind;
  timestampSec: number;
  /** Position on the track, 0 to 100. */
  percent: number;
  /** Position among events of the same kind, from 1. */
  index: number;
  label?: string;
  /** The transcript line said at (or just before) this moment. */
  line: TranscriptEntry | null;
}

export interface Timeline {
  durationSec: number;
  events: TimelineEvent[];
}

const KIND_ORDER: TimelineKind[] = ['you', 'gemini', 'pin', 'marker'];

function safeSec(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function createMarker(timestampSec: number): SessionMarker {
  return {
    id: `mark-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestampSec: Math.floor(safeSec(timestampSec)),
  };
}

/** Projects saved before markers existed have no such field. */
export function readMarkers(value: unknown): SessionMarker[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is SessionMarker =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.timestampSec === 'number' &&
      Number.isFinite(item.timestampSec),
  );
}

/** Latest line that had started by `sec`; before the first line, that first line. */
export function findLineAt(transcript: TranscriptEntry[], sec: number): TranscriptEntry | null {
  let best: TranscriptEntry | null = null;
  let first: TranscriptEntry | null = null;
  for (const entry of transcript) {
    if (entry.timestampSec <= sec && (!best || entry.timestampSec >= best.timestampSec)) best = entry;
    if (!first || entry.timestampSec < first.timestampSec) first = entry;
  }
  return best ?? first;
}

export function buildTimeline(input: {
  durationSec: number;
  transcript: TranscriptEntry[];
  pins: Array<{ id: string; timestampSec: number }>;
  markers: SessionMarker[];
}): Timeline {
  const { transcript, pins, markers } = input;
  const raw: Array<Omit<TimelineEvent, 'percent' | 'index'>> = [
    ...transcript.map((entry) => ({
      key: `line-${entry.id}`,
      kind: entry.speaker,
      timestampSec: safeSec(entry.timestampSec),
      line: entry,
    })),
    ...pins.map((pin) => ({
      key: `pin-${pin.id}`,
      kind: 'pin' as const,
      timestampSec: safeSec(pin.timestampSec),
      line: findLineAt(transcript, pin.timestampSec),
    })),
    ...markers.map((marker) => ({
      key: `marker-${marker.id}`,
      kind: 'marker' as const,
      timestampSec: safeSec(marker.timestampSec),
      label: marker.label?.trim() || undefined,
      line: findLineAt(transcript, marker.timestampSec),
    })),
  ];
  raw.sort(
    (a, b) =>
      a.timestampSec - b.timestampSec || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
  // Nothing may fall off the end of the track.
  const durationSec = raw.reduce(
    (max, event) => Math.max(max, event.timestampSec),
    safeSec(input.durationSec),
  );
  const counts: Record<TimelineKind, number> = { you: 0, gemini: 0, pin: 0, marker: 0 };
  return {
    durationSec,
    events: raw.map((event) => ({
      ...event,
      percent: durationSec > 0 ? (event.timestampSec / durationSec) * 100 : 0,
      index: ++counts[event.kind],
    })),
  };
}

/** Element id of a transcript line (the list itself lives in another component). */
export function transcriptLineId(entry: Pick<TranscriptEntry, 'id'>): string {
  return `transcript-line-${entry.id}`;
}
