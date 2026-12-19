/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Compact 360x200 floating Mini PiP HUD (used inside Document PiP portal and ?qa=pip-hud).

import React from 'react';
import type { CaptionAnnouncement, CaptionRow } from '../lib/captions.js';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { formatClock } from '../lib/recapMarkdown.js';
import { MicIcon, MicOffIcon, PinIcon } from './Icons.tsx';
import { RollingCaptions } from './RollingCaptions.tsx';
import { MiniRulerCanvas } from './RulerCanvas.tsx';

export interface PipHudProps {
  activeSpeaker: 'gemini' | 'you' | 'quiet';
  elapsedSec: number;
  rows: CaptionRow[];
  announcements: CaptionAnnouncement[];
  muted: boolean;
  hasScreen: boolean;
  hasLiveError?: boolean;
  language?: LanguageCode;
  onToggleMute: () => void;
  onPinFrame: () => void;
  onReconnect?: () => void;
  onEnd: () => void;
  getActiveSpectrum?: () => Uint8Array | null;
  activeSampleRate?: number;
  qaMiniLevels?: number[] | null;
}

export function PipHud({
  activeSpeaker,
  elapsedSec,
  rows,
  announcements,
  muted,
  hasScreen,
  hasLiveError = false,
  language,
  onToggleMute,
  onPinFrame,
  onReconnect,
  onEnd,
  getActiveSpectrum,
  activeSampleRate = 24000,
  qaMiniLevels = null,
}: PipHudProps) {
  const t = getTranslations(language);
  const speakerText = hasLiveError
    ? t.speakerDisconnected
    : activeSpeaker === 'gemini'
      ? t.speakerGemini
      : activeSpeaker === 'you'
        ? t.speakerYou
        : t.speakerReady;
  const speakerClass = hasLiveError
    ? 'pip-speaker--error'
    : activeSpeaker === 'gemini'
      ? 'pip-speaker--gemini'
      : activeSpeaker === 'you'
        ? 'pip-speaker--you'
        : 'pip-speaker--quiet';

  return (
    <div className="pip-hud">
      <header className="pip-topbar">
        <div className="pip-speaker-group">
          {!hasLiveError && (
            <MiniRulerCanvas
              speaker={activeSpeaker}
              getSpectrum={getActiveSpectrum}
              sampleRate={activeSampleRate}
              qaLevels={qaMiniLevels}
            />
          )}
          <span className={`pip-speaker-name ${speakerClass}`}>{speakerText}</span>
        </div>
        <span className="pip-clock">{formatClock(elapsedSec)}</span>
      </header>

      <div className="pip-divider" />

      <div className="pip-captions-wrap">
        <RollingCaptions
          rows={rows}
          announcements={announcements}
          density="compact"
          language={language}
        />
      </div>

      <div className="pip-divider" />

      <footer className="pip-controls">
        <div className="pip-icon-actions">
          <button
            type="button"
            className={`pip-icon-btn ${muted ? 'pip-icon-btn--pressed' : ''}`}
            aria-pressed={muted}
            aria-label={muted ? t.unmute : t.mute}
            title={muted ? t.unmute : t.mute}
            onClick={onToggleMute}
          >
            {muted ? <MicOffIcon size={16} /> : <MicIcon size={16} />}
          </button>

          {hasScreen && (
            <button
              type="button"
              className="pip-icon-btn"
              aria-label={t.saveSnapshotAria}
              title={t.saveSnapshotTitle}
              onClick={onPinFrame}
            >
              <PinIcon size={16} />
            </button>
          )}
        </div>

        <div className="pip-right-actions">
          {hasLiveError && onReconnect && (
            <button type="button" className="btn-secondary pip-reconnect-btn" onClick={onReconnect}>
              {t.reconnect}
            </button>
          )}
          <button type="button" className="btn-primary pip-end-btn" onClick={onEnd}>
            {t.endSession}
          </button>
        </div>
      </footer>
    </div>
  );
}
