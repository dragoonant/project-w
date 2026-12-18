// The battle scene world: figures, environment, lights, camera, timeline and effect helpers. One World per scene; everything it owns is disposed with it.
// Time is deterministic (fixed 1/60 sub-steps), so a scene can be sought to any moment for review captures.
import {
  AdditiveBlending, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, RingGeometry, Sprite, SpriteMaterial,
  type Material, type PerspectiveCamera, type Scene,
} from 'three'
import { getKit, figureHeight, isTroopSkin, TROOP_SCALE } from '../assets'
import { buildEnvironment, type Environment } from './env'
import { blobTexture, clamp01, col, easeOutC, fxKit, glowTexture, lerp, smooth, type FxKit } from './fx'
import type { ClashSpec, Fighter, SideName } from './spec'
import { SIDE_COLOR } from './style'

export interface StageUi {
  pips(side: SideName, value: number): void
  float(side: SideName, text: string, kind: 'loss' | 'gain' | 'held'): void
}
export interface WorldOpts { aspect: number; reduced: boolean; speed: number; sfx(id: string): void; ui: StageUi }

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** Formation slots [along facing, across]; any prefix is a tidy block, the first entries are the middle of the block. */
const FORM: [number, number][] = [[0.45, -0.45], [0.45, 0.45], [-0.5, 0], [1.25, 0], [0.45, -1.35], [0.45, 1.35], [-0.5, -0.9], [-0.5, 0.9], [1.25, -0.9], [1.25, 0.9]]

const blobGeo = new PlaneGeometry(1, 1)
let blobMat: MeshBasicMaterial | null = null
const shadowMat = (): MeshBasicMaterial => (blobMat ??= new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, fog: false, opacity: 1 }))

export class Figure {
  readonly root = new Group()
  readonly pivot = new Group()
  readonly shadow: Mesh
  readonly fighter: Fighter
  readonly side: SideName
  /** +1 faces +x, -1 faces -x */
  readonly facing: 1 | -1
  readonly height: number
  readonly commander: boolean
  readonly home = { x: 0, z: 0 }
  readonly slotDx: number
  ox = 0; oy = 0; oz = 0
  lean = 0
  squash = 1
  roll = 0
  yawOff = 0
  run = 0
  /** 0 .. 1 */
  opacity = 1
  tint = new Color(1, 1, 1)
  tintAmt = 0
  glow = 0
  glowColor = new Color(1, 1, 1)
  // ballistic (casualties)
  flying = false
  knocked = false
  px = 0; py = 0; pz = 0; vx = 0; vy = 0; vz = 0; rz = 0; vrz = 0; landed = false
  fadeAt = Infinity
  fadeDur = 0.5
  doomed = false
  down = false
  private readonly mats: MeshStandardMaterial[] = []
  private readonly base: Color[] = []
  private readonly phase: number
  private bounced = false

  constructor(f: Fighter, side: SideName, facing: 1 | -1, scaleK: number, cx: number, dx: number, dz: number, phase: number, slotDx: number) {
    this.fighter = f; this.side = side; this.facing = facing
    this.commander = f.kind === 'commander'
    this.slotDx = slotDx
    this.phase = phase
    const kit = getKit(f.skin)
    // everyone is drawn at the same human scale here: a commander stands a head taller than a foot soldier, not twice the size
    // (on the map a commander is a bigger playing piece; 0.95 is the listed height of a commander on foot, mounted ones list more)
    const soldier = 0.55 * TROOP_SCALE * 3.5
    this.height = (isTroopSkin(f.skin) ? figureHeight(f.skin) * 3.5 : soldier * 1.2 * (figureHeight(f.skin) / 0.95)) * scaleK
    for (const part of kit.parts) {
      const m = (part.material as MeshStandardMaterial).clone()
      if (f.elite) m.color.multiply(col('#ffe9b0'))
      this.mats.push(m); this.base.push(m.color.clone())
      const mesh = new Mesh(part.geometry, m)
      mesh.frustumCulled = false
      this.pivot.add(mesh)
    }
    this.pivot.scale.setScalar(this.height)
    this.root.add(this.pivot)
    this.home.x = cx + facing * dx
    this.home.z = dz
    this.shadow = new Mesh(blobGeo, shadowMat())
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.renderOrder = 2
    this.apply(0)
  }
  /** Yaw: side-on with a slight turn toward the camera. */
  private yaw(): number { return this.facing * (Math.PI / 2 - 0.32) + this.yawOff }
  step(dt: number, time: number, now: number): void {
    if (this.flying) {
      this.vy -= 17 * dt
      this.px += this.vx * dt; this.py += this.vy * dt; this.pz += this.vz * dt
      this.rz = Math.min(1.5, this.rz + this.vrz * dt)
      if (this.py <= 0 && this.vy < 0) {
        this.py = 0
        if (!this.bounced && -this.vy > 2.2) { this.vy = -this.vy * 0.28; this.bounced = true; this.vx *= 0.6 } else { this.vy = 0; this.landed = true }
      }
      if (this.landed) { this.vx *= Math.max(0, 1 - 7 * dt); this.vz *= Math.max(0, 1 - 7 * dt); this.vrz = 0; if (Math.abs(this.vx) < 0.05) this.flying = false }
    }
    if (now > this.fadeAt) this.opacity = clamp01(1 - (now - this.fadeAt) / this.fadeDur)
    this.apply(time)
  }
  apply(time: number): void {
    const idle = Math.sin(time * 2.2 + this.phase)
    const hop = this.run > 0 ? Math.abs(Math.sin(time * (this.fighter.type === 'rider' ? 20 : 15) + this.phase)) * (this.fighter.type === 'rider' ? 0.1 : 0.16) * this.run * this.height * 0.5 : 0
    const down = this.down || this.flying || this.doomed && this.landed
    this.root.position.set(this.home.x + this.ox + this.px, this.oy + this.py + hop + (down ? 0 : idle * 0.012), this.home.z + this.oz + this.pz)
    this.root.rotation.y = this.yaw()
    this.pivot.rotation.x = this.lean - this.rz + (down ? 0 : idle * 0.012)
    this.pivot.rotation.z = this.roll
    this.pivot.scale.set(this.height, this.height * this.squash * (down ? 1 : 1 + idle * 0.008), this.height)
    this.root.visible = this.opacity > 0.01
    const sh = this.shadow
    sh.visible = this.root.visible
    const lift = Math.max(0, this.oy + this.py + hop)
    const sw = (this.fighter.type === 'rider' ? 1.9 : this.commander ? 1.4 : 1.0) * (this.height / 1.4) * (1 - Math.min(0.5, lift * 0.12)) * (this.rz > 0.6 ? 1.5 : 1)
    sh.position.set(this.home.x + this.ox + this.px, 0.025, this.home.z + this.oz + this.pz)
    sh.scale.set(sw * 1.5, sw * 1.1, 1)
    ;(sh.material as MeshBasicMaterial).opacity = 1
    const fade = this.opacity
    for (let i = 0; i < this.mats.length; i++) {
      const m = this.mats[i] as MeshStandardMaterial
      const b = this.base[i] as Color
      m.color.copy(b).lerp(this.tint, this.tintAmt)
      if (this.glow > 0.001) { m.emissive.copy(this.glowColor).multiplyScalar(this.glow); m.emissiveIntensity = 1 } else { m.emissive.setRGB(0, 0, 0) }
      m.opacity = fade
      m.transparent = fade < 0.999
    }
  }
  dispose(): void { for (const m of this.mats) m.dispose() }
  /** world position of a point on the figure (fraction of its height) */
  point(frac: number): { x: number; y: number; z: number } { return { x: this.home.x + this.ox + this.px, y: this.oy + this.py + this.height * frac, z: this.home.z + this.oz + this.pz } }
}

interface Tw { t0: number; dur: number; fn(k: number): void; ease: (k: number) => number; done: boolean }
interface Timed { t: number; fn(): void }
interface Env1 { c: Color; peak: number; t0: number; dur: number }

export class World {
  readonly spec: ClashSpec
  readonly opts: WorldOpts
  readonly group = new Group()
  readonly fx: FxKit
  readonly figs: Record<SideName, Figure[]> = { left: [], right: [] }
  readonly layout: { portrait: boolean; D: number; spread: number; fs: number; solo: boolean }
  readonly rnd: () => number
  readonly fell: Record<SideName, number> = { left: 0, right: 0 }
  /** planned advance (world x offset of a side's figures at rest after their last move) */
  readonly adv: Record<SideName, number> = { left: 0, right: 0 }
  env: Environment
  t = 0
  /** effective step (scaled) of the current sub-step */
  d = 0
  now = 0
  duration = 4
  finished = false
  hitstop = 0
  slow = 1
  /** timeline of the scene's own events */
  private timeline: Timed[] = []
  private tweens: Tw[] = []
  private flashes: Env1[] = []
  private tints: Env1[] = []
  private shakeAmp = 0
  private lightEnv: { c: Color; peak: number; t0: number; dur: number; x: number; y: number; z: number } | null = null
  private ringI = 0; private glowI = 0; private ribI = 0; private vineI = 0
  private readonly hemi: HemisphereLight
  private readonly sun: DirectionalLight
  private readonly rim: DirectionalLight
  private readonly flashLight: PointLight
  readonly owned: { dispose(): void }[] = []
  readonly screen = { r: 0, g: 0, b: 0, a: 0 }
  readonly tint = { r: 0, g: 0, b: 0, a: 0 }
  private camX = 0; private camPan = 0; private camPush = 0; private camY = 0; private camRoll = 0
  private camBase = { dist: 12, y: 2.9, look: 1.1, fov: 34 }
  readonly aura: { fig: Figure; sprite: Sprite; ring: Mesh; ringMat: MeshBasicMaterial; color: Color; amt: number }[] = []
  private fireClock = 0

  constructor(spec: ClashSpec, opts: WorldOpts) {
    this.spec = spec; this.opts = opts
    this.rnd = mulberry(spec.seed)
    this.fx = fxKit()
    this.fx.reset()
    const portrait = opts.aspect < 0.85
    const solo = spec.right === null
    this.layout = { portrait, D: portrait ? 2.2 : 3.7, spread: portrait ? 0.78 : 1, fs: portrait ? 1.12 : 1, solo }

    const left = spec.left, right = spec.right
    this.env = buildEnvironment(left.terrain, (right ?? left).terrain, spec.seed)
    this.group.add(this.env.group)
    this.group.add(this.fx.group)

    // lamplit dusk
    this.hemi = new HemisphereLight(0xc8b8ff, 0x7a5a3c, 1.55)
    this.sun = new DirectionalLight(0xffb878, 2.6)
    this.sun.position.set(-9, 7, 8)
    this.rim = new DirectionalLight(0x86a8ff, 1.2)
    this.rim.position.set(10, 5, -8)
    this.flashLight = new PointLight(0xffffff, 0, 24, 1.3)
    this.flashLight.position.set(0, 3, 3)
    this.group.add(this.hemi, this.sun, this.rim, this.flashLight)

    this.addSide('left', left)
    if (right) this.addSide('right', right)

    // camera framing from the aspect
    const halfView = solo ? 3.2 : this.layout.D + 2.35
    const vfov = portrait ? 46 : 34
    const tanH = Math.tan((vfov * Math.PI) / 360)
    const dist = Math.max(halfView / (tanH * opts.aspect), portrait ? 14 : 9.5)
    this.camBase = { dist, y: portrait ? 3.2 : 2.9, look: portrait ? 1.7 : 1.15, fov: vfov }
    this.camY = 0
  }

  private addSide(side: SideName, f: Fighter): void {
    const L = this.layout
    const facing: 1 | -1 = L.solo ? 1 : side === 'left' ? 1 : -1
    const cx = L.solo ? 0 : side === 'left' ? -L.D : L.D
    const sk = f.type === 'rider' ? 1.5 : 1
    const list: Figure[] = []
    if (f.kind === 'commander') {
      list.push(new Figure(f, side, facing, L.fs, cx, 0, 0, this.rnd() * 6, 0))
    } else {
      for (let i = 0; i < Math.min(10, f.before); i++) {
        const [dx, dz] = FORM[i] as [number, number]
        const ddx = dx * sk * L.spread, ddz = dz * (f.type === 'rider' ? 1.2 : 1) * L.spread
        list.push(new Figure(f, side, facing, L.fs, cx, ddx, ddz, this.rnd() * 6, ddx))
      }
    }
    for (const fig of list) { this.group.add(fig.shadow); this.group.add(fig.root) }
    this.figs[side] = list
    if (f.kind === 'commander') {
      const c = col(SIDE_COLOR[f.side])
      const mat = new SpriteMaterial({ map: glowTexture(), color: c.clone(), transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, fog: false })
      const sprite = new Sprite(mat)
      sprite.renderOrder = 3
      const rmat = new MeshBasicMaterial({ color: c.clone(), transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false, fog: false })
      const rgeo = new RingGeometry(0.85, 1, 48)
      const ring = new Mesh(rgeo, rmat)
      ring.rotation.x = -Math.PI / 2
      ring.renderOrder = 4
      const fig = list[0] as Figure
      this.group.add(sprite, ring)
      this.owned.push(mat, rmat, rgeo)
      this.aura.push({ fig, sprite, ring, ringMat: rmat, color: c.clone(), amt: 1 })
    }
  }

  // ------------------------------------------------------------ timeline
  at(t: number, fn: () => void): void {
    const e = { t, fn }
    let i = this.timeline.length
    while (i > 0 && (this.timeline[i - 1] as Timed).t > t) i--
    this.timeline.splice(i, 0, e)
  }
  tw(t0: number, dur: number, fn: (k: number) => void, ease: (k: number) => number = smooth): void {
    this.tweens.push({ t0, dur: Math.max(0.001, dur), fn, ease, done: false })
  }
  end(t: number): void { this.duration = t }
  sfx(t: number, id: string): void { this.at(t, () => this.opts.sfx(id)) }

  figsOf(side: SideName): Figure[] { return this.figs[side] }
  /** centre of a squad (x) */
  cx(side: SideName): number { return this.layout.solo ? 0 : side === 'left' ? -this.layout.D : this.layout.D }
  dirOf(side: SideName): 1 | -1 { return this.layout.solo ? 1 : side === 'left' ? 1 : -1 }
  /** x of a side's front line at rest */
  front(side: SideName): number {
    const fs = this.figs[side]
    let best = -9
    for (const f of fs) best = Math.max(best, f.slotDx)
    return this.cx(side) + this.dirOf(side) * Math.max(0.35, best + 0.15)
  }
  /** a point in the middle of a side's block at a given height fraction */
  mid(side: SideName, frac = 0.5): { x: number; y: number; z: number } {
    const fs = this.figs[side].filter((f) => !f.doomed)
    const list = fs.length ? fs : this.figs[side]
    const h = list.reduce((a, f) => a + f.height, 0) / Math.max(1, list.length)
    return { x: this.cx(side) + (list[0] ? list[0].ox : 0), y: h * frac, z: 0 }
  }

  // ------------------------------------------------------------ casualties
  /** The figures that will fall on a side: front rank first, chosen with the scene's own dice. */
  chooseCasualties(side: SideName, n: number): Figure[] {
    // a commander is one figure for all ten points of strength: a wound makes them flinch, only the defeat beat takes them down
    const scored = this.figs[side].filter((f) => !f.commander && !f.doomed).map((f) => ({ f, s: f.slotDx + (this.rnd() - 0.5) * 0.5 }))
    scored.sort((a, b) => b.s - a.s)
    const out = scored.slice(0, Math.max(0, Math.min(n, scored.length))).map((q) => q.f)
    for (const f of out) f.doomed = true
    return out
  }
  /** Knock a figure back and let it tumble. dir is the world x direction it flies. */
  knock(f: Figure, dir: number, power: number, now: number, up = 1, fade = 0.9): void {
    if (f.knocked) return // a figure falls once, whatever hits it
    f.knocked = true
    f.flying = true; f.landed = false
    f.vx = dir * power * (0.8 + this.rnd() * 0.5)
    f.vy = (3.2 + this.rnd() * 2.6) * up
    f.vz = (this.rnd() - 0.5) * 1.6
    f.vrz = 3.2 + this.rnd() * 3
    f.fadeAt = now + fade
    f.fadeDur = 0.55
    this.fell[f.side]++
  }
  /** a quick shove that returns */
  flinch(f: Figure, t0: number, dir: number, amount = 0.3): void {
    this.tw(t0, 0.32, (k) => { f.ox = dir * amount * Math.sin(k * Math.PI) ; f.lean = -0.18 * Math.sin(k * Math.PI) })
  }

  // ------------------------------------------------------------ screen and light
  flash(t0: number, hex: string, peak: number, dur: number): void {
    if (this.opts.reduced) return
    this.at(t0, () => this.flashes.push({ c: col(hex), peak, t0: this.t, dur }))
  }
  screenTint(t0: number, hex: string, peak: number, dur: number): void {
    if (this.opts.reduced) return
    this.at(t0, () => this.tints.push({ c: col(hex), peak, t0: this.t, dur }))
  }
  shake(t0: number, amp: number): void {
    if (this.opts.reduced) return
    this.at(t0, () => { this.shakeAmp = Math.max(this.shakeAmp, amp) })
  }
  stop(t0: number, ms = 70): void { this.at(t0, () => { this.hitstop = Math.max(this.hitstop, ms / 1000) }) }
  lightPulse(t0: number, hex: string, peak: number, dur: number, x: number, y: number, z: number): void {
    this.at(t0, () => { this.lightEnv = { c: col(hex), peak: this.opts.reduced ? peak * 0.4 : peak, t0: this.t, dur, x, y, z } })
  }
  push(t0: number, dur: number, to: number): void { const from = { v: 0 }; this.at(t0, () => { from.v = this.camPush }); this.tw(t0, dur, (k) => { this.camPush = lerp(from.v, to, k) }) }
  pan(t0: number, dur: number, to: number): void { const from = { v: 0 }; this.at(t0, () => { from.v = this.camPan }); this.tw(t0, dur, (k) => { this.camPan = lerp(from.v, to, k) }) }
  setSlow(t0: number, dur: number, to: number): void { const from = { v: 1 }; this.at(t0, () => { from.v = this.slow }); this.tw(t0, dur, (k) => { this.slow = lerp(from.v, to, k) }) }

  // ------------------------------------------------------------ effect helpers (absolute scene times)
  ring(t0: number, dur: number, x: number, y: number, z: number, r0: number, r1: number, hex: string, opacity = 0.9, vertical = false, sx = 1): void {
    const ring = this.fx.rings[this.ringI++ % this.fx.rings.length] as (typeof this.fx.rings)[number]
    const c = col(hex)
    this.tw(t0, dur, (k) => { ring.set(x, y, z, lerp(r0, r1, easeOutC(k)), k >= 1 ? 0 : opacity * (1 - k) * (1 - k * 0.3), c, vertical, sx) }, (k) => k)
  }
  glow(t0: number, dur: number, x: number, y: number, z: number, s0: number, s1: number, hex: string, opacity = 1, peakAt = 0.3): void {
    const g = this.fx.glows[this.glowI++ % this.fx.glows.length] as (typeof this.fx.glows)[number]
    const c = col(hex)
    this.tw(t0, dur, (k) => { const a = k < peakAt ? k / peakAt : 1 - (k - peakAt) / (1 - peakAt); g.set(x, y, z, lerp(s0, s1, easeOutC(k)), k >= 1 ? 0 : opacity * a, c) }, (k) => k)
  }
  /** a glow that follows a moving point */
  glowFollow(t0: number, dur: number, pos: (k: number) => { x: number; y: number; z: number }, size: number, hex: string, opacity = 1): void {
    const g = this.fx.glows[this.glowI++ % this.fx.glows.length] as (typeof this.fx.glows)[number]
    const c = col(hex)
    this.tw(t0, dur, (k) => { const p = pos(k); g.set(p.x, p.y, p.z, size * (0.85 + 0.15 * Math.sin(k * 60)), k >= 1 ? 0 : opacity, c) }, (k) => k)
  }
  sparks(x: number, y: number, z: number, n: number, hex: string, speed: number, dir = 0, spread = 1): void {
    const c = col(hex)
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2
      const s = speed * (0.4 + this.rnd() * 0.9)
      this.fx.sparks.emit(x, y, z, Math.cos(a) * s * spread + dir * speed * 0.5, Math.abs(Math.sin(a)) * s * 0.9 + speed * 0.15, (this.rnd() - 0.5) * s * 0.6, 0.28 + this.rnd() * 0.32, c)
    }
  }
  burst(x: number, y: number, z: number, n: number, p: { c0: string; c1?: string; speed: number; up?: number; ttl: number; s0: number; s1?: number; grav?: number; drag?: number; a0?: number; soft?: boolean; dirX?: number; flat?: boolean }): void {
    const pool = p.soft ? this.fx.soft : this.fx.glow
    const c0 = col(p.c0), c1 = col(p.c1 ?? p.c0)
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * Math.PI * 2
      const el = p.flat ? 0 : (this.rnd() - 0.3) * 1.6
      const s = p.speed * (0.35 + this.rnd() * 0.8)
      pool.emit({ x: x + (this.rnd() - 0.5) * 0.3, y, z: z + (this.rnd() - 0.5) * 0.3, vx: Math.cos(a) * s * Math.cos(el) + (p.dirX ?? 0), vy: (p.flat ? 0.3 : Math.sin(el) * s) + (p.up ?? 0) * (0.5 + this.rnd()), vz: Math.sin(a) * s * Math.cos(el) * 0.6, ttl: p.ttl * (0.6 + this.rnd() * 0.7), s0: p.s0 * (0.7 + this.rnd() * 0.6), s1: (p.s1 ?? p.s0) * (0.7 + this.rnd() * 0.6), c0, c1, a0: p.a0 ?? 1, a1: 0, grav: p.grav ?? 0, drag: p.drag ?? 1.5 })
    }
  }
  dust(x: number, z: number, n: number, scale = 1, dirX = 0): void {
    this.burst(x, 0.1, z, n, { c0: '#cdb48a', c1: '#8a7456', speed: 1.6 * scale, up: 0.6, ttl: 0.9, s0: 0.35 * scale, s1: 0.95 * scale, grav: -0.3, drag: 2.4, a0: 0.55, soft: true, dirX, flat: true })
  }
  /** crescent trail: an arc in the camera plane, sweeping from a0 to a1 */
  slash(t0: number, dur: number, cx: number, cy: number, cz: number, rx: number, ry: number, a0: number, a1: number, width: number, hex: string, hot = '#ffffff'): void {
    const rib = this.fx.ribbons[this.ribI++ % this.fx.ribbons.length] as (typeof this.fx.ribbons)[number]
    const c = col(hex), h = col(hot)
    const pts = new Float32Array(26 * 3)
    const cc = new Color()
    this.tw(t0, dur, (k) => {
      if (k >= 1) { rib.hide(); return }
      const p = easeOutC(Math.min(1, k / 0.5))
      const n = 20
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1)) * p
        const a = lerp(a0, a1, u)
        pts[i * 3] = cx + Math.cos(a) * rx; pts[i * 3 + 1] = cy + Math.sin(a) * ry; pts[i * 3 + 2] = cz
      }
      const fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5
      cc.copy(c).lerp(h, 0.55)
      rib.set(pts, n, (u) => width * (0.15 + 0.85 * Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * u))), cc, (u) => Math.pow(u, 1.4) * 1.15 * fade)
    }, (k) => k)
  }
  nextVine(): (typeof this.fx.vines)[number] { return this.fx.vines[this.vineI++ % this.fx.vines.length] as (typeof this.fx.vines)[number] }
  nextRibbon(): (typeof this.fx.ribbons)[number] { return this.fx.ribbons[this.ribI++ % this.fx.ribbons.length] as (typeof this.fx.ribbons)[number] }
  /** a straight streak (lance glint, thrust line) */
  streak(t0: number, dur: number, x0: number, y0: number, x1: number, y1: number, z: number, width: number, hex: string): void {
    const rib = this.fx.ribbons[this.ribI++ % this.fx.ribbons.length] as (typeof this.fx.ribbons)[number]
    const c = col(hex)
    const pts = new Float32Array(8 * 3)
    this.tw(t0, dur, (k) => {
      if (k >= 1) { rib.hide(); return }
      const p = easeOutC(Math.min(1, k / 0.35))
      const tail = Math.min(1, Math.max(0, (k - 0.2) / 0.8))
      for (let i = 0; i < 8; i++) { const u = lerp(tail * p, p, i / 7); pts[i * 3] = lerp(x0, x1, u); pts[i * 3 + 1] = lerp(y0, y1, u); pts[i * 3 + 2] = z }
      rib.set(pts, 8, (u) => width * (0.3 + 0.7 * u), c, (u) => (0.4 + 1.4 * u) * (1 - k * 0.6))
    }, (k) => k)
  }
  /** a bolt of lightning between two points, flickering */
  bolt(t0: number, dur: number, x0: number, y0: number, x1: number, y1: number, z: number, hex: string, width = 0.16, forks = 2): void {
    const main = this.fx.ribbons[this.ribI++ % this.fx.ribbons.length] as (typeof this.fx.ribbons)[number]
    const fr: (typeof main)[] = []
    for (let i = 0; i < forks; i++) fr.push(this.fx.ribbons[this.ribI++ % this.fx.ribbons.length] as (typeof main))
    const c = col(hex)
    const white = col('#ffffff')
    const cc = new Color()
    const pts = new Float32Array(28 * 3)
    const jag = (rb: typeof main, ax: number, ay: number, bx: number, by: number, seed: number, w: number, amp: number, bright: number): void => {
      const r = mulberry(seed)
      const n = 14
      const dx = bx - ax, dy = by - ay
      const l = Math.hypot(dx, dy) || 1
      const nx = -dy / l, ny = dx / l
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1)
        const j = i === 0 || i === n - 1 ? 0 : (r() - 0.5) * 2 * amp
        pts[i * 3] = ax + dx * u + nx * j; pts[i * 3 + 1] = ay + dy * u + ny * j; pts[i * 3 + 2] = z
      }
      cc.copy(c).lerp(white, 0.6)
      rb.set(pts, n, (u) => w * (1 - u * 0.4), cc, () => bright)
    }
    this.tw(t0, dur, (k) => {
      if (k >= 1) { main.hide(); for (const f of fr) f.hide(); return }
      const frame = Math.floor(k * dur * 18)
      const fade = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3
      const flick = 0.7 + 0.5 * ((frame * 7) % 3 === 0 ? 1 : 0.3)
      jag(main, x0, y0, x1, y1, this.spec.seed + frame * 31, width, 0.5, 1.6 * fade * flick)
      fr.forEach((f, i) => {
        const u = 0.3 + i * 0.28
        const sx = lerp(x0, x1, u), sy = lerp(y0, y1, u)
        const side = i % 2 === 0 ? 1 : -1
        jag(f, sx, sy, sx + side * (1.2 + i * 0.4), sy - Math.abs(y1 - y0) * 0.35, this.spec.seed + frame * 57 + i, width * 0.55, 0.3, 1.1 * fade * flick)
      })
    }, (k) => k)
  }
  /** a generic one-shot callback each sub-step while t is in [t0, t0+dur) (emitters) */
  each(t0: number, dur: number, fn: (k: number, d: number) => void): void { this.tw(t0, dur, (k) => { if (k < 1) fn(k, this.d) }, (k) => k) }

  /** Numbers drained or gained on a side, one pip at a time. */
  pips(side: SideName, t0: number, from: number, to: number, step = 0.09): void {
    const n = Math.abs(from - to)
    for (let i = 1; i <= n; i++) this.at(t0 + (i - 1) * step, () => this.opts.ui.pips(side, from + (to > from ? i : -i)))
  }

  // ------------------------------------------------------------ run
  update(dtReal: number): void {
    if (this.finished) return
    let rem = Math.min(dtReal, 0.25)
    while (rem > 1e-6 && !this.finished) { const h = Math.min(rem, 1 / 60); rem -= h; this.sub(h) }
    this.visuals()
  }
  /** Advance deterministically to scene time t (review captures). */
  seek(t: number): void {
    let guard = 0
    while (this.t < t && guard++ < 20000 && !this.finished) this.sub(1 / 60)
    this.visuals()
  }
  private sub(h: number): void {
    let k = this.opts.speed * this.slow
    if (this.hitstop > 0) { this.hitstop -= h; k *= 0.03 }
    const d = h * k
    this.d = d
    this.t += d
    this.now = this.t
    while (this.timeline.length && (this.timeline[0] as Timed).t <= this.t) (this.timeline.shift() as Timed).fn()
    for (const tw of this.tweens) {
      if (tw.done || this.t < tw.t0) continue
      const k0 = (this.t - tw.t0) / tw.dur
      if (k0 >= 1) { tw.fn(tw.ease(1)); tw.done = true } else tw.fn(tw.ease(k0))
    }
    for (const side of ['left', 'right'] as SideName[]) for (const f of this.figs[side]) f.step(d, this.t, this.now)
    // ambient: fires
    this.fireClock += d
    for (const f of this.env.fires) {
      if (this.rnd() < 0.55) this.fx.glow.emit({ x: f.x + (this.rnd() - 0.5) * 0.14, y: f.y, z: f.z, vx: (this.rnd() - 0.5) * 0.3, vy: 0.7 + this.rnd() * 0.6, vz: 0, ttl: 0.55, s0: f.size * 0.7, s1: f.size * 0.15, c0: col('#ffb84a'), c1: col('#ff4a10'), a0: 0.9, a1: 0 })
    }
    // commander aura motes
    for (const a of this.aura) if (a.amt > 0.2 && this.rnd() < 0.4) {
      const p = a.fig.point(0)
      this.fx.glow.emit({ x: p.x + (this.rnd() - 0.5) * 1.1, y: 0.1, z: p.z + (this.rnd() - 0.5) * 0.8, vy: 0.9 + this.rnd() * 0.8, ttl: 1.2, s0: 0.09, s1: 0.03, c0: a.color, a0: 0.8, a1: 0 })
    }
    this.fx.update(d)
    this.shakeAmp *= Math.exp(-8 * h)
    if (this.t >= this.duration) this.finished = true
  }
  private visuals(): void {
    // auras follow their commanders
    for (const a of this.aura) {
      const p = a.fig.point(0)
      const pulse = 0.85 + 0.15 * Math.sin(this.t * 3)
      const h = a.fig.height
      a.sprite.position.set(p.x, h * 0.55, p.z - 0.4)
      a.sprite.scale.set(h * 1.9 * pulse, h * 1.9 * pulse, 1)
      ;(a.sprite.material as SpriteMaterial).opacity = (0.4 + 0.2 * pulse) * a.amt * (a.fig.opacity)
      a.ring.position.set(p.x, 0.05, p.z)
      a.ring.scale.setScalar(h * 0.55 * pulse)
      a.ringMat.opacity = 0.55 * a.amt * a.fig.opacity
    }
    // screen flash and tint envelopes
    this.screen.a = 0; this.tint.a = 0
    const env = (list: Env1[], out: { r: number; g: number; b: number; a: number }): void => {
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i] as Env1
        const k = (this.t - e.t0) / e.dur
        if (k >= 1) { list.splice(i, 1); continue }
        const a = e.peak * (k < 0.12 ? k / 0.12 : Math.pow(1 - (k - 0.12) / 0.88, 2))
        if (a > out.a) { out.a = a; out.r = e.c.r; out.g = e.c.g; out.b = e.c.b }
      }
    }
    env(this.flashes, this.screen); env(this.tints, this.tint)
    // light pulse
    const le = this.lightEnv
    if (le) {
      const k = (this.t - le.t0) / le.dur
      if (k >= 1) { this.lightEnv = null; this.flashLight.intensity = 0 } else {
        this.flashLight.color.copy(le.c)
        this.flashLight.position.set(le.x, le.y, le.z)
        this.flashLight.intensity = le.peak * (k < 0.1 ? k / 0.1 : Math.pow(1 - (k - 0.1) / 0.9, 2))
      }
    } else this.flashLight.intensity = 0
  }

  /** Put the scene lights/fog in the host scene and the camera in place. */
  mount(scene: Scene): void {
    scene.add(this.group)
    scene.fog = new Fog(this.env.fog.getHex(), 22, 70)
    scene.background = new Color('#2a2448')
  }
  applyCamera(cam: PerspectiveCamera, pxHeight: number): void {
    const b = this.camBase
    const shake = this.opts.reduced ? 0 : this.shakeAmp
    const sx = (Math.sin(this.t * 91) + Math.sin(this.t * 53 + 1)) * 0.5 * shake * 0.07
    const sy = (Math.sin(this.t * 77 + 2) + Math.sin(this.t * 41)) * 0.5 * shake * 0.07
    const drift = Math.sin(this.t * 0.5) * 0.12 + this.t * 0.03
    const dist = b.dist * (1 - 0.2 * this.camPush) - this.t * 0.03
    cam.fov = b.fov
    cam.position.set(this.camPan * 0.6 + drift + sx, b.y + sy + this.camY - this.camPush * 0.25, dist)
    cam.lookAt(this.camPan, b.look - this.camPush * 0.1, 0)
    cam.rotateZ(sx * 0.08 + this.camRoll)
    cam.updateProjectionMatrix()
    this.fx.setScale(pxHeight / (2 * Math.tan((b.fov * Math.PI) / 360)))
    void this.camX
  }

  dispose(): void {
    this.group.removeFromParent()
    this.env.dispose()
    for (const s of ['left', 'right'] as SideName[]) for (const f of this.figs[s]) f.dispose()
    for (const o of this.owned) o.dispose()
    this.fx.reset()
    this.timeline.length = 0; this.tweens.length = 0
  }
}
export type { Material }
void lerp
