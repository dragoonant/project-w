// Music / SFX / voice volume and animation speed. Reachable from the title and from the battle menu.
import type { JSX } from 'react'
import { audio } from '../audio'
import { useSettings } from './settings'
import type { AnimSpeed } from './settings'
import './settings.css'

const SPEEDS: { id: AnimSpeed; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'fast', label: 'Fast' },
  { id: 'instant', label: 'Instant' },
]

function Slider(p: { label: string; value: number; onChange(v: number): void; testid: string; onCommit?(): void }): JSX.Element {
  return (
    <label className="pw-set-row">
      <span className="pw-set-label">{p.label}</span>
      <input type="range" min={0} max={100} step={5} value={Math.round(p.value * 100)} data-testid={p.testid}
        onChange={(e) => p.onChange(Number(e.target.value) / 100)}
        onPointerUp={p.onCommit} onKeyUp={p.onCommit} aria-label={p.label} />
      <span className="pw-set-val">{Math.round(p.value * 100)}</span>
    </label>
  )
}

export function SettingsPanel(p: { onClose?(): void }): JSX.Element {
  const s = useSettings()
  return (
    <div className="pw-panel pw-settings" data-testid="settings">
      <h2 className="pw-title">Settings</h2>
      <Slider label="Music" value={s.musicVol} onChange={s.setMusicVol} testid="vol-music" />
      <Slider label="Sound effects" value={s.sfxVol} onChange={s.setSfxVol} testid="vol-sfx" onCommit={() => audio.sfx('ui-click')} />
      <Slider label="Voices" value={s.voiceVol} onChange={s.setVoiceVol} testid="vol-voice" />
      <div className="pw-set-row">
        <span className="pw-set-label">Animation</span>
        <div className="pw-seg" role="group" aria-label="Animation speed">
          {SPEEDS.map((o) => (
            <button key={o.id} className={`pw-seg-btn ${s.animSpeed === o.id ? 'on' : ''}`} aria-pressed={s.animSpeed === o.id}
              data-testid={`anim-${o.id}`} onClick={() => { audio.sfx('ui-click'); s.setAnimSpeed(o.id) }}>{o.label}</button>
          ))}
        </div>
      </div>
      <div className="pw-set-row">
        <span className="pw-set-label">Battle scenes</span>
        <div className="pw-seg" role="group" aria-label="Battle scenes">
          {([true, false] as const).map((on) => (
            <button key={String(on)} className={`pw-seg-btn ${s.battleScenes === on ? 'on' : ''}`} aria-pressed={s.battleScenes === on}
              data-testid={`scenes-${on ? 'on' : 'off'}`} onClick={() => { audio.sfx('ui-click'); s.setBattleScenes(on) }}>{on ? 'On' : 'Off'}</button>
          ))}
        </div>
      </div>
      {p.onClose && <div className="pw-set-actions"><button className="pw-btn primary" data-testid="settings-close" onClick={() => { audio.sfx('ui-confirm'); p.onClose?.() }}>Done</button></div>}
    </div>
  )
}
