// The one R3F canvas of the battle: lights, board, units, effects, camera. Pointer input is the camera's (taps resolve by tile raycast only; models carry no handlers).
import { useEffect, useMemo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ACESFilmicToneMapping, PCFSoftShadowMap, PerspectiveCamera, Vector3 } from 'three'
import type { MapState } from '../engine'
import { Board, pickables } from './Board'
import { Units } from './Units'
import { Overlay } from './Overlay'
import { Effects } from './Effects'
import { BoardCamera } from './camera'
import { setHover, tapTile, useBattle } from './game'
import { vis, cameraHooks } from './vis'
import { useClash } from './clash/ClashStage'
import { figureHeight } from './assets'
import { tileX, tileZ, topOf, terrainAt } from './layout'

/** Screen-side hooks for tests and tools (window.__pw.view). */
export const viewApi: {
  cam: BoardCamera | null
  tileToScreen(x: number, y: number): { x: number; y: number } | null
  unitHeadToScreen(id: string): { x: number; y: number } | null
  pickTile(cx: number, cy: number): { x: number; y: number } | null
  stats(): { calls: number; triangles: number; programs: number; geometries: number; textures: number }
} = { cam: null, tileToScreen: () => null, unitHeadToScreen: () => null, pickTile: () => null, stats: () => ({ calls: 0, triangles: 0, programs: 0, geometries: 0, textures: 0 }) }

const FOV = 38

function fitDist(map: MapState, aspect: number, theta: number): number {
  const hw = map.w / 2 + 0.6
  const hh = map.h / 2 + 0.6
  const e = Math.PI / 2 - theta
  const t = Math.tan((FOV * Math.PI) / 360)
  const dv = ((hh * Math.sin(e) + 0.7 * Math.cos(e)) * 1.0) / t
  const dh = (hw * 1.12) / (t * aspect)
  return Math.max(dv, dh) * 1.16
}

function CameraRig({ map, focus }: { map: MapState; focus: { x: number; y: number } | null }): null {
  const { camera, gl, size } = useThree()
  const cam = useMemo(() => new BoardCamera(camera as PerspectiveCamera, gl.domElement), [camera, gl])
  useEffect(() => {
    cam.attach()
    cam.pickables = () => pickables.meshes
    const toTile = (cx: number, cy: number): { x: number; y: number } | null => {
      const i = cam.pickIndex(cx, cy)
      return i === null ? null : { x: i % map.w, y: Math.floor(i / map.w) }
    }
    cam.onTap = (cx, cy) => { const t = toTile(cx, cy); if (t) tapTile(t) }
    cam.onHover = (cx, cy) => setHover(toTile(cx, cy))
    cam.onLeave = () => setHover(null)
    viewApi.cam = cam
    viewApi.pickTile = toTile
    viewApi.stats = () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs?.length ?? 0, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures })
    const project = (x: number, y: number, z: number): { x: number; y: number } => {
      const cm = camera as PerspectiveCamera
      cm.updateMatrixWorld(true)
      const v = new Vector3(x, y, z).project(cm)
      const r = gl.domElement.getBoundingClientRect()
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
    }
    viewApi.tileToScreen = (x, y) => project(tileX(x, map.w), topOf(terrainAt(map, x, y)), tileZ(y, map.h))
    viewApi.unitHeadToScreen = (id) => {
      const v = vis.get(id)
      if (!v) return null
      return project(tileX(v.x, map.w), topOf(terrainAt(map, Math.round(v.x), Math.round(v.y))) + figureHeight(v.skin) * 0.9, tileZ(v.y, map.h))
    }
    cameraHooks.focus = (tiles, zoom) => {
      if (!tiles.length) return
      const mx = tiles.reduce((a, t) => a + tileX(t.x, map.w), 0) / tiles.length
      const mz = tiles.reduce((a, t) => a + tileZ(t.y, map.h), 0) / tiles.length
      let span = 0
      for (const a of tiles) for (const b of tiles) span = Math.max(span, Math.hypot(a.x - b.x, a.y - b.y))
      cam.focus(mx, mz, (zoom ? 5.2 : 6.2) + span * 1.5 + (zoom ?? 0), 0.88)
    }
    cameraHooks.release = () => cam.release()
    cameraHooks.panTo = (t) => cam.panTo(tileX(t.x, map.w), tileZ(t.y, map.h))
    return () => { cam.detach(); viewApi.cam = null; cameraHooks.focus = () => {}; cameraHooks.release = () => {}; cameraHooks.panTo = () => {} }
  }, [cam, camera, gl, map])

  // fit the board to the window on mount and on resize
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const theta = 0.92
    const wide = aspect > 1.05
    let dist = fitDist(map, aspect, theta)
    // phones: show about eleven tiles across and pan the rest
    if (!wide) dist = Math.min(dist, fitDist({ ...map, w: 6, h: map.h }, aspect, theta))
    cam.lim = { x: map.w / 2 + 0.5, z: map.h / 2 + 0.5 }
    cam.maxDist = Math.max(30, dist * 1.2)
    cam.minDist = 3.6
    const home = { tx: 0, tz: wide ? 0.5 : 0, az: 0.28, theta, dist }
    if (!wide && focus) { home.tx = tileX(focus.x, map.w); home.tz = tileZ(focus.y, map.h) + 1.2 }
    cam.setHome(home)
  }, [cam, map, size.width, size.height, focus])

  useFrame((_, dt) => cam.update(Math.min(dt, 0.1)))
  return null
}

export function Scene({ map, focus }: { map: MapState; focus: { x: number; y: number } | null }): React.JSX.Element {
  const extent = Math.max(map.w, map.h) * 0.75
  const small = typeof window !== 'undefined' && window.innerWidth < 700
  const ready = useBattle((s) => s.ready)
  const paused = useClash((s) => s.boardPaused)
  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'}
      shadows={{ type: PCFSoftShadowMap }}
      dpr={[1, small ? 1.5 : 2]}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
      camera={{ fov: FOV, near: 0.1, far: 150, position: [0, 14, 14] }}
      style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
    >
      <color attach="background" args={['#190e07']} />
      <fog attach="fog" args={['#190e07', 26, 58]} />
      <hemisphereLight args={['#fff1d6', '#8a5a36', 1.15]} />
      <directionalLight position={[-8, 15, 9]} intensity={2.7} color="#ffe2b4" castShadow shadow-mapSize={[small ? 1024 : 2048, small ? 1024 : 2048]} shadow-camera-left={-extent} shadow-camera-right={extent} shadow-camera-top={extent} shadow-camera-bottom={-extent} shadow-camera-near={2} shadow-camera-far={45} shadow-bias={-0.0004} shadow-normalBias={0.03} />
      <directionalLight position={[9, 6, -7]} intensity={0.55} color="#a9bdff" />
      {ready && <Board map={map} />}
      {ready && <Overlay map={map} />}
      {ready && <Units map={map} />}
      {ready && <Effects map={map} />}
      <CameraRig map={map} focus={focus} />
    </Canvas>
  )
}
