/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Signature centerpiece: the ruler frame.
// 28px canvas strips directly above (Gemini, hanging downward in --accent) and below
// (You, rising upward in --text-primary) the artboard. Ticks every 8px, every 5th taller,
// driven by logarithmic 80Hz to 6kHz FFT mirrored from center, smoothed (attack 0.5, release 0.12),
// completely flat at silence.

import React, { useEffect, useRef } from 'react';

const PITCH_PX = 8;
const RESTING_SHORT = 4;
const RESTING_MAJOR = 8;
const LIVE_AMPLITUDE = 20;
const ATTACK = 0.5;
const RELEASE = 0.12;
const MIN_FREQ = 80;
const MAX_FREQ = 6000;

interface RulerCanvasProps {
  speaker: 'gemini' | 'you';
  /** 'top' anchors ticks along top edge extending downward; 'bottom' anchors along bottom edge extending upward. */
  anchor: 'top' | 'bottom';
  height?: number;
  getSpectrum?: () => Uint8Array | null;
  sampleRate?: number;
  /** Deterministic normalized tick levels [0..1] used only in QA preview states without live audio hardware. */
  qaLevels?: number[] | null;
  className?: string;
}

function sampleLogSpectrum(
  bins: Uint8Array,
  sampleRate: number,
  normalizedDistanceFromCenter: number
): number {
  if (bins.length === 0) return 0;
  const nyquist = Math.max(1000, sampleRate / 2);
  const clampedMax = Math.min(MAX_FREQ, nyquist);
  const ratio = clampedMax / MIN_FREQ;
  const freq = MIN_FREQ * Math.pow(ratio, normalizedDistanceFromCenter);
  const binFloat = (freq / nyquist) * (bins.length - 1);
  const idx = Math.max(0, Math.min(bins.length - 1, Math.round(binFloat)));

  // Small 3-bin neighborhood average for clean physical smoothness.
  const left = bins[Math.max(0, idx - 1)] ?? 0;
  const center = bins[idx] ?? 0;
  const right = bins[Math.min(bins.length - 1, idx + 1)] ?? 0;
  const mag = (left * 0.25 + center * 0.5 + right * 0.25) / 255;

  // Apply gentle noise floor gate so quiet room tone rests completely flat.
  if (mag < 0.06) return 0;
  return Math.min(1, (mag - 0.06) / 0.84);
}

export function RulerCanvas({
  speaker,
  anchor,
  height = 28,
  getSpectrum,
  sampleRate = 16000,
  qaLevels = null,
  className = '',
}: RulerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<Float32Array>(new Float32Array(0));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;
    let lastDrawTime = 0;

    const readToken = (name: string, fallback: string) => {
      const v = getComputedStyle(canvas).getPropertyValue(name).trim();
      return v || fallback;
    };
    const activeColor = speaker === 'gemini' ? readToken('--accent', '#bcf053') : readToken('--text-primary', '#ecf0e8');
    const borderColor = readToken('--border', '#212e26');

    const drawFrame = (timestamp: number) => {
      const reduced = reducedMotionQuery.matches;
      if (!qaLevels && reduced && timestamp - lastDrawTime < 100) {
        rafId = requestAnimationFrame(drawFrame);
        return;
      }
      lastDrawTime = timestamp;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, canvas.width / dpr);
      const cssH = Math.max(1, canvas.height / dpr);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const tickCount = Math.max(1, Math.floor(cssW / PITCH_PX) + 1);
      if (smoothedRef.current.length !== tickCount) {
        smoothedRef.current = new Float32Array(tickCount);
      }
      const smoothed = smoothedRef.current;

      const bins = getSpectrum ? getSpectrum() : null;
      const centerIdx = (tickCount - 1) / 2;
      const halfSpan = Math.max(1, centerIdx);

      const maxAmplitude = Math.max(6, Math.min(LIVE_AMPLITUDE, cssH - RESTING_MAJOR));

      for (let i = 0; i < tickCount; i++) {
        const distFromCenter = Math.abs(i - centerIdx) / halfSpan;
        let target = 0;

        if (qaLevels && qaLevels.length > 0) {
          const samplePos = distFromCenter * (qaLevels.length - 1);
          const lo = Math.floor(samplePos);
          const hi = Math.min(qaLevels.length - 1, lo + 1);
          const frac = samplePos - lo;
          target = qaLevels[lo] * (1 - frac) + qaLevels[hi] * frac;
        } else if (bins) {
          target = sampleLogSpectrum(bins, sampleRate, distFromCenter);
        }

        if (reduced || qaLevels) {
          smoothed[i] = target;
        } else {
          const prev = smoothed[i];
          const coeff = target > prev ? ATTACK : RELEASE;
          const next = prev + (target - prev) * coeff;
          smoothed[i] = next < 0.004 ? 0 : next;
        }

        const level = smoothed[i];
        const isMajor = i % 5 === 0;
        const resting = isMajor ? RESTING_MAJOR : RESTING_SHORT;
        const tickHeight = Math.min(cssH, resting + level * maxAmplitude);
        const x = Math.round(i * PITCH_PX) + 0.5;

        ctx.fillStyle = level > 0.025 ? activeColor : borderColor;
        const y = anchor === 'top' ? 0 : cssH - tickHeight;
        ctx.fillRect(Math.floor(x), y, 1, tickHeight);
      }

      ctx.restore();

      if (!qaLevels) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, Math.floor(rect.width));
      const cssH = Math.max(1, Math.floor(height));
      if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
        if (qaLevels) {
          drawFrame(performance.now());
        }
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [speaker, anchor, height, getSpectrum, sampleRate, qaLevels]);

  return (
    <canvas
      ref={canvasRef}
      className={`ruler-canvas ${className}`}
      style={{ height: `${height}px` }}
      aria-hidden="true"
    />
  );
}

interface MiniRulerCanvasProps {
  speaker: 'gemini' | 'you' | 'quiet';
  getSpectrum?: () => Uint8Array | null;
  sampleRate?: number;
  qaLevels?: number[] | null;
}

/** 40x16 compact ruler for the 360x200 Document PiP HUD top bar. */
export function MiniRulerCanvas({
  speaker,
  getSpectrum,
  sampleRate = 16000,
  qaLevels = null,
}: MiniRulerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<Float32Array>(new Float32Array(5));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const win = canvas.ownerDocument.defaultView ?? window;
    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    const cssW = 40;
    const cssH = 16;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;

    let rafId = 0;

    const draw = () => {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const bins = getSpectrum ? getSpectrum() : null;
      const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim() || '#bcf053';
      const ink = getComputedStyle(canvas).getPropertyValue('--text-primary').trim() || '#ecf0e8';
      const line = getComputedStyle(canvas).getPropertyValue('--border').trim() || '#212e26';
      const color = speaker === 'gemini' ? accent : speaker === 'you' ? ink : line;
      const tickCount = 5;
      const center = 2;

      for (let i = 0; i < tickCount; i++) {
        const dist = Math.abs(i - center) / 2;
        let target = 0;
        if (qaLevels && qaLevels.length > 0) {
          target = qaLevels[i % qaLevels.length] ?? 0;
        } else if (bins && speaker !== 'quiet') {
          target = sampleLogSpectrum(bins, sampleRate, dist);
        }

        const prev = smoothedRef.current[i];
        const next = qaLevels ? target : prev + (target - prev) * (target > prev ? ATTACK : RELEASE);
        smoothedRef.current[i] = next < 0.01 ? 0 : next;

        const h = Math.max(3, Math.min(cssH, 3 + smoothedRef.current[i] * 13));
        const x = 4 + i * 8;
        ctx.fillStyle = smoothedRef.current[i] > 0.03 ? color : line;
        ctx.fillRect(x, cssH - h, 2, h);
      }

      ctx.restore();
      if (!qaLevels) {
        rafId = win.requestAnimationFrame(draw);
      }
    };

    rafId = win.requestAnimationFrame(draw);
    return () => win.cancelAnimationFrame(rafId);
  }, [speaker, getSpectrum, sampleRate, qaLevels]);

  return (
    <canvas
      ref={canvasRef}
      className="mini-ruler-canvas"
      width={40}
      height={16}
      aria-hidden="true"
    />
  );
}
