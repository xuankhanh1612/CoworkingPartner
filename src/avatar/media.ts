/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
// Camera capture (local MediaPipe Web Worker), microphone lip-sync capture, and animation loop.

import type { MeshAvatar } from 'mesh-avatar';
import { rmsLevel, type FaceResult } from './tracking.ts';

export type CameraState =
  | 'stopped'
  | 'starting'
  | 'running'
  | 'cameraBlocked'
  | 'cameraUnavailable'
  | 'modelError';

export type BackgroundTracking = 'backgroundStopped' | 'backgroundSlow' | null;

type TrackingWorkerMessage =
  | { type: 'ready' | 'delegate'; delegate: 'GPU' | 'CPU' }
  | { type: 'result'; result: FaceResult; elapsed: number }
  | { type: 'consumed' | 'tick' | 'error' };

type TrackProcessor = new (options: {
  track: MediaStreamTrack;
  maxBufferSize: number;
}) => { readable: ReadableStream<VideoFrame> };

export class CameraCapture {
  private bodyTracking = false;
  private generation = 0;
  private stream?: MediaStream;
  private worker?: Worker;
  private reader?: ReadableStreamDefaultReader<VideoFrame>;
  private pendingFrame?: VideoFrame;
  private videoCallback = 0;
  private busy = false;
  private lastVideo = -1;
  private lastCallback = -Infinity;
  private started = Infinity;
  private results: number[] = [];

  constructor(
    private video: HTMLVideoElement,
    private onResult: (result: FaceResult, now: number) => void,
    private onState: (state: CameraState) => void,
    private workerUrl = '/mediapipe/tracking-worker.js'
  ) {}

  setBodyTracking(enabled: boolean) {
    this.bodyTracking = enabled;
    this.worker?.postMessage({ type: 'body', enabled });
  }

  getStream(): MediaStream | null {
    return this.stream ?? null;
  }

  stop() {
    this.generation++;
    if (this.videoCallback && typeof this.video.cancelVideoFrameCallback === 'function') {
      this.video.cancelVideoFrameCallback(this.videoCallback);
    }
    this.videoCallback = 0;
    void this.reader?.cancel().catch(() => undefined);
    this.reader = undefined;
    this.pendingFrame?.close();
    this.pendingFrame = undefined;
    this.worker?.terminate();
    this.worker = undefined;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.video.srcObject = null;
    this.busy = false;
    this.started = Infinity;
    this.results = [];
    this.onState('stopped');
  }

  backgroundStatus(hidden: boolean, now: number): BackgroundTracking {
    this.results = this.results.filter((time) => now - time < 2000);
    if (!hidden || now - this.started < 2000) return null;
    if (!this.results.length || now - this.results[this.results.length - 1] > 1000) {
      return 'backgroundStopped';
    }
    return this.results.length / 2 < 15 ? 'backgroundSlow' : null;
  }

  async start(deviceId = '') {
    this.stop();
    const generation = this.generation;
    this.onState('starting');
    let loadingModel = false;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 30 },
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.video.srcObject = stream;
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('Camera unavailable');
      track.addEventListener(
        'ended',
        () => {
          if (this.stream === stream) {
            this.stop();
            this.onState('cameraUnavailable');
          }
        },
        { once: true }
      );
      void this.video.play().catch(() => undefined);

      loadingModel = true;
      const worker = new Worker(this.workerUrl);
      this.worker = worker;
      const fail = () => {
        if (generation === this.generation) {
          this.stop();
          this.onState('modelError');
        }
      };
      worker.onerror = fail;
      worker.onmessage = ({ data }: MessageEvent<TrackingWorkerMessage>) => {
        if (generation !== this.generation) return;
        if (data.type === 'ready') {
          this.started = performance.now();
          this.onState('running');
          this.startFrames(track, generation);
        } else if (data.type === 'result') {
          const now = performance.now();
          this.results.push(now);
          this.results = this.results.filter((time) => now - time < 2000);
          this.onResult(data.result, now);
        } else if (data.type === 'consumed') {
          this.busy = false;
          if (this.pendingFrame) {
            const frame = this.pendingFrame;
            this.pendingFrame = undefined;
            this.sendFrame(frame);
          }
        } else if (data.type === 'tick' && !this.reader && performance.now() - this.lastCallback > 100) {
          void this.sendBitmap(generation);
        } else if (data.type === 'error') {
          fail();
        }
      };
      worker.postMessage({ type: 'init', ...(this.bodyTracking ? { bodyTracking: true } : {}) });
    } catch (error) {
      if (generation !== this.generation) return;
      this.stop();
      const blocked =
        error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name);
      this.onState(loadingModel ? 'modelError' : blocked ? 'cameraBlocked' : 'cameraUnavailable');
    }
  }

  private startFrames(track: MediaStreamTrack, generation: number) {
    const Processor = (window as unknown as { MediaStreamTrackProcessor?: TrackProcessor })
      .MediaStreamTrackProcessor;
    if (Processor) {
      try {
        this.reader = new Processor({ track, maxBufferSize: 1 }).readable.getReader();
        void this.readFrames(this.reader, generation);
        return;
      } catch {
        // Fall back to requestVideoFrameCallback.
      }
    }
    this.startVideoCallbacks(generation);
  }

  private async readFrames(reader: ReadableStreamDefaultReader<VideoFrame>, generation: number) {
    try {
      while (generation === this.generation) {
        const { value, done } = await reader.read();
        if (done) break;
        if (generation !== this.generation) {
          value.close();
          continue;
        }
        if (this.busy) {
          this.pendingFrame?.close();
          this.pendingFrame = value;
          continue;
        }
        this.sendFrame(value);
      }
    } catch {
      // Fallback to requestVideoFrameCallback.
    } finally {
      reader.releaseLock();
      if (generation === this.generation) {
        this.reader = undefined;
        this.startVideoCallbacks(generation);
      }
    }
  }

  private startVideoCallbacks(generation: number) {
    if (generation !== this.generation) return;
    if (typeof this.video.requestVideoFrameCallback !== 'function') return;
    const frame = () => {
      if (generation !== this.generation) return;
      this.lastCallback = performance.now();
      void this.sendBitmap(generation);
      this.videoCallback = this.video.requestVideoFrameCallback(frame);
    };
    this.videoCallback = this.video.requestVideoFrameCallback(frame);
  }

  private sendFrame(frame: VideoFrame | ImageBitmap) {
    this.busy = true;
    try {
      const ts = 'timestamp' in frame ? frame.timestamp / 1000 : this.video.currentTime * 1000;
      this.worker!.postMessage({ type: 'frame', frame, timestamp: ts }, [frame]);
    } catch {
      frame.close();
      this.busy = false;
      this.stop();
      this.onState('modelError');
    }
  }

  private async sendBitmap(generation: number) {
    if (this.busy || this.video.readyState < 2 || this.video.currentTime === this.lastVideo) return;
    this.busy = true;
    this.lastVideo = this.video.currentTime;
    try {
      const bitmap = await createImageBitmap(this.video);
      if (generation !== this.generation) {
        bitmap.close();
        return;
      }
      this.sendFrame(bitmap);
    } catch {
      if (generation === this.generation) this.busy = false;
    }
  }
}

export type MicTestState = 'off' | 'starting' | 'on' | 'blocked';

export class AvatarMicCapture {
  private generation = 0;
  private stream?: MediaStream;
  private context?: AudioContext;
  private analyser?: AnalyserNode;
  private samples = new Float32Array(1024);
  private speakingUntil = -Infinity;

  constructor(private onState: (state: MicTestState) => void) {}

  stop() {
    this.generation++;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    void this.context?.close().catch(() => undefined);
    this.context = undefined;
    this.analyser = undefined;
    this.speakingUntil = -Infinity;
    this.onState('off');
  }

  async start() {
    this.stop();
    const generation = this.generation;
    this.onState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0]?.addEventListener(
        'ended',
        () => {
          if (this.stream === stream) this.stop();
        },
        { once: true }
      );
      const context = new AudioContext();
      this.context = context;
      await context.resume();
      if (generation !== this.generation) return;
      this.analyser = context.createAnalyser();
      this.analyser.fftSize = this.samples.length;
      context.createMediaStreamSource(stream).connect(this.analyser);
      this.onState('on');
    } catch {
      if (generation !== this.generation) return;
      this.stop();
      this.onState('blocked');
    }
  }

  sample(gain: number, now: number) {
    if (!this.analyser) return { level: 0, speaking: false };
    this.analyser.getFloatTimeDomainData(this.samples);
    const level = rmsLevel(this.samples, gain);
    if (level >= (now < this.speakingUntil ? 0.035 : 0.075)) this.speakingUntil = now + 180;
    return { level, speaking: now < this.speakingUntil };
  }
}

/**
 * Continuous microphone level capture for the user's own camera avatar.
 * Unlike the opt-in mic *test* above, this runs for the whole live session so
 * the user's avatar lip-syncs to the user's real voice (and only their voice).
 */
export class UserVoiceLevelCapture {
  private generation = 0;
  private stream?: MediaStream;
  private context?: AudioContext;
  private analyser?: AnalyserNode;
  private samples = new Float32Array(1024);
  private lastLevel = 0;
  private lastUpdate = -Infinity;
  private speakingUntil = -Infinity;

  async start(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return false;
    this.stop();
    const generation = this.generation;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      this.stream = stream;
      stream.getAudioTracks()[0]?.addEventListener(
        'ended',
        () => {
          if (this.stream === stream) this.stop();
        },
        { once: true },
      );
      const Ctor =
        (globalThis as { AudioContext?: typeof AudioContext }).AudioContext ??
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return true;
      const context = new Ctor();
      this.context = context;
      await context.resume().catch(() => undefined);
      if (generation !== this.generation) return false;
      this.analyser = context.createAnalyser();
      this.analyser.fftSize = this.samples.length;
      context.createMediaStreamSource(stream).connect(this.analyser);
      return true;
    } catch {
      this.stop();
      return false;
    }
  }

  stop(): void {
    this.generation++;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    void this.context?.close().catch(() => undefined);
    this.context = undefined;
    this.analyser = undefined;
    this.lastLevel = 0;
    this.lastUpdate = -Infinity;
    this.speakingUntil = -Infinity;
  }

  /** Real microphone speaking level (0..1) with short hysteresis, refreshed every ~55ms. */
  sample(now: number, gain = 1.8): { level: number; speaking: boolean } {
    if (!this.analyser) return { level: 0, speaking: false };
    if (now - this.lastUpdate >= 55) {
      this.lastUpdate = now;
      this.analyser.getFloatTimeDomainData(this.samples);
      const raw = rmsLevel(this.samples, gain);
      this.lastLevel = Math.max(raw, this.lastLevel * 0.8);
      const threshold = now < this.speakingUntil ? 0.035 : 0.075;
      if (this.lastLevel >= threshold) this.speakingUntil = now + 200;
    }
    return { level: this.lastLevel, speaking: now < this.speakingUntil };
  }
}

export function runAvatarLoop(
  avatar: MeshAvatar,
  canvas: HTMLCanvasElement,
  beforeFrame: (now: number, dt: number) => void
) {
  let host: Window = window;
  let raf = 0;
  let previous = performance.now();
  let stopped = false;

  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - previous) / 1000));
    previous = now;
    beforeFrame(now, dt);
    avatar.advance(dt, 1 / dt);
    schedule();
  };

  const schedule = () => {
    if (stopped) return;
    host = canvas.ownerDocument.defaultView ?? window;
    raf = host.requestAnimationFrame(frame);
  };

  schedule();

  return {
    stop() {
      stopped = true;
      host.cancelAnimationFrame(raf);
    },
  };
}
