// Procedural terrain pieces, rounded and low-poly: clustered trees, rocks, hill mounds, castle walls and gates, an arch bridge, a camp, the keep's great lantern.
// Each kind is one merged vertex-coloured geometry drawn as one InstancedMesh. None of them takes pointer events (rule 25).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry, InstancedMesh, Matrix4, Object3D, PointLight, Shape, SphereGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { MapState } from '../engine'
import { BASE, hash2, tilesOf, tileX, tileZ, topOf, terrainAt } from './layout'
import { place } from './standin'

const noRaycast = (): void => {}
const merge = (parts: BufferGeometry[]): BufferGeometry => { const g = mergeGeometries(parts, false); g.computeVertexNormals(); return g }

// ---------------------------------------------------------------- geometries
function treeRound(): BufferGeometry {
  return merge([
    place(new CylinderGeometry(0.035, 0.05, 0.22, 7), 0x7a4a26, [0, 0.11, 0]),
    place(new SphereGeometry(0.2, 10, 8), 0x3f9a3c, [0, 0.36, 0], [0, 0, 0], [1, 0.95, 1]),
    place(new SphereGeometry(0.14, 9, 7), 0x57b04a, [0.1, 0.5, 0.03]),
    place(new SphereGeometry(0.12, 9, 7), 0x35893a, [-0.1, 0.27, -0.06]),
  ])
}
function treePine(): BufferGeometry {
  return merge([
    place(new CylinderGeometry(0.03, 0.045, 0.2, 7), 0x6a3f20, [0, 0.1, 0]),
    place(new ConeGeometry(0.21, 0.3, 9), 0x2f7a46, [0, 0.27, 0]),
    place(new ConeGeometry(0.17, 0.27, 9), 0x378a4e, [0, 0.45, 0]),
    place(new ConeGeometry(0.12, 0.24, 9), 0x419a56, [0, 0.62, 0]),
  ])
}
function rock(): BufferGeometry {
  return merge([
    place(new DodecahedronGeometry(0.13, 0), 0x9a9a98, [0, 0.07, 0], [0.3, 0.5, 0.1], [1.2, 0.8, 1]),
    place(new DodecahedronGeometry(0.08, 0), 0xaaaaa6, [0.13, 0.04, 0.05], [0.1, 0.2, 0.3]),
  ])
}
function wallBlock(): BufferGeometry {
  const parts: BufferGeometry[] = [
    place(new BoxGeometry(0.98, 0.5, 0.98), 0xc2baab, [0, 0.25, 0]),
    place(new BoxGeometry(1.0, 0.05, 1.0), 0xd8d0bf, [0, 0.51, 0]),
    place(new BoxGeometry(1.0, 0.07, 1.0), 0x9a9284, [0, 0.03, 0]),
  ]
  const m = 0.34
  for (const [x, z] of [[-m, -m], [0, -m], [m, -m], [-m, 0], [m, 0], [-m, m], [0, m], [m, m]] as [number, number][]) parts.push(place(new BoxGeometry(0.2, 0.14, 0.2), 0xd2c9b7, [x, 0.6, z]))
  return merge(parts)
}
function gatePost(): BufferGeometry {
  // two squat towers either side of the opening (wall axis = x)
  const parts: BufferGeometry[] = []
  for (const sx of [-1, 1]) {
    parts.push(place(new CylinderGeometry(0.17, 0.2, 0.78, 12), 0xc2baab, [sx * 0.38, 0.39, 0]))
    parts.push(place(new CylinderGeometry(0.22, 0.2, 0.08, 12), 0xd8d0bf, [sx * 0.38, 0.8, 0]))
    parts.push(place(new ConeGeometry(0.24, 0.3, 12), 0xb8452f, [sx * 0.38, 1.0, 0]))
    parts.push(place(new BoxGeometry(0.1, 0.22, 0.02), 0xc83a32, [sx * 0.38, 0.55, 0.2]))
  }
  parts.push(place(new BoxGeometry(0.24, 0.04, 0.8), 0x7a5a30, [0, 0.025, 0]))
  return merge(parts)
}
function tent(): BufferGeometry {
  return merge([
    place(new ConeGeometry(0.3, 0.42, 4), 0xe8e2d0, [0, 0.21, 0], [0, Math.PI / 4, 0]),
    place(new ConeGeometry(0.31, 0.2, 4), 0xc8483a, [0, 0.32, 0], [0, Math.PI / 4, 0], [1, 0.5, 1]),
    place(new CylinderGeometry(0.012, 0.012, 0.2, 5), 0x6a4a28, [0, 0.52, 0]),
    place(new BoxGeometry(0.1, 0.06, 0.01), 0xc83a32, [0.05, 0.6, 0]),
    place(new BoxGeometry(0.14, 0.12, 0.14), 0x9a6a3a, [0.3, 0.06, 0.15]),
  ])
}
function flower(): BufferGeometry { return merge([place(new SphereGeometry(0.03, 6, 5), 0xffffff, [0, 0.04, 0]), place(new CylinderGeometry(0.006, 0.006, 0.04, 4), 0x3a8a3a, [0, 0.02, 0])]) }
function lantern(): BufferGeometry {
  return merge([
    place(new CylinderGeometry(0.12, 0.15, 0.18, 8), 0x8a7a64, [0, 0.09, 0]),
    place(new BoxGeometry(0.2, 0.04, 0.2), 0xd6a53a, [0, 0.2, 0]),
    place(new SphereGeometry(0.15, 12, 10), 0xffc864, [0, 0.38, 0]),
    place(new BoxGeometry(0.03, 0.3, 0.03), 0xd6a53a, [0.12, 0.38, 0.12]), place(new BoxGeometry(0.03, 0.3, 0.03), 0xd6a53a, [-0.12, 0.38, 0.12]),
    place(new BoxGeometry(0.03, 0.3, 0.03), 0xd6a53a, [0.12, 0.38, -0.12]), place(new BoxGeometry(0.03, 0.3, 0.03), 0xd6a53a, [-0.12, 0.38, -0.12]),
    place(new ConeGeometry(0.2, 0.14, 8), 0xd6a53a, [0, 0.62, 0]),
  ])
}
function bridgeArch(axisX: boolean): BufferGeometry {
  const sh = new Shape()
  const hw = 0.5
  const hh = 0.3
  sh.moveTo(-hw, 0); sh.lineTo(-0.3, 0)
  sh.absellipse(0, 0, 0.3, 0.2, Math.PI, 0, true)
  sh.lineTo(hw, 0); sh.lineTo(hw, hh); sh.lineTo(-hw, hh); sh.lineTo(-hw, 0)
  const ex = new ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: false, curveSegments: 12 })
  ex.translate(0, 0, -0.4)
  const g = place(ex, 0xaaa59a, [0, 0.16, 0], [0, axisX ? 0 : Math.PI / 2, 0])
  const along = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number): BufferGeometry => place(new BoxGeometry(sx, sy, sz), c, axisX ? [x, y, z] : [z, y, x])
  return merge([
    g,
    along(0, 0.5, 0, 1.0, 0.03, 0.8, 0xc9c0ad),
    along(0, 0.55, 0.36, 1.0, 0.1, 0.1, 0xd8d0bf), along(0, 0.55, -0.36, 1.0, 0.1, 0.1, 0xd8d0bf),
    along(0.46, 0.62, 0.36, 0.1, 0.07, 0.12, 0xe2dac8), along(-0.46, 0.62, 0.36, 0.1, 0.07, 0.12, 0xe2dac8),
    along(0.46, 0.62, -0.36, 0.1, 0.07, 0.12, 0xe2dac8), along(-0.46, 0.62, -0.36, 0.1, 0.07, 0.12, 0xe2dac8),
  ])
}

// ---------------------------------------------------------------- instancing helper
interface Inst { x: number; y: number; z: number; rot?: number; s?: number; color?: number }
function Instanced({ geometry, items, shadow = true, flatColors = false }: { geometry: BufferGeometry; items: Inst[]; shadow?: boolean; flatColors?: boolean }): React.JSX.Element | null {
  const ref = useRef<InstancedMesh>(null)
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const o = new Object3D()
    const c = new Color()
    items.forEach((it, i) => {
      o.position.set(it.x, it.y, it.z)
      o.rotation.set(0, it.rot ?? 0, 0)
      o.scale.setScalar(it.s ?? 1)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      c.set(it.color ?? 0xffffff)
      mesh.setColorAt(i, c)
    })
    mesh.count = items.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items])
  if (!items.length) return null
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, items.length]} castShadow={shadow} receiveShadow raycast={noRaycast} frustumCulled={false}>
      <meshStandardMaterial vertexColors={!flatColors} roughness={0.8} />
    </instancedMesh>
  )
}

const FLOWER_COLORS = [0xffffff, 0xffe066, 0xff8fb3, 0xc6a3ff]

export function Props({ map }: { map: MapState }): React.JSX.Element {
  const tiles = useMemo(() => tilesOf(map), [map])
  const geos = useMemo(() => ({ round: treeRound(), pine: treePine(), rock: rock(), wall: wallBlock(), gate: gatePost(), tent: tent(), flower: flower(), lantern: lantern() }), [])
  const data = useMemo(() => {
    const round: Inst[] = [], pines: Inst[] = [], rocks: Inst[] = [], walls: Inst[] = [], gates: Inst[] = [], tents: Inst[] = [], flowers: Inst[] = []
    const bridges: { x: number; z: number; axisX: boolean }[] = []
    let lan: { s: number; x: number; y: number; z: number } | null = null
    const corners: [number, number][] = [[-0.27, -0.26], [0.27, -0.24], [-0.25, 0.27], [0.26, 0.27]]
    const tone = (k: number): number => { const v = 0.82 + k * 0.3; return new Color(v, v, v).getHex() }
    for (const t of tiles) {
      const x = tileX(t.x, map.w)
      const z = tileZ(t.y, map.h)
      const top = topOf(t.t)
      if (t.t === 'forest') {
        const n = 3
        const start = Math.floor(hash2(t.x, t.y, 1) * 4)
        for (let k = 0; k < n; k++) {
          const [cx, cz] = corners[(start + k) % 4] as [number, number]
          const isPine = hash2(t.x, t.y, 10 + k) > 0.5
          const it: Inst = { x: x + cx + (hash2(t.x, t.y, 20 + k) - 0.5) * 0.08, y: top, z: z + cz + (hash2(t.x, t.y, 30 + k) - 0.5) * 0.08, rot: hash2(t.x, t.y, 40 + k) * 6.28, s: 0.78 + hash2(t.x, t.y, 50 + k) * 0.35, color: tone(hash2(t.x, t.y, 60 + k)) }
          ;(isPine ? pines : round).push(it)
        }
      } else if (t.t === 'hill') {
        const a = hash2(t.x, t.y, 70)
        rocks.push({ x: x + (a > 0.5 ? 0.3 : -0.3), y: top, z: z + (hash2(t.x, t.y, 71) > 0.5 ? 0.3 : -0.3), rot: a * 6, s: 0.9 + a * 0.4 })
        if (hash2(t.x, t.y, 72) > 0.4) rocks.push({ x: x - (a > 0.5 ? 0.3 : -0.3), y: top, z: z + (hash2(t.x, t.y, 73) > 0.5 ? -0.3 : 0.3), rot: a * 9, s: 0.7 })
      } else if (t.t === 'wall') {
        walls.push({ x, y: BASE, z, color: tone(hash2(t.x, t.y, 80)) })
      } else if (t.t === 'gate') {
        const wx = terrainAt(map, t.x - 1, t.y) === 'wall' || terrainAt(map, t.x + 1, t.y) === 'wall'
        gates.push({ x, y: top, z, rot: wx ? 0 : Math.PI / 2 })
      } else if (t.t === 'bridge') {
        const walkX = ['bridge', 'road'].includes(terrainAt(map, t.x - 1, t.y)) || ['bridge', 'road'].includes(terrainAt(map, t.x + 1, t.y))
        bridges.push({ x, z, axisX: walkX })
      } else if (t.t === 'camp') {
        tents.push({ x: x - 0.1, y: top, z: z - 0.1, rot: hash2(t.x, t.y, 90) * 0.6 - 0.3, s: 0.85 })
      } else if (t.t === 'keep') {
        // the great lantern stands on the keep tile nearest the board's north-east corner
        const score = -t.y * 100 + t.x
        if (!lan || score > lan.s) lan = { s: score, x: x + 0.3, y: top, z: z - 0.3 }
      } else if (t.t === 'plain') {
        const h = hash2(t.x, t.y, 100)
        if (h > 0.55) {
          const k = Math.floor(hash2(t.x, t.y, 101) * 4)
          const [cx, cz] = corners[k] as [number, number]
          flowers.push({ x: x + cx, y: top, z: z + cz, color: FLOWER_COLORS[Math.floor(hash2(t.x, t.y, 102) * 4)], s: 1 })
          flowers.push({ x: x + cx * 0.8 + 0.06, y: top, z: z + cz * 0.8 - 0.04, color: FLOWER_COLORS[Math.floor(hash2(t.x, t.y, 103) * 4)], s: 0.8 })
        }
        if (h < 0.07) rocks.push({ x: x + 0.28, y: top, z: z + 0.27, rot: h * 90, s: 0.8 })
      }
    }
    return { round, pines, rocks, walls, gates, tents, flowers, bridges, lan: lan as null | { x: number; y: number; z: number } }
  }, [tiles, map])
  const bridgeGeoX = useMemo(() => bridgeArch(true), [])
  const bridgeGeoZ = useMemo(() => bridgeArch(false), [])
  const lamp = useRef<PointLight>(null)
  useFrame((s) => { if (lamp.current) lamp.current.intensity = 5.5 + Math.sin(s.clock.elapsedTime * 3.1) * 0.5 + Math.sin(s.clock.elapsedTime * 7.3) * 0.25 })
  return (
    <group>
      <Instanced geometry={geos.round} items={data.round} />
      <Instanced geometry={geos.pine} items={data.pines} />
      <Instanced geometry={geos.rock} items={data.rocks} />
      <Instanced geometry={geos.wall} items={data.walls} />
      <Instanced geometry={geos.gate} items={data.gates} />
      <Instanced geometry={geos.tent} items={data.tents} />
      <Instanced geometry={geos.flower} items={data.flowers} shadow={false} flatColors />
      {data.bridges.map((b, i) => <mesh key={i} geometry={b.axisX ? bridgeGeoX : bridgeGeoZ} position={[b.x, 0, b.z]} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.85} /></mesh>)}
      {data.lan && (
        <group position={[data.lan.x, data.lan.y, data.lan.z]}>
          <mesh geometry={geos.lantern} castShadow raycast={noRaycast}><meshStandardMaterial vertexColors roughness={0.5} emissive={0xffa030} emissiveIntensity={0.55} /></mesh>
          <pointLight ref={lamp} position={[0, 0.45, 0]} color={0xffb860} distance={5.5} decay={1.6} intensity={5.5} />
        </group>
      )}
    </group>
  )
}
