import { describe, expect, it } from 'vitest'
import { query, step } from '../../src/engine'
import type { Action, GameEvent, State } from '../../src/engine'
import { addCmd, addTroop, arena, has, unit } from './helpers'

function ok(s: State, a: Action): { state: State; events: GameEvent[] } {
  const r = step(s, a)
  if (!r.ok) throw new Error(`rejected ${JSON.stringify(a)}: ${r.reason}`)
  return { state: r.state, events: r.events }
}
const clashOf = (events: GameEvent[]) => events.find((e) => e.type === 'clash') as Extract<GameEvent, { type: 'clash' }>

/** Two plain troops side by side, far from any commander, rolls forced to 1. */
function duel(a: 'blade' | 'pike' | 'rider' | 'bow', d: 'blade' | 'pike' | 'rider' | 'bow', gap = 1, rows?: string[]): State {
  const s = arena(rows)
  addTroop(s, 'p1', a, 'player', 'rowan', 5, 5)
  addTroop(s, 'e1', d, 'enemy', 'brack', 5 + gap, 5)
  s.forced = [1, 1]
  return s
}

describe('clash', () => {
  it('CLASH-1 the attacker must be within its range: melee 1, bows 1-2', () => {
    expect(step(duel('blade', 'blade', 2), { type: 'attack', unitId: 'p1', targetId: 'e1' }).ok).toBe(false)
    expect(step(duel('bow', 'blade', 2), { type: 'attack', unitId: 'p1', targetId: 'e1' }).ok).toBe(true)
    expect(step(duel('bow', 'blade', 1), { type: 'attack', unitId: 'p1', targetId: 'e1' }).ok).toBe(true)
    expect(step(duel('bow', 'blade', 3), { type: 'attack', unitId: 'p1', targetId: 'e1' }).ok).toBe(false)
    const own = duel('blade', 'blade')
    addTroop(own, 'p2', 'blade', 'player', 'rowan', 4, 5)
    expect(step(own, { type: 'attack', unitId: 'p1', targetId: 'p2' }).ok).toBe(false)
  })

  it('CLASH-2 the defender counters only if the attacker is within its range', () => {
    const bowHit = ok(duel('blade', 'bow', 1), { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(clashOf(bowHit.events).counter).not.toBeNull() // a bow attacked at distance 1 counters
    const shot = ok(duel('bow', 'blade', 2), { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(clashOf(shot.events).counter).toBeNull() // a melee unit shot from distance 2 cannot answer
    const bowDuel = ok(duel('bow', 'bow', 2), { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(clashOf(bowDuel.events).counter).not.toBeNull()
  })

  it('CLASH-3 effective stats: at = at + aura + level, df = df + aura + level + own-tile terrain', () => {
    const s = arena(['............', '............', '............', '............', '............', '.....f......', '............', '............', '............', '............'])
    unit(s, 'rowan').x = 3; unit(s, 'rowan').y = 5
    unit(s, 'rowan').level = 3
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 5, 5) // on forest, 2 from Rowan (range 3)
    const card = query.unitCard(s, 'p1')!
    expect(card.at).toBe(20 + 4) // aura at +4
    expect(card.df).toBe(16 + 3 + 4) // aura df +3, forest +4
    expect(card.modifiers.map((m) => m.label)).toEqual(['Base', 'Command aura (Rowan Hale)', 'Terrain (Forest)'])
    const r = query.unitCard(s, 'rowan')!
    expect(r.at).toBe(27 + 2 * 2) // level 3: +2 at per level above 1
    expect(r.df).toBe(23 + 1 * 2)
    expect(r.modifiers.some((m) => m.label === 'Level 3')).toBe(true)
  })

  it('CLASH-4 losses = floor(strength/10 * base * ratio * tri * role * roll + 0.5), the counter uses the defender\'s strength before the clash', () => {
    const r = ok(duel('blade', 'blade'), { type: 'attack', unitId: 'p1', targetId: 'e1' })
    const c = clashOf(r.events)
    expect(c.attack.ratio).toBeCloseTo(1.16) // 1 + (20 - 16) / 25
    expect(c.attack.raw).toBeCloseTo(4.64)
    expect(c.attack.losses).toBe(5)
    expect(c.counter!.raw).toBeCloseTo(3.712) // x 0.8 counter
    expect(c.counter!.losses).toBe(4)
    expect(unit(r.state, 'e1').strength).toBe(5)
    expect(unit(r.state, 'p1').strength).toBe(6)
    // minimum 1 for the initiator, 0 for the counter
    const weak = duel('blade', 'pike')
    unit(weak, 'p1').strength = 1
    unit(weak, 'e1').df = 99
    const w = ok(weak, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(clashOf(w.events).attack.losses).toBe(1)
    expect(clashOf(w.events).attack.raw).toBeLessThan(0.5)
    // losses are capped by the target's strength, and a dying defender still counters with its pre-clash strength
    const cap = duel('blade', 'blade')
    unit(cap, 'e1').strength = 2
    const k = ok(cap, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(clashOf(k.events).attack.losses).toBe(2)
    expect(clashOf(k.events).counter!.strengthBefore).toBe(2)
    expect(clashOf(k.events).counter!.losses).toBe(1)
    expect(has(k.state, 'e1')).toBe(false)
    // the roll band
    const lo = duel('blade', 'blade'); lo.forced = [0.85, 0.85]
    const hi = duel('blade', 'blade'); hi.forced = [1.15, 1.15]
    expect(clashOf(ok(lo, { type: 'attack', unitId: 'p1', targetId: 'e1' }).events).attack.roll).toBe(0.85)
    expect(clashOf(ok(hi, { type: 'attack', unitId: 'p1', targetId: 'e1' }).events).attack.losses).toBeGreaterThan(clashOf(ok(lo, { type: 'attack', unitId: 'p1', targetId: 'e1' }).events).attack.losses)
    // ratio clamps
    const big = duel('rider', 'bow'); unit(big, 'p1').at = 200
    expect(clashOf(ok(big, { type: 'attack', unitId: 'p1', targetId: 'e1' }).events).attack.ratio).toBe(2)
  })

  it('CLASH-5 class triangle (blade > pike > rider > blade), melee vs bow at distance 1, nothing for mages', () => {
    const bp = clashOf(ok(duel('blade', 'pike'), { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect(bp.attack.tri).toBe(1.35)
    expect(bp.counter!.tri).toBe(0.75)
    expect(bp.attack.losses).toBe(5) // 4 * 1 * 1.35 = 5.4
    const pr = clashOf(ok(duel('pike', 'rider'), { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect([pr.attack.tri, pr.counter!.tri]).toEqual([1.35, 0.75])
    const rb = clashOf(ok(duel('rider', 'blade'), { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect([rb.attack.tri, rb.counter!.tri]).toEqual([1.35, 0.75])
    const bb = clashOf(ok(duel('blade', 'bow'), { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect([bb.attack.tri, bb.counter!.tri]).toEqual([1.25, 1])
    const bowOnRider = clashOf(ok(duel('bow', 'rider', 2), { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect(bowOnRider.attack.tri).toBe(1) // the bow bonus is for melee attackers only
    const m = arena()
    addCmd(m, 'mirelle', 'mirelle', 'player', 5, 5)
    addTroop(m, 'e1', 'pike', 'enemy', 'brack', 6, 5)
    const mc = clashOf(ok(m, { type: 'attack', unitId: 'mirelle', targetId: 'e1' }).events)
    expect([mc.attack.tri, mc.counter!.tri]).toEqual([1, 1]) // mages have no triangle, either way
  })

  it('CLASH-6 both sides\' losses are applied together; either or both may be removed, in one clash event', () => {
    const s = duel('blade', 'blade')
    unit(s, 'p1').strength = 1
    unit(s, 'e1').strength = 1
    unit(s, 'e1').at = 60 // so that even a one-man counter lands
    const r = ok(s, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(r.events.filter((e) => e.type === 'clash')).toHaveLength(1)
    expect(has(r.state, 'p1')).toBe(false)
    expect(has(r.state, 'e1')).toBe(false)
    const c = clashOf(r.events)
    expect(c.attackerStrength).toEqual([1, 0])
    expect(c.defenderStrength).toEqual([1, 0])
  })

  it('CLASH-7 query.clashPreview gives expected losses (roll 1) and the min-max band from any tile, matching the real clash', () => {
    const s = duel('blade', 'blade', 3)
    const here = query.clashPreview(s, 'p1', 'e1')
    expect(here).toBeNull() // out of range from here
    const from = query.clashPreview(s, 'p1', 'e1', { x: 7, y: 5 })!
    expect(from.expected).toEqual({ inflicted: 5, suffered: 4 })
    expect(from.band.inflicted[0]).toBeLessThanOrEqual(from.expected.inflicted)
    expect(from.band.inflicted[1]).toBeGreaterThanOrEqual(from.expected.inflicted)
    expect(from.attack.roll).toBe(1)
    const forest = arena(['............', '............', '............', '............', '............', '.......f....', '............', '............', '............', '............'])
    addTroop(forest, 'p1', 'blade', 'player', 'rowan', 5, 5)
    addTroop(forest, 'e1', 'blade', 'enemy', 'brack', 9, 5)
    const open = query.clashPreview(forest, 'p1', 'e1', { x: 8, y: 5 })!
    const wood = query.clashPreview(forest, 'p1', 'e1', { x: 7, y: 5 })
    expect(wood).toBeNull() // distance 2 for a blade
    expect(open.counter!.df.terrain).toBe(0)
    forest.forced = [1, 1]
    const moved = ok(forest, { type: 'move', unitId: 'p1', to: { x: 8, y: 5 } })
    const real = clashOf(ok(moved.state, { type: 'attack', unitId: 'p1', targetId: 'e1' }).events)
    expect(real.attack.losses).toBe(open.expected.inflicted)
    expect(real.counter!.losses).toBe(open.expected.suffered)
    expect(query.attackTiles(duel('blade', 'blade', 3), 'p1', 'e1').some((t) => t.x === 7 && t.y === 5)).toBe(true)
  })
})

describe('command', () => {
  it('CMD-1 a troop within its own commander\'s command range adds the aura to at and df; outside it gets nothing', () => {
    const s = arena()
    unit(s, 'rowan').x = 5; unit(s, 'rowan').y = 8
    addTroop(s, 'near', 'blade', 'player', 'rowan', 5, 5) // 3 away
    addTroop(s, 'far', 'blade', 'player', 'rowan', 5, 4) // 4 away
    expect(query.unitCard(s, 'near')).toMatchObject({ at: 24, df: 19, inCommand: true })
    expect(query.unitCard(s, 'far')).toMatchObject({ at: 20, df: 16, inCommand: false })
    // the aura reaches the clash maths
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    expect(query.clashPreview(s, 'near', 'e1')!.attack.at.aura).toBe(4)
    // and previews use the tile the unit would stand on
    expect(query.clashPreview(s, 'far', 'e1', { x: 6, y: 4 })!.attack.at.aura).toBe(0)
    expect(query.unitCard(s, 'far', { x: 5, y: 6 })!.at).toBe(24)
  })

  it('CMD-2 when a commander is removed every troop it leads routs: removed at once, one rout event per squad', () => {
    const s = duel('blade', 'blade')
    const e = addCmd(s, 'sergeant-1', 'sergeant', 'enemy', 6, 4)
    e.strength = 1
    for (const id of ['e1']) unit(s, id).leaderId = 'sergeant-1'
    addTroop(s, 'e2', 'pike', 'enemy', 'sergeant-1', 8, 8)
    addTroop(s, 'e3', 'bow', 'enemy', 'sergeant-1', 9, 8)
    unit(s, 'p1').y = 4
    unit(s, 'p1').x = 5
    const r = ok(s, { type: 'attack', unitId: 'p1', targetId: 'sergeant-1' })
    expect(has(r.state, 'sergeant-1')).toBe(false)
    for (const id of ['e1', 'e2', 'e3']) expect(has(r.state, id)).toBe(false)
    expect(r.events.filter((x) => x.type === 'rout')).toHaveLength(3)
    expect(r.events.filter((x) => x.type === 'unitRemoved' && x.reason === 'rout')).toHaveLength(3)
  })

  it('CMD-3 commanders never receive an aura', () => {
    const s = arena()
    addCmd(s, 'osk', 'osk', 'player', 1, 9) // next to Rowan
    const card = query.unitCard(s, 'osk')!
    expect(card.at).toBe(28)
    expect(card.modifiers.length).toBe(1)
    expect(card.inCommand).toBe(false)
  })
})

describe('spells and healing', () => {
  it('MP-1 a commander regains mp.regen at the start of its side\'s phase, up to its maximum', () => {
    const s = arena()
    addCmd(s, 'mirelle', 'mirelle', 'player', 3, 3)
    expect(unit(s, 'mirelle').mp).toBe(6)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 3, 5)
    let r = ok(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' })
    expect(unit(r.state, 'mirelle').mp).toBe(4)
    r = ok(r.state, { type: 'endPhase' })
    expect(unit(r.state, 'mirelle').mp).toBe(4) // the enemy phase does not regenerate a player's mp
    r = ok(r.state, { type: 'endPhase' })
    expect(unit(r.state, 'mirelle').mp).toBe(5)
    expect(r.events.some((e) => e.type === 'mpRegen' && e.unitId === 'mirelle' && e.mp === 5)).toBe(true)
    for (let i = 0; i < 6; i++) r = ok(ok(r.state, { type: 'endPhase' }).state, { type: 'endPhase' })
    expect(unit(r.state, 'mirelle').mp).toBe(6)
  })

  it('SPELL-1 casting is the unit\'s action; the target must be in range (Manhattan); there is no line of sight', () => {
    const s = arena(['............', '............', '............', '............', '.....####...', '............', '............', '............', '............', '............'])
    const m = addCmd(s, 'mirelle', 'mirelle', 'player', 6, 6)
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 2) // 4 away with a wall between
    addTroop(s, 'e2', 'blade', 'enemy', 'brack', 6, 1) // 5 away
    expect(query.castTargets(s, 'mirelle', 'firebolt')).toEqual(['e1'])
    expect(step(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e2' }).ok).toBe(false)
    const r = ok(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' })
    expect(unit(r.state, 'mirelle').done).toBe(true)
    expect(step(r.state, { type: 'wait', unitId: 'mirelle' }).ok).toBe(false)
    expect(step(s, { type: 'cast', unitId: 'mirelle', spellId: 'rallying-cry', targetId: 'mirelle' }).ok).toBe(false) // not her spell
    m.mp = 1
    expect(step(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' }).ok).toBe(false) // not enough mp
  })

  it('SPELL-2 spell table: firebolt, mend, rallying-cry, briar-lash effects and costs', () => {
    // firebolt: 3 + floor(level / 2) + roll(-1..1), ignores df and terrain
    const s = arena()
    addCmd(s, 'mirelle', 'mirelle', 'player', 3, 3, 4)
    addTroop(s, 'e1', 'pike', 'enemy', 'brack', 3, 6)
    s.forced = [0]
    let r = ok(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' })
    const dmg = r.events.find((e) => e.type === 'spellDamage')!
    expect(dmg.type === 'spellDamage' && [dmg.base, dmg.levelBonus, dmg.roll, dmg.losses]).toEqual([3, 2, 0, 5])
    expect(unit(r.state, 'e1').strength).toBe(5)
    expect(unit(r.state, 'mirelle').mp).toBe(unit(s, 'mirelle').mp - 2)
    s.forced = [-1]
    r = ok(s, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' })
    expect(unit(r.state, 'e1').strength).toBe(6)
    // mend: +4, max 10, an ally that is not the caster
    const m = arena()
    addCmd(m, 'mirelle', 'mirelle', 'player', 3, 3)
    addTroop(m, 'p1', 'blade', 'player', 'rowan', 3, 5).strength = 5
    addTroop(m, 'p2', 'blade', 'player', 'rowan', 4, 3).strength = 8
    expect(query.castTargets(m, 'mirelle', 'mend').sort()).toEqual(['p1', 'p2'])
    expect(unit(ok(m, { type: 'cast', unitId: 'mirelle', spellId: 'mend', targetId: 'p1' }).state, 'p1').strength).toBe(9)
    expect(unit(ok(m, { type: 'cast', unitId: 'mirelle', spellId: 'mend', targetId: 'p2' }).state, 'p2').strength).toBe(10)
    expect(query.castPreview(m, 'mirelle', 'mend', 'p1')).toMatchObject({ kind: 'heal', expected: 4, mpCost: 2 })
    // rallying-cry: self, every own troop in command range +2, costs 3
    const c = arena()
    unit(c, 'rowan').x = 5; unit(c, 'rowan').y = 5
    addTroop(c, 'in1', 'blade', 'player', 'rowan', 5, 6).strength = 4
    addTroop(c, 'in2', 'pike', 'player', 'rowan', 7, 5).strength = 9
    addTroop(c, 'out', 'bow', 'player', 'rowan', 5, 9).strength = 4
    const rc = ok(c, { type: 'cast', unitId: 'rowan', spellId: 'rallying-cry', targetId: 'rowan' })
    expect([unit(rc.state, 'in1').strength, unit(rc.state, 'in2').strength, unit(rc.state, 'out').strength]).toEqual([6, 10, 4])
    expect(unit(rc.state, 'rowan').mp).toBe(0)
    // briar-lash: 2 + floor(level / 2) + roll
    const b = arena()
    addCmd(b, 'ysolt', 'ysolt', 'enemy', 5, 5, 5)
    addTroop(b, 'p1', 'blade', 'player', 'rowan', 5, 7)
    b.phase = 'enemy'
    b.forced = [1]
    const bl = ok(b, { type: 'cast', unitId: 'ysolt', spellId: 'briar-lash', targetId: 'p1' })
    expect(unit(bl.state, 'p1').strength).toBe(10 - (2 + 2 + 1))
  })

  it('HEAL-1 a troop adjacent to its own commander regains besideCommander (3) at the start of its side\'s phase', () => {
    const s = arena()
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 0, 8).strength = 5 // beside Rowan (0,9)
    addTroop(s, 'p2', 'blade', 'player', 'rowan', 2, 9).strength = 5 // two away
    const r = ok(ok(s, { type: 'endPhase' }).state, { type: 'endPhase' })
    expect(unit(r.state, 'p1').strength).toBe(8)
    expect(unit(r.state, 'p2').strength).toBe(5)
    expect(r.events.some((e) => e.type === 'heal' && e.source === 'commander' && e.unitId === 'p1' && e.byId === 'rowan')).toBe(true)
  })

  it('HEAL-2 units on camp or keep regain site (2) at the start of their side\'s phase; stacks with HEAL-1', () => {
    const rows = ['............', '............', '............', '............', '............', '............', '............', '............', 'c...........', 'K...........']
    const s = arena(rows)
    unit(s, 'rowan').x = 1; unit(s, 'rowan').y = 9
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 0, 9).strength = 4 // keep + beside Rowan
    addTroop(s, 'p2', 'blade', 'player', 'rowan', 0, 8).strength = 4 // camp, not beside (diagonal)
    const r = ok(ok(s, { type: 'endPhase' }).state, { type: 'endPhase' })
    expect(unit(r.state, 'p1').strength).toBe(4 + 3 + 2)
    expect(unit(r.state, 'p2').strength).toBe(4 + 2)
    const e = arena(rows)
    unit(e, 'brack').x = 0; unit(e, 'brack').y = 8
    unit(e, 'brack').strength = 5
    const er = ok(e, { type: 'endPhase' })
    expect(unit(er.state, 'brack').strength).toBe(7) // the enemy phase heals the enemy side
  })

  it('HEAL-3 rally: the commander regains rally (3) as its action, max 10', () => {
    const s = arena()
    unit(s, 'rowan').strength = 6
    const r = ok(s, { type: 'rally', unitId: 'rowan' })
    expect(unit(r.state, 'rowan').strength).toBe(9)
    expect(unit(r.state, 'rowan').done).toBe(true)
    unit(s, 'rowan').strength = 9
    expect(unit(ok(s, { type: 'rally', unitId: 'rowan' }).state, 'rowan').strength).toBe(10)
    unit(s, 'rowan').strength = 10
    expect(step(s, { type: 'rally', unitId: 'rowan' }).ok).toBe(false)
    addTroop(s, 'p1', 'blade', 'player', 'rowan', 3, 3)
    expect(step(s, { type: 'rally', unitId: 'p1' }).ok).toBe(false)
  })
})

describe('experience', () => {
  it('XP-1 a commander earns perLoss (4) per point it removes, perTroopLoss (2) for its troops, destroySquad (10), defeatCommander (40)', () => {
    const s = duel('blade', 'blade')
    unit(s, 'e1').strength = 3
    addCmd(s, 'osk', 'osk', 'player', 5, 3)
    // a troop of Rowan removes 3 points and the squad: 3 * 2 + 10
    const r = ok(s, { type: 'attack', unitId: 'p1', targetId: 'e1' })
    expect(unit(r.state, 'rowan').xp).toBe(3 * 2 + 10)
    // a commander attacking: 4 per point
    const c = arena()
    unit(c, 'rowan').x = 5; unit(c, 'rowan').y = 5
    addTroop(c, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    c.forced = [1, 1]
    const cr = ok(c, { type: 'attack', unitId: 'rowan', targetId: 'e1' })
    const lost = 10 - unit(cr.state, 'e1').strength
    expect(unit(cr.state, 'rowan').xp).toBe(4 * lost)
    expect(cr.events.some((e) => e.type === 'xp' && e.reason === 'losses' && e.amount === 4 * lost)).toBe(true)
    // defeating a commander
    const d = arena()
    unit(d, 'rowan').x = 5; unit(d, 'rowan').y = 5
    unit(d, 'brack').x = 6; unit(d, 'brack').y = 5; unit(d, 'brack').strength = 2
    d.forced = [1, 1]
    const dr = ok(d, { type: 'attack', unitId: 'rowan', targetId: 'brack' })
    expect(unit(dr.state, 'rowan').xp).toBe(4 * 2 + 40)
    expect(dr.state.result).toEqual({ winner: 'player', reason: 'bossDefeated' })
    // spells earn xp too; enemies earn none
    const e = arena()
    addCmd(e, 'sergeant-1', 'sergeant', 'enemy', 5, 5)
    addTroop(e, 'p1', 'blade', 'player', 'rowan', 6, 5)
    e.phase = 'enemy'
    const er = ok(e, { type: 'attack', unitId: 'sergeant-1', targetId: 'p1' })
    expect(unit(er.state, 'sergeant-1').xp).toBe(0)
    expect(er.events.some((x) => x.type === 'xp' && x.unitId === 'sergeant-1')).toBe(false)
  })

  it('XP-2 level up at perLevel (100) x current level, surplus carries; +2 at +1 df per level above 1; mages +1 max mp', () => {
    const s = arena()
    unit(s, 'rowan').xp = 95
    unit(s, 'rowan').x = 5; unit(s, 'rowan').y = 5
    addTroop(s, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    s.forced = [1, 1]
    const r = ok(s, { type: 'attack', unitId: 'rowan', targetId: 'e1' })
    const lv = r.events.find((e) => e.type === 'levelUp')!
    expect(lv.type === 'levelUp' && lv.level).toBe(2)
    expect(unit(r.state, 'rowan').level).toBe(2)
    const gained = r.events.find((e) => e.type === 'xp')!
    expect(unit(r.state, 'rowan').xp).toBe(95 + (gained.type === 'xp' ? gained.amount : 0) - 100)
    expect(query.unitCard(r.state, 'rowan')!.at).toBe(27 + 2 + 0) // no aura on commanders; +2 for level 2
    expect(query.unitCard(r.state, 'rowan')!.xpToNext).toBe(200 - unit(r.state, 'rowan').xp)
    const m = arena()
    const mir = addCmd(m, 'mirelle', 'mirelle', 'player', 5, 5)
    mir.xp = 99
    addTroop(m, 'e1', 'blade', 'enemy', 'brack', 5, 8)
    m.forced = [0]
    const mr = ok(m, { type: 'cast', unitId: 'mirelle', spellId: 'firebolt', targetId: 'e1' })
    expect(unit(mr.state, 'mirelle')).toMatchObject({ level: 2, maxMp: 7 })
    // a 10th level is the cap
    const cap = arena()
    unit(cap, 'rowan').level = 10; unit(cap, 'rowan').xp = 999
    unit(cap, 'rowan').x = 5; unit(cap, 'rowan').y = 5
    addTroop(cap, 'e1', 'blade', 'enemy', 'brack', 6, 5)
    expect(unit(ok(cap, { type: 'attack', unitId: 'rowan', targetId: 'e1' }).state, 'rowan').level).toBe(10)
  })

  it('XP-3 player commanders\' level and xp persist (state.heroes, battleResult); enemy commanders keep their preset level', () => {
    const s = arena()
    unit(s, 'rowan').x = 5; unit(s, 'rowan').y = 5
    unit(s, 'brack').x = 6; unit(s, 'brack').y = 5; unit(s, 'brack').strength = 1
    s.forced = [1, 1]
    const r = ok(s, { type: 'attack', unitId: 'rowan', targetId: 'brack' })
    expect(r.state.heroes.rowan).toEqual({ level: unit(r.state, 'rowan').level, xp: unit(r.state, 'rowan').xp })
    expect(query.battleResult(r.state)!.heroes.rowan!.xp).toBe(4 + 40)
    expect(unit(arena(), 'brack').level).toBe(1)
  })
})
