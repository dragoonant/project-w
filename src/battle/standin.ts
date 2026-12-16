// Procedural stand-in figures, used only when a slug has no GLB in the manifest or its load failed (rule 26).
// One vertex-coloured merged geometry per figure (one draw per kind). Normalised: height 1.0 (weapons may exceed it), feet at y = 0, facing +Z.
import { BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, SphereGeometry, BoxGeometry, ConeGeometry, TorusGeometry, Quaternion, Euler, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

interface Look { primary: number; secondary: number; accent: number; skin: number; hair: number; mount?: number; cape?: number }
const SKIN = 0xf0c49a
const ALD: Look = { primary: 0x2f63c8, secondary: 0xb4bfce, accent: 0xc83a32, skin: SKIN, hair: 0x6b4423 }
const THW: Look = { primary: 0x3f9a46, secondary: 0x8f6b2e, accent: 0x244d2a, skin: SKIN, hair: 0x3b2a1a }
const LOOKS: Record<string, Look> = {
  rowan: { ...ALD, primary: 0x2f63c8, cape: 0xc83a32, hair: 0x6b4423 },
  mirelle: { primary: 0xf4efe4, secondary: 0xe8a931, accent: 0xe8a931, skin: SKIN, hair: 0xc4491f },
  osk: { primary: 0x6f7d96, secondary: 0xc9a24a, accent: 0x2f63c8, skin: SKIN, hair: 0xb8b8b8, mount: 0x9aa0a8, cape: 0x2f63c8 },
  brack: { ...THW, primary: 0x3a7a3e, secondary: 0x8f98a4, hair: 0x4a3322 },
  sergeant: { ...THW, primary: 0x4a8a3c, secondary: 0xc08a3e },
  sable: { primary: 0x232a24, secondary: 0x3f9a46, accent: 0xc9a24a, skin: SKIN, hair: 0x111111, mount: 0x1c1c20, cape: 0x1f4a2a },
  ysolt: { primary: 0x4f7a3a, secondary: 0x7a5a30, accent: 0x9be15d, skin: SKIN, hair: 0xb0b8a0 },
  morrow: { primary: 0xb98a3c, secondary: 0x3f9a46, accent: 0x8a5a26, skin: SKIN, hair: 0x8a8a8a, cape: 0x5a4630 },
}
const TROOP_ROLE = /(blade|pike|rider|bow)$/

const m4 = new Matrix4()
const q = new Quaternion()
export function place(g: BufferGeometry, color: number, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g
  m4.compose(new Vector3(...pos), q.setFromEuler(new Euler(...rot)), new Vector3(...scale))
  geo.applyMatrix4(m4)
  geo.deleteAttribute('uv')
  const n = geo.getAttribute('position').count
  const col = new Color(color)
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b }
  geo.setAttribute('color', new Float32BufferAttribute(arr, 3))
  return geo
}
const sph = (r: number, w = 14, h = 10): SphereGeometry => new SphereGeometry(r, w, h)
const cyl = (r1: number, r2: number, h: number, s = 12): CylinderGeometry => new CylinderGeometry(r1, r2, h, s)

type P = BufferGeometry[]

function legs(p: P, look: Look, y = 0.11): void {
  p.push(place(cyl(0.085, 0.095, 0.22), 0x3a3030, [-0.1, y, 0]), place(cyl(0.085, 0.095, 0.22), 0x3a3030, [0.1, y, 0]))
}
function torso(p: P, look: Look, big = 1): void {
  p.push(place(cyl(0.17 * big, 0.21 * big, 0.36), look.primary, [0, 0.4, 0]))
  p.push(place(cyl(0.215 * big, 0.215 * big, 0.04), 0x4a3320, [0, 0.27, 0]))
}
function head(p: P, look: Look, helm: number | null, y = 0.77, r = 0.2): void {
  p.push(place(sph(r), look.skin, [0, y, 0]))
  // eyes
  p.push(place(sph(0.028, 6, 5), 0x1a1a1a, [-0.07, y + 0.01, r * 0.92]), place(sph(0.028, 6, 5), 0x1a1a1a, [0.07, y + 0.01, r * 0.92]))
  if (helm !== null) p.push(place(new SphereGeometry(r * 1.1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), helm, [0, y + 0.015, 0]))
  else p.push(place(new SphereGeometry(r * 1.06, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), look.hair, [0, y + 0.02, -0.01]))
}
function arms(p: P, look: Look, y = 0.45): void {
  p.push(place(cyl(0.05, 0.055, 0.24), look.primary, [-0.23, y, 0.02], [0, 0, 0.35]), place(cyl(0.05, 0.055, 0.24), look.primary, [0.23, y, 0.02], [0, 0, -0.35]))
}
function sword(p: P, look: Look, x = 0.3, len = 0.5): void {
  p.push(place(new BoxGeometry(0.05, len, 0.025), 0xdfe6ee, [x, 0.55 + len / 2 - 0.2, 0.12], [0.3, 0, 0]))
  p.push(place(new BoxGeometry(0.16, 0.035, 0.04), 0xc9a24a, [x, 0.5, 0.1]))
}
function shield(p: P, look: Look, x = -0.27): void {
  p.push(place(cyl(0.2, 0.2, 0.05, 16), look.secondary, [x, 0.45, 0.1], [Math.PI / 2, 0, 0.1]))
  p.push(place(cyl(0.2, 0.2, 0.06, 16), look.primary, [x, 0.45, 0.115], [Math.PI / 2, 0, 0.1], [0.62, 1, 0.62]))
  p.push(place(sph(0.05, 8, 6), 0xe8c060, [x, 0.45, 0.15]))
}
function pike(p: P, look: Look, x = 0.27, h = 1.3): void {
  p.push(place(cyl(0.022, 0.022, h, 6), 0x7a5a30, [x, h / 2, 0.1]))
  p.push(place(new ConeGeometry(0.05, 0.16, 8), 0xdfe6ee, [x, h + 0.06, 0.1]))
  p.push(place(new BoxGeometry(0.08, 0.1, 0.01), look.accent, [x + 0.04, h - 0.1, 0.1]))
}
function bow(p: P, look: Look): void {
  p.push(place(new TorusGeometry(0.3, 0.02, 6, 14, Math.PI), 0x7a4a20, [-0.3, 0.5, 0.12], [0, 0, -Math.PI / 2]))
  p.push(place(new BoxGeometry(0.008, 0.6, 0.008), 0xeeeeee, [-0.3, 0.5, 0.12]))
  p.push(place(cyl(0.06, 0.06, 0.34, 8), 0x7a4a20, [0.1, 0.45, -0.2], [0.3, 0, 0.2]))
  p.push(place(new BoxGeometry(0.2, 0.18, 0.01), look.accent, [0, 0.42, -0.2], [0.3, 0, 0])) // hmm: reads as a cloak flap
}
function hood(p: P, look: Look): void {
  p.push(place(new ConeGeometry(0.22, 0.3, 12), look.accent === 0x244d2a ? 0x2f6a38 : look.primary, [0, 0.93, -0.02]))
}
function horse(p: P, color: number, mane: number): void {
  p.push(place(sph(1, 14, 10), color, [0, 0.36, 0], [0, 0, 0], [0.19, 0.17, 0.42]))
  p.push(place(cyl(0.06, 0.09, 0.3, 8), color, [0, 0.52, 0.36], [0.7, 0, 0]))
  p.push(place(sph(0.1, 10, 8), color, [0, 0.64, 0.5], [0, 0, 0], [0.9, 1, 1.4]))
  p.push(place(new BoxGeometry(0.04, 0.2, 0.06), mane, [0, 0.58, 0.34], [0.7, 0, 0]))
  p.push(place(cyl(0.02, 0.04, 0.3, 6), mane, [0, 0.4, -0.45], [-0.5, 0, 0]))
  for (const [x, z] of [[-0.11, 0.26], [0.11, 0.26], [-0.11, -0.26], [0.11, -0.26]] as [number, number][]) p.push(place(cyl(0.03, 0.04, 0.26, 6), color, [x, 0.13, z]))
}

export function standIn(slug: string): { geometry: BufferGeometry; height: number } {
  const isCommander = !TROOP_ROLE.test(slug)
  const role = (TROOP_ROLE.exec(slug)?.[1] ?? '') as '' | 'blade' | 'pike' | 'rider' | 'bow'
  const look = isCommander ? (LOOKS[slug] ?? ALD) : slug.startsWith('thw') ? THW : ALD
  const type: string = isCommander ? (slug === 'mirelle' || slug === 'ysolt' ? 'mage' : look.mount !== undefined ? 'rider' : 'blade') : role
  const p: P = []
  const mounted = type === 'rider'
  if (mounted) {
    horse(p, look.mount ?? 0x3a2a22, look.mount ? 0x222222 : 0x15110e)
    p.push(place(cyl(0.12, 0.15, 0.3, 10), look.primary, [0, 0.66, -0.02]))
    p.push(place(sph(0.14, 12, 9), look.skin, [0, 0.9, -0.02]))
    p.push(place(new SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), look.secondary, [0, 0.915, -0.02]))
    p.push(place(cyl(0.018, 0.018, 1.1, 6), 0x7a5a30, [0.16, 0.8, 0.35], [Math.PI / 2 - 0.25, 0, 0]))
    p.push(place(new ConeGeometry(0.035, 0.12, 6), 0xdfe6ee, [0.16, 0.74, 0.92], [Math.PI / 2 - 0.25, 0, 0]))
    p.push(place(cyl(0.16, 0.16, 0.04, 12), look.primary, [-0.18, 0.66, 0.0], [0, 0, Math.PI / 2], [1, 1, 0.8]))
    if (look.cape !== undefined) p.push(place(new BoxGeometry(0.3, 0.38, 0.03), look.cape, [0, 0.62, -0.2], [0.2, 0, 0]))
  } else if (type === 'mage') {
    p.push(place(new ConeGeometry(0.27, 0.62, 14), look.primary, [0, 0.31, 0]))
    p.push(place(cyl(0.2, 0.2, 0.05, 14), look.secondary, [0, 0.07, 0]))
    p.push(place(cyl(0.09, 0.15, 0.2, 10), look.primary, [0, 0.55, 0]))
    head(p, look, null, 0.77)
    p.push(place(sph(0.22, 12, 8), look.hair, [0, 0.74, -0.07], [0, 0, 0], [1, 1.25, 0.8]))
    p.push(place(cyl(0.02, 0.02, 1.15, 6), 0x7a5a30, [0.28, 0.58, 0.1]))
    p.push(place(sph(0.085, 10, 8), look.accent, [0.28, 1.2, 0.1]))
    p.push(place(new TorusGeometry(0.1, 0.015, 6, 12), look.secondary, [0.28, 1.2, 0.1]))
    arms(p, look, 0.5)
  } else {
    legs(p, look)
    torso(p, look, isCommander ? 1.1 : 1)
    arms(p, look)
    const helmCol = isCommander && (slug === 'rowan' || slug === 'brack' || slug === 'morrow') ? look.secondary : role === 'pike' || role === 'blade' ? look.secondary : null
    head(p, look, role === 'bow' ? null : helmCol ?? look.secondary)
    if (role === 'bow') { hood(p, look); bow(p, look) }
    if (role === 'blade' || (isCommander && slug !== 'morrow')) { sword(p, look); shield(p, look) }
    if (role === 'pike') pike(p, look)
    if (isCommander) {
      p.push(place(sph(0.13, 10, 8), look.secondary, [-0.22, 0.58, 0]), place(sph(0.13, 10, 8), look.secondary, [0.22, 0.58, 0]))
      if (look.cape !== undefined) p.push(place(new BoxGeometry(0.4, 0.55, 0.03), look.cape, [0, 0.42, -0.23], [0.12, 0, 0]))
      p.push(place(cyl(0.015, 0.015, 0.1, 5), look.accent, [0, 1.0, 0], [0, 0, 0], [1, 1, 1]), place(sph(0.05, 8, 6), look.accent, [0, 1.04, -0.03]))
    }
    if (slug === 'morrow') pike(p, look, 0.3, 1.25)
    if (slug === 'brack') p.push(place(cyl(0.02, 0.02, 0.6, 6), 0x7a5a30, [0.3, 0.5, 0.1]), place(new BoxGeometry(0.2, 0.14, 0.03), 0xdfe6ee, [0.38, 0.78, 0.1]))
  }
  const geometry = mergeGeometries(p, false)
  geometry.computeVertexNormals()
  return { geometry, height: 1 }
}
