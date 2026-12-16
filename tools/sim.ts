// npm run sim -- --games 200 [--seed 1]: headless games on every stage with invariants after every step.
// Mixes policies (enemy AI vs random player, enemy AI vs sensible bot) and random rosters. Games count is per stage.
import { isDeepStrictEqual } from 'node:util'
import { checkInvariants, deserialize, legalActions, replay, serialize } from '../src/engine'
import { chooseAction, randomAction } from '../src/ai'
import { tn } from '../src/engine'
import { STAGE_IDS, flag, makeRnd, play, randomLoadout, rosterFor } from './lib'

const games = flag('games', 200)
const firstSeed = flag('seed', 1)
let failures = 0
const t0 = Date.now()
const rows: string[] = []

for (const stageId of STAGE_IDS) {
  const wins = { player: 0, enemy: 0 }
  const reasons: Record<string, number> = {}
  let steps = 0, turns = 0, bad = 0
  for (let g = 0; g < games; g++) {
    const seed = firstSeed + g
    const rnd = makeRnd(seed * 7919)
    const useBot = g % 2 === 1
    const level = 1 + (g % 5)
    const loadout = g % 3 === 0 ? undefined : randomLoadout(stageId, rnd)
    const setup = { stageId, seed, roster: rosterFor(stageId, level, loadout) }
    let lastSave = 0
    const out = play(
      setup,
      { player: (s) => (useBot ? chooseAction(s, 'player') : randomAction(s, rnd)), enemy: (s) => chooseAction(s, 'enemy') },
      6000,
      (before, action, after, n) => {
        const inv = checkInvariants(after)
        if (inv.length) return `invariant: ${inv[0]} after ${JSON.stringify(action)}`
        const legal = legalActions(after)
        if (!after.result && (legal.length === 0 || !legal.some((a) => a.type === 'endPhase'))) return 'ARCH-3: legalActions empty or lacks endPhase'
        if (after.result && legal.length !== 0) return 'legalActions not empty after game over'
        if (n - lastSave >= tn(after, 'sim.saveCheckEvery')) {
          lastSave = n
          const text = serialize(after)
          const d = deserialize(text)
          if (!d.ok || !isDeepStrictEqual(d.state, after) || JSON.stringify(JSON.parse(text)) !== text) return 'ARCH-6: save round trip differs'
        }
        void before
        return null
      },
    )
    steps += out.steps
    turns += out.state.turn
    if (out.failure) { bad++; failures++; console.error(`FAIL ${stageId} seed ${seed}: ${out.failure}`); continue }
    wins[out.state.result!.winner]++
    reasons[out.state.result!.reason] = (reasons[out.state.result!.reason] ?? 0) + 1
    if (g % 20 === 0) {
      // Replay check on a sample: seed plus accepted action list reproduces the state.
      const again = replay(setup, out.state.log)
      if (!isDeepStrictEqual(again, out.state)) { failures++; console.error(`FAIL ${stageId} seed ${seed}: ARCH-7 replay differs`) }
    }
  }
  rows.push(`${stageId.padEnd(18)} games ${games}  player ${wins.player}  enemy ${wins.enemy}  reasons ${JSON.stringify(reasons)}  avg steps ${(steps / games).toFixed(0)}  avg turns ${(turns / games).toFixed(1)}  failures ${bad}`)
}
console.log(rows.join('\n'))
console.log(`sim: ${failures === 0 ? 'OK, 0 invariant failures' : `${failures} FAILURES`} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
process.exit(failures === 0 ? 0 : 1)
