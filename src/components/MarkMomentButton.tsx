/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Dock button that marks the current moment of a live session.

import React, { useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../lib/languages.js';
import { formatClock } from '../lib/recapMarkdown.js';
import { getSessionTimelineStrings } from '../lib/sessionTimelineI18n.ts';
import { CheckIcon } from './Icons.tsx';

export interface MarkMomentButtonProps {
  language: LanguageCode;
  count: number;
  /** Stores the marker and returns its time in seconds. */
  onMark: () => number;
}

export function MarkMomentButton({ language, count, onMark }: MarkMomentButtonProps) {
  const s = getSessionTimelineStrings(language);
  const [markedAt, setMarkedAt] = useState<number | null>(null);
  const timerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const handleClick = () => {
    setMarkedAt(onMark());
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setMarkedAt(null), 1800);
  };

  const done = markedAt === null ? '' : s.marked(formatClock(markedAt));
  return (
    <>
      <button
        type="button"
        className={`dock-btn ${done ? 'dock-btn--pressed' : ''}`}
        title={s.markTitle}
        onClick={handleClick}
      >
        <span className="dock-btn-icon">
          {done ? (
            <CheckIcon />
          ) : (
            <svg
              width={18}
              height={18}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 21V4" />
              <path d="M5 4h13l-3 4.5L18 13H5" />
            </svg>
          )}
        </span>
        <span>{done || (count > 0 ? `${s.mark} (${count})` : s.mark)}</span>
      </button>
      <span className="sr-only" role="status">
        {done}
      </span>
    </>
  );
}
