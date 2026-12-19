/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Clean QA preview fixtures activated ONLY when ?qa= is explicitly passed in the URL.
// Zero preview chrome or mock data ever appears on normal loads.

import { appendCaption, createCaptionState, type CaptionState } from './lib/captions.js';
import type { GroundingSource } from './lib/grounding.js';
import type { PinnedFrame } from './lib/recapMarkdown.js';
import { createMockSnapshotDataUrl, type MockCanvasVariant } from './components/MockArtboardCanvas.tsx';

export type QaMode =
  | 'live'
  | 'live-pip'
  | 'pip-hud'
  | 'post'
  | 'post-empty'
  | 'post-loading'
  | 'missing-key'
  | 'missing-key-modal'
  | 'mic-blocked'
  | 'mobile-live'
  | null;

const ALLOWED_QA_MODES = new Set<string>([
  'live',
  'live-pip',
  'pip-hud',
  'post',
  'post-empty',
  'post-loading',
  'missing-key',
  'missing-key-modal',
  'mic-blocked',
  'mobile-live',
]);

export function readQaMode(): QaMode {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('qa');
  if (!value || !ALLOWED_QA_MODES.has(value)) return null;
  return value as QaMode;
}

export function buildQaCaptions(): CaptionState {
  const start = 1_700_000_000_000;
  let state = createCaptionState();
  state = appendCaption(state, {
    speaker: 'you',
    text: 'does the hierarchy on this pricing card feel off',
    nowMs: start + 240_000,
    sessionStartMs: start,
  });
  state = appendCaption(state, {
    speaker: 'gemini',
    text: 'The price and the title are both 600. Drop the title to 500 and add 8px above the feature list.',
    nowMs: start + 243_000,
    sessionStartMs: start,
  });
  state = appendCaption(state, {
    speaker: 'you',
    text: 'ok trying that on Studio Pro now',
    nowMs: start + 246_000,
    sessionStartMs: start,
  });
  return state;
}

export const QA_SOURCES: GroundingSource[] = [
  {
    uri: 'https://www.figma.com/best-practices/typography-systems-in-figma',
    title: 'Typography systems in Figma',
    domain: 'figma.com/best-practices',
    query: 'card hierarchy weight',
  },
  {
    uri: 'https://m3.material.io/styles/typography/type-scale-tokens',
    title: 'Material type scale tokens',
    domain: 'm3.material.io/styles/…',
    query: 'material type scale',
  },
];

export const QA_TAKEAWAYS: string[] = [
  'Drop the Studio Pro card title from 600 to 500 so the $49 price owns the visual anchor.',
  'Increase the gap between price metadata and the feature list by 8px to group plan details cleanly.',
  'Keep the primary dark button strictly on the recommended tier and leave Starter as a 1px outline.',
  'Align body copy and metadata strictly to the 14px and 16px scale steps across both cards.',
];

export const QA_GEMINI_RULER_LEVELS = [0.82, 0.74, 0.56, 0.42, 0.34, 0.24, 0.16, 0.08, 0.03, 0];
export const QA_USER_RULER_LEVELS = [0.46, 0.38, 0.28, 0.18, 0.11, 0.05, 0.01, 0, 0, 0];
export const QA_MINI_RULER_LEVELS = [0.35, 0.72, 0.92, 0.65, 0.3];

export function buildQaPins(): PinnedFrame[] {
  const variants: Array<{
    variant: MockCanvasVariant;
    timestampSec: number;
    captions: Array<{ speaker: 'you' | 'gemini'; text: string }>;
  }> = [
    {
      variant: 'pricing-card',
      timestampSec: 252,
      captions: [
        { speaker: 'you', text: 'does the hierarchy on this card feel off' },
        { speaker: 'gemini', text: 'Drop the title to 500 so the price leads.' },
      ],
    },
    {
      variant: 'type-scale',
      timestampSec: 518,
      captions: [
        { speaker: 'you', text: 'checking if the label step reads cleanly' },
        { speaker: 'gemini', text: '14px medium holds up well against the body.' },
      ],
    },
    {
      variant: 'mobile-nav',
      timestampSec: 740,
      captions: [
        { speaker: 'you', text: 'opened up the nav link gap to 24px' },
        { speaker: 'gemini', text: 'Much calmer. Leave the yellow action alone on the right.' },
      ],
    },
  ];

  return variants.map((item, idx) => ({
    id: `qa-pin-${idx + 1}`,
    imageUrl: createMockSnapshotDataUrl(item.variant),
    timestampSec: item.timestampSec,
    captions: item.captions,
  }));
}
