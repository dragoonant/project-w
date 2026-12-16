// Test helpers: a blank arena in a real game state, so tests drive the real step().
import { STAGES, createGame } from '../../src/engine'
import type { Roster, State, TroopType, Unit } from '../../src/engine'
import { makeCommander, makeTroop } from '../../src/engine/spawn'

export const LEGEND = { '.': 'plain', r: 'road', B: 'bridge', f: 'forest', h: 'hill', ':': 'ford', '~': 'river', '#': 'wall', _: 'floor', G: 'gate', c: 'camp', K: 'keep' }

export function rosterFor(stageId: string, level = 1): Roster {
  const st = STAGES[stageId]!
  const heroes: Roster['heroes'] = {}
  for (const h of st.player.heroes) heroes[h.id] = { level, xp: 0 }
  return { heroes, troops: JSON.parse(JSON.stringify(st.recommendedLoadout)) as Roster['troops'] }
}

export function newGame(stageId = 's1-fennick-ford', seed = 1, level = 1): State {
  return createGame({ stageId, seed, roster: rosterFor(stageId, level) })
}

/**
 * A 12x10 plain arena with only Rowan (player, bottom-left) and Brack (enemy boss, top-right) on it, all stage triggers marked as fired.
 * Pass `rows` (10 strings of 12 characters) for a custom map.
 */
export function arena(rows?: string[]): State {
  const s = newGame()
  s.units = []
  s.reserves = []
  s.fired = [...STAGES['s1-fennick-ford']!.triggers.map((t) => t.id)]
  s.map = { w: 12, h: 10, rows: rows ?? Array.from({ length: 10 }, () => '............'), legend: { ...LEGEND } }
  s.units.push(makeCommander(s, 'rowan', 'rowan', 'player', 1, 0, { x: 0, y: 9 }, null))
  s.units.push(makeCommander(s, 'brack', 'brack', 'enemy', 1, 0, { x: 11, y: 0 }, 'advance'))
  s.heroes = { rowan: { level: 1, xp: 0 } }
  s.log = []
  return s
}

export function addCmd(s: State, id: string, defId: string, side: 'player' | 'enemy', x: number, y: number, level = 1): Unit {
  const u = makeCommander(s, id, defId, side, level, 0, { x, y }, side === 'enemy' ? 'advance' : null)
  s.units.push(u)
  if (side === 'player') s.heroes[id] = { level, xp: 0 }
  return u
}

export function addTroop(s: State, id: string, type: TroopType, side: 'player' | 'enemy', leaderId: string, x: number, y: number, elite?: { at: number; df: number }): Unit {
  const u = makeTroop(s, id, type, side, leaderId, { x, y }, elite)
  s.units.push(u)
  return u
}

export const unit = (s: State, id: string): Unit => {
  const u = s.units.find((x) => x.id === id)
  if (!u) throw new Error(`no unit ${id}`)
  return u
}

export const has = (s: State, id: string): boolean => s.units.some((x) => x.id === id)
