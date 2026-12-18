# Project W STATUS

**As of:** 2026-12-16 | **Milestone:** M4 (engine, assets and client done; three stages playable; live on GitHub Pages and as a private Artifact) | **Last commit:** see `git log -1 -- STATUS.md`

## What works now
| Area | State | Evidence |
|---|---|---|
| Engine (`src/engine`) | Every rule id of `docs/spec/10-rules.md` implemented (ARCH, MAP, UNIT, CMD, TURN, MOVE, CLASH, SPELL/MP, HEAL, XP, STG, AI, SAVE shape) | `npm test`: 60 tests named by rule id, `tests/engine/coverage.test.ts` fails on any untested id |
| Data (`src/data`) | tuning, terrain, units, commanders, spells, 3 stages with recommended loadouts and triggers; ajv schemas; tuning keys read by the code checked | `npm run validate:data` ok: 51 tuning keys, 23 script ids (listed in `docs/SCRIPT-IDS.md`) |
| Campaign (`src/campaign`) | new campaign, muster validation, recommended loadout, apply result (reward, per-squad gold, hero xp and levels, Osk joins), `pw-save` envelope helpers | `tests/campaign`, bench campaign run |
| AI (`src/ai`) | utility AI (stances hold/guard/advance, spells, rally, risk), sensible player bot, random player | bench below |
| Tools | `sim`, `fuzz`, `bench`, `validate:data`, `trace` | sim 200 games per stage: 0 invariant failures (36 s); fuzz 20000 steps: OK |
| Client (`src/app`, `src/story`, `src/battle`, `src/audio`, `src/ui`) | title, story scenes, muster, 3D battle board, result, credits, settings | `e2e/battle.config.ts` 11 tests, `e2e/campaign.config.ts` 12 tests; only stage 1 is played end to end through the shell by e2e, stages 2 and 3 by the bot on the battle screen |
| Save/Continue (rule 22) | engine side done (`serialize`, `replay`, envelope in `src/campaign/save.ts`); screens belong to the client | `tests/campaign` SAVE-1 |
| Rules 24-27 | done in `src/battle` | battle e2e tests named by rule |
| Battle scene (`src/battle/clash`) | full-screen cut-away for every clash and spell with results: second R3F canvas, per-terrain ground, melee/ranged/commander/magic choreography, Skip/tap/Space, Settings "Battle scenes" On/Off, none at `instant`; `?clashdemo=<kind>` dev page | `e2e/battle.config.ts` "battle scenes" tests; frames `docs/status/clash-*.png` (software GL, not timed on real hardware) |
| Art, audio | 16 figures, 7 portraits, 6 scenes, 9 music, 23 sfx, 18 voice lines, all from the local studios; **audio not verified by ear** (listen at `assets/sounds.html`) | `public/assets/manifest.json` |
| Hosting | https://dragoonant.github.io/project-w/ (Actions deploy on push to `main`); private Artifact (`tools/artifact/README.md`) | deploy run green 2026-12-16 |

## AI-4 bench (`npm run bench -- --games 300 --seed 5000`)
Enemy AI vs a random-legal player must win at least 95%; the sensible bot (recommended loadout, hero level `expectedLevel`) must win 55-90%.

| Stage | Enemy AI vs random | avg turns | Sensible bot vs enemy AI | avg turns | bot loses by |
|---|---|---|---|---|---|
| s1-fennick-ford | 100% | 6.5 | 81% | 11.2 | Rowan 38, turn limit 20 |
| s2-thornwood | 100% | 4.6 | 67% | 11.0 | Rowan 93, turn limit 6 |
| s3-harrowmere | 100% | 17.4 | 65% | 13.5 | Rowan 97, turn limit 7 |

Whole campaigns by the bot (150 runs, `recommendedLoadout` of the muster, gold and levels carried): reaching and winning stage 1: 73%, stage 2: 73% of those who got there, stage 3: 63%; 50 of 150 finished. Gold at stage start 420 / 529 / 675 (stage budgets 420 / 540 / 670), Rowan level at start 1.0 / 1.9 / 2.8 (`expectedLevel` 1 / 2 / 3). Bench numbers move by about plus or minus 5 points between seeds.

## Gates (run before every commit)
`npm run typecheck` | `npm test` | `npm run validate:data` | `npm run sim -- --games 200` | `npm run fuzz -- --steps 20000` | `npm run build` (all pass at the commit above). E2E: `npx playwright test -c e2e/battle.config.ts` and `-c e2e/campaign.config.ts`.

## Open
| Item | Owner of the decision | Default in use |
|---|---|---|
| Troop costs lowered about 17% (R-11) | owner | new prices in `units.json` and the spec table |
| Stage balance numbers (R-12) | owner | as benched |
| Human difficulty: the bot wins 63-81% per stage but only about 1 campaign in 3 end to end | owner | accept; a human is expected to beat the bot |
| Final names, title, publishing (PLAN Q1-Q3) | owner | placeholders, local only |

## Known weak spots (2026-12-16)
- Figures came out about 3.3 to 3.7 head-heights, taller than the 2.5 asked for; Sable is the weakest model.
- Hills read as pale raised squares.
- Not yet seen on screen by anyone: rout scatter, a commander falling, a spell cast at normal speed.
- The first coach tip overlaps the opening battle dialogue. Feed text says "Riders breaks and runs".
- No Undo for a move (the engine has none).

## Known failing (left alone on purpose)
Nothing known. The bot fails mostly by losing Rowan (stages 2 and 3); that is the intended danger, not a bug.

## Next
1. M3: build the client on `docs/ENGINE-API.md` (store calling `step`, presentation director over events, muster, story scenes from `docs/SCRIPT-IDS.md`, `pw-save`).
2. When the client exists: e2e with a `?bot=random` switch (use `randomAction`) so balance never breaks flow tests.
