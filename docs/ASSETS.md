# Project W asset contract

The seam between the asset pipeline and the client. The asset pass owns `public/assets/**`, `tools/assets/**`, `docs/figures.md` and `art/**`. The client reads only `public/assets/manifest.json` and treats any missing entry as "not there yet" (procedural stand-in for a model, a painted colour card for a portrait or scene, silence for audio). Rewrite the manifest after every item lands.

## manifest.json
```json
{
  "models":    { "<slug>": { "file": "assets/models/<slug>.glb", "height": 1.0, "yaw": 0 } },
  "portraits": { "<id>": "assets/portraits/<id>.webp" },
  "scenes":    { "<id>": "assets/scenes/<id>.webp" },
  "textures":  { "<id>": "assets/textures/<id>.webp" },
  "music":     { "<id>": { "file": "assets/audio/music/<id>.<ext>", "gain": 1.0 } },
  "sfx":       { "<id>": { "file": "assets/audio/sfx/<id>.<ext>", "gain": 1.0 } },
  "voice":     { "<id>": { "file": "assets/audio/voice/<id>.<ext>", "text": "..." } }
}
```
Paths are relative to the site root (Vite `public/`). `height` is the figure's height in tile units (a tile is 1.0 wide); `yaw` in radians turns the mesh to face +Z. GLBs are meshopt-optimised; the model's feet sit at y = 0 and it is centred on x/z.

## Figures (GLB). Style: `docs/art/style-reference-D.png`, `GAME-DESIGN.md` section 3
Triangle budget after optimising: commanders about 12k, troops about 4k (a squad draws up to ten copies).

| Slug | What | Height |
|---|---|---|
| rowan, mirelle, osk | Heroes (cast table in `GAME-DESIGN.md`); osk is mounted | 0.95 (osk 1.15) |
| brack, sergeant, sable, ysolt, morrow | Enemy commanders; sable is mounted | 0.95 (sable 1.15, morrow 1.05) |
| ald-blade, ald-pike, ald-rider, ald-bow | Aldermere soldiers: blue tabards, steel helms; sword and round shield / long pike / horseman with spear / longbow | 0.55 (rider 0.7) |
| thw-blade, thw-pike, thw-rider, thw-bow | Verdant Host soldiers: green tabards, bronze helms; same four roles; riders on dark horses | 0.55 (rider 0.7) |

## Portraits (bust paintings, 3:4, matching the figures): rowan, mirelle, osk, brack, sable, ysolt, morrow
## Scenes (16:9 storybook illustrations, wordless): title, prologue, s1-fennick-ford, s2-thornwood, s3-harrowmere, epilogue
## Textures: table-wood (tileable), parchment (UI panel)

## Music (instrumental, loopable, 60-120 s): title, story, muster, battle-1 (bright march), battle-2 (tense forest chase), battle-3 (castle assault, grand), victory (short fanfare then calm), defeat (short), ending
Direction: warm orchestral adventure with a folk lilt (strings, horns, flute, hand drums, a little harp); memorable tunes. Not a chiptune.

## SFX
ui-click, ui-confirm, ui-cancel, page-turn, coin, step-foot, step-horse, clash-swords, clash-pikes, arrow-volley, cavalry-charge, firebolt, mend, rally, briar-lash, squad-destroyed, rout, commander-down, level-up, phase-player, phase-enemy, victory-sting, defeat-sting

## Voice
Narrator (warm older storyteller): nar-prologue, nar-s1, nar-s2, nar-s3, nar-epilogue. Barks: rowan-1..3, mirelle-1..3, osk-1..2, brack-1, sable-1, ysolt-1, morrow-1..2. The exact text is in `GAME-DESIGN.md` section 4.
