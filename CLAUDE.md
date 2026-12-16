# Project W: agent orientation

An original fantasy turn-based tactics browser game by **evilgouki**: commanders lead hired troop squads on a square grid. Working title Project W. Three stages (Fennick Ford, Thornwood, Harrowmere). Stack: Vite, React, TypeScript (strict), Vitest, Playwright, three.js / React Three Fiber, zustand. Knowledge base: `C:/Claude Code Projects/3d-game-generation` (read its `rules.md`, `recipe.md`, `gotchas.md`).

## Where things are
- `PLAN.md` decisions, open questions, milestones. `STATUS.md` what exists now (rewrite, never append).
- `docs/GAME-DESIGN.md` the design and story. **`docs/spec/10-rules.md` is the spec**: rule ids (ARCH-1, CLASH-4 ...), numbers marked *(tune)* live in `src/data/*.json` and **the JSON wins**; ambiguities are `R-n` rows in spec section 14. Where design and spec disagree, the spec wins.
- `docs/ENGINE-API.md` the exact public surface of the engine and campaign (types, events, queries). `docs/SCRIPT-IDS.md` every story script id the stages emit.
- `src/engine/` pure rules engine, `src/ai/` utility AI, random policy, sensible bot, `src/campaign/` muster, gold, results, save envelope, `src/data/` JSON data and schemas, `tools/` sim, fuzz, bench, validate-data, `tests/` Vitest suites.
- `docs/ASSETS.md`, `docs/figures.md`, `public/assets/`, `art/`, `tools/assets/` belong to the asset pipeline: do not edit them from engine work.

## Engine contract (spec section 0)
- `createGame(setup)`, `step(state, action)` (pure, never throws on bad input, `{ ok: false, reason }`), `legalActions(state)` (never empty while the game runs; `endPhase` always legal), `view(state, side)`, `query.*` (every number a UI shows), `serialize` / `deserialize`, `replay`.
- State is plain JSON (no classes, Maps, Sets, functions, `undefined`). RNG is sfc32 in `state.rng`. Every roll and change emits an event with its breakdown. `state.log` is the accepted action list.
- The engine never hard-codes a rules number: `tn(state, 'clash.base')`. `npm run validate:data` checks that every tuning key the code reads exists. No DOM, three.js or React inside `src/engine/`, `src/ai/` or `src/campaign/`. UIs never do rules maths.

## Rules for changes
- Tests are named by rule id (`it('CLASH-4 ...')`). `tests/engine/coverage.test.ts` fails if a spec rule id appears in no test name. Add a test with the id when you add or change a rule; add an `R-n` row to spec section 14 when you pick a reading.
- Balance changes need a `npm run bench` result (AI-4). Change numbers in data only, then update the spec tables to match.
- Gates before a commit: `npm run typecheck`, `npm test`, `npm run validate:data`, `npm run sim -- --games 200`, `npm run fuzz -- --steps 20000`, `npm run build`.
- Never use the banned figure-prompt words in any image prompt, template or brief (KB rule 23; the list is in the owner's global instructions, not copied here).

## Privacy
Credit the owner only as **evilgouki**. Never write a real name, the Windows username or a home path (`C:/Users/<name>/...`) into files, commits or published artifacts; use `~`, `%USERPROFILE%` or relative paths. Before committing run `git diff --cached | grep -iE "<real name>|<username>"` and expect no output.

## Commits
Imperative one-line subject (`M1: ...`, `Engine: ...`, `Docs: ...`), optional body, then a blank line and the Co-Authored-By trailer given by the session. Commit only your own paths: `git add <paths>` then `git commit -m "..." -- <paths>`. If `.git/index.lock` exists, wait and retry (another agent commits too). Local-only repo on `main`, no remote, no push.

## Commands
`npm run dev`, `npm test`, `npm run typecheck`, `npm run validate:data`, `npm run sim -- --games 200 [--seed 1]` (games per stage), `npm run fuzz -- --steps 20000`, `npm run bench -- [--games 100] [--stage s1-fennick-ford]`, `npm run build`, `npm run e2e` (Playwright, port from `PW_PORT`, default 5282).
