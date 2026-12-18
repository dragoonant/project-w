// The battle scene host: a second R3F canvas over the board (the board's loop is paused while it shows), DOM furniture, the cut, skip, and the play API.
import type React from 'react'
import { useEffect } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ACESFilmicToneMapping, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { create } from 'zustand'
import { audio, useSettings } from '../deps'
import { animSpeed } from '../deps'
import { timeScale } from '../vis'
import { World } from './world'
import { choreograph } from './choreo'
import type { ClashSpec, Fighter, SideName } from './spec'
import { SIDE_COLOR } from './style'
import './clash.css'

type Phase = 'idle' | 'cover' | 'play' | 'cover2' | 'open'
interface FloatItem { id: number; side: SideName; text: string; kind: 'loss' | 'gain' | 'held' }
interface ClashStore { phase: Phase; visible: boolean; spec: ClashSpec | null; pips: { left: number; right: number }; floats: FloatItem[]; boardPaused: boolean; reduced: boolean }
export const useClash = create<ClashStore>(() => ({ phase: 'idle', visible: false, spec: null, pips: { left: 0, right: 0 }, floats: [], boardPaused: false, reduced: false }))

export interface ClashApi {
  playing: boolean
  count: number
  last: { fell: { left: number; right: number }; delta: { left: number; right: number }; mode: string; spellId: string | null; duration: number } | null
  seek(t: number): void
  mem(): { geometries: number; textures: number; programs: number } | null
  skip(): void
  /** dev: play a spec and resolve when it is over */
  play(spec: ClashSpec): Promise<void>
  /** dev: show a frozen frame of a spec at scene time t (no cut) */
  freeze(spec: ClashSpec, t: number): Promise<void>
}
export const clashApi: ClashApi = { playing: false, count: 0, last: null, seek: () => {}, mem: () => null, skip: () => {}, play: () => Promise.resolve(), freeze: () => Promise.resolve() }

// ------------------------------------------------------------------ driver (lives inside the canvas)
interface Driver { world: World | null; gl: WebGLRenderer | null; begin(spec: ClashSpec): void; end(): void; firstFrame: Promise<void> | null; skipped: boolean; paused: boolean; onDone: (() => void) | null }
const driver: Driver = { world: null, gl: null, begin: () => {}, end: () => {}, firstFrame: null, skipped: false, paused: false, onDone: null }
let hostMounted = false
const dom: { flash: HTMLElement | null; tint: HTMLElement | null } = { flash: null, tint: null }

const reducedMotion = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const realWait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
let floatId = 1

export function scenesEnabled(): boolean {
  return hostMounted && animSpeed() !== 'instant' && useSettings.getState().battleScenes !== false && typeof document !== 'undefined' && !document.hidden
}

function stageSpeed(): number {
  const s = (animSpeed() === 'fast' ? 2 : 1) / Math.max(0.05, timeScale.v)
  return reducedMotion() ? s * 1.5 : s
}

let running: Promise<void> | null = null

/** Play a battle scene between two cuts. Resolves when the map is back. Never rejects. */
export async function playClash(spec: ClashSpec): Promise<void> {
  if (!hostMounted) return
  while (running) await running
  const job = (async (): Promise<void> => {
    const reduced = reducedMotion()
    const wipe = animSpeed() === 'fast' ? 170 : 250
    clashApi.playing = true
    useClash.setState({ phase: 'cover', spec, pips: { left: spec.left.before, right: spec.right?.before ?? 0 }, floats: [], reduced })
    await realWait(wipe)
    const done = new Promise<void>((resolve) => { driver.onDone = resolve })
    try {
      driver.skipped = false; driver.paused = false
      driver.begin(spec)
      useClash.setState({ visible: true, boardPaused: true })
      await Promise.race([driver.firstFrame, realWait(2500)])
    } catch (e) {
      console.warn('battle scene failed, skipping it', e)
      driver.onDone?.()
    }
    useClash.setState({ phase: 'play' })
    await Promise.race([done, realWait(30000)])
    useClash.setState({ phase: 'cover2' })
    await realWait(wipe)
    driver.end()
    useClash.setState({ visible: false, boardPaused: false, phase: 'open', spec: null })
    clashApi.count++
    clashApi.playing = false
    window.setTimeout(() => { if (useClash.getState().phase === 'open') useClash.setState({ phase: 'idle' }) }, wipe + 40)
  })()
  running = job.finally(() => { running = null })
  await job
}

export function skipClash(): void {
  if (useClash.getState().phase !== 'play') return
  driver.skipped = true
  driver.onDone?.()
}
clashApi.skip = skipClash
clashApi.play = (spec) => playClash(spec)
clashApi.seek = (t) => { driver.paused = true; driver.world?.seek(t) }
clashApi.mem = () => (driver.gl ? { geometries: driver.gl.info.memory.geometries, textures: driver.gl.info.memory.textures, programs: driver.gl.info.programs?.length ?? 0 } : null)
clashApi.freeze = async (spec, t) => {
  if (!hostMounted) return
  useClash.setState({ phase: 'play', spec, pips: { left: spec.left.before, right: spec.right?.before ?? 0 }, floats: [], reduced: false })
  driver.skipped = false; driver.paused = true
  driver.begin(spec)
  useClash.setState({ visible: true, boardPaused: true })
  await Promise.race([driver.firstFrame, realWait(2500)])
  driver.world?.seek(t)
  await realWait(450)
}

function Driver(): null {
  const { scene, camera, gl, size } = useThree()
  void size
  useEffect(() => {
    driver.gl = gl
    driver.begin = (spec: ClashSpec): void => {
      driver.end()
      const world = new World(spec, {
        aspect: window.innerWidth / Math.max(1, window.innerHeight), reduced: reducedMotion(), speed: stageSpeed(), sfx: (id) => audio.sfx(id),
        ui: {
          pips: (side, v) => useClash.setState((st) => ({ pips: { ...st.pips, [side]: v } })),
          float: (side, text, kind) => useClash.setState((st) => ({ floats: [...st.floats, { id: floatId++, side, text, kind }] })),
        },
      })
      choreograph(world)
      world.mount(scene)
      driver.world = world
      driver.firstFrame = new Promise<void>((resolve) => { frameResolve = resolve })
    }
    driver.end = (): void => {
      if (driver.world) {
        clashApi.last = { fell: { ...driver.world.fell }, delta: { ...driver.world.spec.delta }, mode: driver.world.spec.mode, spellId: driver.world.spec.spellId, duration: driver.world.t }
        driver.world.dispose()
        driver.world = null
      }
      scene.fog = null
    }
    return () => { driver.end(); driver.begin = () => {}; driver.end = () => {}; driver.gl = null; driver.onDone?.() }
  }, [scene, gl])
  useFrame((_, dt) => {
    const w = driver.world
    if (!w) return
    if (!driver.paused) w.update(dt)
    w.applyCamera(camera as PerspectiveCamera, gl.domElement.height)
    if (dom.flash) { dom.flash.style.opacity = String(w.screen.a); dom.flash.style.background = `rgb(${Math.round(w.screen.r * 255)},${Math.round(w.screen.g * 255)},${Math.round(w.screen.b * 255)})` }
    if (dom.tint) { dom.tint.style.opacity = String(w.tint.a); dom.tint.style.background = `rgb(${Math.round(w.tint.r * 255)},${Math.round(w.tint.g * 255)},${Math.round(w.tint.b * 255)})` }
    if (frameResolve) { const r = frameResolve; frameResolve = null; requestAnimationFrame(() => r()) }
    if (w.finished && !driver.paused) { driver.onDone?.() }
  })
  return null
}
let frameResolve: (() => void) | null = null

// ------------------------------------------------------------------ DOM furniture
const TYPE_NAME: Record<string, string> = { blade: 'Blades', pike: 'Pikes', rider: 'Riders', bow: 'Archers', mage: 'Mage' }

function Plate({ f, side, value, extra }: { f: Fighter; side: SideName; value: number; extra: number }): React.JSX.Element {
  return (
    <div className={`cs-plate ${side} ${f.side}`} data-testid={`clash-plate-${side}`} style={{ '--cs-side': SIDE_COLOR[f.side] } as React.CSSProperties}>
      <div className="cs-name">{f.name}</div>
      <div className="cs-sub">{f.kind === 'commander' ? 'Commander' : TYPE_NAME[f.type] ?? f.type}{f.elite ? ' (elite)' : ''}</div>
      <div className="cs-pips" aria-label={`${value} of 10`}>{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < value ? 'on' : ''} />)}<em>{value}</em></div>
      <div className="cs-terrain"><b>{f.terrainName}</b><span>defence {f.defense > 0 ? `+${f.defense}` : f.defense}</span></div>
      {f.tag && <div className={`cs-tag ${/advantage/.test(f.tag) && !/dis/.test(f.tag) ? 'good' : 'bad'}`}>{f.tag}</div>}
      {extra > 0 && <div className="cs-tag more">+{extra} more affected</div>}
    </div>
  )
}

function Furniture(): React.JSX.Element | null {
  const spec = useClash((s) => s.spec)
  const phase = useClash((s) => s.phase)
  const visible = useClash((s) => s.visible)
  const pips = useClash((s) => s.pips)
  const floats = useClash((s) => s.floats)
  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); skipClash() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [visible])
  if (!visible || !spec) return null
  return (
    <div className="cs-ui" data-testid="clash-scene" data-phase={phase} data-mode={spec.mode} role="dialog" aria-label={spec.label} onPointerDown={(e) => { e.preventDefault(); skipClash() }}>
      <div className="cs-letter top" /><div className="cs-letter bottom" />
      <div className="cs-tint" ref={(el) => { dom.tint = el }} />
      <div className="cs-flash" ref={(el) => { dom.flash = el }} />
      <Plate f={spec.left} side="left" value={pips.left} extra={spec.actor === 'left' && spec.mode === 'cast' ? spec.extra : 0} />
      {spec.right && <Plate f={spec.right} side="right" value={pips.right} extra={spec.actor === 'right' && spec.mode === 'cast' ? spec.extra : 0} />}
      {floats.map((fl) => <div key={fl.id} className={`cs-float ${fl.side} ${fl.kind}`}>{fl.text}</div>)}
      <button className="cs-skip" onPointerDown={(e) => { e.stopPropagation(); skipClash() }} aria-label="Skip the battle scene">Skip</button>
    </div>
  )
}

function Wipe(): React.JSX.Element {
  const phase = useClash((s) => s.phase)
  const reduced = useClash((s) => s.reduced)
  const cls = phase === 'cover' || phase === 'cover2' ? 'in' : phase === 'open' || phase === 'play' ? 'out' : ''
  const fast = animSpeed() === 'fast'
  return (
    <div className={`cs-wipe ${cls} ${reduced ? 'reduced' : ''} ${fast ? 'fast' : ''}`} aria-hidden="true" data-phase={phase}>
      <div className="cs-wipe-panel"><i className="edge a" /><i className="edge b" /></div>
    </div>
  )
}

export function ClashStage(): React.JSX.Element {
  const visible = useClash((s) => s.visible)
  useEffect(() => {
    hostMounted = true
    return () => { hostMounted = false; driver.onDone?.(); useClash.setState({ phase: 'idle', visible: false, spec: null, boardPaused: false }); clashApi.playing = false }
  }, [])
  return (
    <>
      <div className={`cs-canvas ${visible ? 'on' : ''}`}>
        <Canvas frameloop={visible ? 'always' : 'never'} dpr={[1, 1.5]} gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.1 }} camera={{ fov: 34, near: 0.1, far: 220, position: [0, 3, 12] }} style={{ position: 'absolute', inset: 0 }}>
          <Driver />
        </Canvas>
      </div>
      <Furniture />
      <Wipe />
    </>
  )
}
