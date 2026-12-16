// Phase start (TURN-3), triggers (STG-3), phase end.
import { stageData, type TriggerDef, type TriggerDo } from './data'
import { checkGameOver, emit, healUnit, type Ctx } from './core'
import { dist, getUnit, terrainDef } from './grid'
import { tn } from './rules'
import { spawnGroup, spawnReserve, spawnTroops } from './spawn'

/** TURN-3: reset flags, HEAL-1, HEAL-2, MP-1, hold-group wake (AI-2), then triggers. */
export function startPhase(ctx: Ctx): void {
  const s = ctx.s
  const side = s.phase
  emit(ctx, { type: 'phaseStart', side, turn: s.turn })
  for (const u of s.units) if (u.side === side) { u.moved = false; u.done = false }
  for (const u of s.units) {
    if (u.side !== side || u.kind !== 'troop' || !u.leaderId) continue
    const l = getUnit(s, u.leaderId)
    if (l && dist(u, l) === 1) healUnit(ctx, u, tn(s, 'heal.besideCommander'), 'commander', l.id)
  }
  for (const u of s.units) {
    if (u.side === side && terrainDef(s.map, u.x, u.y).heals) healUnit(ctx, u, tn(s, 'heal.site'), 'site', null)
  }
  for (const u of s.units) {
    if (u.side !== side || u.kind !== 'commander' || u.maxMp === 0) continue
    const before = u.mp
    u.mp = Math.min(u.maxMp, u.mp + tn(s, 'mp.regen'))
    if (u.mp > before) emit(ctx, { type: 'mpRegen', unitId: u.id, amount: u.mp - before, mp: u.mp })
  }
  if (side === 'enemy') wakeHoldGroups(ctx)
  runTriggers(ctx, true)
  checkGameOver(ctx)
}

/** AI-2: a hold commander wakes when a player unit is within ai.wakeRange of it or any of its troops. */
function wakeHoldGroups(ctx: Ctx): void {
  const s = ctx.s
  const range = tn(s, 'ai.wakeRange')
  for (const c of s.units) {
    if (c.side !== 'enemy' || c.kind !== 'commander' || c.stance !== 'hold') continue
    const group = s.units.filter((u) => u.id === c.id || u.leaderId === c.id)
    const woke = s.units.some((p) => p.side === 'player' && group.some((g) => dist(p, g) <= range))
    if (woke) { emit(ctx, { type: 'stance', unitId: c.id, from: 'hold', to: 'advance', reason: 'wake' }); c.stance = 'advance' }
  }
}

function whenMet(ctx: Ctx, t: TriggerDef, atPhaseStart: boolean): boolean {
  const s = ctx.s
  const w = t.when
  if ('turn' in w) return atPhaseStart && s.turn === w.turn && s.phase === w.phase
  if ('commanderDefeated' in w) return !s.units.some((u) => u.id === w.commanderDefeated) && !s.reserves.some((u) => u.id === w.commanderDefeated)
  const r = w.playerEntersRegion
  return s.units.some((u) => u.side === 'player' && u.x >= r.x && u.y >= r.y && u.x < r.x + r.w && u.y < r.y + r.h)
}

function runDo(ctx: Ctx, t: TriggerDef, d: TriggerDo): void {
  if ('script' in d) emit(ctx, { type: 'script', id: d.script })
  else if ('stance' in d) {
    const u = getUnit(ctx.s, d.stance.commander)
    if (u && u.stance !== d.stance.to) { emit(ctx, { type: 'stance', unitId: u.id, from: u.stance, to: d.stance.to, reason: 'trigger' }); u.stance = d.stance.to }
  } else if ('spawnReserve' in d) spawnReserve(ctx, d.spawnReserve)
  else if ('group' in d.spawn) spawnGroup(ctx, d.spawn.group, `${t.id}-`)
  else spawnTroops(ctx, d.spawn.leader, d.spawn.troops, `${t.id}-`)
}

/** STG-3. `atPhaseStart` gates `turn` triggers; the other conditions are checked after every accepted action too. */
export function runTriggers(ctx: Ctx, atPhaseStart: boolean): void {
  const s = ctx.s
  for (const t of stageData(s.stageId).triggers) {
    if (s.fired.includes(t.id) || !whenMet(ctx, t, atPhaseStart)) continue
    s.fired.push(t.id)
    emit(ctx, { type: 'triggerFired', id: t.id })
    for (const d of t.do) runDo(ctx, t, d)
  }
}

/** Ends the acting side's phase and starts the next one. The last enemy phase of the turn limit ends the game (STG-2). */
export function endPhase(ctx: Ctx): void {
  const s = ctx.s
  emit(ctx, { type: 'phaseEnd', side: s.phase, turn: s.turn })
  if (s.phase === 'player') s.phase = 'enemy'
  else {
    if (s.turn >= s.turnLimit) {
      s.result = { winner: 'enemy', reason: 'turnLimit' }
      emit(ctx, { type: 'gameOver', winner: 'enemy', reason: 'turnLimit' })
      return
    }
    s.phase = 'player'
    s.turn += 1
  }
  startPhase(ctx)
}
