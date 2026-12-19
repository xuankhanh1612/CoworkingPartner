/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// WebGL Three.js + @pixiv/three-vrm renderer for CC0 male VRM avatars (e.g. Leaf Boy)
// and custom .vrm files, with natural idle breathing/blink, expression presets,
// syllable lip-sync, and live MediaPipe webcam head/blink tracking.

import {
  VRMExpressionPresetName,
  VRMLoaderPlugin,
  VRMUtils,
  type VRM,
} from '@pixiv/three-vrm';
import type { LiveExpression } from 'mesh-avatar';
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { InochiTrackingFrame } from './Inochi2DCanvas.tsx';

export interface VrmCanvasProps {
  modelUrl: string;
  expression: LiveExpression;
  speaking: boolean;
  thinking: boolean;
  getVoiceLevel?: () => number;
  getTrackingFrame?: (now: number, dt: number) => InochiTrackingFrame | null;
  ariaLabel: string;
  onStateChange: (state: 'loading' | 'ready' | 'error') => void;
}

const clampSigned = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
const clampUnit = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

function mapExpressionPreset(expr: LiveExpression, thinking: boolean): VRMExpressionPresetName | null {
  if (thinking) return VRMExpressionPresetName.Neutral;
  switch (expr) {
    case 'smile':
    case 'wink':
      return VRMExpressionPresetName.Happy;
    case 'sad':
      return VRMExpressionPresetName.Sad;
    case 'angry':
      return VRMExpressionPresetName.Angry;
    case 'surprise':
      return VRMExpressionPresetName.Surprised;
    case 'halfLidded':
    case 'shy':
      return VRMExpressionPresetName.Relaxed;
    default:
      return VRMExpressionPresetName.Neutral;
  }
}

const EMOTION_PRESETS: ReadonlyArray<VRMExpressionPresetName> = [
  VRMExpressionPresetName.Happy,
  VRMExpressionPresetName.Sad,
  VRMExpressionPresetName.Angry,
  VRMExpressionPresetName.Surprised,
  VRMExpressionPresetName.Relaxed,
];

const VISEME_PRESETS: ReadonlyArray<VRMExpressionPresetName> = [
  VRMExpressionPresetName.Aa,
  VRMExpressionPresetName.Ih,
  VRMExpressionPresetName.Oh,
  VRMExpressionPresetName.Ee,
  VRMExpressionPresetName.Ou,
];

export function VrmCanvas({
  modelUrl,
  expression,
  speaking,
  thinking,
  getVoiceLevel,
  getTrackingFrame,
  ariaLabel,
  onStateChange,
}: VrmCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onStateRef = useRef(onStateChange);
  onStateRef.current = onStateChange;

  const liveRef = useRef({ expression, speaking, thinking, getVoiceLevel, getTrackingFrame });
  liveRef.current = { expression, speaking, thinking, getVoiceLevel, getTrackingFrame };

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;

    let cancelled = false;
    let rafId = 0;
    let loadedVrm: VRM | null = null;

    onStateRef.current('loading');

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 4 / 3, 0.05, 50);

    // Balanced studio lighting for cel-shaded / MToon VRM characters
    const hemiLight = new THREE.HemisphereLight(0xfff6e5, 0x1e3f2d, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4dd, 1.35);
    keyLight.position.set(1.2, 1.8, 2.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf8d514, 0.35);
    rimLight.position.set(-1.5, 1.2, -1.6);
    scene.add(rimLight);

    const updateSize = () => {
      const rect = parent.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(parent);

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    loader.load(
      modelUrl,
      (gltf) => {
        if (cancelled) {
          const stray = gltf.userData.vrm as VRM | undefined;
          if (stray) VRMUtils.deepDispose(stray.scene);
          return;
        }
        const vrm = gltf.userData.vrm as VRM | undefined;
        if (!vrm) {
          onStateRef.current('error');
          return;
        }

        // Normalize VRM 0.x orientation to face +Z toward the camera
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(vrm);

        vrm.scene.traverse((obj) => {
          obj.frustumCulled = false;
        });

        // Gently lower arms from T-pose so the avatar stands relaxed
        const leftUpperArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
        const rightUpperArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
        if (leftUpperArm) leftUpperArm.rotation.z = 1.15;
        if (rightUpperArm) rightUpperArm.rotation.z = -1.15;

        scene.add(vrm.scene);
        vrm.scene.updateMatrixWorld(true);
        loadedVrm = vrm;

        // Auto-frame camera around the avatar's head & upper bust (handles chibi & full-height VRMs)
        const box = new THREE.Box3().setFromObject(vrm.scene);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const headNode = vrm.humanoid?.getNormalizedBoneNode('head');
        const headWorld = new THREE.Vector3();
        if (headNode) {
          headNode.getWorldPosition(headWorld);
        } else {
          headWorld.set(center.x, box.min.y + size.y * 0.72, center.z);
        }

        const totalHeight = Math.max(0.4, size.y);
        const topHeadHeight = Math.max(0.2, box.max.y - headWorld.y);
        const bustNode =
          vrm.humanoid?.getNormalizedBoneNode('upperChest') ??
          vrm.humanoid?.getNormalizedBoneNode('chest') ??
          vrm.humanoid?.getNormalizedBoneNode('spine');

        let spanHeight: number;
        let targetY: number;
        if (bustNode) {
          const bustWorld = new THREE.Vector3();
          bustNode.getWorldPosition(bustWorld);
          const bustToTop = Math.max(topHeadHeight * 1.45, box.max.y - bustWorld.y);
          spanHeight = bustToTop * 1.18;
          targetY = box.max.y - bustToTop * 0.54;
        } else {
          spanHeight = Math.max(topHeadHeight * 2.1, totalHeight * 0.52);
          targetY = box.max.y - spanHeight * 0.46;
        }

        const fovRad = THREE.MathUtils.degToRad(camera.fov);
        const dist = (spanHeight / 2) / Math.tan(fovRad / 2);

        camera.position.set(center.x, targetY + spanHeight * 0.03, center.z + dist);
        camera.lookAt(center.x, targetY, center.z);

        onStateRef.current('ready');

        const clock = new THREE.Clock();
        let nextBlinkAt = 2.2;
        let blinkPhase = -1;
        let smoothedLip = 0;

        const tick = (nowMs: number) => {
          if (cancelled) return;
          const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
          const elapsed = clock.elapsedTime;
          const cur = liveRef.current;

          let voiceLevel = cur.getVoiceLevel ? cur.getVoiceLevel() : 0;
          let isSpeaking = cur.speaking || voiceLevel > 0.04;

          const headBone = vrm.humanoid?.getNormalizedBoneNode('head');
          const chestBone =
            vrm.humanoid?.getNormalizedBoneNode('upperChest') ??
            vrm.humanoid?.getNormalizedBoneNode('chest');

          let manualBlink = false;
          let blinkL = 0;
          let blinkR = 0;

          if (cur.getTrackingFrame) {
            const frame = cur.getTrackingFrame(nowMs, dt);
            if (frame) {
              voiceLevel = frame.voiceLevel;
              isSpeaking = frame.speaking || voiceLevel > 0.04;
              if (frame.tracking) {
                manualBlink = true;
                blinkL = clampUnit(frame.eyeLeftBlink);
                blinkR = clampUnit(frame.eyeRightBlink);
                const isVrm0 = vrm.meta?.metaVersion === '0';
                const pitchSign = isVrm0 ? 1 : -1;
                const rollSign = isVrm0 ? -1 : 1;
                if (headBone) {
                  headBone.rotation.set(
                    pitchSign * clampSigned(frame.headPitch) * 0.45,
                    clampSigned(frame.headYaw) * 0.55,
                    rollSign * clampSigned(frame.headRoll) * 0.35,
                  );
                }
                if (chestBone) {
                  chestBone.rotation.set(
                    0,
                    clampSigned(frame.bodyYaw) * 0.25,
                    rollSign * clampSigned(frame.bodyRoll) * 0.2,
                  );
                }
              }
            }
          }

          // Natural idle breathing, sway, and blinking when webcam tracking isn't overriding
          if (!manualBlink) {
            if (headBone) {
              const talkNod = isSpeaking ? Math.sin(elapsed * 5.2) * 0.035 : 0;
              headBone.rotation.set(
                Math.sin(elapsed * 1.1) * 0.025 + talkNod,
                Math.sin(elapsed * 0.65) * 0.045,
                Math.sin(elapsed * 0.8) * 0.03,
              );
            }
            if (chestBone) {
              chestBone.rotation.set(
                Math.sin(elapsed * 1.4) * 0.02,
                0,
                Math.sin(elapsed * 0.55) * 0.015,
              );
            }

            if (elapsed >= nextBlinkAt && blinkPhase < 0) {
              blinkPhase = 0;
            }
            if (blinkPhase >= 0) {
              blinkPhase += dt * 7.5;
              const b = blinkPhase <= 1 ? Math.sin(blinkPhase * Math.PI) : 0;
              blinkL = b;
              blinkR = b;
              if (blinkPhase >= 1) {
                blinkPhase = -1;
                nextBlinkAt = elapsed + 2.4 + Math.random() * 2.8;
              }
            }
          }

          // Expressions (zero out inactive emotion presets so they blend cleanly)
          const em = vrm.expressionManager;
          if (em) {
            const activePreset = mapExpressionPreset(cur.expression, cur.thinking);
            for (const preset of EMOTION_PRESETS) {
              const target = preset === activePreset ? 0.85 : 0;
              const prev = em.getValue(preset) ?? 0;
              em.setValue(preset, prev + (target - prev) * Math.min(1, dt * 10));
            }

            if (cur.expression === 'wink') {
              em.setValue(VRMExpressionPresetName.BlinkLeft, Math.max(blinkL, 1));
              em.setValue(VRMExpressionPresetName.BlinkRight, blinkR);
            } else {
              em.setValue(VRMExpressionPresetName.BlinkLeft, blinkL);
              em.setValue(VRMExpressionPresetName.BlinkRight, blinkR);
            }

            // Syllable lip-sync via VRM vowel visemes
            const targetLip = isSpeaking ? Math.min(1, Math.max(0, voiceLevel)) : 0;
            smoothedLip += (targetLip - smoothedLip) * Math.min(1, dt * 18);
            const activeViseme =
              smoothedLip > 0.06
                ? VISEME_PRESETS[Math.floor(nowMs / 135) % VISEME_PRESETS.length]
                : null;
            for (const v of VISEME_PRESETS) {
              const goal = v === activeViseme ? Math.min(1, smoothedLip * 1.15) : 0;
              const prev = em.getValue(v) ?? 0;
              em.setValue(v, prev + (goal - prev) * Math.min(1, dt * 22));
            }
          }

          vrm.update(dt);
          renderer.render(scene, camera);
          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      },
      undefined,
      (err) => {
        if (cancelled) return;
        console.warn('Could not load VRM avatar:', err);
        onStateRef.current('error');
      },
    );

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      if (loadedVrm) {
        scene.remove(loadedVrm.scene);
        VRMUtils.deepDispose(loadedVrm.scene);
      }
      renderer.dispose();
    };
  }, [modelUrl]);

  return <canvas ref={canvasRef} className="avatar-canvas" aria-label={ariaLabel} />;
}
