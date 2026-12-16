import type { JSX } from 'react'
import { audio } from '../audio'
import { Lanterns } from './TitleScreen'
import { useApp } from './store'
import './app.css'

const ROLL: [string, string][] = [
  ['A game by', 'evilgouki'],
  ['Story and characters', 'original, written for this game'],
  ['Rules, engine and AI', 'a deterministic turn-based engine with a replayable action log'],
  ['Art and audio', 'generated locally for this game'],
  ['Heroes', 'Rowan Hale, Mirelle Sunvane, Osk Brandel'],
  ['The Verdant Host', 'Captain Dolf Brack, Dame Sable Ulric, Thornseer Ysolt, Warden-General Morrow'],
  ['Thanks', 'to everyone who kept a lantern lit'],
]

export function CreditsScreen(): JSX.Element {
  const finish = useApp((s) => s.finishCredits)
  return (
    <div className="pw-credits" data-testid="credits">
      <div className="pw-title-bg fallback" />
      <Lanterns />
      <div className="pw-credits-body">
        <h1 className="pw-title pw-wordmark-text">Project W</h1>
        <div className="pw-subtitle">working title</div>
        {ROLL.map(([k, v]) => <div className="pw-credit-line" key={k}><span>{k}</span><b>{v}</b></div>)}
        <p className="pw-fine">A spiritual successor in genre only to 16-bit commander-and-troops strategy games. It uses no content from any of them.</p>
        <h2 className="pw-title pw-tbc" data-testid="tbc">To be continued</h2>
        <button className="pw-btn primary" data-testid="credits-done" onClick={() => { audio.sfx('ui-confirm'); finish() }}>Return to title</button>
      </div>
    </div>
  )
}
