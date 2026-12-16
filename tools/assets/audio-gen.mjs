// Audio Studio (7890) batch generator for music, sfx and voice, driven by tools/assets/audio-jobs.json.
//   node tools/assets/audio-gen.mjs music|sfx|voice [id ...] [--reroll n] [--force] [--batch 1]
// Masters go to art/raw/audio/<id>.flac|wav (gitignored); every job is appended to art/raw/audio/log.jsonl with its seed and
// job id. --reroll n adds n*1000 to the seed for another take. Voices: each character with a `ref` passage gets one designed
// reference clip (Qwen voice design, fixed seed) and every line is then cloned from it, so a character keeps one voice.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, parseArgs, post, waitJob, api, appendLog, assertIdle } from './lib/studio.mjs';

const a = parseArgs(process.argv.slice(2));
const kind = a._.shift();
const jobs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/audio-jobs.json'), 'utf8'));
const out = path.join(ROOT, 'art/raw/audio'); fs.mkdirSync(path.join(out, 'voice-ref'), { recursive: true });
const reroll = +(a.reroll || 0);
const LOG = path.join(out, 'log.jsonl');
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

async function run(body, dest) {
  await assertIdle();
  const r = await post('audio', '/api/jobs', body);
  if (!r.id) throw new Error('submit failed ' + JSON.stringify(r));
  const j = await waitJob('audio', r.id, { every: 2000 });
  if (j.status !== 'done' && j.status !== 'completed') throw new Error(`${r.id} ${j.status} ${j.error || ''}`);
  const names = (j.audios || j.files || []).map((f) => (typeof f === 'string' ? f : f.name || f.file)).filter((n) => /\.(flac|wav|mp3)$/.test(n));
  const saved = [];
  for (let i = 0; i < names.length; i++) {
    const ext = path.extname(names[i]);
    const f = dest.replace(/\.\w+$/, '') + (names.length > 1 && i ? `_${i + 1}` : '') + ext;
    fs.writeFileSync(f, Buffer.from(await (await fetch(`${api('audio')}/files/${r.id}/${names[i]}`)).arrayBuffer()));
    saved.push(f);
  }
  return { id: r.id, saved, secs: j.finishedAt && j.startedAt ? (j.finishedAt - j.startedAt) / 1000 : null };
}
const exists = (id) => ['flac', 'wav', 'mp3'].some((e) => fs.existsSync(path.join(out, `${id}.${e}`)));
const pick = (obj) => (a._.length ? a._ : Object.keys(obj));

if (kind === 'music') {
  for (const id of pick(jobs.music)) {
    const e = jobs.music[id]; if (exists(id) && !a.force) { console.log(id, 'exists'); continue; }
    const seed = 5000 + hash(id) % 900 + reroll * 1000;
    try {
      const r = await run({ mode: 'music', prompt: e.p, lyrics: '[Instrumental]', duration: e.d, steps: 8, guidance: 1, shift: 3, bpm: e.bpm, key: e.key, timesig: e.ts, language: 'en', batch: 1, seed }, path.join(out, `${id}.flac`));
      appendLog(LOG, { kind, id, seed, job: r.id, secs: r.secs }); console.log(id, 'ok seed', seed, 'job', r.id);
    } catch (err) { console.log(id, 'FAILED', err.message); }
  }
} else if (kind === 'sfx') {
  for (const id of pick(jobs.sfx)) {
    const e = jobs.sfx[id]; if (exists(id) && !a.force) { console.log(id, 'exists'); continue; }
    const seed = 7000 + hash(id) % 900 + reroll * 1000;
    try {
      const r = await run({ mode: 'sfx', prompt: e.p, negative: 'music, voices, speech, singing, noise, hiss, low quality', seconds: e.s + 1, steps: 60, guidance: 6, batch: 1, seed }, path.join(out, `${id}.flac`));
      appendLog(LOG, { kind, id, seed, job: r.id, secs: r.secs }); console.log(id, 'ok seed', seed, 'job', r.id);
    } catch (err) { console.log(id, 'FAILED', err.message); }
  }
} else if (kind === 'voice') {
  const refs = {};
  const refFile = (who) => path.join(out, 'voice-ref', `${who}.wav`);
  const designed = async (who, text, name, dest) => {
    const v = jobs.voices[who]; const seed = v.seed + reroll * 1000;
    const r = await run({ mode: 'voice', model: 'qwen-design', text, language: 'English', instruct: v.instruct, seed }, dest);
    appendLog(LOG, { kind: 'voice-design', id: name, who, seed, job: r.id, secs: r.secs, text }); return r;
  };
  for (const id of pick(jobs.voice)) {
    const e = jobs.voice[id]; if (exists(id) && !a.force) { console.log(id, 'exists'); continue; }
    const v = jobs.voices[e.who];
    try {
      if (!v.ref) { const r = await designed(e.who, e.text, id, path.join(out, `${id}.wav`)); console.log(id, 'designed job', r.id); continue; }
      if (!fs.existsSync(refFile(e.who)) || a.force) { const r = await designed(e.who, v.ref, `${e.who}-ref`, refFile(e.who)); console.log(e.who, 'reference designed job', r.id); }
      const seed = v.seed + reroll * 1000;
      const ref = 'data:audio/wav;base64,' + fs.readFileSync(refFile(e.who)).toString('base64');
      const r = await run({ mode: 'voice', model: 'qwen-clone', text: e.text, language: 'English', refText: v.ref, ref, seed }, path.join(out, `${id}.wav`));
      appendLog(LOG, { kind: 'voice-clone', id, who: e.who, seed, job: r.id, secs: r.secs }); console.log(id, 'cloned job', r.id);
    } catch (err) { console.log(id, 'FAILED', err.message); }
  }
} else { console.log('usage: audio-gen.mjs music|sfx|voice [ids] [--reroll n] [--force]'); process.exit(2); }
