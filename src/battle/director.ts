// Presentation director: plays the engine's events of one accepted action, in order, on the visual model (recipe step 6).
// The HUD and the "shown" state only move to the new engine state once the whole batch has been presented.
import type { GameEvent, State, Pos } from '../engine'
import { vis, tween, wait, addFx, publishVis, easeOut, makeVis, SLOTS, cameraHooks, isInstant, clearFx } from './vis'
import { audio } from './deps'
import { playClash, scenesEnabled } from './clash/ClashStage'
import { buildCastSpec, buildClashSpec, type SpellResult } from './clash/spec'

export interface DirectorCtx {
  /** state before the batch (names, positions) */
  before: State
  banner(text: string | null, sub?: string, kind?: 'player' | 'enemy' | 'info'): void
  feed(text: string, side?: 'player' | 'enemy'): void
  script(id: string): Promise<void>
}

const name = (ctx: DirectorCtx, names: Map<string, string>, id: string): string => names.get(id) ?? id
const tileOf = (id: string): Pos | null => { const v = vis.get(id); return v ? { x: v.x, y: v.y } : null }
const faceTo = (id: string, p: Pos): void => { const v = vis.get(id); if (v) v.yaw = Math.atan2(p.x - v.x, p.y - v.y) }

/** Strength change on a unit: soldiers fall (or stand up) one by one, the badge counts, a number floats. */
async function setStrength(id: string, to: number, floatText: string | null, color: string, quick = false): Promise<void> {
  const v = vis.get(id)
  if (!v) return
  const from = v.shown
  if (floatText) void addFx({ kind: 'float', x: v.x, y: v.y, text: floatText, color, h: v.kind === 'commander' ? 1.3 : 0.9 }, 1100)
  if (to < from) {
    v.flash = 1
    const falling: Promise<void>[] = []
    if (v.kind === 'troop') for (let i = to; i < from; i++) {
      const delay = (i - to) * (quick ? 25 : 70)
      falling.push(wait(delay).then(() => tween(quick ? 200 : 520, (t) => { v.slots[i] = t })))
    }
    v.shown = to
    publishVis()
    await Promise.all([tween(quick ? 180 : 260, (t) => { v.flash = 1 - t }), ...falling])
  } else if (to > from) {
    v.shown = to
    const rising: Promise<void>[] = []
    if (v.kind === 'troop') for (let i = from; i < to; i++) rising.push(wait((i - from) * (quick ? 25 : 60)).then(() => tween(quick ? 200 : 320, (t) => { v.slots[i] = 1 - t })))
    await Promise.all(rising)
  }
}

const SFX_FOR: Record<string, string> = { blade: 'clash-swords', pike: 'clash-pikes', rider: 'cavalry-charge', bow: 'arrow-volley', mage: 'firebolt' }

let lastBark = 0
const barked = new Set<string>()
let voiceBusy = false
/** One short bark at a fitting moment: never two at once, never twice the same, never more than one per 14 s. */
function bark(key: string, id: string): void {
  if (isInstant() || voiceBusy || barked.has(key) || performance.now() - lastBark < 14000) return
  barked.add(key)
  lastBark = performance.now()
  voiceBusy = true
  void audio.voice(id).catch(() => {}).finally(() => { voiceBusy = false })
}
export const resetBarks = (): void => { barked.clear(); lastBark = 0 }

export async function presentBatch(events: GameEvent[], ctx: DirectorCtx): Promise<void> {
  const names = new Map<string, string>()
  for (const u of ctx.before.units) names.set(u.id, u.name)
  const heroSide = new Map<string, 'player' | 'enemy'>()
  for (const u of ctx.before.units) heroSide.set(u.id, u.side)
  const state0 = ctx.before
  const typeOf = (id: string): string => vis.get(id)?.type ?? state0.units.find((u) => u.id === id)?.type ?? 'blade'

  for (let ei = 0; ei < events.length; ei++) {
    const e = events[ei] as GameEvent
    switch (e.type) {
      case 'phaseStart': {
        const player = e.side === 'player'
        ctx.banner(player ? 'Player phase' : 'Enemy phase', `Turn ${e.turn}`, e.side)
        audio.sfx(player ? 'phase-player' : 'phase-enemy')
        ctx.feed(`Turn ${e.turn}: ${player ? 'your' : 'the enemy'} phase begins.`)
        await wait(950)
        ctx.banner(null)
        break
      }
      case 'moved': {
        const v = vis.get(e.unitId)
        if (!v) break
        audio.sfx(v.type === 'rider' ? 'step-horse' : 'step-foot')
        const pts = [e.from, ...e.path]
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1] as Pos
          const b = pts[i] as Pos
          v.yaw = Math.atan2(b.x - a.x, b.y - a.y)
          await tween(v.kind === 'commander' ? 190 : 170, (t) => { v.x = a.x + (b.x - a.x) * t; v.y = a.y + (b.y - a.y) * t; v.hop = Math.sin(t * Math.PI) * (v.type === 'rider' ? 0.1 : 0.14) }, (t) => t)
        }
        v.x = e.to.x; v.y = e.to.y; v.hop = 0
        ctx.feed(`${name(ctx, names, e.unitId)} moves.`, heroSide.get(e.unitId))
        break
      }
      case 'clash': {
        const a = vis.get(e.attackerId)
        const d = vis.get(e.defenderId)
        if (!a || !d) break
        const aName = name(ctx, names, e.attackerId)
        const dName = name(ctx, names, e.defenderId)
        const melee = e.distance <= 1
        const aSide = heroSide.get(e.attackerId)
        if (aSide === 'player' && e.attackerId in ctx.before.heroes) bark(`atk-${e.attackerId}`, e.attackerId === 'rowan' ? 'rowan-1' : e.attackerId === 'osk' ? 'osk-1' : 'mirelle-1')
        if (e.defenderId === ctx.before.bossId || e.attackerId === ctx.before.bossId) bark('boss', ({ brack: 'brack-1', sable: 'sable-1', morrow: 'morrow-1' } as Record<string, string>)[ctx.before.units.find((u) => u.id === ctx.before.bossId)?.defId ?? ''] ?? 'brack-1')
        a.hot = 1; d.hot = 1
        cameraHooks.focus([{ x: a.x, y: a.y }, { x: d.x, y: d.y }])
        faceTo(e.attackerId, d); faceTo(e.defenderId, a)
        // the cut-away battle scene replaces the lunge on the map
        const clashSpec = scenesEnabled() ? buildClashSpec(e, state0, tileOf) : null
        if (clashSpec) {
          await playClash(clashSpec)
          const sdLoss = e.defenderStrength[0] - e.defenderStrength[1]
          const saLoss = e.attackerStrength[0] - e.attackerStrength[1]
          await Promise.all([
            setStrength(e.defenderId, e.defenderStrength[1], null, '#ff5a4a', true),
            saLoss > 0 || e.counter ? setStrength(e.attackerId, e.attackerStrength[1], null, '#ff5a4a', true) : Promise.resolve(),
          ])
          ctx.feed(`${aName} attacks ${dName}: ${dName} loses ${sdLoss}${e.counter ? `, ${aName} loses ${saLoss}` : ''}.`, aSide)
          await wait(120)
          a.hot = d.hot = 0
          cameraHooks.release()
          break
        }
        await wait(450)
        audio.sfx(SFX_FOR[typeOf(e.attackerId)] ?? 'clash-swords')
        const dx = d.x - a.x
        const dy = d.y - a.y
        const len = Math.hypot(dx, dy) || 1
        const lungeA = melee ? Math.min(0.4, len * 0.42) : 0
        const counterShoots = e.counter !== null && !melee
        if (!melee) {
          void addFx({ kind: 'arrow', x: a.x, y: a.y, x2: d.x, y2: d.y, color: '#fff3c0' }, 420)
          if (counterShoots) void wait(380).then(() => addFx({ kind: 'arrow', x: d.x, y: d.y, x2: a.x, y2: a.y, color: '#fff3c0' }, 420))
        }
        // both groups lunge, then casualties fall on both sides
        const lunge = Promise.all([
          tween(320, (t) => { const k = Math.sin(t * Math.PI); a.ox = (dx / len) * lungeA * k; a.oz = (dy / len) * lungeA * k; a.lean = k * (melee ? 0.35 : 0.15) }),
          tween(380, (t) => {
            const k = Math.sin(t * Math.PI)
            const cl = e.counter && melee ? lungeA : 0
            const rec = t > 0.35 ? Math.sin(((t - 0.35) / 0.65) * Math.PI) * 0.12 : 0
            d.ox = (-dx / len) * cl * k + (dx / len) * rec
            d.oz = (-dy / len) * cl * k + (dy / len) * rec
            d.lean = e.counter ? k * (melee ? 0.35 : 0.15) : 0
          }),
        ])
        await wait(melee ? 150 : 380)
        const dLoss = e.defenderStrength[0] - e.defenderStrength[1]
        const aLoss = e.attackerStrength[0] - e.attackerStrength[1]
        void addFx({ kind: 'burst', x: d.x, y: d.y, color: '#ffd27a' }, 500)
        await Promise.all([
          setStrength(e.defenderId, e.defenderStrength[1], dLoss > 0 ? `-${dLoss}` : 'Held', dLoss > 0 ? '#ff5a4a' : '#ffffff'),
          aLoss > 0 || e.counter ? setStrength(e.attackerId, e.attackerStrength[1], aLoss > 0 ? `-${aLoss}` : null, '#ff5a4a') : Promise.resolve(),
          lunge,
        ])
        a.ox = a.oz = d.ox = d.oz = 0
        a.lean = d.lean = 0
        ctx.feed(`${aName} attacks ${dName}: ${dName} loses ${dLoss}${e.counter ? `, ${aName} loses ${aLoss}` : ''}.`, aSide)
        await wait(320)
        a.hot = d.hot = 0
        cameraHooks.release()
        break
      }
      case 'cast': {
        const c = vis.get(e.unitId)
        const t = vis.get(e.targetId)
        if (!c || !t) break
        const heroBark = ({ firebolt: 'mirelle-2', mend: 'mirelle-3', 'rallying-cry': 'rowan-2', 'briar-lash': 'ysolt-1' } as Record<string, string>)[e.spellId]
        if (heroBark) bark(`cast-${e.spellId}`, heroBark)
        c.hot = 1; t.hot = 1
        // spell results that follow the cast (damage, heals) belong to the same scene
        const results: SpellResult[] = []
        let last = ei
        for (let j = ei + 1; j < events.length; j++) {
          const q = events[j] as GameEvent
          if (q.type === 'spellDamage') results.push({ unitId: q.targetId, kind: 'damage', strength: q.strength })
          else if (q.type === 'heal' && (q.source === 'mend' || q.source === 'rallying-cry') && q.strength[1] > q.strength[0]) results.push({ unitId: q.unitId, kind: 'heal', strength: q.strength })
          else if (q.type === 'heal' || q.type === 'mpRegen') continue
          else break
          last = j
        }
        const castSpec = results.length && scenesEnabled() ? buildCastSpec(e, results, state0, tileOf) : null
        if (castSpec) {
          if (e.targetId !== e.unitId) cameraHooks.focus([{ x: c.x, y: c.y }, { x: t.x, y: t.y }])
          await playClash(castSpec)
          ctx.feed(`${name(ctx, names, e.unitId)} casts ${e.spellId.replace('-', ' ')}${e.targetId !== e.unitId ? ` on ${name(ctx, names, e.targetId)}` : ''}.`, heroSide.get(e.unitId))
          for (const r of results) {
            const rv = vis.get(r.unitId)
            if (!rv) continue
            await setStrength(r.unitId, r.strength[1], null, '#ffffff', true)
            const delta = r.strength[1] - r.strength[0]
            ctx.feed(delta < 0 ? `${name(ctx, names, r.unitId)} loses ${-delta}.` : `${name(ctx, names, r.unitId)} recovers ${delta}.`, heroSide.get(r.unitId))
            rv.hot = 0
          }
          await wait(120)
          c.hot = 0; t.hot = 0
          cameraHooks.release()
          ei = last
          break
        }
        if (e.targetId !== e.unitId) { cameraHooks.focus([{ x: c.x, y: c.y }, { x: t.x, y: t.y }]); faceTo(e.unitId, t) }
        await wait(380)
        const lean = tween(500, (k) => { c.lean = Math.sin(k * Math.PI) * -0.2; c.hop = Math.sin(k * Math.PI) * 0.1 })
        if (e.spellId === 'firebolt') { audio.sfx('firebolt'); await addFx({ kind: 'bolt', x: c.x, y: c.y, x2: t.x, y2: t.y, color: '#ff8a2a' }, 520); void addFx({ kind: 'burst', x: t.x, y: t.y, color: '#ff6a1a' }, 600) }
        else if (e.spellId === 'mend') { audio.sfx('mend'); void addFx({ kind: 'heal', x: t.x, y: t.y, color: '#8cff9a' }, 800) }
        else if (e.spellId === 'rallying-cry' || e.spellId === 'rally') { audio.sfx('rally'); void addFx({ kind: 'ring', x: c.x, y: c.y, color: '#ffd45a' }, 900) }
        else if (e.spellId === 'briar-lash') { audio.sfx('briar-lash'); void addFx({ kind: 'briars', x: t.x, y: t.y, color: '#4f9a3a' }, 800) }
        await lean
        c.lean = 0; c.hop = 0
        ctx.feed(`${name(ctx, names, e.unitId)} casts ${e.spellId.replace('-', ' ')}${e.targetId !== e.unitId ? ` on ${name(ctx, names, e.targetId)}` : ''}.`, heroSide.get(e.unitId))
        await wait(180)
        c.hot = 0
        break
      }
      case 'spellDamage': {
        const v = vis.get(e.targetId)
        if (!v) break
        const loss = e.strength[0] - e.strength[1]
        await setStrength(e.targetId, e.strength[1], loss > 0 ? `-${loss}` : null, '#ff7a3a')
        ctx.feed(`${name(ctx, names, e.targetId)} loses ${loss}.`, heroSide.get(e.targetId))
        await wait(260)
        v.hot = 0
        cameraHooks.release()
        break
      }
      case 'heal': {
        const v = vis.get(e.unitId)
        if (!v) break
        const gain = e.strength[1] - e.strength[0]
        if (gain <= 0) break
        if (e.source === 'rally' && scenesEnabled()) {
          const rs = buildCastSpec({ unitId: e.unitId, spellId: 'rally', targetId: e.unitId, seq: e.seq }, [{ unitId: e.unitId, kind: 'heal', strength: e.strength }], state0, tileOf)
          if (rs) {
            cameraHooks.focus([{ x: v.x, y: v.y }])
            await playClash(rs)
            await setStrength(e.unitId, e.strength[1], null, '#ffffff', true)
            ctx.feed(`${name(ctx, names, e.unitId)} recovers ${gain}.`, heroSide.get(e.unitId))
            v.hot = 0
            cameraHooks.release()
            if ((events[ei + 1] as GameEvent | undefined)?.type === 'rallied') ei++
            break
          }
        }
        void addFx({ kind: 'heal', x: v.x, y: v.y, color: '#8cff9a' }, 700)
        await setStrength(e.unitId, e.strength[1], `+${gain}`, '#7dff8a')
        ctx.feed(`${name(ctx, names, e.unitId)} recovers ${gain}.`, heroSide.get(e.unitId))
        v.hot = 0
        if (e.source === 'rally' || e.source === 'rallying-cry') cameraHooks.release()
        break
      }
      case 'rallied': {
        const v = vis.get(e.unitId)
        if (v) { audio.sfx('rally'); void addFx({ kind: 'ring', x: v.x, y: v.y, color: '#ffd45a' }, 800); await wait(500) }
        break
      }
      case 'waited':
        break
      case 'rout': {
        const v = vis.get(e.unitId)
        if (!v) break
        audio.sfx('rout')
        ctx.feed(`${name(ctx, names, e.unitId)} breaks and runs.`, heroSide.get(e.unitId))
        cameraHooks.focus([{ x: v.x, y: v.y }])
        void addFx({ kind: 'dust', x: v.x, y: v.y, color: '#d8c8a0' }, 900)
        await tween(800, (t) => { v.scatter = t })
        break
      }
      case 'unitRemoved': {
        const v = vis.get(e.unit.id)
        if (!v) break
        if (e.reason === 'slain') {
          if (v.kind === 'commander') {
            audio.sfx('commander-down')
            cameraHooks.focus([{ x: v.x, y: v.y }], 0.8)
            ctx.banner(`${name(ctx, names, e.unit.id)} falls`, undefined, 'info')
            void addFx({ kind: 'burst', x: v.x, y: v.y, color: '#ffffff' }, 800)
            await tween(950, (t) => { v.slots[0] = t; v.marker = 1 - t })
            ctx.banner(null)
            cameraHooks.release()
            ctx.feed(`${name(ctx, names, e.unit.id)} is defeated!`, heroSide.get(e.unit.id))
          } else {
            audio.sfx('squad-destroyed')
            for (let i = 0; i < SLOTS; i++) v.slots[i] = 1
            await tween(250, (t) => { v.marker = 1 - t })
            ctx.feed(`${name(ctx, names, e.unit.id)} is destroyed.`, heroSide.get(e.unit.id))
          }
        } else {
          await tween(200, (t) => { v.marker = 1 - t; v.appear = 1 - t })
          cameraHooks.release()
        }
        vis.delete(e.unit.id)
        publishVis()
        break
      }
      case 'spawn': {
        for (const u of e.units) {
          names.set(u.id, u.name); heroSide.set(u.id, u.side)
          if (!vis.has(u.id)) vis.set(u.id, makeVis(u))
          const v = vis.get(u.id)
          if (v) v.appear = 0
        }
        publishVis()
        cameraHooks.focus(e.units.map((u) => ({ x: u.x, y: u.y })))
        await wait(250)
        for (const u of e.units) { const v = vis.get(u.id); if (v) void addFx({ kind: 'ring', x: v.x, y: v.y, color: u.side === 'player' ? '#8ab8ff' : '#9be15d' }, 700) }
        await Promise.all(e.units.map((u) => { const v = vis.get(u.id); return v ? tween(600, (t) => { v.appear = easeOut(t) }) : Promise.resolve() }))
        ctx.feed(`${e.units.length === 1 ? name(ctx, names, (e.units[0] as { id: string }).id) : `${e.units.length} units`} arrive${e.units.length === 1 ? 's' : ''}.`, e.units[0]?.side)
        await wait(300)
        cameraHooks.release()
        break
      }
      case 'levelUp': {
        const v = vis.get(e.unitId)
        if (v) { audio.sfx('level-up'); void addFx({ kind: 'float', x: v.x, y: v.y, text: `Level ${e.level}!`, color: '#ffe066', h: 1.5 }, 1400); void addFx({ kind: 'ring', x: v.x, y: v.y, color: '#ffe066' }, 900) }
        ctx.feed(`${name(ctx, names, e.unitId)} reaches level ${e.level}.`, 'player')
        await wait(500)
        break
      }
      case 'script': {
        cameraHooks.release()
        await ctx.script(e.id)
        break
      }
      case 'stance':
        if (e.reason === 'wake') ctx.feed(`${name(ctx, names, e.unitId)}'s company stirs.`, 'enemy')
        break
      case 'gameOver':
        ctx.feed(e.winner === 'player' ? 'Victory!' : 'Defeat.')
        break
      default:
        break
    }
  }
  clearFx()
}

void ({} as Pos)
