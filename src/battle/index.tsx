import type React from 'react'
import { useEffect, useMemo, useState } from 'react'
import { legalActions, STAGES } from '../engine'
import { sensibleBot } from '../ai'
import type { Action, GameSetup, Side } from '../engine'
import type { BattleSave, BattleResult } from './types'
import { Scene, viewApi } from './Scene'
import { Hud } from './Hud'
import { ClashStage, clashApi } from './clash/ClashStage'
import { preloadSlugs, stageSlugs } from './assets'
import { setAnimOverride } from './deps'
import { timeScale, addFx } from './vis'
import { autoplay, setBot, startBattle, stopBattle, submit, tapTile, useBattle } from './game'
import './battle.css'
export type { BattleSave, BattleResult } from './types'

export interface BattleScreenProps {
  setup: GameSetup
  resume?: BattleSave
  onAutosave(b: BattleSave): void
  onFinish(result: BattleResult): void
  onQuitToTitle(): void
}

/** Load every figure the stage can show (rule 26). Resolves when all are in (a failed one falls back to its stand-in). */
export function preloadBattleAssets(stageId: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  return preloadSlugs(stageSlugs(stageId), onProgress)
}

declare global { interface Window { __pw?: Record<string, unknown> } }

function botFromUrl(): 'sensible' | 'random' | null {
  const b = new URLSearchParams(location.search).get('bot')
  return b === 'sensible' || b === 'random' ? b : null
}

export function BattleScreen(props: BattleScreenProps): React.JSX.Element {
  const { setup, resume } = props
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const ready = useBattle((s) => s.ready)
  const map = useBattle((s) => s.map)
  const stageId = resume?.setup.stageId ?? setup.stageId

  // rule 24 fallbacks
  useEffect(() => {
    const stop = (e: Event): void => { const t = e.target as HTMLElement | null; if (t && /^(input|textarea|select)$/i.test(t.tagName || '')) return; e.preventDefault() }
    document.addEventListener('selectstart', stop)
    document.addEventListener('contextmenu', stop)
    return () => { document.removeEventListener('selectstart', stop); document.removeEventListener('contextmenu', stop) }
  }, [])

  useEffect(() => {
    let live = true
    void preloadBattleAssets(stageId, (done, total) => { if (live) setProgress({ done, total }) }).then(() => { if (live) setLoaded(true) })
    return () => { live = false }
  }, [stageId])

  useEffect(() => {
    if (!loaded) return
    const bot = botFromUrl()
    void startBattle({ setup: resume?.setup ?? setup, resume, onAutosave: props.onAutosave, onFinish: props.onFinish, bot })
    const pw = {
      getState: () => useBattle.getState().state,
      getShown: () => useBattle.getState().shown,
      store: useBattle,
      dispatch: (a: Action) => submit(a),
      legal: () => legalActions(useBattle.getState().state),
      autoplay: (side?: Side) => { void side; return autoplay('sensible') },
      fx: (f: Parameters<typeof addFx>[0], ms: number) => addFx(f, ms),
      slow: (n: number) => { timeScale.v = n },
      speed: (v: 'normal' | 'fast' | 'instant' | null) => setAnimOverride(v),
      hint: () => sensibleBot(useBattle.getState().state),
      setBot,
      tapTile,
      view: viewApi,
      ready: () => useBattle.getState().ready && !useBattle.getState().presenting,
      clash: clashApi,
    }
    window.__pw = pw
    return () => { stopBattle(); if (window.__pw === pw) delete window.__pw }
    // the battle starts once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  const focus = useMemo(() => {
    const first = STAGES[stageId]?.player.heroes[0]
    return first ? { x: first.tile.x, y: first.tile.y } : null
  }, [stageId])

  return (
    <div className="bt-root" data-testid="battle-root">
      {ready && map && <Scene map={map} focus={focus} />}
      <div className="bt-vignette" />
      {!loaded || !ready ? (
        <div className="bt-loading" data-testid="battle-loading">{progress && !loaded ? `Loading models ${progress.done}/${progress.total}` : 'Setting the board...'}</div>
      ) : (
        <Hud onQuit={() => { stopBattle(); props.onQuitToTitle() }} />
      )}
      {ready && <ClashStage />}
    </div>
  )
}
