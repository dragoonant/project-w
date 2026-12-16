// Board geometry: tile coordinates to world space, terrain heights and colours. Pure numbers, no rules.
import type { MapState } from '../engine'
import { terrainId } from '../engine'

export const tileX = (x: number, w: number): number => x - (w - 1) / 2
export const tileZ = (y: number, h: number): number => y - (h - 1) / 2

export const BASE = 0.34
/** Height of the walkable surface of a terrain (where figures stand). */
const TOP: Record<string, number> = { plain: BASE, road: BASE, bridge: 0.46, forest: BASE, hill: 0.5, ford: 0.25, river: 0.16, wall: BASE, floor: BASE, gate: BASE, camp: BASE, keep: 0.38 }
export const topOf = (terrain: string): number => TOP[terrain] ?? BASE

/** Top surface colours (saturated storybook paint). */
export const CAP_COLOR: Record<string, [number, number]> = {
  plain: [0x7fc84e, 0x72bd45], road: [0xdcbc82, 0xd2b077], bridge: [0xa7a39a, 0xa7a39a], forest: [0x5fae45, 0x56a43e], hill: [0xb4cc58, 0xa9c450],
  ford: [0x8cc4b4, 0x82bcac], river: [0x3a8fc0, 0x3a8fc0], wall: [0xbdb5a6, 0xb2aa9b], floor: [0xe0d5bf, 0xd3c8b0], gate: [0xa58a66, 0x9a8059], camp: [0xd5bb85, 0xcdb27b], keep: [0xe8c97c, 0xddbd70],
}
export const SOIL_COLOR: Record<string, number> = {
  plain: 0x96623a, road: 0x96623a, bridge: 0x8d8a85, forest: 0x8a5a34, hill: 0x8f5c34, ford: 0x6f6a56, river: 0x7a6a50, wall: 0x8d8a85, floor: 0x8d8a85, gate: 0x84745c, camp: 0x96623a, keep: 0x8d8a85,
}

export const hash2 = (x: number, y: number, k = 0): number => {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export interface Tile { x: number; y: number; t: string }
export function tilesOf(map: MapState): Tile[] {
  const out: Tile[] = []
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) out.push({ x, y, t: terrainId(map, x, y) })
  return out
}
export const terrainAt = (map: MapState, x: number, y: number): string => (x < 0 || y < 0 || x >= map.w || y >= map.h ? 'plain' : terrainId(map, x, y))
