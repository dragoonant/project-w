import type React from 'react'
import type { GameSetup } from '../engine'
import type { BattleSave, BattleResult } from './types'
export type { BattleSave, BattleResult } from './types'

export interface BattleScreenProps {
  setup: GameSetup
  resume?: BattleSave
  onAutosave(b: BattleSave): void
  onFinish(result: BattleResult): void
  onQuitToTitle(): void
}

// STUB (M3 in progress): the real board replaces this.
export function BattleScreen(_props: BattleScreenProps): React.JSX.Element {
  return <div>Battle screen loading...</div>
}

export function preloadBattleAssets(_stageId: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  onProgress?.(1, 1)
  return Promise.resolve()
}
