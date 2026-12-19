/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Persistent lighting and background settings for the Mesh Avatar stage.

import { DEFAULT_LIGHTING, parseLighting, type LightingSettings } from 'mesh-avatar';

const LIGHTING_KEY = 'coworking-avatar-lighting';
const BG_KEY = 'coworking-avatar-bg';

export const DEFAULT_AVATAR_BG = 'studio';
// Matches --bg in styles.css; the studio viewport paints its own token colour underneath.
export const DEFAULT_STAGE_BG = '#030b06';

export function loadAvatarLighting(): LightingSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_LIGHTING };
  try {
    const raw = window.localStorage.getItem(LIGHTING_KEY);
    if (!raw) return { ...DEFAULT_LIGHTING };
    return parseLighting(JSON.parse(raw)) ?? { ...DEFAULT_LIGHTING };
  } catch {
    return { ...DEFAULT_LIGHTING };
  }
}

export function saveAvatarLighting(settings: LightingSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LIGHTING_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors.
  }
}

export function loadAvatarBg(): string {
  if (typeof window === 'undefined') return DEFAULT_AVATAR_BG;
  try {
    const saved = window.localStorage.getItem(BG_KEY);
    if (saved) return saved;
  } catch {
    // Ignore storage errors.
  }
  return DEFAULT_AVATAR_BG;
}

export function saveAvatarBg(bg: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BG_KEY, bg);
  } catch {
    // Ignore storage errors.
  }
}

export function resolveAvatarBgColor(bg: string): string | undefined {
  if (bg === 'transparent') return 'transparent';
  if (bg === 'studio') return DEFAULT_STAGE_BG;
  if (/^#[0-9a-fA-F]{6}$/.test(bg)) return bg;
  return DEFAULT_STAGE_BG;
}

export function spectrumRmsLevel(bins: Uint8Array | null, gain = 1.6): number {
  if (!bins || bins.length === 0) return 0;
  let sum = 0;
  const count = Math.min(48, bins.length);
  for (let i = 1; i < count; i++) {
    const v = bins[i] / 255;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, count - 1));
  return Math.max(0, Math.min(1, (rms - 0.03) * gain * 1.9));
}
