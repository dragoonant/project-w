// Flux Studio (7880) helper: text-to-image or image edit, one or many candidates, saved under art/work/<out>.
//   node tools/assets/flux.mjs --out concepts/rowan --prompt-file art/prompts/rowan.txt [--ref a.png --ref b.png]
//        [--aspect 3:4] [--n 4] [--seed 100] [--mp 1] [--prefix cand] [--keep]
// With --ref it runs an image edit (aspect is ignored by edits; crop afterwards). Appends art/work/<out>/log.jsonl.
// Image prompts here describe figures in measurements and materials only (docs/figures.md).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, parseArgs, post, getJson, waitJob, dataUrl, appendLog, assertIdle, api } from './lib/studio.mjs';

const refsFrom = (argv) => { const r = []; for (let i = 0; i < argv.length; i++) if (argv[i] === '--ref') r.push(argv[i + 1]); return r; };

export async function fluxJob({ prompt, refs = [], aspect = '2:3', n = 4, seed, mp = 1, outDir, prefix = 'cand', keep = false }) {
  await assertIdle();
  if (keep) await post('flux', '/api/settings', { freeAfter: false });
  const body = refs.length
    ? { model: 'klein', mode: 'edit', prompt, images: refs.map(dataUrl), aspect, megapixels: mp, batch: n, seed }
    : { model: 'klein', prompt, aspect, megapixels: mp, batch: n, seed };
  const r = await post('flux', '/api/jobs', body);
  if (!r.id) throw new Error('submit failed ' + JSON.stringify(r));
  const j = await waitJob('flux', r.id, { every: 2000 });
  if (j.status !== 'done' && j.status !== 'completed') throw new Error(`${r.id} ${j.status} ${j.error || ''}`);
  fs.mkdirSync(outDir, { recursive: true });
  let k = fs.readdirSync(outDir).filter((f) => new RegExp(`^${prefix}_\\d+\\.png$`).test(f)).length;
  const files = [];
  for (const im of j.images) {
    const buf = Buffer.from(await (await fetch(`${api('flux')}/files/${r.id}/${im}`)).arrayBuffer());
    const f = path.join(outDir, `${prefix}_${++k}.png`);
    fs.writeFileSync(f, buf);
    files.push(f);
  }
  appendLog(path.join(outDir, 'log.jsonl'), { job: r.id, seed, aspect, refs, prompt, files: files.map((f) => path.basename(f)), secs: j.finishedAt && j.startedAt ? (j.finishedAt - j.startedAt) / 1000 : null });
  return { id: r.id, files, seed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const a = parseArgs(process.argv.slice(2));
  const prompt = a.prompt || fs.readFileSync(path.resolve(ROOT, a['prompt-file']), 'utf8').trim();
  const seed = a.seed ? +a.seed : Math.floor(Math.random() * 1e9);
  const res = await fluxJob({ prompt, refs: refsFrom(process.argv.slice(2)).map((p) => path.resolve(ROOT, p)), aspect: a.aspect || '2:3', n: +(a.n || 4), seed, mp: +(a.mp || 1), outDir: path.resolve(ROOT, 'art/work', a.out), prefix: a.prefix || 'cand', keep: !!a.keep });
  console.log(JSON.stringify(res));
}
