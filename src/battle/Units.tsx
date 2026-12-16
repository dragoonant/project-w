// Units: one InstancedMesh per figure part per skin (a squad shows one small figure per point of strength, up to ten), plus a ring and a strength badge under each unit.
// Figures, rings and badges take no pointer events (rule 25): every raycast is a no-op.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Color, DoubleSide, Group, InstancedMesh, Mesh, Object3D, Sprite, SpriteMaterial, SRGBColorSpace } from 'three'
import type { MapState } from '../engine'
import { vis, useVisList, SLOTS, type UVis } from './vis'
import { getKit, figureHeight, isTroopSkin } from './assets'
import { terrainAt, tileX, tileZ, topOf } from './layout'

const noRaycast = (): void => {}

/** Formation slots in the order soldiers stand; any prefix is a tidy block (so losses leave a tidy squad). [along facing, across] in tile units. */
const FORM: [number, number][] = [[0, -0.1], [0, 0.1], [0.27, 0], [-0.27, 0], [0, -0.3], [0, 0.3], [0.27, -0.21], [0.27, 0.21], [-0.27, -0.21], [-0.27, 0.21]]
const FALL_ORDER = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
void FALL_ORDER

const angDiff = (a: number, b: number): number => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }
const smoothstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

function standY(map: MapState, x: number, y: number): number {
  return topOf(terrainAt(map, Math.round(x), Math.round(y)))
}

const o = new Object3D()
const col = new Color()

function SkinInstances({ skin, map }: { skin: string; map: MapState }): React.JSX.Element {
  const kit = useMemo(() => getKit(skin), [skin])
  const troop = isTroopSkin(skin)
  const cap = troop ? 220 : 8
  const refs = useRef<(InstancedMesh | null)[]>([])
  const height = figureHeight(skin)
  useFrame((state, dt) => {
    const time = state.clock.elapsedTime
    let n = 0
    const first = refs.current[0]
    if (!first) return
    for (const v of vis.values()) {
      if (v.skin !== skin || v.hidden || v.appear <= 0.001) continue
      v.dyaw += angDiff(v.dyaw, v.yaw) * Math.min(1, dt * 9)
      const base = standY(map, v.x, v.y)
      const sx = tileX(v.x + v.ox, map.w)
      const sz = tileZ(v.y + v.oz, map.h)
      const dim = v.done && !v.hot
      const slots = v.kind === 'commander' ? 1 : SLOTS
      for (let i = 0; i < slots; i++) {
        const fall = v.slots[i] as number
        if (fall >= 0.999 && v.scatter === 0) continue
        if (n >= cap) break
        const f: [number, number] = v.kind === 'commander' ? [0, 0] : (FORM[i] as [number, number])
        // formation axes follow the side so the front rank faces the foe
        const face = v.side === 'player' ? 1 : -1
        let px = sx + f[0] * face
        let pz = sz + f[1] * face
        let py = base + v.hop
        let yaw = v.dyaw
        let scale = height * v.appear
        let pitch = v.lean
        const ph = v.phase + i * 1.7
        py += (Math.sin(time * 2.4 + ph) * 0.5 + 0.5) * (v.kind === 'commander' ? 0.014 : 0.01) * (v.done ? 0.2 : 1)
        if (v.scatter > 0) {
          const a = ((i * 2.399 + v.phase) % (Math.PI * 2))
          const s = v.scatter
          px += Math.cos(a) * s * 1.5
          pz += Math.sin(a) * s * 1.5
          py += Math.abs(Math.sin(s * 14 + i)) * 0.1 * (1 - s)
          yaw = a
          scale *= 1 - smoothstep(0.55, 1, s)
        }
        if (fall > 0) {
          pitch += -fall * 1.45
          py -= fall * 0.02
          scale *= 1 - smoothstep(0.78, 1, fall)
        }
        if (scale <= 0.001) continue
        o.position.set(px, py, pz)
        o.rotation.set(pitch, yaw, 0, 'YXZ')
        o.scale.setScalar(scale)
        o.updateMatrix()
        // lean pivots at the feet; a Euler of order YXZ already does (origin at y = 0)
        for (const m of refs.current) {
          if (!m) continue
          m.setMatrixAt(n, o.matrix)
          if (dim) col.setRGB(0.6, 0.6, 0.72)
          else col.setRGB(1, 1, 1)
          if (v.elite) col.multiply(tmpElite)
          if (v.flash > 0) col.setRGB(col.r + v.flash * 1.2, col.g + v.flash * 0.25, col.b + v.flash * 0.25)
          m.setColorAt(n, col)
        }
        n++
      }
    }
    for (const m of refs.current) {
      if (!m) continue
      m.count = n
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
  })
  return (
    <group>
      {kit.parts.map((p, i) => (
        <instancedMesh key={`${skin}-${i}-${kit.glb}`} ref={(m) => { refs.current[i] = m; if (m) { m.count = 0; m.frustumCulled = false; m.raycast = noRaycast } }} args={[p.geometry, p.material, cap]} castShadow receiveShadow />
      ))}
    </group>
  )
}
const tmpElite = new Color(1.1, 1.02, 0.78)

const badgeCache = new Map<string, CanvasTexture>()
function badgeTexture(side: string, value: number, commander: boolean): CanvasTexture {
  const key = `${side}-${value}-${commander ? 1 : 0}`
  let t = badgeCache.get(key)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.beginPath(); g.arc(48, 48, 40, 0, Math.PI * 2)
  g.fillStyle = side === 'player' ? '#2a56b8' : '#2f6a34'
  g.fill()
  g.lineWidth = 7
  g.strokeStyle = commander ? '#f2c14e' : side === 'player' ? '#d8e4ff' : '#e0a84a'
  g.stroke()
  g.fillStyle = '#ffffff'
  g.font = `bold ${value >= 10 ? 44 : 54}px sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(String(value), 48, 52)
  t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  badgeCache.set(key, t)
  return t
}

function UnitMarker({ id, map }: { id: string; map: MapState }): React.JSX.Element | null {
  const group = useRef<Group>(null)
  const ring = useRef<Mesh>(null)
  const ring2 = useRef<Mesh>(null)
  const sprite = useRef<Sprite>(null)
  const matRef = useRef<SpriteMaterial>(null)
  const lastKey = useRef('')
  const first = vis.get(id)
  const commander = first?.kind === 'commander'
  useFrame((state) => {
    const v = vis.get(id)
    const g = group.current
    if (!v || !g) { if (g) g.visible = false; return }
    g.visible = true
    g.position.set(tileX(v.x + v.ox * 0.5, map.w), standY(map, v.x, v.y) + v.hop * 0.3 + 0.012, tileZ(v.y + v.oz * 0.5, map.h))
    const alpha = Math.max(0, Math.min(1, v.marker * v.appear))
    const dim = v.done && !v.hot
    if (ring.current) { (ring.current.material as { opacity: number }).opacity = (dim ? 0.38 : 0.95) * alpha }
    if (ring2.current) { (ring2.current.material as { opacity: number }).opacity = (dim ? 0.3 : 0.85) * alpha }
    const sp = sprite.current
    const m = matRef.current
    if (sp && m) {
      const key = `${v.side}-${v.shown}`
      if (key !== lastKey.current) { lastKey.current = key; m.map = badgeTexture(v.side, v.shown, v.kind === 'commander'); m.needsUpdate = true }
      m.opacity = (dim ? 0.55 : 1) * alpha
      const bob = Math.sin(state.clock.elapsedTime * 2 + v.phase) * 0.012
      sp.position.set(0.0, (v.kind === 'commander' ? figureHeight(v.skin) + 0.2 : 0.62) + bob, v.kind === 'commander' ? 0 : 0)
    }
  })
  if (!first) return null
  const color = first.side === 'player' ? 0x3d86ff : 0xe58a1f
  const r = commander ? 0.47 : 0.45
  return (
    <group ref={group} raycast={noRaycast}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} renderOrder={3}>
        <ringGeometry args={[r - 0.075, r, 40]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} side={DoubleSide} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      {commander && (
        <mesh ref={ring2} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} renderOrder={3}>
          <ringGeometry args={[r - 0.15, r - 0.09, 40]} />
          <meshBasicMaterial color={0xffd45a} transparent depthWrite={false} side={DoubleSide} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      )}
      <sprite ref={sprite} scale={commander ? [0.34, 0.34, 1] : [0.3, 0.3, 1]} raycast={noRaycast} renderOrder={12}>
        <spriteMaterial ref={matRef} transparent depthTest={false} toneMapped={false} />
      </sprite>
    </group>
  )
}

export function Units({ map }: { map: MapState }): React.JSX.Element {
  const ids = useVisList((s) => s.ids)
  const version = useVisList((s) => s.version)
  const skins = useMemo(() => [...new Set([...vis.values()].map((v: UVis) => v.skin))].sort(), [ids, version]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void version }, [version])
  return (
    <group>
      {skins.map((s) => <SkinInstances key={s} skin={s} map={map} />)}
      {ids.map((id) => <UnitMarker key={id} id={id} map={map} />)}
    </group>
  )
}
