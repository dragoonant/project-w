// Unit factories and spawning (STG-1, STG-3, STG-4).
import { COMMANDERS, TROOPS, stageData, type EnemyEntry, type EnemyTroopEntry } from './data'
import { emit, type Ctx } from './core'
import { nearestFree } from './grid'
import { tn } from './rules'
import type { Pos, Side, Stance, State, TroopType, Unit } from './types'

export function makeCommander(s: State, id: string, defId: string, side: Side, level: number, xp: number, pos: Pos, stance: Stance | null, waypoint: Pos | null = null): Unit {
  const d = COMMANDERS[defId]
  if (!d) throw new Error(`unknown commander ${defId}`)
  const maxMp = d.mp > 0 && d.type === 'mage' ? d.mp + (level - 1) * tn(s, 'xp.mpPerLevel') : d.mp
  return {
    id, side, kind: 'commander', defId, name: d.name, skin: defId, type: d.type,
    at: d.at, df: d.df, mv: d.mv, range: d.range, strength: tn(s, 'unit.maxStrength'), x: pos.x, y: pos.y, leaderId: null,
    level, xp, mp: maxMp, maxMp, aura: { at: d.aura.at, df: d.aura.df }, commandRange: d.commandRange, spells: [...d.spells],
    moved: false, done: false, stance, waypoint: waypoint ? { x: waypoint.x, y: waypoint.y } : null, elite: false,
  }
}

export function makeTroop(s: State, id: string, type: TroopType, side: Side, leaderId: string, pos: Pos, elite?: { at: number; df: number }): Unit {
  const d = TROOPS[type]
  return {
    id, side, kind: 'troop', defId: type, name: d.name, skin: d.skins[side], type,
    at: d.at + (elite?.at ?? 0), df: d.df + (elite?.df ?? 0), mv: d.mv, range: d.range, strength: tn(s, 'unit.maxStrength'),
    x: pos.x, y: pos.y, leaderId, level: 1, xp: 0, mp: 0, maxMp: 0, aura: { at: 0, df: 0 }, commandRange: 0, spells: [],
    moved: false, done: false, stance: null, waypoint: null, elite: !!elite,
  }
}

/** Build an enemy commander group from stage data (does not add it to the state). */
export function makeEnemyGroup(s: State, e: EnemyEntry, idPrefix: string): Unit[] {
  const out: Unit[] = [makeCommander(s, e.id, e.commander, 'enemy', e.level, 0, e.tile, e.stance, e.waypoint ?? null)]
  e.troops.forEach((t, i) => out.push(makeTroop(s, `${e.id}-${idPrefix}${i}`, t.type, 'enemy', e.id, t.tile, t.elite)))
  return out
}

/** STG-4: place `units` on their own tiles, or the nearest free tile if occupied. Mutates `s.units`. */
export function placeUnits(s: State, units: Unit[]): void {
  const taken = new Set<string>()
  for (const u of units) {
    const free = nearestFree(s, u, taken)
    if (free) { u.x = free.x; u.y = free.y }
    taken.add(`${u.x},${u.y}`)
    s.units.push(u)
  }
}

export function spawnGroup(ctx: Ctx, e: EnemyEntry, idPrefix: string): void {
  const units = makeEnemyGroup(ctx.s, e, idPrefix)
  placeUnits(ctx.s, units)
  emit(ctx, { type: 'spawn', units: units.map((u) => ({ ...u })) })
}

export function spawnTroops(ctx: Ctx, leaderId: string, troops: EnemyTroopEntry[], idPrefix: string): void {
  const leader = ctx.s.units.find((u) => u.id === leaderId)
  if (!leader) return
  const units = troops.map((t, i) => makeTroop(ctx.s, `${leaderId}-${idPrefix}${i}`, t.type, leader.side, leaderId, t.tile, t.elite))
  placeUnits(ctx.s, units)
  emit(ctx, { type: 'spawn', units: units.map((u) => ({ ...u })) })
}

export function spawnReserve(ctx: Ctx, heroId: string): void {
  const s = ctx.s
  const mine = s.reserves.filter((u) => u.id === heroId || u.leaderId === heroId)
  if (mine.length === 0) return
  s.reserves = s.reserves.filter((u) => !mine.includes(u))
  placeUnits(s, mine)
  emit(ctx, { type: 'spawn', units: mine.map((u) => ({ ...u })) })
}

export { stageData }
