// Mutable visual model: what the board draws, frame by frame. The director animates it from engine events; React never re-renders per frame.
// Also: the tween runner, the effects list and the camera hooks. Nothing here does rules maths.
import { create } from 'zustand'
import type { State, Unit, Side, UnitKind, UnitType } from '../engine'
import { animSpeed } from './deps'

export const SLOTS = 10

export interface UVis {
  id: string
  side: Side
  kind: UnitKind
  skin: string
  type: UnitType
  elite: boolean
  x: number
  y: number
  hop: number
  /** world yaw the figures face, radians (0 = +z) */
  yaw: number
  /** displayed yaw, eased toward `yaw` */
  dyaw: number
  lean: number
  /** offsets in tile units (lunge, recoil) */
  ox: number
  oz: number
  shown: number
  /** 0 standing .. 1 gone, per soldier slot (a commander uses slot 0) */
  slots: number[]
  done: boolean
  flash: number
  /** 0 hidden .. 1 fully there (spawn, fade) */
  appear: number
  /** 0..1 rout scatter progress */
  scatter: number
  /** 0..1 marker (ring, badge) visibility */
  marker: number
  /** seconds of idle phase */
  phase: number
  /** 1 when the unit is part of the clash being shown (kept lit) */
  hot: number
  hidden: boolean
}

export const vis = new Map<string, UVis>()
export const useVisList = create<{ ids: string[]; version: number }>(() => ({ ids: [], version: 0 }))
export function publishVis(): void { useVisList.setState((s) => ({ ids: [...vis.keys()], version: s.version + 1 })) }

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }

export function makeVis(u: Unit): UVis {
  const strength = u.strength
  return {
    id: u.id, side: u.side, kind: u.kind, skin: u.skin, type: u.type, elite: u.elite, x: u.x, y: u.y, hop: 0,
    yaw: u.side === 'player' ? Math.PI / 2 : -Math.PI / 2, dyaw: u.side === 'player' ? Math.PI / 2 : -Math.PI / 2, lean: 0, ox: 0, oz: 0, shown: strength,
    slots: Array.from({ length: SLOTS }, (_, i) => (u.kind === 'commander' ? (i === 0 ? 0 : 1) : i < strength ? 0 : 1)),
    done: u.done, flash: 0, appear: 1, scatter: 0, marker: 1, phase: hash(u.id) * 10, hot: 0, hidden: false,
  }
}

/** Hard-set the visual model to match an engine state (start, resume, end of every presented batch). */
export function syncVis(s: State): void {
  const ids = new Set(s.units.map((u) => u.id))
  for (const id of [...vis.keys()]) if (!ids.has(id)) vis.delete(id)
  for (const u of s.units) {
    let v = vis.get(u.id)
    if (!v) { v = makeVis(u); vis.set(u.id, v) }
    v.x = u.x; v.y = u.y; v.hop = 0; v.ox = 0; v.oz = 0; v.lean = 0; v.flash = 0; v.appear = 1; v.scatter = 0; v.marker = 1; v.hot = 0
    v.shown = u.strength; v.done = u.done; v.hidden = false
    for (let i = 0; i < SLOTS; i++) v.slots[i] = u.kind === 'commander' ? (i === 0 ? 0 : 1) : i < u.strength ? 0 : 1
  }
  faceFoes(s)
  publishVis()
}

/** Turn every idle unit toward its nearest foe. */
export function faceFoes(s: State): void {
  for (const u of s.units) {
    const v = vis.get(u.id)
    if (!v) continue
    let best: Unit | null = null
    let bd = 1e9
    for (const o of s.units) {
      if (o.side === u.side) continue
      const d = Math.abs(o.x - u.x) + Math.abs(o.y - u.y)
      if (d < bd) { bd = d; best = o }
    }
    if (best) v.yaw = Math.atan2(best.x - u.x, best.y - u.y)
  }
}

// ------------------------------------------------------------------ tweens
export const isInstant = (): boolean => animSpeed() === 'instant'
/** Dev hook: multiplies every animation time (window.__pw.slow) so a clash can be captured frame by frame. */
export const timeScale = { v: 1 }
const speed = (): number => (animSpeed() === 'fast' ? 0.5 : 1) * timeScale.v
const smooth = (t: number): number => t * t * (3 - 2 * t)
export const easeOut = (t: number): number => 1 - (1 - t) * (1 - t)
interface Tw { start: number; ms: number; fn(t: number): void; done(): void; ease: (t: number) => number }
const active = new Set<Tw>()
let raf = 0
function tick(): void {
  raf = 0
  const now = performance.now()
  for (const tw of [...active]) {
    const t = Math.min(1, (now - tw.start) / tw.ms)
    tw.fn(tw.ease(t))
    if (t >= 1) { active.delete(tw); tw.done() }
  }
  if (active.size) raf = requestAnimationFrame(tick)
}
/** Run fn(t) for t in 0..1 over `ms`; resolves when finished. Instant mode applies t = 1 at once. */
export function tween(ms: number, fn: (t: number) => void, ease: (t: number) => number = smooth): Promise<void> {
  if (isInstant() || ms <= 0) { fn(1); return Promise.resolve() }
  return new Promise((resolve) => {
    active.add({ start: performance.now(), ms: ms * speed(), fn, done: resolve, ease })
    if (!raf) raf = requestAnimationFrame(tick)
  })
}
export function wait(ms: number): Promise<void> {
  if (isInstant()) return Promise.resolve()
  return tween(ms, () => {}, (t) => t)
}
export const clearTweens = (): void => { for (const tw of active) tw.done(); active.clear() }

// ------------------------------------------------------------------ effects (drawn by Effects.tsx)
export type FxKind = 'float' | 'bolt' | 'burst' | 'heal' | 'ring' | 'briars' | 'arrow' | 'dust' | 'smoke'
export interface Fx {
  id: number
  kind: FxKind
  /** tile coords */
  x: number
  y: number
  /** second point for bolts and arrows */
  x2?: number
  y2?: number
  text?: string
  color?: string
  /** 0..1 */
  t: number
  /** height above the tile top for floats */
  h?: number
}
export const fxList: Fx[] = []
let fxId = 1
export function addFx(f: Omit<Fx, 'id' | 't'>, ms: number): Promise<void> {
  if (isInstant()) return Promise.resolve()
  const fx: Fx = { ...f, id: fxId++, t: 0 }
  fxList.push(fx)
  return tween(ms, (t) => { fx.t = t }, (t) => t).then(() => { const i = fxList.indexOf(fx); if (i >= 0) fxList.splice(i, 1) })
}
export const clearFx = (): void => { fxList.length = 0 }

// ------------------------------------------------------------------ camera hooks (set by the camera controller)
export const cameraHooks: { focus(tiles: { x: number; y: number }[], zoom?: number): void; release(): void; panTo(tile: { x: number; y: number }): void } = { focus() {}, release() {}, panTo() {} }
