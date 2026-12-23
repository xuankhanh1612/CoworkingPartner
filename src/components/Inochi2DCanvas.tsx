/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// WebGL/WASM Inochi2D 2D mesh avatar renderer for Aka and Midori (CC BY 4.0 by seagetch,
// from Inochi2D/example-models) and custom .inx models.

import type { LiveExpression } from 'mesh-avatar';
import React, { useEffect, useRef } from 'react';
import {
  createInochi2DController,
  type InochiController,
} from '../inochi2d/inochi_bridge.js';

const INOCHI_WASM_URL = '/inochi2d/runtime/inochi2d_bg.wasm';
const AKA_MANIFEST_URL = '/inochi2d/manifest.json';

const DEFAULT_CAMERA_X = 0;
const DEFAULT_CAMERA_Y = 1450;
const DEFAULT_CAMERA_SCALE = 0.32;

const clampSigned = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
const clampUnit = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

export interface InochiTrackingFrame {
  tracking: boolean;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  bodyYaw: number;
  bodyRoll: number;
  eyeLeftBlink: number;
  eyeRightBlink: number;
  gazeX: number;
  voiceLevel: number;
  speaking: boolean;
}

interface InochiManifestModel {
  id: string;
  model: string;
  motion?: string;
  idleAnimations?: string[];
  idleAnimationProfiles?: Record<string, { type?: string; weight?: number }>;
  reactionAnimations?: Record<string, string[]>;
  emotionAnimations?: Record<string, string[]>;
}

interface InochiManifest {
  runtime?: { maxDevicePixelRatio?: number };
  models?: InochiManifestModel[];
}

function expressionToInochiEmotion(expr: LiveExpression, thinking: boolean, speaking: boolean): string {
  if (thinking) return 'thinking';
  if (speaking) return 'speaking';
  switch (expr) {
    case 'smile':
    case 'wink':
      return 'happy';
    case 'sad':
      return 'sad';
    case 'surprise':
      return 'surprised';
    case 'halfLidded':
    case 'shy':
      return 'relaxed';
    default:
      return 'neutral';
  }
}

function expressionToInochiPreset(expr: LiveExpression, thinking: boolean): string {
  if (thinking) return 'thinking';
  switch (expr) {
    case 'smile':
    case 'wink':
      return 'smile';
    case 'sad':
      return 'sad';
    case 'angry':
      return 'angry';
    case 'surprise':
      return 'surprised';
    case 'halfLidded':
    case 'shy':
      return 'relaxed';
    default:
      return 'neutral';
  }
}

export interface Inochi2DCanvasProps {
  modelUrl: string;
  motionUrl?: string;
  expression: LiveExpression;
  speaking: boolean;
  thinking: boolean;
  getVoiceLevel?: () => number;
  getTrackingFrame?: (now: number, dt: number) => InochiTrackingFrame | null;
  ariaLabel: string;
  cameraScale?: number;
  onStateChange: (state: 'loading' | 'ready' | 'error') => void;
}

export function Inochi2DCanvas({
  modelUrl,
  motionUrl,
  expression,
  speaking,
  thinking,
  getVoiceLevel,
  getTrackingFrame,
  ariaLabel,
  cameraScale = DEFAULT_CAMERA_SCALE,
  onStateChange,
}: Inochi2DCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<InochiController | null>(null);
  const onStateRef = useRef(onStateChange);
  const cameraScaleRef = useRef(cameraScale);
  cameraScaleRef.current = cameraScale;
  onStateRef.current = onStateChange;

  const liveRef = useRef({ speaking, thinking, expression, getVoiceLevel, getTrackingFrame });
  liveRef.current = { speaking, thinking, expression, getVoiceLevel, getTrackingFrame };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let rafId = 0;
    let observer: ResizeObserver | null = null;
    let controller: InochiController | null = null;
    let maxDpr = 1.25;

    onStateRef.current('loading');

    const applyResize = () => {
      if (!controller || !canvas.parentElement) return;
      const rect = canvas.parentElement.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      void Promise.resolve(controller.resize(w, h, dpr));
    };

    void (async () => {
      try {
        const manifest = motionUrl
          ? await fetch(AKA_MANIFEST_URL)
              .then((res) => (res.ok ? ((res.json() as Promise<InochiManifest>)) : null))
              .catch(() => null)
          : null;
        if (manifest?.runtime?.maxDevicePixelRatio) {
          maxDpr = manifest.runtime.maxDevicePixelRatio;
        }
        const modelMeta = manifest?.models?.[0];

        if (cancelled) return;
        const created = await createInochi2DController({ wasmUrl: INOCHI_WASM_URL });
        if (cancelled) {
          void Promise.resolve(created.unmount());
          return;
        }
        controller = created;
        controllerRef.current = created;

        await Promise.resolve(created.mount(canvas));
        if (cancelled) {
          void Promise.resolve(created.unmount());
          return;
        }

        applyResize();
        observer = new ResizeObserver(applyResize);
        if (canvas.parentElement) observer.observe(canvas.parentElement);

        await created.loadModel(modelUrl, motionUrl);
        if (cancelled) {
          void Promise.resolve(created.unmount());
          return;
        }

        void Promise.resolve(
          created.setCameraTransform(DEFAULT_CAMERA_X, DEFAULT_CAMERA_Y, cameraScaleRef.current),
        );

        if (motionUrl && modelMeta && typeof created.configureAnimationGroups === 'function') {
          void Promise.resolve(
            created.configureAnimationGroups({
              idleAnimations: modelMeta.idleAnimations,
              idleAnimationProfiles: modelMeta.idleAnimationProfiles,
              reactionAnimations: modelMeta.reactionAnimations,
              emotionAnimations: modelMeta.emotionAnimations,
            }),
          );
          if (modelMeta.idleAnimations?.length && typeof created.playIdleAnimations === 'function') {
            void Promise.resolve(created.playIdleAnimations(modelMeta.idleAnimations, { shuffle: true }));
          }
        }

        onStateRef.current('ready');

        const visemes: ReadonlyArray<'a' | 'i' | 'u' | 'e' | 'o'> = ['a', 'i', 'o', 'e', 'u'];
        let lastLip = -1;
        let lastFrameMs = performance.now();
        let wasTracking = false;

        const tick = (now: number) => {
          if (cancelled || !controllerRef.current) return;
          const dt = Math.min(0.1, Math.max(0.001, (now - lastFrameMs) / 1000));
          lastFrameMs = now;
          const ctrl = controllerRef.current;
          const cur = liveRef.current;

          let voiceLevel = cur.getVoiceLevel ? cur.getVoiceLevel() : 0;
          let isSpeaking = cur.speaking || voiceLevel > 0.04;

          if (cur.getTrackingFrame) {
            const frame = cur.getTrackingFrame(now, dt);
            if (frame) {
              voiceLevel = frame.voiceLevel;
              isSpeaking = frame.speaking || voiceLevel > 0.04;
              if (frame.tracking) {
                wasTracking = true;
                void Promise.resolve(
                  ctrl.setParameterVector?.(
                    'Head:: Yaw-Pitch',
                    clampSigned(frame.headYaw),
                    clampSigned(frame.headPitch),
                  ),
                );
                void Promise.resolve(ctrl.setParameter?.('Head:: Roll', -clampSigned(frame.headRoll)));
                void Promise.resolve(
                  ctrl.setParameterVector?.('Body:: Yaw-Pitch', clampSigned(frame.bodyYaw), 0),
                );
                void Promise.resolve(ctrl.setParameter?.('Body:: Roll', -clampSigned(frame.bodyRoll)));
                void Promise.resolve(
                  ctrl.setEyeBlinkValue?.(
                    clampUnit(frame.eyeLeftBlink),
                    clampUnit(frame.eyeRightBlink),
                    { manual: true },
                  ),
                );
                void Promise.resolve(ctrl.setParameter?.('Eye:: Left:: Move', clampSigned(frame.gazeX)));
                void Promise.resolve(ctrl.setParameter?.('Eye:: Right:: Move', clampSigned(frame.gazeX)));
              } else if (wasTracking) {
                wasTracking = false;
                void Promise.resolve(ctrl.setParameterVector?.('Head:: Yaw-Pitch', 0, 0));
                void Promise.resolve(ctrl.setParameter?.('Head:: Roll', 0));
                void Promise.resolve(ctrl.setParameterVector?.('Body:: Yaw-Pitch', 0, 0));
                void Promise.resolve(ctrl.setParameter?.('Body:: Roll', 0));
                void Promise.resolve(ctrl.setEyeBlinkValue?.(0, 0, { manual: false }));
                void Promise.resolve(ctrl.setParameter?.('Eye:: Left:: Move', 0));
                void Promise.resolve(ctrl.setParameter?.('Eye:: Right:: Move', 0));
              }
            }
          }

          const val = isSpeaking ? Math.min(1, Math.max(0, voiceLevel)) : 0;
          if (Math.abs(val - lastLip) > 0.015 || (val === 0 && lastLip !== 0)) {
            lastLip = val;
            const viseme = val > 0.06 ? visemes[Math.floor(now / 150) % visemes.length] : 'neutral';
            void Promise.resolve(
              ctrl.setLipSyncValue?.(val, {
                viseme,
                immediate: val === 0,
              }),
            );
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        if (cancelled) return;
        console.warn('Could not load Inochi2D avatar:', err);
        onStateRef.current('error');
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      const ctrl = controllerRef.current;
      controllerRef.current = null;
      if (ctrl) {
        void Promise.resolve(ctrl.unmount());
      }
    };
  }, [modelUrl, motionUrl]);

  // Framing follows the layout without reloading the model.
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    // Still loading: the load itself applies the latest scale.
    void Promise.resolve()
      .then(() => ctrl.setCameraTransform(DEFAULT_CAMERA_X, DEFAULT_CAMERA_Y, cameraScale))
      .catch(() => undefined);
  }, [cameraScale]);

  // Apply expression preset / emotion animation when expression / speaking / thinking changes
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (motionUrl && ctrl.playEmotionAnimation) {
      const emotion = expressionToInochiEmotion(expression, thinking, speaking);
      void Promise.resolve(ctrl.playEmotionAnimation(emotion));
    } else if (ctrl.setExpressionPreset) {
      const preset = expressionToInochiPreset(expression, thinking);
      void Promise.resolve(ctrl.setExpressionPreset(preset));
    }
  }, [expression, speaking, thinking, motionUrl]);

  return <canvas ref={canvasRef} className="avatar-canvas" aria-label={ariaLabel} />;
}
