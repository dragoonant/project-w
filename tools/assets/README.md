# Asset pipeline (tools/assets)

Plain Node `.mjs` scripts plus three small Python helpers. They talk to the local AI studios on the GPU PC
(Flux 7880, Hunyuan 7860, Audio 7890) and write `public/assets/**`. The contract with the client is
`docs/ASSETS.md`; the measured style and the per-asset log are in `docs/figures.md`.

## One-time setup
- Studios: `powershell -NoProfile -ExecutionPolicy Bypass -File "<3D Model Generation>/remote/studios.ps1" start`
  (and `stop` when finished). One GPU job at a time; every script refuses to submit while a studio reports a running job.
- `cd tools/assets && npm install` (a separate `package.json` for glTF optimisation and webp; the game's own
  `package.json` is untouched). Python needs Pillow and numpy. ffmpeg and ffprobe must be on PATH.
- The Hunyuan 2.1 venv (Blender `bpy`) in `%USERPROFILE%/Hunyuan3D-2.1` is used only for the preview renders.

## Figures (16 GLBs)
1. `node tools/assets/concepts.mjs <slug> [--n 4] [--seed 300]` renders concept candidates with Flux klein image edit,
   attaching `docs/art/style-reference-D.png`. Prompts come from `figures.json` (subject line) and `art/prompts/_style.txt`
   (measured style block). Candidates land in `art/work/concepts/<slug>/` with a cropped `c_*.png` copy.
2. Look at them (`python tools/assets/contact.py out.png 4 <images...>`), copy the pick to `art/concepts/<slug>.png`.
3. `node tools/assets/build-figures.mjs <slug> ...` runs Hunyuan shape + paint (`hy.mjs`), then `optimize.mjs`
   (scale to the tile-unit height, feet at y=0, centred, matte, webp textures, meshopt) and `preview.mjs`
   (Blender front/side/back sheet in `art/work/preview/`). Triangle budget is set at the shape stage (`--faces`),
   because a painted mesh cannot be simplified afterwards. If a figure faces the wrong way, set `yaw` (degrees)
   in `figures.json` and re-run `optimize.mjs <slug> --height H --tex T --yaw D`.

## Images (7 portraits, 6 scenes, 2 textures)
`node tools/assets/images.mjs portraits|scenes|textures [id ...] [--n 4]` renders candidates (prompts in `images.json`),
then `python tools/assets/webp.py <candidate> <out.webp> --size 512x683` (`--seamless` for the wood tile).

## Audio (9 music, 23 sfx, 18 voice)
1. `node tools/assets/audio-gen.mjs music|sfx|voice [id ...] [--reroll n] [--force]` (prompts in `audio-jobs.json`;
   masters in `art/raw/audio/`, every job id and seed in `art/raw/audio/log.jsonl`). Voices: one designed reference clip
   per character with several lines (fixed seed and instruction), every line cloned from it.
2. `node tools/assets/audio-level.mjs` trims, loudness-normalises (sfx -18, voice -17, music -23 LUFS, limiter at -1 dBFS),
   crossfades loop tails and encodes mp3. It flags failed (near-silent) takes; re-roll those with `--reroll 1`.

## Manifest and sound check
`node tools/assets/manifest.mjs` rewrites `public/assets/manifest.json` from the files that exist (missing items stay
out) and `public/assets/sounds.html`. Audio is **not verified by ear** until the owner listens on `sounds.html`.
