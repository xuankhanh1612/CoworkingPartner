/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Live stage: dual-avatar arena (You + AI Partner), optional screen share with
// split-dual layout, 3-row rolling captions, free AI text & voice composer,
// floating Document PiP HUD, and grouped controls dock. Zero API key required.

import type { LiveExpression } from 'mesh-avatar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TranslationCatalog } from '../lib/avatarI18n.ts';
import type { CaptionAnnouncement, CaptionRow } from '../lib/captions.js';
import type { LanguageCode } from '../lib/languages.js';
import { AvatarStudio, type AvatarStudioConfig } from './AvatarStudio.tsx';
import { CropMarks, type CropMarkState } from './CropMarks.tsx';
import {
  CheckIcon,
  MicIcon,
  MicOffIcon,
  PinIcon,
  PopOutIcon,
  SendIcon,
  SwitchWindowIcon,
  UserIcon,
  VolumeIcon,
  VolumeOffIcon,
} from './Icons.tsx';
import { MockArtboardCanvas, type MockCanvasVariant } from './MockArtboardCanvas.tsx';
import { PartnerAvatar, type PartnerAvatarSource } from './PartnerAvatar.tsx';
import { PipHud } from './PipHud.tsx';
import { RollingCaptions } from './RollingCaptions.tsx';
import { RulerCanvas } from './RulerCanvas.tsx';

interface FlyingPinState {
  imageUrl: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  active: boolean;
}

export interface LiveStageProps {
  language: LanguageCode;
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
  partnerSpeaking: boolean;
  partnerThinking: boolean;
  partnerCaption: string;
  hasPartnerReplay: boolean;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  onReplayPartner: () => void;
  onStopPartnerSpeech: () => void;
  getPartnerVoiceLevel: () => number;
  /** Real microphone level/speaking state from the user's own voice. */
  getUserVoiceLevel?: () => { level: number; speaking: boolean };
  speechListening: boolean;
  speechInterim: string;
  speechSupported: boolean;
  onSendText: (text: string) => void;
  stageClassName: string;
  screenStream: MediaStream | null;
  hasScreen: boolean;
  muted: boolean;
  elapsedSec: number;
  pinCount: number;
  cropFlash: boolean;
  videoFading: boolean;
  statusMessage: string | null;
  captionRows: CaptionRow[];
  captionAnnouncements: CaptionAnnouncement[];
  activeSpeaker: 'gemini' | 'you' | 'quiet';
  videoRef: React.RefObject<HTMLVideoElement | null>;
  getUserSpectrum?: () => Uint8Array | null;
  getGeminiSpectrum?: () => Uint8Array | null;
  userSampleRate?: number;
  geminiSampleRate?: number;
  qaMockCanvas?: MockCanvasVariant | null;
  qaGeminiLevels?: number[] | null;
  qaUserLevels?: number[] | null;
  qaForceInPip?: boolean;
  onToggleMute: () => void;
  onSwitchWindow: () => void;
  onPinFrame: () => string | null;
  onEnd: () => void;
  /** Dock button that marks the current moment. */
  markButton?: React.ReactNode;
  /** Whether Miko sees the shared screen; shown while sharing. */
  screenVision?: React.ReactNode;
}

export function LiveStage({
  language,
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
  partnerSpeaking,
  partnerThinking,
  partnerCaption,
  hasPartnerReplay,
  voiceReplyEnabled,
  onToggleVoiceReply,
  onReplayPartner,
  onStopPartnerSpeech,
  getPartnerVoiceLevel,
  getUserVoiceLevel,
  speechListening,
  speechInterim,
  speechSupported,
  onSendText,
  stageClassName,
  screenStream,
  hasScreen,
  muted,
  elapsedSec,
  pinCount,
  cropFlash,
  videoFading,
  statusMessage,
  captionRows,
  captionAnnouncements,
  activeSpeaker,
  videoRef,
  getUserSpectrum,
  getGeminiSpectrum,
  userSampleRate = 16000,
  geminiSampleRate = 24000,
  qaMockCanvas = null,
  qaGeminiLevels = null,
  qaUserLevels = null,
  qaForceInPip = false,
  onToggleMute,
  onSwitchWindow,
  onPinFrame,
  onEnd,
  markButton,
  screenVision,
}: LiveStageProps) {
  const artboardBoxRef = useRef<HTMLDivElement | null>(null);
  const pinButtonRef = useRef<HTMLButtonElement | null>(null);
  const dockScrollRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState('');
  const [flyingPin, setFlyingPin] = useState<FlyingPinState | null>(null);
  const [justSavedSnapshot, setJustSavedSnapshot] = useState(false);
  const [showAvatars, setShowAvatars] = useState(true);
  const savedTimerRef = useRef<number>(0);
  const flyingPinTimerRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const pipOpeningRef = useRef(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [dockOverflows, setDockOverflows] = useState(false);
  const pipWindowRef = useRef<Window | null>(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (screenStream) {
      videoEl.srcObject = screenStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [screenStream, videoRef]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.clearTimeout(savedTimerRef.current);
      window.clearTimeout(flyingPinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const scrollEl = dockScrollRef.current;
    if (!scrollEl) return;
    const updateOverflow = () => {
      const remaining = scrollEl.scrollWidth - scrollEl.clientWidth - scrollEl.scrollLeft;
      setDockOverflows(scrollEl.scrollWidth > scrollEl.clientWidth + 2 && remaining > 2);
    };
    updateOverflow();
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(scrollEl);
    scrollEl.addEventListener('scroll', updateOverflow, { passive: true });
    window.addEventListener('resize', updateOverflow);
    return () => {
      observer.disconnect();
      scrollEl.removeEventListener('scroll', updateOverflow);
      window.removeEventListener('resize', updateOverflow);
    };
  }, [hasScreen, pinCount]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      // Escape belongs to an open dialog (such as the API key one) first.
      if (event.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault();
        onEnd();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onEnd]);

  const closePip = useCallback(() => {
    if (pipWindowRef.current) {
      try {
        pipWindowRef.current.close();
      } catch {
        // Ignore.
      }
      pipWindowRef.current = null;
      setPipContainer(null);
    }
  }, []);

  useEffect(() => () => closePip(), [closePip]);

  const handlePopOut = useCallback(async () => {
    if (pipOpeningRef.current) return;
    if (pipWindowRef.current) {
      closePip();
      return;
    }
    if (!window.documentPictureInPicture?.requestWindow) return;
    pipOpeningRef.current = true;
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 360,
        height: 200,
      });
      if (!mountedRef.current) {
        pipWin.close();
        return;
      }
      pipWin.document.title = t.appName;
      for (const node of document.querySelectorAll('link[rel="stylesheet"], link[rel="preconnect"], style')) {
        pipWin.document.head.appendChild(node.cloneNode(true));
      }
      pipWin.document.documentElement.classList.add('pip-doc');
      pipWin.document.body.className = 'pip-body';
      const root = pipWin.document.createElement('div');
      root.className = 'pip-root';
      pipWin.document.body.appendChild(root);
      pipWindowRef.current = pipWin;
      setPipContainer(root);
      pipWin.addEventListener('pagehide', () => {
        pipWindowRef.current = null;
        setPipContainer(null);
      });
    } catch {
      // Ignore blocked PiP.
    } finally {
      pipOpeningRef.current = false;
    }
  }, [closePip, t.appName]);

  const handlePinClick = useCallback(() => {
    const dataUrl = onPinFrame();
    if (!dataUrl) return;
    window.clearTimeout(savedTimerRef.current);
    setJustSavedSnapshot(true);
    savedTimerRef.current = window.setTimeout(() => setJustSavedSnapshot(false), 1800);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const artRect = artboardBoxRef.current?.getBoundingClientRect();
    const btnRect = pinButtonRef.current?.getBoundingClientRect();
    if (reducedMotion || !artRect || !btnRect) return;

    const startX = artRect.left + artRect.width / 2 - 32;
    const startY = artRect.top + artRect.height / 2 - 18;
    const targetX = btnRect.left + btnRect.width / 2 - 32;
    const targetY = btnRect.top + btnRect.height / 2 - 18;
    setFlyingPin({
      imageUrl: dataUrl,
      startX,
      startY,
      dx: targetX - startX,
      dy: targetY - startY,
      active: false,
    });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setFlyingPin((prev) => (prev ? { ...prev, active: true } : null));
      });
    });
    window.clearTimeout(flyingPinTimerRef.current);
    flyingPinTimerRef.current = window.setTimeout(() => setFlyingPin(null), 210);
  }, [onPinFrame]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    onSendText(text);
  };

  const inDocumentPip = Boolean(pipContainer) || qaForceInPip;
  const cropState: CropMarkState = cropFlash ? 'flash' : 'idle';
  const snapshotLabel = justSavedSnapshot
    ? t.savedToRecap(pinCount)
    : pinCount > 0
      ? t.saveSnapshotCount(pinCount)
      : t.saveSnapshot;

  return (
    <>
      <main className={stageClassName}>
        <section className="stage-column stage-live" aria-label={t.liveAria}>
          <div className="live-stage-card">
            <div className="live-stage-main">
              {hasScreen ? (
                <div className={`live-visual-row ${showAvatars ? 'live-visual-row--split-dual' : ''}`}>
                  <div className="artboard-assembly">
                    <div className="ruler-strip ruler-strip--top">
                      <RulerCanvas
                        speaker="gemini"
                        anchor="top"
                        height={24}
                        getSpectrum={getGeminiSpectrum}
                        sampleRate={geminiSampleRate}
                        qaLevels={qaGeminiLevels}
                      />
                    </div>
                    <div className="artboard-frame" ref={artboardBoxRef}>
                      <CropMarks state={cropState} />
                      <div className="live-artboard">
                        {qaMockCanvas ? (
                          <div className="artboard-media-layer">
                            <MockArtboardCanvas variant={qaMockCanvas} />
                          </div>
                        ) : (
                          <video
                            ref={videoRef}
                            className={`artboard-video ${videoFading ? 'artboard-video--fading' : ''}`}
                            autoPlay
                            playsInline
                            muted
                          />
                        )}
                        {inDocumentPip && (
                          <div className="artboard-overlay artboard-overlay--pip">
                            <p className="pip-placeholder-text">{t.pipPlaceholder}</p>
                            <button type="button" className="btn-secondary" onClick={closePip}>
                              {t.bringBack}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="ruler-strip ruler-strip--bottom">
                      <RulerCanvas
                        speaker="you"
                        anchor="bottom"
                        height={24}
                        getSpectrum={getUserSpectrum}
                        sampleRate={userSampleRate}
                        qaLevels={qaUserLevels}
                      />
                    </div>
                  </div>
                  {showAvatars && (
                    <div className="live-screen-avatars-stack">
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
                        speaking={partnerSpeaking}
                        thinking={partnerThinking}
                        hasReplay={hasPartnerReplay}
                        getVoiceLevel={getPartnerVoiceLevel}
                        onReplay={onReplayPartner}
                        onStopSpeaking={onStopPartnerSpeech}
                        variant="companion"
                      />
                      <AvatarStudio
                        t={t}
                        title={t.youAvatarTitle}
                        config={avatarConfig}
                        onConfigChange={onAvatarConfigChange}
                        enabled={userAvatarEnabled}
                        onToggleEnabled={onToggleUserAvatar}
                        variant="companion"
                        getUserVoiceLevel={getUserVoiceLevel}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="live-dual-arena">
                  {showAvatars && (
                    <div className="live-dual-avatars">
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
                        speaking={partnerSpeaking}
                        thinking={partnerThinking}
                        speechText={partnerCaption}
                        hasReplay={hasPartnerReplay}
                        getVoiceLevel={getPartnerVoiceLevel}
                        onReplay={onReplayPartner}
                        onStopSpeaking={onStopPartnerSpeech}
                        variant="hero"
                      />
                      <AvatarStudio
                        t={t}
                        title={t.youAvatarTitle}
                        config={avatarConfig}
                        onConfigChange={onAvatarConfigChange}
                        enabled={userAvatarEnabled}
                        onToggleEnabled={onToggleUserAvatar}
                        variant="hero"
                        getUserVoiceLevel={getUserVoiceLevel}
                        allowHotkeys={false}
                      />
                    </div>
                  )}
                  <div className="live-mic-rulers live-dual-rulers">
                    <RulerCanvas
                      speaker="gemini"
                      anchor="bottom"
                      height={20}
                      getSpectrum={getGeminiSpectrum}
                      sampleRate={geminiSampleRate}
                      qaLevels={qaGeminiLevels}
                    />
                    <RulerCanvas
                      speaker="you"
                      anchor="top"
                      height={20}
                      getSpectrum={getUserSpectrum}
                      sampleRate={userSampleRate}
                      qaLevels={qaUserLevels}
                    />
                  </div>
                </div>
              )}

              {hasScreen && screenVision}

              {statusMessage && (
                <div className="inline-banner inline-banner--live" role="status">
                  <span>{statusMessage}</span>
                </div>
              )}

              <RollingCaptions
                rows={captionRows}
                announcements={captionAnnouncements}
                className="live-captions"
                language={language}
                youLabel={t.you}
                geminiLabel={t.gemini}
                emptyText={t.captionsPlaceholder}
              />

              {/* Free AI text & speech-to-text chat composer */}
              <form className="chat-composer" onSubmit={handleSubmit}>
                <button
                  type="button"
                  className={`chat-mic-btn ${speechListening ? 'chat-mic-btn--listening' : ''}`}
                  aria-pressed={speechListening}
                  aria-label={speechListening ? t.micStopHint : t.micStartHint}
                  title={speechListening ? t.micStopHint : t.micStartHint}
                  onClick={onToggleMute}
                  disabled={!speechSupported}
                >
                  {speechListening ? <MicIcon size={17} /> : <MicOffIcon size={17} />}
                </button>
                <input
                  type="text"
                  className="chat-composer-input"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={speechInterim ? `${t.listening} ${speechInterim}` : t.messagePlaceholder}
                  aria-label={t.messagePlaceholder}
                  disabled={partnerThinking}
                />
                <button
                  type="submit"
                  className="btn-primary chat-send-btn"
                  disabled={partnerThinking || !draft.trim()}
                >
                  <SendIcon size={15} />
                  <span>{partnerThinking ? t.thinking : t.send}</span>
                </button>
              </form>
            </div>

            <footer className="dock-band" aria-label={t.liveAria}>
              <div className="dock-inner">
                <div ref={dockScrollRef} className="dock-scroll-group">
                  <button
                    type="button"
                    className={`dock-btn ${muted ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={muted}
                    onClick={onToggleMute}
                  >
                    <span className="dock-btn-icon">{muted ? <MicOffIcon /> : <MicIcon />}</span>
                    <span>{muted ? t.unmute : t.mute}</span>
                  </button>
                  <span className="dock-group-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className={`dock-btn ${!voiceReplyEnabled ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={voiceReplyEnabled}
                    onClick={onToggleVoiceReply}
                  >
                    <span className="dock-btn-icon">
                      {voiceReplyEnabled ? <VolumeIcon /> : <VolumeOffIcon />}
                    </span>
                    <span>{t.voiceReply}</span>
                  </button>
                  <button
                    type="button"
                    className={`dock-btn ${showAvatars ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={showAvatars}
                    onClick={() => setShowAvatars((v) => !v)}
                  >
                    <span className="dock-btn-icon">
                      <UserIcon />
                    </span>
                    <span>{showAvatars ? t.hideAvatar : t.showAvatar}</span>
                  </button>
                  <span
                    className={`dock-group-divider ${hasScreen ? '' : 'dock-group-divider--desktop'}`}
                    aria-hidden="true"
                  />
                  <button type="button" className="dock-btn dock-btn--desktop" onClick={onSwitchWindow}>
                    <span className="dock-btn-icon">
                      <SwitchWindowIcon />
                    </span>
                    <span>{hasScreen ? t.switchWindow : t.shareScreen}</span>
                  </button>
                  {hasScreen && (
                    <button
                      ref={pinButtonRef}
                      type="button"
                      className={`dock-btn ${justSavedSnapshot ? 'dock-btn--pressed' : ''}`}
                      title={t.saveSnapshotTitle}
                      aria-label={t.saveSnapshotTitle}
                      onClick={handlePinClick}
                    >
                      <span className="dock-btn-icon">
                        {justSavedSnapshot ? <CheckIcon /> : <PinIcon />}
                      </span>
                      <span>{snapshotLabel}</span>
                    </button>
                  )}
                  {markButton}
                  <button
                    type="button"
                    className={`dock-btn dock-btn--desktop ${inDocumentPip ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={inDocumentPip}
                    onClick={handlePopOut}
                  >
                    <span className="dock-btn-icon">
                      <PopOutIcon />
                    </span>
                    <span>{t.popOut}</span>
                  </button>
                </div>
                <div className={`dock-end-group ${dockOverflows ? 'dock-end-group--fade' : ''}`}>
                  <span className="dock-divider" aria-hidden="true" />
                  <button type="button" className="btn-primary dock-end-btn" onClick={onEnd}>
                    {t.end}
                  </button>
                </div>
              </div>
            </footer>
          </div>
        </section>
      </main>

      {flyingPin && (
        <img
          src={flyingPin.imageUrl}
          alt=""
          aria-hidden="true"
          className={`flying-pin ${flyingPin.active ? 'flying-pin--land' : ''}`}
          style={{
            left: `${flyingPin.startX}px`,
            top: `${flyingPin.startY}px`,
            transform: flyingPin.active
              ? `translate(${flyingPin.dx}px, ${flyingPin.dy}px) scale(0.45)`
              : 'translate(0, 0) scale(1)',
          }}
        />
      )}

      {pipContainer &&
        createPortal(
          <PipHud
            t={t}
            language={language}
            activeSpeaker={activeSpeaker}
            elapsedSec={elapsedSec}
            rows={captionRows}
            announcements={captionAnnouncements}
            muted={muted}
            hasScreen={hasScreen}
            onToggleMute={onToggleMute}
            onPinFrame={handlePinClick}
            onEnd={() => {
              closePip();
              onEnd();
            }}
            getActiveSpectrum={activeSpeaker === 'you' ? getUserSpectrum : getGeminiSpectrum}
            activeSampleRate={activeSpeaker === 'you' ? userSampleRate : geminiSampleRate}
          />,
          pipContainer,
        )}
    </>
  );
}
