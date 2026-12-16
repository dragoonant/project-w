// ARCH-2: pure step. Validates, applies on a working copy, returns events. Never throws on bad input.
import { SPELLS } from './data'
import { checkGameOver, emit, healUnit, inflict, type Ctx } from './core'
import { dist, getUnit, pathTo, reach } from './grid'
import { endPhase, runTriggers } from './phase'
import { attackTargets, castTargets } from './query'
import { rollFloat, rollInt } from './rng'
import { inAttackRange, lossBreakdown, tn } from './rules'
import type { Action, GameEvent, State, StepResult, Unit } from './types'

const reject = (reason: string): StepResult => ({ ok: false, reason })
const isInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)

function cloneState(s: State): State {
  return {
    ...s,
    rng: [...s.rng], forced: [...s.forced], fired: [...s.fired],
    units: s.units.map((u) => ({ ...u })), reserves: s.reserves.map((u) => ({ ...u })),
    heroes: Object.fromEntries(Object.entries(s.heroes).map(([k, v]) => [k, { ...v }])),
    log: [...s.log],
  }
}

/** Returns a rejection reason or null when the action is legal. */
function validate(s: State, a: Action): string | null {
  if (!a || typeof a !== 'object' || typeof (a as { type?: unknown }).type !== 'string') return 'malformed action'
  if (s.result) return 'the battle is over'
  if (a.type === 'endPhase') return null
  if (typeof (a as { unitId?: unknown }).unitId !== 'string') return 'missing unitId'
  const u = getUnit(s, a.unitId)
  if (!u) return `no such unit ${a.unitId}`
  if (u.side !== s.phase) return `${u.name} belongs to the other side`
  if (u.done) return `${u.name} has already acted`
  switch (a.type) {
    case 'move': {
      if (!a.to || !isInt(a.to.x) || !isInt(a.to.y)) return 'malformed destination'
      if (u.moved) return `${u.name} has already moved`
      if (!reach(s, u).stops.some((t) => t.x === a.to.x && t.y === a.to.y)) return 'that tile is out of reach'
      return null
    }
    case 'attack': {
      if (typeof a.targetId !== 'string') return 'missing targetId'
      if (!attackTargets(s, u.id).some((t) => t.targetId === a.targetId)) return 'target is not attackable from here'
      return null
    }
    case 'cast': {
      if (typeof a.spellId !== 'string' || typeof a.targetId !== 'string') return 'malformed cast'
      if (!u.spells.includes(a.spellId) || !SPELLS[a.spellId]) return `${u.name} does not know ${a.spellId}`
      if (u.mp < (SPELLS[a.spellId] as { cost: number }).cost) return 'not enough MP'
      if (!castTargets(s, u.id, a.spellId).includes(a.targetId)) return 'invalid spell target'
      return null
    }
    case 'rally': {
      if (u.kind !== 'commander') return 'only commanders can rally'
      if (u.strength >= tn(s, 'unit.maxStrength')) return 'already at full strength'
      return null
    }
    case 'wait': return null
    default: return 'unknown action type'
  }
}

function doAttack(ctx: Ctx, a: Unit, d: Unit): void {
  const s = ctx.s
  const roll1 = rollFloat(s, tn(s, 'clash.rollMin'), tn(s, 'clash.rollMax'))
  const atk = lossBreakdown(s, a, d, 'attack', roll1)
  const counters = inAttackRange(d, a)
  const ctr = counters ? lossBreakdown(s, d, a, 'counter', rollFloat(s, tn(s, 'clash.rollMin'), tn(s, 'clash.rollMax'))) : null
  emit(ctx, {
    type: 'clash', attackerId: a.id, defenderId: d.id, distance: dist(a, d), attack: atk, counter: ctr,
    attackerStrength: [a.strength, a.strength - (ctr?.losses ?? 0)], defenderStrength: [d.strength, d.strength - atk.losses],
  })
  inflict(ctx, a, d, atk.losses)
  if (ctr) inflict(ctx, d, a, ctr.losses)
  a.done = true
}

function doCast(ctx: Ctx, u: Unit, spellId: string, targetId: string): void {
  const s = ctx.s
  const sp = SPELLS[spellId]!
  const mpBefore = u.mp
  u.mp -= sp.cost
  emit(ctx, { type: 'cast', unitId: u.id, spellId, targetId, mpBefore, mpAfter: u.mp })
  const e = sp.effect
  if (e.kind === 'damage') {
    const t = getUnit(s, targetId)!
    const levelBonus = Math.floor(u.level / e.levelDiv)
    const roll = rollInt(s, -e.roll, e.roll)
    const losses = Math.min(t.strength, Math.max(0, e.base + levelBonus + roll))
    emit(ctx, { type: 'spellDamage', sourceId: u.id, targetId, spellId, base: e.base, levelBonus, roll, losses, strength: [t.strength, t.strength - losses] })
    inflict(ctx, u, t, losses)
  } else if (e.kind === 'heal') {
    healUnit(ctx, getUnit(s, targetId)!, e.amount, 'mend', u.id)
  } else {
    for (const t of s.units.filter((x) => x.leaderId === u.id && dist(x, u) <= u.commandRange)) healUnit(ctx, t, e.amount, 'rallying-cry', u.id)
  }
  u.done = true
}

export function step(state: State, action: Action): StepResult {
  const why = validate(state, action)
  if (why) return reject(why)
  const s = cloneState(state)
  const ctx: Ctx = { s, events: [] as GameEvent[] }
  if (action.type === 'endPhase') {
    endPhase(ctx)
  } else {
    const u = getUnit(s, action.unitId)!
    switch (action.type) {
      case 'move': {
        const r = reach(s, u)
        const from = { x: u.x, y: u.y }
        const path = pathTo(r, u, action.to)
        const cost = r.cost[action.to.y * s.map.w + action.to.x]!
        u.x = action.to.x; u.y = action.to.y; u.moved = true
        if (u.waypoint && dist(u, u.waypoint) <= 1) u.waypoint = null
        emit(ctx, { type: 'moved', unitId: u.id, from, to: { x: u.x, y: u.y }, path, cost })
        break
      }
      case 'attack': doAttack(ctx, u, getUnit(s, action.targetId)!); break
      case 'cast': doCast(ctx, u, action.spellId, action.targetId); break
      case 'rally': {
        healUnit(ctx, u, tn(s, 'heal.rally'), 'rally', u.id)
        emit(ctx, { type: 'rallied', unitId: u.id })
        u.done = true
        break
      }
      case 'wait': emit(ctx, { type: 'waited', unitId: u.id }); u.done = true; break
    }
    checkGameOver(ctx)
    runTriggers(ctx, false) // also on the winning action, so the ending script (`s1-brack-defeated`) is emitted
  }
  s.log.push(JSON.parse(JSON.stringify(action)) as Action)
  return { ok: true, state: s, events: ctx.events }
}
