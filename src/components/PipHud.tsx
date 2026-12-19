/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Compact 360x200 floating Mini PiP HUD (used inside Document PiP portal and ?qa=pip-hud).

import React from 'react';
import type { TranslationCatalog } from '../lib/avatarI18n.ts';
import type { CaptionAnnouncement, CaptionRow } from '../lib/captions.js';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { formatClock } from '../lib/recapMarkdown.js';
import { MicIcon, MicOffIcon, PinIcon } from './Icons.tsx';
import { RollingCaptions } from './RollingCaptions.tsx';
import { MiniRulerCanvas } from './RulerCanvas.tsx';

export interface PipHudProps {
  t?: TranslationCatalog;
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
  t: catalog,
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
  const base = getTranslations(language);
  const geminiLabel = catalog?.gemini ?? base.speakerGemini;
  const youLabel = catalog?.you ?? base.speakerYou;
  const readyLabel = catalog?.ready ?? base.speakerReady;
  const disconnectedLabel = catalog?.disconnected ?? base.speakerDisconnected;
  const muteLabel = muted ? (catalog?.unmute ?? base.unmute) : (catalog?.mute ?? base.mute);
  const saveTitle = catalog?.saveSnapshotTitle ?? base.saveSnapshotTitle;
  const saveAria = catalog?.saveSnapshot ?? base.saveSnapshotAria;
  const endLabel = catalog?.end ?? base.endSession;
  const reconnectLabel = catalog?.reconnect ?? base.reconnect;

  const speakerText = hasLiveError
    ? disconnectedLabel
    : activeSpeaker === 'gemini'
      ? geminiLabel
      : activeSpeaker === 'you'
        ? youLabel
        : readyLabel;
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
          youLabel={youLabel}
          geminiLabel={geminiLabel}
          emptyText={catalog?.captionsPlaceholder ?? base.captionsEmpty}
        />
      </div>

      <div className="pip-divider" />

      <footer className="pip-controls">
        <div className="pip-icon-actions">
          <button
            type="button"
            className={`pip-icon-btn ${muted ? 'pip-icon-btn--pressed' : ''}`}
            aria-pressed={muted}
            aria-label={muteLabel}
            title={muteLabel}
            onClick={onToggleMute}
          >
            {muted ? <MicOffIcon size={16} /> : <MicIcon size={16} />}
          </button>

          {hasScreen && (
            <button
              type="button"
              className="pip-icon-btn"
              aria-label={saveAria}
              title={saveTitle}
              onClick={onPinFrame}
            >
              <PinIcon size={16} />
            </button>
          )}
        </div>

        <div className="pip-right-actions">
          {hasLiveError && onReconnect && (
            <button type="button" className="btn-secondary pip-reconnect-btn" onClick={onReconnect}>
              {reconnectLabel}
            </button>
          )}
          <button type="button" className="btn-primary pip-end-btn" onClick={onEnd}>
            {endLabel}
          </button>
        </div>
      </footer>
    </div>
  );
}
