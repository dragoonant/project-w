import { useEffect, useMemo, useState } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { Portrait } from '../ui/Portrait'
import { useSettings } from '../ui/settings'
import { applyBattleResult, loadoutCost } from '../campaign'
import { COMMANDERS, STAGES, query } from '../engine'
import { flattenTuning } from '../engine/data'
import { useApp } from './store'
import './app.css'

const REASON: Record<string, string> = {
  bossDefeated: 'The enemy commander has fallen.',
  rowanDefeated: 'Rowan Hale has fallen.',
  turnLimit: 'The turn limit ran out.',
}

function XpBar(p: { id: string; beforeLevel: number; beforeXp: number; afterLevel: number; afterXp: number }): JSX.Element {
  const per = flattenTuning()['xp.perLevel'] as number
  const maxLv = flattenTuning()['xp.maxLevel'] as number
  const anim = useSettings((s) => s.animSpeed)
  const pct = (lv: number, xp: number): number => (lv >= maxLv ? 100 : Math.min(100, Math.round((xp / (per * lv)) * 100)))
  const [level, setLevel] = useState(p.beforeLevel)
  const [fill, setFill] = useState(pct(p.beforeLevel, p.beforeXp))
  const leveled = p.afterLevel > p.beforeLevel
  useEffect(() => {
    if (anim === 'instant') { setLevel(p.afterLevel); setFill(pct(p.afterLevel, p.afterXp)); return }
    const timers: number[] = []
    if (leveled) {
      timers.push(window.setTimeout(() => setFill(100), 500))
      timers.push(window.setTimeout(() => { audio.sfx('level-up'); setLevel(p.afterLevel); setFill(0) }, 1300))
      timers.push(window.setTimeout(() => setFill(pct(p.afterLevel, p.afterXp)), 1500))
    } else timers.push(window.setTimeout(() => setFill(pct(p.afterLevel, p.afterXp)), 500))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const gained = (p.afterLevel - p.beforeLevel) * 0 // levels are shown below
  void gained
  return (
    <div className="pw-xp">
      <div className="pw-xp-top"><b>Level {level}</b>{leveled && <span className="pw-levelup" data-testid={`levelup-${p.id}`}>Level up! {p.beforeLevel} to {p.afterLevel}</span>}</div>
      <div className="pw-xp-bar"><div className="pw-xp-fill" style={{ width: `${fill}%` }} /></div>
      <small>{p.afterLevel >= maxLv ? 'Highest level' : `${p.afterXp} of ${per * p.afterLevel} xp`}</small>
    </div>
  )
}

export function ResultScreen(): JSX.Element {
  const campaign = useApp((s) => s.campaign)
  const battle = useApp((s) => s.battle)
  const loadout = useApp((s) => s.loadout)
  const afterResult = useApp((s) => s.afterResult)
  const retry = useApp((s) => s.retry)
  const toTitle = useApp((s) => s.toTitle)
  const data = useMemo(() => {
    if (!campaign || !battle) return null
    const r = query.battleResult(battle.snapshot)
    if (!r) return null
    const after = applyBattleResult(campaign, loadout, battle.snapshot)
    const stage = STAGES[battle.snapshot.stageId as keyof typeof STAGES]
    return { r, after, cost: loadoutCost(loadout), reward: stage?.reward ?? 0, name: stage?.name ?? '', perSquad: flattenTuning()['gold.perSurvivingSquad'] as number }
  }, [campaign, battle, loadout])
  const won = data?.r.winner === 'player'
  useEffect(() => { audio.music(won ? 'victory' : 'defeat', { fadeMs: 400 }); audio.sfx(won ? 'victory-sting' : 'defeat-sting') }, [won])
  if (!campaign || !data) return <div className="pw-result"><div className="pw-panel" style={{ padding: 24 }}>No result to show. <button className="pw-btn" onClick={toTitle}>Title</button></div></div>
  const { r, after } = data
  const joined = Object.keys(after.heroes).filter((h) => !campaign.heroes[h])
  const heroIds = Object.keys(campaign.heroes)

  return (
    <div className="pw-result" data-testid="campaign-result" data-outcome={won ? 'victory' : 'defeat'}>
      <div className="pw-panel pw-result-card">
        <div className={`pw-banner ${won ? 'win' : 'lose'}`}>
          <span className="pw-lantern" aria-hidden="true" />
          <h1 className="pw-title" data-testid="result-title">{won ? 'Victory' : 'Defeat'}</h1>
          <span className="pw-lantern" aria-hidden="true" />
        </div>
        <p className="pw-result-sub">{data.name}, turn {r.turn}. {REASON[r.reason] ?? ''}</p>

        {won ? (
          <>
            <div className="pw-gold-table" data-testid="gold-table">
              <div><span>Troops hired</span><b>-{data.cost}</b></div>
              <div><span>Stage reward</span><b>+{data.reward}</b></div>
              <div><span>{r.survivingTroops} surviving squads at {data.perSquad} gold each</span><b>+{r.survivingTroops * data.perSquad}</b></div>
              <div className="total"><span>Gold now</span><b data-testid="gold-now">{after.gold}</b></div>
            </div>
            <div className="pw-result-heroes">
              {heroIds.map((id) => {
                const b = campaign.heroes[id]
                const a = after.heroes[id]
                if (!b || !a) return null
                return (
                  <div className="pw-result-hero" key={id}>
                    <Portrait id={id} name={COMMANDERS[id]?.name} size={64} />
                    <div><h3 className="pw-title">{COMMANDERS[id]?.name ?? id}</h3><XpBar id={id} beforeLevel={b.level} beforeXp={b.xp} afterLevel={a.level} afterXp={a.xp} /></div>
                  </div>
                )
              })}
            </div>
            {joined.map((id) => <div className="pw-joins" key={id} data-testid="joins"><Portrait id={id} name={COMMANDERS[id]?.name} size={52} /><span><b>{COMMANDERS[id]?.name ?? id}</b> joins your company at level {after.heroes[id]?.level}.</span></div>)}
            <div className="pw-row"><button className="pw-btn primary" data-testid="result-continue" onClick={() => { audio.sfx('ui-confirm'); afterResult() }}>Continue the story</button></div>
          </>
        ) : (
          <>
            <p className="pw-result-sub">Nothing was spent and nothing was lost. Change the company and try again.</p>
            <div className="pw-row">
              <button className="pw-btn primary" data-testid="result-retry" onClick={() => { audio.sfx('ui-confirm'); retry() }}>Retry from muster</button>
              <button className="pw-btn" data-testid="result-quit" onClick={() => { audio.sfx('ui-cancel'); toTitle() }}>Quit to title</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
