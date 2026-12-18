// Persistent effect kit of the battle scene: particle pools, spark lines, ribbons, rings, glow sprites. Built once, reset and reused by every scene
// (so a long battle allocates nothing per clash). Everything is driven from the world's per-frame update; nothing here touches React.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  NormalBlending, Object3D, PlaneGeometry, Points, RingGeometry, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Texture, Vector3,
} from 'three'

const colorCache = new Map<string, Color>()
export const col = (hex: string): Color => { let c = colorCache.get(hex); if (!c) { c = new Color(hex); colorCache.set(hex, c) } return c }
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
export const smooth = (t: number): number => { const x = clamp01(t); return x * x * (3 - 2 * x) }
export const easeOutC = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3)
export const easeInQ = (t: number): number => { const x = clamp01(t); return x * x }
export const easeInOut = (t: number): number => { const x = clamp01(t); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2 }

// ---------------------------------------------------------------- textures
function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, srgb = true): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d') as CanvasRenderingContext2D, size)
  const t = new CanvasTexture(c)
  if (srgb) t.colorSpace = SRGBColorSpace
  return t
}
let glowTex: CanvasTexture | null = null
export const glowTexture = (): CanvasTexture => (glowTex ??= canvasTex(128, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, s, s)
}))
let blobTex: CanvasTexture | null = null
export const blobTexture = (): CanvasTexture => (blobTex ??= canvasTex(64, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  r.addColorStop(0, 'rgba(0,0,0,0.7)'); r.addColorStop(0.55, 'rgba(0,0,0,0.35)'); r.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = r; g.fillRect(0, 0, s, s)
}))
let runeTex: CanvasTexture | null = null
export const runeTexture = (): CanvasTexture => (runeTex ??= canvasTex(512, (g, s) => {
  const c = s / 2
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'
  const ring = (r: number, w: number): void => { g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke() }
  ring(c * 0.96, 5); ring(c * 0.86, 2.5); ring(c * 0.58, 3); ring(c * 0.52, 1.5)
  // glyph ticks between the outer rings
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r0 = c * 0.62, r1 = c * 0.84
    g.lineWidth = i % 3 === 0 ? 4 : 2
    g.beginPath()
    if (i % 2 === 0) { g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1) } else {
      g.moveTo(c + Math.cos(a - 0.07) * r1, c + Math.sin(a - 0.07) * r1); g.lineTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a + 0.07) * r1, c + Math.sin(a + 0.07) * r1)
    }
    g.stroke()
  }
  // inner hexagram
  g.lineWidth = 3
  for (const off of [0, Math.PI / 3]) {
    g.beginPath()
    for (let i = 0; i < 3; i++) { const a = off + (i / 3) * Math.PI * 2 - Math.PI / 2; const x = c + Math.cos(a) * c * 0.5, y = c + Math.sin(a) * c * 0.5; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y) }
    g.closePath(); g.stroke()
  }
  g.beginPath(); g.arc(c, c, c * 0.07, 0, Math.PI * 2); g.fill()
}))
let columnTex: CanvasTexture | null = null
export const columnTexture = (): CanvasTexture => (columnTex ??= canvasTex(128, (g, s) => {
  const gr = g.createLinearGradient(0, 0, 0, s)
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,1)')
  g.fillStyle = gr; g.fillRect(0, 0, s, s)
  const gx = g.createLinearGradient(0, 0, s, 0)
  gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.5, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)')
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = gx; g.fillRect(0, 0, s, s)
}))

// ---------------------------------------------------------------- point pool
const POINT_VS = `
attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vColor;
void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = max(aSize * uScale / max(0.1, -mv.z), 0.0); gl_Position = projectionMatrix * mv; }`
const POINT_FS = `
varying vec4 vColor;
void main(){ vec2 c = gl_PointCoord*2.0-1.0; float d = dot(c,c); if (d > 1.0) discard; float a = pow(1.0 - d, 1.5); gl_FragColor = vec4(vColor.rgb, vColor.a * a);
#include <colorspace_fragment>
}`

export interface Emit {
  x: number; y: number; z: number
  vx?: number; vy?: number; vz?: number
  ttl: number
  s0: number; s1?: number
  c0: Color; c1?: Color
  a0?: number; a1?: number
  grav?: number; drag?: number
}

export class PointPool {
  readonly points: Points
  private readonly cap: number
  private next = 0
  private pos: Float32Array; private vel: Float32Array; private age: Float32Array; private ttl: Float32Array
  private s0: Float32Array; private s1: Float32Array; private c0: Float32Array; private c1: Float32Array; private a0: Float32Array; private a1: Float32Array; private grav: Float32Array; private drag: Float32Array
  private colA: Float32Array; private sizeA: Float32Array
  private readonly material: ShaderMaterial
  private readonly geo = new BufferGeometry()

  constructor(cap: number, additive: boolean) {
    this.cap = cap
    const f = (n: number): Float32Array => new Float32Array(cap * n)
    this.pos = f(3); this.vel = f(3); this.age = f(1); this.ttl = f(1); this.s0 = f(1); this.s1 = f(1); this.c0 = f(3); this.c1 = f(3); this.a0 = f(1); this.a1 = f(1); this.grav = f(1); this.drag = f(1)
    this.colA = f(4); this.sizeA = f(1)
    this.ttl.fill(0); this.age.fill(1)
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage))
    this.geo.setAttribute('aColor', new BufferAttribute(this.colA, 4).setUsage(DynamicDrawUsage))
    this.geo.setAttribute('aSize', new BufferAttribute(this.sizeA, 1).setUsage(DynamicDrawUsage))
    this.material = new ShaderMaterial({ uniforms: { uScale: { value: 1000 } }, vertexShader: POINT_VS, fragmentShader: POINT_FS, transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending })
    this.points = new Points(this.geo, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = additive ? 20 : 10
  }
  setScale(s: number): void { this.material.uniforms.uScale!.value = s }
  clear(): void { this.ttl.fill(0); this.age.fill(1); this.colA.fill(0); this.sizeA.fill(0); this.flag() }
  emit(e: Emit): void {
    const i = this.next
    this.next = (this.next + 1) % this.cap
    const p = i * 3
    this.pos[p] = e.x; this.pos[p + 1] = e.y; this.pos[p + 2] = e.z
    this.vel[p] = e.vx ?? 0; this.vel[p + 1] = e.vy ?? 0; this.vel[p + 2] = e.vz ?? 0
    this.age[i] = 0; this.ttl[i] = Math.max(0.01, e.ttl)
    this.s0[i] = e.s0; this.s1[i] = e.s1 ?? e.s0
    const c1 = e.c1 ?? e.c0
    this.c0[p] = e.c0.r; this.c0[p + 1] = e.c0.g; this.c0[p + 2] = e.c0.b
    this.c1[p] = c1.r; this.c1[p + 1] = c1.g; this.c1[p + 2] = c1.b
    this.a0[i] = e.a0 ?? 1; this.a1[i] = e.a1 ?? 0
    this.grav[i] = e.grav ?? 0; this.drag[i] = e.drag ?? 0
  }
  private flag(): void { (this.geo.getAttribute('position') as BufferAttribute).needsUpdate = true; (this.geo.getAttribute('aColor') as BufferAttribute).needsUpdate = true; (this.geo.getAttribute('aSize') as BufferAttribute).needsUpdate = true }
  update(dt: number): void {
    for (let i = 0; i < this.cap; i++) {
      const ttl = this.ttl[i] as number
      if (ttl <= 0) continue
      const age = (this.age[i] as number) + dt
      this.age[i] = age
      const k = age / ttl
      if (k >= 1) { this.ttl[i] = 0; this.colA[i * 4 + 3] = 0; this.sizeA[i] = 0; continue }
      const p = i * 3
      const drag = Math.max(0, 1 - (this.drag[i] as number) * dt)
      this.vel[p] = (this.vel[p] as number) * drag; this.vel[p + 1] = ((this.vel[p + 1] as number) - (this.grav[i] as number) * dt) * drag; this.vel[p + 2] = (this.vel[p + 2] as number) * drag
      this.pos[p] = (this.pos[p] as number) + (this.vel[p] as number) * dt
      this.pos[p + 1] = (this.pos[p + 1] as number) + (this.vel[p + 1] as number) * dt
      this.pos[p + 2] = (this.pos[p + 2] as number) + (this.vel[p + 2] as number) * dt
      const c = i * 4
      this.colA[c] = lerp(this.c0[p] as number, this.c1[p] as number, k)
      this.colA[c + 1] = lerp(this.c0[p + 1] as number, this.c1[p + 1] as number, k)
      this.colA[c + 2] = lerp(this.c0[p + 2] as number, this.c1[p + 2] as number, k)
      this.colA[c + 3] = lerp(this.a0[i] as number, this.a1[i] as number, k)
      this.sizeA[i] = lerp(this.s0[i] as number, this.s1[i] as number, k)
    }
    this.flag()
  }
}

// ---------------------------------------------------------------- spark lines (steel sparks: short bright streaks)
export class SparkLines {
  readonly lines: LineSegments
  private cap: number
  private next = 0
  private p: Float32Array; private v: Float32Array; private age: Float32Array; private ttl: Float32Array; private c: Float32Array; private g: Float32Array
  private posA: Float32Array; private colA: Float32Array
  constructor(cap: number) {
    this.cap = cap
    this.p = new Float32Array(cap * 3); this.v = new Float32Array(cap * 3); this.age = new Float32Array(cap).fill(1); this.ttl = new Float32Array(cap); this.c = new Float32Array(cap * 3); this.g = new Float32Array(cap)
    this.posA = new Float32Array(cap * 6); this.colA = new Float32Array(cap * 6)
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(this.posA, 3).setUsage(DynamicDrawUsage))
    geo.setAttribute('color', new BufferAttribute(this.colA, 3).setUsage(DynamicDrawUsage))
    this.lines = new LineSegments(geo, new LineBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false }))
    this.lines.frustumCulled = false
    this.lines.renderOrder = 21
  }
  clear(): void { this.ttl.fill(0); this.colA.fill(0); this.posA.fill(0); this.flag() }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, ttl: number, c: Color, grav = 9): void {
    const i = this.next; this.next = (this.next + 1) % this.cap
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz
    this.age[i] = 0; this.ttl[i] = ttl; this.c[i * 3] = c.r; this.c[i * 3 + 1] = c.g; this.c[i * 3 + 2] = c.b; this.g[i] = grav
  }
  private flag(): void { (this.lines.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true; (this.lines.geometry.getAttribute('color') as BufferAttribute).needsUpdate = true }
  update(dt: number): void {
    for (let i = 0; i < this.cap; i++) {
      const ttl = this.ttl[i] as number
      if (ttl <= 0) continue
      const age = (this.age[i] as number) + dt
      this.age[i] = age
      const k = age / ttl
      const o = i * 6
      if (k >= 1) { this.ttl[i] = 0; this.colA.fill(0, o, o + 6); this.posA.fill(0, o, o + 6); continue }
      const q = i * 3
      this.v[q + 1] = (this.v[q + 1] as number) - (this.g[i] as number) * dt
      this.p[q] = (this.p[q] as number) + (this.v[q] as number) * dt; this.p[q + 1] = (this.p[q + 1] as number) + (this.v[q + 1] as number) * dt; this.p[q + 2] = (this.p[q + 2] as number) + (this.v[q + 2] as number) * dt
      const f = 1 - k
      this.posA[o] = this.p[q] as number; this.posA[o + 1] = this.p[q + 1] as number; this.posA[o + 2] = this.p[q + 2] as number
      this.posA[o + 3] = (this.p[q] as number) - (this.v[q] as number) * 0.045; this.posA[o + 4] = (this.p[q + 1] as number) - (this.v[q + 1] as number) * 0.045; this.posA[o + 5] = (this.p[q + 2] as number) - (this.v[q + 2] as number) * 0.045
      for (let j = 0; j < 3; j++) { this.colA[o + j] = (this.c[q + j] as number) * f * 1.6; this.colA[o + 3 + j] = (this.c[q + j] as number) * f * 0.2 }
    }
    this.flag()
  }
}

// ---------------------------------------------------------------- ribbons (camera-facing strips in the XY plane: slashes, bolts, arrow trails)
const ribbonMaterial = (): MeshBasicMaterial => new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
export class Ribbon {
  readonly mesh: Mesh
  private readonly max: number
  private readonly posA: Float32Array
  private readonly colA: Float32Array
  constructor(max: number, material: MeshBasicMaterial) {
    this.max = max
    this.posA = new Float32Array(max * 6)
    this.colA = new Float32Array(max * 6)
    const idx: number[] = []
    for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(this.posA, 3).setUsage(DynamicDrawUsage))
    geo.setAttribute('color', new BufferAttribute(this.colA, 3).setUsage(DynamicDrawUsage))
    geo.setIndex(idx)
    geo.setDrawRange(0, 0)
    this.mesh = new Mesh(geo, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 22
    this.mesh.visible = false
  }
  hide(): void { this.mesh.visible = false }
  /** pts: flat xyz; width and bright are per point. */
  set(pts: number[] | Float32Array, n: number, width: (u: number) => number, c: Color, bright: (u: number) => number): void {
    const m = Math.min(n, this.max)
    if (m < 2) { this.mesh.visible = false; return }
    this.mesh.visible = true
    for (let i = 0; i < m; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(m - 1, i + 1)
      let tx = (pts[i1 * 3] as number) - (pts[i0 * 3] as number)
      let ty = (pts[i1 * 3 + 1] as number) - (pts[i0 * 3 + 1] as number)
      const l = Math.hypot(tx, ty) || 1
      tx /= l; ty /= l
      const u = i / (m - 1)
      const w = width(u) * 0.5
      const nx = -ty * w, ny = tx * w
      const x = pts[i * 3] as number, y = pts[i * 3 + 1] as number, z = pts[i * 3 + 2] as number
      const o = i * 6
      this.posA[o] = x + nx; this.posA[o + 1] = y + ny; this.posA[o + 2] = z
      this.posA[o + 3] = x - nx; this.posA[o + 4] = y - ny; this.posA[o + 5] = z
      const b = bright(u)
      this.colA[o] = c.r * b; this.colA[o + 1] = c.g * b; this.colA[o + 2] = c.b * b
      this.colA[o + 3] = c.r * b; this.colA[o + 4] = c.g * b; this.colA[o + 5] = c.b * b
    }
    const g = this.mesh.geometry
    ;(g.getAttribute('position') as BufferAttribute).needsUpdate = true
    ;(g.getAttribute('color') as BufferAttribute).needsUpdate = true
    g.setDrawRange(0, (m - 1) * 6)
  }
}

// ---------------------------------------------------------------- rings and glows
let ringGeo: RingGeometry | null = null
export class RingFx {
  readonly mesh: Mesh
  readonly mat: MeshBasicMaterial
  constructor() {
    ringGeo ??= new RingGeometry(0.88, 1, 64)
    this.mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
    this.mesh = new Mesh(ringGeo, this.mat)
    this.mesh.visible = false
    this.mesh.renderOrder = 18
  }
  /** flat on the ground (default) or standing toward the camera */
  set(x: number, y: number, z: number, r: number, opacity: number, c: Color, vertical = false, sx = 1): void {
    this.mesh.visible = opacity > 0.003
    this.mesh.position.set(x, y, z)
    this.mesh.rotation.set(vertical ? 0 : -Math.PI / 2, 0, 0)
    this.mesh.scale.set(r * sx, r, r)
    this.mat.opacity = opacity
    this.mat.color.copy(c)
  }
  hide(): void { this.mesh.visible = false }
}

export class GlowFx {
  readonly sprite: Sprite
  constructor() {
    this.sprite = new Sprite(new SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, fog: false }))
    this.sprite.visible = false
    this.sprite.renderOrder = 30
  }
  set(x: number, y: number, z: number, size: number, opacity: number, c: Color): void {
    this.sprite.visible = opacity > 0.003 && size > 0.001
    this.sprite.position.set(x, y, z)
    this.sprite.scale.set(size, size, 1)
    const m = this.sprite.material as SpriteMaterial
    m.opacity = Math.min(1, opacity)
    m.color.copy(c)
  }
  hide(): void { this.sprite.visible = false }
}

export class RuneFx {
  readonly mesh: Mesh
  readonly mat: MeshBasicMaterial
  constructor() {
    this.mat = new MeshBasicMaterial({ map: runeTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.mat)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.visible = false
    this.mesh.renderOrder = 17
  }
  set(x: number, z: number, r: number, spin: number, opacity: number, c: Color): void {
    this.mesh.visible = opacity > 0.003
    this.mesh.position.set(x, 0.04, z)
    this.mesh.scale.set(r, r, 1)
    this.mesh.rotation.set(-Math.PI / 2, 0, spin)
    this.mat.opacity = opacity
    this.mat.color.copy(c)
  }
  hide(): void { this.mesh.visible = false }
}

export class ColumnFx {
  readonly mesh: Mesh
  readonly mat: MeshBasicMaterial
  constructor() {
    this.mat = new MeshBasicMaterial({ map: columnTexture(), color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })
    this.mesh = new Mesh(new PlaneGeometry(1, 1), this.mat)
    this.mesh.visible = false
    this.mesh.renderOrder = 19
  }
  set(x: number, z: number, r: number, h: number, opacity: number, c: Color): void {
    this.mesh.visible = opacity > 0.003
    this.mesh.position.set(x, h / 2, z)
    this.mesh.scale.set(r * 2, h, 1)
    this.mat.opacity = opacity
    this.mat.color.copy(c)
  }
  hide(): void { this.mesh.visible = false }
}

// ---------------------------------------------------------------- the kit
export class FxKit {
  readonly group = new Group()
  readonly glow = new PointPool(1400, true)
  readonly soft = new PointPool(500, false)
  readonly sparks = new SparkLines(220)
  readonly ribbonMat = ribbonMaterial()
  readonly ribbons: Ribbon[] = Array.from({ length: 20 }, () => new Ribbon(28, this.ribbonMat))
  readonly vineMat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false })
  readonly vines: Ribbon[] = Array.from({ length: 12 }, () => new Ribbon(14, this.vineMat))
  readonly rings: RingFx[] = Array.from({ length: 8 }, () => new RingFx())
  readonly glows: GlowFx[] = Array.from({ length: 10 }, () => new GlowFx())
  readonly runes: RuneFx[] = [new RuneFx(), new RuneFx()]
  readonly column = new ColumnFx()
  constructor() {
    const add = (o: Object3D): void => { this.group.add(o) }
    add(this.soft.points); add(this.glow.points); add(this.sparks.lines)
    for (const r of this.ribbons) add(r.mesh)
    for (const r of this.vines) add(r.mesh)
    for (const r of this.rings) add(r.mesh)
    for (const g of this.glows) add(g.sprite)
    for (const r of this.runes) add(r.mesh)
    add(this.column.mesh)
  }
  setScale(s: number): void { this.glow.setScale(s); this.soft.setScale(s) }
  reset(): void {
    this.glow.clear(); this.soft.clear(); this.sparks.clear()
    for (const r of this.ribbons) r.hide()
    for (const r of this.vines) r.hide()
    for (const r of this.rings) r.hide()
    for (const g of this.glows) g.hide()
    for (const r of this.runes) r.hide()
    this.column.hide()
  }
  update(dt: number): void { this.glow.update(dt); this.soft.update(dt); this.sparks.update(dt) }
}
let kit: FxKit | null = null
export const fxKit = (): FxKit => (kit ??= new FxKit())
export type { Texture }
export const V3 = Vector3
