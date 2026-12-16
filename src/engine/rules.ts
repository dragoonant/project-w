// Pure rules maths shared by step, query and the AI: effective stats (CLASH-3), command aura (CMD), losses (CLASH-4/5).
import { dist, getUnit, terrainDefence } from './grid'
import type { LossBreakdown, Pos, State, Unit, UnitType } from './types'

/** ARCH-9: every rules number comes from data. Throws on a missing key (a programmer error; validate:data catches it). */
export function tn(s: State, key: string): number {
  const v = s.tuning[key]
  if (v === undefined) throw new Error(`missing tuning key ${key}`)
  return v
}

export function levelBonus(s: State, u: Unit): { at: number; df: number } {
  if (u.kind !== 'commander' || u.level <= 1) return { at: 0, df: 0 }
  return { at: (u.level - 1) * tn(s, 'xp.atPerLevel'), df: (u.level - 1) * tn(s, 'xp.dfPerLevel') }
}

/** CMD-1/CMD-3: a troop within its living commander's command range gets that commander's aura; commanders never do. */
export function auraFor(s: State, u: Unit, at: Pos = u): { at: number; df: number; leaderId: string | null } {
  if (u.kind !== 'troop' || !u.leaderId) return { at: 0, df: 0, leaderId: null }
  const l = getUnit(s, u.leaderId)
  if (!l || dist(at, l) > l.commandRange) return { at: 0, df: 0, leaderId: null }
  return { at: l.aura.at, df: l.aura.df, leaderId: l.id }
}

export interface EffStats {
  at: { base: number; aura: number; level: number; total: number }
  df: { base: number; aura: number; level: number; terrain: number; total: number }
  leaderId: string | null
}

/** CLASH-3 for `u` standing on `at` (defaults to its own tile). */
export function effStats(s: State, u: Unit, at: Pos = u): EffStats {
  const a = auraFor(s, u, at)
  const lv = levelBonus(s, u)
  const terrain = terrainDefence(s.map, at.x, at.y)
  return {
    at: { base: u.at, aura: a.at, level: lv.at, total: u.at + a.at + lv.at },
    df: { base: u.df, aura: a.df, level: lv.df, terrain, total: u.df + a.df + lv.df + terrain },
    leaderId: a.leaderId,
  }
}

const BEATS: Partial<Record<UnitType, UnitType>> = { blade: 'pike', pike: 'rider', rider: 'blade' }
const MELEE = new Set<UnitType>(['blade', 'pike', 'rider'])

/** CLASH-5: class triangle and melee-vs-bow factor for the losses X inflicts on Y. */
export function triFactor(s: State, x: UnitType, y: UnitType, distance: number): number {
  if (BEATS[x] === y) return tn(s, 'clash.triAdvantage')
  if (BEATS[y] === x) return tn(s, 'clash.triDisadvantage')
  if (MELEE.has(x) && y === 'bow' && distance === 1) return tn(s, 'clash.vsBowMelee')
  return 1
}

/** CLASH-4: the losses unit X (standing on posX) inflicts on Y (standing on posY) with the given roll. */
export function lossBreakdown(s: State, x: Unit, y: Unit, role: 'attack' | 'counter', roll: number, posX: Pos = x, posY: Pos = y): LossBreakdown {
  const ex = effStats(s, x, posX)
  const ey = effStats(s, y, posY)
  const distance = dist(posX, posY)
  const diff = ex.at.total - ey.df.total
  const ratio = Math.max(tn(s, 'clash.ratioMin'), Math.min(tn(s, 'clash.ratioMax'), 1 + diff / tn(s, 'clash.spread')))
  const tri = triFactor(s, x.type, y.type, distance)
  const roleFactor = role === 'attack' ? 1 : tn(s, 'clash.counter')
  const raw = (x.strength / tn(s, 'unit.maxStrength')) * tn(s, 'clash.base') * ratio * tri * roleFactor * roll
  const min = role === 'attack' ? tn(s, 'clash.minInitiator') : 0
  const losses = Math.min(y.strength, Math.max(min, Math.floor(raw + 0.5)))
  return {
    role, attackerId: x.id, targetId: y.id, strengthBefore: x.strength, distance,
    at: ex.at, df: ey.df, diff, ratio, tri, roleFactor, roll, raw, min, losses,
  }
}

/** CLASH-1/2: may `x` attack `y` from `from`? */
export const inAttackRange = (x: Unit, y: Unit, from: Pos = x, to: Pos = y): boolean => {
  const d = dist(from, to)
  return d >= 1 && d <= x.range
}
