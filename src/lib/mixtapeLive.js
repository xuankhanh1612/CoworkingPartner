/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Shared Live Interactions API (iAPI) wire helpers for the unified Gemini Live Duplex audio + vision
// model (`models/gemini-live-duplex-1`).
// Used symmetrically by both `server.js` (Node `ws`) and `src/lib/browserGemini.ts`
// (browser `WebSocket`, intercepted by the AI Studio iframe proxy).

import { extractGroundingSources, formatSourceLabel, sanitizeHttpUrl } from './grounding.js';

export const LIVE_API_VERSION = 'v1beta';
export const LIVE_API_DEFAULT_HOST = 'generativelanguage.googleapis.com';
export const LIVE_THINKING_LEVEL = null;
export const LIVE_HANDSHAKE_TIMEOUT_MS = 20_000;
export const GOOGLE_SEARCH_TOOL = Object.freeze({ type: 'google_search' });

/**
 * Returns true if a base64 PCM16 buffer contains only digital silence (`[-threshold, threshold]`),
 * filtering Gemini Live Duplex's continuous 24 kHz silence stream so playback queues & speaking indicators stay accurate.
 * @param {string} b64
 * @param {number} [threshold]
 * @returns {boolean}
 */
export function isSilentBase64Pcm16(b64, threshold = 2) {
  if (!b64) return true;
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    const len = buf.length & ~1;
    if (len === 0) return true;
    for (let i = 0; i < len; i += 2) {
      const sample = buf.readInt16LE(i);
      if (sample > threshold || sample < -threshold) return false;
    }
    return true;
  }
  const bin = atob(b64);
  const len = bin.length & ~1;
  if (len === 0) return true;
  for (let i = 0; i < len; i += 2) {
    const u16 = bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8);
    const sample = u16 >= 0x8000 ? u16 - 0x10000 : u16;
    if (sample > threshold || sample < -threshold) return false;
  }
  return true;
}

const TRANSCRIPT_MARKER_RE = /[\u{1F4AC}\u{1F4DD}]/gu;
const EDGE_PUNCT_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const textDecoder = new TextDecoder();

/**
 * Strips Gemini Live Duplex live transcript emoji markers without dropping leading spaces.
 * @param {unknown} text
 * @returns {string}
 */
export function stripLiveTranscriptMarkers(text) {
  return String(text ?? '').replace(TRANSCRIPT_MARKER_RE, '');
}

/**
 * Normalizes a `step.start` payload into a speaker/channel role.
 * @param {Record<string, unknown> | null | undefined} step
 * @returns {'' | 'user' | 'model' | 'transcription' | 'thinker'}
 */
export function inferStepRole(step) {
  if (!step || typeof step !== 'object') return '';
  if (step.role === 'user' || step.type === 'user_input') return 'user';
  if (step.role === 'model' || step.type === 'model_output') return 'model';
  if (step.type === 'transcription') return 'transcription';
  if (step.type === 'thinker_invocation' || step.type === 'thought') return 'thinker';
  return '';
}

/**
 * Builds the initial `interaction.create` wire payload for full-duplex Gemini Live Duplex Vision.
 * Intentionally omits `audio_config` / `vad_mode` and sets `store: false`.
 * @param {{
 *   model: string;
 *   systemInstruction?: string;
 *   voiceName?: string;
 *   thinkingLevel?: string | null;
 *   enableSearch?: boolean;
 * }} options
 * @returns {Record<string, unknown>}
 */
export function buildInteractionCreateEvent({
  model,
  systemInstruction = '',
  voiceName = '',
  thinkingLevel = LIVE_THINKING_LEVEL,
  enableSearch = false,
}) {
  /** @type {Record<string, unknown>} */
  const payload = {
    event_type: 'interaction.create',
    model: String(model || '').trim(),
    store: false,
  };

  const cleanInstruction = typeof systemInstruction === 'string' ? systemInstruction.trim() : '';
  if (cleanInstruction) {
    payload.system_instruction = cleanInstruction;
  }

  /** @type {Record<string, unknown>} */
  const generationConfig = {};
  if (typeof thinkingLevel === 'string' && thinkingLevel.trim()) {
    generationConfig.thinking_level = thinkingLevel.trim();
  }
  if (typeof voiceName === 'string' && voiceName.trim()) {
    generationConfig.speech_config = [{ voice: voiceName.trim() }];
  }
  if (Object.keys(generationConfig).length > 0) {
    payload.generation_config = generationConfig;
  }

  if (enableSearch) {
    payload.tools = [{ type: 'google_search' }];
  }

  return payload;
}

/**
 * Builds a mid-session `interaction.update` event (`system_instruction` and optional `tools`).
 * Avoids discrete `input` turns that abort full-duplex Gemini Live Duplex with `1007`.
 * @param {string} systemInstruction
 * @param {Array<Record<string, unknown>>} [tools]
 * @returns {Record<string, unknown>}
 */
export function buildInteractionUpdateEvent(systemInstruction, tools) {
  /** @type {Record<string, unknown>} */
  const payload = {
    event_type: 'interaction.update',
    system_instruction: String(systemInstruction ?? ''),
  };
  if (Array.isArray(tools)) {
    payload.tools = tools;
  }
  return payload;
}

/**
 * Builds a streaming 16 kHz PCM16 base64 microphone chunk event (`input.audio.append`).
 * @param {string} base64Pcm16
 * @returns {{ event_type: 'input.audio.append'; data: string }}
 */
export function buildAudioAppendEvent(base64Pcm16) {
  return {
    event_type: 'input.audio.append',
    data: base64Pcm16,
  };
}

/**
 * Builds a streaming JPEG screen-share frame event (`input.video.append`).
 * Supported directly on the unified Gemini Live Duplex model (`models/gemini-live-duplex-1`).
 * @param {string} base64Jpeg
 * @param {string} [mimeType]
 * @returns {{ event_type: 'input.video.append'; mime_type: string; data: string }}
 */
export function buildVideoAppendEvent(base64Jpeg, mimeType = 'image/jpeg') {
  return {
    event_type: 'input.video.append',
    mime_type: mimeType,
    data: base64Jpeg,
  };
}

/**
 * Builds a graceful `interaction.disconnect` teardown event.
 * @returns {{ event_type: 'interaction.disconnect' }}
 */
export function buildInteractionDisconnectEvent() {
  return { event_type: 'interaction.disconnect' };
}

/**
 * Appends active screen/session notes into the base system instruction for `interaction.update`.
 * @param {string} baseInstruction
 * @param {readonly string[]} notes
 * @returns {string}
 */
export function appendNotesToSystemInstruction(baseInstruction, notes) {
  const clean = (Array.isArray(notes) ? notes : [])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(-6);
  if (clean.length === 0) return baseInstruction;
  return `${baseInstruction}\n\nCurrent session status updates:\n${clean.map((line) => `- ${line}`).join('\n')}`;
}

/**
 * Extracts sanitized search grounding sources and queries from an Interactions API
 * `google_search_result` step (and falls back to standard `groundingMetadata` when present).
 * @param {Record<string, unknown>} step
 * @param {readonly string[]} pendingQueries
 * @returns {{ queries: string[]; sources: Array<{ uri: string; title: string; domain: string; query: string }> }}
 */
export function extractLiveSearchStepGrounding(step, pendingQueries = []) {
  const queries = [];
  const seenQueries = new Set();
  const addQuery = (raw) => {
    if (typeof raw !== 'string') return;
    const cleaned = raw.trim();
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seenQueries.has(key)) return;
    seenQueries.add(key);
    queries.push(cleaned);
  };

  for (const q of pendingQueries) addQuery(q);

  const stepMeta = step?.grounding_metadata || step?.groundingMetadata;
  if (stepMeta && typeof stepMeta === 'object') {
    const normalized = extractGroundingSources(stepMeta);
    for (const q of normalized.queries) addQuery(q);
    if (normalized.sources.length > 0) {
      return { queries, sources: normalized.sources };
    }
  }

  const primaryQuery = queries[0] || '';
  const items = Array.isArray(step?.result) ? step.result : [];
  const sources = [];
  const seenUris = new Set();
  const seenLabels = new Set();

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const uri = sanitizeHttpUrl(rec.url ?? rec.uri);
    if (!uri) continue;
    const normUri = uri.replace(/\/$/, '');
    if (seenUris.has(normUri)) continue;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const domain = typeof rec.domain === 'string' ? rec.domain.trim() : '';
    const displayLabel = formatSourceLabel(uri, domain, title);
    const labelKey = displayLabel.toLowerCase();
    if (seenLabels.has(labelKey)) continue;
    seenUris.add(normUri);
    seenLabels.add(labelKey);
    sources.push({
      uri,
      title: title || displayLabel,
      domain: displayLabel,
      query: primaryQuery,
    });
  }

  return { queries, sources };
}

/**
 * Decodes browser or Node WebSocket message payloads into a UTF-8 JSON string.
 * @param {unknown} raw
 * @returns {Promise<string | null>}
 */
export async function decodeLiveSocketMessage(raw) {
  if (typeof raw === 'string') return raw;
  if (raw instanceof ArrayBuffer) {
    return textDecoder.decode(new Uint8Array(raw));
  }
  if (ArrayBuffer.isView(raw)) {
    return textDecoder.decode(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength));
  }
  if (raw && typeof Blob !== 'undefined' && raw instanceof Blob) {
    return await raw.text();
  }
  if (Array.isArray(raw)) {
    const parts = raw.map((chunk) =>
      ArrayBuffer.isView(chunk)
        ? textDecoder.decode(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength))
        : String(chunk ?? ''),
    );
    return parts.join('');
  }
  return null;
}

function normWord(word) {
  return String(word || '').toLowerCase().replace(EDGE_PUNCT_RE, '');
}

/**
 * Extracts only the newly appended fragment when ASR delivers cumulative interim/final
 * hypotheses so append-only captions never repeat earlier words.
 * @param {string} prev
 * @param {string} next
 * @returns {{ emit: string; nextState: string }}
 */
export function diffUserAsrText(prev, next) {
  const prevTrim = prev.trim();
  const nextTrim = next.trim();
  if (!nextTrim) return { emit: '', nextState: prev };
  if (!prevTrim) return { emit: next, nextState: nextTrim };

  const lowerPrev = prevTrim.toLowerCase();
  const lowerNext = nextTrim.toLowerCase();
  if (lowerNext === lowerPrev) {
    return { emit: '', nextState: nextTrim };
  }
  if (lowerNext.startsWith(lowerPrev)) {
    return { emit: nextTrim.slice(prevTrim.length), nextState: nextTrim };
  }

  const prevWords = prevTrim.split(/\s+/);
  const nextWords = nextTrim.split(/\s+/);
  const firstPrev = normWord(prevWords[0]);
  const firstNext = normWord(nextWords[0]);
  const looksCumulative = Boolean(
    firstPrev && firstNext && (firstNext.startsWith(firstPrev) || firstPrev.startsWith(firstNext)),
  );
  if (looksCumulative) {
    if (nextWords.length <= prevWords.length) {
      return { emit: '', nextState: nextTrim };
    }
    return { emit: ` ${nextWords.slice(prevWords.length).join(' ')}`, nextState: nextTrim };
  }

  return { emit: next, nextState: `${prevTrim} ${nextTrim}`.trim() };
}

/**
 * Creates a stateful inbound Live Interactions event normalizer for one WebSocket session.
 * @param {{
 *   onReady?: (interactionId: string | null) => void;
 *   onAudio?: (base64Pcm24k: string, sampleRate: number) => void;
 *   onInputTranscription?: (text: string, finished: boolean) => void;
 *   onOutputTranscription?: (text: string, finished: boolean) => void;
 *   onInterrupted?: () => void;
 *   onTurnComplete?: () => void;
 *   onGrounding?: (sources: Array<{ uri: string; title: string; domain: string; query: string }>, queries: string[]) => void;
 *   onError?: (err: { code?: number | string; message: string; raw: unknown }) => void;
 *   onCompleted?: (eventType: string) => void;
 * }} callbacks
 */
export function createLiveEventNormalizer(callbacks = {}) {
  /** @type {Map<number, { role: string; type: string; hasAudio: boolean }>} */
  const steps = new Map();
  /** @type {Map<string | number, string>} */
  const asrBuffers = new Map();
  /** @type {Map<string, { sampleRate: number }>} */
  const outputAudioStreams = new Map();
  /** @type {Map<string, 'user' | 'model'>} */
  const transcriptSources = new Map();
  /** @type {Map<string, string>} */
  const transcriptBuffers = new Map();
  /** @type {Set<string>} */
  const activeModelTranscriptIds = new Set();
  /** @type {Set<string>} */
  const interruptedTranscriptIds = new Set();
  /** @type {string[]} */
  let pendingSearchQueries = [];
  let activeModelStep = -1;
  let readyEmitted = false;
  let sawExplicitAsr = false;

  /**
   * @param {unknown} mimeType
   * @param {number} fallback
   */
  function parsePcmSampleRate(mimeType, fallback = 24000) {
    if (typeof mimeType === 'string') {
      const match = mimeType.match(/;\s*rate\s*=\s*(\d+)/i);
      if (match) {
        const parsed = Number(match[1]);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    }
    return fallback;
  }

  /**
   * @param {Record<string, unknown>} event
   * @returns {'user' | 'model'}
   */
  function inferTranscriptSource(event) {
    const raw = String(event.source || event.role || event.speaker || '').toLowerCase();
    if (raw === 'user' || raw === 'human' || raw === 'client') return 'user';
    if (raw === 'model' || raw === 'assistant') return 'model';
    const streamId = typeof event.stream_id === 'string' ? event.stream_id.toLowerCase() : '';
    if (streamId === 'mic' || streamId.startsWith('in_')) return 'user';
    return 'model';
  }

  /** @param {unknown} payload */
  function handleEvent(payload) {
    if (!payload || typeof payload !== 'object') return;
    const event = /** @type {Record<string, unknown>} */ (payload);
    const eventType = typeof event.event_type === 'string' ? event.event_type : '';

    switch (eventType) {
      case 'interaction.created':
      case 'interaction.connected': {
        if (!readyEmitted) {
          readyEmitted = true;
          const id =
            typeof event.interaction_id === 'string'
              ? event.interaction_id
              : typeof event.id === 'string'
                ? event.id
                : null;
          callbacks.onReady?.(id);
        }
        return;
      }

      case 'step.start': {
        const index = typeof event.index === 'number' ? event.index : -1;
        const step =
          event.step && typeof event.step === 'object'
            ? /** @type {Record<string, unknown>} */ (event.step)
            : {};
        const role = inferStepRole(step);
        const type = typeof step.type === 'string' ? step.type : '';
        if (index >= 0) {
          steps.set(index, { role, type, hasAudio: false });
          if (type === 'content' && role === 'model') {
            activeModelStep = index;
          }
        }
        return;
      }

      case 'step.delta': {
        const index = typeof event.index === 'number' ? event.index : -1;
        const delta =
          event.delta && typeof event.delta === 'object'
            ? /** @type {Record<string, unknown>} */ (event.delta)
            : null;
        if (!delta) return;

        let info = steps.get(index);
        if (!info) {
          info = { role: '', type: '', hasAudio: false };
          if (index >= 0) steps.set(index, info);
        }

        if (delta.playback_interruption || delta.interrupted) {
          callbacks.onInterrupted?.();
        }

        const deltaType = typeof delta.type === 'string' ? delta.type : '';

        if (deltaType === 'audio') {
          const transcript = stripLiveTranscriptMarkers(delta.transcript);
          if (info.role === 'user') {
            if (transcript && !sawExplicitAsr) {
              callbacks.onInputTranscription?.(transcript, false);
            }
            return;
          }

          const hasData = typeof delta.data === 'string' && delta.data.length > 0;
          if (hasData) {
            if (!info.role) info.role = 'model';
            info.hasAudio = true;
            if (index >= 0) activeModelStep = index;
            if (!isSilentBase64Pcm16(/** @type {string} */ (delta.data), 2)) {
              const rate = typeof delta.sample_rate === 'number' && delta.sample_rate > 0 ? delta.sample_rate : 24000;
              callbacks.onAudio?.(/** @type {string} */ (delta.data), rate);
            }
          }

          if (transcript) {
            // Over WebRTC, model audio arrives on the RTP track rather than delta.data,
            // so default audio deltas without an explicit user role to 'model'.
            const effectiveRole = info.role || 'model';
            if (effectiveRole === 'user') {
              if (!sawExplicitAsr) callbacks.onInputTranscription?.(transcript, false);
            } else {
              callbacks.onOutputTranscription?.(transcript, false);
            }
          }
          return;
        }

        if (deltaType === 'transcription') {
          if (typeof delta.text !== 'string' || !delta.text) return;
          const cleaned = stripLiveTranscriptMarkers(delta.text);
          if (!cleaned) return;
          sawExplicitAsr = true;

          const rawKind = typeof delta.transcription_type === 'string'
            ? delta.transcription_type.toLowerCase()
            : '';
          const isFinal = rawKind === 'final' || delta.is_final === true;
          const key = index >= 0 ? index : 'default';
          const prev = asrBuffers.get(key) || '';
          const { emit, nextState } = diffUserAsrText(prev, cleaned);
          if (isFinal) {
            asrBuffers.delete(key);
          } else {
            asrBuffers.set(key, nextState);
          }
          if (emit.trim()) {
            callbacks.onInputTranscription?.(emit, isFinal);
          }
          return;
        }

        if (deltaType === 'text') {
          const text = stripLiveTranscriptMarkers(delta.text);
          if (!text) return;
          if (info.role === 'thinker') return;
          if (info.role === 'user') {
            if (!sawExplicitAsr) callbacks.onInputTranscription?.(text, false);
            return;
          }
          if (info.role === 'model') {
            callbacks.onOutputTranscription?.(text, false);
          }
          return;
        }

        return;
      }

      case 'step.stop': {
        const index = typeof event.index === 'number' ? event.index : -1;
        asrBuffers.delete(index);
        if (index >= 0 && index === activeModelStep) {
          activeModelStep = -1;
          callbacks.onTurnComplete?.();
        }
        return;
      }

      case 'step': {
        const stepType = typeof event.type === 'string' ? event.type : '';
        if (stepType === 'google_search_call') {
          const args =
            event.arguments && typeof event.arguments === 'object'
              ? /** @type {Record<string, unknown>} */ (event.arguments)
              : null;
          const rawQueries = Array.isArray(args?.queries)
            ? args.queries
            : Array.isArray(event.queries)
              ? event.queries
              : [];
          const cleanQueries = rawQueries
            .filter((q) => typeof q === 'string' && q.trim().length > 0)
            .map((q) => q.trim());
          if (cleanQueries.length > 0) {
            pendingSearchQueries = cleanQueries;
            callbacks.onGrounding?.([], cleanQueries);
          }
          return;
        }
        if (stepType === 'google_search_result') {
          const extracted = extractLiveSearchStepGrounding(event, pendingSearchQueries);
          pendingSearchQueries = [];
          if (extracted.sources.length > 0 || extracted.queries.length > 0) {
            callbacks.onGrounding?.(extracted.sources, extracted.queries);
          }
          return;
        }
        return;
      }

      case 'output.audio.start': {
        const streamId = typeof event.stream_id === 'string' && event.stream_id ? event.stream_id : 'default';
        const fallbackRate =
          typeof event.sample_rate === 'number' && event.sample_rate > 0 ? event.sample_rate : 24000;
        outputAudioStreams.set(streamId, {
          sampleRate: parsePcmSampleRate(event.mime_type, fallbackRate),
        });
        return;
      }

      case 'output.audio.append': {
        const streamId = typeof event.stream_id === 'string' && event.stream_id ? event.stream_id : 'default';
        const data = typeof event.data === 'string' ? event.data : '';
        if (data && !isSilentBase64Pcm16(data, 2)) {
          const rate =
            (typeof event.sample_rate === 'number' && event.sample_rate > 0
              ? event.sample_rate
              : outputAudioStreams.get(streamId)?.sampleRate) || 24000;
          callbacks.onAudio?.(data, rate);
        }
        return;
      }

      case 'output.audio.stop':
      case 'output.audio.end': {
        const streamId = typeof event.stream_id === 'string' && event.stream_id ? event.stream_id : 'default';
        const hadStream = outputAudioStreams.delete(streamId);
        if (hadStream && outputAudioStreams.size === 0 && activeModelTranscriptIds.size === 0) {
          callbacks.onTurnComplete?.();
        }
        return;
      }

      case 'output.transcript.start': {
        const tid = typeof event.transcript_id === 'string' && event.transcript_id ? event.transcript_id : 'default';
        const source = inferTranscriptSource(event);
        transcriptSources.set(tid, source);
        transcriptBuffers.delete(tid);
        interruptedTranscriptIds.delete(tid);
        if (source === 'model') {
          activeModelTranscriptIds.add(tid);
        }
        return;
      }

      case 'output.transcript.delta': {
        const tid = typeof event.transcript_id === 'string' && event.transcript_id ? event.transcript_id : 'default';
        if (interruptedTranscriptIds.has(tid)) return;
        const cleaned = stripLiveTranscriptMarkers(event.text);
        if (!cleaned) return;

        const source = transcriptSources.get(tid) || inferTranscriptSource(event);
        if (!transcriptSources.has(tid)) {
          transcriptSources.set(tid, source);
        }
        const rawKind =
          typeof event.transcription_type === 'string' ? event.transcription_type.toLowerCase() : '';
        const isFinal = rawKind === 'final' || event.is_final === true;
        const prev = transcriptBuffers.get(tid) || '';
        const { emit, nextState } = diffUserAsrText(prev, cleaned);
        transcriptBuffers.set(tid, nextState);

        if (source === 'user') {
          sawExplicitAsr = true;
          if (emit.trim()) {
            callbacks.onInputTranscription?.(emit, isFinal);
          }
        } else {
          activeModelTranscriptIds.add(tid);
          if (emit.trim()) {
            callbacks.onOutputTranscription?.(emit, isFinal);
          }
        }
        return;
      }

      case 'output.transcript.stop': {
        const tid = typeof event.transcript_id === 'string' && event.transcript_id ? event.transcript_id : 'default';
        transcriptSources.delete(tid);
        transcriptBuffers.delete(tid);
        interruptedTranscriptIds.delete(tid);
        const wasActiveModel = activeModelTranscriptIds.delete(tid);
        if (wasActiveModel && activeModelTranscriptIds.size === 0) {
          callbacks.onTurnComplete?.();
        }
        return;
      }

      case 'output.interrupted': {
        for (const tid of activeModelTranscriptIds) {
          interruptedTranscriptIds.add(tid);
        }
        activeModelTranscriptIds.clear();
        callbacks.onInterrupted?.();
        return;
      }

      case 'playback_interruption':
      case 'audio_truncation': {
        callbacks.onInterrupted?.();
        return;
      }

      case 'error': {
        const errObj =
          event.error && typeof event.error === 'object'
            ? /** @type {Record<string, unknown>} */ (event.error)
            : {};
        const code =
          typeof errObj.code === 'number' || typeof errObj.code === 'string'
            ? errObj.code
            : undefined;
        const message = String(errObj.message || event.message || 'Connection lost. Your transcript is saved.');
        callbacks.onError?.({ code, message, raw: event.error ?? event });
        return;
      }

      case 'interaction.completed':
      case 'interaction.cancelled': {
        callbacks.onCompleted?.(eventType);
        return;
      }

      default: {
        const rawGrounding = event.grounding_metadata || event.groundingMetadata;
        if (rawGrounding && typeof rawGrounding === 'object') {
          const extracted = extractGroundingSources(rawGrounding);
          if (extracted.sources.length > 0 || extracted.queries.length > 0) {
            callbacks.onGrounding?.(extracted.sources, extracted.queries);
          }
        }
        return;
      }
    }
  }

  return {
    handleEvent,
    isReady() {
      return readyEmitted;
    },
  };
}
