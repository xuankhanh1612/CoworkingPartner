/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
export interface InochiAnimationGroups {
  idleAnimations?: string[];
  idleAnimationProfiles?: Record<string, { type?: string; weight?: number }>;
  reactionAnimations?: Record<string, string[]>;
  emotionAnimations?: Record<string, string[]>;
}

export interface InochiController {
  mount: (canvas: HTMLCanvasElement) => Promise<void> | void;
  unmount: () => Promise<void> | void;
  loadModel: (modelUrl: string, motionUrl?: string) => Promise<void>;
  configureAnimationGroups?: (groups: InochiAnimationGroups) => Promise<void> | void;
  playIdleAnimations?: (names: string[], options?: { shuffle?: boolean }) => Promise<void> | void;
  playEmotionAnimation?: (emotion: string) => Promise<void> | void;
  setParameter?: (parameterId: string, value: number) => Promise<void> | void;
  setParameterVector?: (parameterId: string, valueX: number, valueY: number) => Promise<void> | void;
  setEyeBlinkValue?: (
    valueLeft: number,
    valueRight?: number,
    options?: { manual?: boolean },
  ) => Promise<void> | void;
  setExpressionPreset?: (name: string, options?: { weight?: number }) => Promise<void> | void;
  setLipSyncValue?: (
    value: number,
    options?: { viseme?: 'neutral' | 'a' | 'i' | 'u' | 'e' | 'o'; immediate?: boolean },
  ) => Promise<void> | void;
  setCameraTransform: (x: number, y: number, scale: number) => Promise<void> | void;
  resize: (width: number, height: number, dpr: number) => Promise<void> | void;
}

export function createInochi2DController(options: {
  wasmUrl: string;
  debug?: boolean;
}): Promise<InochiController>;
