// npm run fuzz -- --steps 20000 [--seed 1]: random legal and illegal actions at the reducer. step() must never throw, a rejection must leave
// no trace, an accepted action must keep every invariant. Both sides play junk; games restart on every stage in turn.
import { checkInvariants, createGame, legalActions, serialize, step } from '../src/engine'
import type { Action, State } from '../src/engine'
import { STAGE_IDS, flag, makeRnd, randomLoadout, rosterFor } from './lib'

const total = flag('steps', 20000)
const seed0 = flag('seed', 1)
const rnd = makeRnd(seed0)
const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T

function junk(s: State): unknown {
  const ids = s.units.map((u) => u.id)
  const anyId = (): unknown => (rnd() < 0.1 ? pick([null, 7, undefined, '', 'nobody']) : pick(ids))
  const pos = (): unknown => (rnd() < 0.15 ? pick([null, { x: 1.5, y: 2 }, { x: -1, y: 0 }, { x: 999, y: 3 }, { x: 'a', y: 'b' }, {}]) : { x: Math.floor(rnd() * (s.map.w + 2)) - 1, y: Math.floor(rnd() * (s.map.h + 2)) - 1 })
  const t = pick(['move', 'attack', 'cast', 'rally', 'wait', 'endPhase', 'bogus', 7, null])
  switch (t) {
    case 'move': return { type: 'move', unitId: anyId(), to: pos() }
    case 'attack': return { type: 'attack', unitId: anyId(), targetId: anyId() }
    case 'cast': return { type: 'cast', unitId: anyId(), spellId: pick(['firebolt', 'mend', 'rallying-cry', 'briar-lash', 'nope', 3]), targetId: anyId() }
    case 'rally': case 'wait': return { type: t, unitId: anyId() }
    case 'endPhase': return { type: 'endPhase' }
    default: return t === null ? null : { type: t }
  }
}

let s: State | null = null
let gamesStarted = 0, accepted = 0, rejected = 0, finished = 0
const failures: string[] = []
const fail = (m: string): void => { if (failures.length < 20) failures.push(m) }

for (let i = 0; i < total; i++) {
  if (!s || s.result) {
    if (s?.result) finished++
    const stageId = STAGE_IDS[gamesStarted % STAGE_IDS.length] as string
    s = createGame({ stageId, seed: seed0 + gamesStarted, roster: rosterFor(stageId, 1 + (gamesStarted % 4), randomLoadout(stageId, rnd)) })
    gamesStarted++
  }
  const legal = rnd() < 0.55
  const a: unknown = legal ? pick(legalActions(s)) : junk(s)
  const before = serialize(s)
  let r
  try { r = step(s, a as Action) } catch (e) { fail(`step threw on ${JSON.stringify(a)}: ${(e as Error).message}`); s = null; continue }
  if (serialize(s) !== before) fail(`step mutated its input on ${JSON.stringify(a)}`)
  if (!r.ok) {
    rejected++
    if (legal) fail(`a legal action was rejected: ${JSON.stringify(a)}: ${r.reason}`)
    continue
  }
  accepted++
  const bad = checkInvariants(r.state)
  if (bad.length) { fail(`invariant ${bad[0]} after ${JSON.stringify(a)}`); s = null; continue }
  if (!r.state.result && legalActions(r.state).length === 0) fail('legalActions empty')
  s = r.state
}
console.log(`fuzz: ${total} steps, ${accepted} accepted, ${rejected} rejected, ${gamesStarted} games started, ${finished} finished`)
if (failures.length) { console.error(`fuzz FAILED:\n - ${failures.join('\n - ')}`); process.exit(1) }
console.log('fuzz: OK')
