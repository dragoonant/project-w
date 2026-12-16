// npm run validate:data: JSON schemas (ajv), cross-references, map checks, tuning keys read by the code, script id list.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import Ajv from 'ajv'
import { COMMANDERS, SPELLS, STAGES, STAGE_ORDER, TERRAIN, TROOPS, TUNING_RAW, flattenTuning } from '../src/engine/data'
import type { StageData } from '../src/engine/data'

const root = join(import.meta.dirname, '..')
const schemas = JSON.parse(readFileSync(join(root, 'src/data/schemas/schemas.json'), 'utf8')) as Record<string, object>
const ajv = new Ajv({ allErrors: true, strict: false })
const errors: string[] = []
const err = (m: string): void => { errors.push(m) }

function schemaCheck(name: string, data: unknown): void {
  const v = ajv.compile(schemas[name] as object)
  if (!v(data)) for (const e of v.errors ?? []) err(`${name}: ${e.instancePath || '/'} ${e.message}`)
}
schemaCheck('tuning', TUNING_RAW)
schemaCheck('terrain', TERRAIN)
schemaCheck('units', TROOPS)
schemaCheck('commanders', COMMANDERS)
schemaCheck('spells', SPELLS)
for (const id of STAGE_ORDER) schemaCheck('stage', STAGES[id])

// Cross references.
for (const [id, c] of Object.entries(COMMANDERS)) for (const sp of c.spells) if (!SPELLS[sp]) err(`commander ${id}: unknown spell ${sp}`)
for (const [id, t] of Object.entries(TERRAIN)) if (t.heals && t.foot === null) err(`terrain ${id}: heals but impassable`)

const scriptIds = new Map<string, string>()
for (const id of STAGE_ORDER) {
  const s = STAGES[id] as StageData
  const at = (m: string): void => err(`${id}: ${m}`)
  if (s.id !== id) at(`id field is ${s.id}`)
  if (s.rows.length !== s.size.h) at(`has ${s.rows.length} rows, size.h is ${s.size.h}`)
  s.rows.forEach((r, y) => {
    if (r.length !== s.size.w) at(`row ${y} is ${r.length} wide, size.w is ${s.size.w}`)
    for (const ch of r) if (!(ch in s.legend)) at(`row ${y}: character ${ch} is not in the legend`)
  })
  for (const [ch, tid] of Object.entries(s.legend)) { if (ch.length !== 1) at(`legend key ${ch} is not one character`); if (!TERRAIN[tid]) at(`legend ${ch}: unknown terrain ${tid}`) }
  const terrainAt = (x: number, y: number): string | null => { const ch = s.rows[y]?.[x]; return ch ? (s.legend[ch] ?? null) : null }
  const passable = (x: number, y: number): boolean => { const t = terrainAt(x, y); return !!t && TERRAIN[t]?.foot !== null && TERRAIN[t] !== undefined }
  const used = new Map<string, string>()
  const place = (who: string, p: { x: number; y: number }, free = false): void => {
    if (!passable(p.x, p.y)) { at(`${who} at (${p.x},${p.y}) is not on passable terrain (${terrainAt(p.x, p.y)})`); return }
    const k = `${p.x},${p.y}`
    if (used.has(k) && !free) at(`${who} at (${p.x},${p.y}) overlaps ${used.get(k)}`)
    used.set(k, who)
  }
  if (!COMMANDERS[s.boss]) at(`boss ${s.boss} has no commander record`)
  const ids = new Set<string>()
  for (const h of s.player.heroes) {
    if (!COMMANDERS[h.id] || COMMANDERS[h.id]?.side !== 'player') at(`player hero ${h.id} is not a player commander`)
    const slots = COMMANDERS[h.id]?.slots ?? 0
    if (h.troopTiles.length < slots) at(`${h.id} has ${slots} slots but ${h.troopTiles.length} troop tiles`)
    place(h.id, h.tile)
    h.troopTiles.forEach((t, i) => place(`${h.id}-t${i}`, t))
    ids.add(h.id)
    const lo = s.recommendedLoadout[h.id]
    if (!lo) at(`no recommended loadout for ${h.id}`)
    else if (lo.length > slots) at(`recommended loadout for ${h.id} has ${lo.length} entries, only ${slots} slots`)
  }
  for (const k of Object.keys(s.recommendedLoadout)) if (!s.player.heroes.some((h) => h.id === k)) at(`loadout for unknown hero ${k}`)
  const enemyIds = new Set<string>()
  for (const e of s.enemies) {
    if (ids.has(e.id) || enemyIds.has(e.id)) at(`duplicate unit id ${e.id}`)
    enemyIds.add(e.id)
    const d = COMMANDERS[e.commander]
    if (!d || d.side !== 'enemy') at(`enemy ${e.id}: ${e.commander} is not an enemy commander`)
    if (d && e.troops.length > d.slots) at(`enemy ${e.id}: ${e.troops.length} troops but ${d.slots} slots`)
    place(e.id, e.tile)
    e.troops.forEach((t, i) => place(`${e.id}-t${i}`, t.tile))
    if (e.waypoint && !passable(e.waypoint.x, e.waypoint.y)) at(`enemy ${e.id}: waypoint is on impassable terrain`)
  }
  if (!enemyIds.has(s.boss)) at(`boss ${s.boss} is not among the enemies`)
  if (!s.player.heroes.some((h) => h.id === 'rowan' && !h.reserve)) at('rowan must start on the field')
  const trigIds = new Set<string>()
  for (const t of s.triggers) {
    if (trigIds.has(t.id)) at(`duplicate trigger id ${t.id}`)
    trigIds.add(t.id)
    if (!t.id.startsWith(`${id.split('-')[0]}-`)) at(`trigger ${t.id} should start with ${id.split('-')[0]}-`)
    if ('commanderDefeated' in t.when && !enemyIds.has(t.when.commanderDefeated) && !ids.has(t.when.commanderDefeated)) at(`trigger ${t.id}: unknown commander ${t.when.commanderDefeated}`)
    for (const d of t.do) {
      if ('script' in d) {
        if (scriptIds.has(d.script)) at(`script id ${d.script} is emitted twice (also ${scriptIds.get(d.script)})`)
        scriptIds.set(d.script, id)
      } else if ('stance' in d) { if (!enemyIds.has(d.stance.commander)) at(`trigger ${t.id}: stance for unknown commander ${d.stance.commander}`) }
      else if ('spawnReserve' in d) { if (!s.player.heroes.some((h) => h.id === d.spawnReserve && h.reserve)) at(`trigger ${t.id}: ${d.spawnReserve} is not a reserve hero`) }
      else if ('group' in d.spawn) { for (const u of [d.spawn.group.tile, ...d.spawn.group.troops.map((x) => x.tile)]) if (!passable(u.x, u.y)) at(`trigger ${t.id}: spawn tile (${u.x},${u.y}) impassable`) }
      else { if (!enemyIds.has(d.spawn.leader)) at(`trigger ${t.id}: spawn for unknown leader ${d.spawn.leader}`); for (const u of d.spawn.troops) if (!passable(u.tile.x, u.tile.y)) at(`trigger ${t.id}: spawn tile (${u.tile.x},${u.tile.y}) impassable`) }
    }
  }
  for (const h of s.player.heroes) if (h.reserve && !s.triggers.some((t) => t.do.some((d) => 'spawnReserve' in d && d.spawnReserve === h.id))) at(`reserve hero ${h.id} never arrives`)
  const startScript = s.triggers.some((t) => 'turn' in t.when && t.when.turn === 1 && t.do.some((d) => 'script' in d && d.script === `${id.split('-')[0]}-start`))
  if (!startScript) at(`no ${id.split('-')[0]}-start script on turn 1`)
  const mid = s.triggers.filter((t) => !('turn' in t.when && t.when.turn === 1) && t.do.some((d) => 'script' in d)).length
  if (mid < 3) at(`only ${mid} later script moments (need at least 2 mid-battle plus the ending)`)
  const cost = Object.values(s.recommendedLoadout).flat().reduce((a: number, t) => a + (t ? TROOPS[t].cost : 0), 0)
  if (cost > s.budget) at(`recommended loadout costs ${cost}, the stage budget is ${s.budget}`)
  if (id === STAGE_ORDER[0] && s.budget > flattenTuning()['gold.start']!) at(`stage 1 budget ${s.budget} exceeds starting gold`)
}

// Every tuning key the code reads must exist (ARCH-9).
const tuning = flattenTuning()
const readKeys = new Map<string, string>()
function scan(dir: string): void {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name)
    if (f.isDirectory()) { scan(p); continue }
    if (!/\.tsx?$/.test(f.name)) continue
    const src = readFileSync(p, 'utf8')
    for (const m of src.matchAll(/\btn\(\s*\w+(?:\.\w+)?\s*,\s*'([\w.]+)'\s*\)/g)) readKeys.set(m[1] as string, p)
    for (const m of src.matchAll(/\bthis\.w\(\s*'([\w.]+)'\s*\)/g)) readKeys.set(`ai.${m[1]}`, p)
    for (const m of src.matchAll(/\bt\(\s*'([\w.]+)'\s*\)/g)) if (p.includes('campaign')) readKeys.set(m[1] as string, p)
  }
}
scan(join(root, 'src/engine')); scan(join(root, 'src/ai')); scan(join(root, 'src/campaign'))
for (const [k, p] of readKeys) if (!(k in tuning)) err(`tuning key ${k} is read in ${p.replace(root, '')} but missing from tuning.json`)
for (const k of Object.keys(tuning)) if (!readKeys.has(k) && !k.startsWith('sim.')) console.warn(`note: tuning key ${k} is never read by the code`)

// docs/SCRIPT-IDS.md lists exactly the script ids the data emits.
try {
  const doc = readFileSync(join(root, 'docs/SCRIPT-IDS.md'), 'utf8')
  const documented = new Set([...doc.matchAll(/^\| `(s[1-9]-[a-z0-9-]+)`/gm)].map((m) => m[1] as string))
  for (const id of scriptIds.keys()) if (!documented.has(id)) err(`script id ${id} is not listed in docs/SCRIPT-IDS.md`)
  for (const id of documented) if (!scriptIds.has(id)) err(`docs/SCRIPT-IDS.md lists ${id}, which no trigger emits`)
} catch { err('docs/SCRIPT-IDS.md is missing') }

if (errors.length) {
  console.error(`validate:data FAILED (${errors.length})`)
  for (const e of errors) console.error(` - ${e}`)
  process.exit(1)
}
console.log(`validate:data ok: ${STAGE_ORDER.length} stages, ${Object.keys(COMMANDERS).length} commanders, ${Object.keys(SPELLS).length} spells, ${readKeys.size} tuning keys read, ${scriptIds.size} script ids`)
