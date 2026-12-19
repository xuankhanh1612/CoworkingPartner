/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useEffect, useRef, useState } from 'react';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { RECAP_MODEL_LABEL } from '../lib/recap.js';
import { CloseIcon, ExternalLinkIcon, KeyIcon } from './Icons.tsx';

interface ApiKeyModalProps {
  open: boolean;
  hasKey: boolean;
  language?: LanguageCode;
  onClose: () => void;
  onOpenKeyPicker: () => Promise<boolean>;
}

export function ApiKeyModal({
  open,
  hasKey,
  language,
  onClose,
  onOpenKeyPicker,
}: ApiKeyModalProps) {
  const t = getTranslations(language);
  const backdropPointerDownRef = useRef(false);
  const [standaloneHint, setStandaloneHint] = useState(false);

  useEffect(() => {
    if (!open) {
      setStandaloneHint(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleOpenPickerClick = async () => {
    const opened = await onOpenKeyPicker();
    if (!opened) {
      setStandaloneHint(true);
    }
  };

  return (
    <div
      className="key-modal-backdrop"
      role="presentation"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
    >
      <div
        className="key-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="coworking-key-modal-title"
      >
        <div className="key-modal-header">
          <div className="key-modal-title-group">
            <span className={`key-status-pill ${hasKey ? 'key-status-pill--connected' : 'key-status-pill--missing'}`}>
              <span className="key-status-dot" aria-hidden="true" />
              <span>{hasKey ? t.keyConnected : t.keyMissing}</span>
            </span>
            <h2 id="coworking-key-modal-title" className="key-modal-title">
              {hasKey ? t.keyModalTitleConnected : t.keyModalTitleMissing}
            </h2>
          </div>
          <button
            type="button"
            className="key-modal-close"
            onClick={onClose}
            aria-label={t.keyModalCloseAria}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="key-modal-body">
          <p className="key-modal-copy">
            {t.keyModalBodyPrefix} <strong>{t.keyModalBodyKey}</strong> {t.keyModalBodyProject}{' '}
            <strong>{t.keyModalBodyBilling}</strong> {t.keyModalBodyAccess}{' '}
            <strong>{t.keyModalBodyLive}</strong> {t.keyModalBodyLiveDesc}{' '}
            <strong>{RECAP_MODEL_LABEL}</strong> {t.keyModalBodyRecapDesc}
          </p>
          <p className="key-modal-hint">{t.keyModalHint}</p>

          {standaloneHint && (
            <div className="key-modal-fallback" role="status">
              <span>
                {t.keyModalStandalonePrefix}{' '}
                <code className="key-modal-code">GEMINI_API_KEY</code> {t.keyModalStandaloneIn}{' '}
                <strong>{t.keyModalStandaloneSecrets}</strong> {t.keyModalStandaloneOr}{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="key-modal-inline-link"
                >
                  AI Studio
                  <ExternalLinkIcon size={13} />
                </a>
                .
              </span>
            </div>
          )}
        </div>

        <div className="key-modal-footer">
          <button
            type="button"
            className="btn-primary key-modal-cta"
            onClick={() => void handleOpenPickerClick()}
          >
            <KeyIcon size={16} />
            <span>{hasKey ? t.changeApiKey : t.selectApiKey}</span>
          </button>

          <button type="button" className="btn-outline key-modal-done-btn" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
