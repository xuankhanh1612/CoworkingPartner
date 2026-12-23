/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Ready-made arrangements of the live stage, remembered on this device.

export type StageLayout = 'miko' | 'duo' | 'screen';

export interface StageLayoutPrefs {
  /** How the two avatars share the stage. */
  avatars: 'miko' | 'duo';
  /** Give a shared screen the whole width; has no effect without one. */
  bigScreen: boolean;
}

export const STAGE_LAYOUT_STORAGE_KEY = 'coworking-partner-stage-layout';
export const DEFAULT_STAGE_LAYOUT: StageLayoutPrefs = { avatars: 'duo', bigScreen: false };

export function parseStageLayout(raw: string | null): StageLayoutPrefs {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<StageLayoutPrefs> | null;
    return {
      avatars: value?.avatars === 'miko' ? 'miko' : 'duo',
      bigScreen: value?.bigScreen === true,
    };
  } catch {
    return DEFAULT_STAGE_LAYOUT;
  }
}

export function resolveStageLayout(prefs: StageLayoutPrefs, hasScreen: boolean): StageLayout {
  return hasScreen && prefs.bigScreen ? 'screen' : prefs.avatars;
}

/** Choosing an avatar layout without a shared screen keeps the big-screen choice for later. */
export function chooseStageLayout(
  prefs: StageLayoutPrefs,
  layout: StageLayout,
  hasScreen: boolean,
): StageLayoutPrefs {
  if (layout === 'screen') return { ...prefs, bigScreen: true };
  return { avatars: layout, bigScreen: hasScreen ? false : prefs.bigScreen };
}

export function loadStageLayout(): StageLayoutPrefs {
  try {
    return parseStageLayout(window.localStorage.getItem(STAGE_LAYOUT_STORAGE_KEY));
  } catch {
    return DEFAULT_STAGE_LAYOUT;
  }
}

export function saveStageLayout(prefs: StageLayoutPrefs): void {
  try {
    window.localStorage.setItem(STAGE_LAYOUT_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Storage blocked: the choice lasts for this visit.
  }
}
