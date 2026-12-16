// Hunyuan Studio (7860) image-to-3D: shape then paint, one job at a time.
//   node tools/assets/hy.mjs <slug>=<image> [...] [--faces 12000] [--tex 1024] [--seed 1234] [--octree 384]
// Writes art/raw/<slug>.textured.glb, art/raw/<slug>.job.json. Triangle budget is set at the shape stage (--faces):
// a painted mesh cannot be simplified afterwards (KB gotcha).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, parseArgs, post, waitJob, api, assertIdle, appendLog } from './lib/studio.mjs';

const a = parseArgs(process.argv.slice(2));
const faces = +(a.faces || 12000), tex = +(a.tex || 1024), seed = +(a.seed || 1234), octree = +(a.octree || 384), steps = +(a.steps || 50);
const out = path.join(ROOT, 'art/raw'); fs.mkdirSync(out, { recursive: true });
for (const arg of a._) {
  const [slug, img] = arg.split('=');
  await assertIdle();
  const image = fs.readFileSync(path.resolve(ROOT, img)).toString('base64');
  const r = await post('hunyuan', '/api/jobs', { mode: 'image', name: slug, image, params: { seed, steps, octree, faceCount: faces, texRes: tex, cutBase: false, removeBg: true, texture: true } });
  if (!r.id) { console.log(slug, 'submit failed', JSON.stringify(r)); continue; }
  console.log(slug, 'job', r.id, 'faces', faces, 'seed', seed);
  const j = await waitJob('hunyuan', r.id, { every: 5000, timeoutMs: 30 * 60 * 1000 });
  if (j.status !== 'completed') { console.log(slug, j.status, j.error); continue; }
  for (const f of ['textured.glb', 'shape.glb', 'cutout.png']) {
    const res = await fetch(`${api('hunyuan')}/api/jobs/${r.id}/files/${f}`);
    if (!res.ok) continue;
    fs.writeFileSync(path.join(out, `${slug}.${f}`), Buffer.from(await res.arrayBuffer()));
  }
  const secs = (j.finishedAt - j.startedAt) / 1000;
  fs.writeFileSync(path.join(out, `${slug}.job.json`), JSON.stringify({ id: r.id, seed, tex, faces, img, secs }));
  appendLog(path.join(out, 'hy-log.jsonl'), { slug, job: r.id, seed, tex, faces, img, secs });
  console.log(slug, 'done', secs.toFixed(0) + 's');
}
