// Trim, level and encode the generated masters into web audio (mp3, plays in every browser).
//   node tools/assets/audio-level.mjs [--only id,id] [--kind music|sfx|voice] [--dry-run]
// Reads art/raw/audio/<id>.flac|wav, writes public/assets/audio/<kind>/<id>.mp3 and art/raw/audio/measure.json.
// Targets (BS.1770 gated LUFS): sfx -18, voice -17, music -23 (music sits about 5 LU under effects and voice). A master under
// -42 LUFS is a failed take: it is flagged for a re-roll, never lifted. Loopable music has its first beat-bars crossfaded onto
// its tail so the file ends in the material that leads back to its start; one-shot music (victory, defeat) gets a fade-out.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, parseArgs } from './lib/studio.mjs';
import { SILENT_LUFS, SR, measureFile, round } from './lib/measure-lib.mjs';

const a = parseArgs(process.argv.slice(2));
const jobs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/audio-jobs.json'), 'utf8'));
const TARGET = { sfx: -18, voice: -17, music: -23 };
const LIMIT = 0.891; // -1 dBFS
const RAW = path.join(ROOT, 'art/raw/audio');
const only = a.only ? new Set(a.only.split(',')) : null;
const entries = [
  ...Object.entries(jobs.music).map(([id, e]) => ({ kind: 'music', id, ...e })),
  ...Object.entries(jobs.sfx).map(([id, e]) => ({ kind: 'sfx', id, ...e })),
  ...Object.entries(jobs.voice).map(([id, e]) => ({ kind: 'voice', id, ...e })),
].filter((e) => (!a.kind || e.kind === a.kind) && (!only || only.has(e.id)));
const measureFile_ = path.join(RAW, 'measure.json');
const report = fs.existsSync(measureFile_) ? JSON.parse(fs.readFileSync(measureFile_, 'utf8')) : {};
const flags = [];
for (const e of entries) {
  const src = ['flac', 'wav', 'mp3'].map((x) => path.join(RAW, `${e.id}.${x}`)).find((p) => fs.existsSync(p));
  if (!src) continue;
  const m = measureFile(src);
  const silent = !Number.isFinite(m.lufs) || m.lufs < SILENT_LUFS;
  if (silent) flags.push(`${e.id}: ${round(m.lufs)} LUFS near silent, re-roll (audio-gen.mjs ${e.kind} ${e.id} --reroll 1 --force)`);
  let start = 0, end = m.samples;
  if (m.bounds && e.kind !== 'music') {
    start = Math.max(0, m.bounds.start - Math.round(0.01 * SR));
    end = Math.min(m.samples, m.bounds.end + Math.round(0.08 * SR));
    if (e.kind === 'sfx') end = Math.min(end, start + Math.round(e.s * SR));
  } else if (m.bounds) {
    start = m.bounds.start > 0.1 * SR ? m.bounds.start - Math.round(0.05 * SR) : 0;
    end = m.samples - m.bounds.end > 0.5 * SR ? Math.min(m.samples, m.bounds.end + Math.round(0.3 * SR)) : m.samples;
  }
  const dur = (end - start) / SR;
  const gainDb = silent ? 0 : round(TARGET[e.kind] - m.lufs);
  const line = `${e.id.padEnd(16)} lufs ${String(round(m.lufs)).padStart(6)} peak ${String(round(m.peakDb)).padStart(6)} crest ${String(round(m.crest)).padStart(5)} ${round(m.seconds, 1)}s -> ${round(dur, 1)}s gain ${gainDb} dB`;
  if (a['dry-run']) { console.log(line); continue; }
  const dest = path.join(ROOT, 'public/assets/audio', e.kind, `${e.id}.mp3`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const front = ['aresample=48000'];
  if (e.kind !== 'music' && m.channels === 2) front.push('pan=mono|c0=0.5*c0+0.5*c1');
  const loop = e.kind === 'music' && !e.noloop;
  const xfade = loop ? Math.min(round((240 / e.bpm) * (e.ts === '3' ? 0.75 : 1), 2), 4) : 0;
  const tail = e.kind === 'sfx' ? ['afade=t=out:st=' + round(Math.max(0, dur - 0.25), 3) + ':d=0.25'] : e.kind === 'voice' ? ['afade=t=out:st=' + round(Math.max(0, dur - 0.05), 3) + ':d=0.05'] : (e.noloop ? ['afade=t=out:st=' + round(Math.max(0, dur - 3), 2) + ':d=3'] : []);
  const encode = (filters, to) => {
    const args = ['-y', '-v', 'error', '-ss', (start / SR).toFixed(4), '-t', dur.toFixed(4), '-i', src];
    if (xfade) {
      const graph = `[0:a]asplit[h][b];[h]atrim=0:${xfade},asetpts=PTS-STARTPTS[head];[b]atrim=${xfade},asetpts=PTS-STARTPTS[body];[body][head]acrossfade=d=${xfade}:c1=tri:c2=tri,${filters.join(',')}[out]`;
      args.push('-filter_complex', graph, '-map', '[out]');
    } else args.push('-af', filters.join(','));
    args.push('-ac', e.kind === 'music' ? '2' : '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', e.kind === 'music' ? '128k' : '96k', to);
    const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg ${e.id}: ${(r.stderr || '').slice(0, 300)}`);
  };
  const limiter = `alimiter=limit=${LIMIT}:attack=5:release=50:level=false`;
  encode([...front, `volume=${gainDb}dB`, limiter, ...tail], dest);
  let o = measureFile(dest);
  let compressed = false;
  // all-transient one-shots cannot reach the target through a limiter alone: tame the peak first, then re-measure
  if (e.kind !== 'music' && !silent && o.lufs < TARGET[e.kind] - 2 && o.peakDb > -2) {
    const comp = 'acompressor=threshold=-20dB:ratio=6:attack=0.3:release=40:knee=4:makeup=1';
    const tmp = path.join(RAW, `${e.id}.comp.wav`);
    const args = ['-y', '-v', 'error', '-ss', (start / SR).toFixed(4), '-t', dur.toFixed(4), '-i', src, '-af', [...front, comp].join(','), '-ac', '1', tmp];
    spawnSync('ffmpeg', args);
    const c = measureFile(tmp); const g2 = round(TARGET[e.kind] - c.lufs);
    const a2 = ['-y', '-v', 'error', '-i', tmp, '-af', [`volume=${g2}dB`, limiter, ...tail].join(','), '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', dest];
    spawnSync('ffmpeg', a2); fs.unlinkSync(tmp); o = measureFile(dest); compressed = true;
  }
  report[e.id] = { kind: e.kind, master: { lufs: round(m.lufs), peakDb: round(m.peakDb), crest: round(m.crest), seconds: round(m.seconds, 2) }, delivered: { lufs: round(o.lufs), peakDb: round(o.peakDb), crest: round(o.crest), seconds: round(o.seconds, 2) }, gainDb, compressed, silent, loopCrossfadeS: xfade || undefined, source: path.basename(src) };
  console.log(`${line} => ${round(o.lufs)} LUFS peak ${round(o.peakDb)} ${round(o.seconds, 1)}s${compressed ? ' (compressed)' : ''}${xfade ? ` loop xfade ${xfade}s` : ''}`);
}
for (const f of flags) console.log('FLAG', f);
if (!a['dry-run']) fs.writeFileSync(measureFile_, JSON.stringify(report, null, 1));
