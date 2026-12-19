/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Broadcast CEA-708 3-row rolling caption state engine.
// Rules:
// 1. Initial row creation: first speech by a speaker spawns a row at the bottom.
// 2. In-place continuation: if the speaker's active row is already bottom-most,
//    all new words append in place (never spawning consecutive rows for the same speaker).
// 3. Concurrent streaming during overlaps: when Speaker B starts while Speaker A is active,
//    Speaker B opens a new row below Speaker A while Speaker A continues appending above.
// 4. Spawning a new row after an overlap: once another speaker has a row below Speaker A,
//    Speaker A continues appending above until silence >= 900ms OR 15 words spoken
//    since covered, at which point Speaker A's next word spawns a fresh bottom row.

export const OVERLAP_SILENCE_MS = 900;
export const OVERLAP_WORD_LIMIT = 15;
export const MAX_VISIBLE_ROWS = 3;

export function createCaptionState() {
  return {
    rows: [],
    activeRowIds: {
      you: null,
      gemini: null,
    },
    nextRowId: 1,
    nextChunkId: 1,
    completedAnnouncements: [],
    announcedRowIds: [],
  };
}

export function countWords(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function joinTranscriptText(existingRaw, incomingRaw) {
  if (!existingRaw) return incomingRaw;
  if (!incomingRaw) return existingRaw;

  const existingEndsSpace = /\s$/.test(existingRaw);
  const incomingStartsSpace = /^\s/.test(incomingRaw);
  const incomingStartsTightPunct = /^[.,!?;:)'"%\]]/.test(incomingRaw);
  const existingEndsTightOpen = /[('"[\-\/]$/.test(existingRaw);

  if (existingEndsSpace || incomingStartsSpace || incomingStartsTightPunct || existingEndsTightOpen) {
    return existingRaw + incomingRaw;
  }
  return `${existingRaw} ${incomingRaw}`;
}

function splitWordCount(rawText, limit) {
  const tokens = rawText.match(/\S+|\s+/g) || [];
  let wordsTaken = 0;
  let splitIdx = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/\S/.test(token)) {
      if (wordsTaken >= limit) break;
      wordsTaken++;
    }
    splitIdx = i + 1;
  }

  return {
    head: tokens.slice(0, splitIdx).join(''),
    tail: tokens.slice(splitIdx).join('').replace(/^\s+/, ''),
  };
}

function appendChunkToRow(row, rawText, nowMs, nextChunkId, wordsDelta) {
  const newRaw = joinTranscriptText(row.rawText, rawText);
  const displayChunk = row.rawText
    ? newRaw.slice(row.rawText.length)
    : rawText.replace(/^\s+/, '');

  const normalizedDisplay = displayChunk.replace(/\s+/g, ' ');
  const chunks = normalizedDisplay
    ? [...row.chunks, { id: nextChunkId, text: normalizedDisplay, arrivedAt: nowMs }]
    : row.chunks;

  return {
    ...row,
    rawText: newRaw,
    text: newRaw.replace(/\s+/g, ' ').trim(),
    chunks,
    lastUpdatedAt: nowMs,
    wordsSinceCovered: row.covered ? row.wordsSinceCovered + wordsDelta : row.wordsSinceCovered,
  };
}

function createNewRow(id, speaker, rawText, nowMs, sessionStartMs, chunkId) {
  const cleanedRaw = rawText.replace(/^\s+/, '');
  const displayText = cleanedRaw.replace(/\s+/g, ' ').trim();
  const timestampSec = Math.max(0, Math.floor((nowMs - sessionStartMs) / 1000));

  return {
    id,
    speaker,
    rawText: displayText,
    text: displayText,
    chunks: displayText ? [{ id: chunkId, text: displayText, arrivedAt: nowMs }] : [],
    createdAt: nowMs,
    lastUpdatedAt: nowMs,
    timestampSec,
    covered: false,
    wordsSinceCovered: 0,
    completed: false,
  };
}

function recordAnnouncement(completedAnnouncements, announcedRowIds, row) {
  if (!row || !row.text || announcedRowIds.includes(row.id)) {
    return { completedAnnouncements, announcedRowIds };
  }
  const speakerLabel = row.speaker === 'gemini' ? 'Gemini' : 'You';
  return {
    completedAnnouncements: [
      ...completedAnnouncements.slice(-19),
      { id: row.id, text: `${speakerLabel}: ${row.text}` },
    ],
    announcedRowIds: [...announcedRowIds, row.id],
  };
}

export function appendCaption(state, params) {
  const speaker = params.speaker === 'gemini' ? 'gemini' : 'you';
  const otherSpeaker = speaker === 'gemini' ? 'you' : 'gemini';
  const rawIncoming = String(params.text ?? '');
  if (!rawIncoming.trim()) return state;

  const nowMs = typeof params.nowMs === 'number' ? params.nowMs : Date.now();
  const sessionStartMs = typeof params.sessionStartMs === 'number' ? params.sessionStartMs : nowMs;

  let rows = state.rows.slice();
  const activeRowIds = { ...state.activeRowIds };
  let nextRowId = state.nextRowId;
  let nextChunkId = state.nextChunkId;
  let completedAnnouncements = state.completedAnnouncements;
  let announcedRowIds = state.announcedRowIds;

  const spawnRow = (textToSpawn) => {
    const prevBottom = rows.length > 0 ? rows[rows.length - 1] : null;
    if (prevBottom && prevBottom.speaker === otherSpeaker && !prevBottom.covered) {
      rows[rows.length - 1] = {
        ...prevBottom,
        covered: true,
        wordsSinceCovered: 0,
      };
    }

    const row = createNewRow(nextRowId++, speaker, textToSpawn, nowMs, sessionStartMs, nextChunkId++);
    rows.push(row);
    activeRowIds[speaker] = row.id;
  };

  const activeId = activeRowIds[speaker];
  const activeIndex = activeId !== null ? rows.findIndex((r) => r.id === activeId) : -1;

  // Rule 1 & Rule 3 (first speech by this speaker): spawn at bottom.
  if (activeIndex === -1) {
    spawnRow(rawIncoming);
    return {
      rows,
      activeRowIds,
      nextRowId,
      nextChunkId,
      completedAnnouncements,
      announcedRowIds,
    };
  }

  const activeRow = rows[activeIndex];
  const isBottomRow = activeIndex === rows.length - 1;

  // Rule 2: Active row is already bottom-most -> always append in-place.
  if (isBottomRow) {
    rows[activeIndex] = appendChunkToRow(activeRow, rawIncoming, nowMs, nextChunkId++, 0);
    return {
      rows,
      activeRowIds,
      nextRowId,
      nextChunkId,
      completedAnnouncements,
      announcedRowIds,
    };
  }

  // Speaker's active row has another speaker's row below it.
  // Rule 4: Check silence >= 900ms OR wordsSinceCovered >= 15.
  const silenceMs = nowMs - activeRow.lastUpdatedAt;
  const reachedSilence = silenceMs >= OVERLAP_SILENCE_MS;
  const reachedWordCap = activeRow.wordsSinceCovered >= OVERLAP_WORD_LIMIT;

  if (reachedSilence || reachedWordCap) {
    const finalizedRow = { ...activeRow, completed: true };
    rows[activeIndex] = finalizedRow;
    ({ completedAnnouncements, announcedRowIds } = recordAnnouncement(
      completedAnnouncements,
      announcedRowIds,
      finalizedRow
    ));
    spawnRow(rawIncoming);
    return {
      rows,
      activeRowIds,
      nextRowId,
      nextChunkId,
      completedAnnouncements,
      announcedRowIds,
    };
  }

  // Rule 3: Concurrent streaming into upper row while covered.
  // If this incoming chunk crosses the 15-word boundary, keep up to 15 words on the
  // upper row and spawn a new bottom row for the word(s) beyond 15.
  const incomingWordCount = countWords(rawIncoming);
  const remainingWords = OVERLAP_WORD_LIMIT - activeRow.wordsSinceCovered;

  if (incomingWordCount > remainingWords) {
    const { head, tail } = splitWordCount(rawIncoming, remainingWords);
    let updatedUpper = activeRow;
    if (head.trim()) {
      updatedUpper = appendChunkToRow(activeRow, head, nowMs, nextChunkId++, remainingWords);
    }
    const finalizedUpper = { ...updatedUpper, completed: true };
    rows[activeIndex] = finalizedUpper;
    ({ completedAnnouncements, announcedRowIds } = recordAnnouncement(
      completedAnnouncements,
      announcedRowIds,
      finalizedUpper
    ));
    if (tail.trim()) {
      spawnRow(tail);
    }
  } else {
    rows[activeIndex] = appendChunkToRow(
      activeRow,
      rawIncoming,
      nowMs,
      nextChunkId++,
      incomingWordCount
    );
  }

  return {
    rows,
    activeRowIds,
    nextRowId,
    nextChunkId,
    completedAnnouncements,
    announcedRowIds,
  };
}

export function announceCompletedSpeakerRow(state, speaker) {
  const activeId = state.activeRowIds[speaker];
  if (activeId === null) return state;
  const row = state.rows.find((r) => r.id === activeId);
  if (!row || !row.text) return state;
  const { completedAnnouncements, announcedRowIds } = recordAnnouncement(
    state.completedAnnouncements,
    state.announcedRowIds,
    row
  );
  if (completedAnnouncements === state.completedAnnouncements) return state;
  return {
    ...state,
    completedAnnouncements,
    announcedRowIds,
  };
}

export function getVisibleRows(state) {
  return state.rows.slice(-MAX_VISIBLE_ROWS);
}

export function getRecentCaptionPair(state) {
  return state.rows.slice(-2).map((row) => ({
    speaker: row.speaker,
    text: row.text,
  }));
}

export function getFullTranscript(state) {
  return state.rows.map((row) => ({
    id: row.id,
    speaker: row.speaker,
    text: row.text,
    timestampSec: row.timestampSec,
  }));
}
