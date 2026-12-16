// The diorama: wooden table, thick board edge, raised bevelled tiles (grass cap over a soil body), animated water. Tiles are the only pick surface (rule 25).
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, ShaderMaterial, Texture } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { MapState } from '../engine'
import { CAP_COLOR, SOIL_COLOR, hash2, tilesOf, tileX, tileZ, topOf, terrainAt } from './layout'
import { loadTexture, makeWoodTexture } from './assets'
import { Props } from './Props'

const noRaycast = (): void => {}
/** Meshes a tap may hit: cap and body instances share the tile index. Filled by Tiles. */
export const pickables: { meshes: Mesh[]; map: MapState | null } = { meshes: [], map: null }

function Table({ w, h }: { w: number; h: number }): React.JSX.Element {
  const tex = useMemo(() => makeWoodTexture(), [])
  const real = useRef<Texture | null>(null)
  const matRef = useRef<MeshStandardMaterial>(null)
  useEffect(() => {
    let live = true
    void loadTexture('table-wood').then((t) => {
      if (!live || !t || !matRef.current) return
      t.repeat.set(10, 10); t.wrapS = t.wrapT = RepeatWrapping
      real.current = t
      matRef.current.map = t
      matRef.current.needsUpdate = true
    })
    return () => { live = false }
  }, [])
  tex.repeat.set(7, 7)
  const size = Math.max(w, h) * 6
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow raycast={noRaycast}>
      <planeGeometry args={[size, size]} />
      <meshStandardMaterial ref={matRef} map={tex} roughness={0.78} metalness={0} />
    </mesh>
  )
}

function Frame({ w, h }: { w: number; h: number }): React.JSX.Element {
  const t = 0.5 // rim width
  const top = 0.47
  const wood = 0x6a3d1c
  const brass = 0xd6a53a
  const geoX = useMemo(() => new RoundedBoxGeometry(w + t * 2, top, t, 3, 0.05), [w, t])
  const geoZ = useMemo(() => new RoundedBoxGeometry(t, top, h, 3, 0.05), [h, t])
  const strip = useMemo(() => new RoundedBoxGeometry(1, 0.5, 0.04, 2, 0.015), [])
  return (
    <group>
      <mesh geometry={geoX} position={[0, top / 2, -(h / 2 + t / 2)]} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial color={wood} roughness={0.6} /></mesh>
      <mesh geometry={geoX} position={[0, top / 2, h / 2 + t / 2]} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial color={wood} roughness={0.6} /></mesh>
      <mesh geometry={geoZ} position={[-(w / 2 + t / 2), top / 2, 0]} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial color={wood} roughness={0.6} /></mesh>
      <mesh geometry={geoZ} position={[w / 2 + t / 2, top / 2, 0]} castShadow receiveShadow raycast={noRaycast}><meshStandardMaterial color={wood} roughness={0.6} /></mesh>
      {/* brass inlay along the inner lip */}
      <mesh geometry={strip} scale={[w + 0.04, 1, 1]} position={[0, 0.25, -(h / 2 + 0.02)]} raycast={noRaycast}><meshStandardMaterial color={brass} roughness={0.35} metalness={0.6} /></mesh>
      <mesh geometry={strip} scale={[w + 0.04, 1, 1]} position={[0, 0.25, h / 2 + 0.02]} raycast={noRaycast}><meshStandardMaterial color={brass} roughness={0.35} metalness={0.6} /></mesh>
      <mesh geometry={strip} scale={[h + 0.04, 1, 1]} rotation={[0, Math.PI / 2, 0]} position={[-(w / 2 + 0.02), 0.25, 0]} raycast={noRaycast}><meshStandardMaterial color={brass} roughness={0.35} metalness={0.6} /></mesh>
      <mesh geometry={strip} scale={[h + 0.04, 1, 1]} rotation={[0, Math.PI / 2, 0]} position={[w / 2 + 0.02, 0.25, 0]} raycast={noRaycast}><meshStandardMaterial color={brass} roughness={0.35} metalness={0.6} /></mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[(sx as number) * (w / 2 + t / 2), top + 0.02, (sz as number) * (h / 2 + t / 2)]} castShadow raycast={noRaycast}>
          <sphereGeometry args={[0.13, 14, 10]} />
          <meshStandardMaterial color={brass} roughness={0.3} metalness={0.7} />
        </mesh>
      ))}
      {/* dark base under the tiles so seams read as seams */}
      <mesh position={[0, 0.06, 0]} receiveShadow raycast={noRaycast}>
        <boxGeometry args={[w + 0.02, 0.12, h + 0.02]} />
        <meshStandardMaterial color={0x5a3a1e} roughness={0.9} />
      </mesh>
    </group>
  )
}

function Tiles({ map }: { map: MapState }): React.JSX.Element {
  const capRef = useRef<InstancedMesh>(null)
  const bodyRef = useRef<InstancedMesh>(null)
  const tiles = useMemo(() => tilesOf(map), [map])
  const capGeo = useMemo(() => new RoundedBoxGeometry(0.985, 0.1, 0.985, 3, 0.035), [])
  const bodyGeo = useMemo(() => { const g = new RoundedBoxGeometry(0.97, 1, 0.97, 2, 0.03); g.translate(0, 0.5, 0); return g }, [])
  useEffect(() => {
    const cap = capRef.current
    const body = bodyRef.current
    if (!cap || !body) return
    const m = new Matrix4()
    const c = new Color()
    tiles.forEach((t, i) => {
      const top = topOf(t.t)
      const x = tileX(t.x, map.w)
      const z = tileZ(t.y, map.h)
      m.makeTranslation(x, top - 0.05, z)
      cap.setMatrixAt(i, m)
      const pair = CAP_COLOR[t.t] ?? CAP_COLOR.plain as [number, number]
      c.set(pair[(t.x + t.y) % 2 === 0 ? 0 : 1])
      const j = (hash2(t.x, t.y, 3) - 0.5) * 0.07
      c.offsetHSL(0, 0, j)
      cap.setColorAt(i, c)
      const bh = top - 0.09
      m.makeScale(1, bh, 1).setPosition(x, 0, z)
      body.setMatrixAt(i, m)
      c.set(SOIL_COLOR[t.t] ?? 0x96623a)
      c.offsetHSL(0, 0, (hash2(t.x, t.y, 5) - 0.5) * 0.06)
      body.setColorAt(i, c)
    })
    cap.instanceMatrix.needsUpdate = true
    body.instanceMatrix.needsUpdate = true
    if (cap.instanceColor) cap.instanceColor.needsUpdate = true
    if (body.instanceColor) body.instanceColor.needsUpdate = true
    cap.computeBoundingSphere(); body.computeBoundingSphere()
    pickables.meshes = [cap, body]
    pickables.map = map
    return () => { pickables.meshes = []; pickables.map = null }
  }, [tiles, map])
  return (
    <group>
      <instancedMesh ref={bodyRef} args={[bodyGeo, undefined, tiles.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[capGeo, undefined, tiles.length]} castShadow receiveShadow>
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
    </group>
  )
}

const waterVert = /* glsl */ `
attribute vec4 aSides;
varying vec2 vUv; varying vec4 vSides; varying vec3 vWorld;
void main(){ vUv = uv; vSides = aSides; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const waterFrag = /* glsl */ `
uniform float uTime; uniform float uAlpha; uniform vec3 uDeep; uniform vec3 uShallow;
varying vec2 vUv; varying vec4 vSides; varying vec3 vWorld;
float band(vec2 p, float t){ return sin(p.x*7.0 + sin(p.y*3.0+t)*1.6 + t*1.3)*0.5+0.5; }
void main(){
  vec2 p = vWorld.xz;
  float flow = uTime*0.9;
  float a = band(vec2(p.x*1.2, p.y*0.8 - flow), uTime*0.7);
  float b = band(vec2(p.x*1.9+3.0, p.y*1.1 - flow*1.4), uTime*0.9+2.0);
  float ripple = smoothstep(0.78, 0.98, a*b + 0.2*b);
  vec3 col = mix(uDeep, uShallow, 0.35 + 0.35*a);
  col += vec3(0.85,0.95,1.0) * ripple * 0.55;
  float edge = 0.0;
  edge = max(edge, vSides.x * (1.0 - smoothstep(0.0, 0.16, vUv.x)));
  edge = max(edge, vSides.y * (1.0 - smoothstep(0.0, 0.16, 1.0 - vUv.x)));
  edge = max(edge, vSides.z * (1.0 - smoothstep(0.0, 0.16, vUv.y)));
  edge = max(edge, vSides.w * (1.0 - smoothstep(0.0, 0.16, 1.0 - vUv.y)));
  float foam = edge * (0.55 + 0.45*sin(p.y*9.0 - uTime*2.0 + p.x*5.0));
  col = mix(col, vec3(1.0), clamp(foam,0.0,1.0)*0.75);
  gl_FragColor = vec4(col, uAlpha);
}`

function Water({ map }: { map: MapState }): React.JSX.Element | null {
  const mat = useMemo(() => new ShaderMaterial({ vertexShader: waterVert, fragmentShader: waterFrag, transparent: true, side: DoubleSide, depthWrite: false, uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.9 }, uDeep: { value: new Color(0x2c86c4) }, uShallow: { value: new Color(0x6fd0e8) } } }), [])
  const geo = useMemo(() => {
    const pos: number[] = []
    const uv: number[] = []
    const sides: number[] = []
    const idx: number[] = []
    const isWater = (x: number, y: number): boolean => { const t = terrainAt(map, x, y); return t === 'river' || t === 'ford' || t === 'bridge' }
    let n = 0
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const t = terrainAt(map, x, y)
      if (t !== 'river' && t !== 'ford' && t !== 'bridge') continue
      const yy = t === 'ford' ? 0.285 : 0.205
      const cx = tileX(x, map.w)
      const cz = tileZ(y, map.h)
      const s = 0.5
      const sd = [isWater(x - 1, y) ? 0 : 1, isWater(x + 1, y) ? 0 : 1, isWater(x, y - 1) ? 0 : 1, isWater(x, y + 1) ? 0 : 1]
      // the board edge and the map border carry no foam
      if (x === 0) sd[0] = 0; if (x === map.w - 1) sd[1] = 0; if (y === 0) sd[2] = 0; if (y === map.h - 1) sd[3] = 0
      if (t === 'bridge') { sd[0] = sd[1] = sd[2] = sd[3] = 0 }
      for (const [dx, dz, u, v] of [[-s, -s, 0, 0], [s, -s, 1, 0], [s, s, 1, 1], [-s, s, 0, 1]] as [number, number, number, number][]) { pos.push(cx + dx, yy, cz + dz); uv.push(u, v); sides.push(...sd) }
      idx.push(n, n + 2, n + 1, n, n + 3, n + 2)
      n += 4
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.setAttribute('aSides', new Float32BufferAttribute(sides, 4))
    g.setIndex(idx)
    return g
  }, [map])
  useFrame((s) => { mat.uniforms.uTime!.value = s.clock.elapsedTime })
  if (!geo.getAttribute('position').count) return null
  return <mesh geometry={geo} material={mat} raycast={noRaycast} renderOrder={1} />
}

export function Board({ map }: { map: MapState }): React.JSX.Element {
  return (
    <group>
      <Table w={map.w} h={map.h} />
      <Frame w={map.w} h={map.h} />
      <Tiles map={map} />
      <Props map={map} />
      <Water map={map} />
    </group>
  )
}
