// Stub: replaced by the full dialogue box.
import type { JSX } from 'react'

export function DialogueOverlay(p: { scriptId: string; onDone(): void }): JSX.Element {
  void p.scriptId
  queueMicrotask(p.onDone)
  return <></>
}
