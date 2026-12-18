// Battle scene environment, built from code: ground painted from the two terrains, a parallax backdrop (sky, hills, castle, trees), a few props, lamplit dusk.
// Textures made here belong to the scene and are disposed with it; geometries and materials of props are shared module-level.
import {
  BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
  type BufferGeometry, type Material,
} from 'three'

export const GROUND_W = 64
export const GROUND_D = 56
const GROUND_Z = -11

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d') as CanvasRenderingContext2D]
}

type Family = 'meadow' | 'road' | 'bridge' | 'forest' | 'hill' | 'water' | 'stone' | 'camp'
const FAMILY: Record<string, Family> = { plain: 'meadow', road: 'road', bridge: 'bridge', forest: 'forest', hill: 'hill', ford: 'water', river: 'water', wall: 'stone', floor: 'stone', gate: 'stone', keep: 'stone', camp: 'camp' }
const familyOf = (t: string): Family => FAMILY[t] ?? 'meadow'

// ------------------------------------------------------------------ ground
function paintGround(g: CanvasRenderingContext2D, W: number, H: number, terrain: string, rnd: () => number): void {
  const fam = familyOf(terrain)
  const base = (a: string, b: string): void => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, W, H) }
  const speck = (n: number, colors: string[], len: number, wid: number, yMin = 0): void => {
    for (let i = 0; i < n; i++) {
      const x = rnd() * W, y = yMin + rnd() * (H - yMin)
      const s = 0.5 + (y / H) * 0.6
      g.strokeStyle = colors[Math.floor(rnd() * colors.length)] as string
      g.lineWidth = wid * s
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * len * s, y - len * s * (0.4 + rnd() * 0.8)); g.stroke()
    }
  }
  const blot = (n: number, colors: string[], r0: number, r1: number): void => {
    for (let i = 0; i < n; i++) { const y = rnd() * H; const s = 0.4 + (y / H) * 1.2; g.fillStyle = colors[Math.floor(rnd() * colors.length)] as string; g.beginPath(); g.ellipse(rnd() * W, y, (r0 + rnd() * (r1 - r0)) * s * 0.9, (r0 + rnd() * (r1 - r0)) * s * 0.4, 0, 0, Math.PI * 2); g.fill() }
  }
  const zy = (z: number): number => ((z - (GROUND_Z - GROUND_D / 2)) / GROUND_D) * H
  switch (fam) {
    case 'meadow': case 'hill': {
      if (fam === 'meadow') base('#4d7a35', '#6aa042'); else base('#7d9a42', '#a4b552')
      blot(260, ['#5d8a3a', '#7aa84a', '#456f30'], 16, 60)
      speck(30000, ['#86b856', '#4a7a30', '#9cc464', '#3f6a2a'], 7, 1.1)
      if (fam === 'hill') for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(255,240,170,0.18)'; g.lineWidth = 2; g.beginPath(); const y = rnd() * H; g.moveTo(0, y); for (let x = 0; x <= W; x += 90) g.lineTo(x, y + Math.sin(x * 0.013 + i) * 14); g.stroke() }
      for (let i = 0; i < 90; i++) { g.fillStyle = ['#f2e8a0', '#ffffff', '#e8a0c0'][i % 3] as string; const y = H * 0.3 + rnd() * H * 0.7; g.beginPath(); g.arc(rnd() * W, y, 1.5 + (y / H) * 2, 0, 7); g.fill() }
      break
    }
    case 'road': {
      base('#4d7a35', '#6aa042'); blot(160, ['#5d8a3a', '#456f30'], 14, 50); speck(16000, ['#86b856', '#4a7a30'], 6, 1.1)
      const y0 = zy(-3.5), y1 = zy(3.2)
      const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#b89a62'); gr.addColorStop(1, '#d6b87c'); g.fillStyle = gr
      g.beginPath(); g.moveTo(0, y0)
      for (let x = 0; x <= W; x += 40) g.lineTo(x, y0 + Math.sin(x * 0.02) * 9 + (rnd() - 0.5) * 6)
      for (let x = W; x >= 0; x -= 40) g.lineTo(x, y1 + Math.sin(x * 0.017) * 9 + (rnd() - 0.5) * 6)
      g.closePath(); g.fill()
      for (let i = 0; i < 1800; i++) { const y = y0 + rnd() * (y1 - y0); g.fillStyle = ['#a08550', '#e2c88c', '#8f7545'][i % 3] as string; g.beginPath(); g.ellipse(rnd() * W, y, 3 + rnd() * 6, 1.5 + rnd() * 3, 0, 0, 7); g.fill() }
      g.strokeStyle = 'rgba(90,60,30,0.35)'; g.lineWidth = 6; for (const f of [0.35, 0.65]) { g.beginPath(); g.moveTo(0, y0 + (y1 - y0) * f); for (let x = 0; x <= W; x += 60) g.lineTo(x, y0 + (y1 - y0) * f + Math.sin(x * 0.02 + f) * 4); g.stroke() }
      break
    }
    case 'bridge': {
      base('#1f4d6e', '#2f78a0')
      for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(190,230,255,${0.05 + rnd() * 0.12})`; g.lineWidth = 2; const y = rnd() * H; const x = rnd() * W; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 + rnd() * 60, y); g.stroke() }
      const y0 = zy(-4.2), y1 = zy(3.6)
      g.fillStyle = '#8a6a45'; g.fillRect(0, y0, W, y1 - y0)
      const pw = 54
      for (let x = 0; x < W; x += pw) { g.fillStyle = ['#9a7a50', '#8a6a42', '#a58558', '#7d5f3c'][(x / pw) % 4 | 0] as string; g.fillRect(x + 2, y0, pw - 4, y1 - y0) }
      for (let i = 0; i < 700; i++) { g.strokeStyle = 'rgba(50,30,10,0.3)'; g.lineWidth = 1; const x = rnd() * W; const y = y0 + rnd() * (y1 - y0); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 + rnd() * 20, y); g.stroke() }
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y0, W, 6); g.fillRect(0, y1 - 6, W, 6)
      break
    }
    case 'forest': {
      base('#2f4a26', '#4a6a30'); blot(300, ['#3a5a28', '#27401e', '#5a4a2a'], 14, 52)
      speck(18000, ['#6a8a3a', '#2a4a1f', '#7a6a3a'], 6, 1.2)
      for (let i = 0; i < 900; i++) { const y = rnd() * H; const s = 0.4 + (y / H); g.fillStyle = ['#b8722a', '#8a5a22', '#c89a3a', '#6a4a1c'][i % 4] as string; g.beginPath(); g.ellipse(rnd() * W, y, 3 * s, 1.6 * s, rnd() * 3, 0, 7); g.fill() }
      break
    }
    case 'water': {
      base('#3a8aa0', '#5ab0b8')
      const sand = zy(2.6)
      g.fillStyle = '#c8b890'; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 50) g.lineTo(x, sand + Math.sin(x * 0.012) * 18 + 20); g.lineTo(W, H); g.fill()
      for (let i = 0; i < 700; i++) { const y = rnd() * H; const s = 0.4 + (y / H); g.strokeStyle = `rgba(230,250,255,${0.1 + rnd() * 0.25})`; g.lineWidth = 2 * s; g.beginPath(); g.ellipse(rnd() * W, y, (14 + rnd() * 30) * s, (3 + rnd() * 3) * s, 0, 0, Math.PI * 1.2); g.stroke() }
      for (let i = 0; i < 70; i++) { const y = H * 0.25 + rnd() * H * 0.7; g.fillStyle = ['#6a7a80', '#8a9aa0', '#5a6a70'][i % 3] as string; g.beginPath(); g.ellipse(rnd() * W, y, 6 + rnd() * 10, 3 + rnd() * 5, 0, 0, 7); g.fill() }
      break
    }
    case 'stone': {
      const warm = terrain === 'keep'
      base(warm ? '#8a7a58' : '#6e6a64', warm ? '#b49c6c' : '#9a948a')
      const rows = 20
      for (let r = 0; r < rows; r++) {
        const y = (r / rows) ** 1.25 * H
        const y2 = ((r + 1) / rows) ** 1.25 * H
        const s = 0.5 + (y / H) * 1.3
        const tw = 90 * s
        for (let x = -((r % 2) * tw / 2); x < W; x += tw) {
          g.fillStyle = `hsl(${warm ? 38 : 30} ${warm ? 22 : 6}% ${38 + rnd() * 16}%)`
          g.fillRect(x + 1.5, y + 1, tw - 3, Math.max(2, y2 - y - 2))
        }
      }
      g.fillStyle = 'rgba(0,0,0,0.12)'; blot(100, ['rgba(0,0,0,0.1)', 'rgba(255,240,200,0.08)'], 20, 70)
      if (terrain === 'gate') { g.fillStyle = 'rgba(30,20,10,0.4)'; g.fillRect(0, zy(0.6), W, 40) }
      break
    }
    case 'camp': {
      base('#8a6a3c', '#b08c52'); blot(260, ['#9a7a46', '#7a5a2e', '#b89a5a'], 12, 46)
      speck(16000, ['#d8b86a', '#6a4a24', '#c8a45a'], 6, 1.2)
      for (let i = 0; i < 40; i++) { g.strokeStyle = '#e8d08a'; g.lineWidth = 2; const y = H * 0.3 + rnd() * H * 0.7; const x = rnd() * W; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18, y - 6); g.moveTo(x + 4, y + 3); g.lineTo(x + 22, y - 2); g.stroke() }
      break
    }
  }
}

export function buildGroundTexture(left: string, right: string, seed: number): CanvasTexture {
  const W = 2048, H = 1792
  const [c, g] = canvas(W, H)
  const rnd = rng(seed)
  paintGround(g, W, H, left, rnd)
  if (left !== right) {
    const [c2, g2] = canvas(W, H)
    paintGround(g2, W, H, right, rng(seed ^ 0x9e3779b9))
    // blend mask: transparent left of centre, opaque right of it
    g2.globalCompositeOperation = 'destination-in'
    const m = g2.createLinearGradient(W / 2 - 170, 0, W / 2 + 170, 0)
    m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)')
    g2.fillStyle = m; g2.fillRect(0, 0, W, H)
    g.drawImage(c2, 0, 0)
  }
  // dusk shading: darker toward the horizon, a warm pool of lamplight in the middle
  const dark = g.createLinearGradient(0, 0, 0, H * 0.5)
  dark.addColorStop(0, 'rgba(10,14,40,0.55)'); dark.addColorStop(1, 'rgba(10,14,40,0)')
  g.fillStyle = dark; g.fillRect(0, 0, W, H)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

// ------------------------------------------------------------------ backdrop
function skyTexture(seed: number): CanvasTexture {
  const [c, g] = canvas(1024, 512)
  const gr = g.createLinearGradient(0, 0, 0, 512)
  gr.addColorStop(0, '#141b46'); gr.addColorStop(0.35, '#3b3a7a'); gr.addColorStop(0.62, '#a05a86'); gr.addColorStop(0.8, '#f0925a'); gr.addColorStop(1, '#ffd08a')
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512)
  const r = rng(seed)
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,240,${r() * 0.7})`; g.fillRect(r() * 1024, r() * 200, 1.6, 1.6) }
  const sx = 200 + r() * 620
  const sun = g.createRadialGradient(sx, 440, 0, sx, 440, 240); sun.addColorStop(0, 'rgba(255,230,160,0.95)'); sun.addColorStop(0.2, 'rgba(255,190,110,0.5)'); sun.addColorStop(1, 'rgba(255,150,90,0)')
  g.fillStyle = sun; g.fillRect(0, 150, 1024, 362)
  for (let i = 0; i < 9; i++) {
    const y = 180 + r() * 220, x = r() * 1024
    const cl = g.createLinearGradient(0, y - 12, 0, y + 12); cl.addColorStop(0, 'rgba(60,40,90,0)'); cl.addColorStop(0.5, 'rgba(255,170,150,0.28)'); cl.addColorStop(1, 'rgba(60,40,90,0)')
    g.fillStyle = cl; g.beginPath(); g.ellipse(x, y, 120 + r() * 200, 9 + r() * 10, 0, 0, 7); g.fill()
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace
  return t
}

type Horizon = 'hills' | 'forest' | 'castle' | 'camp' | 'river'
const HORIZON: Record<Family, Horizon> = { meadow: 'hills', road: 'hills', bridge: 'river', forest: 'forest', hill: 'hills', water: 'river', stone: 'castle', camp: 'camp' }

function paintHorizon(g: CanvasRenderingContext2D, W: number, H: number, kind: Horizon, x0: number, x1: number, layer: number, color: string, rnd: () => number): void {
  g.fillStyle = color
  g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, H); g.clip()
  const base = H - 4
  switch (kind) {
    case 'hills': case 'river': {
      g.beginPath(); g.moveTo(x0, H)
      const amp = kind === 'hills' ? (layer === 0 ? 120 : layer === 1 ? 80 : 40) : 22
      const ph = rnd() * 6
      for (let x = x0; x <= x1; x += 16) g.lineTo(x, base - amp * (0.55 + 0.45 * Math.sin(x * (layer === 0 ? 0.004 : 0.007) + ph + layer)) - amp * 0.2 * Math.sin(x * 0.019 + ph * 2))
      g.lineTo(x1, H); g.closePath(); g.fill(); break
    }
    case 'forest': {
      g.beginPath(); g.rect(x0, base - 20, x1 - x0, 24); g.fill()
      for (let x = x0; x < x1; x += 14 + rnd() * 16 - layer * 3) {
        const h = (60 + rnd() * 90) * (1 - layer * 0.25), w = 26 + rnd() * 24
        g.beginPath(); g.moveTo(x - w / 2, base); g.lineTo(x, base - h); g.lineTo(x + w / 2, base); g.closePath(); g.fill()
        g.beginPath(); g.moveTo(x - w * 0.4, base - h * 0.45); g.lineTo(x, base - h * 1.12); g.lineTo(x + w * 0.4, base - h * 0.45); g.closePath(); g.fill()
      }
      break
    }
    case 'castle': {
      g.fillRect(x0, base - 70, x1 - x0, 80)
      for (let x = x0; x < x1; x += 22) g.fillRect(x, base - 86, 13, 18)
      for (let x = x0 + 60 + rnd() * 80; x < x1 - 40; x += 200 + rnd() * 160) {
        const w = 56 + rnd() * 30, h = 150 + rnd() * 110 - layer * 40
        g.fillRect(x, base - h, w, h)
        for (let k = 0; k < 4; k++) g.fillRect(x + k * (w / 4) + 1, base - h - 14, w / 4 - 4, 16)
        g.beginPath(); g.moveTo(x - 6, base - h - 14); g.lineTo(x + w / 2, base - h - 70 - rnd() * 30); g.lineTo(x + w + 6, base - h - 14); g.closePath(); g.fill()
      }
      break
    }
    case 'camp': {
      g.beginPath(); g.moveTo(x0, H)
      for (let x = x0; x <= x1; x += 20) g.lineTo(x, base - 34 - 26 * Math.sin(x * 0.006 + layer))
      g.lineTo(x1, H); g.closePath(); g.fill()
      for (let x = x0 + 30; x < x1; x += 120 + rnd() * 120) { const w = 50 + rnd() * 24, h = 48 + rnd() * 28; g.beginPath(); g.moveTo(x, base - 30); g.lineTo(x + w / 2, base - 30 - h); g.lineTo(x + w, base - 30); g.closePath(); g.fill() }
      break
    }
  }
  g.restore()
}

function horizonTexture(left: string, right: string, layer: number, color: string, seed: number): CanvasTexture {
  const W = 2048, H = 256
  const [c, g] = canvas(W, H)
  const rnd = rng(seed + layer * 977)
  const kl = HORIZON[familyOf(left)], kr = HORIZON[familyOf(right)]
  if (kl === kr) paintHorizon(g, W, H, kl, 0, W, layer, color, rnd)
  else { paintHorizon(g, W, H, kl, 0, W / 2 + 60, layer, color, rnd); paintHorizon(g, W, H, kr, W / 2 - 60, W, layer, color, rnd) }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace
  return t
}

// ------------------------------------------------------------------ props (shared geometry and materials)
const std = (c: number, rough = 0.9): MeshStandardMaterial => new MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 })
let shared: {
  trunk: MeshStandardMaterial; leaf: MeshStandardMaterial; leaf2: MeshStandardMaterial; stone: MeshStandardMaterial; stoneDark: MeshStandardMaterial; wood: MeshStandardMaterial; canvasA: MeshStandardMaterial; canvasB: MeshStandardMaterial
  reed: MeshStandardMaterial; flame: MeshBasicMaterial; rock: MeshStandardMaterial; iron: MeshStandardMaterial
  cone: ConeGeometry; cylinder: CylinderGeometry; box: BoxGeometry; ico: IcosahedronGeometry; sphere: SphereGeometry
} | null = null
function S(): NonNullable<typeof shared> {
  return (shared ??= {
    trunk: std(0x5a3a22), leaf: std(0x2f6a30), leaf2: std(0x3f8038), stone: std(0x7a7680), stoneDark: std(0x57545e), wood: std(0x7a5430), canvasA: std(0xd8c8a0), canvasB: std(0xb44a3a), reed: std(0x7a9a3a),
    flame: new MeshBasicMaterial({ color: 0xffb040 }), rock: std(0x7a766e), iron: std(0x3a3a42, 0.5),
    cone: new ConeGeometry(1, 1, 8), cylinder: new CylinderGeometry(1, 1, 1, 10), box: new BoxGeometry(1, 1, 1), ico: new IcosahedronGeometry(1, 0), sphere: new SphereGeometry(1, 10, 8),
  })
}
const mesh = (geo: BufferGeometry, mat: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0): Mesh => {
  const m = new Mesh(geo, mat)
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry
  return m
}

export interface Fire { x: number; y: number; z: number; size: number }

function tree(grp: Group, x: number, z: number, s: number, pine: boolean, rnd: () => number): void {
  const k = S()
  grp.add(mesh(k.cylinder, k.trunk, x, 1.1 * s, z, 0.22 * s, 2.2 * s, 0.22 * s))
  if (pine) { for (let i = 0; i < 3; i++) grp.add(mesh(k.cone, k.leaf, x, (1.8 + i * 1.15) * s, z, (1.5 - i * 0.35) * s, 1.8 * s, (1.5 - i * 0.35) * s)) } else {
    grp.add(mesh(k.ico, rnd() > 0.5 ? k.leaf : k.leaf2, x, 3.0 * s, z, 1.5 * s, 1.3 * s, 1.5 * s, rnd() * 3))
    grp.add(mesh(k.ico, k.leaf2, x + 0.7 * s, 2.5 * s, z + 0.3 * s, 1.0 * s, 0.9 * s, 1.0 * s, rnd() * 3))
  }
}
function tent(grp: Group, x: number, z: number, s: number, b: boolean): void {
  const k = S()
  grp.add(mesh(k.cone, b ? k.canvasB : k.canvasA, x, 1.1 * s, z, 1.7 * s, 2.2 * s, 1.7 * s, Math.PI / 4))
  grp.add(mesh(k.cylinder, k.wood, x, 2.6 * s, z, 0.05 * s, 0.9 * s, 0.05 * s))
}
function crenellated(grp: Group, x: number, z: number, w: number, h: number): void {
  const k = S()
  grp.add(mesh(k.box, k.stone, x, h / 2, z, w, h, 1.4))
  for (let i = 0; i < Math.floor(w / 1.1); i++) grp.add(mesh(k.box, k.stoneDark, x - w / 2 + 0.55 + i * 1.1, h + 0.28, z, 0.62, 0.56, 1.5))
}
function tower(grp: Group, x: number, z: number, h: number): void {
  const k = S()
  grp.add(mesh(k.cylinder, k.stone, x, h / 2, z, 1.6, h, 1.6))
  grp.add(mesh(k.cone, k.canvasB, x, h + 1.0, z, 1.9, 2.0, 1.9))
}
function brazier(grp: Group, x: number, z: number, fires: Fire[]): void {
  const k = S()
  grp.add(mesh(k.cylinder, k.iron, x, 0.55, z, 0.1, 1.1, 0.1))
  grp.add(mesh(k.cylinder, k.iron, x, 1.18, z, 0.34, 0.22, 0.34))
  fires.push({ x, y: 1.35, z, size: 0.5 })
}
function banner(grp: Group, x: number, z: number, c: number): void {
  const k = S()
  grp.add(mesh(k.cylinder, k.wood, x, 1.6, z, 0.05, 3.2, 0.05))
  grp.add(mesh(k.box, std(c, 0.8), x + 0.4, 2.7, z, 0.8, 0.9, 0.04))
}
function rocks(grp: Group, x: number, z: number, s: number, rnd: () => number): void {
  const k = S()
  grp.add(mesh(k.ico, k.rock, x, 0.28 * s, z, 0.7 * s, 0.45 * s, 0.6 * s, rnd() * 3))
  grp.add(mesh(k.ico, k.rock, x + 0.6 * s, 0.18 * s, z + 0.3 * s, 0.4 * s, 0.3 * s, 0.38 * s, rnd() * 3))
}
function reeds(grp: Group, x: number, z: number, rnd: () => number): void {
  const k = S()
  for (let i = 0; i < 9; i++) grp.add(mesh(k.cone, k.reed, x + (rnd() - 0.5) * 1.1, 0.55, z + (rnd() - 0.5) * 0.6, 0.06, 1.1 + rnd() * 0.6, 0.06))
}
function lamp(grp: Group, x: number, z: number, fires: Fire[]): void {
  const k = S()
  grp.add(mesh(k.cylinder, k.wood, x, 1.2, z, 0.07, 2.4, 0.07))
  grp.add(mesh(k.sphere, k.flame, x, 2.5, z, 0.2, 0.22, 0.2))
  fires.push({ x, y: 2.5, z, size: 0.4 })
}

function propsFor(terrain: string, side: -1 | 1, rnd: () => number, grp: Group, fires: Fire[]): void {
  const fam = familyOf(terrain)
  const px = (a: number, b: number): number => side * (a + rnd() * (b - a))
  switch (fam) {
    case 'meadow':
      tree(grp, px(8, 14), -5.5 - rnd() * 3, 1.0 + rnd() * 0.4, false, rnd); tree(grp, px(5.5, 8), -9 - rnd() * 3, 1.1, false, rnd)
      rocks(grp, px(3, 8), -3.6, 1, rnd); rocks(grp, px(9, 14), 2.4, 0.7, rnd)
      break
    case 'road':
      lamp(grp, px(5, 7), -4.6, fires); lamp(grp, px(10, 13), -4.6, fires); tree(grp, px(4, 12), -8, 1.2, false, rnd)
      for (let i = 0; i < 4; i++) grp.add(mesh(S().box, S().wood, px(2, 13), 0.5, -4.4, 0.12, 1, 0.12))
      grp.add(mesh(S().box, S().wood, side * 8, 0.75, -4.4, 11, 0.1, 0.08))
      break
    case 'bridge':
      for (let i = 0; i < 5; i++) { grp.add(mesh(S().box, S().wood, px(0.5, 13), 0.8, -4.6, 0.18, 1.6, 0.18)); grp.add(mesh(S().box, S().wood, px(0.5, 13), 0.8, 4.0, 0.18, 1.6, 0.18)) }
      grp.add(mesh(S().box, S().wood, side * 7, 1.3, -4.6, 14, 0.14, 0.14)); grp.add(mesh(S().box, S().wood, side * 7, 1.3, 4.0, 14, 0.14, 0.14))
      lamp(grp, side * 6, -4.6, fires); reeds(grp, px(8, 14), -8, rnd)
      break
    case 'forest':
      for (let i = 0; i < 9; i++) tree(grp, px(0.5, 15), -3.8 - rnd() * 9, 1.0 + rnd() * 0.9, rnd() > 0.35, rnd)
      for (let i = 0; i < 2; i++) tree(grp, px(5, 12), 3.5 + rnd() * 1.5, 1.1, rnd() > 0.4, rnd)
      rocks(grp, px(2, 12), 2.8, 0.9, rnd)
      break
    case 'hill': {
      const k = S()
      for (let i = 0; i < 3; i++) { const m = mesh(k.sphere, std(0x8aa04a), px(2, 14), -0.2, -6 - i * 2.5, 5 + rnd() * 3, 2.2 + rnd() * 1.3, 4 + rnd() * 2); grp.add(m) }
      rocks(grp, px(3, 10), -3.4, 1.4, rnd); tree(grp, px(8, 14), -9, 1.1, true, rnd)
      break
    }
    case 'water':
      reeds(grp, px(2, 12), -4.5, rnd); reeds(grp, px(6, 14), -7, rnd); reeds(grp, px(3, 10), 3.6, rnd); rocks(grp, px(4, 12), -2.8, 1.1, rnd)
      break
    case 'stone':
      if (terrain === 'gate') { crenellated(grp, side * 11, -8.5, 9, 4.2); tower(grp, side * 7, -9, 5.4); tower(grp, side * 16, -9, 4.6) } else if (terrain === 'keep') { crenellated(grp, side * 8, -7.5, 12, 3.4); tower(grp, side * 12, -8, 7.2) } else { crenellated(grp, side * 8, -7.5, 13, 3.0); banner(grp, side * 5, -5.5, side < 0 ? 0x2a56b8 : 0x2f6a34) }
      brazier(grp, side * 3.2, -3.4, fires); brazier(grp, side * 11, -3.4, fires)
      break
    case 'camp':
      tent(grp, px(4, 8), -5, 1.1, side < 0); tent(grp, px(9, 13), -7, 1.3, side > 0); rocks(grp, px(2, 6), -3.4, 0.8, rnd)
      grp.add(mesh(S().cylinder, S().wood, px(5, 7), 0.12, 3.2, 0.5, 0.2, 0.5)); fires.push({ x: px(5, 7), y: 0.35, z: 3.2, size: 0.55 })
      banner(grp, px(10, 14), -3.6, side < 0 ? 0x2a56b8 : 0x2f6a34)
      break
  }
}

// ------------------------------------------------------------------ the environment
export interface Environment {
  group: Group
  fires: Fire[]
  /** horizon colour (fog, clear colour) */
  fog: Color
  dispose(): void
}

export function buildEnvironment(left: string, right: string, seed: number): Environment {
  const group = new Group()
  const fires: Fire[] = []
  const owned: { dispose(): void }[] = []
  const rnd = rng(seed ^ 0x51ed)

  const gt = buildGroundTexture(left, right, seed)
  owned.push(gt)
  const gm = new MeshStandardMaterial({ map: gt, roughness: 1, metalness: 0 })
  const gg = new PlaneGeometry(GROUND_W, GROUND_D)
  owned.push(gm, gg)
  const ground = new Mesh(gg, gm)
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, 0, GROUND_Z)
  group.add(ground)

  // sky and three parallax layers
  const sky = skyTexture(seed)
  owned.push(sky)
  const skyM = new MeshBasicMaterial({ map: sky, fog: false, depthWrite: false })
  const skyG = new PlaneGeometry(260, 130)
  owned.push(skyM, skyG)
  const skyMesh = new Mesh(skyG, skyM)
  skyMesh.position.set(0, 34, -78)
  skyMesh.renderOrder = -10
  group.add(skyMesh)
  const layers: [string, number, number, number][] = [['#6a5a8a', -62, 64, 14], ['#4a4274', -44, 50, 9], ['#2f2d52', -30, 40, 6]]
  layers.forEach(([c, z, w, y], i) => {
    const t = horizonTexture(left, right, i, c, seed)
    owned.push(t)
    const m = new MeshBasicMaterial({ map: t, transparent: true, fog: false, depthWrite: false })
    const g = new PlaneGeometry(w * 2.2, w * 2.2 / 8)
    owned.push(m, g)
    const mm = new Mesh(g, m)
    mm.position.set(0, y * 0.5 + (i === 2 ? 0.5 : 2), z)
    mm.renderOrder = -9 + i
    group.add(mm)
  })

  // props on each half
  const L = new Group(), R = new Group()
  propsFor(left, -1, rnd, L, fires)
  propsFor(right, 1, rnd, R, fires)
  group.add(L, R)

  const fam = (t: string): Family => familyOf(t)
  const fog = new Color(fam(left) === 'stone' || fam(right) === 'stone' ? '#5a4a6a' : '#7a5a6a')
  void DoubleSide
  return { group, fires, fog, dispose: () => { for (const o of owned) o.dispose() } }
}
