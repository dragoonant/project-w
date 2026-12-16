// Invariants checked by sim and fuzz after every step.
import { terrainDef } from './grid'
import { tn } from './rules'
import type { State } from './types'

export function checkInvariants(s: State): string[] {
  const bad: string[] = []
  const seen = new Set<string>()
  const ids = new Set<string>()
  const max = tn(s, 'unit.maxStrength')
  for (const u of s.units) {
    if (ids.has(u.id)) bad.push(`duplicate id ${u.id}`)
    ids.add(u.id)
    if (u.strength < 1 || u.strength > max) bad.push(`${u.id} strength ${u.strength} out of bounds`)
    if (u.x < 0 || u.y < 0 || u.x >= s.map.w || u.y >= s.map.h) { bad.push(`${u.id} off the map`); continue }
    const k = `${u.x},${u.y}`
    if (seen.has(k)) bad.push(`two units on ${k}`)
    seen.add(k)
    if (terrainDef(s.map, u.x, u.y).foot === null) bad.push(`${u.id} on impassable terrain at ${k}`)
    if (u.kind === 'troop' && !s.units.some((l) => l.id === u.leaderId)) bad.push(`${u.id} has no living commander`)
    if (u.mp < 0 || u.mp > u.maxMp) bad.push(`${u.id} mp ${u.mp} out of bounds`)
    if (u.level < 1 || u.level > tn(s, 'xp.maxLevel')) bad.push(`${u.id} level ${u.level} out of bounds`)
    if (!Number.isInteger(u.strength)) bad.push(`${u.id} non-integer strength`)
  }
  if (s.turn < 1 || s.turn > s.turnLimit) bad.push(`turn ${s.turn} out of 1..${s.turnLimit}`)
  return bad
}
