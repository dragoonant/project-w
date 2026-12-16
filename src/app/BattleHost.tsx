// The loading step (rule 26: models load before the board is shown) and the battle screen.
import { Suspense, lazy, useEffect, useState } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { useApp } from './store'
import './app.css'

const Battle = lazy(() => import('../battle').then((m) => ({ default: m.BattleScreen })))

export function BattleHost(): JSX.Element {
  const setup = useApp((s) => s.setup)
  const resume = useApp((s) => s.resume)
  const key = useApp((s) => s.battleKey)
  const autosave = useApp((s) => s.autosave)
  const finish = useApp((s) => s.finishBattle)
  const toTitle = useApp((s) => s.toTitle)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setReady(false); setProgress(null); setFailed(null)
    if (!setup) return
    import('../battle')
      .then((m) => m.preloadBattleAssets(setup.stageId, (done, total) => { if (live) setProgress({ done, total }) }))
      .then(() => { if (live) setReady(true) })
      .catch((e: unknown) => { if (live) { setFailed(String(e)); setReady(true) } })
    return () => { live = false }
  }, [setup, key])

  useEffect(() => { audio.stopVoice() }, [])

  if (!setup) return <div />
  if (!ready) {
    const total = progress?.total ?? 0
    const pct = total ? Math.round(((progress?.done ?? 0) / total) * 100) : 0
    return (
      <div className="pw-loading" data-testid="loading">
        <div className="pw-panel pw-loading-card">
          <span className="pw-lantern" aria-hidden="true" />
          <h2 className="pw-title">Lighting the lanterns</h2>
          <p data-testid="loading-text">Loading models {progress?.done ?? 0}/{total}</p>
          <div className="pw-xp-bar"><div className="pw-xp-fill" style={{ width: `${pct}%` }} /></div>
        </div>
      </div>
    )
  }
  return (
    <Suspense fallback={<div className="pw-loading" data-testid="loading"><div className="pw-panel pw-loading-card"><p>Opening the board...</p></div></div>}>
      {failed && <div className="pw-notice warn pw-battle-warn">Some models did not load ({failed}); stand-ins are used.</div>}
      <Battle key={key} setup={setup} {...(resume ? { resume } : {})} onAutosave={autosave} onFinish={finish} onQuitToTitle={toTitle} />
    </Suspense>
  )
}
