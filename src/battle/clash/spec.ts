// What the battle scene shows: built from the engine's own events and breakdowns. Nothing here does rules maths: every number is copied from an event or a data table.
import type { GameEvent, Pos, State, Unit } from '../../engine'
import { SPELLS, TERRAIN, terrainId } from '../../engine'

export type SideName = 'left' | 'right'

export interface Fighter {
  id: string
  name: string
  side: 'player' | 'enemy'
  kind: 'commander' | 'troop'
  type: string
  skin: string
  defId: string
  elite: boolean
  before: number
  after: number
  terrain: string
  terrainName: string
  defense: number
  /** class-advantage tag text, from the clash breakdown */
  tag: string | null
}

export interface ClashSpec {
  mode: 'clash' | 'cast'
  left: Fighter
  right: Fighter | null
  /** who acts: the attacker or the caster */
  actor: SideName
  counter: boolean
  distance: number
  spellId: string | null
  /** strength change per side (positive = losses, negative = recovery) */
  delta: { left: number; right: number }
  /** the actor's own unit is healed or hurt as well (a counter-blow) */
  extra: number
  /** a commander is defeated here */
  defeat: SideName | null
  seed: number
  /** short sentence for assistive tech */
  label: string
}

export interface SpellResult { unitId: string; kind: 'damage' | 'heal'; strength: [number, number] }

const hashStr = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }

export type Locate = (id: string) => Pos | null

function fighter(state: State, id: string, at: Locate, str: [number, number], tag: string | null): Fighter | null {
  const u: Unit | undefined = state.units.find((q) => q.id === id)
  if (!u) return null
  const p = at(id) ?? { x: u.x, y: u.y }
  const tid = terrainId(state.map, Math.round(p.x), Math.round(p.y))
  const td = TERRAIN[tid]
  return {
    id: u.id, name: u.name, side: u.side, kind: u.kind, type: u.type, skin: u.skin, defId: u.defId, elite: u.elite,
    before: str[0], after: str[1], terrain: tid, terrainName: td?.name ?? tid, defense: td?.defense ?? 0, tag,
  }
}

const triTag = (tri: number, role: 'adv' | 'dis'): string | null => (tri > 1 ? (role === 'adv' ? `Class advantage x${tri}` : 'Class disadvantage') : tri < 1 ? (role === 'adv' ? 'Class disadvantage' : 'Class advantage') : null)

export function buildClashSpec(e: Extract<GameEvent, { type: 'clash' }>, state: State, at: Locate): ClashSpec | null {
  const tri = e.attack.tri
  const counterTri = e.counter?.tri ?? null
  const a = fighter(state, e.attackerId, at, e.attackerStrength, triTag(tri, 'adv'))
  const d = fighter(state, e.defenderId, at, e.defenderStrength, counterTri !== null ? triTag(counterTri, 'adv') : triTag(tri, 'dis'))
  if (!a || !d) return null
  const attackerLeft = a.side === 'player'
  const left = attackerLeft ? a : d
  const right = attackerLeft ? d : a
  const lost = (f: Fighter): number => f.before - f.after
  const defeatOf = (f: Fighter): boolean => f.kind === 'commander' && f.after <= 0
  return {
    mode: 'clash', left, right, actor: attackerLeft ? 'left' : 'right', counter: e.counter !== null, distance: e.distance, spellId: null,
    delta: { left: lost(left), right: lost(right) }, extra: 0,
    defeat: defeatOf(left) ? 'left' : defeatOf(right) ? 'right' : null,
    seed: hashStr(`${e.attackerId}${e.defenderId}${e.seq}`),
    label: `${a.name} attacks ${d.name}`,
  }
}

/** A spell (or a rally) with its results. `results` are the spellDamage / heal events that followed it. */
export function buildCastSpec(e: { unitId: string; spellId: string; targetId: string; seq: number }, results: SpellResult[], state: State, at: Locate): ClashSpec | null {
  const caster = state.units.find((u) => u.id === e.unitId)
  if (!caster) return null
  const main = results.length
    ? results.reduce((best, r) => (Math.abs(r.strength[1] - r.strength[0]) > Math.abs(best.strength[1] - best.strength[0]) ? r : best), results[0] as SpellResult)
    : null
  const targetId = main && main.unitId !== e.unitId ? main.unitId : e.targetId !== e.unitId ? e.targetId : null
  const c = fighter(state, e.unitId, at, main && main.unitId === e.unitId ? main.strength : [caster.strength, caster.strength], null)
  if (!c) return null
  let t: Fighter | null = null
  if (targetId) {
    const r = results.find((q) => q.unitId === targetId)
    const u = state.units.find((q) => q.id === targetId)
    t = fighter(state, targetId, at, r ? r.strength : [u?.strength ?? 0, u?.strength ?? 0], null)
  }
  const sp = SPELLS[e.spellId]
  const casterLeft = c.side === 'player'
  const left = casterLeft || !t ? c : t
  const right = !t ? null : casterLeft ? t : c
  const lost = (f: Fighter | null): number => (f ? f.before - f.after : 0)
  const defeatOf = (f: Fighter | null): boolean => !!f && f.kind === 'commander' && f.after <= 0 && f.before > 0
  return {
    mode: 'cast', left, right, actor: left === c ? 'left' : 'right', counter: false, distance: 0, spellId: e.spellId,
    delta: { left: lost(left), right: lost(right) }, extra: Math.max(0, results.length - 1),
    defeat: defeatOf(left) ? 'left' : defeatOf(right) ? 'right' : null,
    seed: hashStr(`${e.unitId}${e.spellId}${e.seq}`),
    label: `${c.name} casts ${sp?.name ?? e.spellId}`,
  }
}
