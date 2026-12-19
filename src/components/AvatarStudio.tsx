/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Interactive Mesh Avatar viewport (Miko sample or custom .mavatar) with local MediaPipe
// webcam face/body tracking, expressions (1-8), lighting effects + draggable sun handle,
// chroma backgrounds, and lip-sync driven by microphone test or live Gemini audio spectrum.

import {
  colorHex,
  DEFAULT_LIGHTING,
  LIVE_EXPRESSIONS,
  loadMeshAvatar,
  type LightingSettings,
  type LiveExpression,
  type MeshAvatar,
} from 'mesh-avatar';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  AvatarMicCapture,
  CameraCapture,
  runAvatarLoop,
  type BackgroundTracking,
  type CameraState,
  type MicTestState,
} from '../avatar/media.ts';
import { resolveAvatarBgColor, spectrumRmsLevel } from '../avatar/settings.ts';
import { FacePose, type TrackingOptions } from '../avatar/tracking.ts';
import type { TranslationCatalog } from '../lib/avatarI18n.ts';
import { CropMarks } from './CropMarks.tsx';
import {
  CalibrateIcon,
  CameraIcon,
  CameraOffIcon,
  EyeIcon,
  EyeOffIcon,
  MicIcon,
  MicOffIcon,
  SlidersIcon,
  SunIcon,
  UploadIcon,
} from './Icons.tsx';

import type { InochiTrackingFrame } from './Inochi2DCanvas.tsx';
import {
  AKA_MODEL_URL,
  AKA_MOTION_URL,
  LEAFBOY_MODEL_URL,
  MALE_MODEL_URL,
  MIDORI_MODEL_URL,
  PARTNER_CLASSIC_URL,
} from './PartnerAvatar.tsx';

// three.js + @pixiv/three-vrm and the Inochi2D WASM runtime are heavy and only needed
// when the user actually picks one of those avatar kinds, so they load on demand.
const VrmCanvas = React.lazy(() =>
  import('./VrmCanvas.tsx').then((module) => ({ default: module.VrmCanvas })),
);
const Inochi2DCanvas = React.lazy(() =>
  import('./Inochi2DCanvas.tsx').then((module) => ({ default: module.Inochi2DCanvas })),
);

const INOCHI_SOURCE_URL = 'https://github.com/Inochi2D/example-models';
const OSA_SOURCE_URL = 'https://www.opensourceavatars.com/';
const VROID_SAMPLES_URL = 'https://github.com/madjin/vrm-samples';
const WORKER_URL = '/mediapipe/tracking-worker.js';
const MIKO_TERMS_URL = 'https://miko.aituberonair.com/#terms';
const MAX_AVATAR_BYTES = 128 * 1024 * 1024;

export type AvatarSource =
  | { kind: 'sample' }
  | { kind: 'aka' }
  | { kind: 'midori' }
  | { kind: 'leafboy' }
  | { kind: 'male' }
  | { kind: 'file'; file: File; format: 'mavatar' | 'inx' | 'vrm' };

export interface AvatarStudioConfig {
  source: AvatarSource;
  lighting: LightingSettings;
  background: string;
  fit: 'contain' | 'cover';
  expression: LiveExpression;
  trackingOptions: TrackingOptions;
}

export interface AvatarStudioProps {
  t: TranslationCatalog;
  config: AvatarStudioConfig;
  onConfigChange: (patch: Partial<AvatarStudioConfig>) => void;
  variant?: 'studio' | 'companion' | 'hero';
  getLiveVoiceSpectrum?: () => Uint8Array | null;
  liveVoiceActive?: boolean;
  allowHotkeys?: boolean;
  title?: string;
  hideCredit?: boolean;
  enabled?: boolean;
  onToggleEnabled?: () => void;
}

function LightHandle({
  value,
  onChange,
  label,
  hint,
}: {
  value: LightingSettings;
  onChange: (next: LightingSettings) => void;
  label: string;
  hint: string;
}) {
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const [area, setArea] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const parent = handleRef.current?.parentElement;
    const canvas = parent?.querySelector('canvas');
    if (!parent || !canvas) return;
    const update = () => {
      setArea({
        left: canvas.offsetLeft,
        top: canvas.offsetTop,
        width: canvas.clientWidth,
        height: canvas.clientHeight,
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    observer.observe(parent);
    update();
    return () => observer.disconnect();
  }, []);

  const updatePos = (e: PointerEvent<HTMLButtonElement>) => {
    const canvas = e.currentTarget.parentElement?.querySelector('canvas');
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;
    onChange({
      ...value,
      x: Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height)),
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = offsets[e.key];
    if (!delta) return;
    e.preventDefault();
    onChange({
      ...value,
      x: Math.max(0, Math.min(1, value.x + delta[0])),
      y: Math.max(0, Math.min(1, value.y + delta[1])),
    });
  };

  return (
    <button
      ref={handleRef}
      type="button"
      className="avatar-light-handle"
      aria-label={label}
      title={hint}
      disabled={!value.enabled}
      style={{
        left: area ? `${area.left + value.x * area.width}px` : `${value.x * 100}%`,
        top: area ? `${area.top + value.y * area.height}px` : `${value.y * 100}%`,
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        updatePos(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) updatePos(e);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onKeyDown={onKeyDown}
    >
      <SunIcon size={14} />
    </button>
  );
}

export function AvatarStudio({
  t,
  config,
  onConfigChange,
  variant = 'studio',
  getLiveVoiceSpectrum,
  liveVoiceActive = false,
  allowHotkeys = true,
  title,
  hideCredit = false,
  enabled = true,
  onToggleEnabled,
}: AvatarStudioProps) {
  const { source, lighting, background, fit, expression, trackingOptions } = config;
  const goodSourceRef = useRef<AvatarSource>(source);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const avatarRef = useRef<MeshAvatar | null>(null);
  const loopRef = useRef<ReturnType<typeof runAvatarLoop> | null>(null);
  const cameraRef = useRef<CameraCapture | null>(null);
  const micRef = useRef<AvatarMicCapture | null>(null);
  const poseRef = useRef(new FacePose());

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notice, setNotice] = useState<'avatarLoadError' | 'avatarTooLarge' | null>(null);
  const [dragging, setDragging] = useState(false);

  const [cameraState, setCameraState] = useState<CameraState>('stopped');
  const [tracking, setTracking] = useState(false);
  const [calibrated, setCalibrated] = useState(false);
  const [showCameraPreview, setShowCameraPreview] = useState(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraId, setCameraId] = useState('');
  const [backgroundStatus, setBackgroundStatus] = useState<BackgroundTracking>(null);

  const [micState, setMicState] = useState<MicTestState>('off');
  const [micGain, setMicGain] = useState(1.2);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'camera' | 'lighting' | 'scene'>('camera');

  const controlsRef = useRef({
    trackingOptions,
    micGain,
    micState,
    getLiveVoiceSpectrum,
    liveVoiceActive,
  });
  controlsRef.current = {
    trackingOptions,
    micGain,
    micState,
    getLiveVoiceSpectrum,
    liveVoiceActive,
  };

  const lightRef = useRef(lighting);
  lightRef.current = lighting;
  const expressionRef = useRef(expression);
  expressionRef.current = expression;
  const lastInochiTrackingRef = useRef(false);
  const isInochi =
    source.kind === 'aka' ||
    source.kind === 'midori' ||
    (source.kind === 'file' && source.format === 'inx');
  const isVrm =
    source.kind === 'leafboy' ||
    source.kind === 'male' ||
    (source.kind === 'file' && source.format === 'vrm');
  const isMeshAvatar = !isInochi && !isVrm;

  // Manage object URL when user uploads a custom .inx or .vrm file
  const customObjectUrl = useMemo(() => {
    if (source.kind === 'file' && (source.format === 'inx' || source.format === 'vrm')) {
      return URL.createObjectURL(source.file);
    }
    return null;
  }, [source]);

  useEffect(() => {
    return () => {
      if (customObjectUrl) URL.revokeObjectURL(customObjectUrl);
    };
  }, [customObjectUrl]);

  const refreshDevices = useCallback(() => {
    void navigator.mediaDevices?.enumerateDevices?.().then(setDevices).catch(() => undefined);
  }, []);

  // Initialize camera capture & mic test capture
  useEffect(() => {
    if (!enabled) {
      setCameraState('stopped');
      setTracking(false);
      setMicState('off');
      return;
    }
    const videoEl = videoRef.current;
    if (!videoEl) return;

    const capture = new CameraCapture(
      videoEl,
      (result, now) => poseRef.current.update(result, now),
      (state) => {
        setCameraState(state);
        if (state !== 'running') setTracking(false);
      },
      WORKER_URL
    );
    const mic = new AvatarMicCapture(setMicState);
    cameraRef.current = capture;
    micRef.current = mic;

    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);

    const stopAll = () => {
      capture.stop();
      mic.stop();
      poseRef.current.reset();
    };
    window.addEventListener('pagehide', stopAll);
    return () => {
      stopAll();
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
      window.removeEventListener('pagehide', stopAll);
    };
  }, [enabled, refreshDevices]);

  // Keep body tracking flag synced with MediaPipe worker
  useEffect(() => {
    cameraRef.current?.setBodyTracking(Boolean(trackingOptions.bodyTracking));
  }, [trackingOptions.bodyTracking]);

  // Monitor hidden-tab tracking health
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = performance.now();
      setBackgroundStatus(
        cameraRef.current?.backgroundStatus(document.visibilityState === 'hidden', now) ?? null
      );
    }, 600);
    return () => window.clearInterval(timer);
  }, []);

  // Load Miko sample or uploaded .mavatar archive into WebGL canvas (skip for Inochi2D / VRM)
  useEffect(() => {
    if (!enabled || !isMeshAvatar) {
      loopRef.current?.stop();
      loopRef.current = null;
      avatarRef.current?.destroy();
      avatarRef.current = null;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let instance: MeshAvatar | undefined;
    setLoadState('loading');

    const target = source.kind === 'sample' ? PARTNER_CLASSIC_URL : (source as { kind: 'file'; file: File }).file;
    void loadMeshAvatar(canvas, target, {
      manual: true,
      fit,
      preserveMouthForm: true,
    })
      .then((value) => {
        if (cancelled) {
          value.destroy();
          return;
        }
        instance = value;
        avatarRef.current = value;
        goodSourceRef.current = source;
        value.setLighting(lightRef.current);
        value.setExpression(expressionRef.current);

        let lastSpeaking = false;
        let lastTracking = false;

        loopRef.current = runAvatarLoop(value, canvas, (now, dt) => {
          const ctrl = controlsRef.current;
          const sampled = poseRef.current.sample(now, dt, ctrl.trackingOptions);
          if (sampled.tracking !== lastTracking) {
            lastTracking = sampled.tracking;
            setTracking(sampled.tracking);
          }

          value.setAutoIdle(!sampled.tracking);
          value.setAutoMotion(!sampled.tracking);
          value.setParameters(sampled.params, sampled.weight, sampled.parameterWeights);

          let level = 0;
          let speaking = false;

          if (ctrl.getLiveVoiceSpectrum) {
            const bins = ctrl.getLiveVoiceSpectrum();
            level = spectrumRmsLevel(bins, 1.8);
            speaking = Boolean(ctrl.liveVoiceActive) || level > 0.06;
          } else if (ctrl.micState === 'on') {
            const v = micRef.current?.sample(ctrl.micGain, now);
            level = v?.level ?? 0;
            speaking = Boolean(v?.speaking);
          }

          if (speaking !== lastSpeaking) {
            lastSpeaking = speaking;
            value.setSpeaking(speaking);
          }
          value.setVoiceLevel(level);
        });

        setLoadState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('Could not load mesh avatar:', error);
        setNotice('avatarLoadError');
        if (source.kind !== 'sample') {
          onConfigChange({
            source:
              goodSourceRef.current.kind === 'file' && goodSourceRef.current.format === 'mavatar'
                ? goodSourceRef.current
                : { kind: 'sample' },
          });
        } else {
          setLoadState('error');
        }
      });

    return () => {
      cancelled = true;
      loopRef.current?.stop();
      loopRef.current = null;
      instance?.destroy();
      avatarRef.current = null;
    };
  }, [enabled, isMeshAvatar, source, fit, onConfigChange]);

  const getInochiTrackingFrame = useCallback((now: number, dt: number): InochiTrackingFrame => {
    const ctrl = controlsRef.current;
    const sampled = poseRef.current.sample(now, dt, ctrl.trackingOptions);
    if (sampled.tracking !== lastInochiTrackingRef.current) {
      lastInochiTrackingRef.current = sampled.tracking;
      setTracking(sampled.tracking);
    }

    let level = 0;
    let speaking = false;
    if (ctrl.getLiveVoiceSpectrum) {
      const bins = ctrl.getLiveVoiceSpectrum();
      level = spectrumRmsLevel(bins, 1.8);
      speaking = Boolean(ctrl.liveVoiceActive) || level > 0.06;
    } else if (ctrl.micState === 'on') {
      const v = micRef.current?.sample(ctrl.micGain, now);
      level = v?.level ?? 0;
      speaking = Boolean(v?.speaking);
    }

    const p = sampled.params;
    return {
      tracking: sampled.tracking,
      headYaw: (p.angleX ?? 0) / 25,
      headPitch: (p.angleY ?? 0) / 25,
      headRoll: (p.angleZ ?? 0) / 25,
      bodyYaw: (p.bodyAngleX ?? 0) / 12,
      bodyRoll: (p.bodyAngleZ ?? 0) / 12,
      eyeLeftBlink: 1 - (p.eyeLOpen ?? 1),
      eyeRightBlink: 1 - (p.eyeROpen ?? 1),
      gazeX: p.gazeX ?? 0,
      voiceLevel: level,
      speaking,
    };
  }, []);

  // Apply lighting live
  useEffect(() => {
    avatarRef.current?.setLighting(lighting);
  }, [lighting]);

  // Apply expression live
  useEffect(() => {
    avatarRef.current?.setExpression(expression);
  }, [expression]);

  // Expression hotkeys 1-8
  useEffect(() => {
    if (!allowHotkeys) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!/^[1-8]$/.test(event.key)) return;
      const next = LIVE_EXPRESSIONS[Number(event.key) - 1];
      if (next) {
        event.preventDefault();
        onConfigChange({ expression: next });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [allowHotkeys, onConfigChange]);

  const openFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      setNotice('avatarTooLarge');
      return;
    }
    const lower = file.name.toLowerCase();
    const format: 'inx' | 'mavatar' | 'vrm' = lower.endsWith('.inx')
      ? 'inx'
      : lower.endsWith('.vrm')
        ? 'vrm'
        : 'mavatar';
    setNotice(null);
    onConfigChange({ source: { kind: 'file', file, format } });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    openFile(file);
  };

  const cameraActive = cameraState === 'starting' || cameraState === 'running';
  const cameraStatusKey: keyof TranslationCatalog['cameraStates'] =
    cameraState === 'running' ? (tracking ? 'tracking' : 'running') : cameraState;

  const toggleCamera = () => {
    setCalibrated(false);
    poseRef.current.reset();
    if (cameraActive) {
      cameraRef.current?.stop();
    } else {
      void cameraRef.current?.start(cameraId).then(refreshDevices);
    }
  };

  const handleCalibrate = () => {
    if (poseRef.current.calibrate(performance.now())) {
      setCalibrated(true);
    }
  };

  const toggleMicTest = () => {
    if (micState === 'on' || micState === 'starting') {
      micRef.current?.stop();
    } else {
      void micRef.current?.start();
    }
  };

  const bgCss = resolveAvatarBgColor(background);
  const stageStyle: React.CSSProperties =
    background === 'transparent'
      ? { backgroundColor: 'transparent' }
      : { backgroundColor: bgCss, backgroundImage: 'none' };

  const isCompact = variant === 'companion';
  const sourceLabel =
    source.kind === 'sample'
      ? t.avatarSample
      : source.kind === 'aka'
        ? t.partnerAka
        : source.kind === 'midori'
          ? t.partnerMidori
          : source.kind === 'leafboy'
            ? t.partnerLeafBoy
            : source.kind === 'male'
              ? t.partnerMale
              : source.file.name;

  const inochiModelUrl =
    source.kind === 'aka'
      ? AKA_MODEL_URL
      : source.kind === 'midori'
        ? MIDORI_MODEL_URL
        : customObjectUrl ?? AKA_MODEL_URL;
  const inochiMotionUrl = source.kind === 'aka' ? AKA_MOTION_URL : undefined;
  const vrmModelUrl =
    source.kind === 'leafboy'
      ? LEAFBOY_MODEL_URL
      : source.kind === 'male'
        ? MALE_MODEL_URL
        : customObjectUrl ?? MALE_MODEL_URL;

  return (
    <div
      className={`avatar-studio avatar-studio--${variant} ${!enabled ? 'avatar-studio--off' : ''}`}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {title && (
        <div className="avatar-role-header">
          <span className="avatar-role-title">{title}</span>
          <span className={`avatar-role-status ${enabled && tracking ? 'avatar-role-status--active' : ''}`}>
            {enabled ? t.cameraStates[cameraStatusKey] : t.avatarOffLabel}
          </span>
        </div>
      )}

      {enabled ? (
        /* Avatar viewport frame */
        <div className="avatar-frame-wrap">
          <CropMarks state={tracking ? 'flash' : 'idle'} />
          <div
            ref={stageRef}
            className={`avatar-viewport ${background === 'transparent' ? 'avatar-viewport--checker' : ''}`}
            style={stageStyle}
          >
            {isInochi ? (
              <React.Suspense fallback={null}>
                <Inochi2DCanvas
                  modelUrl={inochiModelUrl}
                  motionUrl={inochiMotionUrl}
                  expression={expression}
                  speaking={Boolean(liveVoiceActive)}
                  thinking={false}
                  getTrackingFrame={getInochiTrackingFrame}
                  ariaLabel={sourceLabel}
                  cameraScale={isCompact ? 0.25 : 0.32}
                  onStateChange={setLoadState}
                />
              </React.Suspense>
            ) : isVrm ? (
              <React.Suspense fallback={null}>
                <VrmCanvas
                  modelUrl={vrmModelUrl}
                  expression={expression}
                  speaking={Boolean(liveVoiceActive)}
                  thinking={false}
                  getTrackingFrame={getInochiTrackingFrame}
                  ariaLabel={sourceLabel}
                  onStateChange={setLoadState}
                />
              </React.Suspense>
            ) : (
              <canvas
                ref={canvasRef}
                className="avatar-canvas"
                aria-label={sourceLabel}
              />
            )}

            {loadState === 'loading' && (
              <div className="avatar-loading-overlay">
                <span>{t.avatarLoading}</span>
              </div>
            )}

            {loadState === 'error' && (
              <div className="avatar-loading-overlay">
                <span>
                  {isInochi ? t.inochiLoadError : isVrm ? t.vrmLoadError : t.avatarLoadError}
                </span>
              </div>
            )}

            {isMeshAvatar && lighting.enabled && effectsOpen && !isCompact && (
              <LightHandle
                value={lighting}
                onChange={(next) => onConfigChange({ lighting: next })}
                label={t.lightingHandle}
                hint={t.lightingHint}
              />
            )}

            {dragging && (
              <div className="avatar-drop-overlay" aria-hidden="true">
                {t.avatarDropHere}
              </div>
            )}

            {/* Small floating mirrored camera PiP inside viewport when camera is running */}
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              aria-label={t.cameraPreview}
              className={`avatar-cam-pip ${cameraActive && showCameraPreview ? 'avatar-cam-pip--visible' : ''} ${trackingOptions.mirror ? 'avatar-cam-pip--mirror' : ''}`}
            />

            {/* Quiet status corner label */}
            {!isCompact && (
              <div className="avatar-corner-meta">
                <span>{sourceLabel}</span>
                <span>{t.cameraStates[cameraStatusKey]}</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="avatar-off-card">
          <EyeOffIcon size={24} />
          <span className="avatar-off-text">{t.avatarOffLabel}</span>
        </div>
      )}

      {/* Quick toolbar beneath avatar: "Turn off avatar" shares the first row
          with the character buttons, and the camera controls sit on the row
          beneath them to mirror the partner panel's button set */}
      <div className={`avatar-quick-bar ${isCompact ? 'avatar-quick-bar--compact' : ''}`}>
        <div className="avatar-primary-row">
          {onToggleEnabled && (
            <button
              type="button"
              className={`avatar-action-btn avatar-toggle-btn ${!enabled ? 'avatar-action-btn--active' : ''}`}
              aria-pressed={!enabled}
              onClick={onToggleEnabled}
            >
              {enabled ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
              <span>{enabled ? t.turnOffAvatar : t.turnOnAvatar}</span>
            </button>
          )}

          {enabled && !isCompact && (
            <>
            <button
              type="button"
              className={`avatar-action-btn ${source.kind === 'sample' ? 'avatar-action-btn--active' : ''}`}
              onClick={() => {
                setNotice(null);
                onConfigChange({ source: { kind: 'sample' } });
              }}
            >
              <span>{t.partnerClassic}</span>
            </button>

            <button
              type="button"
              className={`avatar-action-btn ${source.kind === 'aka' ? 'avatar-action-btn--active' : ''}`}
              onClick={() => {
                setNotice(null);
                onConfigChange({ source: { kind: 'aka' } });
              }}
            >
              <span>{t.partnerAka}</span>
            </button>

            <button
              type="button"
              className={`avatar-action-btn ${source.kind === 'midori' ? 'avatar-action-btn--active' : ''}`}
              onClick={() => {
                setNotice(null);
                onConfigChange({ source: { kind: 'midori' } });
              }}
            >
              <span>{t.partnerMidori}</span>
            </button>

            <button
              type="button"
              className={`avatar-action-btn ${source.kind === 'leafboy' ? 'avatar-action-btn--active' : ''}`}
              onClick={() => {
                setNotice(null);
                onConfigChange({ source: { kind: 'leafboy' } });
              }}
            >
              <span>{t.partnerLeafBoy}</span>
            </button>

            <button
              type="button"
              className={`avatar-action-btn ${source.kind === 'male' ? 'avatar-action-btn--active' : ''}`}
              onClick={() => {
                setNotice(null);
                onConfigChange({ source: { kind: 'male' } });
              }}
            >
              <span>{t.partnerMale}</span>
            </button>
            </>
          )}
        </div>

        {enabled && (
          <div className="avatar-action-row">
            <button
              type="button"
              className={`avatar-action-btn ${cameraActive ? 'avatar-action-btn--active' : ''}`}
              disabled={!cameraActive && loadState !== 'ready'}
              onClick={toggleCamera}
            >
              {cameraActive ? <CameraOffIcon size={15} /> : <CameraIcon size={15} />}
              <span>{cameraActive ? t.stopCamera : t.startCamera}</span>
            </button>

            {cameraActive && (
              <button
                type="button"
                className="avatar-action-btn"
                disabled={!tracking}
                onClick={handleCalibrate}
                title={calibrated ? t.calibrated : t.calibrateHint}
              >
                <CalibrateIcon size={15} />
                <span>{t.calibrate}</span>
              </button>
            )}
          </div>
        )}

        {enabled && !isCompact && (
          <div className="avatar-action-row">
            <button
              type="button"
              className={`avatar-action-btn ${effectsOpen ? 'avatar-action-btn--active' : ''}`}
              aria-expanded={effectsOpen}
              onClick={() => setEffectsOpen((v) => !v)}
            >
              <SlidersIcon size={15} />
              <span>{t.effectsToggle}</span>
            </button>

            <button
              type="button"
              className="avatar-action-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon size={15} />
              <span>{t.avatarOpenFile}</span>
            </button>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".vrm,.inx,.mavatar"
          hidden
          onChange={(e) => {
            openFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {/* Expression bar */}
      {enabled && (
      <div className={`avatar-expressions ${isCompact ? 'avatar-expressions--compact' : ''}`} role="group" aria-label={t.expression}>
        {LIVE_EXPRESSIONS.map((expr, idx) => {
          const active = expression === expr;
          return (
            <button
              key={expr}
              type="button"
              aria-pressed={active}
              className={`avatar-expr-btn ${active ? 'avatar-expr-btn--active' : ''}`}
              onClick={() => onConfigChange({ expression: expr })}
              title={`${idx + 1}. ${t.expressions[expr]}`}
            >
              {!isCompact && <span className="avatar-expr-key">{idx + 1}</span>}
              <span>{t.expressions[expr]}</span>
            </button>
          );
        })}
      </div>
      )}

      {notice && (
        <p className="avatar-alert" role="alert">
          {t[notice]}
        </p>
      )}

      {backgroundStatus && (
        <p className="avatar-alert" role="alert">
          {t[backgroundStatus]}
        </p>
      )}

      {/* Expandable effects & camera settings panel (Studio & Hero variants) */}
      {enabled && !isCompact && effectsOpen && (
        <div className="avatar-effects-panel">
          <div className="avatar-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'camera'}
              className={`avatar-tab-btn ${activeTab === 'camera' ? 'avatar-tab-btn--active' : ''}`}
              onClick={() => setActiveTab('camera')}
            >
              {t.camera}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'lighting'}
              className={`avatar-tab-btn ${activeTab === 'lighting' ? 'avatar-tab-btn--active' : ''}`}
              onClick={() => setActiveTab('lighting')}
            >
              {t.lightingTitle}
              {lighting.enabled ? `, ${t.lightingOn}` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'scene'}
              className={`avatar-tab-btn ${activeTab === 'scene' ? 'avatar-tab-btn--active' : ''}`}
              onClick={() => setActiveTab('scene')}
            >
              {t.background}
            </button>
          </div>

          {activeTab === 'camera' && (
            <div className="avatar-control-grid">
              <label className="avatar-field">
                <span>{t.cameraDevice}</span>
                <select
                  value={cameraId}
                  disabled={cameraActive}
                  onChange={(e) => setCameraId(e.target.value)}
                >
                  <option value="">{t.defaultDevice}</option>
                  {devices
                    .filter((d) => d.kind === 'videoinput' && d.deviceId)
                    .map((d, idx) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || `${t.camera} ${idx + 1}`}
                      </option>
                    ))}
                </select>
              </label>

              <label className="avatar-slider-field">
                <span className="avatar-slider-head">
                  <span>{t.sensitivity}</span>
                  <output>{trackingOptions.sensitivity.toFixed(2)}</output>
                </span>
                <input
                  type="range"
                  min="0.25"
                  max="2"
                  step="0.05"
                  value={trackingOptions.sensitivity}
                  onChange={(e) =>
                    onConfigChange({
                      trackingOptions: { ...trackingOptions, sensitivity: Number(e.target.value) },
                    })
                  }
                />
              </label>

              <label className="avatar-slider-field">
                <span className="avatar-slider-head">
                  <span>{t.smoothing}</span>
                  <output>{trackingOptions.smoothing.toFixed(2)}</output>
                </span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={trackingOptions.smoothing}
                  onChange={(e) =>
                    onConfigChange({
                      trackingOptions: { ...trackingOptions, smoothing: Number(e.target.value) },
                    })
                  }
                />
              </label>

              <div className="avatar-check-row">
                <label className="avatar-check">
                  <input
                    type="checkbox"
                    checked={trackingOptions.mirror}
                    onChange={(e) =>
                      onConfigChange({
                        trackingOptions: { ...trackingOptions, mirror: e.target.checked },
                      })
                    }
                  />
                  <span>{t.mirror}</span>
                </label>

                <label className="avatar-check">
                  <input
                    type="checkbox"
                    checked={showCameraPreview}
                    onChange={(e) => setShowCameraPreview(e.target.checked)}
                  />
                  <span>{t.cameraPreview}</span>
                </label>

                <label className="avatar-check">
                  <input
                    type="checkbox"
                    checked={Boolean(trackingOptions.bodyTracking)}
                    onChange={(e) =>
                      onConfigChange({
                        trackingOptions: {
                          ...trackingOptions,
                          bodyTracking: e.target.checked,
                          armsTracking: e.target.checked,
                        },
                      })
                    }
                  />
                  <span>{t.bodyTracking}</span>
                </label>
              </div>

              {!getLiveVoiceSpectrum && (
                <div className="avatar-mic-test-row">
                  <button
                    type="button"
                    className={`avatar-action-btn ${micState === 'on' ? 'avatar-action-btn--active' : ''}`}
                    onClick={toggleMicTest}
                  >
                    {micState === 'on' ? <MicOffIcon size={15} /> : <MicIcon size={15} />}
                    <span>{micState === 'on' ? t.micTestStop : t.micTest}</span>
                  </button>
                  <label className="avatar-slider-field avatar-slider-inline">
                    <span className="avatar-slider-head">
                      <span>{t.micGain}</span>
                      <output>{micGain.toFixed(1)}×</output>
                    </span>
                    <input
                      type="range"
                      min="0.4"
                      max="4"
                      step="0.1"
                      value={micGain}
                      onChange={(e) => setMicGain(Number(e.target.value))}
                    />
                  </label>
                </div>
              )}

              <p className="avatar-hint">{calibrated ? t.calibrated : t.calibrateHint}</p>
            </div>
          )}

          {activeTab === 'lighting' && (
            <div className="avatar-control-grid">
              <div className="avatar-check-row">
                <label className="avatar-check">
                  <input
                    type="checkbox"
                    checked={lighting.enabled}
                    onChange={(e) =>
                      onConfigChange({ lighting: { ...lighting, enabled: e.target.checked } })
                    }
                  />
                  <span>{t.lightingEnabled}</span>
                </label>

                <label className="avatar-check">
                  <input
                    type="checkbox"
                    checked={lighting.shadow}
                    disabled={!lighting.enabled}
                    onChange={(e) =>
                      onConfigChange({ lighting: { ...lighting, shadow: e.target.checked } })
                    }
                  />
                  <span>{t.lightingShadow}</span>
                </label>

                <button
                  type="button"
                  className="avatar-action-btn"
                  onClick={() => onConfigChange({ lighting: { ...DEFAULT_LIGHTING } })}
                >
                  {t.lightingReset}
                </button>
              </div>

              <div className="avatar-color-row">
                <label className="avatar-field">
                  <span>{t.lightingMode}</span>
                  <select
                    value={lighting.mode}
                    disabled={!lighting.enabled}
                    onChange={(e) =>
                      onConfigChange({
                        lighting: { ...lighting, mode: e.target.value as 'soft' | 'cel' },
                      })
                    }
                  >
                    <option value="soft">{t.lightingSoft}</option>
                    <option value="cel">{t.lightingCel}</option>
                  </select>
                </label>

                <label className="avatar-color-field">
                  <span>{t.lightingColor}</span>
                  <input
                    type="color"
                    disabled={!lighting.enabled}
                    value={colorHex(lighting.color)}
                    onChange={(e) =>
                      onConfigChange({
                        lighting: { ...lighting, color: parseInt(e.target.value.slice(1), 16) },
                      })
                    }
                  />
                </label>

                <label className="avatar-color-field">
                  <span>{t.lightingAmbientColor}</span>
                  <input
                    type="color"
                    disabled={!lighting.enabled}
                    value={colorHex(lighting.ambientColor)}
                    onChange={(e) =>
                      onConfigChange({
                        lighting: {
                          ...lighting,
                          ambientColor: parseInt(e.target.value.slice(1), 16),
                        },
                      })
                    }
                  />
                </label>
              </div>

              <div className="avatar-sliders-2col">
                {(
                  [
                    { key: 'z', label: t.lightingHeight, min: 0.1, max: 2 },
                    { key: 'reach', label: t.lightingReach, min: 0.2, max: 3 },
                    { key: 'intensity', label: t.lightingIntensity, min: 0, max: 2 },
                    { key: 'ambient', label: t.lightingAmbient, min: 0, max: 1.5 },
                    { key: 'strength', label: t.lightingStrength, min: 0, max: 1.5 },
                    { key: 'softness', label: t.lightingSoftness, min: 0, max: 1 },
                    { key: 'specular', label: t.lightingSpecular, min: 0, max: 1.5 },
                    { key: 'rim', label: t.lightingRim, min: 0, max: 1.5 },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="avatar-slider-field">
                    <span className="avatar-slider-head">
                      <span>{item.label}</span>
                      <output>{lighting[item.key].toFixed(2)}</output>
                    </span>
                    <input
                      type="range"
                      disabled={!lighting.enabled}
                      min={item.min}
                      max={item.max}
                      step="0.01"
                      value={lighting[item.key]}
                      onChange={(e) =>
                        onConfigChange({
                          lighting: { ...lighting, [item.key]: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <p className="avatar-hint">{t.lightingHint}</p>
            </div>
          )}

          {activeTab === 'scene' && (
            <div className="avatar-control-grid">
              <div className="avatar-color-row">
                <label className="avatar-field">
                  <span>{t.background}</span>
                  <select
                    value={background}
                    onChange={(e) => onConfigChange({ background: e.target.value })}
                  >
                    <option value="studio">{t.bgStudio}</option>
                    <option value="transparent">{t.bgNone}</option>
                    <option value="#00ff00">{t.bgGreen}</option>
                    <option value="#0000ff">{t.bgBlue}</option>
                    {!['studio', 'transparent', '#00ff00', '#0000ff'].includes(background) && (
                      <option value={background}>{t.bgCustom}</option>
                    )}
                  </select>
                </label>

                <label className="avatar-color-field">
                  <span>{t.bgCustom}</span>
                  <input
                    type="color"
                    value={background === 'transparent' ? '#030b06' : background === 'studio' ? '#030b06' : background}
                    onChange={(e) => onConfigChange({ background: e.target.value })}
                  />
                </label>

                <label className="avatar-field">
                  <span>{t.framing}</span>
                  <select
                    value={fit}
                    onChange={(e) => onConfigChange({ fit: e.target.value as 'contain' | 'cover' })}
                  >
                    <option value="contain">{t.fitContain}</option>
                    <option value="cover">{t.fitCover}</option>
                  </select>
                </label>
              </div>
              <p className="avatar-hint">{t.avatarDropHint}</p>
            </div>
          )}
        </div>
      )}

      {!isCompact && !hideCredit && (
        <p className="avatar-credit-line">
          <span>{t.avatarPrivacy}</span>
          {source.kind === 'sample' && (
            <>
              
              <span>{t.avatarCredit} </span>
              <a href={MIKO_TERMS_URL} target="_blank" rel="noopener noreferrer">
                {t.avatarTerms}
              </a>
            </>
          )}
          {source.kind === 'aka' && (
            <>
              
              <span>{t.partnerCreditAka} </span>
              <a href={INOCHI_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Inochi2D
              </a>
            </>
          )}
          {source.kind === 'midori' && (
            <>
              
              <span>{t.partnerCreditMidori} </span>
              <a href={INOCHI_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Inochi2D
              </a>
            </>
          )}
          {source.kind === 'leafboy' && (
            <>
              
              <span>{t.partnerCreditLeafBoy} </span>
              <a href={OSA_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Open Source Avatars
              </a>
            </>
          )}
          {source.kind === 'male' && (
            <>
              
              <span>{t.partnerCreditMale} </span>
              <a href={VROID_SAMPLES_URL} target="_blank" rel="noopener noreferrer">
                VRoid Samples
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
