/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Setup stage: dual-avatar preview (You with camera tracking + AI Partner Inochi2D/VRM/Mesh),
// focus selector, voice output toggle, 24-language selector, and instant keyless start CTAs.

import type { LiveExpression } from 'mesh-avatar';
import React, { useRef } from 'react';
import type { TranslationCatalog } from '../lib/avatarI18n.ts';
import { FREE_AI_LABEL } from '../lib/freeAi.ts';
import type { LanguageCode } from '../lib/languages.js';
import { FOCUS_MODES, type FocusId } from '../lib/voices.js';
import { AvatarStudio, type AvatarStudioConfig } from './AvatarStudio.tsx';
import { CoWorkingIcon, KeyIcon } from './Icons.tsx';
import { LanguageToggle } from './LanguageToggle.tsx';
import { PartnerAvatar, type PartnerAvatarSource } from './PartnerAvatar.tsx';

export interface SetupStageProps {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  t: TranslationCatalog;
  avatarConfig: AvatarStudioConfig;
  onAvatarConfigChange: (patch: Partial<AvatarStudioConfig>) => void;
  partnerSource: PartnerAvatarSource;
  onPartnerSourceChange: (source: PartnerAvatarSource) => void;
  partnerExpression: LiveExpression;
  onPartnerExpressionChange: (expr: LiveExpression) => void;
  userAvatarEnabled: boolean;
  onToggleUserAvatar: () => void;
  partnerAvatarEnabled: boolean;
  onTogglePartnerAvatar: () => void;
  focus: FocusId;
  onFocusChange: (focus: FocusId) => void;
  voiceReplyEnabled: boolean;
  onVoiceReplyEnabledChange: (enabled: boolean) => void;
  micBlocked: boolean;
  screenShareSupported: boolean;
  pickerCancelled: boolean;
  starting: boolean;
  startingMode?: 'screen' | 'mic' | null;
  onStartConversation: () => void;
  onShareScreenAndStart: () => void;
  hasApiKey: boolean;
  onOpenApiKeyModal: () => void;
}

export function SetupStage({
  language,
  onLanguageChange,
  t,
  avatarConfig,
  onAvatarConfigChange,
  partnerSource,
  onPartnerSourceChange,
  partnerExpression,
  onPartnerExpressionChange,
  userAvatarEnabled,
  onToggleUserAvatar,
  partnerAvatarEnabled,
  onTogglePartnerAvatar,
  focus,
  onFocusChange,
  voiceReplyEnabled,
  onVoiceReplyEnabledChange,
  micBlocked,
  screenShareSupported,
  pickerCancelled,
  starting,
  startingMode = null,
  onStartConversation,
  onShareScreenAndStart,
  hasApiKey,
  onOpenApiKeyModal,
}: SetupStageProps) {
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
    <section className="stage-column stage-setup" aria-label={t.setupAria}>
      <header className="setup-header">
        <div className="setup-brand-block">
          <div className="setup-title-row">
            <CoWorkingIcon size={34} className="setup-brand-icon" />
            <h1 className="setup-heading">{t.appName}</h1>
          </div>
        </div>

        <div className="setup-header-actions">
          <LanguageToggle language={language} onChange={onLanguageChange} />
          <span
            className={`free-ai-status-badge ${hasApiKey ? 'free-ai-status-badge--smart' : ''}`}
          >
            <span className="header-key-dot" aria-hidden="true" />
            <span>{hasApiKey ? t.smartAiBadge : t.freeAiBadge}</span>
          </span>
          <button
            type="button"
            className={`header-key-btn ${hasApiKey ? 'header-key-btn--added' : 'header-key-btn--missing'}`}
            aria-haspopup="dialog"
            onClick={onOpenApiKeyModal}
          >
            {hasApiKey ? (
              <>
                <span className="header-key-dot" aria-hidden="true" />
                <span>{t.apiKey}</span>
              </>
            ) : (
              <>
                <KeyIcon size={16} />
                <span>{t.addApiKey}</span>
              </>
            )}
          </button>
        </div>
      </header>

      <div className="setup-stage-card setup-stage-card--with-avatar">
        <div className="setup-toolbar">
          <div className="setup-toolbar-spacer" aria-hidden="true" />

          <div className="segmented-group" role="radiogroup" aria-label={t.workspaceFocus}>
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
                  <span>{t.focusLabels[mode.id]}</span>
                </button>
              );
            })}
          </div>

          <div className="toolbar-search-group">
            <span id="voice-switch-label" className="toolbar-label">
              {t.voiceReply}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={voiceReplyEnabled}
              aria-labelledby="voice-switch-label"
              className={`toggle-switch ${voiceReplyEnabled ? 'toggle-switch--on' : ''}`}
              onClick={() => onVoiceReplyEnabledChange(!voiceReplyEnabled)}
            >
              <span className="toggle-switch-knob" />
            </button>
          </div>
        </div>

        {/* Dual-avatar studio preview: AI Partner (left / first on mobile) + You (camera tracking) */}
        <div className="dual-setup-grid">
          <div className="dual-avatar-slot dual-avatar-slot--partner">
            <PartnerAvatar
              t={t}
              source={partnerSource}
              onSourceChange={onPartnerSourceChange}
              enabled={partnerAvatarEnabled}
              onToggleEnabled={onTogglePartnerAvatar}
              lighting={avatarConfig.lighting}
              background={avatarConfig.background}
              fit={avatarConfig.fit}
              expression={partnerExpression}
              onExpressionChange={onPartnerExpressionChange}
              speaking={false}
              variant="setup"
            />
          </div>
          <div className="dual-avatar-slot dual-avatar-slot--user">
            <AvatarStudio
              t={t}
              title={t.youAvatarTitle}
              config={avatarConfig}
              onConfigChange={onAvatarConfigChange}
              enabled={userAvatarEnabled}
              onToggleEnabled={onToggleUserAvatar}
              variant="studio"
            />
          </div>
        </div>

        <div className="setup-bottom-actions">
          {micBlocked && (
            <div className="inline-banner" role="alert">
              {t.micBlockedBanner}
            </div>
          )}
          {pickerCancelled && (
            <div className="inline-banner" role="status">
              {t.noScreenShared}
            </div>
          )}

          <div className="setup-cta-row">
            <button
              type="button"
              className="btn-primary setup-cta-btn-wide"
              disabled={starting}
              onClick={onStartConversation}
            >
              {starting && startingMode === 'mic' ? t.starting : t.startSession}
            </button>
            {screenShareSupported && (
              <button
                type="button"
                className="btn-outline setup-cta-btn-wide"
                disabled={starting}
                onClick={onShareScreenAndStart}
              >
                {starting && startingMode === 'screen' ? t.starting : t.shareScreen}
              </button>
            )}
          </div>

          {/* CTA explainer: spells out what "Share screen" gets you, right
              beneath the button it describes */}
          <p className="setup-subtitle setup-cta-note">
            {t.subtitleLine1} {t.subtitleLine2}
          </p>

          <p className="setup-disclaimer">
            {hasApiKey
              ? `${t.keyModalTitleConnected} · ${t.smartAiBadge}`
              : `${t.noKeyNeeded} ${FREE_AI_LABEL}`}
          </p>
        </div>
      </div>
    </section>
  );
}
