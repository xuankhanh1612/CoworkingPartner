/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Setup stage: studio cutting-mat canvas with yellow monospace wordmark,
// muted pine segmented controls & search toggle inside the deep forest stage.

import React, { useRef } from 'react';
import { getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { RECAP_MODEL_LABEL } from '../lib/recap.js';
import { FOCUS_MODES, type FocusId } from '../lib/voices.js';
import { CoWorkingIcon, KeyIcon } from './Icons.tsx';
import { LanguageToggle } from './LanguageToggle.tsx';

export interface SetupStageProps {
  focus: FocusId;
  onFocusChange: (focus: FocusId) => void;
  enableSearch: boolean;
  onEnableSearchChange: (enabled: boolean) => void;
  language: LanguageCode;
  onLanguageChange: (language: LanguageCode) => void;
  isAiStudioHost: boolean;
  hasKey: boolean | null;
  keyError: string | null;
  micBlocked: boolean;
  screenShareSupported: boolean;
  pickerCancelled: boolean;
  starting: boolean;
  startingMode?: 'screen' | 'mic' | null;
  startingStep?: 'screen' | 'mic' | null;
  onSelectApiKey: () => void;
  onChangeApiKey: () => void;
  onOpenKeyModal: () => void;
  onShareScreenAndStart: () => void;
  onStartMicOnly: () => void;
}

export function SetupStage({
  focus,
  onFocusChange,
  enableSearch,
  onEnableSearchChange,
  language,
  onLanguageChange,
  isAiStudioHost,
  hasKey,
  keyError,
  micBlocked,
  screenShareSupported,
  pickerCancelled,
  starting,
  startingMode = null,
  startingStep = null,
  onChangeApiKey,
  onOpenKeyModal,
  onShareScreenAndStart,
  onStartMicOnly,
}: SetupStageProps) {
  const t = getTranslations(language);
  const missingKey = hasKey === false;
  // Keep Start CTAs enabled when unlinked so clicking opens the API key modal cleanly.
  const ctaDisabled = starting;
  const startingLabel =
    startingStep === 'screen'
      ? t.selectingScreen
      : startingStep === 'mic'
        ? t.allowingMic
        : t.starting;

  const focusLabelById: Record<FocusId, string> = {
    design: t.focusDesign,
    slides: t.focusSlides,
    brainstorm: t.focusBrainstorm,
  };

  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleRadioKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIdx = (index + 1) % FOCUS_MODES.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIdx = (index - 1 + FOCUS_MODES.length) % FOCUS_MODES.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = FOCUS_MODES.length - 1;
    }
    if (nextIdx !== null) {
      event.preventDefault();
      onFocusChange(FOCUS_MODES[nextIdx].id);
      radioRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section className="stage-column stage-setup" aria-label={t.setupRegionLabel}>
      <header className="setup-header">
        <div className="setup-brand-block">
          <div className="setup-title-row">
            <CoWorkingIcon size={34} className="setup-brand-icon" />
            <h1 className="setup-heading">{t.appName}</h1>
          </div>
          <p className="setup-subtitle">
            {t.setupSubtitleLine1}
            <br />
            {t.setupSubtitleLine2}
          </p>
        </div>

        <div className="setup-header-actions">
          <LanguageToggle language={language} onChange={onLanguageChange} />

          <button
            type="button"
            className={`header-key-btn header-key-btn--setup ${missingKey ? 'header-key-btn--missing' : ''}`}
            onClick={onOpenKeyModal}
          >
            {missingKey ? (
              <>
                <KeyIcon size={16} />
                <span>{t.addApiKey}</span>
              </>
            ) : (
              <>
                <span className="header-key-dot" aria-hidden="true" />
                <span>{t.apiKey}</span>
              </>
            )}
          </button>
        </div>
      </header>

      <div className="setup-stage-card">
        <div className="setup-toolbar">
          <div className="setup-toolbar-spacer" aria-hidden="true" />

          <div className="segmented-group" role="radiogroup" aria-label={t.workspaceFocusLabel}>
            {FOCUS_MODES.map((mode, idx) => {
              const selected = focus === mode.id;
              return (
                <button
                  key={mode.id}
                  ref={(el) => {
                    radioRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  tabIndex={selected ? 0 : -1}
                  className={`segmented-option ${selected ? 'segmented-option--selected' : ''}`}
                  onClick={() => onFocusChange(mode.id)}
                  onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                >
                  {selected && <span className="segmented-dot" aria-hidden="true" />}
                  <span>{focusLabelById[mode.id] ?? mode.label}</span>
                </button>
              );
            })}
          </div>

          <div className="toolbar-search-group">
            <span id="search-switch-label" className="toolbar-label">
              {t.groundWithSearch}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enableSearch}
              aria-labelledby="search-switch-label"
              className={`toggle-switch ${enableSearch ? 'toggle-switch--on' : ''}`}
              onClick={() => onEnableSearchChange(!enableSearch)}
            >
              <span className="toggle-switch-knob" />
            </button>
          </div>
        </div>

        <div className="empty-artboard">
          {keyError && (
            <div className="inline-banner inline-banner--picker" role="alert">
              <span>{keyError}</span>
              <button
                type="button"
                className="btn-secondary btn-compact"
                onClick={isAiStudioHost ? onChangeApiKey : onOpenKeyModal}
              >
                {isAiStudioHost ? t.changeApiKey : t.apiKey}
              </button>
            </div>
          )}

          {!keyError && micBlocked && (
            <div className="inline-banner" role="alert">
              {t.micBlockedBanner}
            </div>
          )}

          <div className="setup-cta-stack">
            {!screenShareSupported ? (
              <>
                <p className="artboard-note">{t.desktopOnlyScreenNote}</p>
                <button
                  type="button"
                  className="btn-primary setup-cta-btn"
                  disabled={ctaDisabled}
                  onClick={onStartMicOnly}
                >
                  {starting ? startingLabel : t.shareMicOnly}
                </button>
              </>
            ) : pickerCancelled ? (
              <>
                <p className="artboard-note">{t.noScreenSharedNote}</p>
                <button
                  type="button"
                  className="btn-primary setup-cta-btn"
                  disabled={ctaDisabled}
                  onClick={onShareScreenAndStart}
                >
                  {starting && startingMode === 'screen' ? startingLabel : t.chooseScreen}
                </button>
                <button
                  type="button"
                  className="btn-outline setup-cta-btn"
                  disabled={ctaDisabled}
                  onClick={onStartMicOnly}
                >
                  {starting && startingMode === 'mic' ? startingLabel : t.shareMicOnly}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-primary setup-cta-btn"
                  disabled={ctaDisabled}
                  onClick={onShareScreenAndStart}
                >
                  {starting && startingMode === 'screen' ? startingLabel : t.shareScreen}
                </button>
                <button
                  type="button"
                  className="btn-outline setup-cta-btn"
                  disabled={ctaDisabled}
                  onClick={onStartMicOnly}
                >
                  {starting && startingMode === 'mic' ? startingLabel : t.shareMicOnly}
                </button>
              </>
            )}
            <p className="setup-disclaimer">{t.privacyDisclaimer}</p>
          </div>
        </div>

        <p className="model-caption setup-model-caption">
          {t.modelCaptionPrefix} {RECAP_MODEL_LABEL}
        </p>
      </div>
    </section>
  );
}
