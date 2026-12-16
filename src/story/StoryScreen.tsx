// A full-screen illustrated story scene (prologue, before/after each stage, epilogue).
import { useState } from 'react'
import type { JSX } from 'react'
import { assetUrl, getManifest } from '../assets/manifest'
import { DialogueBox } from './DialogueBox'
import { getScene } from './script'
import './story.css'

export function StoryScreen(p: { sceneId: string; onDone(): void }): JSX.Element {
  const scene = getScene(p.sceneId)
  const [bg, setBg] = useState(scene?.bg ?? '')
  const [broken, setBroken] = useState<Record<string, boolean>>({})
  const path = getManifest().scenes[bg]
  const ok = path && !broken[bg]
  if (!scene) return <div className="pw-story"><div className="pw-panel" style={{ margin: 40, padding: 20 }}>Scene "{p.sceneId}" is missing. <button className="pw-btn" onClick={p.onDone}>Continue</button></div></div>
  return (
    <div className="pw-story" data-testid="story" data-scene={p.sceneId}>
      {ok
        ? <div className="pw-story-bg" style={{ backgroundImage: `url(${assetUrl(path)})` }}><img src={assetUrl(path)} alt="" style={{ display: 'none' }} onError={() => setBroken((b) => ({ ...b, [bg]: true }))} /></div>
        : <div className="pw-story-bg fallback" />}
      <div className="pw-story-shade" />
      <DialogueBox lines={scene.lines} onDone={p.onDone} onLine={(_i, l) => { if (l.bg) setBg(l.bg) }} />
    </div>
  )
}
