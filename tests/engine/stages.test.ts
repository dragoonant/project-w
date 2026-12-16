import { describe, expect, it } from 'vitest'
import { STAGES, STAGE_ORDER, step, stageData, query } from '../../src/engine'
import type { Action, GameEvent, State } from '../../src/engine'
import { addCmd, addTroop, arena, has, newGame, unit } from './helpers'

function ok(s: State, a: Action): { state: State; events: GameEvent[] } {
  const r = step(s, a)
  if (!r.ok) throw new Error(`rejected ${JSON.stringify(a)}: ${r.reason}`)
  return { state: r.state, events: r.events }
}
const scripts = (e: GameEvent[]): string[] => e.flatMap((x) => (x.type === 'script' ? [x.id] : []))

describe('stages', () => {
  it('STG-1 stage data: size, terrain rows with a legend, start tiles, enemies with level and stance, objectives, triggers, turn limit, reward', () => {
    for (const id of STAGE_ORDER) {
      const st = stageData(id)
      expect(st.rows.length).toBe(st.size.h)
      expect(st.rows.every((r) => r.length === st.size.w)).toBe(true)
      expect(Object.keys(st.legend).length).toBeGreaterThan(5)
      expect(st.player.heroes.every((h) => h.tile && h.troopTiles.length > 0)).toBe(true)
      expect(st.enemies.every((e) => e.level >= 1 && ['advance', 'hold', 'guard'].includes(e.stance))).toBe(true)
      expect(st.triggers.length).toBeGreaterThan(3)
      expect(st.turnLimit).toBeGreaterThan(10)
      expect(typeof st.reward).toBe('number')
      expect(typeof st.objectiveText).toBe('string')
      const s = newGame(id)
      expect(s.map.rows).toEqual(st.rows)
      expect(s.units.filter((u) => u.side === 'enemy' && u.kind === 'commander').length).toBe(st.enemies.length)
      expect(query.objectives(s).length).toBe(3)
    }
  })

  it('STG-2 win when the boss is removed, lose when Rowan is removed or the last enemy phase of the turn limit ends; gameOver carries the result', () => {
    const w = arena()
    unit(w, 'rowan').x = 5; unit(w, 'rowan').y = 5
    unit(w, 'brack').x = 6; unit(w, 'brack').y = 5; unit(w, 'brack').strength = 1
    const win = ok(w, { type: 'attack', unitId: 'rowan', targetId: 'brack' })
    expect(win.state.result).toEqual({ winner: 'player', reason: 'bossDefeated' })
    expect(win.events.find((e) => e.type === 'gameOver')).toMatchObject({ winner: 'player', reason: 'bossDefeated' })
    expect(step(win.state, { type: 'endPhase' }).ok).toBe(false)
    const l = arena()
    unit(l, 'rowan').strength = 1
    addTroop(l, 'e1', 'blade', 'enemy', 'brack', 1, 9)
    l.phase = 'enemy'
    l.forced = [1, 1]
    const lose = ok(l, { type: 'attack', unitId: 'e1', targetId: 'rowan' })
    expect(lose.state.result).toEqual({ winner: 'enemy', reason: 'rowanDefeated' })
    let t = arena()
    t.turn = t.turnLimit
    t = ok(t, { type: 'endPhase' }).state
    expect(t.result).toBeNull() // the player phase of the last turn ended: the enemy still has its phase
    const end = ok(t, { type: 'endPhase' })
    expect(end.state.result).toEqual({ winner: 'enemy', reason: 'turnLimit' })
    expect(end.events.at(-1)).toMatchObject({ type: 'gameOver', winner: 'enemy', reason: 'turnLimit' })
    // both key units falling together is a loss
    const both = arena()
    unit(both, 'rowan').strength = 1; unit(both, 'rowan').x = 5; unit(both, 'rowan').y = 5
    unit(both, 'brack').strength = 1; unit(both, 'brack').x = 6; unit(both, 'brack').y = 5; unit(both, 'brack').at = 60
    both.forced = [1, 1]
    expect(ok(both, { type: 'attack', unitId: 'rowan', targetId: 'brack' }).state.result?.winner).toBe('enemy')
  })

  it('STG-3 triggers fire once on a turn/phase, on a commander defeat, or when a player unit enters a region; script only emits an event; stance and spawn', () => {
    // turn trigger plus a script that changes no rules state
    let s = arena()
    s.fired = []
    s = ok(s, { type: 'endPhase' }).state
    const t2 = ok(s, { type: 'endPhase' })
    expect(scripts(t2.events)).toEqual(['s1-mirelle-arrives'])
    expect(t2.state.fired).toContain('s1-mirelle-arrives')
    // once: it never fires again even if the turn comes round (state.fired is kept)
    const again = ok(ok(t2.state, { type: 'endPhase' }).state, { type: 'endPhase' })
    expect(scripts(again.events)).not.toContain('s1-mirelle-arrives')
    // region
    const r = arena()
    r.fired = r.fired.filter((id) => id !== 's1-crossing')
    addTroop(r, 'p1', 'blade', 'player', 'rowan', 8, 5)
    const mv = ok(r, { type: 'move', unitId: 'p1', to: { x: 9, y: 5 } })
    expect(scripts(mv.events)).toEqual(['s1-crossing'])
    expect(scripts(ok(mv.state, { type: 'wait', unitId: 'p1' }).events)).toEqual([])
    // commanderDefeated
    const d = arena()
    d.fired = d.fired.filter((id) => id !== 's1-brack-defeated')
    unit(d, 'rowan').x = 5; unit(d, 'rowan').y = 5
    unit(d, 'brack').x = 6; unit(d, 'brack').y = 5; unit(d, 'brack').strength = 1
    expect(scripts(ok(d, { type: 'attack', unitId: 'rowan', targetId: 'brack' }).events)).toContain('s1-brack-defeated')
    // stance trigger: Sable starts on hold and is told to advance at turn 3 (enemy phase)
    let g = newGame('s2-thornwood')
    expect(unit(g, 'sable').stance).toBe('hold')
    let seen: string[] = []
    for (let i = 0; i < 5; i++) { const e = ok(g, { type: 'endPhase' }); g = e.state; seen = seen.concat(scripts(e.events)) }
    expect(unit(g, 'sable').stance).toBe('advance')
    expect(seen).toContain('s2-sable-rides')
    expect(seen).toContain('s2-osk-advises')
  })

  it('STG-4 reinforcements spawn on the listed tiles, or the nearest free tile if occupied', () => {
    const s = newGame('s3-harrowmere')
    // park a player unit on the listed spawn tile (11,2) and walk Rowan into the court so the spawn trigger fires
    const blocker = addTroop(s, 'blocker', 'blade', 'player', 'rowan', 11, 2)
    void blocker
    unit(s, 'rowan').x = 12; unit(s, 'rowan').y = 6
    const r = ok(s, { type: 'wait', unitId: 'rowan' })
    const spawn = r.events.find((e) => e.type === 'spawn')!
    expect(spawn.type === 'spawn' && spawn.units).toHaveLength(1)
    const u = spawn.type === 'spawn' ? spawn.units[0]! : null
    expect(u && [u.x, u.y]).not.toEqual([11, 2])
    expect(u && Math.abs(u.x - 11) + Math.abs(u.y - 2)).toBe(1)
    expect(has(r.state, u!.id)).toBe(true)
    expect(scripts(r.events)).toEqual(['s3-court-entered', 's3-morrow-descends'])
    expect(unit(r.state, 'morrow').stance).toBe('advance')
    // free tile: spawned exactly where listed
    const f = newGame('s3-harrowmere')
    unit(f, 'rowan').x = 12; unit(f, 'rowan').y = 6
    const fr = ok(f, { type: 'wait', unitId: 'rowan' })
    const fu = fr.events.find((e) => e.type === 'spawn')
    expect(fu?.type === 'spawn' && [fu.units[0]!.x, fu.units[0]!.y]).toEqual([11, 2])
  })

  it('STG-5 the three stages exist with the sizes, forces and goals of GAME-DESIGN section 6', () => {
    expect(STAGE_ORDER).toEqual(['s1-fennick-ford', 's2-thornwood', 's3-harrowmere'])
    expect(STAGES['s1-fennick-ford']!.size).toEqual({ w: 16, h: 12 })
    expect(STAGES['s2-thornwood']!.size).toEqual({ w: 20, h: 14 })
    expect(STAGES['s3-harrowmere']!.size).toEqual({ w: 20, h: 16 })
    const s1 = newGame('s1-fennick-ford')
    expect(s1.bossId).toBe('brack')
    expect(s1.units.filter((u) => u.leaderId === 'brack').length).toBe(4)
    expect(s1.units.filter((u) => u.leaderId === 'sergeant-1').length).toBe(3)
    expect(s1.reserves.some((u) => u.id === 'mirelle')).toBe(true) // arrives on turn 2
    expect(STAGES['s1-fennick-ford']!.reward).toBe(450)
    expect(STAGES['s2-thornwood']!.reward).toBe(600)
    expect([STAGES['s1-fennick-ford']!.turnLimit, STAGES['s2-thornwood']!.turnLimit, STAGES['s3-harrowmere']!.turnLimit]).toEqual([16, 20, 24])
    const s2 = newGame('s2-thornwood')
    expect(s2.bossId).toBe('sable')
    expect(s2.units.filter((u) => u.leaderId === 'sable').every((u) => u.type === 'rider')).toBe(true)
    expect(s2.units.filter((u) => u.id.startsWith('sergeant')).every((u) => u.kind === 'troop' || u.stance === 'hold')).toBe(true)
    const s3 = newGame('s3-harrowmere')
    expect(s3.bossId).toBe('morrow')
    expect(s3.units.filter((u) => u.leaderId === 'morrow').length).toBe(4)
    expect(s3.units.filter((u) => u.leaderId === 'morrow').every((u) => u.elite)).toBe(true)
    expect(unit(s3, 'morrow').stance).toBe('hold')
    expect(addCmd).toBeTypeOf('function')
  })
})
