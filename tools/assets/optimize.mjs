// Turn a raw Hunyuan textured GLB into a game-ready figure: baked yaw, scaled to <height> tile units, feet at y=0,
// centred on x/z, matte materials, textures resized to webp, meshopt compressed. Scrubs extras (trimesh can leave a temp path).
//   node tools/assets/optimize.mjs <slug> --height 0.95 [--tex 1024] [--yaw 0]   (yaw in degrees, baked into the mesh)
// Reads art/raw/<slug>.textured.glb, writes public/assets/models/<slug>.glb and prints a JSON summary line.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, flatten, textureCompress, quantize, meshopt, getBounds } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { ROOT, parseArgs } from './lib/studio.mjs';

const a = parseArgs(process.argv.slice(2));
const slug = a._[0];
const height = +a.height, tex = +(a.tex || 512), yaw = +(a.yaw || 0);
const src = path.resolve(ROOT, a.src || `art/raw/${slug}.textured.glb`);
const dst = path.join(ROOT, 'public/assets/models', `${slug}.glb`);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
const root = doc.getRoot();

await doc.transform(flatten());
// bake each node's world transform + yaw into its vertices, then reset the node
const c = Math.cos((yaw * Math.PI) / 180), s = Math.sin((yaw * Math.PI) / 180);
const toYaw = (x, y, z) => [c * x + s * z, y, -s * x + c * z];
const mul = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const prims = [];
for (const node of root.listNodes()) {
  const mesh = node.getMesh(); if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'), nor = p.getAttribute('NORMAL');
    const v = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); pos.setElement(i, toYaw(...mul(m, v))); }
    if (nor) for (let i = 0; i < nor.getCount(); i++) { nor.getElement(i, v); const n = [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]]; nor.setElement(i, toYaw(...n)); }
    prims.push(p);
  }
  node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
}
let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
for (const p of prims) { const pos = p.getAttribute('POSITION'); const v = [0, 0, 0]; for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } } }
const k = height / (hi[1] - lo[1]);
const cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
for (const p of prims) {
  const pos = p.getAttribute('POSITION'); const v = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); pos.setElement(i, [(v[0] - cx) * k, (v[1] - lo[1]) * k, (v[2] - cz) * k]); }
}
// matte paint: Hunyuan exports metallic materials that render near-black
for (const m of root.listMaterials()) { m.setMetallicFactor(0).setRoughnessFactor(0.85); m.setMetallicRoughnessTexture(null); }
// scrub extras everywhere
for (const prop of [root, ...root.listScenes(), ...root.listNodes(), ...root.listMeshes(), ...root.listMaterials(), ...root.listTextures(), ...root.listAccessors(), ...prims]) prop.setExtras({});
root.getAsset().generator = 'project-w asset pipeline';
const prevDir = path.join(ROOT, 'art/work/preview'); fs.mkdirSync(prevDir, { recursive: true });
await io.write(path.join(prevDir, `${slug}.glb`), doc); // uncompressed copy for the Blender preview render
await doc.transform(
  dedup(), weld(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }),
  prune(),
  quantize({ quantizePosition: 14, quantizeTexcoord: 12, quantizeNormal: 10 }),
  meshopt({ encoder: MeshoptEncoder, level: 'high' }),
);
fs.mkdirSync(path.dirname(dst), { recursive: true });
await io.write(dst, doc);
const tris = prims.reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
const bytes = fs.readFileSync(dst);
const leak = [os.userInfo().username, 'C:\\Users', 'C:/Users'].some((t) => bytes.toString('latin1').toLowerCase().includes(t.toLowerCase()));
const b = getBounds(doc.getRoot().listScenes()[0]);
console.log(JSON.stringify({ slug, tris: Math.round(tris), kb: Math.round(bytes.length / 1024), height: +(b.max[1] - b.min[1]).toFixed(3), minY: +b.min[1].toFixed(4), width: +(b.max[0] - b.min[0]).toFixed(3), depth: +(b.max[2] - b.min[2]).toFixed(3), leak }));
