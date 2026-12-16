// Mutating helpers that operate on a working copy of the state inside `step` (never on a caller's state).
import { dist, getUnit } from './grid'
import { tn } from './rules'
import type { GameEvent, GameResult, HealSource, State, Unit, UnitSnapshot } from './types'

export type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never
export interface Ctx { s: State; events: GameEvent[] }

export function emit(ctx: Ctx, e: DistributiveOmit<GameEvent, 'seq'>): void {
  ctx.s.seq += 1
  ctx.events.push({ seq: ctx.s.seq, ...e } as GameEvent)
}

export const snapshot = (u: Unit): UnitSnapshot => ({ id: u.id, side: u.side, kind: u.kind, defId: u.defId, skin: u.skin, type: u.type, x: u.x, y: u.y, leaderId: u.leaderId })

/** XP-1 / XP-2. Only player commanders earn xp. */
export function grantXp(ctx: Ctx, unit: Unit | undefined, amount: number, reason: 'losses' | 'troopLosses' | 'destroySquad' | 'defeatCommander'): void {
  if (!unit || unit.kind !== 'commander' || unit.side !== 'player' || amount <= 0) return
  unit.xp += amount
  const max = tn(ctx.s, 'xp.maxLevel')
  const gains: GameEvent[] = []
  while (unit.level < max && unit.xp >= tn(ctx.s, 'xp.perLevel') * unit.level) {
    unit.xp -= tn(ctx.s, 'xp.perLevel') * unit.level
    unit.level += 1
    if (unit.type === 'mage') { unit.maxMp += tn(ctx.s, 'xp.mpPerLevel'); unit.mp += tn(ctx.s, 'xp.mpPerLevel') }
    gains.push({ seq: 0, type: 'levelUp', unitId: unit.id, level: unit.level, at: tn(ctx.s, 'xp.atPerLevel') * (unit.level - 1), df: tn(ctx.s, 'xp.dfPerLevel') * (unit.level - 1), maxMp: unit.maxMp })
  }
  emit(ctx, { type: 'xp', unitId: unit.id, amount, reason, total: unit.xp, level: unit.level })
  for (const g of gains) { const { seq: _seq, ...rest } = g; emit(ctx, rest as DistributiveOmit<GameEvent, 'seq'>) }
  ctx.s.heroes[unit.id] = { level: unit.level, xp: unit.xp }
}

/** CMD-2: removing a commander routs every troop it leads. */
export function removeUnit(ctx: Ctx, unit: Unit, reason: 'slain' | 'rout', byId: string | null): void {
  const s = ctx.s
  if (!s.units.includes(unit)) return
  emit(ctx, { type: 'unitRemoved', unit: snapshot(unit), reason, byId })
  s.units = s.units.filter((u) => u !== unit)
  if (unit.kind === 'commander') {
    for (const t of s.units.filter((u) => u.leaderId === unit.id)) {
      emit(ctx, { type: 'rout', unitId: t.id, leaderId: unit.id })
      removeUnit(ctx, t, 'rout', null)
    }
  }
}

/**
 * Apply `losses` to `target`. `source` is the unit (or spell caster) that caused them; xp goes to it if it is a commander,
 * else to its leader (XP-1). Returns the losses actually applied.
 */
export function inflict(ctx: Ctx, source: Unit | undefined, target: Unit, losses: number): number {
  const n = Math.min(target.strength, Math.max(0, losses))
  target.strength -= n
  const credited = source ? (source.kind === 'commander' ? source : source.leaderId ? getUnit(ctx.s, source.leaderId) : undefined) : undefined
  if (source && n > 0) {
    if (source.kind === 'commander') grantXp(ctx, credited, n * tn(ctx.s, 'xp.perLoss'), 'losses')
    else grantXp(ctx, credited, n * tn(ctx.s, 'xp.perTroopLoss'), 'troopLosses')
  }
  if (target.strength <= 0) {
    if (source) {
      if (target.kind === 'troop') grantXp(ctx, credited, tn(ctx.s, 'xp.destroySquad'), 'destroySquad')
      else grantXp(ctx, credited, tn(ctx.s, 'xp.defeatCommander'), 'defeatCommander')
    }
    removeUnit(ctx, target, 'slain', source?.id ?? null)
  } else if (n > 0) wakeGroup(ctx, target)
  return n
}

/** AI-2 (ruling R-4): a hold group that takes losses wakes up. */
export function wakeGroup(ctx: Ctx, target: Unit): void {
  if (target.side !== 'enemy') return
  const cmd = target.kind === 'commander' ? target : target.leaderId ? getUnit(ctx.s, target.leaderId) : undefined
  if (cmd && cmd.stance === 'hold') {
    emit(ctx, { type: 'stance', unitId: cmd.id, from: 'hold', to: 'advance', reason: 'wake' })
    cmd.stance = 'advance'
  }
}

export function healUnit(ctx: Ctx, u: Unit, amount: number, source: HealSource, byId: string | null): number {
  const max = tn(ctx.s, 'unit.maxStrength')
  const before = u.strength
  u.strength = Math.min(max, u.strength + amount)
  const gained = u.strength - before
  if (gained > 0) emit(ctx, { type: 'heal', unitId: u.id, amount: gained, source, strength: [before, u.strength], byId })
  return gained
}

/** STG-2. Rowan first: if both sides' key units fall in one action, the player loses. */
export function checkGameOver(ctx: Ctx): GameResult | null {
  const s = ctx.s
  if (s.result) return s.result
  const rowan = s.units.some((u) => u.id === 'rowan')
  const boss = s.units.some((u) => u.id === s.bossId) || s.reserves.some((u) => u.id === s.bossId)
  let result: GameResult | null = null
  if (!rowan) result = { winner: 'enemy', reason: 'rowanDefeated' }
  else if (!boss) result = { winner: 'player', reason: 'bossDefeated' }
  if (result) {
    s.result = result
    emit(ctx, { type: 'gameOver', winner: result.winner, reason: result.reason })
  }
  return result
}

export const distance = dist
