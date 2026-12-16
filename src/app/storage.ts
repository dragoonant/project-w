// localStorage access for the save envelope (rule 22). Never throws; reports refused storage.
import { SAVE_KEY, describeSave, fromEnvelope, toEnvelope } from '../campaign'
import type { SaveEnvelope } from '../campaign'
import { STAGES, STAGE_ORDER } from '../engine'
import { getScene } from '../story/script'

export const CLEARED_KEY = 'pw-cleared'

export type SaveInfo =
  | { status: 'none' }
  | { status: 'ok'; save: SaveEnvelope; line: string; savedAt: number | null }
  | { status: 'bad'; reason: string }

type Stored = SaveEnvelope & { savedAt?: number }

let blocked = false
export const storageBlocked = (): boolean => blocked

function ls(): Storage | null {
  try { return window.localStorage } catch { blocked = true; return null }
}

const SCREENS = new Set(['title', 'story', 'muster', 'battle', 'result', 'credits'])

/** Beyond the version check: does this save refer to content that exists? */
function validate(save: SaveEnvelope): string | null {
  const c = save.campaign
  if (!Number.isInteger(c.stageIndex) || c.stageIndex < 0 || c.stageIndex > STAGE_ORDER.length) return 'the saved campaign position is out of range'
  if (typeof c.gold !== 'number' || !c.heroes || typeof c.heroes !== 'object') return 'the saved campaign is incomplete'
  if (!SCREENS.has(save.screen)) return `the saved screen "${save.screen}" is unknown`
  if (save.screen === 'story' && (!save.scene || !getScene(save.scene))) return `the story scene "${String(save.scene)}" no longer exists`
  if (save.screen === 'battle' || save.screen === 'result') {
    const b = save.battle
    if (!b || !b.snapshot || !Array.isArray(b.snapshot.units) || !b.setup) return 'the battle in the save is incomplete'
    if (!(b.setup.stageId in STAGES)) return `the stage "${b.setup.stageId}" no longer exists`
  }
  return null
}

export function readSave(): SaveInfo {
  const s = ls()
  if (!s) return { status: 'none' }
  let text: string | null = null
  try { text = s.getItem(SAVE_KEY) } catch { blocked = true; return { status: 'none' } }
  if (text === null) return { status: 'none' }
  const r = fromEnvelope(text)
  if (!r.ok) return { status: 'bad', reason: r.reason === 'unknown save version' ? 'it was written by a different version of the game' : r.reason }
  const bad = validate(r.save)
  if (bad) return { status: 'bad', reason: bad }
  const savedAt = typeof (r.save as Stored).savedAt === 'number' ? (r.save as Stored).savedAt ?? null : null
  return { status: 'ok', save: r.save, line: describeSave(r.save), savedAt }
}

export function writeSave(e: Omit<SaveEnvelope, 'v'>): boolean {
  const s = ls()
  if (!s) return false
  try {
    const obj = { ...(JSON.parse(toEnvelope(e)) as object), savedAt: Date.now() }
    s.setItem(SAVE_KEY, JSON.stringify(obj))
    blocked = false
    return true
  } catch { blocked = true; return false }
}

export function clearSave(): void { try { ls()?.removeItem(SAVE_KEY) } catch { blocked = true } }

export function readCleared(): { at: number; gold: number } | null {
  try {
    const t = ls()?.getItem(CLEARED_KEY)
    if (!t) return null
    const j = JSON.parse(t) as { at?: number; gold?: number }
    return { at: j.at ?? 0, gold: j.gold ?? 0 }
  } catch { return null }
}
export function writeCleared(gold: number): void { try { ls()?.setItem(CLEARED_KEY, JSON.stringify({ at: Date.now(), gold })) } catch { blocked = true } }

export function timeAgo(ms: number | null): string {
  if (!ms) return ''
  const d = Math.max(0, Date.now() - ms)
  const m = Math.round(d / 60000)
  if (m < 1) return 'saved just now'
  if (m < 60) return `saved ${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `saved ${h} h ago`
  return `saved ${new Date(ms).toLocaleDateString()}`
}
