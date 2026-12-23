/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
// Display media acquisition, mobile screen-share capability detection, and JPEG frame capture.

export function canShareScreen(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const hasApi = Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
  if (!hasApi) return false;

  const isNarrowMobile =
    window.innerWidth <= 480 &&
    (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      window.matchMedia('(pointer: coarse)').matches);

  return !isNarrowMobile;
}

export async function requestScreenStream(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    return null;
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 15, max: 30 },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
    return stream;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'AbortError' || name === 'NotFoundError') {
      return null;
    }
    throw err;
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

/**
 * One small JPEG of the shared screen, or null unless `video` is showing that
 * very stream live. This is the only way a frame reaches the AI, so the camera
 * can never be sent.
 */
export function captureSharedScreen(
  video: HTMLVideoElement | null,
  screenStream: MediaStream | null,
): { mimeType: string; data: string } | null {
  if (!video || !screenStream || video.srcObject !== screenStream) return null;
  if (screenStream.getVideoTracks()[0]?.readyState !== 'live') return null;
  const frame = captureJpegFrame(video);
  return frame ? { mimeType: 'image/jpeg', data: frame.base64 } : null;
}

let sharedCaptureCanvas: HTMLCanvasElement | null = null;

export function captureJpegFrame(
  source: HTMLVideoElement | HTMLCanvasElement | null,
  maxWidth = 1024,
  quality = 0.72
): { base64: string; dataUrl: string } | null {
  if (!source) return null;

  let srcWidth = 0;
  let srcHeight = 0;
  if (source instanceof HTMLVideoElement) {
    if (source.readyState < 2 || source.videoWidth === 0 || source.videoHeight === 0) {
      return null;
    }
    srcWidth = source.videoWidth;
    srcHeight = source.videoHeight;
  } else {
    srcWidth = source.width;
    srcHeight = source.height;
    if (srcWidth === 0 || srcHeight === 0) return null;
  }

  const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
  const outWidth = Math.max(1, Math.round(srcWidth * scale));
  const outHeight = Math.max(1, Math.round(srcHeight * scale));

  if (!sharedCaptureCanvas) {
    sharedCaptureCanvas = document.createElement('canvas');
  }
  if (sharedCaptureCanvas.width !== outWidth || sharedCaptureCanvas.height !== outHeight) {
    sharedCaptureCanvas.width = outWidth;
    sharedCaptureCanvas.height = outHeight;
  }

  const ctx = sharedCaptureCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, outWidth, outHeight);
  const dataUrl = sharedCaptureCanvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  return {
    dataUrl,
    base64: dataUrl.slice(commaIdx + 1),
  };
}
