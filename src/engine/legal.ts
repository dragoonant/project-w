// ARCH-3: legalActions is never empty while the game runs; endPhase is always legal for the side to act.
import { SPELLS } from './data'
import { castTargets, attackTargets } from './query'
import { reach } from './grid'
import { tn } from './rules'
import type { Action, State } from './types'

export function legalActions(s: State): Action[] {
  if (s.result) return []
  const out: Action[] = []
  const max = tn(s, 'unit.maxStrength')
  for (const u of s.units) {
    if (u.side !== s.phase || u.done) continue
    if (!u.moved) for (const t of reach(s, u).stops) out.push({ type: 'move', unitId: u.id, to: { x: t.x, y: t.y } })
    for (const t of attackTargets(s, u.id)) out.push({ type: 'attack', unitId: u.id, targetId: t.targetId })
    if (u.kind === 'commander') {
      for (const sp of u.spells) {
        if (!SPELLS[sp]) continue
        for (const t of castTargets(s, u.id, sp)) out.push({ type: 'cast', unitId: u.id, spellId: sp, targetId: t })
      }
      if (u.strength < max) out.push({ type: 'rally', unitId: u.id })
    }
    out.push({ type: 'wait', unitId: u.id })
  }
  out.push({ type: 'endPhase' })
  return out
}
