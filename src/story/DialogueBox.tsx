// The parchment dialogue box: portrait, name plate, typewriter text, tap/Space/Enter to complete then advance,
// voice playback per line, Skip (asks once) and a backlog. Used by the story screen and drawn over the battle.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { Portrait } from '../ui/Portrait'
import { useSettings } from '../ui/settings'
import { speakerName } from './script'
import type { StoryLine } from './script'
import './story.css'

export interface DialogueBoxProps {
  lines: StoryLine[]
  onDone(): void
  /** Called with the line index being shown (the story screen swaps backgrounds per line). */
  onLine?(index: number, line: StoryLine): void
  skipLabel?: string
}

const blurFocus = (): void => { const a = document.activeElement; if (a instanceof HTMLElement) a.blur() }

export function DialogueBox({ lines, onDone, onLine, skipLabel = 'Skip' }: DialogueBoxProps): JSX.Element {
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(0)
  const [confirmSkip, setConfirmSkip] = useState(false)
  const [backlog, setBacklog] = useState(false)
  const anim = useSettings((s) => s.animSpeed)
  const line = lines[Math.min(index, lines.length - 1)] as StoryLine
  const len = line.text.length
  const finished = useRef(false)
  // The running typewriter frame, so a tap can stop it: otherwise its next frame overwrites the completed line.
  const typing = useRef(0)

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    audio.stopVoice()
    onDone()
  }, [onDone])

  // Typewriter.
  useEffect(() => {
    if (anim === 'instant') { setShown(len); return }
    const cps = anim === 'fast' ? 140 : 58
    const t0 = performance.now()
    setShown(0)
    const tick = (t: number): void => {
      const n = Math.min(len, Math.floor(((t - t0) / 1000) * cps))
      setShown(n)
      typing.current = n < len ? requestAnimationFrame(tick) : 0
    }
    typing.current = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(typing.current); typing.current = 0 }
  }, [index, len, anim])

  // Voice and background per line.
  useEffect(() => {
    onLine?.(index, line)
    if (line.voice) void audio.voice(line.voice)
    else audio.stopVoice()
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => audio.stopVoice(), [])

  const advance = useCallback(() => {
    if (confirmSkip || backlog) return
    if (shown < len) { cancelAnimationFrame(typing.current); typing.current = 0; setShown(len); return }
    audio.sfx('page-turn')
    if (index + 1 >= lines.length) finish()
    else setIndex(index + 1)
  }, [confirmSkip, backlog, shown, len, index, lines.length, finish])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { setBacklog(false); setConfirmSkip(false); blurFocus(); return }
      if (e.key !== ' ' && e.key !== 'Enter') return
      const a = document.activeElement
      if (a && a.tagName === 'BUTTON') return
      e.preventDefault()
      advance()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance])

  const narrator = line.speaker === 'narrator'
  const stop = (e: { stopPropagation(): void }): void => e.stopPropagation()

  return (
    <div className="pw-dlg-layer" onClick={advance} data-testid="dialogue">
      <div className="pw-dlg-top" onClick={stop}>
        <button className="pw-btn ghost small" data-testid="backlog-btn" onClick={() => { audio.sfx('ui-click'); setBacklog(true) }}>Backlog</button>
        <button className="pw-btn ghost small" data-testid="skip-btn" onClick={() => { audio.sfx('ui-click'); setConfirmSkip(true) }}>{skipLabel}</button>
      </div>

      <div className={`pw-dlg ${narrator ? 'narrator' : ''}`}>
        {!narrator && (
          <div className="pw-dlg-portrait"><Portrait id={line.speaker} name={speakerName(line.speaker)} mood={line.mood} size={132} /></div>
        )}
        <div className="pw-panel pw-dlg-box">
          {!narrator && <div className="pw-dlg-name" data-testid="dialogue-name">{speakerName(line.speaker)}</div>}
          <p className="pw-dlg-text" data-testid="dialogue-text" data-complete={shown >= len ? '1' : '0'}>
            <span>{line.text.slice(0, shown)}</span><span className="pw-dlg-rest">{line.text.slice(shown)}</span>
          </p>
          <div className="pw-dlg-hint" aria-hidden="true">{shown >= len ? (index + 1 >= lines.length ? 'tap to finish' : 'tap to continue') : '\u00a0'}<span className="pw-dlg-count">{index + 1}/{lines.length}</span></div>
        </div>
      </div>

      {confirmSkip && (
        <div className="pw-dlg-modal" onClick={stop}>
          <div className="pw-panel pw-dlg-confirm" role="dialog" aria-label="Skip scene">
            <h3 className="pw-title">Skip this scene?</h3>
            <p>You can read it again later from the backlog of the next scene, but this one will not repeat.</p>
            <div className="pw-row">
              <button className="pw-btn" data-testid="skip-cancel" onClick={() => { audio.sfx('ui-cancel'); setConfirmSkip(false); blurFocus() }}>Keep reading</button>
              <button className="pw-btn primary" data-testid="skip-confirm" onClick={() => { audio.sfx('ui-confirm'); finish() }}>Skip it</button>
            </div>
          </div>
        </div>
      )}

      {backlog && (
        <div className="pw-dlg-modal" onClick={(e) => { stop(e); setBacklog(false); blurFocus() }}>
          <div className="pw-panel pw-dlg-backlog" role="dialog" aria-label="Backlog" onClick={stop} data-testid="backlog">
            <h3 className="pw-title">Backlog</h3>
            <div className="pw-dlg-backlog-list">
              {lines.slice(0, index + 1).map((l, i) => (
                <p key={i}><b>{l.speaker === 'narrator' ? '' : speakerName(l.speaker) + ': '}</b>{l.text}</p>
              ))}
            </div>
            <div className="pw-row"><button className="pw-btn" onClick={() => { audio.sfx('ui-click'); setBacklog(false); blurFocus() }}>Close</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
