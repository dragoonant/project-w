# Project W PLAN

**Status:** kickoff, 2026-12-16. Building the first push: three playable stages with story, art and sound.

## 1. Decisions
| # | Topic | Decision | Who / when | Source |
|---|---|---|---|---|
| D1 | What it is | An original commander-plus-troops fantasy tactics game; a spiritual successor in genre only | owner, 2026-12-15 | "a spiritual successor to warsong/langrisser ... how the heroes would fight armies by themselves" |
| D2 | Name | Project W (working title) | owner, 2026-12-16 | "call it project w for now" |
| D3 | Art style | Style D, 3D tabletop diorama (`docs/art/style-reference-D.png`) | owner, 2026-12-15 | picked from four Gemini samples |
| D4 | Repo | New folder and local repo `project-w`, separate from project-x | owner, 2026-12-15 | picked "New folder/repo" |
| D5 | Scope of this push | "3 playable stages. Full story, graphics, and sound using our evilaegis' suite of tools", using the three knowledge bases | owner, 2026-12-16 | owner's words |
| D6 | Platform and stack | Vite + React + three + R3F + drei + zustand + TypeScript strict + Vitest + Playwright | default | 3d-game-generation `recipe.md` step 6 |
| D7 | Presentation concept (rule 21) | "A lamplit war-game on a cartographer's table" | default, pending owner yes | `docs/GAME-DESIGN.md` section 2 |
| D8 | Figure style (rule 7) | Style D measured: about 2.5 head-heights, head about 40% of height, rounded hand-painted game pieces | follows D3 | `docs/GAME-DESIGN.md` section 3 |
| D9 | Animation (rule 15) | Static fused GLBs with procedural motion; no skeletal animation | default | rule 15 |
| D10 | GPU (rule 10) | Approved for this push on EVILAEGIS (Flux, Hunyuan, Audio Studio); one GPU job at a time; studios stopped at the end (rule 17) | owner, 2026-12-16 | "using our evilaegis' suite of tools" |
| D11 | Save key (rule 22) | `pw-save` | default | rule 22 |
| D12 | Hosting (rule 28) | All three: public GitHub repo `dragoonant/project-w`, GitHub Pages (https://dragoonant.github.io/project-w/, Actions source, Vite `base: './'`), and a private claude.ai Artifact of the same build | owner, 2026-12-16 | "Make all 3 please repo pages and artifact" |
| D13 | Story, cast and names | As written in `docs/GAME-DESIGN.md` section 4; all placeholders | default | |

## 2. Open questions (each with a default; never blocks work)
| # | Question | Recommended default (in use) | Asked | Answer |
|---|---|---|---|---|
| Q1 | Final title and names | Placeholders in `GAME-DESIGN.md` | not yet | |
| Q3 | Presentation concept yes/no | D7 | not yet | |

## 3. Standing rules adopted
3d-game-generation `rules.md` 1-30 (same numbering as tabletop-kb). Rule 23 words are never written in this repo.

## 4. Milestones
| # | Milestone | Done when | Status |
|---|---|---|---|
| M0 | Design, spec, asset contract | `docs/GAME-DESIGN.md`, `docs/spec/10-rules.md`, `docs/ASSETS.md` | done 2026-12-16 |
| M1 | Scaffold, data, pure engine, AI, sim | tests by rule id; sim and fuzz clean; AI-4 bench | done 2026-12-16 (bench table in `STATUS.md`) |
| M2 | Assets | manifest filled: figures, portraits, scenes, music, SFX, voice | done 2026-12-16 |
| M3 | Client: campaign of three stages, story scenes, muster, save/Continue | playable start to credits in a browser, e2e green | done 2026-12-16 |
| M4 | Verify and report | screenshots, `STATUS.md`, KB entry | done 2026-12-16 |

## 5. Out of scope for now
Class promotion, items and shops, fog of war, multiplayer, more than three stages, phone performance tiers beyond a working layout.

## Sources
Owner messages of 2026-12-15 and 2026-12-16; `tabletop-kb`, `3d-game-generation`, `arcade-kb`.
