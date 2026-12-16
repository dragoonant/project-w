import { createGame, step, STAGES } from '../src/engine'
import { chooseAction } from '../src/ai'
const stageId = process.argv[2] ?? 's1-fennick-ford'
const st = STAGES[stageId]!
const roster = { heroes: { rowan: { level: 1, xp: 0 }, mirelle: { level: 1, xp: 0 }, osk: { level: 1, xp: 0 } }, troops: st.recommendedLoadout }
let s = createGame({ stageId, seed: Number(process.argv[3] ?? 1), roster })
let n = 0
const maxN = Number(process.argv[4] ?? 80)
while (!s.result && n < maxN) {
  const a = chooseAction(s, s.phase)
  const r = step(s, a)
  if (!r.ok) { console.log('REJECT', a, r.reason); break }
  const ev = r.events.filter(e => ['clash','spellDamage','unitRemoved','heal'].includes(e.type)).map(e => e.type === 'clash' ? `clash ${e.attackerId}->${e.defenderId} -${e.attack.losses}/-${e.counter?.losses ?? 0}` : e.type === 'unitRemoved' ? `REMOVED ${e.unit.id}` : e.type === 'spellDamage' ? `spell ${e.sourceId}->${e.targetId} -${e.losses}` : `heal ${e.type === 'heal' ? e.unitId + '+' + e.amount : ''}`)
  console.log(`T${s.turn}${s.phase[0]}`, JSON.stringify(a), ev.join('; '))
  s = r.state; n++
}
console.log(s.result, s.turn)
