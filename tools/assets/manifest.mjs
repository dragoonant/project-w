// Rebuild public/assets/manifest.json (the client contract in docs/ASSETS.md) and public/assets/sounds.html from the files
// that actually exist: anything missing stays out of the manifest.   node tools/assets/manifest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/studio.mjs';

const A = path.join(ROOT, 'public/assets');
const figs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/figures.json'), 'utf8'));
const jobs = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/assets/audio-jobs.json'), 'utf8'));
const has = (rel) => fs.existsSync(path.join(A, rel));
const m = { models: {}, portraits: {}, scenes: {}, textures: {}, music: {}, sfx: {}, voice: {} };

for (const [slug, f] of Object.entries(figs)) if (has(`models/${slug}.glb`)) m.models[slug] = { file: `assets/models/${slug}.glb`, height: f.height, yaw: 0 };
const portraits = ['rowan', 'mirelle', 'osk', 'brack', 'sable', 'ysolt', 'morrow'];
const scenes = ['title', 'prologue', 's1-fennick-ford', 's2-thornwood', 's3-harrowmere', 'epilogue'];
const textures = ['table-wood', 'parchment'];
for (const id of portraits) if (has(`portraits/${id}.webp`)) m.portraits[id] = `assets/portraits/${id}.webp`;
for (const id of scenes) if (has(`scenes/${id}.webp`)) m.scenes[id] = `assets/scenes/${id}.webp`;
for (const id of textures) if (has(`textures/${id}.webp`)) m.textures[id] = `assets/textures/${id}.webp`;
for (const [id, e] of Object.entries(jobs.music)) if (has(`audio/music/${id}.mp3`)) m.music[id] = { file: `assets/audio/music/${id}.mp3`, gain: e.gain };
for (const [id, e] of Object.entries(jobs.sfx)) if (has(`audio/sfx/${id}.mp3`)) m.sfx[id] = { file: `assets/audio/sfx/${id}.mp3`, gain: e.gain };
for (const [id, e] of Object.entries(jobs.voice)) if (has(`audio/voice/${id}.mp3`)) m.voice[id] = { file: `assets/audio/voice/${id}.mp3`, text: e.text };
fs.writeFileSync(path.join(A, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rows = (obj, sub) => Object.entries(obj).map(([id, e]) => `    <li><span class="id">${id}</span><audio controls preload="none" src="${e.file.replace(/^assets\//, '')}"></audio>${sub ? `<span class="tx">${esc(sub(id, e))}</span>` : ''}</li>`).join('\n');
fs.writeFileSync(path.join(A, 'sounds.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Project W sounds</title>
<style>
  body { font-family: Georgia, serif; background: #1d1a2e; color: #f1e4c8; margin: 0; padding: 16px; max-width: 900px; }
  h1 { font-size: 22px; } h2 { font-size: 16px; margin-top: 26px; color: #f2b84b; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; align-items: center; gap: 12px; padding: 6px 0; border-bottom: 1px solid #3a3556; flex-wrap: wrap; }
  .id { width: 150px; font-family: ui-monospace, monospace; font-size: 13px; }
  audio { flex: 0 0 300px; height: 34px; }
  .tx { flex: 1 1 100%; font-size: 13px; opacity: .8; margin-left: 162px; }
</style>
</head>
<body>
<h1>Project W: sound check</h1>
<p>Generated with the local studios and loudness-levelled by measurement. <b>Not verified by ear</b>: please listen and say what to re-roll.</p>
<h2>Music (${Object.keys(m.music).length})</h2>
<ul>
${rows(m.music, (id) => jobs.music[id].p)}
</ul>
<h2>Sound effects (${Object.keys(m.sfx).length})</h2>
<ul>
${rows(m.sfx)}
</ul>
<h2>Voice (${Object.keys(m.voice).length})</h2>
<ul>
${rows(m.voice, (id, e) => e.text)}
</ul>
</body>
</html>
`);
console.log(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Object.keys(v).length])));
