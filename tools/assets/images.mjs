// Portraits, scenes and textures via Flux Studio, saved as candidates under art/work/<kind>/<id>; pick with tools/assets/webp.py.
//   node tools/assets/images.mjs portraits|scenes|textures [id ...] [--n 4] [--seed 500] [--prefix a]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, parseArgs } from './lib/studio.mjs';
import { fluxJob } from './flux.mjs';
const a = parseArgs(process.argv.slice(2));
const kind = a._.shift();
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/images.json'), 'utf8'));
const ids = a._.length ? a._ : Object.keys(J[kind]);
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 900;
const styleRef = path.join(ROOT, 'docs/art/style-reference-D.png');
for (const id of ids) {
  const outDir = path.join(ROOT, 'art/work', kind, id);
  const seed = +(a.seed || 500) + hash(id);
  let prompt, refs = [], aspect = '3:4', mp = 1;
  if (kind === 'portraits') { prompt = `${J.portraits[id].extra} ${J.portrait_style}`; refs = [path.join(ROOT, 'art/concepts', `${id}.png`)]; }
  else if (kind === 'scenes') { if (a.styleref) { prompt = `${J.scenes[id]} ${J.scene_style_ref}`; refs = [styleRef]; } else prompt = `${J.scenes[id]} ${J.scene_style}`; aspect = '16:9'; mp = 2; }
  else { prompt = `${J.textures[id]} ${J.tile_style}`; aspect = '1:1'; }
  const res = await fluxJob({ prompt, refs, aspect, n: +(a.n || 4), seed, mp, outDir, prefix: a.prefix || (a.styleref ? 'r' : 'a'), keep: true });
  console.log(kind, id, 'seed', seed, res.files.map((f) => path.basename(f)).join(' '));
}
