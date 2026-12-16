// The dialogue for an engine `script` event, drawn over the battle with a dimmed backdrop.
// Calls onDone at once when the id has no lines. `?dialogue=skip` (or any `?bot=`) skips it for tests.
import { useEffect, useRef } from 'react'
import type { JSX } from 'react'
import { DialogueBox } from './DialogueBox'
import { getBattleLines } from './script'

function skipAll(): boolean {
  if (typeof location === 'undefined') return false
  const q = new URLSearchParams(location.search)
  return q.get('dialogue') === 'skip' || q.has('bot')
}

export function DialogueOverlay(p: { scriptId: string; onDone(): void }): JSX.Element {
  const lines = getBattleLines(p.scriptId)
  const skip = !lines || lines.length === 0 || skipAll()
  const done = useRef(false)
  const doneOnce = (): void => { if (!done.current) { done.current = true; p.onDone() } }
  useEffect(() => { if (skip) doneOnce() }, [skip]) // eslint-disable-line react-hooks/exhaustive-deps
  if (skip || !lines) return <></>
  return (
    <div className="pw-overlay" data-testid="dialogue-overlay" data-script={p.scriptId}>
      <DialogueBox lines={lines} onDone={doneOnce} />
    </div>
  )
}
