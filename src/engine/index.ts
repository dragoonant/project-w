// Public surface of the pure rules engine (docs/ENGINE-API.md).
import * as query from './query'
export { createGame, createGameWithEvents } from './setup'
export { step } from './step'
export { legalActions } from './legal'
export { serialize, deserialize, view, replay } from './save'
export { checkInvariants } from './invariants'
export { tn } from './rules'
export { query }
export { TERRAIN, TROOPS, COMMANDERS, SPELLS, STAGES, STAGE_ORDER, stageData } from './data'
export type { TerrainDef, TroopDef, CommanderDef, SpellDef, StageData, EnemyEntry, TriggerDef } from './data'
export { terrainId, terrainDef, unitAt, getUnit, dist } from './grid'
export * from './types'
