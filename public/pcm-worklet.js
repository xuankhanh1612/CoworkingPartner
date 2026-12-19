/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// AudioWorkletProcessor that captures mono audio, resamples to 16kHz if needed,
// and emits 16-bit little-endian PCM buffers to the main thread.

class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 1600; // 100ms at 16kHz
    this.buffer = new Int16Array(this.chunkSamples);
    this.offset = 0;
    this.ratio = sampleRate / this.targetRate;
    this.resampleCursor = 0;
    this.muted = false;

    this.port.onmessage = (event) => {
      if (event.data && typeof event.data.muted === 'boolean') {
        this.muted = event.data.muted;
      }
    };
  }

  pushSample(floatVal) {
    const clamped = Math.max(-1, Math.min(1, floatVal));
    this.buffer[this.offset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    if (this.offset >= this.chunkSamples) {
      const out = this.buffer.slice();
      this.port.postMessage(out.buffer, [out.buffer]);
      this.offset = 0;
    }
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;
    if (this.muted) return true;

    if (Math.abs(this.ratio - 1) < 0.001) {
      for (let i = 0; i < channel.length; i++) {
        this.pushSample(channel[i]);
      }
      return true;
    }

    let cursor = this.resampleCursor;
    while (cursor < channel.length) {
      const idx = Math.floor(cursor);
      const frac = cursor - idx;
      const a = channel[idx];
      const b = idx + 1 < channel.length ? channel[idx + 1] : a;
      this.pushSample(a + (b - a) * frac);
      cursor += this.ratio;
    }
    this.resampleCursor = cursor - channel.length;
    return true;
  }
}

registerProcessor('pcm16-capture-processor', Pcm16CaptureProcessor);
