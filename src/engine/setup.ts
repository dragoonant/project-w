// ARCH-1: createGame.
import { flattenTuning, stageData } from './data'
import { type Ctx } from './core'
import { startPhase } from './phase'
import { seedRng } from './rng'
import { makeCommander, makeEnemyGroup, makeTroop, placeUnits } from './spawn'
import type { GameEvent, GameSetup, State, Unit } from './types'

export function createGameWithEvents(setup: GameSetup): { state: State; events: GameEvent[] } {
  const stage = stageData(setup.stageId)
  const s: State = {
    v: 1, stageId: stage.id, seed: setup.seed, turn: 1, phase: 'player', rng: seedRng(setup.seed), forced: [],
    tuning: flattenTuning(),
    map: { w: stage.size.w, h: stage.size.h, rows: [...stage.rows], legend: { ...stage.legend } },
    units: [], reserves: [], fired: [], heroes: {}, bossId: stage.boss, turnLimit: stage.turnLimit, result: null, seq: 0,
    setup: JSON.parse(JSON.stringify(setup)) as GameSetup, log: [],
  }
  for (const h of stage.player.heroes) {
    const prog = setup.roster.heroes[h.id]
    if (!prog) continue
    const cmd = makeCommander(s, h.id, h.id, 'player', prog.level, prog.xp, h.tile, null)
    const group: Unit[] = [cmd]
    const slots = setup.roster.troops[h.id] ?? []
    slots.forEach((type, i) => {
      const tile = h.troopTiles[i]
      if (type && tile) group.push(makeTroop(s, `${h.id}-t${i}`, type, 'player', h.id, tile))
    })
    s.heroes[h.id] = { level: prog.level, xp: prog.xp }
    if (h.reserve) s.reserves.push(...group)
    else placeUnits(s, group)
  }
  for (const e of stage.enemies) placeUnits(s, makeEnemyGroup(s, e, 't'))
  const ctx: Ctx = { s, events: [] }
  startPhase(ctx)
  return { state: s, events: ctx.events }
}

export function createGame(setup: GameSetup): State { return createGameWithEvents(setup).state }
