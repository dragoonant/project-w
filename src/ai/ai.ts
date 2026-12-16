// AI-1..3: a deterministic utility AI. It reads only the state view and `query.*` / engine data, and always returns a legal action.
import { SPELLS } from '../engine/data'
import { dist, getUnit, tileCost } from '../engine/grid'
import * as query from '../engine/query'
import { view } from '../engine/save'
import { tn } from '../engine/rules'
import type { Action, Pos, Side, State, Unit } from '../engine/types'

interface Plan { score: number; first: Action }

/** Terrain-only path-cost field toward the nearest source (multi-source Dijkstra). 9999 where unreachable. */
function distField(s: State, sources: Pos[], rider: boolean): Int16Array {
  const m = s.map
  const f = new Int16Array(m.w * m.h).fill(9999)
  const buckets: number[][] = [[]]
  for (const p of sources) { f[p.y * m.w + p.x] = 0; buckets[0]!.push(p.y * m.w + p.x) }
  for (let c = 0; c < buckets.length; c++) {
    for (const cur of buckets[c] ?? []) {
      if (f[cur] !== c) continue
      const cx = cur % m.w, cy = (cur - cx) / m.w
      // A unit standing next to `cur` pays cost(cur) to step onto it.
      const step = tileCost(m, cx, cy, rider)
      if (step === null) continue
      const total = c + step
      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 1 ? 1 : d === 3 ? -1 : 0), ny = cy + (d === 2 ? 1 : d === 0 ? -1 : 0)
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue
        const ni = ny * m.w + nx
        if (total < f[ni]!) { f[ni] = total; (buckets[total] ??= []).push(ni) }
      }
    }
  }
  return f
}

class Brain {
  readonly s: State
  readonly side: Side
  readonly foes: Unit[]
  readonly mine: Unit[]
  private fields = new Map<string, Int16Array>()
  readonly sensible: boolean

  constructor(s: State, side: Side) {
    this.s = s
    this.side = side
    this.sensible = side === 'player'
    this.foes = s.units.filter((u) => u.side !== side)
    this.mine = s.units.filter((u) => u.side === side)
  }

  w(key: string): number { return tn(this.s, `ai.${key}`) }

  field(key: string, sources: Pos[], rider: boolean): Int16Array {
    const k = `${key}:${rider ? 'r' : 'f'}`
    let f = this.fields.get(k)
    if (!f) { f = distField(this.s, sources, rider); this.fields.set(k, f) }
    return f
  }

  value(u: Unit): number {
    if (u.kind !== 'commander') return 1
    if (u.id === 'rowan') return this.w('rowanValue')
    if (u.id === this.s.bossId) return this.w('bossValue')
    return this.w('commanderValue')
  }

  group(c: Unit): Unit[] { return this.mine.filter((u) => u.id === c.id || u.leaderId === c.id) }

  leader(u: Unit): Unit | undefined { return u.kind === 'troop' && u.leaderId ? getUnit(this.s, u.leaderId) : undefined }

  stanceOf(u: Unit): 'advance' | 'hold' | 'guard' {
    if (this.side === 'player') return 'advance'
    const c = u.kind === 'commander' ? u : this.leader(u)
    return c?.stance ?? 'advance'
  }

  /** Tiles this unit may consider ending on, under its stance (AI-2). */
  positions(u: Unit): Pos[] {
    const here = { x: u.x, y: u.y }
    if (u.moved) return [here]
    const st = this.stanceOf(u)
    if (st === 'hold') return [here]
    if (st === 'guard' && u.kind === 'commander') return [here]
    let stops: Pos[] = query.moveRange(this.s, u.id).map((t) => ({ x: t.x, y: t.y }))
    if (st === 'guard') {
      const l = this.leader(u)
      if (l) stops = stops.filter((p) => dist(p, l) <= l.commandRange)
    }
    return [here, ...stops]
  }

  /** Where this unit is trying to get to: a path-cost field. */
  goalField(u: Unit): Int16Array {
    const rider = u.type === 'rider'
    const wp = u.waypoint ?? this.leader(u)?.waypoint ?? null
    if (wp) return this.field(`wp${wp.x},${wp.y}`, [wp], rider)
    return this.field('foes', this.foes, rider)
  }

  /** Caution shrinks as the turn limit nears (the sensible bot) and is a constant boldness for the enemy. */
  riskScale(): number {
    if (this.side === 'enemy') return this.w('enemyBold')
    const late = (this.s.turn - 1) / (this.w('urgencyFrac') * this.s.turnLimit)
    return Math.max(this.w('minCaution'), 1 - late)
  }

  positionScore(u: Unit, p: Pos): number {
    const s = this.s
    let sc = 0
    const f = this.goalField(u)
    const fv = f[p.y * s.map.w + p.x]!
    sc -= this.w('approach') * (fv >= 9999 ? 60 : fv)
    if (this.side === 'enemy') {
      const rowan = getUnit(s, 'rowan')
      if (rowan) sc -= this.w('rowanPull') * dist(p, rowan)
    }
    const l = this.leader(u)
    if (l) {
      const d = dist(p, l)
      if (d <= l.commandRange) sc += this.w('inRange') * ((l.aura.at + l.aura.df) / 5)
      else sc -= this.w('cohesion') * (d - l.commandRange)
    }
    const def = query.unitCard(s, u.id, p)
    if (def) {
      const terr = def.modifiers.find((m) => m.label.startsWith('Terrain'))?.df ?? 0
      sc += this.w('terrain') * terr * (this.foes.some((x) => dist(x, p) <= 6) ? 1 : 0.3)
    }
    const ex = query.exposure(s, u.id, p).expected
    const scale = this.riskScale()
    const sv = this.value(u)
    const caution = this.sensible && u.id === 'rowan' ? this.w('botCaution') : 1
    sc -= this.w('risk') * scale * Math.min(u.strength, ex) * sv * caution
    const pDeath = Math.max(0, Math.min(1, (ex - u.strength + 2) / 4))
    if (pDeath > 0) {
      sc -= pDeath * this.w('killBonus') * sv * caution * scale
      if (u.kind === 'commander') sc -= pDeath * this.w('wInflict') * 0.4 * this.mine.filter((x) => x.leaderId === u.id).reduce((a2, x) => a2 + x.strength, 0)
    }
    if (u.strength <= this.w('retreatBelow')) {
      const heals = def?.terrain === 'camp' || def?.terrain === 'keep'
      if (heals || (l && dist(p, l) === 1)) sc += this.w('healSeek') * (this.w('retreatBelow') - u.strength + 1)
    }
    return sc
  }

  /** Best action for `u` if it were standing on `p`. */
  bestAction(u: Unit, p: Pos): { score: number; action: Action } {
    const s = this.s
    let best: { score: number; action: Action } = { score: 0, action: { type: 'wait', unitId: u.id } }
    const consider = (score: number, action: Action): void => { if (score > best.score) best = { score, action } }
    const wI = this.w('wInflict'), wT = this.w('wTaken'), kb = this.w('killBonus')
    const selfV = this.value(u)
    const here = p.x === u.x && p.y === u.y
    for (const t of this.foes) {
      if (dist(p, t) < 1 || dist(p, t) > u.range) continue
      const pv = query.clashPreview(s, u.id, t.id, p)
      if (!pv) continue
      const tv = this.value(t)
      let sc = wI * pv.expected.inflicted * tv - wT * pv.expected.suffered * selfV * (this.sensible && u.id === 'rowan' ? this.w('botCaution') : 1)
      if (pv.kills) {
        sc += kb * tv
        if (t.kind === 'commander') sc += wI * 0.4 * s.units.filter((x) => x.leaderId === t.id).reduce((a, x) => a + x.strength, 0)
      }
      if (pv.dies) {
        sc -= kb * selfV
        if (u.kind === 'commander') sc -= wI * 0.4 * this.mine.filter((x) => x.leaderId === u.id).reduce((a, x) => a + x.strength, 0)
      }
      consider(sc, { type: 'attack', unitId: u.id, targetId: t.id })
    }
    if (u.kind === 'commander') {
      const max = tn(s, 'unit.maxStrength')
      for (const id of u.spells) {
        const sp = SPELLS[id]
        if (!sp || u.mp < sp.cost) continue
        const e = sp.effect
        const castPenalty = this.w('castCost') * sp.cost
        if (e.kind === 'damage') {
          const lv = Math.floor(u.level / e.levelDiv)
          for (const t of this.foes) {
            const d = dist(p, t)
            if (d < 1 || d > sp.range) continue
            const dmg = Math.min(t.strength, e.base + lv)
            const tv = this.value(t)
            let sc = wI * dmg * tv - castPenalty
            if (dmg >= t.strength) {
              sc += kb * tv
              if (t.kind === 'commander') sc += wI * 0.4 * s.units.filter((x) => x.leaderId === t.id).reduce((a, x) => a + x.strength, 0)
            }
            consider(sc, { type: 'cast', unitId: u.id, spellId: id, targetId: t.id })
          }
        } else if (e.kind === 'heal') {
          for (const t of this.mine) {
            const d = dist(p, t)
            if (t.id === u.id || d < 1 || d > sp.range || t.strength >= max) continue
            consider(this.w('mendValue') * Math.min(e.amount, max - t.strength) * this.value(t) - castPenalty, { type: 'cast', unitId: u.id, spellId: id, targetId: t.id })
          }
        } else {
          const reach = this.mine.filter((t) => t.leaderId === u.id && dist(t, p) <= u.commandRange && t.strength < max)
          const gain = reach.reduce((a, t) => a + Math.min(e.amount, max - t.strength), 0)
          if (gain > 0) consider(this.w('rallyValue') * gain - castPenalty, { type: 'cast', unitId: u.id, spellId: id, targetId: u.id })
        }
      }
      if (u.strength < max) consider(this.w('rallyValue') * Math.min(tn(s, 'heal.rally'), max - u.strength) * selfV * 0.8, { type: 'rally', unitId: u.id })
    }
    void here
    return best
  }

  plan(u: Unit): Plan {
    let best: Plan | null = null
    for (const p of this.positions(u)) {
      const act = this.bestAction(u, p)
      const score = act.score + this.positionScore(u, p)
      if (!best || score > best.score) {
        const stay = p.x === u.x && p.y === u.y
        best = { score, first: stay ? act.action : { type: 'move', unitId: u.id, to: { x: p.x, y: p.y } } }
      }
    }
    return best as Plan
  }
}

/** AI-3: the number of actions accepted since the last endPhase. */
function actionsThisPhase(s: State): number {
  let n = 0
  for (let i = s.log.length - 1; i >= 0 && s.log[i]!.type !== 'endPhase'; i--) n++
  return n
}

export function chooseAction(state: State, side: Side = state.phase): Action {
  const s = view(state, side)
  if (s.result || s.phase !== side) return { type: 'endPhase' }
  if (actionsThisPhase(s) >= tn(s, 'ai.stallCap')) return { type: 'endPhase' }
  const brain = new Brain(s, side)
  const live = brain.mine.filter((u) => !u.done)
  if (live.length === 0) return { type: 'endPhase' }
  const nearest = (u: Unit): number => brain.foes.reduce((m, f) => Math.min(m, dist(u, f)), 999)
  const order = [...live].sort((a, b) => (a.moved === b.moved ? 0 : a.moved ? -1 : 1) || nearest(a) - nearest(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let best: Plan | null = null
  for (const u of order.slice(0, tn(s, 'ai.candidates'))) {
    const p = brain.plan(u)
    if (!best || p.score > best.score) best = p
  }
  return (best as Plan).first
}

/** The player-side bench opponent: the same utility AI, with Rowan kept out of danger and the boss prized. */
export function sensibleBot(state: State): Action { return chooseAction(state, 'player') }
