// Board helpers: terrain lookup, distance, movement costs (MAP, MOVE).
import { TERRAIN, type TerrainDef } from './data'
import type { MapState, Pos, State, Unit } from './types'

export const dist = (a: Pos, b: Pos): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
export const inBounds = (m: MapState, x: number, y: number): boolean => x >= 0 && y >= 0 && x < m.w && y < m.h

const cache = new WeakMap<MapState, { ids: string[]; defs: TerrainDef[] }>()
function grid(m: MapState): { ids: string[]; defs: TerrainDef[] } {
  let g = cache.get(m)
  if (!g) {
    const ids: string[] = []
    const defs: TerrainDef[] = []
    for (let y = 0; y < m.h; y++) {
      for (let x = 0; x < m.w; x++) {
        const id = m.legend[m.rows[y]![x]!] ?? 'plain'
        ids.push(id)
        defs.push(TERRAIN[id] as TerrainDef)
      }
    }
    g = { ids, defs }
    cache.set(m, g)
  }
  return g
}

export function terrainId(m: MapState, x: number, y: number): string { return grid(m).ids[y * m.w + x] as string }
export function terrainDef(m: MapState, x: number, y: number): TerrainDef { return grid(m).defs[y * m.w + x] as TerrainDef }
export function terrainDefence(m: MapState, x: number, y: number): number { return terrainDef(m, x, y).defense }

export const isRider = (u: Unit): boolean => u.type === 'rider'
export function tileCost(m: MapState, x: number, y: number, rider: boolean): number | null {
  const t = terrainDef(m, x, y)
  return rider ? t.rider : t.foot
}
export const passable = (m: MapState, x: number, y: number): boolean => tileCost(m, x, y, false) !== null

export function unitAt(s: State, x: number, y: number): Unit | undefined {
  for (const u of s.units) if (u.x === x && u.y === y) return u
  return undefined
}
export function getUnit(s: State, id: string): Unit | undefined {
  for (const u of s.units) if (u.id === id) return u
  return undefined
}

const DIRS: Pos[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }]
export const neighbors = (m: MapState, p: Pos): Pos[] => DIRS.map((d) => ({ x: p.x + d.x, y: p.y + d.y })).filter((q) => inBounds(m, q.x, q.y))

export interface Reach {
  /** cost[y*w+x], -1 when unreachable. */
  cost: Int16Array
  prev: Int32Array
  w: number
  /** Tiles the unit may end on (reachable, no unit there), excluding its own tile. */
  stops: { x: number; y: number; cost: number }[]
}

/** MOVE-1, MAP-3: cheapest paths for `u` spending at most `mv`. Allies may be passed through, never enemies. */
export function reach(s: State, u: Unit, mv: number = u.mv): Reach {
  const m = s.map
  const n = m.w * m.h
  const cost = new Int16Array(n).fill(-1)
  const prev = new Int32Array(n).fill(-1)
  const occ = new Int8Array(n) // 0 free, 1 ally, 2 enemy
  for (const o of s.units) if (o.id !== u.id) occ[o.y * m.w + o.x] = o.side === u.side ? 1 : 2
  const rider = isRider(u)
  const buckets: number[][] = Array.from({ length: mv + 1 }, () => [])
  const start = u.y * m.w + u.x
  cost[start] = 0
  buckets[0]!.push(start)
  for (let c = 0; c <= mv; c++) {
    const b = buckets[c]!
    for (let i = 0; i < b.length; i++) {
      const cur = b[i]!
      if (cost[cur] !== c) continue
      const cx = cur % m.w, cy = (cur - cx) / m.w
      for (let d = 0; d < 4; d++) {
        const nx = cx + (d === 1 ? 1 : d === 3 ? -1 : 0), ny = cy + (d === 2 ? 1 : d === 0 ? -1 : 0)
        if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue
        const ni = ny * m.w + nx
        if (occ[ni] === 2) continue
        const tc = tileCost(m, nx, ny, rider)
        if (tc === null) continue
        const nc = c + tc
        if (nc > mv) continue
        if (cost[ni] === -1 || nc < cost[ni]!) { cost[ni] = nc; prev[ni] = cur; buckets[nc]!.push(ni) }
      }
    }
  }
  const stops: Reach['stops'] = []
  for (let i = 0; i < n; i++) {
    if (i === start || cost[i] === -1 || occ[i] !== 0) continue
    stops.push({ x: i % m.w, y: Math.floor(i / m.w), cost: cost[i]! })
  }
  return { cost, prev, w: m.w, stops }
}

export function pathTo(r: Reach, from: Pos, to: Pos): Pos[] {
  const out: Pos[] = []
  let cur = to.y * r.w + to.x
  const start = from.y * r.w + from.x
  while (cur !== start && cur !== -1) {
    out.push({ x: cur % r.w, y: Math.floor(cur / r.w) })
    cur = r.prev[cur]!
  }
  out.reverse()
  return out
}

/** Nearest free passable tile to `p` by Manhattan distance (STG-4); ties by row then column. */
export function nearestFree(s: State, p: Pos, taken: Set<string> = new Set()): Pos | null {
  const m = s.map
  const max = m.w + m.h
  for (let r = 0; r <= max; r++) {
    for (let dy = -r; dy <= r; dy++) {
      const rem = r - Math.abs(dy)
      for (const dx of rem === 0 ? [0] : [-rem, rem]) {
        const x = p.x + dx, y = p.y + dy
        if (!inBounds(m, x, y) || !passable(m, x, y) || unitAt(s, x, y) || taken.has(`${x},${y}`)) continue
        return { x, y }
      }
    }
  }
  return null
}
