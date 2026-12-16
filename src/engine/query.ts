// ARCH-5: query.* owns every number a UI shows. All functions are pure and read-only.
import { COMMANDERS, SPELLS, stageData, type SpellDef } from './data'
import { dist, getUnit, inBounds, pathTo, reach, terrainDef, terrainId } from './grid'
import { auraFor, effStats, inAttackRange, levelBonus, lossBreakdown, tn } from './rules'
import type { CastPreview, ClashPreview, MoveTile, Objective, Pos, State, StatModifier, Unit, UnitCard } from './types'

const must = (s: State, id: string): Unit => {
  const u = getUnit(s, id)
  if (!u) throw new Error(`no unit ${id}`)
  return u
}

/** Tiles the unit may move to now (MOVE-1), with their cost. Empty if it already moved or is done. */
export function moveRange(s: State, unitId: string): MoveTile[] {
  const u = getUnit(s, unitId)
  if (!u || u.moved || u.done || s.result || u.side !== s.phase) return []
  return reach(s, u).stops
}

/** The cheapest path (MOVE-3) to `to`, or null when it is not reachable. */
export function movePath(s: State, unitId: string, to: Pos): Pos[] | null {
  const u = getUnit(s, unitId)
  if (!u) return null
  const r = reach(s, u)
  if (!r.stops.some((t) => t.x === to.x && t.y === to.y)) return null
  return pathTo(r, u, to)
}

/** Enemy units `unitId` could attack from `fromTile` (default: where it stands). CLASH-1. */
export function attackTargets(s: State, unitId: string, fromTile?: Pos): { targetId: string; distance: number }[] {
  const u = getUnit(s, unitId)
  if (!u || u.done || s.result || u.side !== s.phase) return []
  const from = fromTile ?? u
  const out: { targetId: string; distance: number }[] = []
  for (const t of s.units) {
    if (t.side === u.side) continue
    if (inAttackRange(u, t, from)) out.push({ targetId: t.id, distance: dist(from, t) })
  }
  return out
}

/** Tiles (including the current one when the unit may still act from it) from which `unitId` can attack `targetId`. */
export function attackTiles(s: State, unitId: string, targetId: string): Pos[] {
  const u = getUnit(s, unitId)
  const t = getUnit(s, targetId)
  if (!u || !t || u.done || s.result || u.side !== s.phase || u.side === t.side) return []
  const out: Pos[] = []
  if (inAttackRange(u, t)) out.push({ x: u.x, y: u.y })
  if (!u.moved) for (const m of reach(s, u).stops) if (inAttackRange(u, t, m)) out.push({ x: m.x, y: m.y })
  return out
}

/** CLASH-7: expected (roll = 1) and min-max losses both ways, from any tile the attacker could attack from. */
export function clashPreview(s: State, attackerId: string, targetId: string, fromTile?: Pos): ClashPreview | null {
  const a = getUnit(s, attackerId)
  const d = getUnit(s, targetId)
  if (!a || !d || a.side === d.side) return null
  const from = fromTile ?? { x: a.x, y: a.y }
  if (!inAttackRange(a, d, from)) return null
  const atk = lossBreakdown(s, a, d, 'attack', 1, from, d)
  const canCounter = inAttackRange(d, a, d, from)
  const lo = tn(s, 'clash.rollMin'), hi = tn(s, 'clash.rollMax')
  const ctr = canCounter ? lossBreakdown(s, d, a, 'counter', 1, d, from) : null
  const band = {
    inflicted: [lossBreakdown(s, a, d, 'attack', lo, from, d).losses, lossBreakdown(s, a, d, 'attack', hi, from, d).losses] as [number, number],
    suffered: canCounter
      ? ([lossBreakdown(s, d, a, 'counter', lo, d, from).losses, lossBreakdown(s, d, a, 'counter', hi, d, from).losses] as [number, number])
      : ([0, 0] as [number, number]),
  }
  return {
    attackerId, defenderId: targetId, from: { x: from.x, y: from.y }, distance: dist(from, d),
    expected: { inflicted: atk.losses, suffered: ctr ? ctr.losses : 0 }, band, attack: atk, counter: ctr,
    kills: atk.losses >= d.strength, dies: !!ctr && ctr.losses >= a.strength,
  }
}

function spellOf(s: State, u: Unit, spellId: string): SpellDef | null {
  if (u.kind !== 'commander' || !u.spells.includes(spellId)) return null
  return SPELLS[spellId] ?? null
}

/** SPELL-1: valid targets for a cast right now (empty when the unit cannot cast it). For `self` spells the target is the caster. */
export function castTargets(s: State, unitId: string, spellId: string): string[] {
  const u = getUnit(s, unitId)
  if (!u || u.done || s.result || u.side !== s.phase) return []
  const sp = spellOf(s, u, spellId)
  if (!sp || u.mp < sp.cost) return []
  const max = tn(s, 'unit.maxStrength')
  if (sp.target === 'self') {
    return s.units.some((t) => t.leaderId === u.id && t.strength < max && dist(t, u) <= u.commandRange) ? [u.id] : []
  }
  return s.units
    .filter((t) => {
      const d = dist(u, t)
      if (d < 1 || d > sp.range) return false
      if (sp.target === 'enemy') return t.side !== u.side
      return t.side === u.side && t.strength < max
    })
    .map((t) => t.id)
}

export function castPreview(s: State, unitId: string, spellId: string, targetId: string): CastPreview | null {
  const u = getUnit(s, unitId)
  const t = getUnit(s, targetId)
  if (!u || !t) return null
  const sp = spellOf(s, u, spellId)
  if (!sp || !castTargets(s, unitId, spellId).includes(targetId)) return null
  const e = sp.effect
  const max = tn(s, 'unit.maxStrength')
  if (e.kind === 'damage') {
    const base = e.base + Math.floor(u.level / e.levelDiv)
    const lo = Math.min(t.strength, Math.max(0, base - e.roll)), hi = Math.min(t.strength, Math.max(0, base + e.roll))
    return { unitId, spellId, targetId, kind: 'damage', expected: -Math.min(t.strength, Math.max(0, base)), band: [-hi, -lo], targets: [targetId], mpCost: sp.cost }
  }
  if (e.kind === 'heal') {
    const g = Math.min(max - t.strength, e.amount)
    return { unitId, spellId, targetId, kind: 'heal', expected: g, band: [g, g], targets: [targetId], mpCost: sp.cost }
  }
  const ids = s.units.filter((x) => x.leaderId === u.id && dist(x, u) <= u.commandRange && x.strength < max).map((x) => x.id)
  const total = s.units.filter((x) => ids.includes(x.id)).reduce((a, x) => a + Math.min(max - x.strength, e.amount), 0)
  return { unitId, spellId, targetId: u.id, kind: 'healTroops', expected: total, band: [total, total], targets: ids, mpCost: sp.cost }
}

/** Every in-bounds tile within the commander's command range (CMD-1). */
export function commandRange(s: State, commanderId: string): Pos[] {
  const c = getUnit(s, commanderId)
  if (!c || c.kind !== 'commander') return []
  const out: Pos[] = []
  for (let y = c.y - c.commandRange; y <= c.y + c.commandRange; y++) {
    for (let x = c.x - c.commandRange; x <= c.x + c.commandRange; x++) {
      if (inBounds(s.map, x, y) && dist(c, { x, y }) <= c.commandRange) out.push({ x, y })
    }
  }
  return out
}

/** Effective stats with every modifier named. `at` is the tile it would stand on (default: where it is). */
export function unitCard(s: State, unitId: string, at?: Pos): UnitCard | null {
  const u = getUnit(s, unitId)
  if (!u) return null
  const pos = at ?? u
  const e = effStats(s, u, pos)
  const mods: StatModifier[] = [{ label: 'Base', at: u.at, df: u.df }]
  if (u.elite) mods[0]!.label = 'Base (elite)'
  if (e.at.aura || e.df.aura) mods.push({ label: `Command aura (${getUnit(s, e.leaderId ?? '')?.name ?? 'commander'})`, at: e.at.aura, df: e.df.aura })
  const lv = levelBonus(s, u)
  if (lv.at || lv.df) mods.push({ label: `Level ${u.level}`, at: lv.at, df: lv.df })
  const tId = terrainId(s.map, pos.x, pos.y)
  const td = terrainDef(s.map, pos.x, pos.y)
  if (td.defense) mods.push({ label: `Terrain (${td.name})`, at: 0, df: td.defense })
  const next = u.kind === 'commander' && u.level < tn(s, 'xp.maxLevel') ? tn(s, 'xp.perLevel') * u.level - u.xp : 0
  return {
    unitId, name: u.name, side: u.side, kind: u.kind, type: u.type, skin: u.skin, strength: u.strength, level: u.level, xp: u.xp, xpToNext: next,
    mp: u.mp, maxMp: u.maxMp, mv: u.mv, range: u.range, commandRange: u.commandRange, leaderId: u.leaderId, spells: [...u.spells],
    at: e.at.total, df: e.df.total, modifiers: mods, terrain: tId, moved: u.moved, done: u.done, stance: u.stance,
    inCommand: u.kind === 'troop' && auraFor(s, u, pos).leaderId !== null,
  }
}

/**
 * Expected losses (roll = 1) the unit's foes could inflict if it stood on `tile`: every foe that could reach attack range counts once.
 * Hold and guard groups only threaten what is already within their weapon range. Used by the AI and for a UI threat overlay.
 */
export function exposure(s: State, unitId: string, tile?: Pos): { expected: number; attackers: string[] } {
  const u = getUnit(s, unitId)
  if (!u) return { expected: 0, attackers: [] }
  const at = tile ?? u
  let expected = 0
  const attackers: string[] = []
  for (const f of s.units) {
    if (f.side === u.side) continue
    const lead = f.kind === 'commander' ? f : f.leaderId ? getUnit(s, f.leaderId) : undefined
    const static_ = f.side === 'enemy' && (lead?.stance === 'hold' || lead?.stance === 'guard') && f.kind === 'commander'
    const reachN = static_ ? f.range : f.mv + f.range
    if (dist(f, at) > reachN) continue
    expected += lossBreakdown(s, f, u, 'attack', 1, f, at).losses
    attackers.push(f.id)
  }
  return { expected, attackers }
}

export function objectives(s: State): Objective[] {
  const stage = stageData(s.stageId)
  const boss = COMMANDERS[stage.boss]
  const bossGone = !s.units.some((u) => u.id === s.bossId)
  const rowanGone = !s.units.some((u) => u.id === 'rowan')
  return [
    { id: 'defeat-boss', kind: 'win', text: stage.objectiveText || `Defeat ${boss?.name ?? stage.boss}`, done: bossGone },
    { id: 'protect-rowan', kind: 'lose', text: 'Rowan Hale must not fall', done: rowanGone },
    { id: 'turn-limit', kind: 'lose', text: `Win before the end of turn ${s.turnLimit}`, done: false, progress: `Turn ${Math.min(s.turn, s.turnLimit)} of ${s.turnLimit}` },
  ]
}

/** End-of-battle summary for the campaign (GOLD-2, XP-3). */
export function battleResult(s: State): { winner: 'player' | 'enemy'; reason: string; turn: number; survivingTroops: number; heroes: Record<string, { level: number; xp: number }> } | null {
  if (!s.result) return null
  return {
    winner: s.result.winner, reason: s.result.reason, turn: s.turn,
    survivingTroops: [...s.units, ...s.reserves].filter((u) => u.side === 'player' && u.kind === 'troop').length,
    heroes: JSON.parse(JSON.stringify(s.heroes)) as Record<string, { level: number; xp: number }>,
  }
}

export { must as requireUnit }
