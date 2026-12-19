#!/usr/bin/env node
// Recompresses the PNG layers inside a .mavatar archive.
// The mesh-avatar runtime only accepts stored (uncompressed) zip entries with PNG blobs
// (it hardcodes `type: "image/png"` when creating object URLs), so the win comes from
// re-encoding each PNG: lossless re-compression first, then an indexed-palette PNG when it
// is clearly smaller and stays visually equivalent (PSNR >= 34 dB over visible pixels and a
// small alpha delta). Originals are never replaced by a larger or visually worse variant.
//
// Usage: node scripts/optimize-mavatar.mjs <input.mavatar> [output.mavatar]
import fs from 'node:fs';
import sharp from 'sharp';
import { packAvatar, unpackAvatar, validateAvatarFiles } from 'mesh-avatar';

const MIN_PSNR = 34;
const MAX_ALPHA_DELTA = 48;
const MIN_SAVING = 0.2; // palette variant must be at least 20% smaller than the current best

const [, , inPath, outPath = inPath] = process.argv;
if (!inPath) {
  console.error('Usage: node scripts/optimize-mavatar.mjs <input.mavatar> [output.mavatar]');
  process.exit(1);
}

const original = fs.readFileSync(inPath);
const files = unpackAvatar(new Uint8Array(original));
const out = {};
let before = 0;
let after = 0;

for (const [name, bytes] of Object.entries(files)) {
  if (!name.endsWith('.png')) {
    out[name] = new Uint8Array(bytes);
    continue;
  }
  const src = Buffer.from(bytes);
  before += src.length;
  let best = src;

  // 1) Lossless re-encode (max zlib effort). Accepted only when every visible pixel matches.
  const lossless = await sharp(src).png({ compressionLevel: 9, effort: 10 }).toBuffer();
  if (lossless.length < best.length && (await sameVisiblePixels(src, lossless))) best = lossless;

  // 2) Indexed-palette PNG, only when much smaller and visually equivalent.
  for (const quality of [95, 90, 80]) {
    const pal = await sharp(src)
      .png({ compressionLevel: 9, effort: 10, palette: true, quality, dither: 0.8 })
      .toBuffer();
    if (pal.length >= best.length * (1 - MIN_SAVING)) continue;
    if (pal.length > best.length) continue;
    const diff = await visibleDiff(src, pal);
    if (diff.psnr >= MIN_PSNR && diff.maxAlphaDelta <= MAX_ALPHA_DELTA) {
      best = pal;
      break;
    }
  }

  out[name] = new Uint8Array(best);
  after += best.length;
  console.log(
    `[optimize-mavatar] ${name.padEnd(36)} ${String(src.length).padStart(8)} -> ${String(best.length).padStart(7)}`,
  );
}

const packed = packAvatar(out);
const errors = validateAvatarFiles(unpackAvatar(packed));
if (errors.length) {
  console.error('[optimize-mavatar] validation failed:', errors);
  process.exit(1);
}
fs.writeFileSync(outPath, packed);
console.log(
  `[optimize-mavatar] ${inPath} (${(original.length / 1048576).toFixed(2)} MB) -> ${outPath} (${(packed.length / 1048576).toFixed(2)} MB); PNG bytes ${before} -> ${after}`,
);

// Fully transparent pixels may carry arbitrary RGB values that never render, so only
// pixels with alpha > 8 and the alpha channel itself are compared.
async function rawPair(a, b) {
  const [ra, rb] = await Promise.all([
    sharp(a).ensureAlpha().raw().toBuffer(),
    sharp(b).ensureAlpha().raw().toBuffer(),
  ]);
  return [ra, rb];
}

async function sameVisiblePixels(a, b) {
  const [ra, rb] = await rawPair(a, b);
  if (ra.length !== rb.length) return false;
  for (let i = 0; i < ra.length; i += 4) {
    if (ra[i + 3] !== rb[i + 3]) return false;
    if (ra[i + 3] === 0) continue;
    if (ra[i] !== rb[i] || ra[i + 1] !== rb[i + 1] || ra[i + 2] !== rb[i + 2]) return false;
  }
  return true;
}

async function visibleDiff(a, b) {
  const [ra, rb] = await rawPair(a, b);
  if (ra.length !== rb.length) return { psnr: -Infinity, maxAlphaDelta: Infinity };
  let sum = 0;
  let count = 0;
  let maxAlphaDelta = 0;
  for (let i = 0; i < ra.length; i += 4) {
    maxAlphaDelta = Math.max(maxAlphaDelta, Math.abs(ra[i + 3] - rb[i + 3]));
    if (ra[i + 3] <= 8) continue;
    for (let c = 0; c < 3; c++) {
      const d = ra[i + c] - rb[i + c];
      sum += d * d;
      count++;
    }
  }
  const mse = count ? sum / count : 0;
  return { psnr: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse), maxAlphaDelta };
}
