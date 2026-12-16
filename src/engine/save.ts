// ARCH-6, ARCH-7: serialize / deserialize / view / replay.
import { createGame } from './setup'
import { step } from './step'
import type { Action, GameSetup, Side, State } from './types'

export function serialize(s: State): string { return JSON.stringify(s) }

export function deserialize(text: string): { ok: true; state: State } | { ok: false; reason: string } {
  try {
    const s = JSON.parse(text) as State
    if (!s || s.v !== 1 || !Array.isArray(s.units) || !s.map || !Array.isArray(s.rng) || !s.tuning) return { ok: false, reason: 'not a Project W battle state' }
    return { ok: true, state: s }
  } catch (e) {
    return { ok: false, reason: `unreadable: ${(e as Error).message}` }
  }
}

/** ARCH-4: no hidden information in this slice, so a side sees the whole state. */
export function view(s: State, _side: Side): State { return s }

/** ARCH-7: seed plus accepted action list replays to the identical state. */
export function replay(setup: GameSetup, log: Action[]): State {
  let s = createGame(setup)
  for (const a of log) {
    const r = step(s, a)
    if (!r.ok) throw new Error(`replay rejected ${JSON.stringify(a)}: ${r.reason}`)
    s = r.state
  }
  return s
}
