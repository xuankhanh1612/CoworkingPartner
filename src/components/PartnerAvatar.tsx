/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Second avatar dedicated to the AI conversation partner.
// Defaults to Aka (Inochi2D 2D mesh puppet, CC BY 4.0 by seagetch) so the two
// avatars are genuinely distinct characters, and also supports switching to
// Miko (.mavatar) or uploading custom .inx / .mavatar archives.
// Includes its own independent Turn off / Turn on button directly underneath.

import {
  LIVE_EXPRESSIONS,
  loadMeshAvatar,
  type LightingSettings,
  type LiveExpression,
  type MeshAvatar,
} from 'mesh-avatar';
import React, { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { runAvatarLoop } from '../avatar/media.ts';
import { resolveAvatarBgColor } from '../avatar/settings.ts';
import type { TranslationCatalog } from '../lib/avatarI18n.ts';
import { CropMarks } from './CropMarks.tsx';
import { EyeIcon, EyeOffIcon, ReplayIcon, StopIcon, UploadIcon } from './Icons.tsx';

// Heavy renderers are code-split so the first paint does not wait for three.js / Inochi2D.
const VrmCanvas = React.lazy(() =>
  import('./VrmCanvas.tsx').then((module) => ({ default: module.VrmCanvas })),
);
const Inochi2DCanvas = React.lazy(() =>
  import('./Inochi2DCanvas.tsx').then((module) => ({ default: module.Inochi2DCanvas })),
);

// Content-version query so browsers that cached the earlier, much larger binaries
// (served with a 1-day max-age) pick up the optimised files immediately.
const MODEL_VERSION = 'v2-opt';
export const AKA_MODEL_URL = '/inochi2d/models/Aka.original-rig.inx';
export const AKA_MOTION_URL = '/inochi2d/models/Aka.original.motion.json';
export const MIDORI_MODEL_URL = '/inochi2d/models/Midori.inx';
export const LEAFBOY_MODEL_URL = `/vrm/LeafBoy.vrm?${MODEL_VERSION}`;
export const MALE_MODEL_URL = `/vrm/HairSample_Male.vrm?${MODEL_VERSION}`;
export const PARTNER_CLASSIC_URL = `/miko.mavatar?${MODEL_VERSION}`;

const AKA_SOURCE_URL = 'https://github.com/Inochi2D/example-models';
const OSA_SOURCE_URL = 'https://www.opensourceavatars.com/';
const VROID_SAMPLES_URL = 'https://github.com/madjin/vrm-samples';
const MIKO_TERMS_URL = 'https://miko.aituberonair.com/#terms';
const MAX_AVATAR_BYTES = 128 * 1024 * 1024;

export type PartnerAvatarSource =
  | { kind: 'aka' }
  | { kind: 'midori' }
  | { kind: 'leafboy' }
  | { kind: 'male' }
  | { kind: 'classic' }
  | { kind: 'file'; file: File; format: 'inx' | 'mavatar' | 'vrm' };

export interface PartnerAvatarProps {
  t: TranslationCatalog;
  source: PartnerAvatarSource;
  onSourceChange: (source: PartnerAvatarSource) => void;
  enabled: boolean;
  onToggleEnabled: () => void;
  lighting: LightingSettings;
  background: string;
  fit: 'contain' | 'cover';
  expression: LiveExpression;
  onExpressionChange?: (expr: LiveExpression) => void;
  speaking: boolean;
  thinking?: boolean;
  speechText?: string;
  hasReplay?: boolean;
  getVoiceLevel?: () => number;
  onReplay?: () => void;
  onStopSpeaking?: () => void;
  variant?: 'setup' | 'hero' | 'companion';
  showControls?: boolean;
}

export function PartnerAvatar({
  t,
  source,
  onSourceChange,
  enabled,
  onToggleEnabled,
  lighting,
  background,
  fit,
  expression,
  onExpressionChange,
  speaking,
  thinking = false,
  speechText = '',
  hasReplay = false,
  getVoiceLevel,
  onReplay,
  onStopSpeaking,
  variant = 'hero',
  showControls = true,
}: PartnerAvatarProps) {
  const mavatarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarRef = useRef<MeshAvatar | null>(null);
  const loopRef = useRef<ReturnType<typeof runAvatarLoop> | null>(null);
  const goodSourceRef = useRef<PartnerAvatarSource>(source);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notice, setNotice] = useState<'avatarLoadError' | 'avatarTooLarge' | null>(null);
  const [dragging, setDragging] = useState(false);

  const stateRef = useRef({ speaking, getVoiceLevel, lighting, expression });
  stateRef.current = { speaking, getVoiceLevel, lighting, expression };

  const isInochi =
    source.kind === 'aka' ||
    source.kind === 'midori' ||
    (source.kind === 'file' && source.format === 'inx');
  const isVrm =
    source.kind === 'leafboy' ||
    source.kind === 'male' ||
    (source.kind === 'file' && source.format === 'vrm');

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

  // Load MeshAvatar (.mavatar) only when enabled and not in Inochi2D or VRM mode
  useEffect(() => {
    if (!enabled || isInochi || isVrm) {
      loopRef.current?.stop();
      loopRef.current = null;
      avatarRef.current?.destroy();
      avatarRef.current = null;
      return;
    }

    const canvas = mavatarCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let instance: MeshAvatar | undefined;
    setLoadState('loading');

    const target = source.kind === 'classic' ? PARTNER_CLASSIC_URL : (source as { kind: 'file'; file: File }).file;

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
        value.setLighting(stateRef.current.lighting);
        value.setExpression(stateRef.current.expression);
        value.setAutoIdle(true);
        value.setAutoMotion(true);

        let lastSpeaking = false;
        loopRef.current = runAvatarLoop(value, canvas, () => {
          const cur = stateRef.current;
          const level = cur.getVoiceLevel ? cur.getVoiceLevel() : 0;
          const isSpeaking = cur.speaking || level > 0.04;
          if (isSpeaking !== lastSpeaking) {
            lastSpeaking = isSpeaking;
            value.setSpeaking(isSpeaking);
          }
          value.setVoiceLevel(isSpeaking ? Math.min(1, Math.max(0, level)) : 0);
        });
        setLoadState('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.warn('Could not load partner mavatar:', err);
        setNotice('avatarLoadError');
        onSourceChange(
          goodSourceRef.current.kind === 'file' && goodSourceRef.current.format === 'mavatar'
            ? goodSourceRef.current
            : { kind: 'aka' },
        );
      });

    return () => {
      cancelled = true;
      loopRef.current?.stop();
      loopRef.current = null;
      instance?.destroy();
      avatarRef.current = null;
    };
  }, [enabled, isInochi, isVrm, source, fit, onSourceChange]);

  useEffect(() => {
    avatarRef.current?.setLighting(lighting);
  }, [lighting]);

  useEffect(() => {
    avatarRef.current?.setExpression(expression);
  }, [expression]);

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
    onSourceChange({ kind: 'file', file, format });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    openFile(e.dataTransfer.files?.[0]);
  };

  const bgCss = resolveAvatarBgColor(background);
  const stageStyle: React.CSSProperties =
    background === 'transparent'
      ? { backgroundColor: 'transparent' }
      : { backgroundColor: bgCss, backgroundImage: 'none' };

  const isCompact = variant === 'companion';
  const sourceLabel =
    source.kind === 'aka'
      ? t.partnerAka
      : source.kind === 'midori'
        ? t.partnerMidori
        : source.kind === 'leafboy'
          ? t.partnerLeafBoy
          : source.kind === 'male'
            ? t.partnerMale
            : source.kind === 'classic'
              ? t.partnerClassic
              : source.file.name;

  const statusText = !enabled
    ? t.avatarOffLabel
    : thinking
      ? t.thinking
      : speaking
        ? t.speaking
        : t.ready;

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
      className={`avatar-studio partner-avatar partner-avatar--${variant} ${!enabled ? 'avatar-studio--off' : ''}`}
      onDragEnter={(e) => {
        if (enabled && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragOver={(e) => {
        if (enabled && e.dataTransfer.types.includes('Files')) {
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
      <div className="avatar-role-header">
        <span className="avatar-role-title">{t.partnerAvatarTitle}</span>
        <span className={`avatar-role-status ${enabled && (speaking || thinking) ? 'avatar-role-status--active' : ''}`}>
          {statusText}
        </span>
      </div>

      {enabled ? (
        <div className="avatar-frame-wrap">
          <CropMarks state={speaking || thinking ? 'flash' : 'idle'} />
          <div
            className={`avatar-viewport ${background === 'transparent' ? 'avatar-viewport--checker' : ''} ${speaking ? 'partner-viewport--speaking' : ''}`}
            style={stageStyle}
          >
            {isInochi ? (
              <React.Suspense fallback={null}>
                <Inochi2DCanvas
                  modelUrl={inochiModelUrl}
                  motionUrl={inochiMotionUrl}
                  expression={expression}
                  speaking={speaking}
                  thinking={thinking}
                  getVoiceLevel={getVoiceLevel}
                  ariaLabel={`${t.partnerName}, ${sourceLabel}`}
                  cameraScale={isCompact ? 0.25 : 0.32}
                  onStateChange={setLoadState}
                />
              </React.Suspense>
            ) : isVrm ? (
              <React.Suspense fallback={null}>
                <VrmCanvas
                  modelUrl={vrmModelUrl}
                  expression={expression}
                  speaking={speaking}
                  thinking={thinking}
                  getVoiceLevel={getVoiceLevel}
                  ariaLabel={`${t.partnerName}, ${sourceLabel}`}
                  onStateChange={setLoadState}
                />
              </React.Suspense>
            ) : (
              <canvas
                ref={mavatarCanvasRef}
                className="avatar-canvas"
                aria-label={`${t.partnerName}, ${sourceLabel}`}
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

            {dragging && (
              <div className="avatar-drop-overlay" aria-hidden="true">
                {t.avatarDropHere}
              </div>
            )}

            {speechText && !isCompact && (
              <div className="partner-caption-bubble" role="status" aria-live="polite">
                {speechText}
              </div>
            )}

            {!isCompact && (
              <div className="avatar-corner-meta">
                <span>{sourceLabel}</span>
                <span>{t.expressions[expression]}</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="avatar-off-card">
          <EyeOffIcon size={24} />
          <span className="avatar-off-text">{t.avatarOffLabel}</span>
          {speechText && !isCompact && (
            <p className="avatar-off-caption">{speechText}</p>
          )}
        </div>
      )}

      {/* Controls row directly beneath partner avatar: the Off/On toggle shares
          the first line with the character buttons (mirroring the camera panel),
          and the speaking / upload controls sit on the row beneath it */}
      <div className={`avatar-quick-bar ${isCompact ? 'avatar-quick-bar--compact' : ''}`}>
        <div className="avatar-primary-row">
          <button
            type="button"
            className={`avatar-action-btn avatar-toggle-btn ${!enabled ? 'avatar-action-btn--active' : ''}`}
            aria-pressed={!enabled}
            onClick={onToggleEnabled}
          >
            {enabled ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
            <span>{enabled ? t.turnOffAvatar : t.turnOnAvatar}</span>
          </button>

          {enabled && !isCompact && (
            <>
              <button
                type="button"
                className={`avatar-action-btn ${source.kind === 'classic' ? 'avatar-action-btn--active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  onSourceChange({ kind: 'classic' });
                }}
              >
                <span>{t.partnerClassic}</span>
              </button>
              <button
                type="button"
                className={`avatar-action-btn ${source.kind === 'aka' ? 'avatar-action-btn--active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  onSourceChange({ kind: 'aka' });
                }}
              >
                <span>{t.partnerAka}</span>
              </button>
              <button
                type="button"
                className={`avatar-action-btn ${source.kind === 'midori' ? 'avatar-action-btn--active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  onSourceChange({ kind: 'midori' });
                }}
              >
                <span>{t.partnerMidori}</span>
              </button>
              <button
                type="button"
                className={`avatar-action-btn ${source.kind === 'leafboy' ? 'avatar-action-btn--active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  onSourceChange({ kind: 'leafboy' });
                }}
              >
                <span>{t.partnerLeafBoy}</span>
              </button>
              <button
                type="button"
                className={`avatar-action-btn ${source.kind === 'male' ? 'avatar-action-btn--active' : ''}`}
                onClick={() => {
                  setNotice(null);
                  onSourceChange({ kind: 'male' });
                }}
              >
                <span>{t.partnerMale}</span>
              </button>
            </>
          )}
        </div>

        {showControls && (enabled && !isCompact ? (
          <div className="avatar-action-row">
            {onStopSpeaking && speaking ? (
              <button
                type="button"
                className="avatar-action-btn avatar-action-btn--active"
                onClick={onStopSpeaking}
              >
                <StopIcon size={14} />
                <span>{t.stopSpeaking}</span>
              </button>
            ) : (
              onReplay && hasReplay && (
                <button
                  type="button"
                  className="avatar-action-btn"
                  onClick={onReplay}
                >
                  <ReplayIcon size={14} />
                  <span>{t.replay}</span>
                </button>
              )
            )}
            <button
              type="button"
              className="avatar-action-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon size={14} />
              <span>.vrm / .inx / .mavatar</span>
            </button>
          </div>
        ) : (
          (onStopSpeaking && speaking) || (onReplay && hasReplay) ? (
            <div className="avatar-action-row">
              {onStopSpeaking && speaking ? (
                <button
                  type="button"
                  className="avatar-action-btn avatar-action-btn--active"
                  onClick={onStopSpeaking}
                >
                  <StopIcon size={14} />
                  <span>{t.stopSpeaking}</span>
                </button>
              ) : (
                onReplay && hasReplay && (
                  <button
                    type="button"
                    className="avatar-action-btn"
                    onClick={onReplay}
                  >
                    <ReplayIcon size={14} />
                    <span>{t.replay}</span>
                  </button>
                )
              )}
            </div>
          ) : null
        ))}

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

      {enabled && !isCompact && onExpressionChange && (
        <div className="avatar-expressions" role="group" aria-label={t.expression}>
          {LIVE_EXPRESSIONS.slice(0, 6).map((expr) => (
            <button
              key={expr}
              type="button"
              aria-pressed={expression === expr}
              className={`avatar-expr-btn ${expression === expr ? 'avatar-expr-btn--active' : ''}`}
              onClick={() => onExpressionChange(expr)}
            >
              <span>{t.expressions[expr]}</span>
            </button>
          ))}
        </div>
      )}

      {notice && (
        <p className="avatar-alert" role="alert">
          {t[notice]}
        </p>
      )}

      {!isCompact && variant === 'setup' && (
        <p className="avatar-credit-line">
          {source.kind === 'aka' ? (
            <>
              <span>{t.partnerCreditAka} </span>
              <a href={AKA_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Inochi2D
              </a>
            </>
          ) : source.kind === 'midori' ? (
            <>
              <span>{t.partnerCreditMidori} </span>
              <a href={AKA_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Inochi2D
              </a>
            </>
          ) : source.kind === 'leafboy' ? (
            <>
              <span>{t.partnerCreditLeafBoy} </span>
              <a href={OSA_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                Open Source Avatars
              </a>
            </>
          ) : source.kind === 'male' ? (
            <>
              <span>{t.partnerCreditMale} </span>
              <a href={VROID_SAMPLES_URL} target="_blank" rel="noopener noreferrer">
                VRoid Samples
              </a>
            </>
          ) : source.kind === 'classic' ? (
            <>
              <span>{t.avatarCredit} </span>
              <a href={MIKO_TERMS_URL} target="_blank" rel="noopener noreferrer">
                {t.avatarTerms}
              </a>
            </>
          ) : (
            <span>{t.noKeyNeeded}</span>
          )}
        </p>
      )}
    </div>
  );
}
