// npm exec tsx tools/trace.ts <stage> <seed> <maxSteps> [--tune k=v,...]: print one bot-vs-AI game, action by action.
import { createGame, step, STAGES } from '../src/engine'
import { chooseAction } from '../src/ai'
import { tuneOverrides } from './lib'
const stageId = process.argv[2] ?? 's1-fennick-ford'
const st = STAGES[stageId]!
const roster = { heroes: Object.fromEntries(st.player.heroes.map((h) => [h.id, { level: st.expectedLevel, xp: 0 }])), troops: st.recommendedLoadout }
let s = createGame({ stageId, seed: Number(process.argv[3] ?? 1), roster })
s = { ...s, tuning: { ...s.tuning, ...tuneOverrides() } }
let n = 0
const maxN = Number(process.argv[4] ?? 80)
const fmt = (u: { id: string; x: number; y: number; strength: number }): string => `${u.id}@${u.x},${u.y}:${u.strength}`
while (!s.result && n < maxN) {
  const a = chooseAction(s, s.phase)
  const r = step(s, a)
  if (!r.ok) { console.log('REJECT', a, r.reason); break }
  const ev = r.events.filter((e) => ['clash', 'spellDamage', 'unitRemoved', 'heal', 'script', 'levelUp'].includes(e.type)).map((e) => e.type === 'clash' ? `clash ${e.attackerId}->${e.defenderId} -${e.attack.losses}/-${e.counter?.losses ?? 0}` : e.type === 'unitRemoved' ? `REMOVED ${e.unit.id}` : e.type === 'spellDamage' ? `spell ${e.sourceId}->${e.targetId} -${e.losses}` : e.type === 'script' ? `script ${e.id}` : e.type === 'levelUp' ? `LEVEL ${e.unitId}` : `heal ${e.type === 'heal' ? e.unitId + '+' + e.amount : ''}`)
  if (a.type === 'endPhase') {
    const key = s.units.filter((u) => u.kind === 'commander').map(fmt).join(' ')
    console.log(`--- T${s.turn}${s.phase[0]} end | ${key} | player troops ${s.units.filter((u) => u.side === 'player' && u.kind === 'troop').length} enemy troops ${s.units.filter((u) => u.side === 'enemy' && u.kind === 'troop').length}`)
  } else console.log(`T${s.turn}${s.phase[0]}`, a.type, 'unitId' in a ? a.unitId : '', a.type === 'move' ? `-> ${a.to.x},${a.to.y}` : a.type === 'attack' ? `-> ${a.targetId}` : '', ev.join('; '))
  s = r.state; n++
}
console.log(s.result, s.turn)
