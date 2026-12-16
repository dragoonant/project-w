// GOLD-1..4: campaign state, muster and purchase, battle results. Pure functions over plain JSON (no engine state is held here).
import { COMMANDERS, STAGE_ORDER, TROOPS, stageData } from '../engine/data'
import { flattenTuning } from '../engine/data'
import { battleResult } from '../engine/query'
import type { GameSetup, HeroProgress, Roster, State, TroopType } from '../engine/types'

export type Loadout = Record<string, (TroopType | null)[]>

/** GOLD-4 */
export interface CampaignState {
  /** Index into STAGE_ORDER of the stage to play next; STAGE_ORDER.length when the campaign is finished. */
  stageIndex: number
  gold: number
  heroes: Record<string, HeroProgress>
  cleared: string[]
}

export interface MusterCheck { ok: boolean; cost: number; errors: string[] }

const tuning = flattenTuning()
const t = (key: string): number => {
  const v = tuning[key]
  if (v === undefined) throw new Error(`missing tuning key ${key}`)
  return v
}

export function newCampaign(): CampaignState {
  return { stageIndex: 0, gold: t('gold.start'), heroes: { rowan: { level: 1, xp: 0 }, mirelle: { level: 1, xp: 0 } }, cleared: [] }
}

export const isComplete = (c: CampaignState): boolean => c.stageIndex >= STAGE_ORDER.length
export const currentStageId = (c: CampaignState): string | null => STAGE_ORDER[c.stageIndex] ?? null

/** Heroes who take the field in the campaign's current stage (in the stage's order). */
export function musterHeroes(c: CampaignState): string[] {
  const id = currentStageId(c)
  if (!id) return []
  return stageData(id).player.heroes.map((h) => h.id).filter((h) => c.heroes[h])
}

/** Troop slots per hero for the current stage. */
export function slotsFor(heroId: string): number { return COMMANDERS[heroId]?.slots ?? 0 }

export const troopCost = (type: TroopType): number => TROOPS[type].cost

export function loadoutCost(l: Loadout): number {
  let n = 0
  for (const slots of Object.values(l)) for (const type of slots) if (type) n += TROOPS[type]?.cost ?? 0
  return n
}

/** GOLD-3: the stage's recommended loadout, restricted to the heroes present and trimmed to what the gold affords (priciest slots dropped last-first). */
export function recommendedLoadout(c: CampaignState): Loadout {
  const id = currentStageId(c)
  if (!id) return {}
  const st = stageData(id)
  const out: Loadout = {}
  for (const h of musterHeroes(c)) out[h] = [...(st.recommendedLoadout[h] ?? [])]
  // Never recommend something the player cannot afford: drop trailing slots, last hero first.
  const heroes = Object.keys(out).reverse()
  for (const h of heroes) {
    const slots = out[h] as (TroopType | null)[]
    for (let i = slots.length - 1; i >= 0 && loadoutCost(out) > c.gold; i--) slots[i] = null
  }
  return out
}

/** GOLD-1: validate a loadout against the campaign (heroes present, slot counts, known types, enough gold). */
export function validateMuster(c: CampaignState, l: Loadout): MusterCheck {
  const errors: string[] = []
  const id = currentStageId(c)
  if (!id) return { ok: false, cost: 0, errors: ['the campaign is finished'] }
  const heroes = musterHeroes(c)
  for (const [h, slots] of Object.entries(l)) {
    if (!heroes.includes(h)) { errors.push(`${h} is not in this stage's company`); continue }
    if (!Array.isArray(slots)) { errors.push(`${h}: slots must be a list`); continue }
    if (slots.length > slotsFor(h)) errors.push(`${h} has only ${slotsFor(h)} troop slots`)
    for (const type of slots) if (type !== null && !(type in TROOPS)) errors.push(`${h}: unknown troop type ${String(type)}`)
  }
  const cost = errors.length ? 0 : loadoutCost(l)
  if (!errors.length && cost > c.gold) errors.push(`needs ${cost} gold, you have ${c.gold}`)
  return { ok: errors.length === 0, cost, errors }
}

/** Start the battle: a setup for `createGame`. Gold is not spent until the stage is won (see applyBattleResult). */
export function makeSetup(c: CampaignState, l: Loadout, seed: number): { ok: true; setup: GameSetup; cost: number } | { ok: false; errors: string[] } {
  const check = validateMuster(c, l)
  if (!check.ok) return { ok: false, errors: check.errors }
  const id = currentStageId(c) as string
  const roster: Roster = { heroes: {}, troops: {} }
  for (const h of musterHeroes(c)) {
    roster.heroes[h] = { ...(c.heroes[h] as HeroProgress) }
    roster.troops[h] = [...(l[h] ?? [])]
  }
  return { ok: true, setup: { stageId: id, seed, roster }, cost: check.cost }
}

/**
 * GOLD-2, XP-3: the campaign after a battle. A victory pays the stage reward plus gold.perSurvivingSquad per surviving player troop unit,
 * charges the loadout, keeps heroes' levels and xp, marks the stage cleared and moves on (new heroes join per the stage's `joins`).
 * A defeat (or an unfinished battle) returns the campaign unchanged: nothing was spent, nothing kept.
 */
export function applyBattleResult(c: CampaignState, l: Loadout, battle: State): CampaignState {
  const r = battleResult(battle)
  const id = currentStageId(c)
  if (!r || r.winner !== 'player' || !id || battle.stageId !== id) return c
  const st = stageData(id)
  const heroes: Record<string, HeroProgress> = JSON.parse(JSON.stringify(c.heroes)) as Record<string, HeroProgress>
  for (const [h, p] of Object.entries(r.heroes)) heroes[h] = { level: p.level, xp: p.xp }
  for (const j of st.joins) {
    if (!heroes[j.hero]) heroes[j.hero] = { level: Math.max(1, (heroes.rowan?.level ?? 1) + j.levelOffset), xp: 0 }
  }
  const gold = Math.max(0, c.gold - loadoutCost(l)) + st.reward + t('gold.perSurvivingSquad') * r.survivingTroops
  return { stageIndex: c.stageIndex + 1, gold, heroes, cleared: [...c.cleared, id] }
}

export * from './save'
