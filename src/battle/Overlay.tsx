// Tile highlights: move range, attack targets, command range, spell targets, selection and hover rings. Flat quads drawn over the tile tops; never pickable.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Color, DoubleSide, InstancedMesh, Object3D, SRGBColorSpace, MeshBasicMaterial, PlaneGeometry } from 'three'
import { getUnit, query, SPELLS } from '../engine'
import type { MapState, State } from '../engine'
import { terrainAt, tileX, tileZ, topOf } from './layout'
import { canAct, useBattle, type BattleStore } from './game'

export interface Cell { x: number; y: number; color: number; layer?: number }
export interface OverlayData { strong: Cell[]; soft: Cell[]; rings: Cell[] }
const BLUE = 0x2f8dff, RED = 0xff3b3b, ORANGE = 0xffa233, GOLD = 0xffc02e, WHITE = 0xffffff, VIOLET = 0xc07bff, GREEN = 0x55ee88

export function computeOverlay(g: Pick<BattleStore, 'ready' | 'shown' | 'selected' | 'castSpell' | 'pending' | 'hover' | 'presenting' | 'scriptId' | 'finished'>, active: boolean): OverlayData {
  const out: OverlayData = { strong: [], soft: [], rings: [] }
  if (!g.ready || !g.shown.units) return out
  const s: State = g.shown
  const sel = g.selected ? getUnit(s, g.selected) : undefined
  if (sel) {
    out.rings.push({ x: sel.x, y: sel.y, color: WHITE, layer: 2 })
    if (sel.kind === 'commander' && sel.side === 'player') for (const p of query.commandRange(s, sel.id)) out.soft.push({ ...p, color: GOLD })
    else if (sel.leaderId) { const l = getUnit(s, sel.leaderId); if (l) for (const p of query.commandRange(s, l.id)) out.soft.push({ ...p, color: GOLD }) }
    if (active && sel.side === 'player' && !sel.done && s.phase === 'player') {
      if (g.castSpell) {
        const heal = SPELLS[g.castSpell]?.effect.kind !== 'damage'
        for (const id of query.castTargets(s, sel.id, g.castSpell)) { const u = getUnit(s, id); if (u) out.strong.push({ x: u.x, y: u.y, color: heal ? GREEN : VIOLET }) }
      } else {
        for (const m of query.moveRange(s, sel.id)) out.strong.push({ x: m.x, y: m.y, color: BLUE })
        const direct = new Set(query.attackTargets(s, sel.id).map((t) => t.targetId))
        for (const id of direct) { const u = getUnit(s, id); if (u) out.strong.push({ x: u.x, y: u.y, color: RED }) }
        if (!sel.moved) for (const u of s.units) if (u.side === 'enemy' && !direct.has(u.id) && query.attackTiles(s, sel.id, u.id).length > 0) out.rings.push({ x: u.x, y: u.y, color: ORANGE })
      }
    }
  }
  if (g.pending) { const t = getUnit(s, g.pending.targetId); if (t) out.rings.push({ x: t.x, y: t.y, color: g.pending.kind === 'attack' || SPELLS[g.pending.spellId ?? '']?.effect.kind === 'damage' ? RED : GREEN, layer: 3 }) }
  if (g.hover) out.rings.push({ x: g.hover.x, y: g.hover.y, color: WHITE, layer: 1 })
  return out
}

function squareTexture(fill: boolean): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const r = 22
  const rr = (m: number): void => { g.beginPath(); g.roundRect(m, m, 128 - m * 2, 128 - m * 2, r); }
  if (fill) { rr(6); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fill(); rr(6); g.lineWidth = 9; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.stroke() }
  else { rr(7); g.lineWidth = 13; g.strokeStyle = 'rgba(255,255,255,1)'; g.stroke() }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function Layer({ cells, map, texture, opacity, lift, pulse }: { cells: Cell[]; map: MapState; texture: CanvasTexture; opacity: number; lift: number; pulse: number }): React.JSX.Element {
  const ref = useRef<InstancedMesh>(null)
  const geo = useMemo(() => { const g = new PlaneGeometry(0.94, 0.94); g.rotateX(-Math.PI / 2); return g }, [])
  const mat = useMemo(() => new MeshBasicMaterial({ map: texture, transparent: true, opacity, depthWrite: false, toneMapped: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }), [texture, opacity])
  const cap = map.w * map.h * 2
  useEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new Object3D()
    const c = new Color()
    const n = Math.min(cells.length, cap)
    for (let i = 0; i < n; i++) {
      const it = cells[i] as Cell
      o.position.set(tileX(it.x, map.w), topOf(terrainAt(map, it.x, it.y)) + lift + (it.layer ?? 0) * 0.004, tileZ(it.y, map.h))
      o.scale.setScalar(1)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(it.color))
    }
    m.count = n
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [cells, map, lift, cap])
  useFrame((s) => { mat.opacity = opacity * (1 - pulse + pulse * (0.75 + 0.25 * Math.sin(s.clock.elapsedTime * 4.2))) })
  return <instancedMesh ref={ref} args={[geo, mat, cap]} raycast={() => {}} frustumCulled={false} renderOrder={5} />
}

export function Overlay({ map }: { map: MapState }): React.JSX.Element {
  const shown = useBattle((s) => s.shown)
  const selected = useBattle((s) => s.selected)
  const castSpell = useBattle((s) => s.castSpell)
  const pending = useBattle((s) => s.pending)
  const hover = useBattle((s) => s.hover)
  const presenting = useBattle((s) => s.presenting)
  const scriptId = useBattle((s) => s.scriptId)
  const finished = useBattle((s) => s.finished)
  const ready = useBattle((s) => s.ready)
  const seq = useBattle((s) => s.seq)
  const data = useMemo(() => computeOverlay({ ready, shown, selected, castSpell, pending, hover, presenting, scriptId, finished }, canAct()), [ready, shown, selected, castSpell, pending, hover, presenting, scriptId, finished, seq]) // eslint-disable-line react-hooks/exhaustive-deps
  const fillTex = useMemo(() => squareTexture(true), [])
  const ringTex = useMemo(() => squareTexture(false), [])
  return (
    <group>
      <Layer cells={data.soft} map={map} texture={fillTex} opacity={0.42} lift={0.01} pulse={0.25} />
      <Layer cells={data.strong} map={map} texture={fillTex} opacity={0.85} lift={0.02} pulse={0.4} />
      <Layer cells={data.rings} map={map} texture={ringTex} opacity={1} lift={0.03} pulse={0.3} />
    </group>
  )
}
