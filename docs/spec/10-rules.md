# Project W rules spec

**This is the spec.** Rule ids are stable. Every number below is a starting value marked *(tune)* where it is a guess; all of them live in `src/data/*.json` (tuning in `src/data/tuning.json`), and **the JSON wins** if this page and the data disagree. Tests are named by rule id. Ambiguities are logged in section 14 as `R-n | rule | what we did | why` and never block work. Where `GAME-DESIGN.md` and this spec disagree, the spec wins.

## 0. Engine contract (ARCH)
- **ARCH-1** `createGame(setup) -> state`. `setup = { stageId, seed, roster }` where `roster` is the campaign's heroes (level, xp) and hired troops per hero.
- **ARCH-2** `step(state, action) -> { ok: true, state, events } | { ok: false, reason }`. Pure, never mutates, never throws on bad input.
- **ARCH-3** `legalActions(state)` is never empty while the game is running; `endPhase` is always legal for the side to act.
- **ARCH-4** `view(state, side)`: there is no hidden information in this slice, so it returns the state; kept so fog can arrive later.
- **ARCH-5** `query.*` owns every number a UI shows: `moveRange(state, unitId)` (tiles with cost), `attackTargets`, `clashPreview(state, attackerId, targetId, fromTile?)` (expected losses both ways with the full breakdown), `castTargets`, `castPreview`, `commandRange(state, commanderId)`, `unitCard(state, unitId)` (effective stats with every modifier named), `objectives(state)`. UIs never do rules maths.
- **ARCH-6** State is plain JSON (no classes, Maps, Sets, functions, `undefined`). `serialize`/`deserialize` round-trip exactly.
- **ARCH-7** RNG is sfc32 and lives in `state.rng`. Seed plus `state.log` (the accepted action list) replays to the identical state.
- **ARCH-8** Every roll and every state change emits an event with its full breakdown; events drive the client's animation, feed and sound.
- **ARCH-9** The engine never hard-codes a rules number: `tn(state, 'clash.base')`. `npm run validate:data` checks every key read exists. No DOM, three.js or React in `src/engine/`.

## 1. Board and terrain (MAP)
- **MAP-1** Square grid, 4-way adjacency and movement. Distance is Manhattan.
- **MAP-2** Terrain table (`src/data/terrain.json`):

| Terrain | Move cost (foot / rider) | Defence bonus | Notes |
|---|---|---|---|
| plain | 1 / 1 | 0 | |
| road | 1 / 1 | 0 | |
| bridge | 1 / 1 | 0 | |
| forest | 2 / 3 | +4 | |
| hill | 2 / 2 | +3 | |
| ford | 3 / 3 | -3 | shallow water |
| river | impassable | | |
| wall | impassable | | blocks movement only |
| floor | 1 / 1 | 0 | castle court |
| gate | 1 / 1 | +2 | |
| camp | 1 / 1 | +2 | heals (HEAL-2) |
| keep | 1 / 1 | +5 | heals (HEAL-2) |

- **MAP-3** One unit per tile. A unit may pass through allied units but not stop on them, and may not enter or pass through enemy units.

## 2. Units (UNIT)
- **UNIT-1** Two kinds: **commanders** and **troops**. Every unit has `strength` 0-10 (ten soldiers; a commander's strength is their stamina). A unit at 0 is removed.
- **UNIT-2** Stats: `at`, `df`, `mv`, `range` (1, or 2 for bows), `type` (`blade`, `pike`, `rider`, `bow`, `mage`), `side`. Troops belong to exactly one commander (`leaderId`).
- **UNIT-3** Troop types (`src/data/units.json`) *(tune)*:

| Type | at | df | mv | range | Cost |
|---|---|---|---|---|---|
| Bladesmen (blade) | 20 | 16 | 4 | 1 | 50 |
| Pikemen (pike) | 18 | 20 | 3 | 1 | 60 |
| Riders (rider) | 23 | 15 | 6 | 1 | 90 |
| Archers (bow) | 17 | 12 | 4 | 2 | 75 |

Both factions use the same four types with different skins (`ald-*` for Aldermere, `thw-*` for the Verdant Host). Morrow's "elite" squads are `thw-*` with a bonus from stage data (`elite: { at, df }`, now +1/+1, R-12); a few other squads carry one too.

- **UNIT-4** Commanders (`src/data/commanders.json`) *(tune)*:

| Id | type | at | df | mv | range | Command range | Aura at/df | MP | Spells | Troop slots |
|---|---|---|---|---|---|---|---|---|---|---|
| rowan | blade | 27 | 23 | 5 | 1 | 3 | +4 / +3 | 3 | rallying-cry | 4 |
| mirelle | mage | 18 | 16 | 4 | 1 | 3 | +2 / +2 | 6 | firebolt, mend | 3 |
| osk | rider | 28 | 20 | 7 | 1 | 2 | +5 / +2 | 0 | | 4 |
| brack | blade | 24 | 20 | 4 | 1 | 2 | +3 / +2 | 0 | | 4 |
| sergeant | blade | 22 | 18 | 4 | 1 | 2 | +2 / +2 | 0 | | 3 |
| sable | rider | 28 | 21 | 7 | 1 | 3 | +4 / +3 | 0 | | 4 |
| ysolt | mage | 19 | 17 | 4 | 1 | 3 | +2 / +3 | 6 | briar-lash | 3 |
| morrow | pike | 30 | 26 | 4 | 1 | 3 | +5 / +4 | 0 | | 4 |

## 3. Command (CMD)
- **CMD-1** A troop within its own commander's command range (Manhattan) adds the commander's aura to its `at` and `df`. Outside the range it gets nothing.
- **CMD-2** When a commander is removed, every troop it leads **routs**: removed at once, one `rout` event per squad.
- **CMD-3** Commanders never receive an aura.

## 4. Turn structure (TURN)
- **TURN-1** A turn is a player phase then an enemy phase. Turn 1 starts with the player phase.
- **TURN-2** In its side's phase each unit may **move once** (MOVE-1) and then take **one action**: attack, cast, rally (commanders) or wait. A unit may act without moving. After its action the unit is done for the phase. Moving without acting leaves the unit able to act until the phase ends.
- **TURN-3** `endPhase` ends the phase with any units unused. Phase start applies HEAL-1, HEAL-2, MP-1 and stage triggers (STG-3) in that order.
- **TURN-4** Actions: `{type:'move', unitId, to:{x,y}}`, `{type:'attack', unitId, targetId}`, `{type:'cast', unitId, spellId, targetId}`, `{type:'rally', unitId}`, `{type:'wait', unitId}`, `{type:'endPhase'}`.

## 5. Movement (MOVE)
- **MOVE-1** A unit spends up to `mv` points along a 4-way path; each tile entered costs its terrain cost for the unit's mover class (riders use the rider column, all others foot).
- **MOVE-2** No zones of control. MAP-3 applies.
- **MOVE-3** A move is one action carrying only the destination; the engine picks a cheapest path and emits it in the `moved` event.

## 6. Clash (CLASH)
An attack resolves as one simultaneous **clash**.
- **CLASH-1** The attacker must be within its `range` of the target (Manhattan 1, or 1-2 for bows).
- **CLASH-2** The defender **counters** only if the attacker is within the defender's `range`. A bow attacked from distance 1 counters; a melee unit attacked from distance 2 does not.
- **CLASH-3** Effective stats: `effAt = at + aura.at + level bonus`; `effDf = df + aura.df + level bonus + terrain defence of the unit's own tile`.
- **CLASH-4** Losses inflicted by X on Y, using X's strength **before** the clash:
  `ratio = clamp(1 + (effAt_X - effDf_Y) / clash.spread, clash.ratioMin, clash.ratioMax)`
  `raw = (strength_X / 10) * clash.base * ratio * tri(X, Y) * role * roll`, `roll` uniform in `[clash.rollMin, clash.rollMax]`
  `losses = clamp(floor(raw + 0.5), min, strength_Y)` where `min` is `clash.minInitiator` for the attacker and 0 for the counter.
  `role` is 1 for the attacker and `clash.counter` for the defender. Values *(tune)*: `base 4.0`, `spread 25`, `ratioMin 0.3`, `ratioMax 2.0`, `rollMin 0.85`, `rollMax 1.15`, `counter 0.8`, `minInitiator 1`.
- **CLASH-5** Class triangle `tri(X, Y)`: blade beats pike, pike beats rider, rider beats blade: `clash.triAdvantage 1.35` for the winner's losses inflicted, `clash.triDisadvantage 0.75` for the loser's. Any melee type against a bow at distance 1: `clash.vsBowMelee 1.25`. Mage and all other pairings: 1.
- **CLASH-6** Both sides' losses are applied together; either or both may be removed. The `clash` event carries both breakdowns (every term of CLASH-4).
- **CLASH-7** `query.clashPreview` returns the expected losses (roll = 1) and the min-max band for both sides, from any tile the attacker could attack from.

## 7. Spells and MP (SPELL, MP)
- **MP-1** A commander regains `mp.regen` (1) MP at the start of its side's phase, up to its maximum.
- **SPELL-1** Casting is the unit's action (TURN-2). Target must be within the spell's range (Manhattan) of the caster. No line of sight.
- **SPELL-2** Spells (`src/data/spells.json`) *(tune)*:

| Id | Cost | Range | Target | Effect |
|---|---|---|---|---|
| firebolt | 2 | 4 | enemy unit | losses = `3 + floor(level / 2)` plus a roll of -1, 0 or +1; ignores df and terrain |
| mend | 2 | 3 | allied unit (not self) | +4 strength, max 10 |
| rallying-cry | 3 | self | every own troop in command range | +2 strength each, max 10 |
| briar-lash | 2 | 3 | enemy unit | losses = `2 + floor(level / 2)` plus a roll of -1, 0 or +1 |

## 8. Healing (HEAL)
- **HEAL-1** At the start of a side's phase, each of its troops adjacent (4-way) to its own commander regains `heal.besideCommander` (3) strength, max 10.
- **HEAL-2** At the start of a side's phase, each of its units standing on `camp` or `keep` regains `heal.site` (2), max 10 (stacks with HEAL-1).
- **HEAL-3** **Rally** (commander action): the commander regains `heal.rally` (3), max 10.

## 9. Experience and levels (XP)
- **XP-1** Only commanders have levels (1 to `xp.maxLevel` 10). A commander gains `xp.perLoss` (4) per point of strength it removes, and `xp.perTroopLoss` (2) per point its own troops remove; `xp.destroySquad` (10) when it or its troops remove a troop unit; `xp.defeatCommander` (40) for removing a commander.
- **XP-2** Level up at `xp.perLevel` (100) x current level; surplus carries. Each level above 1: +2 at, +1 df; mages also +1 max MP. A `levelUp` event is emitted.
- **XP-3** Player commanders' level and xp persist through the campaign. Enemy commanders have a preset level in stage data.

## 10. Muster and gold (GOLD)
- **GOLD-1** Before each stage the player hires troops: each hero has `slots` troop slots; each slot holds one troop type or stays empty; cost per UNIT-3. Troops do not carry over between stages.
- **GOLD-2** Starting gold `gold.start` (420). Clearing a stage pays its `reward` (stage 1: 450, stage 2: 600) plus `gold.perSurvivingSquad` (15) per player troop unit alive at victory. Unspent gold carries.
- **GOLD-3** The muster screen offers a recommended loadout (affordable, data-driven per stage) as a one-tap default.
- **GOLD-4** Muster and campaign state live in `src/campaign/` (pure, plain JSON): `{ stageIndex, gold, heroes: { id: { level, xp } }, cleared: [] }`.

## 11. Stages and objectives (STG)
- **STG-1** Stage data (`src/data/stages/<id>.json`): size, terrain grid (rows of single-character codes with a legend), player start tiles per hero with troop tiles around them, enemy commanders with level, troops, positions and AI stance, objectives, triggers, turn limit, reward. Also `recommendedLoadout` (GOLD-3), `budget` (the gold a player is expected to hold; the loadout must fit it) and `expectedLevel` (hero level the bench uses), see R-13.
- **STG-2** Win: the stage's boss commander is removed. Lose: Rowan is removed, or the turn limit's last enemy phase ends. A `gameOver` event carries the result and reason.
- **STG-3** Triggers: `{ when: { turn, phase } | { commanderDefeated: id } | { playerEntersRegion: rect }, once: true, do: [ { spawn: ... } | { script: scriptId } | { stance: { commander, to } } ] }`. A `script` action only emits a `script` event with the id (the client shows the dialogue); it never changes rules state.
- **STG-4** Reinforcements spawn on the listed tiles, or the nearest free tile if occupied.
- **STG-5** The three stages are `s1-fennick-ford`, `s2-thornwood`, `s3-harrowmere` as described in `GAME-DESIGN.md` section 6.

## 12. AI
- **AI-1** The enemy is a utility AI (weights live in `src/data/tuning.json` under `ai.*`) reading only `view`, `legalActions` and `query.*`. It scores candidate move-then-action pairs by expected losses inflicted minus taken (weighted), triangle advantage, keeping troops inside command range, finishing weak units and pressure on Rowan.
- **AI-2** Stances per commander group: `advance` (close with the nearest player unit), `hold` (stay until a player unit is within `ai.wakeRange` 5 of the commander or any of its troops, then `advance`), `guard` (never leaves its tile; its troops stay within command range; attacks what comes adjacent).
- **AI-3** The AI is deterministic for a given state and must always return a legal action; a stall cap ends its phase.
- **AI-4** Bench gate: the AI beats a random-legal player at least 95% of games on each stage; a scripted "sensible player" bot (same utility AI on the player side with a recommended loadout) wins each stage between 55% and 90% *(tune toward 75%)*.

## 13. Save (SAVE)
- **SAVE-1** Rule 22 of the knowledge base: autosave after every accepted action and on every campaign step; one versioned envelope `{ v, campaign, screen, battle?: { setup, seed, log, snapshot } }` under `localStorage` key `pw-save`; the snapshot reopens. Continue names what it reopens. A finished campaign clears the battle part.

## 14. Rulings log
`R-n | rule | what we did | why`

| R-n | Rule | What we did | Why |
|---|---|---|---|
| R-1 | TURN-2, TURN-3 | A phase does not end by itself when every unit is done: the side must send `endPhase` (the client shows an End Phase button, the AI sends it when nothing is left). A unit that moved but did not act stays able to act until the phase ends. | Keeps `step` free of hidden transitions and the "move, look, then decide" flow of the genre. |
| R-2 | CLASH-4 | The attacker's roll is drawn first, then the counter's (only drawn if a counter happens); rolls are continuous floats in `[rollMin, rollMax]`; `floor(raw + 0.5)` rounds .5 up. A defender removed by the clash still counters with its strength before the clash. | Deterministic RNG order; simultaneous clash per CLASH-6. |
| R-3 | CLASH-5 | The triangle uses the unit `type` for commanders too (Rowan and Brack are blades, Osk and Sable riders, Morrow a pike). The bow factor `vsBowMelee` applies to the melee unit's own inflicted losses at distance 1, not to the bow's counter. Mages (Mirelle, Ysolt) are in no triangle and give no bonus against bows. | Matches "any melee type against a bow at distance 1" and "mage and all other pairings: 1". |
| R-4 | AI-2 | Hold-to-advance is an engine rule, not AI state: at the start of the enemy phase a `hold` commander whose group has a player unit within `ai.wakeRange` (5) becomes `advance` (`stance` event, reason `wake`), and a hold group wakes at once when any of its units takes losses. Hold groups and their troops never move while asleep. Guard commanders never move; their troops move only to tiles within the commander's command range. | The client needs to show a group waking; a pure AI could not persist it. |
| R-5 | SPELL-2, HEAL-3 | `mend` can only target an ally below full strength, `rallying-cry` is only castable when at least one of the caster's troops in range is hurt, `rally` only below full strength. `wait` exists for doing nothing. | Stops the AI and bots wasting MP, keeps `legalActions` meaningful. |
| R-6 | STG-3, STG-4 | Added trigger actions `{ spawnReserve: heroId }` (Mirelle waits in `state.reserves` and joins on turn 2 at her listed tiles, or the nearest free tile) and `{ spawn: { leader, troops } }` (reinforcements for an existing commander) next to `{ spawn: { group } }`. `turn` triggers are checked at phase start; `commanderDefeated` and `playerEntersRegion` after every accepted action and at phase start. Triggers also run on the action that ends the battle, so `s1-brack-defeated` and the other ending scripts are emitted. Spawned unit ids are `<leader>-<triggerId>-<n>`. | The design says Mirelle arrives on turn 2 with her squads; endings need their script events. |
| R-7 | STG-2 | If Rowan and the boss are removed by the same action, the player loses. The turn limit ends the game when the enemy phase of turn `turnLimit` ends. | Loss priority; "turn 16 ends". |
| R-8 | XP-1 | Spell damage counts like a clash for xp (per point removed, squad destroyed, commander defeated). Routed troops give no xp. Enemy commanders earn no xp (their level is preset). An `xp` event is emitted before any `levelUp` events it causes. Level bonuses are computed from `level`, never written into `at`/`df`. A mage that levels up gains +1 max MP and +1 current MP. | Keeps XP-2 reversible and the unit card able to name every modifier. |
| R-9 | GOLD-1, GOLD-2 | Gold is charged when a stage is **won** (`applyBattleResult`), not at muster: a lost battle returns the campaign unchanged, so a retry costs nothing. Troops in reserve (Mirelle's squads before she arrives) count as survivors. Stage 3 pays reward 0 (the campaign ends). Osk joins the campaign after stage 1 at Rowan's level (`joins` in stage data). | Matches "troops do not carry over" and avoids a refund dance. |
| R-10 | STG-5 | Stage 2's "ruined lantern-post" is a `camp` tile ringed by hills in the east arena. Stage 3's breach is two `hill` (rubble) tiles in the west wall; the keep is a walled chamber reached through an inner gate at (17,4). The stage 1 camp (toll house) is one `camp` tile at (5,4) (a second camp made the stage too easy). | Terrain codes cover the descriptions without new terrain types. |
| R-11 | UNIT-3 | **Costs changed:** blade 60 to 50, pike 70 to 60, rider 110 to 90, bow 90 to 75 (about x0.83). | With the old prices the budgets after stages 1 and 2 (about 530 and 670 gold) bought too few squads to beat stage 3 above 15% with the recommended heroes (a bot with the old prices and an 8-squad loadout won about 3-15%); after the change the three stages sit near 78%, 70% and 63% (see the bench table in `STATUS.md`). |
| R-12 | UNIT-3, STG-5 | Stage data balance: Brack's four squads are elite (+2/+2) and Brack is level 4, Sergeants at Fennick Ford level 2; Thornwood Sable level 4 with four elite (+2/+2) riders, northern archers elite (+1/+1), Sergeants level 3; Harrowmere Sergeants level 3 with two squads each (pikes at the gate are `hold`, not `guard`: guard pikes made the stage unwinnable, 3% to 20%), Ysolt level 4, Morrow level 4 with elite (+1/+1) squads. | Numbers found with `npm run bench`; the design only fixes the commanders and Ysolt's and Morrow's squad counts. |
| R-13 | AI-4 | The bench plays each stage at the hero level the campaign reaches (`expectedLevel`: 1, 2, 3, measured by the campaign run) with the stage's `recommendedLoadout`, which must fit `budget` (420, 540, 670; the campaign run shows 420, 531, 674 gold at stage start). The bench also plays whole campaigns. | A stage balanced at the wrong levels or gold would not describe the game. |
| R-14 | AI-1 | The utility AI also scores spells (damage, mend, rallying cry) and rally, discounts risk by `ai.enemyBold` (0.5) for the enemy and by a caution that shrinks as the turn limit nears for the sensible bot, and plays Rowan more carefully (`ai.botCaution`). Unit values: Rowan 2.5, the stage boss 3, other commanders 2, troops 1. | The first versions either charged to death or stalled to the turn limit. |
| R-15 | ARCH-1 | `createGame` runs the turn-1 phase start, so turn-1 scripts exist; `createGameWithEvents` returns those events (`s1-start`) along with the state. | The client must be able to show the opening scene. |
| R-16 | CMD-1 | The aura is measured from the troop's tile (including a hypothetical tile in `clashPreview` and `unitCard`) to the commander's current tile; a commander's level bonus never reaches its troops. | Previews must match what the clash will do after the move. |
| R-17 | MAP-3 | `moveRange` lists tiles the unit may end on; passing through allies is allowed in the pathing but not shown as destinations. Reaching your own tile is not a move. | |
