/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import type { GroundingSource } from './grounding.js';

export const LIVE_API_VERSION: string;
export const LIVE_API_DEFAULT_HOST: string;
export const LIVE_THINKING_LEVEL: string | null;
export const LIVE_HANDSHAKE_TIMEOUT_MS: number;
export const GOOGLE_SEARCH_TOOL: Readonly<{ type: 'google_search' }>;

export function stripLiveTranscriptMarkers(text: unknown): string;
export function inferStepRole(
  step: Record<string, unknown> | null | undefined,
): '' | 'user' | 'model' | 'transcription' | 'thinker';

export function buildInteractionCreateEvent(options: {
  model: string;
  systemInstruction?: string;
  voiceName?: string;
  thinkingLevel?: string | null;
  enableSearch?: boolean;
}): Record<string, unknown>;

export function buildInteractionUpdateEvent(
  systemInstruction: string,
  tools?: Array<Record<string, unknown>>,
): Record<string, unknown>;

export function buildAudioAppendEvent(base64Pcm16: string): {
  event_type: 'input.audio.append';
  data: string;
};

export function buildVideoAppendEvent(
  base64Jpeg: string,
  mimeType?: string,
): {
  event_type: 'input.video.append';
  mime_type: string;
  data: string;
};

export function buildInteractionDisconnectEvent(): {
  event_type: 'interaction.disconnect';
};

export function appendNotesToSystemInstruction(
  baseInstruction: string,
  notes: readonly string[],
): string;

export function extractLiveSearchStepGrounding(
  step: Record<string, unknown>,
  pendingQueries?: readonly string[],
): { queries: string[]; sources: GroundingSource[] };

export function decodeLiveSocketMessage(raw: unknown): Promise<string | null>;

export function diffUserAsrText(
  prev: string,
  next: string,
): { emit: string; nextState: string };

export interface LiveEventNormalizerCallbacks {
  onReady?: (interactionId: string | null) => void;
  onAudio?: (base64Pcm24k: string, sampleRate: number) => void;
  onInputTranscription?: (text: string, finished: boolean) => void;
  onOutputTranscription?: (text: string, finished: boolean) => void;
  onInterrupted?: () => void;
  onTurnComplete?: () => void;
  onGrounding?: (sources: GroundingSource[], queries: string[]) => void;
  onError?: (err: { code?: number | string; message: string; raw: unknown }) => void;
  onCompleted?: (eventType: string) => void;
}

export function createLiveEventNormalizer(callbacks?: LiveEventNormalizerCallbacks): {
  handleEvent: (payload: unknown) => void;
  isReady: () => boolean;
};
