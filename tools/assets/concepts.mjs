// Figure concept images via Flux Studio image edit (style reference attached). Prompt = subject line + measured style block
// (art/prompts/_style.txt); measurements and materials only. Saves art/work/concepts/<slug>/<prefix>_<k>.png plus a cropped c_<k>.png.
//   node tools/assets/concepts.mjs <slug> [...] [--n 4] [--seed 200] [--prefix a] [--also art/concepts/rowan.png]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, parseArgs } from './lib/studio.mjs';
import { fluxJob } from './flux.mjs';

const a = parseArgs(process.argv.slice(2));
const figs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/figures.json'), 'utf8'));
const style = fs.readFileSync(path.join(ROOT, 'art/prompts/_style.txt'), 'utf8').replace(/\s+/g, ' ').trim();
const refMap = { style: path.join(ROOT, 'docs/art/style-reference-D.png') };
for (const slug of a._) {
  const f = figs[slug];
  const mounted = f.mounted ? ' The whole mount stands compact and sturdy: the horse is short-bodied with a large head and thick legs, in the same 2.5 head-heights proportion as the rider, rider and horse together are about as tall as they are long.' : '';
  const prompt = `${f.subject}${mounted} ${style}`;
  const refs = f.refs.map((r) => refMap[r] || path.resolve(ROOT, r));
  if (a.also) refs.push(path.resolve(ROOT, a.also));
  const seed = +(a.seed || 200) + [...slug].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const prefix = a.prefix || 'a';
  const outDir = path.join(ROOT, 'art/work/concepts', slug);
  const res = await fluxJob({ prompt, refs, n: +(a.n || 4), seed, outDir, prefix, keep: true });
  for (const file of res.files) {
    const c = path.join(outDir, `c_${path.basename(file)}`);
    spawnSync('python', [path.join(ROOT, 'tools/assets/crop.py'), file, c, '--aspect', '0.8']);
  }
  console.log(slug, 'seed', seed, res.files.map((x) => path.basename(x)).join(' '));
}
