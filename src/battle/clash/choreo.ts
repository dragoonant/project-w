// Choreography: turns a ClashSpec into a timeline of beats on a World (intro, charge or draw or raise, impact, casualties, counter, finale).
// All times are scene seconds at normal speed. Casualty counts and pip changes come straight from the spec (the engine's own losses).
import { AdditiveBlending, Color, ConeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three'
import { col, easeInQ, easeOutC, lerp, smooth } from './fx'
import { Figure, World } from './world'
import type { ClashSpec, Fighter, SideName } from './spec'
import { SIDE_COLOR, spellStyle, styleOf, type CommanderStyle, type SpellStyle } from './style'
import { getKit } from '../assets'

type Kind = 'blade' | 'pike' | 'rider' | 'bow' | 'commander'
const kindOf = (f: Fighter): Kind => (f.kind === 'commander' ? 'commander' : f.type === 'pike' || f.type === 'rider' || f.type === 'bow' ? f.type : 'blade')
const other = (s: SideName): SideName => (s === 'left' ? 'right' : 'left')

/** per-figure stagger so a squad does not move like one block */
const stagger = (w: World, f: Figure, span = 0.1): number => (f.commander ? 0 : (1.4 - f.slotDx) / 2.7 * span + (f.home.z * 0.013 + 0.02))

function slide(w: World, f: Figure, t0: number, dur: number, to: number | ((from: number) => number), ease: (k: number) => number = smooth): void {
  let from = 0, dest = 0
  w.at(t0, () => { from = f.ox; dest = typeof to === 'number' ? to : to(from) })
  w.tw(t0, dur, (k) => { f.ox = lerp(from, dest, k) }, ease)
}
function leanTo(w: World, f: Figure, t0: number, dur: number, to: number): void {
  let from = 0
  w.at(t0, () => { from = f.lean })
  w.tw(t0, dur, (k) => { f.lean = lerp(from, to, k) })
}
function runFor(w: World, f: Figure, t0: number, dur: number): void { w.at(t0, () => { f.run = 1 }); w.at(t0 + dur, () => { f.run = 0 }) }
function hop(w: World, f: Figure, t0: number, dur: number, h: number): void { w.tw(t0, dur, (k) => { f.oy = Math.sin(k * Math.PI) * h }, (k) => k) }

/** Front line of a side, with the advance it has made so far. */
const frontNow = (w: World, s: SideName): number => w.front(s) + w.dirOf(s) * w.adv[s]
/** Gap (world x) between the two front lines as they stand after the moves planned so far. */
function gapBetween(w: World, a: SideName): number { return Math.abs(frontNow(w, a) - frontNow(w, other(a))) }

// ---------------------------------------------------------------- ghosts, shards (owned by the world)
function ghost(w: World, f: Figure, t0: number, hex: string, life = 0.35, opacity = 0.55): void {
  const kit = getKit(f.fighter.skin)
  const mat = new MeshBasicMaterial({ color: col(hex).clone(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false })
  w.owned.push(mat)
  const g = new Group()
  for (const p of kit.parts) g.add(new Mesh(p.geometry, mat))
  g.visible = false
  w.group.add(g)
  w.at(t0, () => {
    const p = f.point(0)
    g.position.set(p.x, p.y, p.z)
    g.rotation.copy(f.root.rotation)
    g.rotation.x = f.pivot.rotation.x
    g.scale.set(f.height * 1.02, f.height * f.squash, f.height * 1.02)
    g.visible = true
  })
  w.tw(t0, life, (k) => { mat.opacity = k >= 1 ? 0 : opacity * (1 - k); if (k >= 1) g.visible = false }, (k) => k)
}
let coneGeo: ConeGeometry | null = null
function shard(w: World, mat: MeshStandardMaterial, t0: number, x: number, z: number, h: number, lean: number): void {
  coneGeo ??= new ConeGeometry(0.22, 1, 5)
  const m = new Mesh(coneGeo, mat)
  m.visible = false
  m.rotation.set(0, w.rnd() * 3, lean)
  w.group.add(m)
  w.tw(t0, 0.18, (k) => { m.visible = true; m.scale.set(1, Math.max(0.001, h * easeOutC(k)), 1); m.position.set(x, h * easeOutC(k) * 0.5, z) }, (k) => k)
  w.tw(t0 + 1.0, 0.4, (k) => { m.scale.set(1 - k, Math.max(0.001, h * (1 - k * 0.3)), 1 - k); if (k >= 1) m.visible = false }, (k) => k)
}

// ---------------------------------------------------------------- shared beats
function intro(w: World): number {
  for (const side of ['left', 'right'] as SideName[]) {
    const dir = w.dirOf(side)
    for (const f of w.figsOf(side)) {
      const d = stagger(w, f, 0.12)
      f.ox = -dir * 2.2
      w.tw(d, 0.55, (k) => { f.ox = -dir * 2.2 * (1 - k) }, (k) => 1 - Math.pow(1 - k, 2))
      runFor(w, f, d, 0.5)
      w.tw(d, 0.5, (k) => { f.lean = 0.12 * (1 - k) }, (k) => k)
    }
  }
  w.push(0, 0.01, -0.5)
  w.push(0.02, 1.1, 0)
  return 0.7
}

/** After the last blow: numbers, defeat beats, hold, end. Returns the scene end time. */
function finale(w: World, tLast: number, hold = 1.7): number {
  const sp = w.spec
  let end = tLast + hold
  for (const side of ['left', 'right'] as SideName[]) {
    if (side === 'right' && !sp.right) continue
    const d = sp.delta[side]
    const f = side === 'left' ? sp.left : (sp.right as Fighter)
    const isActorHeal = sp.mode === 'cast' && side === sp.actor && d === 0
    if (isActorHeal) continue
    const isDefenderHeld = sp.mode === 'clash' && side !== sp.actor && d === 0
    if (d > 0) w.at(tLast + 0.3, () => w.opts.ui.float(side, `-${d}`, 'loss'))
    else if (d < 0) w.at(tLast + 0.3, () => w.opts.ui.float(side, `+${-d}`, 'gain'))
    else if (isDefenderHeld) w.at(tLast + 0.3, () => w.opts.ui.float(side, 'Held', 'held'))
    void f
  }
  // survivors settle
  for (const side of ['left', 'right'] as SideName[]) for (const f of w.figsOf(side)) { w.at(tLast + 0.1, () => { f.run = 0 }); leanTo(w, f, tLast + 0.1, 0.5, 0) }
  if (sp.defeat) {
    const side = sp.defeat
    const f = w.figsOf(side)[0] as Figure
    const dir = w.dirOf(side)
    const t = tLast + 0.15
    w.setSlow(t, 0.2, 0.28)
    leanTo(w, f, t, 0.9, 0.55)
    w.tw(t, 0.9, (k) => { f.squash = 1 - 0.22 * k }, (k) => k)
    w.at(t + 0.5, () => { f.down = true })
    w.tw(t + 0.55, 0.95, (k) => { f.rz = k * 1.45; f.lean = 0.55 * (1 - k) }, smooth)
    w.tw(t + 0.55, 0.95, (k) => { f.ox = -dir * 0.55 * k }, smooth)
    const wf = (): { x: number; y: number; z: number } => f.point(0.5)
    w.at(t + 1.15, () => { const p = wf(); w.burst(p.x, 0.4, p.z, 36, { c0: '#ffffff', c1: '#9ad0ff', speed: 2.6, up: 2.4, ttl: 1.2, s0: 0.2, s1: 0.04, grav: -1, drag: 1.2 }) })
    w.flash(t + 0.95, '#ffffff', 0.95, 0.9)
    w.ring(t + 0.95, 1.0, f.home.x, 0.06, 0, 0.4, 6.5, '#ffffff', 0.95)
    w.shake(t + 0.95, 0.4)
    w.sfx(t + 0.35, 'commander-down')
    for (const a of w.aura) if (a.fig === f) w.tw(t, 1.2, (k) => { a.amt = 1 - k }, (k) => k)
    w.setSlow(t + 1.7, 0.4, 1)
    end = t + 3.0
  } else {
    // a wiped squad: nothing left standing, the last figures have already fallen
  }
  w.end(end)
  return end
}

// ---------------------------------------------------------------- melee
interface Strike { impact: number; next: number }

function casualtiesAt(w: World, target: SideName, n: number, tI: number, dir: number, power: number, up = 1, gap = 0.035): void {
  const list = w.chooseCasualties(target, n)
  list.forEach((f, i) => {
    w.at(tI + i * gap + 0.01, () => { f.run = 0; w.knock(f, dir, power, w.t, up) })
  })
  const tgtFig = w.figsOf(target)
  for (const f of tgtFig) if (!f.doomed) w.flinch(f, tI + 0.02, dir, 0.28)
  const spec = w.spec
  const f = target === 'left' ? spec.left : (spec.right as Fighter)
  w.pips(target, tI + 0.06, f.before, f.after, 0.075)
}

function meleeStrike(w: World, side: SideName, t0: number, counter: boolean, engaged: boolean): Strike {
  const sp = w.spec
  const me = side === 'left' ? sp.left : (sp.right as Fighter)
  const kind = kindOf(me)
  const tgt = other(side)
  const dir = w.dirOf(side)
  const myFigs = w.figsOf(side)
  const loss = sp.delta[tgt]
  const reach = kind === 'pike' ? 1.0 : kind === 'rider' ? 0.7 : kind === 'commander' ? 1.1 : 0.55
  const shift = w.adv[side] + Math.max(0.15, gapBetween(w, side) - reach)
  void engaged
  const anticip = counter ? 0.14 : kind === 'commander' ? 0.55 : 0.32
  const chargeT = counter ? 0.2 : kind === 'rider' ? 0.52 : kind === 'commander' ? 0.34 : 0.68
  const tC = t0 + anticip
  const tI = tC + chargeT
  const contactX = frontNow(w, tgt) - dir * 0.1
  const cy = kind === 'commander' ? 1.5 : 0.85

  // anticipation then charge
  const cmd = kind === 'commander' ? styleOf(me.defId, me.side) : null
  for (const f of myFigs) {
    const d = counter ? 0 : stagger(w, f, 0.14)
    slide(w, f, t0 + d, anticip, (from) => from - dir * (counter ? 0.1 : 0.32), smooth)
    leanTo(w, f, t0 + d, anticip, counter ? -0.05 : -0.22)
    if (kind === 'rider' && !counter) w.tw(t0 + d, anticip, (k) => { f.oy = Math.sin(k * Math.PI) * 0.12 }, (k) => k)
    w.at(tC + d, () => { f.run = 1 })
    let from = 0
    w.at(tC + d, () => { from = f.ox })
    w.tw(tC + d, chargeT, (k) => { f.ox = lerp(from, dir * shift, k) }, kind === 'rider' ? (k) => Math.pow(k, 1.5) : counter ? smooth : easeInQ)
    leanTo(w, f, tC + d, chargeT, kind === 'pike' ? 0.34 : 0.26)
    w.at(tI + d, () => { f.run = 0 })
  }
  if (kind === 'rider' && !counter) {
    w.sfx(tC, 'cavalry-charge')
    w.each(tC, chargeT, (_k, d) => { for (const f of myFigs) if (w.rnd() < 60 * d) w.dust(f.home.x + f.ox - dir * 0.7, f.home.z, 1, 0.8, -dir * 0.5) })
  } else if (kind === 'commander' && cmd) {
    commanderWindup(w, side, me, cmd, t0, anticip, tC, chargeT, dir, shift)
  } else if (!counter) {
    w.each(tC, chargeT, (_k, d) => { for (const f of myFigs) if (w.rnd() < 7 * d) w.dust(f.home.x + f.ox - dir * 0.3, f.home.z, 1, 0.45, -dir * 0.3) })
  }

  // impact
  const cp = { x: contactX, y: cy, z: 0.4 }
  const isCmd = kind === 'commander'
  const power = (isCmd ? 7.5 : kind === 'rider' ? 6.6 : kind === 'pike' ? 5.4 : 5) * (counter ? 0.8 : 1)
  w.sfx(tI, kind === 'blade' ? 'clash-swords' : kind === 'commander' ? (cmd?.arc === 'thrust' ? 'clash-pikes' : 'clash-swords') : 'clash-pikes')
  if (!isCmd) {
    w.stop(tI, counter ? 55 : 70)
    w.shake(tI, counter ? 0.3 : 0.5)
    w.flash(tI, '#fff2d0', 0.22, 0.2)
    w.lightPulse(tI, '#ffe2a8', 140, 0.35, cp.x, 2.2, 2.5)
    w.at(tI, () => { w.sparks(cp.x, cp.y, cp.z, 34, '#fff0c0', 8, dir * -0.4); w.sparks(cp.x, cp.y, cp.z, 18, '#ffc870', 5.5, 0, 1.2); w.burst(cp.x, cp.y, cp.z, 10, { c0: '#fff6d8', c1: '#ffb050', speed: 2.8, ttl: 0.35, s0: 0.35, s1: 0.05, drag: 3 }) })
    w.glow(tI, 0.32, cp.x, cp.y, 1.4, 1.2, 3.2, '#fff0c0', 1)
    if (kind === 'blade') {
      const m = dir > 0 ? 1 : -1
      const arc = (a: number): number => (m > 0 ? a : Math.PI - a)
      w.slash(tI - 0.04, 0.34, cp.x - m * 0.1, 0.4, 1.9, 1.5, 1.3, arc(2.25), arc(0.35), 0.3, '#bfe0ff')
      w.slash(tI + 0.05, 0.3, cp.x + m * 0.05, 0.95, 1.9, 1.35, 1.0, arc(2.75), arc(0.85), 0.24, '#fff4d0')
    } else if (kind === 'pike') {
      w.streak(tI - 0.06, 0.34, cp.x - dir * 2.4, 1.0, cp.x + dir * 0.4, 1.0, 1.9, 0.07, '#dfeeff')
      w.streak(tI - 0.02, 0.3, cp.x - dir * 2.2, 0.55, cp.x + dir * 0.3, 0.65, 1.9, 0.05, '#ffffff')
      w.streak(tI - 0.02, 0.3, cp.x - dir * 2.2, 1.45, cp.x + dir * 0.3, 1.35, 1.9, 0.05, '#ffffff')
    } else {
      w.ring(tI, 0.55, cp.x, 1.0, 1.9, 0.2, 2.0, '#fff4d0', 0.55, true)
      w.ring(tI, 0.6, cp.x, 0.06, 0, 0.3, 4.2, '#ffd890', 0.7)
      w.at(tI, () => { w.dust(cp.x, 0, 14, 1.6, dir * 0.6); w.dust(cp.x - dir * 0.8, 0.8, 8, 1.2, dir * 0.4) })
      w.streak(tI - 0.08, 0.36, cp.x - dir * 3.4, 0.9, cp.x + dir * 0.4, 0.95, 1.9, 0.1, '#fff0c0')
    }
    casualtiesAt(w, tgt, loss, tI, dir, power, kind === 'rider' ? 1.2 : 1)
  } else if (cmd) {
    commanderImpact(w, side, me, cmd, tI, dir, cp, loss, power)
  }
  // recoil of the striker
  for (const f of myFigs) { slide(w, f, tI + 0.08, 0.3, dir * shift * 0.84); leanTo(w, f, tI + 0.05, 0.3, 0.05) }
  w.adv[side] = shift * 0.84
  return { impact: tI, next: tI + 0.55 }
}

// ---------------------------------------------------------------- commanders
function commanderWindup(w: World, side: SideName, me: Fighter, cmd: CommanderStyle, t0: number, anticip: number, tC: number, chargeT: number, dir: number, shift: number): void {
  const f = w.figsOf(side)[0] as Figure
  const glow = col(cmd.glow)
  const kind = cmd.arc
  const caster = kind === 'burst'
  const windup = anticip + 0.25
  w.tw(t0, windup, (k) => { f.glow = 0.3 * k; f.glowColor.copy(glow) }, (k) => k)
  w.tw(t0, windup + 0.1, (k) => { f.oy = Math.sin(Math.min(1, k) * Math.PI) * 0.18 }, (k) => k)
  for (const a of w.aura) if (a.fig === f) { a.color.copy(glow); w.tw(t0, windup, (k) => { a.amt = 1 + 1.2 * k }, (k) => k); w.at(tC + chargeT, () => { a.amt = 1.6 }) }
  w.sfx(t0 + 0.05, kind === 'thrust' ? 'cavalry-charge' : 'rally')
  // light gathers into the weapon
  w.each(t0 + 0.05, windup, (k, d) => {
    const p = f.point(0.62)
    const hx = p.x + dir * 0.55, hy = p.y + 0.4
    for (let i = 0; i < 70 * d * (0.4 + k); i++) {
      const a = w.rnd() * Math.PI * 2, r = 1.4 + w.rnd() * 1.2
      const sx = hx + Math.cos(a) * r, sy = hy + Math.sin(a) * r * 0.8
      w.fx.glow.emit({ x: sx, y: sy, z: p.z + (w.rnd() - 0.5) * 0.6, vx: (hx - sx) * 2.4, vy: (hy - sy) * 2.4, ttl: 0.42, s0: 0.12, s1: 0.03, c0: col(cmd.accent), c1: glow, a0: 0.9, a1: 0.2 })
    }
  })
  w.glowFollow(t0 + 0.05, windup + chargeT, () => { const p = f.point(0.62); return { x: p.x + dir * 0.55, y: p.y + 0.4, z: p.z + 0.4 } }, 1.5, cmd.glow, 0.85)
  if (caster) {
    w.tw(t0, 0.5, () => {}, (k) => k)
    w.at(t0, () => { w.fx.runes[0]!.set(f.home.x, 0, 1.9, 0, 0, glow) })
    w.tw(t0, windup + chargeT + 0.3, (k) => { const o = k < 0.3 ? k / 0.3 : k > 0.9 ? Math.max(0, (1 - k) / 0.1) : 1; w.fx.runes[0]!.set(f.home.x + f.ox, 0, 1.2 + 1.1 * Math.min(1, k * 3), w.t * 1.4, 0.85 * o, glow) }, (k) => k)
  }
  if (kind === 'dash' || kind === 'thrust' || kind === 'cleave') {
    // after-images along the run
    const n = 6
    for (let i = 0; i < n; i++) ghost(w, f, tC + 0.04 + i * (chargeT / n), cmd.glow, 0.34, 0.32)
    w.each(tC, chargeT, (_k, d) => { if (w.rnd() < 60 * d) w.dust(f.home.x + f.ox - dir * 0.6, f.home.z, 1, 0.8, -dir * 0.6) })
    if (me.type === 'rider') w.sfx(tC, 'cavalry-charge')
  }
  void shift; void side
}

function commanderImpact(w: World, side: SideName, me: Fighter, cmd: CommanderStyle, tI: number, dir: number, cp: { x: number; y: number; z: number }, loss: number, power: number): void {
  const tgt = other(side)
  const glow = cmd.glow, acc = cmd.accent
  const m = dir
  const arc = (a: number): number => (m > 0 ? a : Math.PI - a)
  w.stop(tI, 95)
  w.shake(tI, 0.7)
  w.flash(tI, acc, 0.3, 0.25)
  w.screenTint(tI, glow, 0.14, 0.7)
  w.lightPulse(tI, glow, 110, 0.6, cp.x, 2.6, 2.6)
  w.at(tI, () => {
    w.sparks(cp.x, cp.y, cp.z, 60, '#fff0c0', 11, -dir * 0.3)
    w.sparks(cp.x, cp.y, cp.z, 30, glow, 8, 0, 1.2)
    w.burst(cp.x, cp.y, cp.z, 36, { c0: acc, c1: glow, speed: 5.5, ttl: 0.6, s0: 0.42, s1: 0.06, drag: 2.5 })
    w.dust(cp.x, 0, 14, 1.7, dir * 0.5)
  })
  const me0 = w.figsOf(side)[0] as Figure
  w.tw(tI + 0.1, 0.7, (k) => { me0.glow = 0.3 * (1 - k) }, (k) => k)
  for (const a of w.aura) if (a.fig === me0) w.tw(tI + 0.2, 0.8, (k) => { a.amt = 1.6 - 0.6 * k }, (k) => k)
  w.glow(tI, 0.45, cp.x, cp.y, 1.5, 1.2, 4.2, acc, 0.75)
  w.glow(tI, 0.7, cp.x, cp.y, 1.2, 1.0, 6, glow, 0.35)
  // ground shockwave
  w.ring(tI, 0.85, cp.x, 0.06, 0, 0.3, 7.4, glow, 0.7)
  w.ring(tI + 0.08, 0.8, cp.x, 0.06, 0, 0.2, 5.0, acc, 0.5)
  // the signature arc
  switch (cmd.arc) {
    case 'cleave':
      w.slash(tI - 0.07, 0.5, cp.x - m * 0.4, 0.4, 2.0, 2.9, 2.5, arc(2.55), arc(0.1), 0.34, glow, acc)
      w.slash(tI + 0.03, 0.46, cp.x - m * 0.2, 1.1, 2.0, 2.6, 1.9, arc(2.95), arc(0.7), 0.2, acc, '#ffffff')
      break
    case 'thrust':
      w.streak(tI - 0.12, 0.5, cp.x - m * 4.2, 1.45, cp.x + m * 0.8, 1.5, 2.0, 0.3, glow)
      w.streak(tI - 0.08, 0.46, cp.x - m * 3.6, 1.45, cp.x + m * 0.9, 1.5, 2.1, 0.12, '#ffffff')
      w.ring(tI, 0.6, cp.x, 1.5, 2.0, 0.3, 3.4, acc, 0.95, true)
      break
    case 'slam':
      w.slash(tI - 0.12, 0.5, cp.x - m * 0.6, 0.2, 2.0, 3.0, 3.4, arc(1.9), arc(-0.2), 0.4, glow, acc)
      w.at(tI, () => { for (let i = 0; i < 24; i++) w.fx.sparks.emit(cp.x, 0.05, w.rnd() * 1.6 - 0.8, (w.rnd() - 0.3) * 12 * m, 1 + w.rnd() * 3, 0, 0.5, col(glow), 6) })
      break
    case 'dash':
      w.slash(tI - 0.07, 0.46, cp.x - m * 0.2, 0.5, 2.0, 2.8, 1.5, arc(2.5), arc(0.25), 0.3, glow, acc)
      w.bolt(tI, 0.4, cp.x + m * 0.2, 5.8, cp.x - m * 0.2, 0.3, 1.8, '#c8a8ff', 0.18, 2)
      w.bolt(tI + 0.06, 0.34, cp.x + m * 1.4, 5.6, cp.x + m * 1.2, 0.2, 1.8, '#d8ffb0', 0.13, 1)
      break
    case 'burst':
      w.ring(tI, 0.7, cp.x + m * 0.3, 0.06, 0, 0.2, 3.2, acc, 0.9)
      w.at(tI, () => { w.burst(cp.x + m * 0.6, 0.3, 0.2, cmd.thorns ? 30 : 46, { c0: acc, c1: glow, speed: 3.2, up: 4.6, ttl: 1.0, s0: 0.22, s1: 0.04, grav: -0.5, drag: 1.2 }) })
      w.tw(tI, 0.6, (k) => { w.fx.column.set(cp.x + m * 0.5, 0.2, 1.1 + 0.5 * k, 7.5, 0.9 * (1 - k), col(acc)) }, (k) => k)
      if (cmd.thorns) for (let i = 0; i < 5; i++) shardVine(w, tI + i * 0.04, cp.x + m * (0.4 + i * 0.45), glow)
      break
  }
  if (cmd.lightning && cmd.arc !== 'dash') w.bolt(tI, 0.4, cp.x, 6, cp.x, 0.3, 1.8, '#c8a8ff', 0.16, 2)
  if (cmd.embers) w.at(tI, () => w.burst(cp.x, 0.4, 0.2, 26, { c0: '#ffd070', c1: '#ff4a10', speed: 2.4, up: 3.2, ttl: 1.5, s0: 0.1, s1: 0.02, grav: -0.4, drag: 0.8 }))
  if (cmd.thorns) w.at(tI, () => w.burst(cp.x, 0.5, 0.2, 18, { c0: '#d8ff9a', c1: '#5fc03a', speed: 4, up: 1.4, ttl: 0.9, s0: 0.16, s1: 0.05, drag: 1.5 }))
  // the army is thrown back
  casualtiesAt(w, tgt, loss, tI, dir, power, 1.35, 0.03)
  for (const f of w.figsOf(tgt)) if (!f.doomed) leanTo(w, f, tI + 0.02, 0.5, -0.3)
}

/** thorn vine for commanders: a rising curve in the camera plane */
function shardVine(w: World, t0: number, x: number, hex: string): void {
  vine(w, t0, 1.1, x, 1.6 + w.rnd() * 1.1, hex)
}
function vine(w: World, t0: number, dur: number, x: number, h: number, hex: string): void {
  const rib = w.nextVine()
  const c = col(hex)
  const tip = col('#d8ff9a')
  const cc = new Color()
  const pts = new Float32Array(14 * 3)
  const ph = w.rnd() * 6
  const sway = 0.25 + w.rnd() * 0.3
  w.tw(t0, dur, (k) => {
    if (k >= 1) { rib.hide(); return }
    const grow = easeOutC(Math.min(1, k / 0.35))
    const decay = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3
    for (let i = 0; i < 14; i++) {
      const s = (i / 13) * grow
      pts[i * 3] = x + Math.sin(s * 5 + ph + w.t * 6) * sway * s
      pts[i * 3 + 1] = s * h
      pts[i * 3 + 2] = 1.7
    }
    cc.copy(c)
    rib.set(pts, 14, (u) => 0.3 * (1 - u * 0.8) * decay, cc, (u) => 0.45 + u * 0.35)
    void tip
  }, (k) => k)
}

// ---------------------------------------------------------------- ranged
function volley(w: World, side: SideName, t0: number, counter: boolean): Strike {
  const sp = w.spec
  const tgt = other(side)
  const dir = w.dirOf(side)
  const myFigs = w.figsOf(side)
  const tFigs = w.figsOf(tgt)
  const loss = sp.delta[tgt]
  const drawT = counter ? 0.4 : 0.6
  const tL = t0 + drawT
  for (const f of myFigs) {
    const d = stagger(w, f, 0.12)
    leanTo(w, f, t0 + d, drawT, -0.26)
    w.tw(t0 + d, drawT, (k) => { f.oy = 0.06 * k }, (k) => k)
    w.at(tL + d, () => { f.oy = 0 })
    leanTo(w, f, tL + d, 0.22, 0.12)
    leanTo(w, f, tL + d + 0.25, 0.4, 0)
    w.glowFollow(t0 + drawT * 0.4, drawT * 0.6, () => { const p = f.point(0.62); return { x: p.x + dir * 0.3, y: p.y, z: p.z + 0.2 } }, 0.35, '#fff0c0', 0.8)
  }
  w.sfx(tL, 'arrow-volley')
  const casualties = w.chooseCasualties(tgt, loss)
  const hitOrder: Figure[] = [...casualties]
  const fall = new Set(casualties)
  let firstHit = Infinity
  let lastHit = 0
  myFigs.forEach((f, i) => {
    const d = stagger(w, f, 0.16)
    const victim = hitOrder[i] ?? (tFigs[Math.floor(w.rnd() * tFigs.length)] as Figure)
    const flight = 0.52 + w.rnd() * 0.12
    const t1 = tL + d
    const tH = t1 + flight
    firstHit = Math.min(firstHit, tH)
    lastHit = Math.max(lastHit, tH)
    const rib = w.nextRibbon()
    const pts = new Float32Array(9 * 3)
    let sx = 0, sy = 0, sz = 0, ex = 0, ey = 0, ez = 0
    w.at(t1, () => { const p = f.point(0.62); sx = p.x + dir * 0.4; sy = p.y; sz = p.z; const q = victim.point(0.5); ex = q.x; ey = q.y; ez = q.z })
    const arcH = 1.8 + Math.abs(w.cx(tgt) - w.cx(side)) * 0.28
    const c = col('#fff6dc')
    w.tw(t1, flight, (k) => {
      if (k >= 1) { rib.hide(); return }
      for (let j = 0; j < 9; j++) {
        const kk = Math.max(0, k - j * 0.028)
        pts[j * 3] = lerp(sx, ex, kk); pts[j * 3 + 1] = lerp(sy, ey, kk) + 4 * arcH * kk * (1 - kk) * (1 - kk * 0.2); pts[j * 3 + 2] = lerp(sz, ez, kk)
      }
      rib.set(pts, 9, (u) => 0.035 * (0.2 + u), c, (u) => 0.2 + u * 1.3)
    }, (k) => k)
    w.at(tH, () => {
      const q = victim.point(0.5)
      w.sparks(q.x, q.y, q.z + 0.3, 7, '#fff2c0', 4)
      w.burst(q.x, q.y, q.z, 4, { c0: '#d8c8a0', c1: '#8a7a5a', speed: 1.1, ttl: 0.5, s0: 0.2, s1: 0.5, drag: 3, a0: 0.5, soft: true })
      if (fall.has(victim)) { victim.run = 0; w.knock(victim, dir, 3.6, w.t, 0.75) } else w.flinch(victim, w.t, dir, 0.14)
    })
  })
  if (loss > 0 || myFigs.length) {
    w.stop(firstHit, 40)
    w.shake(firstHit, 0.16)
    w.flash(firstHit, '#fff6dc', 0.1, 0.15)
  }
  w.pips(tgt, firstHit + 0.04, (tgt === 'left' ? sp.left : (sp.right as Fighter)).before, (tgt === 'left' ? sp.left : (sp.right as Fighter)).after, 0.08)
  return { impact: lastHit, next: lastHit + 0.35 }
}

// ---------------------------------------------------------------- clash driver
function clashScript(w: World): void {
  const sp = w.spec
  const A = sp.actor
  const D = other(A)
  const atk = A === 'left' ? sp.left : (sp.right as Fighter)
  const def = D === 'left' ? sp.left : (sp.right as Fighter)
  let t = intro(w)
  const kA = kindOf(atk)
  let s: Strike
  const ranged = kA === 'bow'
  s = ranged ? volley(w, A, t, false) : meleeStrike(w, A, t, false, false)
  let last = s.impact
  if (sp.counter) {
    const kD = kindOf(def)
    const t2 = s.next + 0.1
    const s2 = kD === 'bow' ? volley(w, D, t2, true) : meleeStrike(w, D, t2, true, !ranged)
    last = s2.impact
  }
  finale(w, last, sp.defeat ? 1.0 : 1.75)
  void t
}

// ---------------------------------------------------------------- magic
function castScript(w: World): void {
  const sp = w.spec
  const A = sp.actor
  const T = other(A)
  const caster = w.figsOf(A)[0] as Figure
  const dir = w.dirOf(A)
  const heal = !!sp.right && (sp.spellId === 'mend' || sp.spellId === 'rallying-cry' || sp.spellId === 'rally') || (sp.delta.left < 0 || sp.delta.right < 0)
  const st = spellStyle(sp.spellId, heal)
  const c = col(st.color)
  const hot = col(st.hot)
  const hasTarget = !!sp.right
  const tFigs = hasTarget ? w.figsOf(T) : w.figsOf(A)
  let t = intro(w)

  // raise a hand: lean back, a rune circle forms, energy gathers
  const tR0 = t
  const tRel = tR0 + 0.75
  const r0 = caster.commander ? 1.9 : 1.5
  leanTo(w, caster, tR0, 0.5, -0.24)
  w.tw(tR0, 0.6, (k) => { caster.oy = 0.1 * k; caster.glow = 0.2 * k; caster.glowColor.copy(c) }, (k) => k)
  w.sfx(tR0, st.element === 'heal' || st.element === 'rally' ? 'mend' : 'rally')
  w.tw(tR0, tRel - tR0 + 0.5, (k) => {
    const o = k < 0.35 ? k / 0.35 : 1
    const fade = k > 0.8 ? (1 - k) / 0.2 : 1
    const x = caster.home.x + caster.ox
    w.fx.runes[0]!.set(x, 0, r0 * (0.4 + 0.6 * Math.min(1, k * 2.4)), w.t * 1.5, 0.95 * o * fade, c)
    w.fx.runes[1]!.set(x, 0, r0 * 0.62 * Math.min(1, k * 2.4), -w.t * 2.1, 0.8 * o * fade, hot)
  }, (k) => k)
  w.each(tR0, tRel - tR0, (k, d) => {
    const p = caster.point(0.8)
    const hx = p.x + dir * 0.5, hy = p.y + 0.35
    for (let i = 0; i < 80 * d * (0.3 + k); i++) {
      const a = w.rnd() * Math.PI * 2, r = 1.3 + w.rnd() * 1.1
      const sx = hx + Math.cos(a) * r, sy = hy + Math.sin(a) * r * 0.75
      w.fx.glow.emit({ x: sx, y: sy, z: p.z + (w.rnd() - 0.5), vx: (hx - sx) * 2.6, vy: (hy - sy) * 2.6, ttl: 0.4, s0: 0.14, s1: 0.03, c0: hot, c1: c, a0: 0.9, a1: 0.2 })
    }
    // rising motes round the rune
    for (let i = 0; i < 22 * d; i++) { const a = w.rnd() * Math.PI * 2; w.fx.glow.emit({ x: caster.home.x + Math.cos(a) * r0 * 0.8, y: 0.05, z: Math.sin(a) * r0 * 0.5, vy: 1.2 + w.rnd(), ttl: 0.8, s0: 0.08, s1: 0.02, c0: c, a0: 0.8, a1: 0 }) }
  })
  w.glowFollow(tR0 + 0.2, tRel - tR0 + 0.25, () => { const p = caster.point(0.8); return { x: p.x + dir * 0.5, y: p.y + 0.35, z: p.z + 0.5 } }, 1.0, st.hot, 0.9)
  w.screenTint(tR0 + 0.1, st.color, 0.12, 0.9)

  const tx = hasTarget ? w.cx(T) : w.cx(A)
  let end = tRel
  const loss = sp.delta[T]
  const tgtFighter = hasTarget ? (T === 'left' ? sp.left : (sp.right as Fighter)) : (A === 'left' ? sp.left : (sp.right as Fighter))
  const handAt = (): { x: number; y: number; z: number } => { const p = caster.point(0.8); return { x: p.x + dir * 0.5, y: p.y + 0.35, z: p.z + 0.5 } }
  const targetMid = (): { x: number; y: number; z: number } => { const p = hasTarget ? w.mid(T, 0.5) : w.mid(A, 0.5); return p }
  const release = (): void => { leanTo(w, caster, tRel, 0.18, 0.18); leanTo(w, caster, tRel + 0.2, 0.5, 0); w.tw(tRel, 0.5, (k) => { caster.oy = 0.1 * (1 - k); caster.glow = 0.2 * (1 - k) }, (k) => k) }
  release()

  switch (st.element) {
    case 'fire': end = fireSpell(w, T, tRel, st, tFigs, loss, dir, handAt, targetMid, tx); break
    case 'lightning': end = lightningSpell(w, T, tRel, st, tFigs, loss, dir, tx); break
    case 'ice': end = iceSpell(w, T, tRel, st, tFigs, loss, dir, tx); break
    case 'vines': end = vineSpell(w, T, tRel, st, tFigs, loss, dir, tx); break
    case 'heal': end = healSpell(w, T, tRel, st, tFigs, tgtFighter, dir, handAt, tx); break
    case 'rally': end = rallySpell(w, A, T, tRel, st, tFigs, tgtFighter, dir, hasTarget); break
    default: end = arcaneSpell(w, T, tRel, st, tFigs, loss, dir, handAt, targetMid, tx); break
  }
  finale(w, end, sp.defeat ? 1.0 : 1.75)
}

function burnTint(w: World, figs: Figure[], t0: number, hex: string, dur: number): void {
  for (const f of figs) {
    w.tw(t0, dur, (k) => { f.tint.copy(col(hex)); f.tintAmt = 0.75 * Math.sin(Math.min(1, k) * Math.PI) ; f.glowColor.copy(col(hex)); f.glow = 0.45 * (1 - k) }, (k) => k)
  }
}
function wobble(w: World, f: Figure, t0: number, dur: number, amp: number): void { w.tw(t0, dur, (k) => { f.oz = Math.sin(k * 90) * amp * (1 - k); f.roll = Math.sin(k * 70) * amp * 0.8 * (1 - k) }, (k) => k) }

function dmgReact(w: World, T: SideName, figs: Figure[], loss: number, tH: number, dir: number, power: number, up: number): void {
  const list = w.chooseCasualties(T, loss)
  const cx = w.cx(T)
  list.forEach((f, i) => { w.at(tH + 0.04 + i * 0.04, () => { f.run = 0; w.knock(f, Math.sign(f.home.x - cx + dir * 0.01) * 1 || dir, power, w.t, up) }) })
  for (const f of figs) if (!f.doomed) { w.flinch(f, tH + 0.03, dir, 0.3); wobble(w, f, tH, 0.5, 0.05) }
  const fgt = T === 'left' ? w.spec.left : (w.spec.right as Fighter)
  w.pips(T, tH + 0.08, fgt.before, fgt.after, 0.08)
}

function fireSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], loss: number, dir: number, hand: () => { x: number; y: number; z: number }, mid: () => { x: number; y: number; z: number }, tx: number): number {
  const fl = 0.5
  const tH = tRel + fl
  w.sfx(tRel, 'firebolt')
  let s = { x: 0, y: 0, z: 0 }, e = { x: 0, y: 0, z: 0 }
  w.at(tRel, () => { s = hand(); e = { x: tx - dir * 0.2, y: 1.0, z: 0.4 } })
  w.glowFollow(tRel, fl, (k) => ({ x: lerp(s.x, e.x, k), y: lerp(s.y, e.y, k) + Math.sin(k * Math.PI) * 0.8, z: lerp(s.z, e.z, k) }), 1.9, st.hot, 1)
  w.each(tRel, fl, (k, d) => {
    const x = lerp(s.x, e.x, k), y = lerp(s.y, e.y, k) + Math.sin(k * Math.PI) * 0.8, z = lerp(s.z, e.z, k)
    for (let i = 0; i < 160 * d; i++) w.fx.glow.emit({ x: x + (w.rnd() - 0.5) * 0.2, y: y + (w.rnd() - 0.5) * 0.2, z, vx: -dir * 1.2, vy: (w.rnd() - 0.5), ttl: 0.4, s0: 0.38, s1: 0.06, c0: col(st.hot), c1: col('#ff3a10'), a0: 0.95, a1: 0 })
    for (let i = 0; i < 40 * d; i++) w.fx.soft.emit({ x, y, z, vy: 0.4, ttl: 0.7, s0: 0.2, s1: 0.7, c0: col('#4a3a34'), a0: 0.35, a1: 0, drag: 1 })
  })
  w.stop(tH, 60)
  w.shake(tH, 0.45)
  w.flash(tH, '#ffb050', 0.4, 0.4)
  w.screenTint(tH, '#ff7a1a', 0.3, 0.9)
  w.lightPulse(tH, '#ff8a2a', 320, 0.9, tx, 2, 2.4)
  w.glow(tH, 0.7, tx, 1.0, 1.2, 1.5, 7.5, '#ffd080', 1)
  w.glow(tH, 0.9, tx, 1.0, 1.0, 1.0, 10, '#ff5a1a', 0.7)
  w.ring(tH, 0.8, tx, 0.06, 0, 0.3, 5.2, '#ff8a2a', 0.95)
  w.ring(tH + 0.1, 0.9, tx, 0.06, 0, 0.2, 3.4, '#ffd080', 0.8)
  w.at(tH, () => {
    w.burst(tx, 0.9, 0.3, 70, { c0: '#fff0b0', c1: '#ff3a10', speed: 5.5, ttl: 0.75, s0: 0.62, s1: 0.1, drag: 2.4 })
    w.burst(tx, 0.4, 0.3, 36, { c0: '#ffd070', c1: '#ff4a10', speed: 2.2, up: 3.4, ttl: 1.7, s0: 0.1, s1: 0.02, grav: -0.5, drag: 0.7 })
    w.burst(tx, 0.7, 0.3, 18, { c0: '#3a2c28', c1: '#1a1412', speed: 2.6, up: 1.6, ttl: 1.3, s0: 0.5, s1: 1.4, drag: 1.6, a0: 0.5, soft: true })
    w.sparks(tx, 1, 0.4, 28, '#ffb050', 7)
  })
  burnTint(w, figs, tH, '#ff5a1a', 1.1)
  dmgReact(w, T, figs, loss, tH, dir, 3.2, 1.7)
  return tH + 0.5
}

function lightningSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], loss: number, dir: number, tx: number): number {
  const tH = tRel + 0.25
  w.sfx(tRel, 'firebolt')
  const xs = [tx - 1.1, tx + 0.2, tx + 1.3]
  xs.forEach((x, i) => w.bolt(tH + i * 0.05, 0.5, x + 0.6, 8, x, 0.1, 1.6, st.color, 0.2, 2))
  w.flash(tH, '#ffffff', 0.85, 0.35)
  w.screenTint(tH, '#6a8aff', 0.3, 0.9)
  w.shake(tH, 0.55)
  w.stop(tH, 70)
  w.lightPulse(tH, '#bcd8ff', 380, 0.5, tx, 4, 2)
  w.glow(tH, 0.5, tx, 0.6, 1.5, 1.5, 7, '#ffffff', 0.9)
  w.ring(tH + 0.05, 0.7, tx, 0.06, 0, 0.3, 4.5, '#9ac8ff', 0.9)
  w.at(tH, () => { w.sparks(tx, 0.6, 0.5, 50, '#cfe4ff', 9); w.burst(tx, 1.0, 0.3, 24, { c0: '#ffffff', c1: '#6a9aff', speed: 4, ttl: 0.5, s0: 0.35, s1: 0.05, drag: 3 }) })
  for (const f of figs) { w.tw(tH, 0.5, (k) => { f.tint.copy(col('#ffffff')); f.tintAmt = 0.9 * (1 - k); f.glowColor.copy(col('#9ac8ff')); f.glow = 0.9 * (1 - k) }, (k) => k); wobble(w, f, tH, 0.5, 0.09) }
  dmgReact(w, T, figs, loss, tH, dir, 2.4, 1.3)
  return tH + 0.5
}

function iceSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], loss: number, dir: number, tx: number): number {
  const tH = tRel + 0.3
  w.sfx(tRel, 'briar-lash')
  const mat = new MeshStandardMaterial({ color: 0xbfeaff, emissive: col('#4ac8ff').clone(), emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88 })
  w.owned.push(mat)
  for (let i = 0; i < 12; i++) shard(w, mat, tH + i * 0.03, tx + (w.rnd() - 0.5) * 3.2, (w.rnd() - 0.5) * 2.6, 1.2 + w.rnd() * 2.0, (w.rnd() - 0.5) * 0.5)
  w.screenTint(tH, '#6ad0ff', 0.3, 1.0)
  w.flash(tH, '#d8f8ff', 0.4, 0.3)
  w.shake(tH, 0.35)
  w.stop(tH, 55)
  w.lightPulse(tH, '#7ad8ff', 220, 0.8, tx, 2.4, 2.4)
  w.ring(tH, 0.8, tx, 0.06, 0, 0.3, 5.0, '#9fe6ff', 0.9)
  w.at(tH, () => {
    w.burst(tx, 0.4, 0.3, 40, { c0: '#ffffff', c1: '#5ac8ff', speed: 4, up: 3, ttl: 0.8, s0: 0.2, s1: 0.05, grav: 4, drag: 1.2 })
    w.burst(tx, 0.3, 0.3, 24, { c0: '#d8f4ff', c1: '#9ad0e8', speed: 1.8, up: 0.8, ttl: 1.6, s0: 0.5, s1: 1.4, a0: 0.45, soft: true, flat: true, drag: 1.4 })
    w.sparks(tx, 1.0, 0.4, 30, '#bfeaff', 6)
  })
  for (const f of figs) { w.tw(tH, 0.7, (k) => { f.tint.copy(col('#8fe0ff')); f.tintAmt = 0.7 * Math.min(1, k * 2); f.glowColor.copy(col('#4ac8ff')); f.glow = 0.3 * k }, (k) => k) }
  dmgReact(w, T, figs, loss, tH + 0.35, dir, 2.0, 1.2)
  w.at(tH + 0.35, () => { w.sparks(tx, 1.0, 0.4, 36, '#e8fbff', 8); w.burst(tx, 1.0, 0.3, 30, { c0: '#ffffff', c1: '#7ad0ff', speed: 4.6, ttl: 0.6, s0: 0.22, s1: 0.04, grav: 6, drag: 1 }) })
  w.sfx(tH + 0.35, 'clash-swords')
  return tH + 0.85
}

function vineSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], loss: number, dir: number, tx: number): number {
  const tH = tRel + 0.2
  w.sfx(tRel, 'briar-lash')
  for (let i = 0; i < 9; i++) vine(w, tH + i * 0.035, 1.1, tx + (i - 4) * 0.42 + (w.rnd() - 0.5) * 0.3, 1.5 + w.rnd() * 1.6, i % 3 === 0 ? '#9be15d' : st.color)
  w.screenTint(tH, '#5fc03a', 0.2, 0.9)
  w.shake(tH, 0.3)
  w.stop(tH + 0.2, 50)
  w.lightPulse(tH, '#8fe05a', 160, 0.8, tx, 2.2, 2.4)
  w.ring(tH, 0.8, tx, 0.06, 0, 0.3, 4.6, '#7be05a', 0.9)
  w.each(tH, 0.9, (_k, d) => { for (let i = 0; i < 70 * d; i++) w.fx.glow.emit({ x: tx + (w.rnd() - 0.5) * 3.4, y: 0.1, z: (w.rnd() - 0.5) * 2.4, vx: (w.rnd() - 0.5), vy: 1.4 + w.rnd() * 1.6, ttl: 0.9, s0: 0.14, s1: 0.03, c0: col('#d8ff9a'), c1: col('#4f9a3a'), a0: 0.9, a1: 0, grav: -0.2 }) })
  w.at(tH, () => w.burst(tx, 0.2, 0.3, 30, { c0: '#7a6a3a', c1: '#4a3a22', speed: 2.6, up: 1.2, ttl: 0.9, s0: 0.3, s1: 0.7, a0: 0.5, soft: true, drag: 2.2, flat: true }))
  for (const f of figs) { w.tw(tH, 0.5, (k) => { f.tint.copy(col('#4a8a34')); f.tintAmt = 0.35 * k }, (k) => k); w.tw(tH + 0.1, 0.5, (k) => { f.squash = 1 - 0.1 * Math.sin(k * Math.PI) }, (k) => k); wobble(w, f, tH + 0.1, 0.5, 0.06) }
  dmgReact(w, T, figs, loss, tH + 0.35, dir, 1.8, 0.8)
  return tH + 0.85
}

function healSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], tgtF: Fighter, dir: number, hand: () => { x: number; y: number; z: number }, tx: number): number {
  const fl = 0.45
  const tH = tRel + fl
  w.sfx(tRel, 'mend')
  let s = { x: 0, y: 0, z: 0 }
  w.at(tRel, () => { s = hand() })
  const e = { x: tx, y: 1.4, z: 0.4 }
  w.glowFollow(tRel, fl, (k) => ({ x: lerp(s.x, e.x, smooth(k)), y: lerp(s.y, e.y, smooth(k)) + Math.sin(k * Math.PI) * 1.0, z: lerp(s.z, e.z, k) }), 1.4, st.hot, 1)
  w.each(tRel, fl, (k, d) => { for (let i = 0; i < 90 * d; i++) w.fx.glow.emit({ x: lerp(s.x, e.x, smooth(k)) + (w.rnd() - 0.5) * 0.3, y: lerp(s.y, e.y, smooth(k)) + Math.sin(k * Math.PI) + (w.rnd() - 0.5) * 0.3, z: 0.5, vy: 0.5, ttl: 0.5, s0: 0.16, s1: 0.03, c0: col(st.hot), c1: col(st.color), a0: 0.9, a1: 0 }) })
  w.tw(tH - 0.05, 1.5, (k) => { const o = k < 0.2 ? k / 0.2 : k > 0.7 ? Math.max(0, (1 - k) / 0.3) : 1; w.fx.column.set(tx, 0.2, 1.7, 7, 0.7 * o, col(st.color)) }, (k) => k)
  w.ring(tH, 1.0, tx, 0.06, 0, 0.4, 3.8, st.color, 0.9)
  w.ring(tH + 0.25, 1.0, tx, 0.06, 0, 0.3, 3.0, st.hot, 0.8)
  w.glow(tH, 1.0, tx, 1.2, 1.5, 3.0, 6.0, st.color, 0.6, 0.25)
  w.lightPulse(tH, st.color, 150, 1.4, tx, 3, 2.4)
  w.screenTint(tH, st.color, 0.18, 1.3)
  w.each(tH, 1.3, (_k, d) => { for (const f of figs) if (w.rnd() < 14 * d) { const p = f.point(0.2 + w.rnd() * 0.5); w.fx.glow.emit({ x: p.x + (w.rnd() - 0.5) * 0.5, y: p.y, z: p.z + (w.rnd() - 0.5) * 0.4, vy: 1.4 + w.rnd(), ttl: 1.0, s0: 0.12, s1: 0.03, c0: col(st.hot), c1: col(st.color), a0: 0.95, a1: 0 }) } })
  for (const f of figs) { w.tw(tH, 1.3, (k) => { f.glowColor.copy(col(st.color)); f.glow = 0.55 * Math.sin(Math.min(1, k) * Math.PI) }, (k) => k); hop(w, f, tH + 0.1 + w.rnd() * 0.1, 0.4, 0.14) }
  w.pips(tgtF === w.spec.left ? 'left' : 'right', tH + 0.2, tgtF.before, tgtF.after, 0.12)
  void dir
  return tH + 0.9
}

function rallySpell(w: World, A: SideName, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], tgtF: Fighter, dir: number, hasTarget: boolean): number {
  const tH = tRel + 0.05
  const caster = w.figsOf(A)[0] as Figure
  const cxp = caster.home.x
  w.sfx(tRel, 'rally')
  const reach = hasTarget ? Math.abs(w.cx(T) - cxp) + 2.8 : 5
  w.ring(tH, 1.0, cxp, 0.06, 0, 0.3, reach, st.color, 0.95)
  w.ring(tH + 0.12, 1.0, cxp, 0.06, 0, 0.2, reach * 0.9, st.hot, 0.75)
  w.glow(tH, 0.9, cxp, 1.4, 1.3, 2, 6, st.color, 0.4)
  w.flash(tH, st.hot, 0.18, 0.4)
  w.screenTint(tH, st.color, 0.12, 1.4)
  w.lightPulse(tH, st.color, 240, 1.2, cxp, 3, 2.4)
  w.shake(tH, 0.18)
  const wave = reach / 1.0
  void wave
  const all = [...figs, ...(hasTarget ? [] : [])]
  for (const f of all) {
    const dist = Math.abs(f.home.x - cxp)
    const tt = tH + (dist / reach) * 1.0
    hop(w, f, tt, 0.4, 0.28)
    w.tw(tt, 1.0, (k) => { f.glowColor.copy(col(st.color)); f.glow = 0.4 * Math.sin(Math.min(1, k) * Math.PI) }, (k) => k)
    w.at(tt, () => { const p = f.point(0.5); w.burst(p.x, p.y, p.z, 12, { c0: '#ffffff', c1: st.color, speed: 1.8, up: 2.4, ttl: 0.9, s0: 0.14, s1: 0.03, grav: -0.2, drag: 1.4 }) })
  }
  w.tw(tH, 1.0, (k) => { caster.glowColor.copy(col(st.color)); caster.glow = 0.3 * Math.sin(Math.min(1, k) * Math.PI) }, (k) => k)
  // banner motes flying up from the caster
  w.each(tH, 0.9, (_k, d) => { const p = caster.point(0.9); for (let i = 0; i < 80 * d; i++) w.fx.glow.emit({ x: p.x + (w.rnd() - 0.5) * 1.4, y: p.y - 0.4, z: p.z + 0.2, vy: 2.2 + w.rnd() * 1.4, vx: (w.rnd() - 0.5), ttl: 0.9, s0: 0.15, s1: 0.03, c0: col('#ffffff'), c1: col(st.color), a0: 0.95, a1: 0 }) })
  if (hasTarget) w.pips(T, tH + 0.5, tgtF.before, tgtF.after, 0.12)
  else w.pips(A, tH + 0.5, tgtF.before, tgtF.after, 0.12)
  void dir
  return tH + 1.4
}

function arcaneSpell(w: World, T: SideName, tRel: number, st: SpellStyle, figs: Figure[], loss: number, dir: number, hand: () => { x: number; y: number; z: number }, mid: () => { x: number; y: number; z: number }, tx: number): number {
  const fl = 0.45
  const tH = tRel + fl
  let s = { x: 0, y: 0, z: 0 }
  w.at(tRel, () => { s = hand() })
  const e = { x: tx - dir * 0.2, y: 1.0, z: 0.4 }
  w.glowFollow(tRel, fl, (k) => ({ x: lerp(s.x, e.x, k), y: lerp(s.y, e.y, k), z: lerp(s.z, e.z, k) }), 1.5, st.hot, 1)
  w.flash(tH, st.hot, 0.35, 0.3)
  w.shake(tH, 0.35)
  w.stop(tH, 60)
  w.ring(tH, 0.8, tx, 0.06, 0, 0.3, 4.5, st.color, 0.9)
  w.glow(tH, 0.6, tx, 1, 1.2, 1.5, 6.5, st.color, 0.9)
  w.at(tH, () => { w.burst(tx, 1, 0.3, 50, { c0: st.hot, c1: st.color, speed: 4.5, ttl: 0.7, s0: 0.4, s1: 0.06, drag: 2.2 }); w.sparks(tx, 1, 0.4, 20, st.hot, 6) })
  dmgReact(w, T, figs, loss, tH, dir, 2.6, 1.4)
  void mid
  return tH + 0.5
}

export function choreograph(w: World): void {
  if (w.spec.mode === 'clash') clashScript(w)
  else castScript(w)
  void SIDE_COLOR
}
