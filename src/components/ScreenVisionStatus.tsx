/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Says plainly whether Miko sees the shared screen, that images go to Google
// when it does, and offers the switch (or the key) that changes it.

import React, { useId } from 'react';
import type { LanguageCode } from '../lib/languages.js';
import { getScreenVisionStrings } from '../lib/screenVisionI18n.ts';
import { EyeIcon, EyeOffIcon } from './Icons.tsx';
import './ScreenVisionStatus.css';

export interface ScreenVisionStatusProps {
  language: LanguageCode;
  variant: 'setup' | 'live';
  hasApiKey: boolean;
  enabled: boolean;
  /** A request carrying a screen image is in flight. */
  sending?: boolean;
  /** Setup only: this device cannot share a screen at all. */
  canShare?: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onAddKey: () => void;
}

export function ScreenVisionStatus({
  language,
  variant,
  hasApiKey,
  enabled,
  sending = false,
  canShare = true,
  onEnabledChange,
  onAddKey,
}: ScreenVisionStatusProps) {
  const s = getScreenVisionStrings(language);
  const labelId = useId();
  const seeing = hasApiKey && enabled;

  if (variant === 'setup' && !canShare) {
    return <p className="setup-subtitle setup-cta-note">{s.setupNoShare}</p>;
  }

  const message =
    variant === 'setup'
      ? !hasApiKey
        ? s.setupNoKey
        : enabled
          ? s.setupOn
          : s.setupOff
      : sending
        ? s.liveSending
        : !hasApiKey
          ? s.liveNoKey
          : enabled
            ? s.liveOn
            : s.liveOff;

  return (
    <div
      className={`screen-vision screen-vision--${variant} ${seeing || sending ? 'screen-vision--on' : ''}`}
      role="group"
      aria-label={s.regionLabel}
    >
      {variant === 'live' && (
        <span className={`screen-vision-icon ${sending ? 'screen-vision-icon--sending' : ''}`}>
          {seeing || sending ? <EyeIcon size={16} /> : <EyeOffIcon size={16} />}
        </span>
      )}
      <p className={variant === 'setup' ? 'setup-subtitle setup-cta-note' : 'screen-vision-text'}>
        {message}
      </p>
      {hasApiKey ? (
        <span className="screen-vision-control">
          <span id={labelId}>{s.switchLabel}</span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-labelledby={labelId}
            className={`toggle-switch ${enabled ? 'toggle-switch--on' : ''}`}
            onClick={() => onEnabledChange(!enabled)}
          >
            <span className="toggle-switch-knob" />
          </button>
        </span>
      ) : (
        <button type="button" className="btn-secondary btn-compact" onClick={onAddKey}>
          {s.addKey}
        </button>
      )}
    </div>
  );
}
