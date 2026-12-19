/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Optional "smarter AI" dialog: the user can paste their own Gemini API key to
// upgrade replies from keyless Free AI. The key lives only in this browser.

import React, { useEffect, useRef, useState } from 'react';
import { canOpenKeyPicker } from '../lib/aistudioKey.ts';
import { verifyGeminiApiKey } from '../lib/geminiRest.ts';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { isValidUserApiKey, sanitizeUserApiKey } from '../lib/userApiKey.ts';
import { CloseIcon, ExternalLinkIcon, EyeIcon, EyeOffIcon, KeyIcon } from './Icons.tsx';

interface ApiKeyModalProps {
  open: boolean;
  hasKey: boolean;
  language?: LanguageCode;
  onClose: () => void;
  onSaveKey: (key: string) => boolean;
  onRemoveKey: () => void;
  onOpenKeyPicker?: () => Promise<boolean>;
}

export function ApiKeyModal({
  open,
  hasKey,
  language,
  onClose,
  onSaveKey,
  onRemoveKey,
  onOpenKeyPicker,
}: ApiKeyModalProps) {
  const t = getTranslations(language);
  const backdropPointerDownRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerAvailable, setPickerAvailable] = useState(false);

  useEffect(() => {
    if (!open) {
      setDraft('');
      setVisible(false);
      setError(null);
      setSaving(false);
      return;
    }
    setPickerAvailable(canOpenKeyPicker());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    if (saving) return;
    const key = sanitizeUserApiKey(draft);
    if (!isValidUserApiKey(key)) {
      setError(t.keyModalInvalid);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    setSaving(true);
    const verified = await verifyGeminiApiKey(key);
    if (!verified.ok && verified.reason === 'invalid') {
      setSaving(false);
      setError(t.keyModalVerifyInvalid);
      inputRef.current?.focus();
      return;
    }
    // Offline/unknown failures still save: the key is tried at reply time and
    // keyless Free AI takes over automatically if Google rejects it then.
    const stored = onSaveKey(key);
    setSaving(false);
    if (!stored) {
      setError(t.keyModalInvalid);
      return;
    }
    onClose();
  };

  const handleOpenPickerClick = async () => {
    if (!onOpenKeyPicker) return;
    const opened = await onOpenKeyPicker();
    if (opened) onClose();
  };

  const handleRemove = () => {
    onRemoveKey();
    setDraft('');
    setError(null);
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
          <p className="key-modal-copy">{t.keyModalOptional}</p>

          <form
            className="key-modal-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
          >
            <label className="key-modal-label" htmlFor="coworking-key-input">
              {t.keyModalBodyKey}
            </label>
            <div className="key-modal-input-row">
              <input
                ref={inputRef}
                id="coworking-key-input"
                className="key-modal-input"
                type={visible ? 'text' : 'password'}
                value={draft}
                placeholder="AIza…"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                dir="ltr"
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
              />
              <button
                type="button"
                className="key-modal-reveal"
                onClick={() => setVisible((v) => !v)}
                aria-label={t.keyModalToggleVisibility}
                aria-pressed={visible}
              >
                {visible ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>

            {error ? (
              <p className="key-modal-error" role="alert">
                {error}
              </p>
            ) : null}

            <p className="key-modal-privacy">{t.keyModalPrivacy}</p>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="key-modal-inline-link"
            >
              {t.keyModalGetKey}
              <ExternalLinkIcon size={13} />
            </a>
          </form>
        </div>

        <div className="key-modal-footer">
          <button
            type="button"
            className="btn-primary key-modal-cta"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <KeyIcon size={16} />
            <span>{saving ? t.keyModalSaving : t.keyModalSave}</span>
          </button>

          {pickerAvailable && onOpenKeyPicker ? (
            <button
              type="button"
              className="btn-outline key-modal-picker-btn"
              onClick={() => void handleOpenPickerClick()}
            >
              <span>{hasKey ? t.changeApiKey : t.selectApiKey}</span>
            </button>
          ) : null}

          {hasKey ? (
            <button
              type="button"
              className="btn-outline key-modal-remove-btn"
              onClick={handleRemove}
            >
              {t.keyModalRemoveKey}
            </button>
          ) : null}

          <button type="button" className="btn-outline key-modal-done-btn" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
