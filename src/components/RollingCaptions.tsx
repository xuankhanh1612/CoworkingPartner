/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Shared Broadcast CEA-708 3-row rolling captions component.
// Implements exact geometry, right-anchored overflow with left-edge fade mask,
// 180ms vertical roll-up, 120ms word fade-in, recency dimming, and polite aria-live mirror.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CaptionAnnouncement, CaptionRow } from '../lib/captions.js';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';

interface RollingCaptionsProps {
  rows: CaptionRow[];
  announcements?: CaptionAnnouncement[];
  density?: 'normal' | 'compact';
  className?: string;
  language?: LanguageCode;
  youLabel?: string;
  geminiLabel?: string;
  emptyText?: string;
  /** Lets the user correct their latest row when it was misheard. */
  onFix?: (rowId: number, text: string) => void;
  fixLabels?: { fixHeard: string; fixHeardSend: string };
}

interface SingleCaptionRowProps {
  row: CaptionRow;
  isOldestOfThree: boolean;
  isExiting?: boolean;
  speakerGeminiLabel: string;
  speakerYouLabel: string;
  onFix?: (rowId: number, text: string) => void;
  fixLabels?: { fixHeard: string; fixHeardSend: string };
}

function SingleCaptionRow({
  row,
  isOldestOfThree,
  isExiting = false,
  speakerGeminiLabel,
  speakerYouLabel,
  onFix,
  fixLabels,
}: SingleCaptionRowProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const draftBasisRef = useRef('');
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const [overflowing, setOverflowing] = useState(false);

  useLayoutEffect(() => {
    const checkOverflow = () => {
      const vp = viewportRef.current;
      const track = trackRef.current;
      if (!vp || !track) return;
      setOverflowing(track.scrollWidth > vp.clientWidth + 1);
    };

    checkOverflow();
    if (!viewportRef.current) return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(viewportRef.current);
    return () => observer.disconnect();
  }, [row.text, draft === null]);

  const speakerLabel = row.speaker === 'gemini' ? speakerGeminiLabel : speakerYouLabel;
  const speakerClass = row.speaker === 'gemini' ? 'caption-speaker--gemini' : 'caption-speaker--you';

  return (
    <div
      className={`caption-row ${isOldestOfThree ? 'caption-row--older' : ''} ${isExiting ? 'caption-row--exiting' : ''}`}
    >
      <span className={`caption-speaker ${speakerClass}`}>{speakerLabel}</span>
      {draft !== null && fixLabels ? (
        <form
          className="caption-fix"
          onSubmit={(e) => {
            e.preventDefault();
            const text = draft.trim();
            setDraft(null);
            if (!text || text === draftBasisRef.current) return;
            // Keep what was added to the row while it was being corrected.
            const added = row.text.slice(draftBasisRef.current.length);
            onFix?.(row.id, text + added);
          }}
        >
          <input
            autoFocus
            className="caption-fix-input"
            aria-label={fixLabels.fixHeard}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setDraft(null);
            }}
          />
          <button type="submit" className="caption-fix-btn">
            {fixLabels.fixHeardSend}
          </button>
        </form>
      ) : (
      <div
        ref={viewportRef}
        className={`caption-text-viewport ${overflowing ? 'caption-text-viewport--overflow' : ''}`}
      >
        <span ref={trackRef} className="caption-text-track">
          {row.chunks.length > 0 ? (
            row.chunks.map((chunk) => (
              <span key={chunk.id} className="caption-chunk">
                {chunk.text}
              </span>
            ))
          ) : (
            <span className="caption-chunk">{row.text}</span>
          )}
        </span>
      </div>
      )}
      {onFix && fixLabels && draft === null && (
        <button
          type="button"
          className="caption-fix-btn"
          onClick={() => {
            draftBasisRef.current = row.text;
            setDraft(row.text);
          }}
        >
          {fixLabels.fixHeard}
        </button>
      )}
    </div>
  );
}

export function RollingCaptions({
  rows,
  announcements = [],
  density = 'normal',
  className = '',
  language,
  youLabel,
  geminiLabel,
  emptyText,
  onFix,
  fixLabels,
}: RollingCaptionsProps) {
  const t = getTranslations(language);
  const resolvedYou = youLabel ?? t.speakerYou;
  const resolvedGemini = geminiLabel ?? t.speakerGemini;
  const resolvedEmpty = emptyText ?? t.captionsEmpty;

  const visibleRows = rows.slice(-3);
  const fixableId = visibleRows.findLast((row) => row.speaker === 'you')?.id;
  const topRow = visibleRows[0] ?? null;
  const lastRow = visibleRows.length > 0 ? visibleRows[visibleRows.length - 1] : null;
  const topRowId = topRow ? topRow.id : null;
  const lastRowId = lastRow ? lastRow.id : null;
  const visibleCount = visibleRows.length;

  const prevTopRef = useRef<CaptionRow | null>(topRow);
  const prevLastIdRef = useRef<number | null>(lastRowId);
  const rollTimerRef = useRef<number | null>(null);
  const [exitingRow, setExitingRow] = useState<CaptionRow | null>(null);
  const [rolling, setRolling] = useState(false);

  if (topRow && prevTopRef.current && prevTopRef.current.id === topRow.id) {
    prevTopRef.current = topRow;
  }

  useEffect(() => {
    return () => {
      if (rollTimerRef.current !== null) {
        window.clearTimeout(rollTimerRef.current);
        rollTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const prevTop = prevTopRef.current;
    const prevLastId = prevLastIdRef.current;

    if (
      prevLastId !== null &&
      lastRowId !== null &&
      lastRowId !== prevLastId &&
      prevTop &&
      prevTop.id !== topRowId &&
      visibleCount === 3
    ) {
      if (rollTimerRef.current !== null) {
        window.clearTimeout(rollTimerRef.current);
      }
      setExitingRow(prevTop);
      setRolling(true);
      rollTimerRef.current = window.setTimeout(() => {
        setExitingRow(null);
        setRolling(false);
        rollTimerRef.current = null;
      }, 190);
    }

    prevTopRef.current = topRow;
    prevLastIdRef.current = lastRowId;
  }, [topRowId, lastRowId, visibleCount]);

  const latestAnnouncement =
    announcements.length > 0 ? announcements[announcements.length - 1].text : '';

  return (
    <div
      className={`captions-stage ${density === 'compact' ? 'captions-stage--compact' : ''} ${className}`}
    >
      <div className={`captions-viewport ${rolling ? 'captions-viewport--rolling' : ''}`}>
        {visibleRows.length === 0 ? (
          <div className="caption-empty">{resolvedEmpty}</div>
        ) : (
          <>
            {exitingRow && (
              <SingleCaptionRow
                key={`exit-${exitingRow.id}`}
                row={exitingRow}
                isOldestOfThree
                isExiting
                speakerGeminiLabel={resolvedGemini}
                speakerYouLabel={resolvedYou}
              />
            )}
            {visibleRows.map((row, idx) => (
              <SingleCaptionRow
                key={row.id}
                row={row}
                isOldestOfThree={visibleRows.length === 3 && idx === 0}
                speakerGeminiLabel={resolvedGemini}
                speakerYouLabel={resolvedYou}
                onFix={row.id === fixableId ? onFix : undefined}
                fixLabels={fixLabels}
              />
            ))}
          </>
        )}
      </div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestAnnouncement}
      </div>
    </div>
  );
}
