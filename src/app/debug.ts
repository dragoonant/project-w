// Test hooks, installed only with `?e2e` in the URL: `window.__pwApp` is the store, `__pwApp.winStage()` finishes the
// current stage headlessly with the sensible bot (a real engine run) and hands the result to the app as if the battle had ended.
import { chooseAction, sensibleBot } from '../ai'
import { createGame, step } from '../engine'
import type { State } from '../engine'
import { makeSetup } from '../campaign'
import { useApp } from './store'

export function installDebug(): void {
  const hook = {
    store: useApp,
    winStage(maxTries = 6): boolean {
      const { campaign, loadout } = useApp.getState()
      if (!campaign) return false
      for (let i = 0; i < maxTries; i++) {
        const made = makeSetup(campaign, loadout, 1000 + i)
        if (!made.ok) return false
        let s: State = createGame(made.setup)
        let guard = 0
        while (!s.result && guard++ < 4000) {
          const a = s.phase === 'player' ? sensibleBot(s) : chooseAction(s, 'enemy')
          const r = step(s, a)
          if (!r.ok) break
          s = r.state
        }
        if (s.result?.winner === 'player') {
          useApp.setState({ setup: made.setup })
          useApp.getState().finishBattle({ winner: 'player', reason: s.result.reason, turn: s.turn, state: s })
          return true
        }
      }
      return false
    },
  }
  ;(window as unknown as { __pwApp: typeof hook }).__pwApp = hook
}
