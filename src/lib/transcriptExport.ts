/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Editing helpers and SRT / VTT / Markdown export for a session transcript.
//
// An entry only stores one rounded second and no end. For the user that second
// is when recognition finished; for Miko it is when the reply arrived, right
// before the voice starts. Cue times are therefore estimated from text length.

import type { Speaker, TranscriptEntry } from './captions.js';
import type { SpeakerNames } from './projectsDb.ts';
import { formatClock } from './recapMarkdown.js';

export const MAX_SPEAKER_NAME = 40;
/** No cue is shorter than this, however fast lines follow each other. */
export const MIN_CUE_SEC = 1;
const MAX_CUE_CHARS = 84;
const MAX_CUE_CHARS_CJK = 36;

const CJK = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}ー';
const CJK_CHAR = new RegExp(`[${CJK}]`, 'gu');
/** One CJK character or one spaced word, each with what trails it. */
const CUE_TOKEN = new RegExp(`(?:[${CJK}]|[^\\s${CJK}]+)[、。，！？」』）…]*\\s*`, 'gu');

export interface TranscriptCue {
  id: number;
  speaker: Speaker;
  text: string;
  startSec: number;
  endSec: number;
}

const oneLine = (text: string) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** ASCII file name part: some systems drop the whole name over an accent. */
export function fileSlug(label: string): string {
  const slug = label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'session';
}

export function normalizeSpeakerNames(names: SpeakerNames | null | undefined): SpeakerNames {
  const you = oneLine(names?.you ?? '').slice(0, MAX_SPEAKER_NAME).trim();
  const gemini = oneLine(names?.gemini ?? '').slice(0, MAX_SPEAKER_NAME).trim();
  return { ...(you ? { you } : null), ...(gemini ? { gemini } : null) };
}

export function resolveSpeakerNames(
  names: SpeakerNames | null | undefined,
  defaults: Required<SpeakerNames>,
): Required<SpeakerNames> {
  return { ...defaults, ...normalizeSpeakerNames(names) };
}

export function removeTranscriptEntry(transcript: TranscriptEntry[], id: number): TranscriptEntry[] {
  return transcript.filter((entry) => entry.id !== id);
}

/** Returns the same array when nothing changed; clearing a line removes it. */
export function editTranscriptEntry(
  transcript: TranscriptEntry[],
  id: number,
  text: string,
): TranscriptEntry[] {
  const next = oneLine(text);
  const current = transcript.find((entry) => entry.id === id);
  if (!current || oneLine(current.text) === next) return transcript;
  if (!next) return removeTranscriptEntry(transcript, id);
  return transcript.map((entry) => (entry.id === id ? { ...entry, text: next } : entry));
}

/** Rough speaking time: about 7 CJK characters or 3 spaced words a second. */
export function estimateSpeechSec(text: string): number {
  const cjk = text.match(CJK_CHAR)?.length ?? 0;
  const rest = text.replace(CJK_CHAR, ' ').match(/[\p{L}\p{N}]+/gu) ?? [];
  // Scripts written without spaces (Thai) would otherwise count as one word.
  const words = rest.reduce((sum, word) => sum + Math.max(1, word.length / 8), 0);
  return Math.max(MIN_CUE_SEC, cjk / 7 + words / 3);
}

function splitCueText(text: string, durationSec: number): Array<{ text: string; weight: number }> {
  const tokens = text.match(CUE_TOKEN) ?? [text];
  const mostlyCjk = (text.match(CJK_CHAR)?.length ?? 0) > text.length / 3;
  const limit = mostlyCjk ? MAX_CUE_CHARS_CJK : MAX_CUE_CHARS;
  const parts = Math.max(
    1,
    Math.min(Math.ceil(text.length / limit), Math.floor(durationSec / MIN_CUE_SEC), tokens.length),
  );
  const pieces: string[] = Array.from({ length: parts }, () => '');
  let used = 0;
  for (const token of tokens) {
    const slot = Math.min(parts - 1, Math.floor(((used + token.length / 2) * parts) / text.length));
    pieces[slot] += token;
    used += token.length;
  }
  return pieces
    .map((piece) => piece.trim())
    .filter(Boolean)
    .map((piece) => ({ text: piece, weight: piece.length }));
}

/** Estimated, ordered cues that never overlap. */
export function buildTranscriptCues(transcript: TranscriptEntry[]): TranscriptCue[] {
  const spans = transcript
    .map((entry) => ({ entry, text: oneLine(entry.text), at: Math.max(0, Number(entry.timestampSec) || 0) }))
    .filter((item) => item.text)
    .sort((a, b) => a.at - b.at)
    .map(({ entry, text, at }) => {
      const length = estimateSpeechSec(text);
      return entry.speaker === 'gemini'
        ? { entry, text, startSec: at, endSec: at + length }
        : { entry, text, startSec: Math.max(0, at - length), endSec: Math.max(at, MIN_CUE_SEC) };
    });

  for (let i = 0; i < spans.length; i++) {
    const current = spans[i];
    const previous = spans[i - 1];
    if (previous && current.startSec < previous.endSec) {
      // Share the contested time in proportion to how much each one says.
      const previousLength = previous.endSec - previous.startSec;
      const currentLength = current.endSec - current.startSec;
      const available = Math.max(0, current.endSec - previous.startSec);
      const boundary =
        previous.startSec +
        Math.max(MIN_CUE_SEC, (available * previousLength) / (previousLength + currentLength));
      previous.endSec = Math.min(previous.endSec, boundary);
      current.startSec = previous.endSec;
    }
    current.endSec = Math.max(current.endSec, current.startSec + MIN_CUE_SEC);
  }

  return spans.flatMap(({ entry, text, startSec, endSec }) => {
    const pieces = splitCueText(text, endSec - startSec);
    const total = pieces.reduce((sum, piece) => sum + piece.weight, 0);
    let spoken = 0;
    return pieces.map((piece) => {
      const from = startSec + ((endSec - startSec) * spoken) / total;
      spoken += piece.weight;
      const to = startSec + ((endSec - startSec) * spoken) / total;
      return { id: entry.id, speaker: entry.speaker, text: piece.text, startSec: from, endSec: to };
    });
  });
}

function formatCueTime(seconds: number, separator: ',' | '.'): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return (
    `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:` +
    `${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`
  );
}

const cueRange = (cue: TranscriptCue, separator: ',' | '.') =>
  `${formatCueTime(cue.startSec, separator)} --> ${formatCueTime(cue.endSec, separator)}`;

export function buildSrt(transcript: TranscriptEntry[], names: Required<SpeakerNames>): string {
  return buildTranscriptCues(transcript)
    .map((cue, idx) => {
      const line = `${names[cue.speaker]}: ${cue.text}`.replace(/-->/g, '→');
      return `${idx + 1}\n${cueRange(cue, ',')}\n${line}\n`;
    })
    .join('\n');
}

export function buildVtt(
  transcript: TranscriptEntry[],
  names: Required<SpeakerNames>,
  note = '',
): string {
  const escape = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const blocks = buildTranscriptCues(transcript).map(
    (cue) => `${cueRange(cue, '.')}\n${escape(`${names[cue.speaker]}: ${cue.text}`)}\n`,
  );
  const comment = oneLine(note).replace(/-->/g, '→');
  return ['WEBVTT\n', ...(comment ? [`NOTE ${comment}\n`] : []), ...blocks].join('\n');
}

/** Adds a transcript section to the recap Markdown. */
export function appendTranscriptMarkdown(
  markdown: string,
  transcript: TranscriptEntry[],
  names: Required<SpeakerNames>,
  labels: { heading: string; empty: string },
): string {
  const escape = (text: string) => text.replace(/[\\`*_[\]<>]/g, '\\$&');
  const lines = transcript
    .map((entry) => ({ ...entry, text: oneLine(entry.text) }))
    .filter((entry) => entry.text)
    .map(
      (entry) =>
        `- ${formatClock(entry.timestampSec)} **${escape(names[entry.speaker])}:** ${escape(entry.text)}`,
    );
  return `${markdown.trimEnd()}\n\n## ${labels.heading}\n\n${lines.length > 0 ? lines.join('\n') : labels.empty}\n`;
}
