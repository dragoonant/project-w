import { describe, expect, it } from 'vitest'
import { createGame, legalActions, serialize, step, STAGE_ORDER } from '../../src/engine'
import type { Action, State } from '../../src/engine'
import { chooseAction, randomAction, sensibleBot } from '../../src/ai'
import { makeRnd, play, rosterFor } from '../../tools/lib'
import { addCmd, addTroop, arena, unit } from '../engine/helpers'

const isLegal = (s: State, a: Action): boolean => legalActions(s).some((l) => JSON.stringify(l) === JSON.stringify(a))

describe('AI', () => {
  it('AI-1 the utility AI attacks for expected losses and finishes weak units; it reads only the state view and never changes it', () => {
    const s = arena()
    addCmd(s, 'sergeant-1', 'sergeant', 'enemy', 8, 5)
    addTroop(s, 'e1', 'blade', 'enemy', 'sergeant-1', 7, 5)
    addTroop(s, 'strong', 'blade', 'player', 'rowan', 6, 5)
    addTroop(s, 'weak', 'blade', 'player', 'rowan', 7, 6).strength = 4
    s.phase = 'enemy'
    const before = serialize(s)
    const a = chooseAction(s, 'enemy')
    expect(serialize(s)).toBe(before)
    expect(a).toMatchObject({ type: 'attack', targetId: 'weak' }) // a kill beats a tougher fight
    expect(isLegal(s, a)).toBe(true)
    // pressure on Rowan: with nothing else to hit, a unit in reach goes for him
    const r = arena()
    unit(r, 'rowan').x = 5; unit(r, 'rowan').y = 5
    addTroop(r, 'e1', 'blade', 'enemy', 'brack', 7, 5)
    addTroop(r, 'p1', 'bow', 'player', 'rowan', 5, 8)
    r.phase = 'enemy'
    const ra = chooseAction(r, 'enemy')
    expect(ra.type === 'move' || ra.type === 'attack').toBe(true)
    // the same utility reads the player side too (the sensible bot)
    const p = arena()
    addTroop(p, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(p, 'e1', 'blade', 'enemy', 'brack', 6, 5).strength = 2
    const pa = sensibleBot(p)
    expect(pa).toMatchObject({ type: 'attack', unitId: 'p1', targetId: 'e1' })
  })

  it('AI-2 stances: hold waits until a player unit is within wakeRange, guard never leaves its tile, advance closes with the enemy', () => {
    // hold: a distant player unit does not wake the group
    const s = arena()
    const c = addCmd(s, 'sergeant-1', 'sergeant', 'enemy', 9, 3)
    c.stance = 'hold'
    addTroop(s, 'e1', 'blade', 'enemy', 'sergeant-1', 9, 4)
    unit(s, 'rowan').x = 0; unit(s, 'rowan').y = 9
    s.phase = 'player'
    let g = step(s, { type: 'endPhase' })
    if (!g.ok) throw new Error(g.reason)
    expect(unit(g.state, 'sergeant-1').stance).toBe('hold')
    const moves: Action[] = []
    while (g.state.phase === 'enemy') {
      const a = chooseAction(g.state, 'enemy')
      if (a.type === 'move' && a.unitId.startsWith('sergeant-1')) moves.push(a)
      const n = step(g.state, a)
      if (!n.ok) throw new Error(n.reason)
      g = n
    }
    expect(moves).toEqual([])
    // a player unit within 5 wakes the group at the start of the enemy phase
    const w = arena()
    const hc = addCmd(w, 'sergeant-1', 'sergeant', 'enemy', 9, 3)
    hc.stance = 'hold'
    addTroop(w, 'p1', 'blade', 'player', 'rowan', 6, 3)
    const wake = step(w, { type: 'endPhase' })
    if (!wake.ok) throw new Error(wake.reason)
    expect(unit(wake.state, 'sergeant-1').stance).toBe('advance')
    expect(wake.events.some((e) => e.type === 'stance' && e.reason === 'wake')).toBe(true)
    // guard: the commander stays put and its troops stay inside its command range
    const gd = arena()
    const gc = addCmd(gd, 'sergeant-1', 'sergeant', 'enemy', 8, 5)
    gc.stance = 'guard'
    addTroop(gd, 'e1', 'pike', 'enemy', 'sergeant-1', 8, 4)
    addTroop(gd, 'p1', 'blade', 'player', 'rowan', 1, 5)
    let st = step(gd, { type: 'endPhase' })
    if (!st.ok) throw new Error(st.reason)
    for (let i = 0; i < 40 && st.state.phase === 'enemy'; i++) {
      const n = step(st.state, chooseAction(st.state, 'enemy'))
      if (!n.ok) throw new Error(n.reason)
      st = n
    }
    expect(unit(st.state, 'sergeant-1')).toMatchObject({ x: 8, y: 5 })
    const e1 = unit(st.state, 'e1')
    expect(Math.abs(e1.x - 8) + Math.abs(e1.y - 5)).toBeLessThanOrEqual(2)
    // advance: closes the distance
    const ad = arena()
    addCmd(ad, 'sergeant-1', 'sergeant', 'enemy', 9, 5)
    addTroop(ad, 'p1', 'blade', 'player', 'rowan', 1, 5)
    ad.phase = 'enemy'
    const m = chooseAction(ad, 'enemy')
    expect(m.type).toBe('move')
    if (m.type === 'move') expect(m.to.x).toBeLessThan(9)
  })

  it('AI-3 the AI is deterministic, always returns a legal action, and a stall cap ends its phase', () => {
    for (const id of STAGE_ORDER) {
      let s = createGame({ stageId: id, seed: 3, roster: rosterFor(id, 2) })
      for (let i = 0; i < 120 && !s.result; i++) {
        const a = chooseAction(s, s.phase)
        expect(chooseAction(s, s.phase)).toEqual(a)
        expect(isLegal(s, a)).toBe(true)
        const r = step(s, a)
        if (!r.ok) throw new Error(r.reason)
        s = r.state
      }
    }
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5)
    s.log = Array.from({ length: 400 }, () => ({ type: 'wait', unitId: 'x' }) as Action)
    expect(chooseAction(s, 'player')).toEqual({ type: 'endPhase' })
    expect(chooseAction(arena(), 'enemy')).toEqual({ type: 'endPhase' }) // not its phase
  })

  it('AI-4 bench gate (quick form): the enemy AI beats a random-legal player on every stage; the full bench is `npm run bench`', () => {
    for (const id of STAGE_ORDER) {
      let wins = 0
      const games = 8
      for (let g = 0; g < games; g++) {
        const rnd = makeRnd(g + 1)
        const out = play({ stageId: id, seed: g + 1, roster: rosterFor(id, 2) }, { player: (s) => randomAction(s, rnd), enemy: (s) => chooseAction(s, 'enemy') }, 8000)
        expect(out.failure).toBeNull()
        if (out.state.result?.winner === 'enemy') wins++
      }
      expect(wins).toBeGreaterThanOrEqual(7)
    }
  })
})
