// Everything the muster shows, read from the engine's data and queries (no rules numbers typed into the UI).
import { COMMANDERS, SPELLS, TROOPS, createGame, query, stageData } from '../engine'
import type { State, TroopType, UnitCard } from '../engine'
import { flattenTuning } from '../engine/data'
import { triFactor } from '../engine/rules'
import { makeSetup, musterHeroes, currentStageId } from '../campaign'
import type { CampaignState } from '../campaign'

export const TROOP_TYPES: TroopType[] = ['blade', 'pike', 'rider', 'bow']

export interface TroopInfo {
  type: TroopType
  name: string
  at: number; df: number; mv: number; range: number; cost: number
  beats: TroopType[]
  losesTo: TroopType[]
  strongVsArchers: boolean
}

const tuningState = (): State => ({ tuning: flattenTuning() } as unknown as State)

export function troopInfo(type: TroopType): TroopInfo {
  const s = tuningState()
  const d = TROOPS[type]
  const beats: TroopType[] = []
  const losesTo: TroopType[] = []
  for (const o of TROOP_TYPES) {
    if (o === type) continue
    const f = triFactor(s, type, o, 1)
    const adv = flattenTuning()['clash.triAdvantage'] as number
    if (o !== 'bow' && f === adv) beats.push(o)
    const g = triFactor(s, o, type, 1)
    if (type !== 'bow' && g === adv) losesTo.push(o)
  }
  return { type, name: d.name, at: d.at, df: d.df, mv: d.mv, range: d.range, cost: d.cost, beats, losesTo, strongVsArchers: triFactor(s, type, 'bow', 1) > 1 }
}

export interface HeroInfo {
  id: string
  name: string
  card: UnitCard
  slots: number
  commandRange: number
  aura: { at: number; df: number }
  mp: number
  spells: { id: string; name: string; cost: number; range: number }[]
  /** Attack and defence with level bonuses, without terrain or aura. */
  at: number
  df: number
}

export function heroInfos(c: CampaignState): HeroInfo[] {
  const made = makeSetup(c, {}, 1)
  if (!made.ok) return []
  const g = createGame(made.setup)
  const all: State = { ...g, units: [...g.units, ...g.reserves] }
  return musterHeroes(c).flatMap((id) => {
    const card = query.unitCard(all, id)
    if (!card) return []
    const def = COMMANDERS[id]
    if (!def) return []
    const sum = (k: 'at' | 'df'): number => card.modifiers.filter((m) => /^(Base|Level)/.test(m.label)).reduce((a, m) => a + m[k], 0)
    return [{
      id, name: def.name, card, slots: def.slots, commandRange: card.commandRange, aura: def.aura, mp: card.maxMp,
      spells: card.spells.map((sid) => { const sp = SPELLS[sid]; return { id: sid, name: sp?.name ?? sid, cost: sp?.cost ?? 0, range: sp?.range ?? 0 } }),
      at: sum('at'), df: sum('df'),
    }]
  })
}

export interface Briefing {
  stageId: string
  name: string
  size: { w: number; h: number }
  rows: string[]
  legend: Record<string, string>
  objectives: { id: string; text: string; kind: 'win' | 'lose' }[]
  turnLimit: number
  bossName: string
  bossTile: { x: number; y: number } | null
  enemies: { x: number; y: number; commander: boolean }[]
  players: { x: number; y: number; commander: boolean }[]
}

export function briefing(c: CampaignState): Briefing | null {
  const id = currentStageId(c)
  if (!id) return null
  const st = stageData(id)
  const made = makeSetup(c, {}, 1)
  const objectives = made.ok ? query.objectives(createGame(made.setup)).map((o) => ({ id: o.id, text: o.text, kind: o.kind })) : []
  const enemies: Briefing['enemies'] = []
  let bossTile: Briefing['bossTile'] = null
  for (const e of st.enemies) {
    enemies.push({ ...e.tile, commander: true })
    if (e.id === st.boss) bossTile = { ...e.tile }
    for (const t of e.troops) enemies.push({ ...t.tile, commander: false })
  }
  const players: Briefing['players'] = []
  for (const h of st.player.heroes) {
    players.push({ ...h.tile, commander: true })
    for (const t of h.troopTiles) players.push({ ...t, commander: false })
  }
  return { stageId: id, name: st.name, size: st.size, rows: st.rows, legend: st.legend, objectives, turnLimit: st.turnLimit, bossName: COMMANDERS[st.boss]?.name ?? st.boss, bossTile, enemies, players }
}
