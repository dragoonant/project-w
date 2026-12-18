// Battle HUD: objectives and turn, unit card, clash preview, action bar, event feed, banners, coach marks, menu, result. Every number shown is a `query.*` result (rule 8).
import { useEffect, useMemo, useRef, useState } from 'react'
import { SPELLS, TERRAIN, getUnit, legalActions, query, terrainId, unitAt } from '../engine'
import type { Action, ClashPreview, LossBreakdown, Pos, State, UnitCard } from '../engine'
import {
  COACH, advanceCoach, cancelEndPhase, cancelPending, chooseSpell, confirmPending, doRally, doWait, endCoach, finish, nextUnit, requestEndPhase, scriptDone, select, unitsLeft, useBattle, canAct,
} from './game'
import { DialogueOverlay, useSettings, type AnimSpeed } from './deps'

const TYPE_NAME: Record<string, string> = { blade: 'Blades', pike: 'Pikes', rider: 'Riders', bow: 'Archers', mage: 'Mage' }
const REASON: Record<string, string> = { bossDefeated: 'The enemy commander has fallen.', rowanDefeated: 'Rowan has fallen.', turnLimit: 'The turn limit passed.' }
const sign = (n: number): string => (n > 0 ? `+${n}` : String(n))

function Pips({ value, max, kind }: { value: number; max: number; kind: 'hp' | 'mp' }): React.JSX.Element {
  return (
    <span className={`bt-pips ${kind}`} aria-label={`${value} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <i key={i} className={i < value ? 'on' : ''} />)}
    </span>
  )
}

function CardView({ card, state }: { card: UnitCard; state: State }): React.JSX.Element {
  const u = getUnit(state, card.unitId)
  const hero = card.kind === 'commander'
  return (
    <div className={`bt-panel bt-card ${card.side}`}>
      <div className="bt-card-head">
        <b className="bt-name">{card.name}</b>
        <span className="bt-sub">{hero ? `Commander, level ${card.level}` : `${TYPE_NAME[card.type] ?? card.type}${u?.elite ? ' (elite)' : ''}`}</span>
      </div>
      <div className="bt-row"><span>Strength</span><Pips value={card.strength} max={10} kind="hp" /><em>{card.strength}</em></div>
      {card.maxMp > 0 && <div className="bt-row"><span>Magic</span><Pips value={card.mp} max={card.maxMp} kind="mp" /><em>{card.mp}/{card.maxMp}</em></div>}
      <div className="bt-stats">
        <div><span>Attack</span><b>{card.at}</b></div>
        <div><span>Defence</span><b>{card.df}</b></div>
        <div><span>Move</span><b>{card.mv}</b></div>
        <div><span>Range</span><b>{card.range}</b></div>
        {hero && <div><span>Command</span><b>{card.commandRange}</b></div>}
      </div>
      <div className="bt-mods">
        {card.modifiers.map((m, i) => (
          <div key={i}><span>{m.label}</span><span>{m.at !== 0 ? `AT ${i === 0 ? m.at : sign(m.at)}` : ''} {m.df !== 0 ? `DF ${i === 0 ? m.df : sign(m.df)}` : ''}</span></div>
        ))}
      </div>
      <div className="bt-tags">
        <span>{card.terrain}</span>
        {card.kind === 'troop' && card.leaderId && <span className={card.inCommand ? 'good' : 'bad'}>{card.inCommand ? 'In command' : 'Out of command'}</span>}
        {card.stance && <span>{card.stance}</span>}
        {card.side === 'player' && card.done && <span>Acted</span>}
        {hero && card.side === 'player' && <span>XP {card.xp}/{card.xpToNext}</span>}
      </div>
    </div>
  )
}

function breakdown(b: LossBreakdown, who: 'at' | 'df'): string {
  if (who === 'at') return `${b.at.total} = ${b.at.base}${b.at.aura ? ` ${sign(b.at.aura)} aura` : ''}${b.at.level ? ` ${sign(b.at.level)} level` : ''}`
  return `${b.df.total} = ${b.df.base}${b.df.aura ? ` ${sign(b.df.aura)} aura` : ''}${b.df.level ? ` ${sign(b.df.level)} level` : ''}${b.df.terrain ? ` ${sign(b.df.terrain)} terrain` : ''}`
}

function ClashView({ cp, state, actions }: { cp: ClashPreview; state: State; actions: boolean }): React.JSX.Element {
  const a = getUnit(state, cp.attackerId)
  const d = getUnit(state, cp.defenderId)
  const tri = cp.attack.tri
  return (
    <div className="bt-panel bt-preview" data-testid="clash-preview">
      <div className="bt-card-head"><b>{a?.name}</b> attacks <b>{d?.name}</b></div>
      <div className="bt-pv-grid">
        <div className="out"><span>You inflict</span><b>{cp.expected.inflicted}</b><small>{cp.band.inflicted[0]} to {cp.band.inflicted[1]}</small></div>
        <div className="in"><span>You suffer</span><b>{cp.counter ? cp.expected.suffered : 0}</b><small>{cp.counter ? `${cp.band.suffered[0]} to ${cp.band.suffered[1]}` : 'no counter'}</small></div>
      </div>
      <div className="bt-lines">
        <div><span>Attack</span><span>{breakdown(cp.attack, 'at')}</span></div>
        <div><span>Defence</span><span>{breakdown(cp.attack, 'df')}</span></div>
        <div><span>Class triangle</span><span>x{tri}{tri > 1 ? ' advantage' : tri < 1 ? ' disadvantage' : ' even'}</span></div>
        {cp.kills && <div className="good"><span>Expected to destroy the target</span></div>}
        {cp.dies && <div className="bad"><span>Your unit may be destroyed</span></div>}
      </div>
      {actions && (
        <div className="bt-actions-row">
          <button className="bt-btn primary" onClick={confirmPending}>Confirm attack</button>
          <button className="bt-btn" onClick={cancelPending}>Cancel</button>
        </div>
      )}
    </div>
  )
}

function CastView({ state, unitId, spellId, targetId, actions }: { state: State; unitId: string; spellId: string; targetId: string; actions: boolean }): React.JSX.Element | null {
  const cp = query.castPreview(state, unitId, spellId, targetId)
  const sp = SPELLS[spellId]
  const t = getUnit(state, targetId)
  if (!cp || !sp) return null
  return (
    <div className="bt-panel bt-preview" data-testid="cast-preview">
      <div className="bt-card-head"><b>{sp.name}</b>{targetId !== unitId && <> on <b>{t?.name}</b></>}</div>
      <div className="bt-pv-grid">
        <div className={cp.expected < 0 ? 'out' : 'heal'}><span>{cp.kind === 'damage' ? 'Expected losses' : 'Expected recovery'}</span><b>{Math.abs(cp.expected)}</b><small>{Math.abs(cp.band[0])} to {Math.abs(cp.band[1])}</small></div>
        <div className="in"><span>Costs</span><b>{cp.mpCost}</b><small>magic</small></div>
      </div>
      {cp.kind === 'healTroops' && <div className="bt-lines"><div><span>Reaches</span><span>{cp.targets.length} squads</span></div></div>}
      {actions && (
        <div className="bt-actions-row">
          <button className="bt-btn primary" onClick={confirmPending}>Cast {sp.name}</button>
          <button className="bt-btn" onClick={cancelPending}>Cancel</button>
        </div>
      )}
    </div>
  )
}

function Objectives({ state }: { state: State }): React.JSX.Element {
  const obj = query.objectives(state)
  return (
    <div className="bt-panel bt-obj" data-testid="objectives">
      <div className="bt-obj-turn"><b>Turn {state.turn}</b><span>of {state.turnLimit}</span><em className={state.phase}>{state.phase === 'player' ? 'Your phase' : 'Enemy phase'}</em></div>
      {obj.map((o) => (
        <div key={o.id} className={`bt-goal ${o.kind} ${o.done ? 'done' : ''}`}><i>{o.kind === 'win' ? '⚔' : '⚠'}</i><span>{o.text}{o.progress ? ` (${o.progress})` : ''}</span></div>
      ))}
    </div>
  )
}

function Feed(): React.JSX.Element {
  const feed = useBattle((s) => s.feed)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ top: 99999 }) }, [feed.length])
  return <div className="bt-feed" ref={ref} data-testid="feed">{feed.slice(-12).map((l) => <div key={l.id} className={l.side ?? ''}>{l.text}</div>)}</div>
}

function Coach(): React.JSX.Element | null {
  const c = useBattle((s) => s.coach)
  if (c < 0) return null
  return (
    <div className="bt-panel bt-coach" data-testid="coach">
      <div className="bt-coach-step">Tip {c + 1} of {COACH.length}</div>
      <div>{COACH[c]}</div>
      <div className="bt-actions-row">
        <button className="bt-btn" onClick={() => advanceCoach()}>{c + 1 >= COACH.length ? 'Done' : 'Next'}</button>
        <button className="bt-btn ghost" onClick={endCoach}>Skip tips</button>
      </div>
    </div>
  )
}

function Menu({ onQuit }: { onQuit(): void }): React.JSX.Element {
  const [confirm, setConfirm] = useState(false)
  const speed = useSettings((s) => s.animSpeed)
  const scenes = useSettings((s) => s.battleScenes)
  return (
    <div className="bt-modal" role="dialog" aria-label="Battle menu">
      <div className="bt-panel bt-menu">
        <h2>Menu</h2>
        <div className="bt-menu-row"><span>Animation speed</span>
          <div className="bt-seg">{(['normal', 'fast', 'instant'] as AnimSpeed[]).map((v) => <button key={v} className={`bt-btn ${speed === v ? 'primary' : ''}`} onClick={() => useSettings.getState().setAnimSpeed(v)}>{v[0]?.toUpperCase()}{v.slice(1)}</button>)}</div>
        </div>
        <div className="bt-menu-row"><span>Battle scenes</span>
          <div className="bt-seg">{([true, false] as const).map((on) => <button key={String(on)} data-testid={`menu-scenes-${on ? 'on' : 'off'}`} className={`bt-btn ${scenes === on ? 'primary' : ''}`} onClick={() => useSettings.getState().setBattleScenes(on)}>{on ? 'On' : 'Off'}</button>)}</div>
        </div>
        <div className="bt-menu-row"><span>Controls</span><small>Wheel zoom, right-drag turn and tilt, middle-drag pan, left tap picks. Touch: drag pans, pinch zooms and twists.</small></div>
        {!confirm ? (
          <div className="bt-actions-row">
            <button className="bt-btn primary" onClick={() => useBattle.setState({ menuOpen: false })}>Back to battle</button>
            <button className="bt-btn" onClick={() => setConfirm(true)}>Quit to title</button>
          </div>
        ) : (
          <div className="bt-actions-row">
            <span>Your progress in this battle is saved. Quit to title?</span>
            <button className="bt-btn primary" onClick={onQuit}>Quit</button>
            <button className="bt-btn" onClick={() => setConfirm(false)}>Stay</button>
          </div>
        )}
      </div>
    </div>
  )
}

function Result(): React.JSX.Element | null {
  const f = useBattle((s) => s.finished)
  if (!f) return null
  const win = f.winner === 'player'
  const r = query.battleResult(f.state)
  const heroes = Object.entries(r?.heroes ?? {})
  return (
    <div className="bt-modal">
      <div className={`bt-panel bt-result ${win ? 'win' : 'lose'}`} data-testid="result">
        <h1>{win ? 'Victory' : 'Defeat'}</h1>
        <p>{REASON[f.reason] ?? ''} {win ? 'The field is yours.' : 'The company is scattered.'}</p>
        <div className="bt-stats">
          <div><span>Turns</span><b>{f.turn}</b></div>
          <div><span>Squads standing</span><b>{r?.survivingTroops ?? 0}</b></div>
          {heroes.map(([id, h]) => <div key={id}><span>{f.state.units.find((u) => u.id === id)?.name ?? id}</span><b>Lv {h.level}</b></div>)}
        </div>
        <div className="bt-actions-row"><button className="bt-btn primary" onClick={finish}>Continue</button></div>
      </div>
    </div>
  )
}

export function Hud({ onQuit }: { onQuit(): void }): React.JSX.Element {
  const shown = useBattle((s) => s.shown)
  const selected = useBattle((s) => s.selected)
  const hover = useBattle((s) => s.hover)
  const pending = useBattle((s) => s.pending)
  const castSpell = useBattle((s) => s.castSpell)
  const presenting = useBattle((s) => s.presenting)
  const banner = useBattle((s) => s.banner)
  const scriptId = useBattle((s) => s.scriptId)
  const finished = useBattle((s) => s.finished)
  const confirmEnd = useBattle((s) => s.confirmEnd)
  const menuOpen = useBattle((s) => s.menuOpen)
  const ready = useBattle((s) => s.ready)
  const seq = useBattle((s) => s.seq)
  const active = canAct()

  const sel = ready && selected ? getUnit(shown, selected) : undefined
  const hoverUnit = ready && hover ? unitAt(shown, hover.x, hover.y) : undefined
  const cardUnit = hoverUnit ?? sel
  const card = useMemo(() => (ready && cardUnit ? query.unitCard(shown, cardUnit.id) : null), [ready, shown, cardUnit?.id, seq]) // eslint-disable-line react-hooks/exhaustive-deps
  const legal = useMemo<Action[]>(() => (ready && active && sel && sel.side === 'player' && !sel.done ? legalActions(shown).filter((a) => 'unitId' in a && a.unitId === sel.id) : []), [ready, active, shown, sel?.id, seq]) // eslint-disable-line react-hooks/exhaustive-deps
  const canRally = legal.some((a) => a.type === 'rally')
  const canAttack = !!sel && active && !sel.done && query.attackTargets(shown, sel.id).length > 0
  const tile: Pos | null = hover
  const terrain = ready && tile ? TERRAIN[terrainId(shown.map, tile.x, tile.y)] : null

  // the preview: the pending target, else a hovered target of the selected unit
  let preview: React.JSX.Element | null = null
  if (ready && sel && sel.side === 'player' && !sel.done && active) {
    if (pending) {
      if (pending.kind === 'attack') { const cp = query.clashPreview(shown, pending.unitId, pending.targetId); if (cp) preview = <ClashView cp={cp} state={shown} actions /> }
      else preview = <CastView state={shown} unitId={pending.unitId} spellId={pending.spellId as string} targetId={pending.targetId} actions />
    } else if (hoverUnit && hoverUnit.side === 'enemy' && !castSpell && query.attackTargets(shown, sel.id).some((t) => t.targetId === hoverUnit.id)) {
      const cp = query.clashPreview(shown, sel.id, hoverUnit.id)
      if (cp) preview = <ClashView cp={cp} state={shown} actions={false} />
    } else if (hoverUnit && castSpell && query.castTargets(shown, sel.id, castSpell).includes(hoverUnit.id)) {
      preview = <CastView state={shown} unitId={sel.id} spellId={castSpell} targetId={hoverUnit.id} actions={false} />
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.target instanceof HTMLElement && /input|textarea|select/i.test(e.target.tagName)) return
      if (e.key === 'Escape') { if (useBattle.getState().menuOpen) useBattle.setState({ menuOpen: false }); else if (useBattle.getState().pending || useBattle.getState().castSpell) cancelPending(); else select(null) }
      else if (e.key === 'n' || e.key === 'N' || e.key === 'Tab') { e.preventDefault(); nextUnit() }
      else if (e.key === 'Enter') confirmPending()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!ready) return <div className="bt-loading">Setting the board...</div>
  const left = unitsLeft(shown).length
  const spells = sel && sel.side === 'player' && !sel.done ? sel.spells : []
  return (
    <div className="bt-hud" data-presenting={presenting ? '1' : '0'} data-phase={shown.phase}>
      <div className="bt-top">
        <button className="bt-btn menu" onClick={() => useBattle.setState({ menuOpen: true })}>Menu</button>
        <Objectives state={shown} />
      </div>

      {banner && <div className={`bt-banner ${banner.kind}`} data-testid="banner"><b>{banner.text}</b>{banner.sub && <small>{banner.sub}</small>}</div>}
      {!scriptId && <Coach />}

      <div className="bt-right">
        {preview}
        {card && <CardView card={card} state={shown} />}
      </div>

      <div className="bt-bl">
        {terrain && tile && <div className="bt-terrain" data-testid="terrain"><b>{terrain.name}</b> <span>move {terrain.foot ?? 'no'}{terrain.rider !== terrain.foot ? `, riders ${terrain.rider ?? 'no'}` : ''}</span> <span>defence {sign(terrain.defense)}</span>{terrain.heals && <span className="good">heals</span>}</div>}
        <Feed />
      </div>

      <div className="bt-bar">
        {sel && sel.side === 'player' && !sel.done && active && (
          <div className="bt-unit-actions" data-testid="action-bar">
            <button className="bt-btn" disabled={!canAttack} onClick={() => { cancelPending(); const t = query.attackTargets(shown, sel.id); if (t.length === 1) useBattle.setState({ pending: { kind: 'attack', unitId: sel.id, targetId: (t[0] as { targetId: string }).targetId } }) }}>Attack</button>
            {spells.map((id) => {
              const sp = SPELLS[id]
              const ok = sp && sel.mp >= sp.cost && query.castTargets(shown, sel.id, id).length > 0
              return <button key={id} className={`bt-btn ${castSpell === id ? 'primary' : ''}`} disabled={!ok} onClick={() => chooseSpell(id)}>{sp?.name} <small>{sp?.cost} MP</small></button>
            })}
            {canRally && <button className="bt-btn" onClick={doRally}>Rally</button>}
            <button className="bt-btn" onClick={doWait}>Wait</button>
          </div>
        )}
        <div className="bt-turn-actions">
          <button className="bt-btn" disabled={!active || left === 0} onClick={nextUnit}>Next unit <small>{left}</small></button>
          {confirmEnd ? (
            <div className="bt-confirm"><span>{left} unit{left === 1 ? '' : 's'} not acted. End phase?</span><button className="bt-btn primary" onClick={requestEndPhase}>End phase</button><button className="bt-btn" onClick={cancelEndPhase}>Keep playing</button></div>
          ) : (
            <button className="bt-btn primary" disabled={!active} onClick={requestEndPhase} data-testid="end-phase">End phase</button>
          )}
        </div>
      </div>

      {scriptId && <DialogueOverlay scriptId={scriptId} onDone={scriptDone} />}
      {menuOpen && <Menu onQuit={onQuit} />}
      <Result />
      {finished ? null : null}
    </div>
  )
}
