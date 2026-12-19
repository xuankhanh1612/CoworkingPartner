/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Bidirectional live audio engine:
// - 16kHz mono PCM16 mic capture via AudioWorklet (with ScriptProcessor fallback)
// - 24kHz mono PCM16 gapless playback with instant <20ms barge-in interruption
// - Dual AnalyserNodes exposing live FFT spectra for both rulers

const MIC_TARGET_RATE = 16000;
const PLAYBACK_RATE = 24000;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
}

export class LiveAudioEngine {
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private fallbackNode: ScriptProcessorNode | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private silentSink: GainNode | null = null;

  private outputCtx: AudioContext | null = null;
  private outputGain: GainNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private remoteAudioEl: HTMLAudioElement | null = null;
  private remoteSource: MediaStreamAudioSourceNode | null = null;
  private remoteAnalyser: AnalyserNode | null = null;
  private remoteSilentSink: GainNode | null = null;
  private hasRemoteStream = false;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;

  private muted = false;
  private disposed = false;
  private startGen = 0;
  private onPcmChunk: ((base64Pcm16: string) => void) | null = null;
  private userBins = new Uint8Array(128);
  private geminiBins = new Uint8Array(128);

  async start(onPcmChunk?: (base64Pcm16: string) => void): Promise<void> {
    this.disposed = false;
    const myGen = ++this.startGen;
    this.onPcmChunk = onPcmChunk ?? null;

    const acquiredStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
      video: false,
    });
    if (this.disposed || myGen !== this.startGen) {
      for (const track of acquiredStream.getTracks()) {
        track.stop();
      }
      return;
    }
    this.micStream = acquiredStream;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    try {
      this.inputCtx = new AudioCtx({ sampleRate: MIC_TARGET_RATE });
    } catch {
      this.inputCtx = new AudioCtx();
    }
    if (this.inputCtx.state === 'suspended') {
      void this.inputCtx.resume().catch(() => {});
    }

    this.inputSource = this.inputCtx.createMediaStreamSource(this.micStream);
    this.inputAnalyser = this.inputCtx.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.inputAnalyser.smoothingTimeConstant = 0;
    this.userBins = new Uint8Array(this.inputAnalyser.frequencyBinCount);

    this.silentSink = this.inputCtx.createGain();
    this.silentSink.gain.value = 0;

    this.inputSource.connect(this.inputAnalyser);

    if (onPcmChunk) {
      let workletLoaded = false;
      if (this.inputCtx.audioWorklet) {
        try {
          await this.inputCtx.audioWorklet.addModule('/pcm-worklet.js');
          if (this.disposed || myGen !== this.startGen || !this.inputCtx) return;
          this.workletNode = new AudioWorkletNode(this.inputCtx, 'pcm16-capture-processor');
          this.workletNode.port.postMessage({ muted: this.muted });
          this.workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
            if (this.disposed || myGen !== this.startGen || this.muted || !this.onPcmChunk) return;
            if (event.data instanceof ArrayBuffer) {
              this.onPcmChunk(arrayBufferToBase64(event.data));
            }
          };
          this.inputAnalyser.connect(this.workletNode);
          this.workletNode.connect(this.silentSink);
          this.silentSink.connect(this.inputCtx.destination);
          workletLoaded = true;
        } catch {
          workletLoaded = false;
        }
        if (this.disposed || myGen !== this.startGen || !this.inputCtx) return;
      }

      if (!workletLoaded) {
        this.setupFallbackProcessor();
      }
    } else {
      this.inputAnalyser.connect(this.silentSink);
      this.silentSink.connect(this.inputCtx.destination);
    }

    // 24kHz playback context for Gemini native audio (with default-rate fallback).
    try {
      this.outputCtx = new AudioCtx({ sampleRate: PLAYBACK_RATE });
    } catch {
      this.outputCtx = new AudioCtx();
    }
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }
    this.outputGain = this.outputCtx.createGain();
    this.outputGain.gain.value = 1;
    this.outputAnalyser = this.outputCtx.createAnalyser();
    this.outputAnalyser.fftSize = 256;
    this.outputAnalyser.smoothingTimeConstant = 0;
    this.geminiBins = new Uint8Array(this.outputAnalyser.frequencyBinCount);

    this.outputGain.connect(this.outputAnalyser);
    this.outputAnalyser.connect(this.outputCtx.destination);
    this.nextStartTime = 0;
  }

  private setupFallbackProcessor(): void {
    if (!this.inputCtx || !this.inputAnalyser || !this.silentSink) return;
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const ratio = this.inputCtx.sampleRate / MIC_TARGET_RATE;

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (this.muted || !this.onPcmChunk) return;
      const input = event.inputBuffer.getChannelData(0);
      const outLength = Math.max(1, Math.floor(input.length / ratio));
      const int16 = new Int16Array(outLength);
      for (let i = 0; i < outLength; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const a = input[idx] ?? 0;
        const b = input[Math.min(idx + 1, input.length - 1)] ?? a;
        const val = Math.max(-1, Math.min(1, a + (b - a) * frac));
        int16[i] = val < 0 ? val * 0x8000 : val * 0x7fff;
      }
      this.onPcmChunk(arrayBufferToBase64(int16.buffer));
    };

    this.fallbackNode = processor;
    this.inputAnalyser.connect(processor);
    processor.connect(this.silentSink);
    this.silentSink.connect(this.inputCtx.destination);
  }

  getMicTrack(): MediaStreamTrack | null {
    return this.micStream?.getAudioTracks()[0] ?? null;
  }

  /**
   * Attaches a WebRTC remote MediaStream for native-AEC `<audio autoplay>` playback
   * and isolated FFT metering (never double-routed to outputCtx.destination).
   */
  attachRemoteStream(stream: MediaStream): void {
    this.detachRemoteStream();
    if (!stream) return;
    this.hasRemoteStream = true;

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', '');
    audioEl.muted = false;
    audioEl.srcObject = stream;
    this.remoteAudioEl = audioEl;
    void audioEl.play().catch(() => {
      // Autoplay allowed after Start click.
    });

    const ctx = this.outputCtx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    try {
      const remoteSource = ctx.createMediaStreamSource(stream);
      const remoteAnalyser = ctx.createAnalyser();
      remoteAnalyser.fftSize = 256;
      remoteAnalyser.smoothingTimeConstant = 0;
      this.geminiBins = new Uint8Array(remoteAnalyser.frequencyBinCount);
      const remoteSilentSink = ctx.createGain();
      remoteSilentSink.gain.value = 0;
      remoteSource.connect(remoteAnalyser);
      remoteAnalyser.connect(remoteSilentSink);
      remoteSilentSink.connect(ctx.destination);
      this.remoteSource = remoteSource;
      this.remoteAnalyser = remoteAnalyser;
      this.remoteSilentSink = remoteSilentSink;
    } catch {
      // <audio> playback still succeeds without FFT metering.
    }
  }

  detachRemoteStream(): void {
    this.hasRemoteStream = false;
    if (this.remoteSilentSink) {
      try {
        this.remoteSilentSink.disconnect();
      } catch {
        // Ignore.
      }
      this.remoteSilentSink = null;
    }
    if (this.remoteAnalyser) {
      try {
        this.remoteAnalyser.disconnect();
      } catch {
        // Ignore.
      }
      this.remoteAnalyser = null;
    }
    if (this.remoteSource) {
      try {
        this.remoteSource.disconnect();
      } catch {
        // Ignore.
      }
      this.remoteSource = null;
    }
    if (this.remoteAudioEl) {
      try {
        this.remoteAudioEl.pause();
        this.remoteAudioEl.srcObject = null;
      } catch {
        // Ignore.
      }
      this.remoteAudioEl = null;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.micStream) {
      for (const track of this.micStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (this.workletNode) {
      this.workletNode.port.postMessage({ muted });
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playAudioChunk(base64Pcm16: string): void {
    if (!this.outputCtx || !this.outputGain) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const int16 = base64ToInt16Array(base64Pcm16);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }

    const audioBuffer = this.outputCtx.createBuffer(1, float32.length, PLAYBACK_RATE);
    audioBuffer.copyToChannel(float32, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputGain);

    const now = this.outputCtx.currentTime;
    const startAt = this.nextStartTime > now + 0.005 ? this.nextStartTime : now + 0.015;
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
    };
    source.start(startAt);
  }

  /** Stops all active and queued Gemini playback sources immediately (<20ms) on barge-in. */
  interruptPlayback(): void {
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop(0);
        source.disconnect();
      } catch {
        // Ignore already stopped sources.
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  isGeminiSpeaking(): boolean {
    if (this.hasRemoteStream && this.remoteAnalyser) {
      this.remoteAnalyser.getByteFrequencyData(this.geminiBins);
      let peak = 0;
      for (let i = 0; i < this.geminiBins.length; i++) {
        if (this.geminiBins[i] > peak) peak = this.geminiBins[i];
      }
      return peak > 18;
    }
    return this.activeSources.size > 0;
  }

  getUserFrequencyData(): Uint8Array | null {
    if (this.muted || !this.inputAnalyser) return null;
    this.inputAnalyser.getByteFrequencyData(this.userBins);
    return this.userBins;
  }

  getGeminiFrequencyData(): Uint8Array | null {
    if (this.hasRemoteStream && this.remoteAnalyser) {
      this.remoteAnalyser.getByteFrequencyData(this.geminiBins);
      return this.geminiBins;
    }
    if (!this.outputAnalyser || this.activeSources.size === 0) return null;
    this.outputAnalyser.getByteFrequencyData(this.geminiBins);
    return this.geminiBins;
  }

  getUserSampleRate(): number {
    return this.inputCtx?.sampleRate ?? MIC_TARGET_RATE;
  }

  getGeminiSampleRate(): number {
    return this.outputCtx?.sampleRate ?? PLAYBACK_RATE;
  }

  dispose(): void {
    this.disposed = true;
    this.startGen++;
    this.interruptPlayback();
    this.detachRemoteStream();
    this.onPcmChunk = null;

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // Ignore.
      }
      this.workletNode = null;
    }

    if (this.fallbackNode) {
      this.fallbackNode.onaudioprocess = null;
      try {
        this.fallbackNode.disconnect();
      } catch {
        // Ignore.
      }
      this.fallbackNode = null;
    }

    if (this.inputSource) {
      try {
        this.inputSource.disconnect();
      } catch {
        // Ignore.
      }
      this.inputSource = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }

    this.inputAnalyser = null;
    this.outputAnalyser = null;
    this.outputGain = null;
    this.silentSink = null;
  }
}
