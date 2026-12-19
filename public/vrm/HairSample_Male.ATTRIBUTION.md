# HairSample_Male (VRM 0.x)

- **Model**: `HairSample_Male.vrm`
- **Source**: VRoid Studio official sample models (Pixiv Inc.), redistributed in [`madjin/vrm-samples`](https://github.com/madjin/vrm-samples/blob/master/vroid/beta/HairSample_Male.vrm)
- **License**: [CC0 1.0 Universal (Public Domain)](https://creativecommons.org/publicdomain/zero/1.0/) — copyright waived, free to use, modify, and redistribute.
- **Format**: VRM 0.x (54 humanoid bones, full lip-sync `a/i/u/e/o`, blink `blink/blink_l/blink_r`, and expressions `joy/angry/sorrow/fun`).
- **Official VRoid sample terms**: https://vroid.pixiv.help/hc/en-us/articles/4402614652569-Do-VRoid-Studio-s-sample-models-come-with-conditions-of-use-

## Binary optimisations applied in this repository

`scripts/optimize-vrm.mjs` rewrites the binary without changing the rig, meshes, skin weights or
expressions:

- Textures are re-encoded from PNG to WebP (declared through `EXT_texture_webp`) and the unused
  2048×2048 `Thumbnail` image is dropped (the thumbnail is never loaded: `VRMLoaderPlugin`
  defaults to `needThumbnailImage = false`).
- Morph targets that no VRM `blendShapeGroup` binds are removed; every morph target the
  expressions use is kept byte-for-byte, with bind indices remapped.
- The binary buffer is repacked so dropped bytes leave the file.

Result: 18.5 MB → 2.6 MB. Run `node scripts/optimize-vrm.mjs public/vrm/HairSample_Male.vrm` to rebuild.
