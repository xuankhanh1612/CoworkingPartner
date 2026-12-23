import assert from 'node:assert/strict';
import test from 'node:test';
import type { TranscriptEntry } from './captions.js';
import { SUPPORTED_LANGUAGES } from './languages.js';
import { buildRecapMarkdown } from './recapMarkdown.js';
import {
  appendTranscriptMarkdown,
  buildSrt,
  buildTranscriptCues,
  buildVtt,
  editTranscriptEntry,
  fileSlug,
  MIN_CUE_SEC,
  normalizeSpeakerNames,
  resolveSpeakerNames,
} from './transcriptExport.ts';
import { getTranscriptStrings } from './transcriptI18n.ts';

const names = { you: 'Lan', gemini: 'Miko' };
const line = (id: number, speaker: 'you' | 'gemini', timestampSec: number, text: string): TranscriptEntry => ({
  id,
  speaker,
  text,
  timestampSec,
});

function assertValidCues(transcript: TranscriptEntry[]) {
  const cues = buildTranscriptCues(transcript);
  let end = 0;
  for (const cue of cues) {
    assert.ok(cue.startSec >= end - 1e-9, `overlap at line ${cue.id}`);
    assert.ok(cue.endSec - cue.startSec >= MIN_CUE_SEC / 2, `cue ${cue.id} too short`);
    assert.ok(cue.text.trim());
    end = cue.endSec;
  }
  return cues;
}

test('user cues end at their second, Miko cues start at theirs', () => {
  const cues = assertValidCues([
    line(1, 'you', 20, 'một hai ba bốn năm sáu'),
    line(2, 'gemini', 24, 'một hai ba bốn năm sáu'),
  ]);
  assert.deepEqual(cues.map((c) => [c.startSec, c.endSec]), [[18, 20], [24, 26]]);
});

test('cues never overlap, even with crowded or identical seconds', () => {
  const long = 'từ này nối tiếp từ kia '.repeat(12);
  assertValidCues([line(1, 'gemini', 0, long), line(2, 'you', 3, long), line(3, 'gemini', 4, long)]);
  assertValidCues(Array.from({ length: 12 }, (_, i) => line(i + 1, i % 2 ? 'gemini' : 'you', 0, long)));
  assertValidCues([line(1, 'you', 9, 'sau'), line(2, 'gemini', 2, 'trước')]);
  assertValidCues([line(1, 'gemini', 3, '今日はロゴの配色について話しましょう。'.repeat(6))]);
});

test('long lines are split without losing text', () => {
  const text = Array.from({ length: 90 }, (_, i) => `từ${i}`).join(' ');
  const cues = buildTranscriptCues([line(1, 'gemini', 5, text)]);
  assert.ok(cues.length > 3);
  assert.equal(cues.map((c) => c.text).join(' '), text);
});

test('SRT and VTT are well formed', () => {
  const transcript = [line(1, 'you', 3661, 'a --> b <i>\nc'), line(2, 'gemini', 3670, '   ')];
  assert.match(buildSrt(transcript, names), /^1\n01:00:5\d,\d{3} --> 01:01:01,000\nLan: a → b <i> c\n$/);
  assert.match(
    buildVtt(transcript, names, 'ước lượng'),
    /^WEBVTT\n\nNOTE ước lượng\n\n01:00:5\d\.\d{3} --> 01:01:01\.000\nLan: a --&gt; b &lt;i&gt; c\n$/,
  );
  assert.equal(buildSrt([], names), '');
});

test('Markdown gains a transcript section with custom names', () => {
  const base = buildRecapMarkdown({
    focusLabel: 'Design',
    durationSec: 60,
    takeaways: ['x'],
    sources: [],
    pins: [{ id: 'p', imageUrl: '', timestampSec: 1, captions: [{ speaker: 'you', text: 'hi' }] }],
    language: 'vi',
    speakerNames: { you: 'Lan' },
  });
  assert.match(base, /\*\*Lan:\*\* hi/);
  const s = getTranscriptStrings('vi');
  const full = appendTranscriptMarkdown(base, [line(1, 'you', 65, 'xin *chào*')], names, s);
  assert.ok(full.startsWith(base.trimEnd()));
  assert.match(full, /## Lời thoại\n\n- 1:05 \*\*Lan:\*\* xin \\\*chào\\\*\n$/);
  assert.match(appendTranscriptMarkdown(base, [], names, s), /chưa có lời thoại/);
});

test('editing keeps identity when unchanged and never leaves an empty line', () => {
  const transcript = [line(1, 'you', 1, 'a'), line(2, 'gemini', 2, 'b')];
  assert.equal(editTranscriptEntry(transcript, 1, ' a '), transcript);
  assert.equal(editTranscriptEntry(transcript, 9, 'z'), transcript);
  assert.deepEqual(editTranscriptEntry(transcript, 1, 'a\n c')[0], line(1, 'you', 1, 'a c'));
  assert.deepEqual(editTranscriptEntry(transcript, 1, '  '), [transcript[1]]);
});

test('file names are plain ASCII', () => {
  assert.equal(fileSlug('Thiết kế'), 'thiet-ke');
  assert.equal(fileSlug('Động não'), 'dong-nao');
  assert.equal(fileSlug('デザイン'), 'session');
});

test('speaker names fall back to defaults', () => {
  assert.deepEqual(normalizeSpeakerNames(undefined), {});
  assert.deepEqual(normalizeSpeakerNames({ you: '  ', gemini: ' Mi  ko ' }), { gemini: 'Mi ko' });
  assert.deepEqual(resolveSpeakerNames({ you: '' }, names), names);
});

test('every interface language has transcript strings', () => {
  const keys = Object.keys(getTranscriptStrings('en')).sort();
  for (const { code } of SUPPORTED_LANGUAGES) {
    assert.deepEqual(Object.keys(getTranscriptStrings(code)).sort(), keys);
  }
  assert.equal(getTranscriptStrings('fr'), getTranscriptStrings('en'));
});
