import type { Side, State, GameSetup } from '../engine'

/** What the save envelope stores for a battle in progress (src/campaign/save.ts `SaveEnvelope.battle`). */
export interface BattleSave { setup: GameSetup; seed: number; log: State['log']; snapshot: State }

/** Handed to `onFinish` after the player dismisses the banner. `state` is the final engine state: feed it to `applyBattleResult(campaign, loadout, state)`. */
export interface BattleResult { winner: Side; reason: NonNullable<State['result']>['reason']; turn: number; state: State }
