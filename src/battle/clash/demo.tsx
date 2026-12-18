// Review hook: `/?clashdemo=<kind>` plays a battle scene on loop without a game position.
// kinds: blade pike rider bow commander commander-defeat commander-<id> firebolt mend rallying-cry briar-lash lightning ice. Add `&t=<seconds>` to freeze a frame, `&anim=fast` to speed it up.
import type React from 'react'
import { useEffect, useState } from 'react'
import { COMMANDERS, STAGE_ORDER, TERRAIN, TROOPS } from '../../engine'
import type { TroopType } from '../../engine'
import { preloadSlugs, stageSlugs } from '../assets'
import { ClashStage, clashApi } from './ClashStage'
import type { ClashSpec, Fighter } from './spec'
import '../battle.css'

interface FOpts { side: 'player' | 'enemy'; terrain: string; before: number; after: number; tag?: string | null; elite?: boolean }
function troop(type: TroopType, o: FOpts, owner: string): Fighter {
  const def = TROOPS[type]
  const td = TERRAIN[o.terrain]
  return { id: `${owner}-${type}`, name: `${owner}'s ${def.name}`, side: o.side, kind: 'troop', type, skin: def.skins[o.side], defId: type, elite: !!o.elite, before: o.before, after: o.after, terrain: o.terrain, terrainName: td?.name ?? o.terrain, defense: td?.defense ?? 0, tag: o.tag ?? null }
}
function hero(id: string, o: FOpts): Fighter {
  const def = COMMANDERS[id]
  const td = TERRAIN[o.terrain]
  return { id, name: def?.name ?? id, side: o.side, kind: 'commander', type: def?.type ?? 'blade', skin: id, defId: id, elite: false, before: o.before, after: o.after, terrain: o.terrain, terrainName: td?.name ?? o.terrain, defense: td?.defense ?? 0, tag: o.tag ?? null }
}
const lost = (f: Fighter): number => f.before - f.after

function clash(left: Fighter, right: Fighter, actor: 'left' | 'right', counter: boolean, distance = 1, seed = 7): ClashSpec {
  const def = left.kind === 'commander' && left.after <= 0 ? 'left' : right.kind === 'commander' && right.after <= 0 ? 'right' : null
  return { mode: 'clash', left, right, actor, counter, distance, spellId: null, delta: { left: lost(left), right: lost(right) }, extra: 0, defeat: def, seed, label: `${left.name} and ${right.name} clash` }
}
function cast(left: Fighter, right: Fighter | null, actor: 'left' | 'right', spellId: string, extra = 0, seed = 11): ClashSpec {
  return { mode: 'cast', left, right, actor, counter: false, distance: 0, spellId, delta: { left: lost(left), right: right ? lost(right) : 0 }, extra, defeat: null, seed, label: `${spellId}` }
}

export function demoSpec(kind: string): ClashSpec {
  const P = (terrain: string, before: number, after: number, extra: Partial<FOpts> = {}): FOpts => ({ side: 'player', terrain, before, after, ...extra })
  const E = (terrain: string, before: number, after: number, extra: Partial<FOpts> = {}): FOpts => ({ side: 'enemy', terrain, before, after, ...extra })
  if (kind.startsWith('commander-') && kind !== 'commander-defeat') {
    const id = kind.slice('commander-'.length)
    const def = COMMANDERS[id]
    const mine = def?.side !== 'enemy'
    const c = hero(id, mine ? P('plain', 8, 7) : E('plain', 8, 7))
    const squad = mine ? troop('blade', E('forest', 10, 4, { tag: 'Class disadvantage' }), 'Brack') : troop('blade', P('hill', 10, 4), 'Rowan')
    return mine ? clash(c, squad, 'left', true) : clash(squad, c, 'right', true)
  }
  switch (kind) {
    case 'blade': return clash(troop('blade', P('plain', 10, 8, { tag: null }), 'Rowan'), troop('blade', E('forest', 10, 6), 'Brack'), 'left', true)
    case 'pike': return clash(troop('pike', P('road', 9, 8, { tag: 'Class advantage x1.5' }), 'Rowan'), troop('rider', E('plain', 8, 3), 'Sable'), 'left', true)
    case 'rider': return clash(troop('rider', P('plain', 10, 8), 'Osk'), troop('blade', E('ford', 10, 4, { tag: 'Class disadvantage' }), 'Brack'), 'left', true)
    case 'bow': return clash(troop('bow', P('hill', 10, 9), 'Mirelle'), troop('bow', E('camp', 10, 6), 'Brack'), 'left', true, 2)
    case 'commander': return clash(hero('rowan', P('plain', 8, 7)), troop('blade', E('gate', 10, 4, { tag: 'Class disadvantage' }), 'Brack'), 'left', true)
    case 'commander-defeat': return clash(hero('rowan', P('plain', 8, 8)), hero('brack', E('floor', 3, 0)), 'left', false)
    case 'firebolt': return cast(hero('mirelle', P('plain', 6, 6)), troop('pike', E('camp', 10, 6), 'Brack'), 'left', 'firebolt')
    case 'mend': return cast(hero('mirelle', P('plain', 6, 6)), troop('blade', P('hill', 5, 9), 'Rowan'), 'left', 'mend')
    case 'rallying-cry': return cast(hero('rowan', P('road', 8, 8)), troop('pike', P('road', 6, 8), 'Rowan'), 'left', 'rallying-cry', 2)
    case 'briar-lash': return cast(troop('blade', P('plain', 10, 7), 'Rowan'), hero('ysolt', E('forest', 6, 6)), 'right', 'briar-lash')
    case 'lightning': return cast(hero('mirelle', P('plain', 6, 6)), troop('blade', E('wall', 10, 6), 'Brack'), 'left', 'lightning')
    case 'ice': return cast(hero('mirelle', P('plain', 6, 6)), troop('rider', E('ford', 8, 5), 'Sable'), 'left', 'ice')
    default: return clash(troop('blade', P('plain', 10, 8), 'Rowan'), troop('blade', E('plain', 10, 6), 'Brack'), 'left', true)
  }
}

declare global { interface Window { __pw?: Record<string, unknown> } }

export default function ClashDemo(): React.JSX.Element {
  const q = new URLSearchParams(location.search)
  const kind = q.get('clashdemo') || 'blade'
  const tParam = q.get('t')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    void preloadSlugs(stageSlugs(STAGE_ORDER[0] as string, ['rowan', 'mirelle', 'osk', 'brack', 'sergeant', 'sable', 'ysolt', 'morrow'])).then(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (!ready) return
    window.__pw = { clash: clashApi, demoSpec, ready: () => true }
    let alive = true
    void (async () => {
      await new Promise((r) => setTimeout(r, 400))
      if (tParam !== null) { await clashApi.freeze(demoSpec(kind), Number(tParam)); return }
      if (q.has('paused')) return
      while (alive) { await clashApi.play(demoSpec(kind)); await new Promise((r) => setTimeout(r, 700)) }
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
  return (
    <div className="bt-root" data-testid="clash-demo">
      {!ready ? <div className="bt-loading">Loading models...</div> : <ClashStage />}
    </div>
  )
}
