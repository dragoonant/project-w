// Orbit-style board camera (rule 27). Mouse: wheel zooms toward the cursor, right-drag rotates and tilts, middle-drag pans, left picks (left-drag pans until a
// middle press shows the mouse has one; remembered in localStorage). Touch: one finger pans, two pinch and twist. A press that moves less than 7 px is a tap.
import { PerspectiveCamera, Raycaster, Vector2, Vector3, type Mesh } from 'three'

export const MIDDLE_KEY = 'pw-mouse-middle'
const TAP_SLOP = 7
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

export interface View { tx: number; tz: number; az: number; theta: number; dist: number }

export class BoardCamera {
  view: View = { tx: 0, tz: 0, az: 0, theta: 0.95, dist: 16 }
  goal: View = { ...this.view }
  home: View = { ...this.view }
  saved: View | null = null
  minDist = 3.4
  maxDist = 30
  lim = { x: 8, z: 6 }
  surfaceY = 0.34
  pickables: () => Mesh[] = () => []
  onTap: (cx: number, cy: number) => void = () => {}
  onHover: (cx: number, cy: number) => void = () => {}
  onLeave: () => void = () => {}
  interactive = true
  leftPans: boolean
  private pointers = new Map<number, { x: number; y: number; type: string; button: number; sx: number; sy: number; moved: boolean }>()
  private ray = new Raycaster()
  private ndc = new Vector2()
  private pinch: { d: number; a: number; mx: number; my: number } | null = null
  private cleanup: (() => void) | null = null

  constructor(readonly camera: PerspectiveCamera, readonly dom: HTMLElement) {
    let seen = false
    try { seen = localStorage.getItem(MIDDLE_KEY) === '1' } catch { /* private mode */ }
    this.leftPans = !seen
  }

  setHome(v: View): void {
    this.home = { ...v }
    this.view = { ...v }
    this.goal = { ...v }
    this.saved = null
    this.apply()
  }

  private rect(): DOMRect { return this.dom.getBoundingClientRect() }

  apply(): void {
    const v = this.view
    const st = Math.sin(v.theta)
    this.camera.position.set(v.tx + v.dist * st * Math.sin(v.az), this.surfaceY + v.dist * Math.cos(v.theta), v.tz + v.dist * st * Math.cos(v.az))
    this.camera.lookAt(v.tx, this.surfaceY, v.tz)
    this.camera.updateMatrixWorld(true)
  }

  private clampView(v: View): void {
    v.tx = clamp(v.tx, -this.lim.x, this.lim.x)
    v.tz = clamp(v.tz, -this.lim.z, this.lim.z)
    v.theta = clamp(v.theta, 0.22, 1.28)
    v.dist = clamp(v.dist, this.minDist, this.maxDist)
  }

  /** The table point (y = surface) under a client pixel. */
  ground(cx: number, cy: number): Vector3 | null {
    const r = this.rect()
    this.ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
    const o = this.ray.ray.origin
    const d = this.ray.ray.direction
    if (d.y > -0.01) return null
    const t = (this.surfaceY - o.y) / d.y
    return new Vector3(o.x + d.x * t, this.surfaceY, o.z + d.z * t)
  }

  /** The tile index under a client pixel by the tiles' own raycast (never a model). */
  pickIndex(cx: number, cy: number): number | null {
    const r = this.rect()
    this.ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
    const hits = this.ray.intersectObjects(this.pickables(), false)
    const h = hits[0]
    return h && h.instanceId !== undefined ? h.instanceId : null
  }

  private userMoved(): void { this.saved = null }

  /** Move the camera so the ground point `anchor` stays under the pixel (cx, cy). */
  private holdPoint(anchor: Vector3, cx: number, cy: number): void {
    for (let i = 0; i < 3; i++) {
      const g = this.ground(cx, cy)
      if (!g) return
      this.view.tx += anchor.x - g.x
      this.view.tz += anchor.z - g.z
      this.clampView(this.view)
      this.apply()
    }
    this.goal = { ...this.view }
  }

  // ---------------------------------------------------------------- programmatic
  focus(tx: number, tz: number, dist: number, theta?: number): void {
    if (!this.saved) this.saved = { ...this.goal }
    this.goal = { ...this.goal, tx: clamp(tx, -this.lim.x, this.lim.x), tz: clamp(tz, -this.lim.z, this.lim.z), dist: clamp(Math.min(dist, this.goal.dist), this.minDist, this.maxDist), theta: theta ?? this.goal.theta }
  }
  release(): void { if (this.saved) { this.goal = { ...this.saved }; this.saved = null } }
  panTo(tx: number, tz: number): void { this.goal = { ...this.goal, tx: clamp(tx, -this.lim.x, this.lim.x), tz: clamp(tz, -this.lim.z, this.lim.z) } }
  reset(): void { this.goal = { ...this.home }; this.saved = null }
  setView(p: Partial<View>): void { this.view = { ...this.view, ...p }; this.clampView(this.view); this.goal = { ...this.view }; this.saved = null; this.apply() }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 6)
    const v = this.view
    const g = this.goal
    let moved = false
    for (const key of ['tx', 'tz', 'az', 'theta', 'dist'] as const) {
      const d = g[key] - v[key]
      if (Math.abs(d) > 1e-4) { v[key] += Math.abs(d) < 0.002 ? d : d * k; moved = true }
    }
    if (moved) this.apply()
  }

  // ---------------------------------------------------------------- input
  attach(): void {
    const el = this.dom
    const down = (e: PointerEvent): void => {
      if (!this.interactive) return
      if (e.pointerType === 'mouse' && e.button === 1) {
        e.preventDefault()
        this.leftPans = false
        try { localStorage.setItem(MIDDLE_KEY, '1') } catch { /* private mode */ }
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType, button: e.button, sx: e.clientX, sy: e.clientY, moved: false })
      try { el.setPointerCapture(e.pointerId) } catch { /* synthetic */ }
      if (this.pointers.size === 2) this.beginPinch()
    }
    const move = (e: PointerEvent): void => {
      const p = this.pointers.get(e.pointerId)
      if (!p) { if (e.pointerType === 'mouse' && this.interactive) this.onHover(e.clientX, e.clientY); return }
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      const cx = e.clientX
      const cy = e.clientY
      p.x = cx; p.y = cy
      if (Math.hypot(cx - p.sx, cy - p.sy) > TAP_SLOP) p.moved = true
      if (this.pointers.size >= 2) { for (const q of this.pointers.values()) q.moved = true; this.pinchStep(); return }
      if (!p.moved) return
      if (p.type === 'mouse' && p.button === 2) {
        this.view.az -= dx * 0.006
        this.view.theta = clamp(this.view.theta + dy * 0.005, 0.22, 1.28)
        this.goal = { ...this.view }
        this.userMoved(); this.apply()
        return
      }
      const pans = p.type !== 'mouse' || p.button === 1 || (p.button === 0 && this.leftPans)
      if (pans) {
        const a = this.ground(cx - dx, cy - dy)
        if (a) this.holdPoint(a, cx, cy)
        this.userMoved()
      }
    }
    const up = (e: PointerEvent): void => {
      const p = this.pointers.get(e.pointerId)
      if (!p) return
      this.pointers.delete(e.pointerId)
      this.pinch = null
      if (this.pointers.size === 0 && !p.moved && e.button === 0 && this.interactive) this.onTap(e.clientX, e.clientY)
    }
    const cancel = (e: PointerEvent): void => { this.pointers.delete(e.pointerId); this.pinch = null }
    const wheel = (e: WheelEvent): void => {
      if (!this.interactive) return
      e.preventDefault()
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const anchor = this.ground(e.clientX, e.clientY)
      this.view.dist = clamp(this.view.dist * Math.exp(px * 0.0012), this.minDist, this.maxDist)
      this.apply()
      if (anchor) this.holdPoint(anchor, e.clientX, e.clientY)
      this.goal = { ...this.view }
      this.userMoved()
    }
    const leave = (): void => this.onLeave()
    const ctx = (e: Event): void => e.preventDefault()
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', ctx)
    el.addEventListener('auxclick', ctx)
    this.cleanup = () => {
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel); el.removeEventListener('pointerleave', leave); el.removeEventListener('wheel', wheel)
      el.removeEventListener('contextmenu', ctx); el.removeEventListener('auxclick', ctx)
    }
  }
  detach(): void { this.cleanup?.(); this.cleanup = null }

  private two(): [{ x: number; y: number }, { x: number; y: number }] | null {
    const a = [...this.pointers.values()]
    return a.length >= 2 ? [a[0] as { x: number; y: number }, a[1] as { x: number; y: number }] : null
  }
  private beginPinch(): void {
    const t = this.two()
    if (!t) return
    this.pinch = { d: Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y), a: Math.atan2(t[1].y - t[0].y, t[1].x - t[0].x), mx: (t[0].x + t[1].x) / 2, my: (t[0].y + t[1].y) / 2 }
  }
  private pinchStep(): void {
    const t = this.two()
    const pr = this.pinch
    if (!t || !pr) return
    const d = Math.hypot(t[0].x - t[1].x, t[0].y - t[1].y)
    const a = Math.atan2(t[1].y - t[0].y, t[1].x - t[0].x)
    const mx = (t[0].x + t[1].x) / 2
    const my = (t[0].y + t[1].y) / 2
    const anchor = this.ground(pr.mx, pr.my)
    if (d > 1 && pr.d > 1) this.view.dist = clamp(this.view.dist * (pr.d / d), this.minDist, this.maxDist)
    let da = a - pr.a
    if (da > Math.PI) da -= Math.PI * 2
    if (da < -Math.PI) da += Math.PI * 2
    this.view.az -= da
    this.apply()
    if (anchor) this.holdPoint(anchor, mx, my)
    this.goal = { ...this.view }
    this.userMoved()
    this.pinch = { d, a, mx, my }
  }
}
