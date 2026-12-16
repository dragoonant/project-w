# Engine API

The exact public surface of the pure rules engine (`src/engine`), the AI (`src/ai`) and the campaign (`src/campaign`). The client builds on this page alone. Rule ids (`CLASH-4`) and rulings (`R-5`) refer to `docs/spec/10-rules.md`. Everything here is plain TypeScript with no DOM, three.js or React.

```ts
import { createGame, createGameWithEvents, step, legalActions, query, serialize, deserialize, view, replay, tn } from '../engine'
import { chooseAction, sensibleBot, randomAction } from '../ai'
import { newCampaign, recommendedLoadout, validateMuster, makeSetup, applyBattleResult, SAVE_KEY, toEnvelope, fromEnvelope } from '../campaign'
```

## 1. Usage in 20 lines
```ts
const campaign = newCampaign()                                   // { stageIndex: 0, gold: 420, heroes, cleared: [] }
const loadout = recommendedLoadout(campaign)                     // { rowan: ['pike','bow','bow','blade'], mirelle: ['blade','bow',null] }
const made = makeSetup(campaign, loadout, 42)                    // { ok: true, setup, cost } | { ok: false, errors }
if (!made.ok) throw new Error(made.errors.join())
let { state, events } = createGameWithEvents(made.setup)         // events of the turn-1 phase start, incl. script 's1-start'
const to = query.moveRange(state, 'rowan')[0]!                   // { x, y, cost }
const r = step(state, { type: 'move', unitId: 'rowan', to })     // { ok: true, state, events } | { ok: false, reason }
if (r.ok) { state = r.state; /* animate r.events in order */ }
for (const t of query.attackTargets(state, 'rowan-t0'))          // [{ targetId, distance }]
  console.log(query.clashPreview(state, 'rowan-t0', t.targetId)?.expected)   // { inflicted, suffered }
while (!state.result) {                                          // let the AI play both sides (or step only side 'enemy')
  const s = step(state, chooseAction(state, state.phase))
  if (!s.ok) throw new Error(s.reason)
  state = s.state
}
const next = applyBattleResult(campaign, loadout, state)         // victory: gold, levels, next stage. Defeat: same campaign object
```

## 2. State (`State`, plain JSON)
`serialize(state)` is `JSON.stringify`; `deserialize(text)` returns `{ ok: true, state } | { ok: false, reason }`. A state is only ever replaced, never mutated: keep the latest `r.state`.

| Field | Meaning |
|---|---|
| `v` | 1 |
| `stageId`, `seed`, `setup` | what `createGame` was given (`setup = { stageId, seed, roster }`) |
| `turn`, `phase` | 1-based turn; `'player'` or `'enemy'` is the side that acts now |
| `result` | `null` while running, else `{ winner: 'player' \| 'enemy', reason: 'bossDefeated' \| 'rowanDefeated' \| 'turnLimit' }` |
| `units` | every unit on the board (below), in a stable order |
| `reserves` | units not yet arrived (Mirelle and her squads in stage 1 until turn 2) |
| `map` | `{ w, h, rows: string[], legend: { [char]: terrainId } }`; read tiles with `terrainId(state.map, x, y)` |
| `heroes` | `{ [heroId]: { level, xp } }` live progress of the player commanders |
| `bossId`, `turnLimit` | the commander whose removal wins; last turn |
| `fired` | ids of triggers already fired |
| `rng`, `forced` | sfc32 state; `forced` is a test hook, always `[]` in play |
| `tuning` | flattened copy of `tuning.json` (`tn(state, 'clash.base')`) |
| `seq` | event counter |
| `log` | accepted actions (ARCH-7): `replay(state.setup, state.log)` rebuilds the same state |

### Unit
`id` (see conventions), `side`, `kind` (`'commander' | 'troop'`), `defId` (commander id or troop type), `name`, `skin` (art key), `type` (`blade pike rider bow mage`), `at df mv range` (base stats, elite bonus included), `strength` (1-10, a unit at 0 is removed), `x y`, `leaderId` (troops: their commander), `level xp mp maxMp`, `aura {at, df}`, `commandRange`, `spells`, `moved`, `done` (has acted/waited this phase), `stance` (enemy commanders: `'advance' | 'hold' | 'guard'`, else null), `waypoint`, `elite`.

**Ids.** Player commanders `rowan`, `mirelle`, `osk`; their troops `<hero>-t<slot>` (`rowan-t0`). Enemy commanders: stage entry id (`brack`, `sergeant-1`, `sergeant-2`, `sable`, `ysolt`, `morrow`), troops `<commander>-t<i>`. Reinforcements `<leader>-<triggerId>-<i>`.

**Skins** (art keys for models and portraits): commanders use their id (`rowan mirelle osk brack sergeant sable ysolt morrow`); troops `ald-blade ald-pike ald-rider ald-bow` (player) and `thw-blade thw-pike thw-rider thw-bow` (enemy). `unit.elite` squads may get a distinct tint.

**Terrain ids** (`terrainId`): `plain road bridge forest hill ford river wall floor gate camp keep`. Details (names, costs, defence, heals) in `TERRAIN`. Stage legend characters: `. r B f h : ~ # _ G c K` map to these in that order (see each stage file's `legend`).

## 3. Functions
| Function | Contract |
|---|---|
| `createGame(setup): State` | ARCH-1. `setup = { stageId, seed, roster }`, `roster = { heroes: { [id]: { level, xp } }, troops: { [id]: (TroopType\|null)[] } }`. Runs the turn-1 phase start. |
| `createGameWithEvents(setup): { state, events }` | Same, plus the events of that phase start (opening script `s1-start` etc.). Use this one in the client. |
| `step(state, action): StepResult` | ARCH-2. Pure, never throws on bad input. `{ ok: true, state, events }` or `{ ok: false, reason }` (state unchanged). Any action after `state.result` is set is rejected. |
| `legalActions(state): Action[]` | Every legal action for `state.phase`: each unit's moves, attacks, casts, rally, wait, plus `endPhase`. Empty only after the game is over. |
| `view(state, side): State` | ARCH-4: returns the state (no hidden information in this slice). |
| `replay(setup, log): State` | Re-plays an action list; throws if an action is rejected. |
| `serialize / deserialize` | see above. |
| `checkInvariants(state): string[]` | Empty when sound (used by sim and fuzz). |
| `tn(state, key): number` | Tuning value (throws on a missing key). |
| `chooseAction(state, side = state.phase): Action` | AI-1..3. Deterministic, always legal. Returns `{ type: 'endPhase' }` when the side has nothing left, when it is not that side's phase, or when the game is over. Call it in a loop with `step`. |
| `sensibleBot(state): Action` | `chooseAction(state, 'player')`: the bench's player. Useful as a "hint" or for `?bot=` test switches. |
| `randomAction(state, rnd): Action` | Uniform over `legalActions` (`rnd: () => number` in [0,1)). For flow tests and fuzzing. |

**Actions** (TURN-4): `{ type: 'move', unitId, to: {x,y} }`, `{ type: 'attack', unitId, targetId }`, `{ type: 'cast', unitId, spellId, targetId }` (self spells: `targetId` is the caster), `{ type: 'rally', unitId }`, `{ type: 'wait', unitId }`, `{ type: 'endPhase' }`. A unit moves once, then takes one action (attack, cast, rally, wait); acting ends its turn (`done`). A phase never ends by itself (R-1): send `endPhase`.

**Driving the enemy phase.** After the player's `endPhase`, `state.phase === 'enemy'`. Loop `chooseAction(state, 'enemy')` -> `step` until `state.phase === 'player'` or `state.result`; show each batch of `events` as it comes. A full enemy phase is typically 10-40 steps, 1-3 ms each.

## 4. `query.*` (every number a UI shows)
| Query | Returns |
|---|---|
| `moveRange(state, unitId)` | `{ x, y, cost }[]`: tiles the unit may end on now (empty if it moved, is done, or it is not its side's phase). |
| `movePath(state, unitId, to)` | `Pos[] \| null`: the path `step` would take (excludes the start tile). |
| `attackTargets(state, unitId, fromTile?)` | `{ targetId, distance }[]` attackable from `fromTile` (default: where it stands). |
| `attackTiles(state, unitId, targetId)` | `Pos[]`: tiles (incl. the current one) it could attack that target from, given it may still move. |
| `clashPreview(state, attackerId, targetId, fromTile?)` | `ClashPreview \| null` (null if out of range): `expected { inflicted, suffered }` (roll = 1), `band { inflicted: [min,max], suffered: [min,max] }`, `attack` and `counter` full `LossBreakdown` (counter null when the defender cannot answer), `kills`, `dies`, `distance`, `from`. |
| `castTargets(state, unitId, spellId)` | `string[]` valid target ids ([] if it cannot cast now). |
| `castPreview(state, unitId, spellId, targetId)` | `{ kind: 'damage' \| 'heal' \| 'healTroops', expected, band, targets, mpCost }` (damage negative). |
| `commandRange(state, commanderId)` | `Pos[]` in-bounds tiles within the commander's command range. |
| `unitCard(state, unitId, at?)` | `UnitCard`: effective `at`/`df` with `modifiers: { label, at, df }[]` (Base, Command aura (name), Level n, Terrain (name)), `strength level xp xpToNext mp maxMp mv range commandRange spells terrain inCommand stance moved done`. `at` previews a tile. |
| `exposure(state, unitId, tile?)` | `{ expected, attackers }`: expected losses its foes could inflict if it stood there (threat overlay). |
| `objectives(state)` | `{ id, kind: 'win' \| 'lose', text, done, progress? }[]`: `defeat-boss`, `protect-rowan`, `turn-limit` (progress `"Turn 3 of 16"`). |
| `battleResult(state)` | `null` while running, else `{ winner, reason, turn, survivingTroops, heroes }`. |

`LossBreakdown` carries every term of CLASH-4: `role, attackerId, targetId, strengthBefore, distance, at {base, aura, level, total}, df {base, aura, level, terrain, total}, diff, ratio, tri, roleFactor, roll, raw, min, losses`.

Data tables for display: `TERRAIN`, `TROOPS` (name, stats, cost, skins), `COMMANDERS`, `SPELLS`, `STAGES`, `STAGE_ORDER`, `stageData(id)`.

## 5. Events (ARCH-8)
`step` returns the events of the action in order; each has `seq` (strictly increasing across the battle). A clash looks like: `clash`, then `xp`/`levelUp`, `unitRemoved` and `rout` events it caused, then possibly `triggerFired`, `script`, `spawn`, `gameOver`.

| `type` | Payload |
|---|---|
| `phaseStart` | `side, turn` |
| `phaseEnd` | `side, turn` |
| `moved` | `unitId, from, to, path: Pos[], cost` |
| `clash` | `attackerId, defenderId, distance, attack: LossBreakdown, counter: LossBreakdown \| null, attackerStrength: [before, after], defenderStrength: [before, after]` |
| `cast` | `unitId, spellId, targetId, mpBefore, mpAfter` |
| `spellDamage` | `sourceId, targetId, spellId, base, levelBonus, roll (-1..1), losses, strength: [before, after]` |
| `heal` | `unitId, amount (actual), source: 'commander' \| 'site' \| 'rally' \| 'mend' \| 'rallying-cry', strength: [before, after], byId \| null` |
| `mpRegen` | `unitId, amount, mp` |
| `rallied` | `unitId` (after its `heal`) |
| `waited` | `unitId` |
| `unitRemoved` | `unit: UnitSnapshot { id, side, kind, defId, skin, type, x, y, leaderId }, reason: 'slain' \| 'rout', byId \| null` |
| `rout` | `unitId, leaderId` (precedes that squad's `unitRemoved` with reason `rout`) |
| `xp` | `unitId, amount, reason: 'losses' \| 'troopLosses' \| 'destroySquad' \| 'defeatCommander', total, level` (total and level are after the gain) |
| `levelUp` | `unitId, level, at, df (total level bonus now), maxMp` |
| `stance` | `unitId, from, to, reason: 'wake' \| 'trigger'` |
| `triggerFired` | `id` |
| `script` | `id` (see `docs/SCRIPT-IDS.md`); pauses nothing: show the scene and continue |
| `spawn` | `units: Unit[]` (full copies, already in `state.units`) |
| `gameOver` | `winner, reason` (last event of the battle) |

Phase-start effects (heals, mp regeneration, stance wakes, turn triggers) arrive in the events of the `endPhase` step, after `phaseStart`.

## 6. Campaign (`src/campaign`)
`CampaignState = { stageIndex, gold, heroes: { [id]: { level, xp } }, cleared: string[] }` (plain JSON, GOLD-4). `Loadout = { [heroId]: (TroopType | null)[] }`.

| Function | Contract |
|---|---|
| `newCampaign()` | stage 0, 420 gold, Rowan and Mirelle at level 1. Osk joins after stage 1. |
| `currentStageId(c)` / `isComplete(c)` | `null` / `true` once all three are cleared. |
| `musterHeroes(c)` | heroes in the current stage's company (stage 1: rowan, mirelle). Slots: `COMMANDERS[id].slots` (4, 3, 4). |
| `recommendedLoadout(c)` | GOLD-3 one-tap default, trimmed to what `c.gold` affords. |
| `validateMuster(c, loadout)` | `{ ok, cost, errors: string[] }`. Cost per `TROOPS[type].cost`. |
| `loadoutCost(loadout)` / `troopCost(type)` | numbers for the muster screen's running total. |
| `makeSetup(c, loadout, seed)` | `{ ok: true, setup, cost } \| { ok: false, errors }`; feed `setup` to `createGameWithEvents`. Gold is **not** spent yet (R-9). |
| `applyBattleResult(c, loadout, finalState)` | Victory: levels and xp kept, `gold - cost + reward + 15 per surviving troop`, stage cleared, `stageIndex + 1`, new heroes join. Defeat or unfinished: returns `c` itself. |

Per-stage numbers: `STAGES[id].reward` (450, 600, 0), `.recommendedLoadout`, `.budget`, `.turnLimit`, `.objectiveText`.

**Save envelope (SAVE-1)** in `src/campaign/save.ts`: `SAVE_KEY = 'pw-save'`, `toEnvelope({ campaign, screen, scene?, loadout?, battle?: { setup, seed, log, snapshot } })` returns the JSON text, `fromEnvelope(text \| null)` returns `{ ok: true, save } \| { ok: false, reason }`, `describeSave(save)` is the Continue line (`The Toll at Fennick Ford (battle, turn 4), 420 gold`). The client owns `localStorage`; save after every accepted action. Resume a battle with `snapshot` (a full `State`).

## 7. Scripts, triggers, stances
Triggers (`STAGES[id].triggers`) fire once and may emit `script` events (the client shows the dialogue; `docs/SCRIPT-IDS.md` lists every id, when it fires and who is on the field), change a commander's stance, spawn units or bring in a reserve hero. The engine changes no rules state for a script. Stances: `advance` charges, `hold` sleeps until a player unit is within 5 tiles of the group (then a `stance` event with reason `wake`) or the group takes losses, `guard` never leaves its post.

## 8. Things worth knowing
- Distances are Manhattan; movement is 4-way; bows reach 1-2; there is no line of sight and no zone of control.
- `moveRange` and `attackTargets` return nothing when it is not the unit's side's phase, so highlight only for the active side.
- Previews already use the tile the unit would stand on, so hovering a tile (`fromTile`) shows its aura and terrain effects.
- Riders pay the rider column of the terrain table (forest 3). `moveRange` accounts for it.
- Level bonuses and auras are never written into `at`/`df`: show `unitCard(...).at/df` and its `modifiers`.
- Stage 1 starts with Mirelle in `state.reserves`; she appears on turn 2 (events `spawn` then `script s1-mirelle-arrives`).
- `legalActions` is cheap enough to call every step for a few dozen units; `chooseAction` takes a few ms for the whole enemy phase per action.
