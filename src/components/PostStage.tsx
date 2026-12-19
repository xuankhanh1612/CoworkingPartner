/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Post-session stage ("Session recap"): mirrors the landing page's studio header
// and single rounded deep-forest stage card over the fine cutting-mat grid.

import React, { useEffect, useRef, useState } from 'react';
import { sanitizeHttpUrl, type GroundingSource } from '../lib/grounding.js';
import { formatMessage, getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { RECAP_MODEL_LABEL } from '../lib/recap.js';
import {
  buildRecapMarkdown,
  formatClock,
  formatRecapMeta,
  type PinnedFrame,
} from '../lib/recapMarkdown.js';
import { CropMarks } from './CropMarks.tsx';
import { CheckIcon, CloseIcon, CopyIcon, CoWorkingIcon, DownloadIcon } from './Icons.tsx';
import { LanguageToggle } from './LanguageToggle.tsx';

export interface PostStageProps {
  focusLabel: string;
  durationSec: number;
  pins: PinnedFrame[];
  sources: GroundingSource[];
  takeaways: string[];
  recapLoading: boolean;
  recapKeyError: string | null;
  isAiStudioHost: boolean;
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
  onChangeApiKey: () => void;
  onRetryRecap: () => void;
  onNewSession: () => void;
}

export function PostStage({
  focusLabel,
  durationSec,
  pins,
  sources,
  takeaways,
  recapLoading,
  recapKeyError,
  isAiStudioHost,
  language,
  onLanguageChange,
  onChangeApiKey,
  onRetryRecap,
  onNewSession,
}: PostStageProps) {
  const t = getTranslations(language);
  const [copied, setCopied] = useState(false);
  const [activePin, setActivePin] = useState<PinnedFrame | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const copiedTimerRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activePin && !dialog.open) {
      dialog.showModal();
    } else if (!activePin && dialog.open) {
      dialog.close();
    }
  }, [activePin]);

  const safeSources = sources
    .map((src) => ({ ...src, safeUri: sanitizeHttpUrl(src.uri) }))
    .filter((src): src is GroundingSource & { safeUri: string } => Boolean(src.safeUri));

  const markdown = buildRecapMarkdown({
    focusLabel,
    durationSec,
    takeaways,
    sources: safeSources,
    pins,
    language,
  });

  const handleCopyTakeaways = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(markdown);
      ok = true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = markdown;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch {
        ok = false;
      }
    }
    if (ok) {
      window.clearTimeout(copiedTimerRef.current);
      setCopied(true);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleDownloadNotes = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `coworking-recap-${focusLabel.toLowerCase()}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPinImage = (pin: PinnedFrame) => {
    const link = document.createElement('a');
    link.href = pin.imageUrl;
    link.download = `saved-snapshot-${formatClock(pin.timestampSec).replace(':', '-')}.jpg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <section className="stage-column stage-post" aria-label={t.recapRegionLabel}>
      <header className="setup-header">
        <div className="setup-brand-block">
          <div className="setup-title-row">
            <CoWorkingIcon size={34} className="setup-brand-icon" />
            <h1 className="setup-heading">{t.appName}</h1>
          </div>
          <p className="setup-subtitle">
            {t.sessionRecap} · {formatRecapMeta(focusLabel, durationSec, pins.length, language)}
          </p>
        </div>

        <div className="setup-header-actions">
          <LanguageToggle language={language} onChange={onLanguageChange} />

          <button
            type="button"
            className="btn-secondary post-copy-btn"
            disabled={recapLoading}
            onClick={handleCopyTakeaways}
          >
            {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
            <span>{copied ? t.copied : t.copyTakeaways}</span>
          </button>
        </div>
      </header>

      <div className="post-stage-card">
        <div className="post-stage-topbar">
          <span className="post-stage-pill">
            <span className="segmented-dot" aria-hidden="true" />
            <span>{t.sessionRecap}</span>
          </span>
          <span className="model-badge">
            {t.postProcessedBy} {RECAP_MODEL_LABEL}
          </span>
        </div>

        <div className="post-section">
          <h2 className="post-section-heading">{t.savedSnapshots}</h2>
          {pins.length === 0 ? (
            <p className="post-empty">{t.noSnapshots}</p>
          ) : (
            <div className="pins-grid">
              {pins.map((pin, idx) => (
                <article key={pin.id} className="pin-item">
                  <button
                    type="button"
                    className="pin-thumb-button"
                    onClick={() => setActivePin(pin)}
                    aria-label={formatMessage(t.openSnapshotAria, {
                      index: idx + 1,
                      time: formatClock(pin.timestampSec),
                    })}
                  >
                    <CropMarks hoverOnly />
                    <img
                      src={pin.imageUrl}
                      alt={`${t.snapshotHeading} · ${formatClock(pin.timestampSec)}`}
                      className="pin-thumb-img"
                    />
                  </button>
                  <div className="pin-captions">
                    {pin.captions.slice(-2).map((cap, capIdx) => (
                      <p key={capIdx} className="pin-caption-line">
                        <span
                          className={
                            cap.speaker === 'gemini'
                              ? 'pin-speaker pin-speaker--gemini'
                              : 'pin-speaker pin-speaker--you'
                          }
                        >
                          {cap.speaker === 'gemini' ? t.speakerGemini : t.speakerYou}
                        </span>
                        <span className="pin-caption-text">{cap.text}</span>
                      </p>
                    ))}
                  </div>
                  <time className="pin-timestamp">{formatClock(pin.timestampSec)}</time>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="post-divider" />

        <div className="post-section">
          <h2 className="post-section-heading">{t.sourcesLabel}</h2>
          {safeSources.length === 0 ? (
            <p className="post-empty">{t.noSearches}</p>
          ) : (
            <ul className="sources-table">
              {safeSources.map((src) => (
                <li key={src.safeUri} className="sources-row">
                  <a
                    href={src.safeUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sources-row-link"
                  >
                    {src.domain}
                  </a>
                  {src.query && <span className="sources-row-query">&ldquo;{src.query}&rdquo;</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="post-divider" />

        <div className="post-section">
          <h2 className="post-section-heading">{t.takeaways}</h2>
          {recapLoading ? (
            <div className="recap-loading" aria-live="polite">
              <p className="recap-loading-label">
                {formatMessage(t.generatingTakeaways, { model: RECAP_MODEL_LABEL })}
              </p>
              <div className="recap-loading-lines" aria-hidden="true">
                <div className="recap-line-track">
                  <span className="recap-line-fill recap-line-fill--1" />
                </div>
                <div className="recap-line-track">
                  <span className="recap-line-fill recap-line-fill--2" />
                </div>
                <div className="recap-line-track">
                  <span className="recap-line-fill recap-line-fill--3" />
                </div>
              </div>
            </div>
          ) : recapKeyError ? (
            <div className="inline-banner inline-banner--recap" role="alert">
              <span>{recapKeyError}</span>
              <div className="inline-banner-actions">
                {isAiStudioHost && (
                  <button
                    type="button"
                    className="btn-secondary btn-compact"
                    onClick={onChangeApiKey}
                  >
                    {t.changeApiKey}
                  </button>
                )}
                <button type="button" className="btn-secondary btn-compact" onClick={onRetryRecap}>
                  {t.retry}
                </button>
              </div>
            </div>
          ) : takeaways.length === 0 ? (
            <p className="post-empty">{t.noTakeaways}</p>
          ) : (
            <ul className="takeaways-list">
              {takeaways.map((item, idx) => (
                <li key={idx} className="takeaways-item">
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="post-divider" />

        <div className="post-actions">
          <button type="button" className="btn-primary" onClick={onNewSession}>
            {t.newSession}
          </button>
          <button
            type="button"
            className="btn-outline post-actions-right"
            disabled={recapLoading}
            onClick={handleDownloadNotes}
          >
            <DownloadIcon size={16} />
            <span>{t.downloadNotes}</span>
          </button>
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="pin-dialog"
        onClose={() => setActivePin(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setActivePin(null);
        }}
      >
        {activePin && (
          <div className="pin-dialog-inner">
            <img
              src={activePin.imageUrl}
              alt={`${t.snapshotHeading} · ${formatClock(activePin.timestampSec)}`}
              className="pin-dialog-img"
            />
            <div className="pin-dialog-footer">
              <div className="pin-dialog-meta">
                {activePin.captions.slice(-2).map((cap, idx) => (
                  <p key={idx} className="pin-caption-line">
                    <span
                      className={
                        cap.speaker === 'gemini'
                          ? 'pin-speaker pin-speaker--gemini'
                          : 'pin-speaker pin-speaker--you'
                      }
                    >
                      {cap.speaker === 'gemini' ? t.speakerGemini : t.speakerYou}
                    </span>
                    <span className="pin-caption-text">{cap.text}</span>
                  </p>
                ))}
                <time className="pin-timestamp">{formatClock(activePin.timestampSec)}</time>
              </div>
              <div className="pin-dialog-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleDownloadPinImage(activePin)}
                >
                  <DownloadIcon size={16} />
                  <span>{t.downloadImage}</span>
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setActivePin(null)}
                >
                  <CloseIcon size={16} />
                  <span>{t.close}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
