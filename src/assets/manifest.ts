// The asset manifest (docs/ASSETS.md). Anything missing is "not there yet": callers degrade, never fail.
export interface ModelEntry { file: string; height: number; yaw: number }
export interface AudioEntry { file: string; gain?: number; text?: string }
export interface Manifest {
  models: Record<string, ModelEntry>
  portraits: Record<string, string>
  scenes: Record<string, string>
  textures: Record<string, string>
  music: Record<string, AudioEntry>
  sfx: Record<string, AudioEntry>
  voice: Record<string, AudioEntry>
}

const empty = (): Manifest => ({ models: {}, portraits: {}, scenes: {}, textures: {}, music: {}, sfx: {}, voice: {} })
let current: Manifest = empty()
let loading: Promise<Manifest> | null = null

/** Resolve a manifest path (relative to the site root) against the Vite base. */
export function assetUrl(path: string): string {
  // A host that stores some files elsewhere (the Artifact build keeps GLBs as uploaded assets) lists them by absolute URL.
  if (/^(https?:)?\/\//.test(path) || path.startsWith('/_blob/')) return path
  const base = import.meta.env.BASE_URL || './'
  const b = base.endsWith('/') ? base : base + '/'
  return b + path.replace(/^\/+/, '')
}

function normalise(raw: unknown): Manifest {
  const m = empty()
  if (!raw || typeof raw !== 'object') return m
  const r = raw as Record<string, unknown>
  for (const k of Object.keys(m) as (keyof Manifest)[]) {
    const v = r[k]
    if (v && typeof v === 'object') (m as unknown as Record<string, unknown>)[k] = v
  }
  return m
}

export function loadManifest(): Promise<Manifest> {
  loading ??= fetch(assetUrl('assets/manifest.json'), { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (current = normalise(j)))
    .catch(() => current)
  return loading
}

export function getManifest(): Manifest { return current }
