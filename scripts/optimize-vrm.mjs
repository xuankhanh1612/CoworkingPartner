#!/usr/bin/env node
// Shrinks a .vrm (glTF 2.0 binary) in place / to an output file:
//  - converts embedded PNG textures to WebP (keeps PNG when WebP would be bigger)
//  - drops the thumbnail texture (never loaded: VRMLoaderPlugin.needThumbnailImage defaults to false)
//  - drops morph targets that no VRM blendShapeGroup binds
//  - repacks the binary buffer (drops unreferenced bytes)
// Usage: node scripts/optimize-vrm.mjs <input.vrm> [output.vrm]
import fs from 'node:fs';
import sharp from 'sharp';

const [, , inPath, outPath = inPath] = process.argv;
if (!inPath) {
  console.error('Usage: node scripts/optimize-vrm.mjs <input.vrm> [output.vrm]');
  process.exit(1);
}

const buf = fs.readFileSync(inPath);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('Not a GLB/VRM file');
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));

const TAG = '[optimize-vrm]';
const log = (...a) => console.log(TAG, ...a);

// ---------------------------------------------------------------- textures
const isVrm0 = Boolean(json.extensions?.VRM);
const materialProps = isVrm0 ? json.extensions.VRM.materialProperties ?? [] : [];
const usedTextures = new Set();

const walkTextureRefs = (node, depth = 0) => {
  if (!node || typeof node !== 'object' || depth > 6) return;
  if (Array.isArray(node)) return node.forEach((v) => walkTextureRefs(v, depth + 1));
  for (const [key, value] of Object.entries(node)) {
    if (key === 'index' && typeof value === 'number') usedTextures.add(value);
    else walkTextureRefs(value, depth + 1);
  }
};
for (const material of json.materials ?? []) walkTextureRefs(material);
for (const props of materialProps) {
  for (const value of Object.values(props.textureProperties ?? {})) {
    if (typeof value === 'number' && value >= 0) usedTextures.add(value);
  }
}
// VRM 1.0 (@pixiv/three-vrm v3) keeps texture references inside expressions/lookAt etc. — walk those too.
if (json.extensions?.VRMC_vrm) {
  // VRMC_vrm refs textures by image index in some fields; leave all images alone in that case.
  json.__keepAllImages = true;
}

const usedImages = new Set();
for (const t of usedTextures) {
  const src = json.textures?.[t]?.source;
  if (typeof src === 'number') usedImages.add(src);
}
if (json.__keepAllImages) json.images?.forEach((_, i) => usedImages.add(i));
delete json.__keepAllImages;

// ----------------------------------------------------------- morph targets
const meshMorphKeep = new Map(); // mesh index -> old target index -> new index
const bsg = isVrm0 ? json.extensions.VRM.blendShapeMaster?.blendShapeGroups ?? [] : [];
const usedMorphByMesh = new Map();
for (const group of bsg) {
  for (const bind of group.binds ?? []) {
    if (typeof bind.mesh !== 'number' || typeof bind.index !== 'number') continue;
    if (!usedMorphByMesh.has(bind.mesh)) usedMorphByMesh.set(bind.mesh, new Set());
    usedMorphByMesh.get(bind.mesh).add(bind.index);
  }
}
json.meshes?.forEach((mesh, meshIndex) => {
  const used = usedMorphByMesh.get(meshIndex);
  if (!used || used.size === 0) return;
  const primitivesWithTargets = mesh.primitives.filter((p) => Array.isArray(p.targets) && p.targets.length);
  if (!primitivesWithTargets.length) return;
  const targetCount = primitivesWithTargets[0].targets.length;
  if (![...used].every((i) => i < targetCount)) return; // unexpected layout — keep everything
  const keep = [...used].sort((a, b) => a - b);
  const map = new Map(keep.map((oldIdx, newIdx) => [oldIdx, newIdx]));
  for (const prim of primitivesWithTargets) {
    if (prim.targets.length !== targetCount) continue;
    prim.targets = keep.map((i) => prim.targets[i]);
    if (Array.isArray(prim.extras?.targetNames)) {
      prim.extras.targetNames = keep.map((i) => prim.extras.targetNames[i] ?? `target_${i}`);
    }
  }
  if (Array.isArray(mesh.extras?.targetNames)) {
    mesh.extras.targetNames = keep.map((i) => mesh.extras.targetNames[i] ?? `target_${i}`);
  }
  if (Array.isArray(mesh.weights)) mesh.weights = keep.map((i) => mesh.weights[i] ?? 0);
  meshMorphKeep.set(meshIndex, map);
});
for (const group of bsg) {
  for (const bind of group.binds ?? []) {
    const map = meshMorphKeep.get(bind.mesh);
    if (map && map.has(bind.index)) bind.index = map.get(bind.index);
  }
}

// ------------------------------------------------------------ accessors used
const usedAccessors = new Set();
const markAccessor = (v) => {
  if (typeof v === 'number') usedAccessors.add(v);
};
for (const mesh of json.meshes ?? []) {
  for (const prim of mesh.primitives) {
    markAccessor(prim.indices);
    for (const v of Object.values(prim.attributes ?? {})) markAccessor(v);
    for (const target of prim.targets ?? []) for (const v of Object.values(target)) markAccessor(v);
  }
}
for (const skin of json.skins ?? []) markAccessor(skin.inverseBindMatrices);
for (const anim of json.animations ?? []) {
  for (const sampler of anim.samplers ?? []) {
    markAccessor(sampler.input);
    markAccessor(sampler.output);
  }
}
// keep accessors referenced through extensions (e.g. VRM lookAt/morph in other arrays)
const keepAccessorRefs = (node, depth = 0) => {
  if (!node || typeof node !== 'object' || depth > 8) return;
  if (Array.isArray(node)) return node.forEach((v) => keepAccessorRefs(v, depth + 1));
  for (const [key, value] of Object.entries(node)) {
    if (key === 'accessor' && typeof value === 'number') usedAccessors.add(value);
    else keepAccessorRefs(value, depth + 1);
  }
};
keepAccessorRefs(json.extensions);
keepAccessorRefs(json.meshes);

// ------------------------------------------------------------ buffer views
const usedBufferViews = new Set();
for (const a of usedAccessors) {
  const bv = json.accessors[a]?.bufferView;
  if (typeof bv === 'number') usedBufferViews.add(bv);
}
const imageBufferView = new Map(); // old image index -> old bufferView
for (const img of usedImages) {
  const bv = json.images[img]?.bufferView;
  if (typeof bv === 'number') {
    imageBufferView.set(img, bv);
    usedBufferViews.add(bv);
  }
}

// ------------------------------------------------ convert images to WebP
const chunks = [];
let offset = 0;
const pushBytes = (bytes) => {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) {
    chunks.push(Buffer.alloc(pad));
    offset += pad;
  }
  const start = offset;
  chunks.push(bytes);
  offset += bytes.length;
  return { byteOffset: start, byteLength: bytes.length };
};

// Preserve old bufferView order for non-image views so accessor order is stable.
const newBufferViews = [];
const bvRemap = new Map();
const dataViews = [];
for (const oldBv of [...usedBufferViews].sort((a, b) => a - b)) {
  if ([...imageBufferView.values()].includes(oldBv)) continue; // images appended below
  const def = json.bufferViews[oldBv];
  if (def.byteStride !== undefined) throw new Error('Interleaved bufferViews are not supported');
  const slice = bin.subarray(def.byteOffset ?? 0, (def.byteOffset ?? 0) + def.byteLength);
  dataViews.push({ oldBv, slice, def });
}

const newImages = [];
const imageRemap = new Map();
const webpImages = new Set();
const stats = [];
for (const oldImg of [...usedImages].sort((a, b) => a - b)) {
  const def = json.images[oldImg];
  if (def.uri) {
    // External images are left untouched (not expected in a .vrm).
    const idx = newImages.length;
    newImages.push({ ...def });
    imageRemap.set(oldImg, idx);
    continue;
  }
  const bv = json.bufferViews[def.bufferView];
  const raw = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
  const meta = await sharp(raw).metadata();
  const isNormal = /(_nml|normal)/i.test(def.name ?? '');
  const webp = await sharp(raw)
    .webp({
      quality: isNormal ? 92 : 88,
      alphaQuality: 100,
      effort: 6,
      smartSubsample: true,
    })
    .toBuffer();
  const useWebp = webp.length < raw.length;
  const bytes = useWebp ? webp : raw;
  const mime = useWebp ? 'image/webp' : def.mimeType ?? 'image/png';
  dataViews.push({
    oldBv: -1,
    slice: bytes,
    def: null,
    image: { name: def.name, mimeType: mime },
    imageOldIndex: oldImg,
    isWebp: useWebp,
  });
  stats.push({ name: def.name, from: raw.length, to: bytes.length, size: `${meta.width}x${meta.height}` });
}

for (const item of dataViews) {
  const loc = pushBytes(item.slice);
  const newIdx = newBufferViews.length;
  const view = { buffer: 0, byteOffset: loc.byteOffset, byteLength: loc.byteLength };
  if (item.def?.target !== undefined) view.target = item.def.target;
  newBufferViews.push(view);
  if (item.image) {
    const idx = newImages.length;
    newImages.push({ ...item.image, bufferView: newIdx });
    imageRemap.set(item.imageOldIndex, idx);
    if (item.isWebp) webpImages.add(idx);
  } else if (item.oldBv >= 0) {
    bvRemap.set(item.oldBv, newIdx);
  }
}
// Pad the whole buffer to 4 bytes.
const tailPad = (4 - (offset % 4)) % 4;
if (tailPad) {
  chunks.push(Buffer.alloc(tailPad));
  offset += tailPad;
}
const newBin = Buffer.concat(chunks, offset);

// ------------------------------------------------------- rebuild JSON arrays
const newAccessors = [];
const accRemap = new Map();
for (const oldAcc of [...usedAccessors].sort((a, b) => a - b)) {
  const def = { ...json.accessors[oldAcc] };
  if (typeof def.bufferView === 'number') {
    if (!bvRemap.has(def.bufferView)) throw new Error(`accessor ${oldAcc} references missing bufferView`);
    def.bufferView = bvRemap.get(def.bufferView);
  }
  accRemap.set(oldAcc, newAccessors.length);
  newAccessors.push(def);
}
const remapAccessorField = (obj) => {
  if (typeof obj === 'number' && accRemap.has(obj)) return accRemap.get(obj);
  return undefined;
};
for (const mesh of json.meshes ?? []) {
  for (const prim of mesh.primitives) {
    if (prim.indices !== undefined) prim.indices = accRemap.get(prim.indices);
    for (const [k, v] of Object.entries(prim.attributes ?? {})) {
      const mapped = remapAccessorField(v);
      if (mapped === undefined) throw new Error(`missing accessor ${v} (${k})`);
      prim.attributes[k] = mapped;
    }
    for (const target of prim.targets ?? []) {
      for (const [k, v] of Object.entries(target)) {
        const mapped = remapAccessorField(v);
        if (mapped === undefined) throw new Error(`missing morph accessor ${v} (${k})`);
        target[k] = mapped;
      }
    }
  }
}
for (const skin of json.skins ?? []) {
  if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = accRemap.get(skin.inverseBindMatrices);
}
for (const anim of json.animations ?? []) {
  for (const sampler of anim.samplers ?? []) {
    sampler.input = accRemap.get(sampler.input);
    sampler.output = accRemap.get(sampler.output);
  }
}

const newTextures = [];
const texRemap = new Map();
let usesWebpExtension = false;
for (const oldTex of [...usedTextures].sort((a, b) => a - b)) {
  const def = json.textures[oldTex];
  if (!def) continue;
  const src = def.source;
  if (src !== undefined && !imageRemap.has(src)) {
    throw new Error(`texture ${oldTex} references unused image ${src}`);
  }
  const out = { ...def };
  delete out.source;
  delete out.extensions;
  const mapped = src !== undefined ? imageRemap.get(src) : undefined;
  if (mapped !== undefined && webpImages.has(mapped)) {
    // Core glTF only allows PNG/JPEG images; WebP is declared through EXT_texture_webp.
    out.extensions = { EXT_texture_webp: { source: mapped } };
    usesWebpExtension = true;
  } else if (mapped !== undefined) {
    out.source = mapped;
  }
  texRemap.set(oldTex, newTextures.length);
  newTextures.push(out);
}
if (usesWebpExtension) {
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'EXT_texture_webp'])];
}
const remapMaterialTextures = (node, depth = 0) => {
  if (!node || typeof node !== 'object' || depth > 6) return;
  if (Array.isArray(node)) return node.forEach((v) => remapMaterialTextures(v, depth + 1));
  for (const [key, value] of Object.entries(node)) {
    if (key === 'index' && typeof value === 'number' && texRemap.has(value)) node.index = texRemap.get(value);
    else remapMaterialTextures(value, depth + 1);
  }
};
for (const material of json.materials ?? []) remapMaterialTextures(material);
for (const props of materialProps) {
  for (const [k, v] of Object.entries(props.textureProperties ?? {})) {
    if (typeof v === 'number' && v >= 0) props.textureProperties[k] = texRemap.get(v) ?? -1;
  }
}
if (isVrm0 && json.extensions.VRM.meta && json.extensions.VRM.meta.texture !== undefined) {
  json.extensions.VRM.meta.texture = -1; // thumbnail dropped
}

// samplers: keep only the ones used by kept textures
const usedSamplers = new Set(newTextures.map((t) => t.sampler).filter((s) => typeof s === 'number'));
const newSamplers = [];
const samplerRemap = new Map();
if (json.samplers) {
  for (const oldS of [...usedSamplers].sort((a, b) => a - b)) {
    samplerRemap.set(oldS, newSamplers.length);
    newSamplers.push(json.samplers[oldS]);
  }
  for (const t of newTextures) if (typeof t.sampler === 'number') t.sampler = samplerRemap.get(t.sampler);
}

json.accessors = newAccessors;
json.bufferViews = newBufferViews;
json.buffers = [{ byteLength: newBin.length }];
json.images = newImages;
json.textures = newTextures;
json.samplers = newSamplers;
if (json.images.length === 0) delete json.images;
if (json.textures.length === 0) delete json.textures;
if (json.samplers.length === 0) delete json.samplers;

// --------------------------------------------------------------- write GLB
const jsonBytes = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
const jsonPadded = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
const total = 12 + 8 + jsonPadded.length + 8 + newBin.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonPadded.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(newBin.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outPath, Buffer.concat([header, jsonHeader, jsonPadded, binHeader, newBin]));

log(
  `${inPath} (${(buf.length / 1048576).toFixed(2)} MB) -> ${outPath} (${(total / 1048576).toFixed(2)} MB)`,
);
log(
  `  images ${json.images.length} (${stats.reduce((s, x) => s + x.from, 0)} B -> ${stats.reduce((s, x) => s + x.to, 0)} B)`,
);
log(`  accessors ${newAccessors.length}, bufferViews ${newBufferViews.length}`);
if (process.env.VERBOSE) {
  for (const s of stats.sort((a, b) => b.to - a.to)) {
    log(`    ${s.name.padEnd(40)} ${s.size.padEnd(10)} ${String(s.from).padStart(8)} -> ${String(s.to).padStart(7)}`);
  }
}
