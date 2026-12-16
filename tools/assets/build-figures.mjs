// Concept -> Hunyuan (shape + paint) -> optimise -> preview, for each slug in order. One GPU job at a time.
//   node tools/assets/build-figures.mjs <slug> [...] [--force] [--seed 1234]
// Reads art/concepts/<slug>.png and tools/assets/figures.json (height, faces, tex). Skips slugs whose raw GLB exists unless --force.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, parseArgs } from './lib/studio.mjs';
const a = parseArgs(process.argv.slice(2));
const figs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/figures.json'), 'utf8'));
const run = (script, args) => spawnSync('node', [path.join(ROOT, 'tools/assets', script), ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
for (const slug of a._) {
  const f = figs[slug];
  const raw = path.join(ROOT, 'art/raw', `${slug}.textured.glb`);
  if (!fs.existsSync(raw) || a.force) {
    const r = run('hy.mjs', [`${slug}=art/concepts/${slug}.png`, '--faces', String(f.faces), '--tex', String(f.tex === 1024 ? 1024 : 1024), '--seed', String(a.seed || 1234)]);
    process.stdout.write(r.stdout + (r.stderr || ''));
  }
  if (!fs.existsSync(raw)) { console.log(slug, 'NO RAW GLB'); continue; }
  let r = run('optimize.mjs', [slug, '--height', String(f.height), '--tex', String(f.tex), ...(f.yaw ? ['--yaw', String(f.yaw)] : [])]);
  console.log((r.stdout || '').trim().split('\n').pop(), (r.stderr || '').slice(-200));
  r = run('preview.mjs', [slug]);
  console.log((r.stdout || '').trim());
}
