// npm run bench -- [--games 100] [--seed 1]: AI-4. (A) enemy AI vs a random-legal player: the AI must win at least 95%.
// (B) the sensible bot with the stage's recommended loadout at the stage's expected hero level vs the enemy AI: 55-90%.
import { STAGES } from '../src/engine'
import { chooseAction, randomAction } from '../src/ai'
import { STAGE_IDS, flag, makeRnd, play, rosterFor } from './lib'

const games = flag('games', 100)
const seed0 = flag('seed', 1)
const only = process.argv.includes('--stage') ? process.argv[process.argv.indexOf('--stage') + 1] : null
let ok = true
const lines: string[] = []
lines.push('| Stage | Enemy AI vs random player | avg turns | Sensible bot vs enemy AI | avg turns | bot loses by |')
lines.push('|---|---|---|---|---|---|')
const t0 = Date.now()
for (const stageId of STAGE_IDS) {
  if (only && stageId !== only) continue
  const st = STAGES[stageId]!
  let aiWins = 0, aiTurns = 0, botWins = 0, botTurns = 0, errors = 0
  const lossBy: Record<string, number> = {}
  for (let g = 0; g < games; g++) {
    const seed = seed0 + g
    const rnd = makeRnd(seed * 104729)
    const setup = { stageId, seed, roster: rosterFor(stageId, st.expectedLevel) }
    const a = play(setup, { player: (s) => randomAction(s, rnd), enemy: (s) => chooseAction(s, 'enemy') }, 8000)
    if (a.failure) { errors++; console.error(`${stageId} seed ${seed} (random): ${a.failure}`) }
    if (a.state.result?.winner === 'enemy') aiWins++
    aiTurns += a.state.turn
    const b = play(setup, { player: (s) => chooseAction(s, 'player'), enemy: (s) => chooseAction(s, 'enemy') }, 8000)
    if (b.failure) { errors++; console.error(`${stageId} seed ${seed} (bot): ${b.failure}`) }
    if (b.state.result?.winner === 'player') botWins++
    else { const r = b.state.result?.reason ?? 'unfinished'; lossBy[r] = (lossBy[r] ?? 0) + 1 }
    botTurns += b.state.turn
  }
  const aiPct = (100 * aiWins) / games, botPct = (100 * botWins) / games
  const pass = aiPct >= 95 && botPct >= 55 && botPct <= 90 && errors === 0
  if (!pass) ok = false
  lines.push(`| ${stageId} | ${aiPct.toFixed(0)}% | ${(aiTurns / games).toFixed(1)} | ${botPct.toFixed(0)}% | ${(botTurns / games).toFixed(1)} | ${Object.entries(lossBy).map(([k, v]) => `${k} ${v}`).join(', ') || '-'} | ${pass ? 'pass' : 'FAIL'}`)
}
console.log(lines.join('\n'))
console.log(`bench: ${games} games per cell, ${((Date.now() - t0) / 1000).toFixed(0)}s, ${ok ? 'AI-4 PASS' : 'AI-4 not met'}`)
process.exit(ok ? 0 : 1)
