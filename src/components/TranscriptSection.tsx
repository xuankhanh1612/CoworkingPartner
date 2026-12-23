/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Editable session transcript on the recap page: fix, delete and clean lines,
// rename the speakers, export subtitles and rebuild the recap.

import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TranscriptEntry } from '../lib/captions.js';
import type { LanguageCode } from '../lib/languages.js';
import type { SpeakerNames } from '../lib/projectsDb.ts';
import { formatClock } from '../lib/recapMarkdown.js';
import { cleanTranscript } from '../lib/transcriptClean.ts';
import {
  buildSrt,
  buildVtt,
  editTranscriptEntry,
  fileSlug,
  MAX_SPEAKER_NAME,
  normalizeSpeakerNames,
  removeTranscriptEntry,
  resolveSpeakerNames,
} from '../lib/transcriptExport.ts';
import { getTranscriptStrings, type TranscriptStrings } from '../lib/transcriptI18n.ts';
import { CloseIcon, DownloadIcon, ReplayIcon } from './Icons.tsx';
import './TranscriptSection.css';

const MAX_UNDO = 50;

export interface TranscriptSectionProps {
  language: LanguageCode;
  /** Language the session was held in; the interface may use another one. */
  spokenLanguage?: string;
  transcript: TranscriptEntry[];
  speakerNames: SpeakerNames;
  defaultNames: Required<SpeakerNames>;
  fileLabel: string;
  recapLoading: boolean;
  onTranscriptChange: (transcript: TranscriptEntry[]) => void;
  onSpeakerNamesChange: (names: SpeakerNames) => void;
  onRegenerateRecap: () => void;
}

function downloadText(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TranscriptSection({
  language,
  spokenLanguage,
  transcript,
  speakerNames,
  defaultNames,
  fileLabel,
  recapLoading,
  onTranscriptChange,
  onSpeakerNamesChange,
  onRegenerateRecap,
}: TranscriptSectionProps) {
  const s = getTranscriptStrings(language);
  const names = resolveSpeakerNames(speakerNames, defaultNames);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<TranscriptEntry[][]>([]);
  const [status, setStatus] = useState('');
  const [outdated, setOutdated] = useState(false);
  const listRef = useRef<HTMLUListElement | null>(null);
  const undoRef = useRef<HTMLButtonElement | null>(null);
  // A blur that saves a line can be followed by a click in the same gesture.
  const latestRef = useRef(transcript);
  latestRef.current = transcript;

  const apply = useCallback(
    (next: TranscriptEntry[], message: string) => {
      const previous = latestRef.current;
      if (next === previous) return;
      latestRef.current = next;
      setUndoStack((stack) => [...stack.slice(1 - MAX_UNDO), previous]);
      setOutdated(true);
      setStatus(message);
      onTranscriptChange(next);
    },
    [onTranscriptChange],
  );

  const focusLater = (find: () => HTMLElement | null | undefined) => {
    window.requestAnimationFrame(() => find()?.focus());
  };

  const saveLine = useCallback(
    (id: number, text: string) => {
      const next = editTranscriptEntry(latestRef.current, id, text);
      apply(next, next.length < latestRef.current.length ? s.lineDeleted : s.lineSaved);
    },
    [apply, s],
  );

  const closeEditor = useCallback((id: number, refocus: boolean) => {
    setEditingId((current) => (current === id ? null : current));
    if (refocus) {
      focusLater(
        () =>
          document.querySelector<HTMLElement>(`#transcript-line-${id} .transcript-edit-btn`) ??
          undoRef.current,
      );
    }
  }, []);

  const deleteLine = useCallback(
    (id: number) => {
      const index = latestRef.current.findIndex((entry) => entry.id === id);
      const next = removeTranscriptEntry(latestRef.current, id);
      apply(next, s.lineDeleted);
      focusLater(() => {
        const buttons = listRef.current?.querySelectorAll<HTMLElement>('.transcript-delete-btn');
        return buttons?.[Math.min(index, buttons.length - 1)] ?? undoRef.current;
      });
    },
    [apply, s],
  );

  const handleClean = () => {
    const result = cleanTranscript(latestRef.current, spokenLanguage ?? language);
    if (result.removedWords === 0 && result.removedLines === 0) {
      setStatus(s.nothingToClean);
      return;
    }
    apply(
      result.entries,
      [
        result.removedWords > 0 ? s.cleaned(result.removedWords, result.changedLines + result.removedLines) : '',
        result.removedLines > 0 ? s.cleanedLines(result.removedLines) : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  const handleUndo = () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    latestRef.current = previous;
    setUndoStack((stack) => stack.slice(0, -1));
    setOutdated(true);
    setStatus(s.undone);
    onTranscriptChange(previous);
  };

  const renameSpeaker = (speaker: keyof SpeakerNames, value: string) => {
    const next = normalizeSpeakerNames({ ...speakerNames, [speaker]: value });
    if (next[speaker] !== speakerNames[speaker]) onSpeakerNamesChange(next);
  };

  const fileBase = `coworking-transcript-${fileSlug(fileLabel)}`;
  const hasLines = transcript.length > 0;

  return (
    <div className="post-section transcript-section">
      <h2 className="post-section-heading">{s.heading}</h2>

      {!hasLines && undoStack.length === 0 ? (
        <p className="post-empty">{s.empty}</p>
      ) : (
        <div className="transcript-body">
          <fieldset className="transcript-names">
            <legend>{s.speakerNamesLabel}</legend>
            <SpeakerNameField
              label={s.yourNameLabel}
              value={speakerNames.you ?? ''}
              placeholder={defaultNames.you}
              onCommit={(value) => renameSpeaker('you', value)}
            />
            <SpeakerNameField
              label={s.partnerNameLabel}
              value={speakerNames.gemini ?? ''}
              placeholder={defaultNames.gemini}
              onCommit={(value) => renameSpeaker('gemini', value)}
            />
          </fieldset>

          <div className="transcript-tools">
            <button
              type="button"
              className="btn-secondary btn-compact"
              title={s.cleanHint}
              disabled={!hasLines}
              onClick={handleClean}
            >
              {s.cleanBtn}
            </button>
            <button
              ref={undoRef}
              type="button"
              className="btn-secondary btn-compact"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
            >
              {s.undoBtn}
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={!hasLines || recapLoading}
              onClick={() => {
                setOutdated(false);
                setStatus('');
                onRegenerateRecap();
              }}
            >
              <ReplayIcon size={15} />
              <span>{s.regenerateBtn}</span>
            </button>
          </div>

          <p className="transcript-status" role="status">
            {[status, outdated && hasLines ? s.recapOutdated : ''].filter(Boolean).join(' ')}
          </p>

          {hasLines ? (
            <ul ref={listRef} className="transcript-list">
              {transcript.map((entry) => (
                <TranscriptLine
                  key={entry.id}
                  entry={entry}
                  name={names[entry.speaker]}
                  strings={s}
                  editing={editingId === entry.id}
                  onEdit={setEditingId}
                  onSave={saveLine}
                  onClose={closeEditor}
                  onDelete={deleteLine}
                />
              ))}
            </ul>
          ) : (
            <p className="post-empty">{s.empty}</p>
          )}

          <div className="transcript-tools">
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={!hasLines}
              onClick={() =>
                downloadText(buildSrt(latestRef.current, names), 'application/x-subrip', `${fileBase}.srt`)
              }
            >
              <DownloadIcon size={15} />
              <span>{s.downloadSrt}</span>
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={!hasLines}
              onClick={() =>
                downloadText(buildVtt(latestRef.current, names, s.timingNote), 'text/vtt', `${fileBase}.vtt`)
              }
            >
              <DownloadIcon size={15} />
              <span>{s.downloadVtt}</span>
            </button>
          </div>
          <p className="transcript-note">{s.timingNote}</p>
        </div>
      )}
    </div>
  );
}

function SpeakerNameField({
  label,
  value,
  placeholder,
  onCommit,
}: {
  label: string;
  value: string;
  placeholder: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="transcript-name-field">
      <span>{label}</span>
      <input
        type="text"
        className="transcript-input"
        value={draft}
        placeholder={placeholder}
        maxLength={MAX_SPEAKER_NAME}
        autoComplete="off"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          setDraft(draft.trim());
          onCommit(draft);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') onCommit(draft);
          if (event.key === 'Escape') setDraft(value);
        }}
      />
    </label>
  );
}

const TranscriptLine = memo(function TranscriptLine({
  entry,
  name,
  strings,
  editing,
  onEdit,
  onSave,
  onClose,
  onDelete,
}: {
  entry: TranscriptEntry;
  name: string;
  strings: TranscriptStrings;
  editing: boolean;
  onEdit: (id: number) => void;
  onSave: (id: number, text: string) => void;
  onClose: (id: number, refocus: boolean) => void;
  onDelete: (id: number) => void;
}) {
  const time = formatClock(entry.timestampSec);
  return (
    <li id={`transcript-line-${entry.id}`} className="transcript-line" tabIndex={-1}>
      <time className="transcript-time">{time}</time>
      <span className={`transcript-speaker transcript-speaker--${entry.speaker}`} dir="auto">
        {name}
      </span>
      <div className="transcript-line-actions">
        <button
          type="button"
          className="transcript-icon-btn transcript-edit-btn"
          aria-label={strings.editLine(time, name)}
          title={strings.editLine(time, name)}
          aria-expanded={editing}
          onClick={() => onEdit(entry.id)}
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          className="transcript-icon-btn transcript-delete-btn"
          aria-label={strings.deleteLine(time, name)}
          title={strings.deleteLine(time, name)}
          onClick={() => onDelete(entry.id)}
        >
          <CloseIcon size={16} />
        </button>
      </div>
      {editing ? (
        <LineEditor
          text={entry.text}
          label={strings.editLine(time, name)}
          hint={strings.editKeysHint}
          onSave={(text) => onSave(entry.id, text)}
          onClose={(refocus) => onClose(entry.id, refocus)}
        />
      ) : (
        <p
          className="transcript-text"
          dir="auto"
          onClick={() => {
            // Selecting text to copy it must not open the editor.
            if (window.getSelection()?.isCollapsed ?? true) onEdit(entry.id);
          }}
        >
          {entry.text}
        </p>
      )}
    </li>
  );
});

function LineEditor({
  text,
  label,
  hint,
  onSave,
  onClose,
}: {
  text: string;
  label: string;
  hint: string;
  onSave: (text: string) => void;
  onClose: (refocus: boolean) => void;
}) {
  const [draft, setDraft] = useState(text);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const closedRef = useRef(false);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;

  useEffect(() => {
    const field = fieldRef.current;
    field?.focus();
    field?.setSelectionRange(field.value.length, field.value.length);
    // Closing the tab never fires blur, so keep what was typed so far.
    const onHide = () => {
      if (document.visibilityState === 'hidden' && !closedRef.current && draftRef.current.trim()) {
        saveRef.current(draftRef.current);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + 2}px`;
  }, [draft]);

  const finish = (save: boolean, refocus: boolean) => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (save) onSave(draft);
    onClose(refocus);
  };

  return (
    <textarea
      ref={fieldRef}
      className="transcript-input transcript-editor"
      rows={1}
      dir="auto"
      value={draft}
      aria-label={`${label}. ${hint}`}
      title={hint}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        // Switching to another window also blurs; the editor stays open then.
        if (document.activeElement === fieldRef.current) return;
        finish(true, false);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          finish(true, true);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          finish(false, true);
        }
      }}
    />
  );
}

function PencilIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
      <path d="m13 7 4 4" />
    </svg>
  );
}
