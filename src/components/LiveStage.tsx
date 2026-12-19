/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Live stage ("Over the shoulder"): 16:9 artboard with top/bottom ruler frame,
// outside crop marks that flash on actual frame send, reserved grounded sources row,
// 3-row rolling captions, floating Document PiP / Video PiP fallback, and grouped controls dock.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CaptionAnnouncement, CaptionRow } from '../lib/captions.js';
import { sanitizeHttpUrl, type GroundingSource } from '../lib/grounding.js';
import { formatMessage, getTranslations } from '../lib/i18n.js';
import type { LanguageCode } from '../lib/languages.js';
import { CropMarks, type CropMarkState } from './CropMarks.tsx';
import {
  CheckIcon,
  MicIcon,
  MicOffIcon,
  PinIcon,
  PopOutIcon,
  SwitchWindowIcon,
} from './Icons.tsx';
import { MockArtboardCanvas, type MockCanvasVariant } from './MockArtboardCanvas.tsx';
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
  stageClassName: string;
  screenStream: MediaStream | null;
  hasScreen: boolean;
  muted: boolean;
  elapsedSec: number;
  pinCount: number;
  cropFlash: boolean;
  videoFading: boolean;
  connectionLost: boolean;
  liveKeyError: boolean;
  connectionMessage: string | null;
  isAiStudioHost: boolean;
  latestSources: GroundingSource[];
  captionRows: CaptionRow[];
  captionAnnouncements: CaptionAnnouncement[];
  activeSpeaker: 'gemini' | 'you' | 'quiet';
  language?: LanguageCode;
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
  onChangeApiKey: () => void;
  onReconnect: () => void;
  onEnd: () => void;
}

interface DocumentPipWindow extends Window {
  document: Document;
}

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<DocumentPipWindow>;
  window?: DocumentPipWindow | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export function LiveStage({
  stageClassName,
  screenStream,
  hasScreen,
  muted,
  elapsedSec,
  pinCount,
  cropFlash,
  videoFading,
  connectionLost,
  liveKeyError,
  connectionMessage,
  isAiStudioHost,
  latestSources,
  captionRows,
  captionAnnouncements,
  activeSpeaker,
  language,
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
  onChangeApiKey,
  onReconnect,
  onEnd,
}: LiveStageProps) {
  const t = getTranslations(language);
  const tRef = useRef(t);
  tRef.current = t;
  const artboardBoxRef = useRef<HTMLDivElement | null>(null);
  const pinButtonRef = useRef<HTMLButtonElement | null>(null);
  const dockScrollRef = useRef<HTMLDivElement | null>(null);

  const [flyingPin, setFlyingPin] = useState<FlyingPinState | null>(null);
  const [justSavedSnapshot, setJustSavedSnapshot] = useState(false);
  const savedTimerRef = useRef<number>(0);
  const flyingPinTimerRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const pipOpeningRef = useRef(false);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const [dockOverflows, setDockOverflows] = useState(false);
  const pipWindowRef = useRef<DocumentPipWindow | null>(null);

  // Video PiP fallback refs
  const [videoPipActive, setVideoPipActive] = useState(false);
  const videoPipCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoPipElRef = useRef<HTMLVideoElement | null>(null);
  const videoPipStreamRef = useRef<MediaStream | null>(null);
  const videoPipTimerRef = useRef<number>(0);
  const videoPipLeaveHandlerRef = useRef<(() => void) | null>(null);

  // Latest state refs for the Video PiP canvas draw loop
  const latestRowsRef = useRef(captionRows);
  latestRowsRef.current = captionRows;
  const hasScreenRef = useRef(hasScreen);
  hasScreenRef.current = hasScreen;

  // Bind MediaStream to live video element whenever stream changes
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

  // Show the mobile dock scroll-fade gradient ONLY when secondary controls actually overflow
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

  // Keyboard shortcuts: M to mute, Esc to end session (no confirmation modal)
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

      if ((event.key === 'm' || event.key === 'M') && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (event.repeat) return;
        event.preventDefault();
        onToggleMute();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onEnd();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onToggleMute, onEnd]);

  const cleanupVideoPip = useCallback(() => {
    if (videoPipTimerRef.current) {
      window.clearInterval(videoPipTimerRef.current);
      videoPipTimerRef.current = 0;
    }
    if (videoPipElRef.current && videoPipLeaveHandlerRef.current) {
      videoPipElRef.current.removeEventListener('leavepictureinpicture', videoPipLeaveHandlerRef.current);
      videoPipLeaveHandlerRef.current = null;
    }
    if (videoPipStreamRef.current) {
      for (const track of videoPipStreamRef.current.getTracks()) {
        track.stop();
      }
      videoPipStreamRef.current = null;
    }
    if (videoPipElRef.current) {
      videoPipElRef.current.srcObject = null;
    }
    setVideoPipActive(false);
  }, []);

  const closePip = useCallback(() => {
    if (pipWindowRef.current) {
      try {
        pipWindowRef.current.close();
      } catch {
        // Ignore already closed PiP window.
      }
      pipWindowRef.current = null;
      setPipContainer(null);
    }

    if (document.pictureInPictureElement && document.pictureInPictureElement === videoPipElRef.current) {
      void document.exitPictureInPicture().catch(() => {});
    }
    cleanupVideoPip();
  }, [cleanupVideoPip]);

  // Clean up any open PiP window or capture stream when leaving the Live stage
  useEffect(() => {
    return () => {
      closePip();
    };
  }, [closePip]);

  const startVideoPipFallback = useCallback(async () => {
    const canvas = videoPipCanvasRef.current;
    const pipVideo = videoPipElRef.current;
    if (!canvas || !pipVideo || typeof canvas.captureStream !== 'function') return;

    cleanupVideoPip();
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastContentDraw = 0;

    const renderPipFrame = (now: number) => {
      if (now - lastContentDraw >= 500 || lastContentDraw === 0) {
        lastContentDraw = now;
        ctx.fillStyle = '#0A2A1B';
        ctx.fillRect(0, 0, 640, 248);

        const srcVideo = videoRef.current;
        if (hasScreenRef.current && srcVideo && srcVideo.readyState >= 2 && srcVideo.videoWidth > 0) {
          const vw = srcVideo.videoWidth;
          const vh = srcVideo.videoHeight;
          const scale = Math.min(640 / vw, 248 / vh);
          const dw = vw * scale;
          const dh = vh * scale;
          const dx = (640 - dw) / 2;
          const dy = (248 - dh) / 2;
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, 640, 248);
          ctx.drawImage(srcVideo, dx, dy, dw, dh);
        }
      }

      // 4px reactive ruler line at top edge of caption band (y = 248)
      ctx.fillStyle = '#194832';
      ctx.fillRect(0, 248, 640, 4);
      const gBins = getGeminiSpectrum ? getGeminiSpectrum() : null;
      if (gBins && gBins.length > 0) {
        let sum = 0;
        for (let i = 0; i < Math.min(32, gBins.length); i++) sum += gBins[i];
        const norm = Math.min(1, sum / (32 * 180));
        if (norm > 0.04) {
          const activeW = Math.round(640 * norm);
          ctx.fillStyle = '#F8D514';
          ctx.fillRect((640 - activeW) / 2, 248, activeW, 4);
        }
      }

      // Bottom 108px: deep stage band holding 3 caption rows
      ctx.fillStyle = '#071F14';
      ctx.fillRect(0, 252, 640, 108);

      const visible = latestRowsRef.current.slice(-3);
      const labels = tRef.current;
      if (visible.length === 0) {
        ctx.fillStyle = 'rgba(255, 238, 204, 0.52)';
        ctx.font = '500 18px Geist, sans-serif';
        ctx.fillText(labels.captionsEmpty, 20, 290);
      } else {
        visible.forEach((row, idx) => {
          const y = 282 + idx * 30;
          const label = row.speaker === 'gemini' ? labels.speakerGemini : labels.speakerYou;
          ctx.fillStyle = row.speaker === 'gemini' ? '#F8D514' : '#FFEECC';
          ctx.font = '600 14px Geist, sans-serif';
          ctx.fillText(label, 18, y);

          ctx.fillStyle = visible.length === 3 && idx === 0 ? 'rgba(255, 238, 204, 0.68)' : '#FFEECC';
          ctx.font = '500 18px Geist, sans-serif';
          let text = row.text;
          while (text.length > 4 && ctx.measureText(text).width > 520) {
            text = text.slice(1);
          }
          ctx.fillText(text, 92, y);
        });
      }
    };

    renderPipFrame(0);
    videoPipTimerRef.current = window.setInterval(() => {
      renderPipFrame(performance.now());
    }, 33);

    try {
      const stream = canvas.captureStream(30);
      videoPipStreamRef.current = stream;
      pipVideo.srcObject = stream;
      await pipVideo.play();
      if (!mountedRef.current) {
        cleanupVideoPip();
        return;
      }
      if (typeof pipVideo.requestPictureInPicture === 'function') {
        await pipVideo.requestPictureInPicture();
        if (!mountedRef.current) {
          if (document.pictureInPictureElement === pipVideo) {
            void document.exitPictureInPicture().catch(() => {});
          }
          cleanupVideoPip();
          return;
        }
        setVideoPipActive(true);
        const onLeave = () => {
          cleanupVideoPip();
        };
        videoPipLeaveHandlerRef.current = onLeave;
        pipVideo.addEventListener('leavepictureinpicture', onLeave, { once: true });
      } else {
        cleanupVideoPip();
      }
    } catch {
      cleanupVideoPip();
    }
  }, [cleanupVideoPip, videoRef, getGeminiSpectrum]);

  const handlePopOut = useCallback(async () => {
    if (pipOpeningRef.current) return;
    if (pipWindowRef.current || videoPipActive) {
      closePip();
      return;
    }

    pipOpeningRef.current = true;
    try {
      if (window.documentPictureInPicture?.requestWindow) {
        try {
          const pipWin = await window.documentPictureInPicture.requestWindow({
            width: 360,
            height: 200,
          });
          if (!mountedRef.current) {
            try {
              pipWin.close();
            } catch {
              // Ignore.
            }
            return;
          }

          pipWin.document.title = tRef.current.appName;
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
          return;
        } catch {
          // Fall through to Video PiP fallback when Document PiP is unavailable or blocked.
        }
      }

      if (mountedRef.current) {
        await startVideoPipFallback();
      }
    } finally {
      pipOpeningRef.current = false;
    }
  }, [closePip, startVideoPipFallback, videoPipActive]);

  const handlePinClick = useCallback(() => {
    const dataUrl = onPinFrame();
    if (!dataUrl) return;

    window.clearTimeout(savedTimerRef.current);
    setJustSavedSnapshot(true);
    savedTimerRef.current = window.setTimeout(() => {
      setJustSavedSnapshot(false);
    }, 1800);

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
    flyingPinTimerRef.current = window.setTimeout(() => {
      setFlyingPin(null);
    }, 210);
  }, [onPinFrame]);

  const inDocumentPip = Boolean(pipContainer) || qaForceInPip;
  const hasLiveError = connectionLost || liveKeyError;
  const cropState: CropMarkState = !hasLiveError && cropFlash ? 'flash' : 'idle';

  const visibleSources = latestSources
    .map((src) => ({ ...src, safeUri: sanitizeHttpUrl(src.uri) }))
    .filter((src): src is GroundingSource & { safeUri: string } => Boolean(src.safeUri))
    .slice(0, 3);

  const getActiveSpectrumForPip = activeSpeaker === 'you' ? getUserSpectrum : getGeminiSpectrum;
  const activeSampleRateForPip = activeSpeaker === 'you' ? userSampleRate : geminiSampleRate;

  const snapshotLabel = justSavedSnapshot
    ? formatMessage(t.savedToRecapCount, { count: pinCount })
    : pinCount > 0
      ? formatMessage(t.saveSnapshotCount, { count: pinCount })
      : t.saveSnapshot;

  return (
    <>
      <main className={stageClassName}>
        <section className="stage-column stage-live" aria-label={t.liveRegionLabel}>
          <div className="live-stage-card">
            <div className="live-stage-main">
              {hasScreen ? (
                <div className="artboard-assembly">
                  <div className="ruler-strip ruler-strip--top" aria-hidden={hasLiveError || undefined}>
                    {!hasLiveError && (
                      <RulerCanvas
                        speaker="gemini"
                        anchor="top"
                        height={28}
                        getSpectrum={getGeminiSpectrum}
                        sampleRate={geminiSampleRate}
                        qaLevels={qaGeminiLevels}
                      />
                    )}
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

                  <div className="ruler-strip ruler-strip--bottom" aria-hidden={hasLiveError || undefined}>
                    {!hasLiveError && (
                      <RulerCanvas
                        speaker="you"
                        anchor="bottom"
                        height={28}
                        getSpectrum={getUserSpectrum}
                        sampleRate={userSampleRate}
                        qaLevels={qaUserLevels}
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="artboard-assembly artboard-assembly--mic-only">
                  <div className="artboard-frame" ref={artboardBoxRef}>
                    <CropMarks state="idle" />
                    <div className="mic-only-mat" aria-label={hasLiveError ? t.sessionDisconnected : t.voiceActivityMeter}>
                      {hasLiveError ? (
                        <p className="mic-only-disconnected">{t.audioPausedDisconnected}</p>
                      ) : (
                        <>
                          <div className="mic-only-half mic-only-half--top">
                            <RulerCanvas
                              speaker="gemini"
                              anchor="bottom"
                              height={56}
                              getSpectrum={getGeminiSpectrum}
                              sampleRate={geminiSampleRate}
                              qaLevels={qaGeminiLevels}
                            />
                          </div>
                          <div className="mic-only-centerline" />
                          <div className="mic-only-half mic-only-half--bottom">
                            <RulerCanvas
                              speaker="you"
                              anchor="top"
                              height={56}
                              getSpectrum={getUserSpectrum}
                              sampleRate={userSampleRate}
                              qaLevels={qaUserLevels}
                            />
                          </div>
                        </>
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
                </div>
              )}

              {/* Always reserve the Sources row so the artboard never jumps when sources appear or clear */}
              <div
                className={`sources-line ${visibleSources.length === 0 ? 'sources-line--empty' : ''}`}
                aria-label={visibleSources.length > 0 ? t.groundedSourcesLabel : undefined}
                aria-hidden={visibleSources.length === 0 || undefined}
              >
                {visibleSources.length > 0 && (
                  <>
                    <span className="sources-line-label">{t.sourcesLabel}</span>
                    {visibleSources.map((src) => (
                      <React.Fragment key={src.safeUri}>
                        <span className="sources-line-dot" aria-hidden="true">
                          ·
                        </span>
                        <a
                          href={src.safeUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="sources-line-link"
                          title={src.query || src.title}
                        >
                          {src.domain}
                        </a>
                      </React.Fragment>
                    ))}
                  </>
                )}
              </div>

              {(connectionLost || liveKeyError) && (
                <div className="inline-banner inline-banner--live" role="alert">
                  <span>{connectionMessage || t.connectionLostDefault}</span>
                  <div className="inline-banner-actions">
                    {liveKeyError && isAiStudioHost && (
                      <button
                        type="button"
                        className="btn-secondary btn-compact"
                        onClick={onChangeApiKey}
                      >
                        {t.changeApiKey}
                      </button>
                    )}
                    <button type="button" className="btn-secondary btn-compact" onClick={onReconnect}>
                      {t.reconnect}
                    </button>
                  </div>
                </div>
              )}

              <RollingCaptions
                rows={captionRows}
                announcements={captionAnnouncements}
                className="live-captions"
                language={language}
              />
            </div>

            <footer className="dock-band" aria-label={t.sessionControlsLabel}>
              <div className="dock-inner">
                <div ref={dockScrollRef} className="dock-scroll-group">
                  {/* Group 1: Audio */}
                  <button
                    type="button"
                    className={`dock-btn ${muted ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={muted}
                    onClick={onToggleMute}
                  >
                    <span className="dock-btn-icon">{muted ? <MicOffIcon /> : <MicIcon />}</span>
                    <span>{muted ? t.unmute : t.mute}</span>
                  </button>

                  <span
                    className={`dock-group-divider ${hasScreen ? '' : 'dock-group-divider--desktop'}`}
                    aria-hidden="true"
                  />

                  {/* Group 2: Screen & snapshots */}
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
                      aria-label={t.saveSnapshotAria}
                      onClick={handlePinClick}
                    >
                      <span className="dock-btn-icon">
                        {justSavedSnapshot ? <CheckIcon /> : <PinIcon />}
                      </span>
                      <span>{snapshotLabel}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className={`dock-btn dock-btn--desktop ${inDocumentPip || videoPipActive ? 'dock-btn--pressed' : ''}`}
                    aria-pressed={inDocumentPip || videoPipActive}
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
                    {t.endSession}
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

      {/* Hidden Video PiP fallback pipeline (activated only when Document PiP is unavailable) */}
      <canvas ref={videoPipCanvasRef} className="sr-only-media" aria-hidden="true" />
      <video ref={videoPipElRef} className="sr-only-media" muted playsInline aria-hidden="true" />

      {pipContainer &&
        createPortal(
          <PipHud
            activeSpeaker={activeSpeaker}
            elapsedSec={elapsedSec}
            rows={captionRows}
            announcements={captionAnnouncements}
            muted={muted}
            hasScreen={hasScreen}
            hasLiveError={hasLiveError}
            language={language}
            onToggleMute={onToggleMute}
            onPinFrame={handlePinClick}
            onReconnect={onReconnect}
            onEnd={() => {
              closePip();
              onEnd();
            }}
            getActiveSpectrum={getActiveSpectrumForPip}
            activeSampleRate={activeSampleRateForPip}
          />,
          pipContainer
        )}
    </>
  );
}
