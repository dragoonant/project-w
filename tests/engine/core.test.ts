import { describe, expect, it } from 'vitest'
import { execSync } from 'node:child_process'
import { checkInvariants, createGame, deserialize, legalActions, query, replay, serialize, step, tn, view, COMMANDERS, TROOPS, TERRAIN } from '../../src/engine'
import type { Action, State } from '../../src/engine'
import { addCmd, addTroop, arena, has, newGame, rosterFor, unit } from './helpers'

const ok = (s: State, a: Action): { state: State; events: ReturnType<typeof step> extends infer R ? (R extends { ok: true; events: infer E } ? E : never) : never } => {
  const r = step(s, a)
  if (!r.ok) throw new Error(`rejected ${JSON.stringify(a)}: ${r.reason}`)
  return { state: r.state, events: r.events } as never
}

describe('engine contract', () => {
  it('ARCH-1 createGame builds a stage from { stageId, seed, roster } and hired troops', () => {
    const s = newGame('s2-thornwood', 5)
    expect(s.stageId).toBe('s2-thornwood')
    expect(s.units.filter((u) => u.side === 'player' && u.kind === 'commander').map((u) => u.id).sort()).toEqual(['mirelle', 'osk', 'rowan'])
    expect(s.units.filter((u) => u.leaderId === 'rowan').length).toBe(4)
    expect(s.turn).toBe(1)
    expect(s.phase).toBe('player')
  })

  it('ARCH-2 step is pure: it does not mutate its input and rejects bad input with a reason', () => {
    const s = newGame()
    const before = serialize(s)
    const moved = step(s, { type: 'move', unitId: 'rowan', to: { x: 5, y: 4 } })
    expect(moved.ok).toBe(true)
    expect(serialize(s)).toBe(before)
    for (const bad of [null, {}, { type: 'move' }, { type: 'move', unitId: 'rowan', to: { x: 1.5, y: 2 } }, { type: 'attack', unitId: 'nobody', targetId: 'x' }, { type: 'zap', unitId: 'rowan' }, 42]) {
      const r = step(s, bad as never)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(typeof r.reason).toBe('string')
    }
    expect(serialize(s)).toBe(before)
  })

  it('ARCH-3 legalActions is never empty while the game runs and always contains endPhase', () => {
    let s = newGame()
    for (let i = 0; i < 6; i++) {
      const legal = legalActions(s)
      expect(legal.length).toBeGreaterThan(0)
      expect(legal.some((a) => a.type === 'endPhase')).toBe(true)
      s = ok(s, { type: 'endPhase' }).state
    }
    const done = arena()
    done.result = { winner: 'player', reason: 'bossDefeated' }
    expect(legalActions(done)).toEqual([])
  })

  it('ARCH-4 view returns the state for either side (no hidden information in this slice)', () => {
    const s = newGame()
    expect(view(s, 'player')).toEqual(s)
    expect(view(s, 'enemy')).toEqual(s)
  })

  it('ARCH-5 query.* exposes moveRange, attackTargets, clashPreview, castTargets, castPreview, commandRange, unitCard, objectives', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 1, 8)
    addTroop(s, 'e1', 'pike', 'enemy', 'brack', 2, 8)
    expect(query.moveRange(s, 'p1').length).toBeGreaterThan(0)
    expect(query.attackTargets(s, 'p1').map((t) => t.targetId)).toEqual(['e1'])
    expect(query.clashPreview(s, 'p1', 'e1')?.expected.inflicted).toBeGreaterThan(0)
    expect(query.castTargets(s, 'rowan', 'rallying-cry')).toEqual([])
    expect(query.commandRange(s, 'rowan').length).toBe(10) // a corner: x + (9 - y) <= 3
    const card = query.unitCard(s, 'p1')!
    expect(card.modifiers[0]!.label).toMatch(/Base/)
    expect(query.objectives(s).map((o) => o.id)).toContain('defeat-boss')
    addCmd(s, 'mirelle', 'mirelle', 'player', 3, 8)
    expect(query.castTargets(s, 'mirelle', 'firebolt')).toContain('e1')
    expect(query.castPreview(s, 'mirelle', 'firebolt', 'e1')?.expected).toBeLessThan(0)
  })

  it('ARCH-6 state is plain JSON and serialize/deserialize round-trip exactly', () => {
    let s = newGame('s2-thornwood', 3)
    for (let i = 0; i < 5; i++) s = ok(s, { type: 'endPhase' }).state
    const text = serialize(s)
    expect(JSON.parse(text)).toEqual(s)
    expect(JSON.stringify(JSON.parse(text))).toBe(text)
    const d = deserialize(text)
    expect(d.ok && d.state).toEqual(s)
    expect(deserialize('{nope').ok).toBe(false)
    expect(deserialize('{"v":2}').ok).toBe(false)
  })

  it('ARCH-7 the seed plus the accepted action list replays to the identical state', () => {
    let s = newGame('s1-fennick-ford', 11)
    for (let i = 0; i < 60 && !s.result; i++) {
      const legal = legalActions(s)
      const a = legal[(i * 7) % legal.length] as Action
      s = ok(s, a).state
    }
    expect(s.log.length).toBeGreaterThan(30)
    const again = replay(s.setup, s.log)
    expect(again).toEqual(s)
    expect(s.rng.length).toBe(4)
  })

  it('ARCH-8 every roll and state change emits an event carrying its breakdown, numbered in sequence', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    s.forced = [1, 1]
    const { events } = ok(s, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    const clash = events.find((e) => e.type === 'clash')!
    expect(clash.type === 'clash' && clash.attack.roll).toBe(1)
    expect(clash.type === 'clash' && clash.attack.raw).toBeCloseTo(4.64) // 4.0 * (1 + (20 - 16) / 25)
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => events[0]!.seq + i))
    const r = ok(s, { type: 'move', unitId: 'rowan', to: { x: 0, y: 8 } })
    expect(r.events[0]!.type).toBe('moved')
  })

  it('ARCH-9 the engine reads every rules number from data: every tuning key it reads exists (validate:data)', () => {
    const out = execSync('npx tsx tools/validate-data.ts', { cwd: process.cwd(), encoding: 'utf8' })
    expect(out).toMatch(/validate:data ok/)
    expect(() => tn(newGame(), 'no.such.key')).toThrow()
    expect(tn(newGame(), 'clash.base')).toBe(4)
  })
})

describe('board, units, turns, movement', () => {
  it('MAP-1 movement is 4-way and distance is Manhattan', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    const tiles = query.moveRange(s, 'p1')
    expect(tiles.some((t) => t.x === 6 && t.y === 6 && t.cost === 2)).toBe(true)
    expect(tiles.some((t) => t.x === 9 && t.y === 5 && t.cost === 4)).toBe(true)
    expect(tiles.some((t) => t.x === 10 && t.y === 5)).toBe(false)
    expect(Math.max(...tiles.map((t) => Math.abs(t.x - 5) + Math.abs(t.y - 5)))).toBe(4)
  })

  it('MAP-2 terrain costs and defence come from terrain.json (forest 2/3 +4, hill 2/2 +3, ford 3/3 -3, river and wall impassable)', () => {
    expect(TERRAIN.forest).toMatchObject({ foot: 2, rider: 3, defense: 4 })
    expect(TERRAIN.hill).toMatchObject({ foot: 2, rider: 2, defense: 3 })
    expect(TERRAIN.ford).toMatchObject({ foot: 3, rider: 3, defense: -3 })
    expect(TERRAIN.river!.foot).toBeNull()
    expect(TERRAIN.wall!.rider).toBeNull()
    expect(TERRAIN.camp!.heals && TERRAIN.keep!.heals).toBe(true)
    const rows = ['............', '............', '............', '............', '............', '.ff.........', '............', '............', '............', '............']
    const s = arena(rows)
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 0, 5)
    addCmd(s, 'osk', 'osk', 'player', 0, 6)
    expect(query.moveRange(s, 'p1').find((t) => t.x === 1 && t.y === 5)!.cost).toBe(2)
    expect(query.moveRange(s, 'osk').find((t) => t.x === 1 && t.y === 6)!.cost).toBe(1)
    expect(query.moveRange(s, 'osk').find((t) => t.x === 1 && t.y === 5)!.cost).toBe(4) // plain (1,6) then forest (1,5): 1 + 3
  })

  it('MAP-3 one unit per tile: allies may be passed through but not stopped on; enemies block', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(s, 'p2', 'blade', 'player', 'rowan', 6, 5)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 5, 4)
    const tiles = query.moveRange(s, 'p1')
    expect(tiles.some((t) => t.x === 6 && t.y === 5)).toBe(false)
    expect(tiles.some((t) => t.x === 7 && t.y === 5)).toBe(true)
    expect(tiles.some((t) => t.x === 5 && t.y === 4)).toBe(false)
    expect(step(s, { type: 'move', unitId: 'p1', to: { x: 6, y: 5 } }).ok).toBe(false)
    const walled = arena(['............', '............', '............', '............', '............', '.#..........', '............', '............', '............', '............'])
    addTroop(walled, 'p1', 'blade', 'player', 'rowan', 0, 5)
    expect(query.moveRange(walled, 'p1').some((t) => t.x === 1 && t.y === 5)).toBe(false)
  })

  it('UNIT-1 units have strength 0-10 and are removed at 0; both kinds exist', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    const e = addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    e.strength = 1
    s.forced = [1, 1]
    const r = ok(s, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(has(r.state, 'e1')).toBe(false)
    expect(r.events.some((ev) => ev.type === 'unitRemoved' && ev.unit.id === 'e1' && ev.reason === 'slain')).toBe(true)
    expect(newGame().units.some((u) => u.kind === 'commander')).toBe(true)
    expect(newGame().units.some((u) => u.kind === 'troop')).toBe(true)
    expect(newGame().units.every((u) => u.strength >= 1 && u.strength <= 10)).toBe(true)
  })

  it('UNIT-2 units carry at, df, mv, range, type and side; troops belong to one commander', () => {
    const s = newGame()
    for (const u of s.units) {
      expect(typeof u.at + typeof u.df + typeof u.mv + typeof u.range).toBe('numbernumbernumbernumber')
      expect(['player', 'enemy']).toContain(u.side)
      if (u.kind === 'troop') expect(s.units.some((c) => c.id === u.leaderId && c.kind === 'commander' && c.side === u.side)).toBe(true)
    }
    expect(s.units.find((u) => u.type === 'bow')!.range).toBe(2)
  })

  it('UNIT-3 troop types match the table (at, df, mv, range, cost) and both factions have skins', () => {
    expect(TROOPS.blade).toMatchObject({ at: 20, df: 16, mv: 4, range: 1, cost: 60 })
    expect(TROOPS.pike).toMatchObject({ at: 18, df: 20, mv: 3, range: 1, cost: 70 })
    expect(TROOPS.rider).toMatchObject({ at: 23, df: 15, mv: 6, range: 1, cost: 110 })
    expect(TROOPS.bow).toMatchObject({ at: 17, df: 12, mv: 4, range: 2, cost: 90 })
    expect(TROOPS.pike.skins).toEqual({ player: 'ald-pike', enemy: 'thw-pike' })
    const s = arena()
    const elite = addTroop(s, 'e1', 'pike', 'enemy', 'brack', 3, 3, { at: 2, df: 2 })
    expect(elite.at).toBe(20)
    expect(elite.df).toBe(22)
    expect(elite.skin).toBe('thw-pike')
  })

  it('UNIT-4 commander stats match the table', () => {
    expect(COMMANDERS.rowan).toMatchObject({ type: 'blade', at: 27, df: 23, mv: 5, commandRange: 3, aura: { at: 4, df: 3 }, mp: 3, slots: 4 })
    expect(COMMANDERS.mirelle).toMatchObject({ type: 'mage', at: 18, mv: 4, mp: 6, spells: ['firebolt', 'mend'], slots: 3 })
    expect(COMMANDERS.osk).toMatchObject({ type: 'rider', at: 28, mv: 7, commandRange: 2, aura: { at: 5, df: 2 }, slots: 4 })
    expect(COMMANDERS.morrow).toMatchObject({ type: 'pike', at: 30, df: 26, commandRange: 3, aura: { at: 5, df: 4 } })
    expect(COMMANDERS.ysolt!.spells).toEqual(['briar-lash'])
    expect(Object.keys(COMMANDERS).sort()).toEqual(['brack', 'morrow', 'mirelle', 'osk', 'rowan', 'sable', 'sergeant', 'ysolt'].sort())
  })

  it('TURN-1 a turn is a player phase then an enemy phase; turn 1 starts with the player', () => {
    let s = newGame()
    expect([s.turn, s.phase]).toEqual([1, 'player'])
    s = ok(s, { type: 'endPhase' }).state
    expect([s.turn, s.phase]).toEqual([1, 'enemy'])
    s = ok(s, { type: 'endPhase' }).state
    expect([s.turn, s.phase]).toEqual([2, 'player'])
    expect(step(s, { type: 'move', unitId: 'brack', to: { x: 12, y: 5 } }).ok).toBe(false) // not their phase
  })

  it('TURN-2 each unit moves once then takes one action; a unit may act without moving; after acting it is done', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 5, 7)
    let r = ok(s, { type: 'move', unitId: 'p1', to: { x: 5, y: 6 } })
    expect(step(r.state, { type: 'move', unitId: 'p1', to: { x: 5, y: 5 } }).ok).toBe(false)
    expect(step(r.state, { type: 'wait', unitId: 'p1' }).ok).toBe(true)
    r = ok(r.state, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(step(r.state, { type: 'wait', unitId: 'p1' }).ok).toBe(false)
    expect(step(r.state, { type: 'attack', unitId: 'p1', targetId: 'e1' }).ok).toBe(false)
    const fresh = arena()
    addTroop(fresh, 'p2', 'blade', 'player', 'rowan', 5, 5)
    addTroop(fresh, 'e2', 'blade', 'enemy', 'brack', 5, 6)
    const direct = ok(fresh, { type: 'attack', unitId: 'p2', targetId: 'e2' })
    expect(unit(direct.state, 'p2').moved).toBe(false)
    expect(step(direct.state, { type: 'move', unitId: 'p2', to: { x: 4, y: 5 } }).ok).toBe(false) // acting ends the unit
  })

  it('TURN-3 endPhase ends the phase with units unused; phase start applies HEAL-1, HEAL-2, MP-1, then triggers', () => {
    const s = arena()
    s.fired = []
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 1, 9).strength = 5
    unit(s, 'rowan').mp = 0
    s.map.rows[9] = 'c...........'.replace('c', '.')
    const r = ok(s, { type: 'endPhase' }) // -> enemy phase
    const r2 = ok(r.state, { type: 'endPhase' }) // -> turn 2 player phase: heal, mp, trigger turn 2
    const kinds = r2.events.map((e) => e.type)
    expect(kinds.indexOf('heal')).toBeGreaterThan(kinds.indexOf('phaseStart'))
    expect(kinds.indexOf('heal')).toBeLessThan(kinds.indexOf('mpRegen'))
    expect(kinds.indexOf('mpRegen')).toBeLessThan(kinds.indexOf('triggerFired'))
    expect(r2.events.some((e) => e.type === 'script' && e.id === 's1-mirelle-arrives')).toBe(true)
  })

  it('TURN-4 the action set is move, attack, cast, rally, wait, endPhase and nothing else is accepted', () => {
    const s = arena()
    unit(s, 'rowan').strength = 5
    const types = new Set(legalActions(s).map((a) => a.type))
    expect([...types].sort()).toEqual(['endPhase', 'move', 'rally', 'wait'])
    expect(step(s, { type: 'dance', unitId: 'rowan' } as never).ok).toBe(false)
  })

  it('MOVE-1 a unit spends up to mv along a 4-way path, costs by terrain, riders use the rider column', () => {
    const rows = ['............', '............', '............', '............', '............', '............', '............', '............', '............', '............']
    const s = arena(rows)
    addTroop(s, 'p1', 'rider', 'player', 'rowan', 5, 5)
    const t = query.moveRange(s, 'p1')
    expect(t.some((x) => x.x === 11 && x.y === 5 && x.cost === 6)).toBe(true)
    expect(t.some((x) => x.x === 12)).toBe(false)
    const forest = arena(['............', '............', '............', '............', '............', '.....ff.....', '............', '............', '............', '............'])
    addTroop(forest, 'p1', 'rider', 'player', 'rowan', 4, 5)
    expect(query.moveRange(forest, 'p1').find((x) => x.x === 5 && x.y === 5)!.cost).toBe(3)
    expect(step(forest, { type: 'move', unitId: 'p1', to: { x: 8, y: 5 } }).ok).toBe(true) // around the forest: exactly 6
    expect(step(forest, { type: 'move', unitId: 'p1', to: { x: 9, y: 5 } }).ok).toBe(false) // 7 around, more through
  })

  it('MOVE-2 there are no zones of control: a unit walks past an enemy', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    const r = ok(s, { type: 'move', unitId: 'p1', to: { x: 7, y: 6 } })
    expect(unit(r.state, 'p1')).toMatchObject({ x: 7, y: 6 })
  })

  it('MOVE-3 a move carries only the destination; the engine emits a cheapest path in the moved event', () => {
    const s = arena(['............', '............', '............', '............', '............', '.f..........', '............', '............', '............', '............'])
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 0, 5)
    const r = ok(s, { type: 'move', unitId: 'p1', to: { x: 2, y: 5 } })
    const ev = r.events.find((e) => e.type === 'moved')!
    expect(ev.type === 'moved' && ev.cost).toBe(3) // through the forest (2 + 1) beats the detour (4)
    expect(ev.type === 'moved' && ev.path).toEqual([{ x: 1, y: 5 }, { x: 2, y: 5 }])
  })
})

describe('invariants', () => {
  it('ARCH-3 checkInvariants flags broken states (two units on a tile, strength out of bounds)', () => {
    const s = arena()
    expect(checkInvariants(s)).toEqual([])
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(s, 'p2', 'blade', 'player', 'rowan', 5, 5)
    expect(checkInvariants(s).some((m) => m.includes('two units'))).toBe(true)
  })
  it('ARCH-1 a fresh roster from the recommended loadout is accepted for every stage', () => {
    for (const id of ['s1-fennick-ford', 's2-thornwood', 's3-harrowmere']) {
      const s = createGame({ stageId: id, seed: 1, roster: rosterFor(id) })
      expect(checkInvariants(s)).toEqual([])
    }
  })
})
