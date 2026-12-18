// Figure kits: GLB from the manifest when present (meshopt-decoded), a procedural stand-in only for a missing slug or a failed load (rule 26).
// Every kit is normalised to height 1.0, feet at y = 0, centred on x/z, facing +Z, so a unit's drawn height is just a scale.
import { BufferGeometry, Float32BufferAttribute, Matrix4, Material, Mesh, MeshStandardMaterial, Texture, TextureLoader, SRGBColorSpace, RepeatWrapping, Box3, Vector3, CanvasTexture } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { STAGES, TROOPS } from '../engine'
import { standIn } from './standin'
import { assetUrl, loadManifestSafe, type Manifest as ManifestLike } from './deps'

export interface KitPart { geometry: BufferGeometry; material: Material }
export interface Kit { parts: KitPart[]; glb: boolean }

/** Height in tile units when the manifest has no entry (docs/ASSETS.md). */
const DEFAULT_HEIGHT: Record<string, number> = { rowan: 0.95, mirelle: 0.95, osk: 1.15, brack: 0.95, sergeant: 0.95, sable: 1.15, ysolt: 0.95, morrow: 1.05 }
/** Squad figures are drawn at this fraction of their listed height so that ten fit in a tile. */
export const TROOP_SCALE = 0.7
/** Commanders are drawn at the same human scale as their soldiers, about a head taller (0.95 listed -> 0.475 against a 0.385 foot soldier). Their ring and gold badge mark them out, not their size. */
export const COMMANDER_SCALE = 0.5

const kits = new Map<string, Kit>()
const failed = new Set<string>()
let manifest: ManifestLike | null = null
let loader: GLTFLoader | null = null

export const isTroopSkin = (slug: string): boolean => /^(ald|thw)-/.test(slug)

/** Drawn height (tile units) for a unit with this skin. */
export function figureHeight(slug: string): number {
  const listed = manifest?.models[slug]?.height ?? (isTroopSkin(slug) ? (slug.endsWith('rider') ? 0.7 : 0.55) : DEFAULT_HEIGHT[slug] ?? 0.95)
  return listed * (isTroopSkin(slug) ? TROOP_SCALE : COMMANDER_SCALE)
}

function bake(mesh: Mesh, yaw: number): BufferGeometry {
  mesh.updateWorldMatrix(true, false)
  const src = mesh.geometry
  const pos = src.getAttribute('position')
  const n = pos.count
  const p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  const uv = src.getAttribute('uv')
  if (uv) {
    const u = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { u[i * 2] = uv.getX(i); u[i * 2 + 1] = uv.getY(i) }
    g.setAttribute('uv', new Float32BufferAttribute(u, 2))
  }
  if (src.index) g.setIndex(src.index.clone())
  const m = new Matrix4().makeRotationY(yaw).multiply(mesh.matrixWorld)
  g.applyMatrix4(m)
  g.computeVertexNormals()
  return g
}

function normalise(parts: { geometry: BufferGeometry; material: Material }[]): void {
  const box = new Box3()
  for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox as Box3) }
  const h = box.max.y - box.min.y
  const c = box.getCenter(new Vector3())
  const m = new Matrix4().makeScale(1 / h, 1 / h, 1 / h).multiply(new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z))
  for (const p of parts) { p.geometry.applyMatrix4(m); p.geometry.computeBoundingSphere(); p.geometry.computeBoundingBox() }
}

async function loadGlb(slug: string): Promise<Kit> {
  const entry = manifest?.models[slug]
  if (!entry) throw new Error('not in manifest')
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const gltf = await loader.loadAsync(assetUrl(entry.file))
  const parts: KitPart[] = []
  gltf.scene.updateMatrixWorld(true)
  gltf.scene.traverse((o) => {
    const mesh = o as Mesh
    if (!mesh.isMesh) return
    const src = mesh.material as MeshStandardMaterial
    const mat = new MeshStandardMaterial({ map: src.map ?? null, color: src.map ? 0xffffff : src.color, roughness: 0.82, metalness: 0 })
    if (mat.map) mat.map.colorSpace = SRGBColorSpace
    parts.push({ geometry: bake(mesh, entry.yaw ?? 0), material: mat })
  })
  if (!parts.length) throw new Error('empty glb')
  normalise(parts)
  return { parts, glb: true }
}

function buildStandIn(slug: string): Kit {
  const s = standIn(slug)
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 })
  return { parts: [{ geometry: s.geometry, material: mat }], glb: false }
}

/** The kit for a slug: the loaded GLB, else the stand-in (cached). Call `preloadSlugs` first so a GLB is never replaced by its stand-in while loading. */
export function getKit(slug: string): Kit {
  let k = kits.get(slug)
  if (!k) { k = buildStandIn(slug); kits.set(slug, k) }
  return k
}

export async function preloadSlugs(slugs: string[], onProgress?: (done: number, total: number) => void): Promise<void> {
  manifest ??= await loadManifestSafe()
  const todo = [...new Set(slugs)]
  let done = 0
  onProgress?.(0, todo.length)
  await Promise.all(todo.map(async (slug) => {
    if (!kits.has(slug) || !kits.get(slug)?.glb) {
      if (manifest?.models[slug] && !failed.has(slug)) {
        try { kits.set(slug, await loadGlb(slug)) } catch (e) { failed.add(slug); console.warn(`figure ${slug}: using stand-in (${(e as Error).message})`) }
      }
    }
    done++
    onProgress?.(done, todo.length)
  }))
}

/** Every skin a stage can put on the board. */
export function stageSlugs(stageId: string, extra: string[] = []): string[] {
  const out = new Set<string>(['rowan', 'mirelle', 'osk', ...Object.values(TROOPS).map((t) => t.skins.player), ...Object.values(TROOPS).map((t) => t.skins.enemy), ...extra])
  const st = STAGES[stageId]
  if (st) {
    for (const e of st.enemies) { out.add(e.commander === 'sergeant' ? 'sergeant' : e.commander) }
    for (const t of st.triggers) for (const d of t.do) if ('spawn' in d) { const s = d.spawn; if ('group' in s) out.add(s.group.commander) }
  }
  return [...out]
}

// ---- textures
const texCache = new Map<string, Promise<Texture | null>>()
export async function loadTexture(id: string): Promise<Texture | null> {
  manifest ??= await loadManifestSafe()
  const path = manifest.textures[id]
  if (!path) return null
  let p = texCache.get(id)
  if (!p) {
    p = new TextureLoader().loadAsync(assetUrl(path)).then((t) => { t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; return t }).catch(() => null)
    texCache.set(id, p)
  }
  return p
}

/** A procedural wood-grain texture for the table when `table-wood` is not in the manifest. */
export function makeWoodTexture(): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.fillStyle = '#7a4a26'
  g.fillRect(0, 0, 512, 512)
  const plank = 128
  for (let i = 0; i < 4; i++) {
    const hue = 24 + (i * 7) % 9
    g.fillStyle = `hsl(${hue} 48% ${30 + (i * 5) % 8}%)`
    g.fillRect(0, i * plank, 512, plank - 3)
    for (let k = 0; k < 34; k++) {
      g.strokeStyle = `hsla(${hue} 40% ${18 + (k * 7) % 14}%, 0.35)`
      g.lineWidth = 1 + (k % 3)
      g.beginPath()
      const y = i * plank + 6 + ((k * 37) % (plank - 12))
      g.moveTo(0, y)
      for (let x = 0; x <= 512; x += 64) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 3)
      g.stroke()
    }
    g.fillStyle = 'rgba(0,0,0,0.5)'
    g.fillRect(0, i * plank + plank - 3, 512, 3)
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 4
  return t
}

