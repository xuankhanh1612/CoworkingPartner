/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Responsive language toggle for all 24 supported languages:
// anchored searchable grid popover on desktop, thumb-friendly bottom sheet on mobile.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatMessage, getTranslations } from '../lib/i18n.js';
import {
  getLanguageInfo,
  SUPPORTED_LANGUAGES,
  type LanguageCode,
} from '../lib/languages.js';
import { ChevronDownIcon, CloseIcon, GlobeIcon } from './Icons.tsx';

export interface LanguageToggleProps {
  language: LanguageCode;
  onChange: (language: LanguageCode) => void;
  compact?: boolean;
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function LanguageToggle({
  language,
  onChange,
  compact = false,
}: LanguageToggleProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listboxId = useId();

  const currentLang = useMemo(() => getLanguageInfo(language), [language]);
  const t = useMemo(() => getTranslations(language), [language]);

  const filteredLanguages = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter((lang) => {
      const haystack = normalizeSearchText(
        `${lang.nativeName} ${lang.englishName} ${lang.code} ${lang.shortCode}`
      );
      return haystack.includes(q);
    });
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    // Focus search box on desktop only so mobile doesn't force open the virtual keyboard unexpectedly.
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 640;
    const focusTimer = isDesktop
      ? window.setTimeout(() => {
          searchInputRef.current?.focus();
        }, 20)
      : 0;

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  const handleSelect = (code: LanguageCode) => {
    onChange(code);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      ref={wrapRef}
      className={`lang-toggle-wrap ${open ? 'lang-toggle-wrap--open' : ''}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`lang-toggle-btn ${compact ? 'lang-toggle-btn--compact' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={formatMessage(t.languageToggleAria, { language: currentLang.nativeName })}
        onClick={() => setOpen((prev) => !prev)}
      >
        <GlobeIcon size={16} className="lang-toggle-icon" />
        <span className="lang-toggle-label">
          {compact ? currentLang.shortCode : currentLang.nativeName}
        </span>
        <span className="lang-toggle-code-mobile" aria-hidden="true">
          {currentLang.shortCode}
        </span>
        <ChevronDownIcon
          size={14}
          className={`lang-toggle-chevron ${open ? 'lang-toggle-chevron--open' : ''}`}
        />
      </button>

      {open && (
        <>
          <div
            className="lang-backdrop"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <div
            className="lang-popover"
            role="dialog"
            aria-modal="false"
            aria-label={t.languageMenuTitle}
          >
            <div className="lang-sheet-handle" aria-hidden="true" />
            <div className="lang-popover-header">
              <div className="lang-popover-heading">
                <span className="lang-popover-title">{t.languageMenuTitle}</span>
                <span className="lang-popover-count">
                  {formatMessage(t.languageCountLabel, { count: SUPPORTED_LANGUAGES.length })}
                </span>
              </div>
              <button
                type="button"
                className="lang-popover-close"
                aria-label={t.close}
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="lang-search-wrap">
              <input
                ref={searchInputRef}
                type="search"
                className="lang-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.languageSearchPlaceholder}
                aria-label={t.languageSearchPlaceholder}
              />
            </div>

            <div
              id={listboxId}
              className="lang-grid"
              role="listbox"
              aria-label={t.languageLabel}
            >
              {filteredLanguages.length === 0 ? (
                <p className="lang-empty">{t.languageNoResults}</p>
              ) : (
                filteredLanguages.map((item) => {
                  const selected = item.code === currentLang.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`lang-option ${selected ? 'lang-option--selected' : ''}`}
                      onClick={() => handleSelect(item.code)}
                    >
                      <span className="lang-option-names">
                        <span className="lang-option-native">{item.nativeName}</span>
                        <span className="lang-option-english">{item.englishName}</span>
                      </span>
                      <span className="lang-option-meta">
                        <span className="lang-option-code">{item.shortCode}</span>
                        {selected && <span className="lang-option-dot" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
