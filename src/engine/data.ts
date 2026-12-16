// Typed access to src/data/*.json. The engine reads rules numbers only from here (via `tn` for tuning).
import tuningJson from '../data/tuning.json'
import terrainJson from '../data/terrain.json'
import unitsJson from '../data/units.json'
import commandersJson from '../data/commanders.json'
import spellsJson from '../data/spells.json'
import s1 from '../data/stages/s1-fennick-ford.json'
import s2 from '../data/stages/s2-thornwood.json'
import s3 from '../data/stages/s3-harrowmere.json'
import type { Pos, Rect, Side, Stance, TroopType, UnitType } from './types'

export interface TerrainDef { name: string; foot: number | null; rider: number | null; defense: number; heals: boolean }
export interface TroopDef { name: string; at: number; df: number; mv: number; range: number; cost: number; skins: { player: string; enemy: string } }
export interface CommanderDef {
  name: string; type: UnitType; at: number; df: number; mv: number; range: number; commandRange: number
  aura: { at: number; df: number }; mp: number; spells: string[]; slots: number; side: Side
}
export type SpellEffect =
  | { kind: 'damage'; base: number; levelDiv: number; roll: number }
  | { kind: 'heal'; amount: number }
  | { kind: 'healTroops'; amount: number }
export interface SpellDef { name: string; cost: number; range: number; target: 'enemy' | 'ally' | 'self'; effect: SpellEffect }

export interface EnemyTroopEntry { type: TroopType; tile: Pos; elite?: { at: number; df: number } }
export interface EnemyEntry {
  id: string
  commander: string
  level: number
  tile: Pos
  stance: Stance
  waypoint?: Pos
  troops: EnemyTroopEntry[]
}
export interface PlayerHeroEntry { id: string; tile: Pos; troopTiles: Pos[]; reserve?: boolean }
export type TriggerWhen = { turn: number; phase: Side } | { commanderDefeated: string } | { playerEntersRegion: Rect }
export type TriggerDo =
  | { spawn: { group: EnemyEntry } }
  | { spawn: { leader: string; troops: EnemyTroopEntry[] } }
  | { script: string }
  | { stance: { commander: string; to: Stance } }
  | { spawnReserve: string }
export interface TriggerDef { id: string; when: TriggerWhen; once: true; do: TriggerDo[] }
export interface StageData {
  id: string
  name: string
  size: { w: number; h: number }
  legend: Record<string, string>
  rows: string[]
  turnLimit: number
  reward: number
  boss: string
  player: { heroes: PlayerHeroEntry[] }
  enemies: EnemyEntry[]
  recommendedLoadout: Record<string, (TroopType | null)[]>
  triggers: TriggerDef[]
  joins: { hero: string; levelOffset: number }[]
  objectiveText: string
  expectedLevel: number
  /** Gold a player is expected to have at this stage; the recommended loadout must fit inside it. */
  budget: number
}

export const TERRAIN = terrainJson as unknown as Record<string, TerrainDef>
export const TROOPS = unitsJson as unknown as Record<TroopType, TroopDef>
export const COMMANDERS = commandersJson as unknown as Record<string, CommanderDef>
export const SPELLS = spellsJson as unknown as Record<string, SpellDef>
export const STAGES = {
  's1-fennick-ford': s1,
  's2-thornwood': s2,
  's3-harrowmere': s3,
} as unknown as Record<string, StageData>
export const STAGE_ORDER = ['s1-fennick-ford', 's2-thornwood', 's3-harrowmere']
export const TUNING_RAW = tuningJson as unknown as Record<string, unknown>

/** tuning.json flattened to dotted keys (`clash.base`). */
export function flattenTuning(): Record<string, number> {
  const out: Record<string, number> = {}
  const walk = (prefix: string, o: unknown): void => {
    if (typeof o === 'number') { out[prefix] = o; return }
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(prefix ? `${prefix}.${k}` : k, v)
  }
  walk('', tuningJson)
  return out
}

export function stageData(id: string): StageData {
  const s = STAGES[id]
  if (!s) throw new Error(`unknown stage ${id}`)
  return s
}
