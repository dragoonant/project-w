// Spell and clash effects, drawn from the director's `fxList` through small pools of spheres, cones, rings and text sprites. Nothing here is pickable.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, ConeGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import type { MapState } from '../engine'
import { terrainAt, tileX, tileZ, topOf } from './layout'
import { fxList, type Fx } from './vis'

const noRaycast = (): void => {}
const textCache = new Map<string, CanvasTexture>()
function textTexture(text: string, color: string): CanvasTexture {
  const key = `${text}|${color}`
  let t = textCache.get(key)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = 256; c.height = 96
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.font = 'bold 64px sans-serif'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.lineWidth = 10; g.strokeStyle = 'rgba(20,10,5,0.9)'; g.lineJoin = 'round'
  g.strokeText(text, 128, 50)
  g.fillStyle = color
  g.fillText(text, 128, 50)
  t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  textCache.set(key, t)
  return t
}

const N_SPHERE = 120, N_CONE = 48, N_RING = 10, N_TEXT = 14
const tmpC = new Color()
const UP = new Vector3(0, 1, 0)

export function Effects({ map }: { map: MapState }): React.JSX.Element {
  const sphereGeo = useMemo(() => new SphereGeometry(1, 10, 8), [])
  const coneGeo = useMemo(() => { const g = new ConeGeometry(1, 1, 7); g.translate(0, 0.5, 0); return g }, [])
  const ringGeo = useMemo(() => { const g = new RingGeometry(0.8, 1, 36); g.rotateX(-Math.PI / 2); return g }, [])
  const spheres = useRef<Mesh[]>([])
  const cones = useRef<Mesh[]>([])
  const rings = useRef<Mesh[]>([])
  const texts = useRef<Sprite[]>([])
  const root = useRef<Group>(null)
  const mats = useMemo(() => ({
    sphere: Array.from({ length: N_SPHERE }, () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending })),
    cone: Array.from({ length: N_CONE }, () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })),
    ring: Array.from({ length: N_RING }, () => new MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, blending: AdditiveBlending })),
    text: Array.from({ length: N_TEXT }, () => new SpriteMaterial({ transparent: true, depthTest: false, toneMapped: false })),
  }), [])

  useFrame(() => {
    let si = 0, ci = 0, ri = 0, ti = 0
    for (const m of spheres.current) m.visible = false
    for (const m of cones.current) { m.visible = false; m.quaternion.identity() }
    for (const m of rings.current) m.visible = false
    for (const m of texts.current) m.visible = false
    const base = (f: { x: number; y: number }): [number, number, number] => [tileX(f.x, map.w), topOf(terrainAt(map, Math.round(f.x), Math.round(f.y))), tileZ(f.y, map.h)]
    const sphere = (x: number, y: number, z: number, r: number, color: string, a: number): void => {
      if (si >= N_SPHERE || a <= 0.01) return
      const m = spheres.current[si]; const mt = mats.sphere[si]
      si++
      if (!m || !mt) return
      m.visible = true; m.position.set(x, y, z); m.scale.setScalar(r); mt.color.set(color); mt.opacity = Math.min(1, a)
    }
    const cone = (x: number, y: number, z: number, sx: number, sy: number, rx: number, rz: number, color: string, a: number): void => {
      if (ci >= N_CONE || a <= 0.01) return
      const m = cones.current[ci]; const mt = mats.cone[ci]
      ci++
      if (!m || !mt) return
      m.visible = true; m.position.set(x, y, z); m.scale.set(sx, sy, sx); m.rotation.set(rx, 0, rz); mt.color.set(color); mt.opacity = Math.min(1, a)
    }
    const ring = (x: number, y: number, z: number, r: number, color: string, a: number): void => {
      if (ri >= N_RING || a <= 0.01) return
      const m = rings.current[ri]; const mt = mats.ring[ri]
      ri++
      if (!m || !mt) return
      m.visible = true; m.position.set(x, y + 0.03, z); m.scale.setScalar(r); mt.color.set(color); mt.opacity = Math.min(1, a)
    }
    const text = (x: number, y: number, z: number, str: string, color: string, a: number): void => {
      if (ti >= N_TEXT) return
      const s = texts.current[ti]; const mt = mats.text[ti]
      ti++
      if (!s || !mt) return
      s.visible = true; s.position.set(x, y, z); mt.map = textTexture(str, color); mt.opacity = a; mt.needsUpdate = true
    }
    for (const f of fxList as Fx[]) {
      const t = f.t
      const [bx, by, bz] = base(f)
      const col = f.color ?? '#ffffff'
      switch (f.kind) {
        case 'float': text(bx, by + (f.h ?? 1) + t * 0.7, bz, f.text ?? '', col, t < 0.75 ? 1 : 1 - (t - 0.75) * 4); break
        case 'burst': {
          const e = 1 - (1 - t) * (1 - t)
          sphere(bx, by + 0.4, bz, 0.12 + e * 0.5, col, (1 - t) * 0.7)
          for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; const up = (i % 3) * 0.12; sphere(bx + Math.cos(a) * e * 0.6, by + 0.4 + up + e * 0.2, bz + Math.sin(a) * e * 0.6, 0.05 * (1 - t) + 0.01, '#fff3c0', 1 - t) }
          break
        }
        case 'ring': ring(bx, by, bz, 0.2 + t * 0.9, col, (1 - t) * 0.95); break
        case 'heal':
          ring(bx, by, bz, 0.5, col, Math.sin(t * Math.PI) * 0.8)
          for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + t * 4; const h = ((t * 1.2 + i / 8) % 1) * 0.9; sphere(bx + Math.cos(a) * 0.28, by + 0.1 + h, bz + Math.sin(a) * 0.28, 0.035, col, Math.sin(Math.min(1, (h / 0.9)) * Math.PI)) }
          break
        case 'bolt': {
          const [x2, y2, z2] = base({ x: f.x2 ?? f.x, y: f.y2 ?? f.y })
          for (let k = 0; k < 7; k++) {
            const u = Math.max(0, Math.min(1, t * 1.15 - k * 0.04))
            const arc = Math.sin(u * Math.PI) * 0.6
            sphere(bx + (x2 - bx) * u, by + 0.7 + (y2 - by) * u + arc, bz + (z2 - bz) * u, 0.13 - k * 0.014, k === 0 ? '#fff0a0' : col, k === 0 ? 1 : 0.85 - k * 0.1)
          }
          break
        }
        case 'arrow': {
          const [x2, y2, z2] = base({ x: f.x2 ?? f.x, y: f.y2 ?? f.y })
          for (let k = 0; k < 4; k++) {
            const u = Math.max(0, Math.min(1, t * 1.3 - k * 0.09))
            if (u <= 0 || u >= 1) continue
            const off = (k - 1.5) * 0.1
            const px = bx + (x2 - bx) * u + off, pz = bz + (z2 - bz) * u - off
            const py = by + 0.45 + (y2 - by) * u + Math.sin(u * Math.PI) * 0.7
            const dir = new Vector3(x2 - bx, (y2 - by) + Math.cos(u * Math.PI) * 0.7 * Math.PI, z2 - bz).normalize()
            const m = cones.current[ci]; const mt = mats.cone[ci]
            ci++
            if (m && mt) { m.visible = true; m.position.set(px, py, pz); m.scale.set(0.022, 0.24, 0.022); m.quaternion.setFromUnitVectors(UP, dir); mt.color.set(col); mt.opacity = 1 }
          }
          break
        }
        case 'briars': {
          const g = Math.min(1, t * 2.2)
          const fade = t > 0.75 ? 1 - (t - 0.75) * 4 : 1
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2
            const r = 0.18 + (i % 2) * 0.16
            cone(bx + Math.cos(a) * r, by, bz + Math.sin(a) * r, 0.05, 0.5 * g * (0.7 + (i % 3) * 0.2), Math.sin(a) * 0.25, -Math.cos(a) * 0.25, i % 2 ? '#3f8a2f' : '#2e6a24', fade)
          }
          break
        }
        case 'dust':
          for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; sphere(bx + Math.cos(a) * t * 0.9, by + 0.12 + t * 0.15, bz + Math.sin(a) * t * 0.9, 0.12 + t * 0.12, col, (1 - t) * 0.5) }
          break
        default: break
      }
    }
    void tmpC
  })

  return (
    <group ref={root} raycast={noRaycast}>
      {Array.from({ length: N_SPHERE }, (_, i) => <mesh key={`s${i}`} ref={(m) => { if (m) { spheres.current[i] = m; m.raycast = noRaycast; m.visible = false } }} geometry={sphereGeo} material={mats.sphere[i]} frustumCulled={false} renderOrder={8} />)}
      {Array.from({ length: N_CONE }, (_, i) => <mesh key={`c${i}`} ref={(m) => { if (m) { cones.current[i] = m; m.raycast = noRaycast; m.visible = false } }} geometry={coneGeo} material={mats.cone[i]} frustumCulled={false} renderOrder={8} />)}
      {Array.from({ length: N_RING }, (_, i) => <mesh key={`r${i}`} ref={(m) => { if (m) { rings.current[i] = m; m.raycast = noRaycast; m.visible = false } }} geometry={ringGeo} material={mats.ring[i]} frustumCulled={false} renderOrder={8} />)}
      {Array.from({ length: N_TEXT }, (_, i) => <sprite key={`t${i}`} ref={(m) => { if (m) { texts.current[i] = m; m.raycast = noRaycast; m.visible = false; m.scale.set(0.9, 0.34, 1) } }} material={mats.text[i]} renderOrder={14} />)}
    </group>
  )
}
