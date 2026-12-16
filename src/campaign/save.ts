// SAVE-1: one versioned envelope under localStorage key `pw-save`. The client owns the storage calls; this module owns the shape.
import type { Action, GameSetup, State } from '../engine/types'
import type { CampaignState, Loadout } from './index'

export const SAVE_KEY = 'pw-save'
export const SAVE_VERSION = 1

export type Screen = 'title' | 'story' | 'muster' | 'battle' | 'result' | 'credits'

export interface SaveEnvelope {
  v: number
  campaign: CampaignState
  screen: Screen
  /** The story scene id shown before or after a stage, when `screen` is `story`. */
  scene?: string
  /** The loadout hired for the battle in progress. */
  loadout?: Loadout
  battle?: { setup: GameSetup; seed: number; log: Action[]; snapshot: State }
}

export function toEnvelope(e: Omit<SaveEnvelope, 'v'>): string { return JSON.stringify({ v: SAVE_VERSION, ...e }) }

export function fromEnvelope(text: string | null): { ok: true; save: SaveEnvelope } | { ok: false; reason: string } {
  if (!text) return { ok: false, reason: 'no save' }
  try {
    const e = JSON.parse(text) as SaveEnvelope
    if (!e || e.v !== SAVE_VERSION || !e.campaign || typeof e.campaign.stageIndex !== 'number' || typeof e.screen !== 'string') return { ok: false, reason: 'unknown save version' }
    return { ok: true, save: e }
  } catch (err) {
    return { ok: false, reason: `unreadable save: ${(err as Error).message}` }
  }
}

/** A line for the Continue button, naming what it reopens. */
export function describeSave(e: SaveEnvelope): string {
  const stage = ['The Toll at Fennick Ford', 'Lanterns in the Thornwood', 'The Gate of Harrowmere'][e.campaign.stageIndex]
  if (e.campaign.stageIndex >= 3) return 'The story is told: credits'
  const where = e.screen === 'battle' && e.battle ? `battle, turn ${e.battle.snapshot.turn}` : e.screen === 'muster' ? 'mustering' : e.screen === 'story' ? 'story' : e.screen
  return `${stage} (${where}), ${e.campaign.gold} gold`
}
