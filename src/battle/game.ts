// The battle store and controller: one place calls `step`; the director presents each accepted action's events; input resolves in one place (tapTile).
import { create } from 'zustand'
import { createGameWithEvents, deserialize, legalActions, query, step, serialize, unitAt, getUnit, STAGES } from '../engine'
import type { Action, GameEvent, GameSetup, Pos, State, Unit } from '../engine'
import { chooseAction, sensibleBot, randomAction } from '../ai'
import { presentBatch, resetBarks } from './director'
import { vis, syncVis, wait, isInstant, clearTweens, clearFx, cameraHooks } from './vis'
import { audio } from './deps'
import type { BattleResult, BattleSave } from './types'

export interface Pending { kind: 'attack' | 'cast'; unitId: string; targetId: string; spellId?: string }
export interface FeedLine { id: number; text: string; side?: 'player' | 'enemy' }
export interface Banner { text: string; sub?: string; kind: 'player' | 'enemy' | 'info' }

export const TUTORIAL_KEY = 'pw-tutorial'
export const COACH = [
  'Tap one of your units (blue ring) to select it. Its blue tiles show where it can move.',
  'Tap a blue tile to move there. A unit moves once, then acts once.',
  'Tap an enemy in red: the panel shows the expected losses on both sides. Tap it again, or press Confirm, to attack.',
  'Commanders lift every squad inside their gold command range: stay close to your commander.',
  'When your units are done, press End phase. The enemy moves, then it is your turn again.',
]

export interface BattleStore {
  ready: boolean
  /** The board map, fixed for the whole battle (a stable reference for the scene). */
  map: State['map'] | null
  state: State
  /** The state the HUD shows: moves to the new engine state only after the events of an action have been presented. */
  shown: State
  presenting: boolean
  banner: Banner | null
  feed: FeedLine[]
  scriptId: string | null
  selected: string | null
  castSpell: string | null
  pending: Pending | null
  hover: Pos | null
  finished: BattleResult | null
  confirmEnd: boolean
  menuOpen: boolean
  coach: number
  seq: number
}

const empty = {} as State
export const useBattle = create<BattleStore>(() => ({
  ready: false, map: null, state: empty, shown: empty, presenting: false, banner: null, feed: [], scriptId: null, selected: null, castSpell: null,
  pending: null, hover: null, finished: null, confirmEnd: false, menuOpen: false, coach: -1, seq: 0,
}))
const set = useBattle.setState
const get = useBattle.getState

interface Ctl {
  onAutosave(b: BattleSave): void
  onFinish(r: BattleResult): void
  bot: 'sensible' | 'random' | null
  scriptWaiter: (() => void) | null
  rnd: () => number
  busy: boolean
  disposed: boolean
  feedId: number
}
const ctl: Ctl = { onAutosave() {}, onFinish() {}, bot: null, scriptWaiter: null, rnd: Math.random, busy: false, disposed: false, feedId: 1 }

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const musicFor = (stageId: string): string => `battle-${Math.max(1, Math.min(3, Number(/^s(\d)/.exec(stageId)?.[1] ?? 1)))}`

export function saveOf(s: State): BattleSave { return { setup: s.setup, seed: s.seed, log: s.log, snapshot: s } }

function pushFeed(text: string, side?: 'player' | 'enemy'): void {
  const line: FeedLine = { id: ctl.feedId++, text, side }
  set((g) => ({ feed: [...g.feed.slice(-40), line] }))
}

async function present(events: GameEvent[], before: State, after: State): Promise<void> {
  await presentBatch(events, {
    before,
    banner: (text, sub, kind) => set({ banner: text ? { text, sub, kind: kind ?? 'info' } : null }),
    feed: pushFeed,
    script: (id) => new Promise<void>((resolve) => { ctl.scriptWaiter = resolve; set({ scriptId: id }) }),
  })
  if (ctl.disposed) return
  syncVis(after)
  set((g) => ({ shown: after, seq: g.seq + 1 }))
}

export function scriptDone(): void {
  const w = ctl.scriptWaiter
  ctl.scriptWaiter = null
  set({ scriptId: null })
  w?.()
}

async function perform(action: Action): Promise<boolean> {
  const st = get().state
  const r = step(st, action)
  if (!r.ok) { console.warn('rejected', action, r.reason); return false }
  set({ state: r.state })
  ctl.onAutosave(saveOf(r.state))
  await present(r.events, st, r.state)
  return true
}

const pause = (): Promise<void> => (isInstant() ? new Promise((r) => setTimeout(r, 0)) : wait(240))

function nextAi(st: State): Action | null {
  if (st.result) return null
  if (st.phase === 'enemy') return chooseAction(st, 'enemy')
  if (ctl.bot === 'sensible') return sensibleBot(st)
  if (ctl.bot === 'random') return randomAction(st, ctl.rnd)
  return null
}

/** Run enemy (and bot) actions one by one until it is the human's turn or the battle ends. */
async function drive(): Promise<void> {
  for (let guard = 0; guard < 5000 && !ctl.disposed; guard++) {
    const st = get().state
    const a = nextAi(st)
    if (!a) break
    const ok = await perform(a)
    if (!ok) break
    await pause()
  }
  if (!ctl.disposed && get().state.result && !get().finished) await finishBattle()
}

async function finishBattle(): Promise<void> {
  const st = get().state
  const res = st.result
  if (!res) return
  const win = res.winner === 'player'
  audio.music(win ? 'victory' : 'defeat')
  audio.sfx(win ? 'victory-sting' : 'defeat-sting')
  await wait(win ? 600 : 400)
  set({ finished: { winner: res.winner, reason: res.reason, turn: st.turn, state: st }, selected: null, pending: null, castSpell: null })
}

/** Submit one action (a human's, a dev hook's); resolves after it and everything it triggers has been presented. */
export async function submit(action: Action): Promise<boolean> {
  while (ctl.busy) await new Promise((r) => setTimeout(r, 20))
  if (get().state.result) return false
  ctl.busy = true
  set({ presenting: true, confirmEnd: false })
  let ok = false
  try {
    ok = await perform(action)
    if (ok) await drive()
  } finally {
    ctl.busy = false
    set({ presenting: false })
  }
  const g = get()
  // a unit that has acted is no longer the selection
  if (g.selected) {
    const u = getUnit(g.shown, g.selected)
    if (!u || u.done || g.shown.phase !== 'player') set({ selected: null, pending: null, castSpell: null })
  }
  return ok
}

/** Let the engine's bots play on: `side` (default the player's) until the battle ends. */
export async function autoplay(kind: 'sensible' | 'random' = 'sensible'): Promise<void> {
  while (ctl.busy) await new Promise((r) => setTimeout(r, 20))
  ctl.bot = kind
  ctl.busy = true
  set({ presenting: true })
  try { await drive() } finally { ctl.busy = false; set({ presenting: false }) }
}

export function setBot(kind: 'sensible' | 'random' | null, seed = 1): void { ctl.bot = kind; ctl.rnd = mulberry(seed) }

// ------------------------------------------------------------------ start / stop
export async function startBattle(p: { setup: GameSetup; resume?: BattleSave; onAutosave(b: BattleSave): void; onFinish(r: BattleResult): void; bot: 'sensible' | 'random' | null }): Promise<void> {
  ctl.disposed = false
  ctl.onAutosave = p.onAutosave
  ctl.onFinish = p.onFinish
  ctl.bot = p.bot
  ctl.rnd = mulberry(p.setup.seed || 1)
  ctl.busy = false
  ctl.scriptWaiter = null
  resetBarks(); clearTweens(); clearFx(); vis.clear()
  let st: State
  let opening: GameEvent[] = []
  let resumed = false
  if (p.resume) {
    const d = deserialize(serialize(p.resume.snapshot))
    if (d.ok) { st = d.state; resumed = true } else { const g = createGameWithEvents(p.setup); st = g.state; opening = g.events }
  } else {
    const g = createGameWithEvents(p.setup)
    st = g.state; opening = g.events
  }
  audio.music(musicFor(st.stageId))
  syncVis(st)
  const seen = typeof localStorage !== 'undefined' && localStorage.getItem(TUTORIAL_KEY) === 'done'
  set({ ready: true, map: st.map, state: st, shown: st, presenting: false, banner: null, feed: [], scriptId: null, selected: null, castSpell: null, pending: null, hover: null, finished: null, confirmEnd: false, menuOpen: false, coach: !seen && st.stageId === 's1-fennick-ford' && !resumed && !p.bot ? 0 : -1, seq: 0 })
  ctl.onAutosave(saveOf(st))
  ctl.busy = true
  set({ presenting: true })
  try {
    if (!resumed) await present(opening, st, st)
    await drive()
    if (st.result && !get().finished) await finishBattle()
  } finally { ctl.busy = false; set({ presenting: false }) }
}

export function stopBattle(): void { ctl.disposed = true; ctl.scriptWaiter?.(); clearTweens(); clearFx(); cameraHooks.release() }
export function finish(): void { const f = get().finished; if (f) ctl.onFinish(f) }

// ------------------------------------------------------------------ input
const same = (a: Pos, b: Pos): boolean => a.x === b.x && a.y === b.y
export function canAct(): boolean { const g = get(); return g.ready && !g.presenting && !g.scriptId && !g.finished && g.shown.phase === 'player' && !g.shown.result && !ctl.bot }
const mine = (u: Unit | undefined): u is Unit => !!u && u.side === 'player'

export function setHover(p: Pos | null): void {
  const h = get().hover
  if ((!h && !p) || (h && p && same(h, p))) return
  set({ hover: p })
}

export function select(id: string | null): void {
  set({ selected: id, pending: null, castSpell: null, confirmEnd: false })
  if (id && get().coach === 0) advanceCoach(0)
}

export function advanceCoach(from?: number): void {
  const c = get().coach
  if (c < 0 || (from !== undefined && c !== from)) return
  if (c + 1 >= COACH.length) { endCoach(); return }
  set({ coach: c + 1 })
}
export function endCoach(): void { set({ coach: -1 }); try { localStorage.setItem(TUTORIAL_KEY, 'done') } catch { /* private mode */ } }

export function tapTile(p: Pos): void {
  const g = get()
  setHover(p)
  const s = g.shown
  if (!g.ready || g.presenting || g.scriptId || g.finished || s.result) return
  const u = unitAt(s, p.x, p.y)
  const sel = g.selected ? getUnit(s, g.selected) : undefined
  const mineActive = canAct()
  if (mineActive && mine(sel) && !sel.done) {
    // choosing a spell target
    if (g.castSpell) {
      if (u && query.castTargets(s, sel.id, g.castSpell).includes(u.id)) {
        if (g.pending && g.pending.targetId === u.id) { confirmPending(); return }
        set({ pending: { kind: 'cast', unitId: sel.id, targetId: u.id, spellId: g.castSpell } })
        return
      }
      set({ castSpell: null, pending: null })
    }
    // attack: first tap previews, second confirms
    if (u && u.side === 'enemy' && query.attackTargets(s, sel.id).some((t) => t.targetId === u.id)) {
      if (g.pending && g.pending.kind === 'attack' && g.pending.targetId === u.id) { confirmPending(); return }
      set({ pending: { kind: 'attack', unitId: sel.id, targetId: u.id } })
      advanceCoach(2)
      return
    }
    if (!u && query.moveRange(s, sel.id).some((t) => t.x === p.x && t.y === p.y)) {
      set({ pending: null })
      void submit({ type: 'move', unitId: sel.id, to: p }).then(() => advanceCoach(1))
      return
    }
    if (u && u.id === sel.id) { set({ pending: null, castSpell: null }); return }
  }
  if (u) {
    if (mineActive && mine(u) && !u.done) { select(u.id); return }
    // inspect anything else: its card shows, no action
    set({ selected: u.id, pending: null, castSpell: null })
    return
  }
  set({ selected: null, pending: null, castSpell: null })
}

export function confirmPending(): void {
  const g = get()
  const pd = g.pending
  if (!pd || !canAct()) return
  set({ pending: null, castSpell: null })
  if (pd.kind === 'attack') void submit({ type: 'attack', unitId: pd.unitId, targetId: pd.targetId })
  else void submit({ type: 'cast', unitId: pd.unitId, spellId: pd.spellId as string, targetId: pd.targetId })
}
export function cancelPending(): void { set({ pending: null, castSpell: null }) }

export function chooseSpell(spellId: string): void {
  const g = get()
  if (!canAct() || !g.selected) return
  const s = g.shown
  const u = getUnit(s, g.selected)
  if (!u || u.done) return
  if (g.castSpell === spellId || g.pending?.spellId === spellId) { set({ castSpell: null, pending: null }); return }
  const targets = query.castTargets(s, u.id, spellId)
  if (!targets.length) return
  // a self spell (or a single target) goes straight to its preview; others wait for a tap on a target
  if (targets.length === 1 && targets[0] === u.id) set({ castSpell: spellId, pending: { kind: 'cast', unitId: u.id, targetId: u.id, spellId } })
  else set({ castSpell: spellId, pending: null })
}

export function doRally(): void { const g = get(); if (canAct() && g.selected) void submit({ type: 'rally', unitId: g.selected }) }
export function doWait(): void { const g = get(); if (canAct() && g.selected) void submit({ type: 'wait', unitId: g.selected }) }

export function unitsLeft(s: State): Unit[] { return s.units.filter((u) => u.side === 'player' && !u.done) }

export function requestEndPhase(): void {
  const g = get()
  if (!canAct()) return
  if (!g.confirmEnd && unitsLeft(g.shown).length > 0) { set({ confirmEnd: true }); return }
  set({ confirmEnd: false, selected: null, pending: null, castSpell: null })
  advanceCoach(4)
  void submit({ type: 'endPhase' })
}
export function cancelEndPhase(): void { set({ confirmEnd: false }) }

export function nextUnit(): void {
  const g = get()
  if (!canAct()) return
  const list = unitsLeft(g.shown)
  if (!list.length) return
  const i = g.selected ? list.findIndex((u) => u.id === g.selected) : -1
  const u = list[(i + 1) % list.length] as Unit
  select(u.id)
  cameraHooks.panTo({ x: u.x, y: u.y })
}

export function legalFor(s: State, unitId: string): Action[] { return legalActions(s).filter((a) => 'unitId' in a && a.unitId === unitId) }

export function stageTitle(stageId: string): string { return STAGES[stageId]?.name ?? stageId }
