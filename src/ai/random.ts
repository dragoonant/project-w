// A random-legal player for benches and fuzzing (AI-4). `rnd` is any float source in [0,1); it is not the engine RNG.
import { legalActions } from '../engine/legal'
import type { Action, State } from '../engine/types'

export function randomAction(s: State, rnd: () => number): Action {
  const legal = legalActions(s)
  return legal[Math.floor(rnd() * legal.length)] as Action
}
