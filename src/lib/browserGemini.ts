/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// WebRTC-only Live Interactions API (iAPI) transport (`RTCPeerConnection` + `events`
// RTCDataChannel, signaled via server.js `POST /api/live/webrtc/start`).

import { canOpenKeyPicker, isApiKeyError } from './aistudioKey.ts';
import type { GroundingSource } from './grounding.js';
import {
  buildInteractionDisconnectEvent,
  createLiveEventNormalizer,
  decodeLiveSocketMessage,
  LIVE_HANDSHAKE_TIMEOUT_MS,
} from './mixtapeLive.js';
import {
  DEFAULT_FOCUS,
  DEFAULT_VOICE,
  FOCUS_IDS,
  type FocusId,
} from './voices.js';

import { DEFAULT_LANGUAGE, normalizeLanguage, type LanguageCode } from './languages.js';

export interface LiveSessionConfig {
  focus: FocusId;
  voiceName: string;
  enableSearch: boolean;
  hasScreen: boolean;
  language?: LanguageCode;
  micTrack?: MediaStreamTrack | null;
  videoTrack?: MediaStreamTrack | null;
}

export interface BrowserLiveCallbacks {
  onReady: () => void;
  onRemoteStream?: (stream: MediaStream) => void;
  onAudio: (base64Pcm: string) => void;
  onInputTranscription: (text: string, finished: boolean) => void;
  onOutputTranscription: (text: string, finished: boolean) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onGrounding: (sources: GroundingSource[], queries: string[]) => void;
  onError: (info: { isKeyError: boolean; message: string; code?: string }) => void;
  onClosed: () => void;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const KEY_ERROR_MESSAGE =
  'The live service rejected this request or is temporarily out of quota. Your transcript is saved.';

function applyDetailHint(track: MediaStreamTrack | null): void {
  if (!track || !('contentHint' in track)) return;
  try {
    track.contentHint = 'detail';
  } catch {
    // Ignore read-only contentHint implementations.
  }
}

async function applyScreenVideoSenderParams(sender: RTCRtpSender | null): Promise<void> {
  if (!sender || !sender.getParameters || !sender.setParameters) return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.degradationPreference = 'maintain-resolution';
    params.encodings[0].scaleResolutionDownBy = 1.0;
    params.encodings[0].maxBitrate = 2_500_000;
    params.encodings[0].maxFramerate = 5;
    await sender.setParameters(params);
  } catch {
    // Some browsers reject subset encoding params; continue with defaults.
  }
}

export class BrowserLiveSession {
  private callbacks: BrowserLiveCallbacks;
  private pc: RTCPeerConnection | null = null;
  private videoSender: RTCRtpSender | null = null;
  private channels: RTCDataChannel[] = [];
  private sessionReady = false;
  private handshakeTimer: number | null = null;
  private fetchAbort: AbortController | null = null;
  private generation = 0;
  private disposed = false;
  private currentConfig: LiveSessionConfig = {
    focus: DEFAULT_FOCUS,
    voiceName: DEFAULT_VOICE,
    enableSearch: true,
    hasScreen: true,
    language: DEFAULT_LANGUAGE,
  };

  constructor(callbacks: BrowserLiveCallbacks) {
    this.callbacks = callbacks;
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== null) {
      window.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private promoteChannel(ch: RTCDataChannel, label: 'client' | 'server'): void {
    this.channels = this.channels.filter((c) => c !== ch);
    if (label === 'server') {
      this.channels.unshift(ch);
    } else {
      this.channels.push(ch);
    }
  }

  private closeCurrent(sendDisconnect = true): void {
    this.clearHandshakeTimer();
    if (this.fetchAbort) {
      this.fetchAbort.abort();
      this.fetchAbort = null;
    }
    this.sessionReady = false;
    if (sendDisconnect) {
      const openCh = this.channels.find((c) => c.readyState === 'open');
      if (openCh) {
        try {
          openCh.send(JSON.stringify(buildInteractionDisconnectEvent()));
        } catch {
          // Ignore teardown send errors.
        }
      }
    }
    const existingChannels = this.channels;
    this.channels = [];
    for (const ch of existingChannels) {
      ch.onopen = null;
      ch.onmessage = null;
      ch.onerror = null;
      ch.onclose = null;
      try {
        ch.close();
      } catch {
        // Ignore.
      }
    }
    const prev = this.pc;
    this.pc = null;
    this.videoSender = null;
    if (prev) {
      prev.ontrack = null;
      prev.ondatachannel = null;
      prev.onconnectionstatechange = null;
      try {
        prev.close();
      } catch {
        // Ignore already closed peers.
      }
    }
  }

  async connect(config: LiveSessionConfig, carryContext = ''): Promise<void> {
    const safeFocus = FOCUS_IDS.has(config.focus) ? config.focus : DEFAULT_FOCUS;
    const safeVoice = DEFAULT_VOICE;
    const nextConfig: LiveSessionConfig = {
      focus: safeFocus,
      voiceName: safeVoice,
      enableSearch: config.enableSearch === true,
      hasScreen: config.hasScreen !== false,
      language: normalizeLanguage(config.language),
      micTrack: config.micTrack ?? null,
      videoTrack: config.videoTrack ?? null,
    };

    const myGen = ++this.generation;
    this.disposed = false;
    this.currentConfig = nextConfig;
    this.closeCurrent(true);

    const remoteStream = new MediaStream();

    const normalizer = createLiveEventNormalizer({
      onReady: () => {
        if (myGen !== this.generation || this.disposed || this.sessionReady) return;
        this.clearHandshakeTimer();
        this.sessionReady = true;
        this.callbacks.onReady();
      },
      onAudio: (data) => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onAudio(data);
      },
      onInputTranscription: (text, finished) => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onInputTranscription(text, finished);
      },
      onOutputTranscription: (text, finished) => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onOutputTranscription(text, finished);
      },
      onInterrupted: () => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onInterrupted();
      },
      onTurnComplete: () => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onTurnComplete();
      },
      onGrounding: (sources, queries) => {
        if (myGen !== this.generation || this.disposed) return;
        this.callbacks.onGrounding(sources, queries);
      },
      onError: (err) => {
        if (myGen !== this.generation || this.disposed) return;
        this.closeCurrent(false);
        const keyErr = isApiKeyError(err);
        this.callbacks.onError({
          isKeyError: keyErr,
          message: keyErr ? KEY_ERROR_MESSAGE : 'Connection lost. Your transcript is saved.',
        });
      },
      onCompleted: () => {
        if (myGen !== this.generation || this.disposed) return;
        this.closeCurrent(false);
        this.callbacks.onClosed();
      },
    });

    const attachChannel = (ch: RTCDataChannel, label: 'client' | 'server') => {
      ch.binaryType = 'arraybuffer';
      ch.onopen = () => {
        if (myGen !== this.generation || this.disposed) return;
        this.promoteChannel(ch, label);
      };
      ch.onmessage = (event: MessageEvent) => {
        if (myGen !== this.generation || this.disposed) return;
        const raw = event.data;
        if (typeof raw === 'string') {
          try {
            normalizer.handleEvent(JSON.parse(raw));
          } catch {
            // Ignore malformed wire frames.
          }
          return;
        }
        void decodeLiveSocketMessage(raw).then((decoded) => {
          if (myGen !== this.generation || this.disposed || !decoded) return;
          try {
            normalizer.handleEvent(JSON.parse(decoded));
          } catch {
            // Ignore malformed wire frames.
          }
        });
      };
      ch.onclose = () => {
        if (myGen !== this.generation || this.disposed) return;
        if (this.channels.some((c) => c.readyState === 'open' || c.readyState === 'connecting')) return;
        this.closeCurrent(false);
        this.callbacks.onClosed();
      };
      this.promoteChannel(ch, label);
    };

    try {
      const peer = new RTCPeerConnection({
        bundlePolicy: 'max-bundle',
        iceServers: ICE_SERVERS,
      });
      this.pc = peer;

      this.handshakeTimer = window.setTimeout(() => {
        if (myGen !== this.generation || this.disposed || this.sessionReady || this.pc !== peer) {
          return;
        }
        this.closeCurrent(false);
        this.callbacks.onError({
          isKeyError: false,
          message: 'Timed out connecting to the live WebRTC session. Try again.',
        });
      }, LIVE_HANDSHAKE_TIMEOUT_MS);

      peer.ontrack = (ev) => {
        if (myGen !== this.generation || this.disposed || this.pc !== peer) return;
        if (ev.track.kind !== 'audio') return;
        if (!remoteStream.getTracks().some((t) => t.id === ev.track.id)) {
          remoteStream.addTrack(ev.track);
        }
        this.callbacks.onRemoteStream?.(remoteStream);
      };

      peer.onconnectionstatechange = () => {
        if (myGen !== this.generation || this.disposed || this.pc !== peer) return;
        if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
          this.closeCurrent(false);
          this.callbacks.onClosed();
        }
      };

      if (nextConfig.micTrack) {
        const audioSender = peer.addTrack(nextConfig.micTrack);
        const tr = peer.getTransceivers().find((t) => t.sender === audioSender);
        if (tr) tr.direction = 'sendrecv';
      } else {
        peer.addTransceiver('audio', { direction: 'sendrecv' });
      }

      if (nextConfig.videoTrack) {
        applyDetailHint(nextConfig.videoTrack);
        const videoSender = peer.addTrack(nextConfig.videoTrack);
        const tr = peer.getTransceivers().find((t) => t.sender === videoSender);
        if (tr) tr.direction = 'sendrecv';
        this.videoSender = videoSender;
        await applyScreenVideoSenderParams(videoSender);
      } else {
        const videoTr = peer.addTransceiver('video', { direction: 'sendrecv' });
        this.videoSender = videoTr.sender;
        await applyScreenVideoSenderParams(videoTr.sender);
      }

      attachChannel(peer.createDataChannel('events', { ordered: true }), 'client');
      peer.ondatachannel = (ev) => {
        if (myGen === this.generation && !this.disposed && this.pc === peer) {
          attachChannel(ev.channel, 'server');
        }
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const offerSdp = offer.sdp || peer.localDescription?.sdp || '';
      if (!offerSdp) {
        throw new Error('Browser produced an empty WebRTC SDP offer.');
      }
      if (myGen !== this.generation || this.disposed || this.pc !== peer) return;

      const abortController = new AbortController();
      this.fetchAbort = abortController;
      let resp: Response;
      try {
        resp = await fetch('/api/live/webrtc/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortController.signal,
          body: JSON.stringify({
            focus: nextConfig.focus,
            voiceName: nextConfig.voiceName,
            enableSearch: nextConfig.enableSearch,
            hasScreen: nextConfig.hasScreen,
            language: nextConfig.language ?? DEFAULT_LANGUAGE,
            carryContext: carryContext.trim().slice(0, 1200),
            offerSdp,
          }),
        });
      } catch (fetchErr) {
        if (abortController.signal.aborted) return;
        throw fetchErr;
      }
      if (this.fetchAbort === abortController) {
        this.fetchAbort = null;
      }
      const contentType = resp.headers.get('content-type') || '';
      const data = (contentType.includes('application/json')
        ? await resp.json().catch(() => null)
        : null) as
        | { ok?: boolean; answerSdp?: string; code?: string; isKeyError?: boolean; error?: string }
        | null;

      if (myGen !== this.generation || this.disposed || this.pc !== peer) return;
      if (!resp.ok || !data?.answerSdp) {
        const code = data?.code;
        const keyErr =
          canOpenKeyPicker() &&
          (Boolean(data?.isKeyError) || code === 'API_KEY_ERROR' || resp.status === 401);
        const message = data?.error || 'Could not connect to live WebRTC session. Try again.';
        this.closeCurrent(false);
        this.callbacks.onError({ isKeyError: keyErr, message, code });
        return;
      }

      await peer.setRemoteDescription({ type: 'answer', sdp: data.answerSdp });
    } catch (err) {
      if (myGen !== this.generation || this.disposed) return;
      this.closeCurrent(false);
      const keyErr = isApiKeyError(err);
      this.callbacks.onError({
        isKeyError: keyErr,
        message: keyErr
          ? KEY_ERROR_MESSAGE
          : 'Could not connect to live WebRTC session. Try again.',
      });
    }
  }

  async setVideoTrack(track: MediaStreamTrack | null): Promise<void> {
    this.currentConfig = { ...this.currentConfig, videoTrack: track, hasScreen: Boolean(track) };
    applyDetailHint(track);
    const sender =
      this.videoSender ||
      this.pc?.getSenders().find((s) => s.track && s.track.kind === 'video') ||
      null;
    if (!sender) return;
    try {
      await sender.replaceTrack(track);
      if (track) {
        await applyScreenVideoSenderParams(sender);
      }
    } catch {
      // Ignore track swap errors on closing peer connections.
    }
  }

  async reconfigure(update: {
    enableSearch?: boolean;
    hasScreen?: boolean;
    language?: LanguageCode;
    recentContext?: string;
  }): Promise<void> {
    const nextConfig: LiveSessionConfig = {
      ...this.currentConfig,
      enableSearch:
        typeof update.enableSearch === 'boolean'
          ? update.enableSearch
          : this.currentConfig.enableSearch,
      hasScreen:
        typeof update.hasScreen === 'boolean' ? update.hasScreen : this.currentConfig.hasScreen,
      language: update.language
        ? normalizeLanguage(update.language)
        : this.currentConfig.language,
    };
    await this.connect(nextConfig, update.recentContext || '');
  }

  sendAudio(_base64Pcm16?: string): void {
    // Audio streams directly over the negotiated WebRTC RTP track.
  }

  sendVideo(_base64Jpeg?: string): void {
    // Screen video streams directly over the negotiated WebRTC RTP track.
  }

  sendContext(_text?: string): void {
    // Turnless `models/gemini-live-duplex-1` rejects mid-stream `interaction.update` with 1007.
  }

  close(): void {
    this.disposed = true;
    this.generation++;
    this.closeCurrent(true);
  }
}
