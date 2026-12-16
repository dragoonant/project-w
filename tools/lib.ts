// Shared helpers for sim, fuzz and bench.
import { STAGES, createGame, step } from '../src/engine'
import type { Action, GameSetup, Roster, State, TroopType } from '../src/engine'
import { TROOPS } from '../src/engine/data'
import { seedRng, sfc32Next } from '../src/engine/rng'

export const STAGE_IDS = ['s1-fennick-ford', 's2-thornwood', 's3-harrowmere']

export function flag(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? Number(process.argv[i + 1]) : def
}
export function sflag(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? (process.argv[i + 1] ?? null) : null
}

/** A small deterministic float source for tools (not the engine RNG). */
export function makeRnd(seed: number): () => number {
  const st = seedRng(seed)
  return () => sfc32Next(st)
}

export function rosterFor(stageId: string, level: number, troops?: Record<string, (TroopType | null)[]>): Roster {
  const st = STAGES[stageId]!
  const heroes: Roster['heroes'] = {}
  for (const h of st.player.heroes) heroes[h.id] = { level, xp: 0 }
  return { heroes, troops: troops ?? JSON.parse(JSON.stringify(st.recommendedLoadout)) as Roster['troops'] }
}

export function randomLoadout(stageId: string, rnd: () => number): Record<string, (TroopType | null)[]> {
  const st = STAGES[stageId]!
  const types = Object.keys(TROOPS) as TroopType[]
  const out: Record<string, (TroopType | null)[]> = {}
  for (const h of st.player.heroes) out[h.id] = Array.from({ length: h.troopTiles.length }, () => (rnd() < 0.2 ? null : (types[Math.floor(rnd() * types.length)] as TroopType)))
  return out
}

/** `--tune ai.risk=0.05,ai.approach=0.5`: tuning overrides for sweeps (applied to the new game's state only). */
export function tuneOverrides(): Record<string, number> {
  const raw = sflag('tune')
  const out: Record<string, number> = {}
  if (raw) for (const kv of raw.split(',')) { const [k, v] = kv.split('='); if (k && v !== undefined) out[k] = Number(v) }
  return out
}

export type Policy = (s: State) => Action

export interface GameOutcome { state: State; steps: number; failure: string | null }

/** Plays one game with the given policies; `check` may return an error string after each accepted step. */
export function play(
  setup: GameSetup, policies: { player: Policy; enemy: Policy }, maxSteps: number,
  check?: (before: State, action: Action, after: State, n: number) => string | null,
): GameOutcome {
  let s = createGame(setup)
  const ov = tuneOverrides()
  if (Object.keys(ov).length) s = { ...s, tuning: { ...s.tuning, ...ov } }
  let n = 0
  while (!s.result) {
    if (n >= maxSteps) return { state: s, steps: n, failure: `stall: no result after ${maxSteps} steps` }
    const a = policies[s.phase](s)
    const r = step(s, a)
    if (!r.ok) return { state: s, steps: n, failure: `policy action rejected: ${JSON.stringify(a)}: ${r.reason}` }
    n++
    if (check) {
      const bad = check(s, a, r.state, n)
      if (bad) return { state: r.state, steps: n, failure: bad }
    }
    s = r.state
  }
  return { state: s, steps: n, failure: null }
}
