# Publishing a playable build as a private Artifact

Nothing here publishes anything by itself. After `npm run build`, the `dist/` folder is the whole game (Vite `base` is `./`, so every path is relative).

An Artifact upload needs:
| File | Why |
|---|---|
| `dist/index.html` | the entry page; it references the two bundles below |
| `dist/assets/index-*.js` and `dist/assets/index-*.css` | the app (React, engine, campaign, story) |
| `dist/assets/battle-*.js` (and any other `dist/assets/*.js` chunks) | lazily loaded battle board (three.js, React Three Fiber); the title screen works without it |
| `dist/assets/manifest.json` | maps asset ids to files; a missing entry degrades to a colour card or silence |
| `dist/assets/models/*.glb`, `portraits/*.webp`, `scenes/*.webp`, `textures/*.webp` | figures and illustrations from the manifest |
| `dist/assets/audio/{music,sfx,voice}/*` | audio from the manifest |

Notes:
- Upload the files with the same relative layout as `dist/`; do not inline the models or audio into the HTML (they are large and the Artifact serves supporting files).
- Saves use `localStorage` (`pw-save`, `pw-settings`, `pw-cleared`). If the Artifact sandbox refuses storage, the title screen says so and the game still plays, without Continue.
- Audio unlocks on the first tap or click; nothing plays before that.
- Check the size of `dist/assets/audio` first: music and voice are the bulk of the build.

## What actually worked (2026-12-16)
- The Artifact host does not serve `.glb`. Publish every other file of `dist/` with the same layout, then upload each model as an artifact asset (the artifact must declare the `assets` capability). Each upload returns a blob id; the model is then served at `/_blob/<id>`.
- `blobs.json` here maps model slug to blob id. After `npm run build`, run `node tools/artifact/make-manifest.mjs`: it writes `tools/out/artifact/assets/manifest.json` with every model `file` rewritten to `/_blob/<id>`. Publish that file as `assets/manifest.json` in place of the one in `dist/`. `assetUrl()` passes absolute and `/_blob/` paths through unchanged.
- A code-only update republishes `index.html`, the hashed `dist/assets/*.js|css` files and that manifest, and removes the old hashed bundles. Models only need a new upload (and a new id in `blobs.json`) when a GLB changes.
