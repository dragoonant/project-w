import { useMemo, useState } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { Portrait } from '../ui/Portrait'
import { loadoutCost, troopCost, validateMuster } from '../campaign'
import type { Loadout } from '../campaign'
import type { TroopType } from '../engine'
import { TERRAIN } from '../engine'
import { TROOP_TYPES, briefing, heroInfos, troopInfo } from './musterData'
import type { Briefing, HeroInfo } from './musterData'
import { useApp } from './store'
import './app.css'

const TERRAIN_COLOUR: Record<string, string> = {
  plain: '#9cc76a', road: '#dcc48c', bridge: '#a89070', forest: '#3f7a4a', hill: '#c2ad62', ford: '#8cc0c8',
  river: '#4a86c8', wall: '#7b7384', floor: '#cbb99a', gate: '#6b5a45', camp: '#d2a85c', keep: '#8a4a4a',
}

const TROOP_GLYPH: Record<TroopType, string> = { blade: 'B', pike: 'P', rider: 'R', bow: 'A' }
const troopName = (t: TroopType): string => troopInfo(t).name

function MapPreview({ b }: { b: Briefing }): JSX.Element {
  const { w, h } = b.size
  return (
    <svg className="pw-map" viewBox={`0 0 ${w * 10} ${h * 10}`} role="img" aria-label="Stage map" data-testid="map-preview">
      {b.rows.flatMap((row, y) => [...row].map((ch, x) => {
        const id = b.legend[ch] ?? 'plain'
        return <rect key={`${x}-${y}`} x={x * 10} y={y * 10} width={10} height={10} fill={TERRAIN_COLOUR[id] ?? '#999'} stroke="rgba(0,0,0,0.12)" strokeWidth={0.4} />
      }))}
      {b.players.map((p, i) => <circle key={`p${i}`} cx={p.x * 10 + 5} cy={p.y * 10 + 5} r={p.commander ? 4.4 : 3} fill="#2f5fc4" stroke="#fff" strokeWidth={p.commander ? 1.2 : 0.7} />)}
      {b.enemies.map((p, i) => <circle key={`e${i}`} cx={p.x * 10 + 5} cy={p.y * 10 + 5} r={p.commander ? 4.4 : 3} fill="#b8352b" stroke="#fff" strokeWidth={p.commander ? 1.2 : 0.7} />)}
      {b.bossTile && <circle cx={b.bossTile.x * 10 + 5} cy={b.bossTile.y * 10 + 5} r={7} fill="none" stroke="#ffd25a" strokeWidth={1.6} />}
    </svg>
  )
}

function TriangleNote({ type }: { type: TroopType }): JSX.Element {
  const i = troopInfo(type)
  return (
    <span className="pw-tri">
      {i.beats.length > 0 && <span className="good">Beats {i.beats.map(troopName).join(', ')}</span>}
      {i.losesTo.length > 0 && <span className="bad">Weak to {i.losesTo.map(troopName).join(', ')}</span>}
      {i.strongVsArchers && <span className="good">Strong against archers up close</span>}
      {i.beats.length === 0 && i.losesTo.length === 0 && !i.strongVsArchers && <span>Shoots from 2 tiles away; weak in melee</span>}
    </span>
  )
}

function Picker(p: { hero: HeroInfo; slot: number; current: TroopType | null; available: number; onPick(t: TroopType | null): void; onClose(): void }): JSX.Element {
  return (
    <div className="pw-modal" onClick={p.onClose}>
      <div className="pw-panel pw-picker" onClick={(e) => e.stopPropagation()} data-testid="picker" role="dialog" aria-label="Choose troops">
        <h3 className="pw-title">{p.hero.name}: troop slot {p.slot + 1}</h3>
        <div className="pw-picker-list">
          {TROOP_TYPES.map((t) => {
            const i = troopInfo(t)
            const afford = i.cost <= p.available
            return (
              <button key={t} className={`pw-troop ${p.current === t ? 'on' : ''}`} disabled={!afford && p.current !== t} data-testid={`pick-${t}`}
                onClick={() => { audio.sfx('coin'); p.onPick(t) }}>
                <span className="pw-troop-glyph">{TROOP_GLYPH[t]}</span>
                <span className="pw-troop-main">
                  <b>{i.name}</b>
                  <span className="pw-troop-stats">AT {i.at} · DF {i.df} · Move {i.mv} · Range {i.range}</span>
                  <TriangleNote type={t} />
                </span>
                <span className="pw-troop-cost">{i.cost}<small>gold</small></span>
              </button>
            )
          })}
        </div>
        <div className="pw-row">
          <button className="pw-btn" data-testid="pick-empty" onClick={() => { audio.sfx('ui-cancel'); p.onPick(null) }}>Leave empty</button>
          <button className="pw-btn ghost-dark" onClick={() => { audio.sfx('ui-cancel'); p.onClose() }}>Close</button>
        </div>
      </div>
    </div>
  )
}

function HeroCard(p: { hero: HeroInfo; slots: (TroopType | null)[]; onSlot(i: number): void }): JSX.Element {
  const h = p.hero
  return (
    <div className="pw-panel pw-hero" data-testid={`hero-${h.id}`}>
      <div className="pw-hero-head">
        <Portrait id={h.id} name={h.name} size={92} />
        <div className="pw-hero-info">
          <h3 className="pw-title">{h.name}</h3>
          <div className="pw-chips">
            <span>Level {h.card.level}</span><span>AT {h.at}</span><span>DF {h.df}</span><span>Move {h.card.mv}</span>
            <span>Command range {h.commandRange}</span><span>Aura +{h.aura.at} AT / +{h.aura.df} DF</span>
            {h.mp > 0 && <span>MP {h.mp}</span>}
          </div>
          {h.spells.length > 0 && <div className="pw-spells">{h.spells.map((s) => <span key={s.id}>{s.name} <small>({s.cost} MP, range {s.range})</small></span>)}</div>}
        </div>
      </div>
      <div className="pw-slots">
        {Array.from({ length: h.slots }, (_, i) => {
          const t = p.slots[i] ?? null
          return (
            <button key={i} className={`pw-slot ${t ? 'filled' : ''}`} data-testid={`slot-${h.id}-${i}`} onClick={() => { audio.sfx('ui-click'); p.onSlot(i) }}>
              {t ? <><span className="pw-troop-glyph">{TROOP_GLYPH[t]}</span><b>{troopName(t)}</b><small>{troopCost(t)} gold</small></> : <><span className="pw-slot-plus">+</span><small>Hire troops</small></>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function MusterScreen(): JSX.Element {
  const campaign = useApp((s) => s.campaign)
  const loadout = useApp((s) => s.loadout)
  const setLoadout = useApp((s) => s.setLoadout)
  const useRecommended = useApp((s) => s.useRecommended)
  const march = useApp((s) => s.march)
  const toTitle = useApp((s) => s.toTitle)
  const [pick, setPick] = useState<{ hero: string; slot: number } | null>(null)
  const heroes = useMemo(() => (campaign ? heroInfos(campaign) : []), [campaign])
  const brief = useMemo(() => (campaign ? briefing(campaign) : null), [campaign])
  if (!campaign || !brief) return <div />

  const spent = loadoutCost(loadout)
  const left = campaign.gold - spent
  const check = validateMuster(campaign, loadout)
  const slotsOf = (id: string, n: number): (TroopType | null)[] => Array.from({ length: n }, (_, i) => loadout[id]?.[i] ?? null)
  const empties = heroes.reduce((n, h) => n + slotsOf(h.id, h.slots).filter((x) => !x).length, 0)
  const setSlot = (hero: HeroInfo, slot: number, t: TroopType | null): void => {
    const next: Loadout = { ...loadout, [hero.id]: slotsOf(hero.id, hero.slots) }
    ;(next[hero.id] as (TroopType | null)[])[slot] = t
    setLoadout(next)
    setPick(null)
  }
  const cur = pick ? heroes.find((h) => h.id === pick.hero) : null
  const curType = pick && cur ? slotsOf(cur.id, cur.slots)[pick.slot] ?? null : null

  return (
    <div className="pw-muster" data-testid="muster">
      <header className="pw-muster-head">
        <button className="pw-btn ghost small" onClick={() => { audio.sfx('ui-cancel'); toTitle() }}>Title</button>
        <h1 className="pw-title">Muster: {brief.name}</h1>
        <div className="pw-gold" data-testid="gold-left" data-gold={left}><span className="pw-coin" aria-hidden="true" />{left}<small> of {campaign.gold} gold</small></div>
      </header>

      <div className="pw-muster-main">
        <section className="pw-panel pw-brief" data-testid="briefing">
          <h2 className="pw-title">Briefing</h2>
          <MapPreview b={brief} />
          <div className="pw-legend"><span><i style={{ background: '#2f5fc4' }} />Your company</span><span><i style={{ background: '#b8352b' }} />The Host</span><span><i className="ring" />{brief.bossName}</span></div>
          <ul className="pw-objectives">
            {brief.objectives.map((o) => <li key={o.id} className={o.kind}><b>{o.kind === 'win' ? 'Win' : 'Lose'}</b> {o.text}</li>)}
          </ul>
          <div className="pw-terrain-key">
            {Object.entries(TERRAIN).filter(([id]) => brief.rows.some((r) => [...r].some((ch) => brief.legend[ch] === id))).map(([id, t]) => <span key={id}><i style={{ background: TERRAIN_COLOUR[id] }} />{t.name}</span>)}
          </div>
        </section>

        <section className="pw-company">
          {heroes.map((h) => <HeroCard key={h.id} hero={h} slots={slotsOf(h.id, h.slots)} onSlot={(i) => setPick({ hero: h.id, slot: i })} />)}
        </section>
      </div>

      <footer className="pw-muster-foot">
        <div className="pw-muster-msg" data-testid="muster-msg">
          {!check.ok ? <span className="bad">{check.errors[0]}</span> : empties > 0 ? <span>{empties} troop slot{empties === 1 ? '' : 's'} empty. Gold unspent is kept.</span> : <span>Company full.</span>}
        </div>
        <button className="pw-btn" data-testid="recommended" onClick={() => { audio.sfx('coin'); useRecommended() }}>Recommended</button>
        <button className="pw-btn primary" data-testid="march" disabled={!check.ok} onClick={() => { audio.sfx('ui-confirm'); march() }}>March</button>
      </footer>

      {pick && cur && <Picker hero={cur} slot={pick.slot} current={curType} available={left + (curType ? troopCost(curType) : 0)} onPick={(t) => setSlot(cur, pick.slot, t)} onClose={() => setPick(null)} />}
    </div>
  )
}
