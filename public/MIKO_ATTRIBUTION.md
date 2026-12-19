# Miko (.mavatar) — Miko (qipao)

- **Source**: Miko sample avatar bundled with `mesh-avatar` (AITuber OnAir / Yuki Shindo).
- **Terms**: https://miko.aituberonair.com/#terms (see also `MIKO_ASSET_TERMS.md` in the upstream package).
- **Format**: `.mavatar` (stored ZIP of PNG layers + `rig.json`).

## Optimisation applied in this repository

`scripts/optimize-mavatar.mjs` recompresses the embedded PNG layers only; the rig, manifest and
layer layout are untouched. Most layers are re-encoded as indexed-palette PNGs (PSNR ≥ 34 dB on
visible pixels, alpha delta ≤ 48) because the `mesh-avatar` runtime only accepts PNG blobs.

Result: 2.18 MB → 0.74 MB. Run `node scripts/optimize-mavatar.mjs public/miko.mavatar` to rebuild.
