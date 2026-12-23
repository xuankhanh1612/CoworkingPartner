/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Recap timeline: who spoke when, saved snapshots and markers. Choosing a point
// scrolls to its transcript line (`transcript-line-<id>`), when that is on the page.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TranscriptEntry } from '../lib/captions.js';
import type { LanguageCode } from '../lib/languages.js';
import { formatClock, type PinnedFrame } from '../lib/recapMarkdown.js';
import {
  buildTimeline,
  transcriptLineId,
  type SessionMarker,
  type TimelineEvent,
  type TimelineKind,
} from '../lib/sessionTimeline.ts';
import { getSessionTimelineStrings } from '../lib/sessionTimelineI18n.ts';
import './SessionTimeline.css';

const LANES: TimelineKind[] = ['you', 'gemini', 'pin', 'marker'];
const FLASH_ATTRIBUTE = 'data-timeline-flash';
const FLASH_MS = 2500;

export interface SessionTimelineProps {
  language: LanguageCode;
  durationSec: number;
  transcript: TranscriptEntry[];
  pins: PinnedFrame[];
  markers: SessionMarker[];
}

export function SessionTimeline({
  language,
  durationSec,
  transcript,
  pins,
  markers,
}: SessionTimelineProps) {
  const s = getSessionTimelineStrings(language);
  const timeline = useMemo(
    () => buildTimeline({ durationSec, transcript, pins, markers }),
    [durationSec, markers, pins, transcript],
  );
  const { events } = timeline;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const pointRefs = useRef(new Map<string, HTMLButtonElement>());
  const flashRef = useRef<{ element: Element; timer: number } | null>(null);

  const clearFlash = () => {
    if (!flashRef.current) return;
    window.clearTimeout(flashRef.current.timer);
    flashRef.current.element.removeAttribute(FLASH_ATTRIBUTE);
    flashRef.current = null;
  };
  useEffect(() => clearFlash, []);

  const selectedIndex = events.findIndex((event) => event.key === selectedKey);
  const selected = selectedIndex >= 0 ? events[selectedIndex] : null;
  // One tab stop for the whole track; arrow keys walk through it in time order.
  const tabStopKey = selected?.key ?? events[0]?.key;

  const describe = (event: TimelineEvent) =>
    `${formatClock(event.timestampSec)}, ${s.lanes[event.kind]}${
      event.kind === 'pin' || event.kind === 'marker' ? ` ${event.index}` : ''
    }`;

  const goToLine = (event: TimelineEvent) => {
    if (!event.line) return;
    const element = document.getElementById(transcriptLineId(event.line));
    if (!element) return;
    const fold = element.closest('details');
    if (fold) fold.open = true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    clearFlash();
    element.setAttribute(FLASH_ATTRIBUTE, '');
    flashRef.current = { element, timer: window.setTimeout(clearFlash, FLASH_MS) };
  };

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    const last = events.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? Math.min(last, index + 1)
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? Math.max(0, index - 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setSelectedKey(events[next].key);
    pointRefs.current.get(events[next].key)?.focus();
  };

  return (
    <div className="post-section session-timeline">
      <h2 className="post-section-heading">{s.heading}</h2>
      {events.length === 0 ? (
        <p className="post-empty">{s.empty}</p>
      ) : (
        <div className="timeline-body">
          <p className="timeline-hint">{s.hint}</p>
          {/* Time runs left to right in every language. */}
          <div className="timeline-chart" dir="ltr" role="group" aria-label={s.heading}>
            {LANES.map((lane) => (
              <div key={lane} className={`timeline-lane timeline-lane--${lane}`}>
                <span className="timeline-lane-label" dir="auto">
                  {s.lanes[lane]}
                </span>
                <div className="timeline-lane-track">
                  {events.map((event, index) =>
                    event.kind !== lane ? null : (
                      <button
                        key={event.key}
                        ref={(el) => {
                          if (el) pointRefs.current.set(event.key, el);
                          else pointRefs.current.delete(event.key);
                        }}
                        type="button"
                        className="timeline-point"
                        style={{ left: `${event.percent}%` }}
                        tabIndex={event.key === tabStopKey ? 0 : -1}
                        aria-label={describe(event)}
                        aria-current={event.key === selectedKey ? 'true' : undefined}
                        title={describe(event)}
                        onClick={() => {
                          setSelectedKey(event.key);
                          goToLine(event);
                        }}
                        onKeyDown={(e) => handleKeyDown(e, index)}
                      />
                    ),
                  )}
                </div>
              </div>
            ))}
            <div className="timeline-scale" aria-hidden="true">
              <span>{formatClock(0)}</span>
              <span>{formatClock(timeline.durationSec / 2)}</span>
              <span>{formatClock(timeline.durationSec)}</span>
            </div>
          </div>

          {selected && (
            <div className="timeline-detail">
              <div className="timeline-detail-text" aria-live="polite">
                <p className="timeline-detail-title">
                  {describe(selected)}
                  {selected.label ? `: ${selected.label}` : ''}
                </p>
                <p className="timeline-detail-line">
                  {selected.line
                    ? `${s.lanes[selected.line.speaker]}: ${selected.line.text}`
                    : s.noLine}
                </p>
              </div>
              <div className="timeline-detail-actions">
                {/* Exact choice where points sit too close together to tap. */}
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  disabled={selectedIndex === 0}
                  onClick={() => setSelectedKey(events[selectedIndex - 1].key)}
                >
                  {s.previous}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  disabled={selectedIndex === events.length - 1}
                  onClick={() => setSelectedKey(events[selectedIndex + 1].key)}
                >
                  {s.next}
                </button>
                {selected.line && (
                  <button
                    type="button"
                    className="btn-secondary btn-compact"
                    onClick={() => goToLine(selected)}
                  >
                    {s.goToLine}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
