// Public types of the pure rules engine (spec section 0). State, actions and events are plain JSON.

export type Side = 'player' | 'enemy'
export type TroopType = 'blade' | 'pike' | 'rider' | 'bow'
export type UnitType = TroopType | 'mage'
export type Stance = 'advance' | 'hold' | 'guard'
export type UnitKind = 'commander' | 'troop'

export interface Pos { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

export interface Unit {
  id: string
  side: Side
  kind: UnitKind
  /** Commander id (`rowan`, `sergeant`, ...) or troop type (`blade`, ...). */
  defId: string
  name: string
  /** Art key: `ald-blade`, `thw-pike`, or the commander id. */
  skin: string
  type: UnitType
  /** Base stats (elite troops already include their bonus). */
  at: number
  df: number
  mv: number
  range: number
  /** 0-10; the number of living soldiers (a commander's strength is their stamina). */
  strength: number
  x: number
  y: number
  /** The commander a troop belongs to, else null. */
  leaderId: string | null
  level: number
  xp: number
  mp: number
  maxMp: number
  aura: { at: number; df: number }
  commandRange: number
  spells: string[]
  /** The unit has used its one move this phase. */
  moved: boolean
  /** The unit has used its action (or waited) this phase. */
  done: boolean
  /** Commanders only: AI stance; null for the player's units and for troops. */
  stance: Stance | null
  /** AI: advance toward this tile until within 1 of it, then it is cleared. */
  waypoint: Pos | null
  elite: boolean
}

export interface MapState {
  w: number
  h: number
  /** `h` rows of `w` single-character codes. */
  rows: string[]
  /** Code character -> terrain id (see terrain.json). */
  legend: Record<string, string>
}

export interface HeroProgress { level: number; xp: number }

export interface GameSetup {
  stageId: string
  seed: number
  roster: Roster
}

export interface Roster {
  /** Level and xp of every hero who may take the field (rowan, mirelle, osk). */
  heroes: Record<string, HeroProgress>
  /** Per hero: one entry per troop slot, a troop type or null for an empty slot. */
  troops: Record<string, (TroopType | null)[]>
}

export interface GameResult { winner: Side; reason: 'bossDefeated' | 'rowanDefeated' | 'turnLimit' }

export interface State {
  v: 1
  stageId: string
  seed: number
  turn: number
  /** The side that acts now (TURN-1). */
  phase: Side
  rng: number[]
  /** Test hook: values consumed by rolls before the RNG. Always [] in real play. */
  forced: number[]
  /** Flattened copy of tuning.json taken at createGame; read it with `tn`. */
  tuning: Record<string, number>
  map: MapState
  units: Unit[]
  /** Units waiting to arrive (stage reserves, STG-3 `spawnReserve`). */
  reserves: Unit[]
  /** Ids of triggers that already fired. */
  fired: string[]
  heroes: Record<string, HeroProgress>
  bossId: string
  turnLimit: number
  result: GameResult | null
  /** Event counter; every emitted event carries the next number. */
  seq: number
  setup: GameSetup
  /** The accepted action list (ARCH-7). */
  log: Action[]
}

// ---------------------------------------------------------------- actions (TURN-4)
export type Action =
  | { type: 'move'; unitId: string; to: Pos }
  | { type: 'attack'; unitId: string; targetId: string }
  | { type: 'cast'; unitId: string; spellId: string; targetId: string }
  | { type: 'rally'; unitId: string }
  | { type: 'wait'; unitId: string }
  | { type: 'endPhase' }

export type StepResult =
  | { ok: true; state: State; events: GameEvent[] }
  | { ok: false; reason: string }

// ---------------------------------------------------------------- events (ARCH-8)
export interface EventBase { seq: number }

/** Every term of CLASH-4 for the losses one side inflicts on the other. */
export interface LossBreakdown {
  role: 'attack' | 'counter'
  attackerId: string
  targetId: string
  /** Strength of the inflicting unit before the clash. */
  strengthBefore: number
  distance: number
  at: { base: number; aura: number; level: number; total: number }
  df: { base: number; aura: number; level: number; terrain: number; total: number }
  /** effAt - effDf */
  diff: number
  /** Clamped ratio. */
  ratio: number
  /** Class triangle (and bow) factor. */
  tri: number
  /** 1 for the attacker, clash.counter for the defender. */
  roleFactor: number
  roll: number
  raw: number
  /** Minimum losses for this role (clash.minInitiator for the attacker, 0 for a counter). */
  min: number
  /** Final losses, capped by the target's strength. */
  losses: number
}

export type HealSource = 'commander' | 'site' | 'rally' | 'mend' | 'rallying-cry'
export type RemovedReason = 'slain' | 'rout'

export interface UnitSnapshot { id: string; side: Side; kind: UnitKind; defId: string; skin: string; type: UnitType; x: number; y: number; leaderId: string | null }

export type GameEvent = EventBase & (
  | { type: 'phaseStart'; side: Side; turn: number }
  | { type: 'phaseEnd'; side: Side; turn: number }
  | { type: 'moved'; unitId: string; from: Pos; to: Pos; path: Pos[]; cost: number }
  | { type: 'clash'; attackerId: string; defenderId: string; distance: number; attack: LossBreakdown; counter: LossBreakdown | null;
      attackerStrength: [number, number]; defenderStrength: [number, number] }
  | { type: 'cast'; unitId: string; spellId: string; targetId: string; mpBefore: number; mpAfter: number }
  | { type: 'spellDamage'; sourceId: string; targetId: string; spellId: string; base: number; levelBonus: number; roll: number; losses: number; strength: [number, number] }
  | { type: 'heal'; unitId: string; amount: number; source: HealSource; strength: [number, number]; byId: string | null }
  | { type: 'mpRegen'; unitId: string; amount: number; mp: number }
  | { type: 'rallied'; unitId: string }
  | { type: 'waited'; unitId: string }
  | { type: 'unitRemoved'; unit: UnitSnapshot; reason: RemovedReason; byId: string | null }
  | { type: 'rout'; unitId: string; leaderId: string }
  | { type: 'xp'; unitId: string; amount: number; reason: 'losses' | 'troopLosses' | 'destroySquad' | 'defeatCommander'; total: number; level: number }
  | { type: 'levelUp'; unitId: string; level: number; at: number; df: number; maxMp: number }
  | { type: 'stance'; unitId: string; from: Stance | null; to: Stance; reason: 'wake' | 'trigger' }
  | { type: 'triggerFired'; id: string }
  | { type: 'script'; id: string }
  | { type: 'spawn'; units: Unit[] }
  | { type: 'gameOver'; winner: Side; reason: GameResult['reason'] }
)

// ---------------------------------------------------------------- query results (ARCH-5)
export interface MoveTile { x: number; y: number; cost: number }

export interface ClashPreview {
  attackerId: string
  defenderId: string
  from: Pos
  distance: number
  /** Expected losses (roll = 1): `attack` is what the attacker inflicts on the defender. */
  expected: { inflicted: number; suffered: number }
  /** Min-max over the roll band. */
  band: { inflicted: [number, number]; suffered: [number, number] }
  attack: LossBreakdown
  /** null when the defender cannot counter (CLASH-2). */
  counter: LossBreakdown | null
  /** The attacker's expected losses would wipe out the defender / the attacker. */
  kills: boolean
  dies: boolean
}

export interface CastPreview {
  unitId: string
  spellId: string
  targetId: string
  kind: 'damage' | 'heal' | 'healTroops'
  /** Expected strength change of the target (negative for damage). */
  expected: number
  band: [number, number]
  /** Rallying cry: every troop it reaches. */
  targets: string[]
  mpCost: number
}

export interface StatModifier { label: string; at: number; df: number }

export interface UnitCard {
  unitId: string
  name: string
  side: Side
  kind: UnitKind
  type: UnitType
  skin: string
  strength: number
  level: number
  xp: number
  xpToNext: number
  mp: number
  maxMp: number
  mv: number
  range: number
  commandRange: number
  leaderId: string | null
  spells: string[]
  at: number
  df: number
  /** Every named modifier included in `at` and `df` (base stat first). */
  modifiers: StatModifier[]
  terrain: string
  moved: boolean
  done: boolean
  stance: Stance | null
  inCommand: boolean
}

export interface Objective { id: string; text: string; kind: 'win' | 'lose'; done: boolean; progress?: string }
