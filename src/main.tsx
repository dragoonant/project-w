import { createRoot } from 'react-dom/client'
import { Suspense, lazy } from 'react'
import './ui/base.css'
import './ui/theme.css'
import { loadManifest } from './assets/manifest'
import { useSettings } from './ui/settings'
import { App } from './app/App'

// Rule 24 fallback: no text selection or context menu except where someone types.
const editable = (t: EventTarget | null): boolean => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
document.addEventListener('selectstart', (e) => { if (!editable(e.target)) e.preventDefault() })
document.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault() })

const q = new URLSearchParams(location.search)
const anim = q.get('anim')
if (anim === 'instant' || anim === 'fast' || anim === 'normal') useSettings.getState().setAnimSpeed(anim)

// `?battle=<stageId>` opens the battle agent's dev page; anything else is the game.
const devBattles = import.meta.glob('./battle/DevBattle.tsx') as Record<string, () => Promise<Record<string, unknown>>>
const devLoader = devBattles['./battle/DevBattle.tsx']

async function start(): Promise<void> {
  await loadManifest()
  const root = createRoot(document.getElementById('root') as HTMLElement)
  if ((q.has('battle') || q.has('clashdemo')) && devLoader) {
    const Dev = lazy(async () => {
      const m = await devLoader()
      return { default: (m.default ?? m.DevBattle) as () => React.JSX.Element }
    })
    root.render(<Suspense fallback={null}><Dev /></Suspense>)
    return
  }
  if (q.has('e2e')) (await import('./app/debug')).installDebug()
  root.render(<App />)
}
void start()
