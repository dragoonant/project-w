import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { assetUrl, getManifest } from '../assets/manifest'
import { SettingsPanel } from '../ui/SettingsPanel'
import { timeAgo } from './storage'
import { useApp } from './store'
import './app.css'

export function Lanterns(): JSX.Element {
  return <div className="pw-embers" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 1.7) % 9}s`, animationDuration: `${9 + (i % 5) * 2}s` }} />)}</div>
}

export function TitleScreen(): JSX.Element {
  const s = useApp()
  const [panel, setPanel] = useState<null | 'settings' | 'credits' | 'confirm'>(null)
  const [broken, setBroken] = useState(false)
  useEffect(() => { s.refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const bg = getManifest().scenes.title
  const info = s.saveInfo
  const hasSave = info.status !== 'none'
  const click = (fn: () => void) => () => { audio.sfx('ui-click'); fn() }
  const startNew = (): void => { audio.sfx('ui-confirm'); s.newGame() }

  return (
    <div className="pw-title-screen" data-testid="title">
      {bg && !broken
        ? <div className="pw-title-bg" style={{ backgroundImage: `url(${assetUrl(bg)})` }}><img src={assetUrl(bg)} alt="" style={{ display: 'none' }} onError={() => setBroken(true)} /></div>
        : <div className="pw-title-bg fallback" />}
      <div className="pw-title-shade" />
      <Lanterns />
      <div className="pw-title-body">
        <div className="pw-wordmark">
          <div className="pw-wordmark-row"><span className="pw-lantern" aria-hidden="true" /><h1 className="pw-title pw-wordmark-text" data-testid="wordmark">Project W</h1><span className="pw-lantern" aria-hidden="true" /></div>
          <div className="pw-subtitle">working title</div>
          <div className="pw-tagline">A tale of lanterns, commanders and the troops that follow them</div>
        </div>

        <div className="pw-menu">
          {s.storageRefused && <div className="pw-notice warn" data-testid="storage-notice">This browser is refusing to store saves, so your progress will be lost when you close the page.</div>}
          {info.status === 'bad' && (
            <div className="pw-notice bad" data-testid="bad-save">
              <b>Your saved game cannot be opened:</b> {info.reason}.
              <div><button className="pw-btn small" data-testid="discard-save" onClick={click(() => s.discardSave())}>Discard the broken save</button></div>
            </div>
          )}
          {info.status === 'ok' && (
            <button className="pw-btn primary pw-menu-continue" data-testid="continue" onClick={() => { audio.sfx('ui-confirm'); s.continueGame() }}>
              <span>Continue</span>
              <small data-testid="continue-desc">{info.line}{info.savedAt ? `, ${timeAgo(info.savedAt)}` : ''}</small>
            </button>
          )}
          <button className={`pw-btn ${info.status === 'ok' ? '' : 'primary'}`} data-testid="new-game" onClick={() => (hasSave ? (audio.sfx('ui-click'), setPanel('confirm')) : startNew())}>New game</button>
          <button className="pw-btn" data-testid="settings-btn" onClick={click(() => setPanel('settings'))}>Settings</button>
          <button className="pw-btn" data-testid="credits-btn" onClick={click(() => setPanel('credits'))}>Credits</button>
          {s.cleared && <div className="pw-cleared" data-testid="cleared">Campaign cleared. The lanterns are lit.</div>}
        </div>
        <div className="pw-foot">an original game by evilgouki</div>
      </div>

      {panel && (
        <div className="pw-modal" onClick={() => setPanel(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            {panel === 'settings' && <SettingsPanel onClose={() => setPanel(null)} />}
            {panel === 'credits' && <CreditsCard onClose={() => setPanel(null)} />}
            {panel === 'confirm' && (
              <div className="pw-panel pw-confirm" data-testid="confirm-new">
                <h2 className="pw-title">Start a new game?</h2>
                <p>{info.status === 'ok' ? <>Your saved game ({info.line}) will be replaced.</> : <>The unreadable save will be replaced.</>}</p>
                <div className="pw-row">
                  <button className="pw-btn" data-testid="confirm-cancel" onClick={click(() => setPanel(null))}>Keep my save</button>
                  <button className="pw-btn primary" data-testid="confirm-yes" onClick={() => { setPanel(null); startNew() }}>Start over</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function CreditsCard(p: { onClose(): void }): JSX.Element {
  return (
    <div className="pw-panel pw-credits-card" data-testid="credits-card">
      <h2 className="pw-title">Credits</h2>
      <p><b>Project W</b> (working title), an original game by <b>evilgouki</b>.</p>
      <p>Story, characters, rules, art and audio are original. Art and audio were generated locally for this game.</p>
      <p className="pw-fine">A spiritual successor in genre only to 16-bit commander-and-troops strategy games. It uses no names, characters, story, maps, music, art or interface from any of them.</p>
      <div className="pw-row"><button className="pw-btn primary" onClick={() => { audio.sfx('ui-cancel'); p.onClose() }}>Close</button></div>
    </div>
  )
}
