// A character portrait from the manifest, or a painted colour card with the initial when it is not there (yet).
import { useState } from 'react'
import type { CSSProperties, JSX } from 'react'
import { assetUrl, getManifest } from '../assets/manifest'
import './portrait.css'

const CARD: Record<string, [string, string]> = {
  rowan: ['#3a62b8', '#1b2f6b'], mirelle: ['#e8a23a', '#a8452a'], osk: ['#6f88a8', '#33445e'],
  brack: ['#5f8f4c', '#2c4a26'], sergeant: ['#8f9a4a', '#454c20'], sable: ['#3b4a3c', '#101a14'],
  ysolt: ['#6e8a4a', '#2f4224'], morrow: ['#b4803a', '#5a3a14'], tam: ['#7a86a8', '#3a4468'], lookout: ['#8a7f9c', '#463e5c'],
}

export function Portrait(p: { id: string; name?: string; mood?: string; size?: number; className?: string }): JSX.Element {
  const m = getManifest().portraits
  const path = (p.mood && m[`${p.id}-${p.mood}`]) || m[p.id]
  const [failed, setFailed] = useState<string | null>(null)
  const [c1, c2] = CARD[p.id] ?? ['#6b5a8a', '#2e2552']
  const w = p.size ?? 120
  const style = { '--pw-pw': `${w}px`, '--pw-c1': c1, '--pw-c2': c2 } as CSSProperties
  const initial = (p.name ?? p.id).trim().charAt(0).toUpperCase()
  const show = path && failed !== path
  return (
    <div className={`pw-portrait ${p.className ?? ''}`} style={style} data-portrait={p.id}>
      {show ? <img src={assetUrl(path)} alt="" draggable={false} onError={() => setFailed(path)} /> : <span className="pw-portrait-initial">{initial}</span>}
    </div>
  )
}
