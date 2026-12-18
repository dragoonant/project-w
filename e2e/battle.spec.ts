// Battle screen e2e (PW_PORT=5291, one worker, ?anim=instant): smoke per stage, a whole stage-1 battle by the sensible bot,
// rule 24 (no selection), rule 25 (a tap on a figure resolves to the tile behind it), rule 27 (the four drags), a text sweep, phone layout, screenshots.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const OUT = path.resolve('e2e-out')
fs.mkdirSync(OUT, { recursive: true })
const STAGES = ['s1-fennick-ford', 's2-thornwood', 's3-harrowmere'] as const
const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 390, height: 844 }

type Pw = {
  getState(): any
  getShown(): any
  store: { getState(): any; setState(p: any): void }
  dispatch(a: any): Promise<boolean>
  legal(): any[]
  hint(): any
  view: { cam: any; tileToScreen(x: number, y: number): { x: number; y: number } | null; unitHeadToScreen(id: string): { x: number; y: number } | null; pickTile(x: number, y: number): { x: number; y: number } | null }
  tapTile(p: { x: number; y: number }): void
  speed(v: 'normal' | 'fast' | 'instant' | null): void
  clash: { playing: boolean; count: number; last: any }
}
declare global { interface Window { __pw?: Pw } }

async function open(page: Page, stage: string, extra = ''): Promise<void> {
  await page.goto(`/?battle=${stage}&anim=instant&dialogue=skip${extra}`)
  await page.waitForFunction(() => !!window.__pw && window.__pw.store.getState().ready && !window.__pw.store.getState().presenting, null, { timeout: 120_000 })
  await page.waitForTimeout(800)
}
const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: path.join(OUT, `${name}.png`) })

async function sweep(page: Page, where: string): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText)
  expect(text, `text sweep on ${where}`).not.toMatch(/\b(undefined|NaN|null)\b/)
}

/** Screen point of a tile centre. */
async function screenOf(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  const p = await page.evaluate(([tx, ty]) => window.__pw!.view.tileToScreen(tx as number, ty as number), [x, y])
  expect(p).not.toBeNull()
  return p as { x: number; y: number }
}
async function clickTile(page: Page, x: number, y: number): Promise<void> {
  const p = await screenOf(page, x, y)
  await page.mouse.move(p.x, p.y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(150)
}
async function idle(page: Page): Promise<void> {
  await page.waitForFunction(() => !window.__pw!.store.getState().presenting, null, { timeout: 120_000 })
}

for (const stage of STAGES) {
  test(`smoke ${stage}: board renders, select, move, attack with preview`, async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, stage)
    await expect(page.locator('canvas')).toHaveCount(2) // board + the persistent battle-scene canvas
    await shot(page, `${stage}-full`)
    await sweep(page, `${stage} start`)

    // select the first ready player unit by tapping its tile
    const first = await page.evaluate(() => { const s = window.__pw!.getShown(); const u = s.units.find((q: any) => q.side === 'player' && q.kind === 'commander'); return { id: u.id, x: u.x, y: u.y } })
    await clickTile(page, first.x, first.y)
    expect(await page.evaluate(() => window.__pw!.store.getState().selected)).toBe(first.id)
    await expect(page.locator('.bt-card')).toBeVisible()
    await sweep(page, `${stage} unit selected`)
    await shot(page, `${stage}-selected`)

    // move: tap a reachable tile
    const mv = await page.evaluate((id) => (window.__pw!.legal().find((a: any) => a.type === 'move' && a.unitId === id) ?? null), first.id)
    expect(mv, 'the commander has a legal move').not.toBeNull()
    await clickTile(page, mv.to.x, mv.to.y)
    await idle(page)
    const moved = await page.evaluate((id) => { const u = window.__pw!.getState().units.find((q: any) => q.id === id); return { x: u.x, y: u.y, moved: u.moved } }, first.id)
    expect(moved).toEqual({ x: mv.to.x, y: mv.to.y, moved: true })

    // let the bot hint play until a player unit has an attack, then attack through the UI
    let target: { unitId: string; targetId: string; ux: number; uy: number; tx: number; ty: number } | null = null
    for (let i = 0; i < 400 && !target; i++) {
      target = await page.evaluate(() => {
        const pw = window.__pw!
        const st = pw.getState()
        if (st.result || st.phase !== 'player') return null
        const a = pw.legal().find((q: any) => q.type === 'attack')
        if (!a) return null
        const u = st.units.find((q: any) => q.id === a.unitId); const t = st.units.find((q: any) => q.id === a.targetId)
        return { unitId: a.unitId, targetId: a.targetId, ux: u.x, uy: u.y, tx: t.x, ty: t.y }
      })
      if (!target) {
        const hint = await page.evaluate(() => window.__pw!.hint())
        await page.evaluate((a) => window.__pw!.dispatch(a), hint.type === 'attack' ? { type: 'wait', unitId: hint.unitId } : hint)
        if ((await page.evaluate(() => !!window.__pw!.getState().result))) break
      }
    }
    expect(target, 'some player unit eventually has an attack').not.toBeNull()
    const t = target!
    await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
    await clickTile(page, t.ux, t.uy)
    await clickTile(page, t.tx, t.ty)
    await expect(page.getByTestId('clash-preview')).toBeVisible()
    await sweep(page, `${stage} clash preview`)
    await shot(page, `${stage}-preview`)
    const before = await page.evaluate((id) => window.__pw!.getState().units.find((q: any) => q.id === id)?.strength ?? 0, t.targetId)
    await clickTile(page, t.tx, t.ty) // second tap confirms
    await idle(page)
    const logHasAttack = await page.evaluate(() => window.__pw!.getState().log.some((a: any) => a.type === 'attack'))
    expect(logHasAttack).toBe(true)
    const after = await page.evaluate((id) => window.__pw!.getState().units.find((q: any) => q.id === id)?.strength ?? 0, t.targetId)
    expect(after).toBeLessThanOrEqual(before)
    await sweep(page, `${stage} after attack`)
    expect(errors).toEqual([])
  })
}

test('whole stage 1 by the sensible bot finishes with a result banner', async ({ page }) => {
  test.setTimeout(540_000)
  await page.setViewportSize(DESKTOP)
  await open(page, 's1-fennick-ford', '&bot=sensible')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.waitForFunction(() => !!window.__pw!.getState().result, null, { timeout: 500_000 })
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 })
  await sweep(page, 'stage 1 result')
  expect(errors).toEqual([])
  await shot(page, 'result')
})

test('autosave and resume: a reopened battle continues from the snapshot', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await open(page, 's1-fennick-ford')
  for (let i = 0; i < 3; i++) await page.evaluate(() => window.__pw!.dispatch(window.__pw!.hint()))
  const before = await page.evaluate(() => { const s = window.__pw!.getState(); return { log: s.log.length, turn: s.turn, phase: s.phase, units: s.units.map((u: any) => [u.id, u.x, u.y, u.strength]) } })
  expect(before.log).toBeGreaterThan(0)
  await page.goto('/?battle=s1-fennick-ford&anim=instant&dialogue=skip&resume=1')
  await page.waitForFunction(() => !!window.__pw && window.__pw.store.getState().ready && !window.__pw.store.getState().presenting, null, { timeout: 120_000 })
  const after = await page.evaluate(() => { const s = window.__pw!.getState(); return { log: s.log.length, turn: s.turn, phase: s.phase, units: s.units.map((u: any) => [u.id, u.x, u.y, u.strength]) } })
  expect(after).toEqual(before)
  await sweep(page, 'after resume')
  // and it is playable: the next hint is accepted
  expect(await page.evaluate(() => window.__pw!.dispatch(window.__pw!.hint()))).toBe(true)
})

test('rule 24: nothing selects at phone size', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await open(page, 's1-fennick-ford')
  expect(await page.evaluate(() => getComputedStyle(document.body).userSelect)).toBe('none')
  await page.getByText('Turn 1', { exact: false }).first().click({ clickCount: 3 })
  expect(await page.evaluate(() => String(getSelection()))).toBe('')
})

test('rule 25: a tap on a figure resolves to the tile behind it', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await open(page, 's1-fennick-ford')
  await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
  const own = await page.evaluate(() => { const u = window.__pw!.getShown().units.find((q: any) => q.id === 'rowan'); return { x: u.x, y: u.y } })
  const head = await page.evaluate(() => window.__pw!.view.unitHeadToScreen('rowan'))
  expect(head).not.toBeNull()
  const behind = await page.evaluate((h) => window.__pw!.view.pickTile(h!.x, h!.y), head)
  expect(behind).not.toBeNull()
  // the head is drawn over a tile that is not the figure's own: that tile must answer the tap
  expect(behind).not.toEqual(own)
  await page.mouse.move(head!.x, head!.y, { steps: 4 })
  await page.mouse.down(); await page.mouse.up()
  await page.waitForTimeout(200)
  const hover = await page.evaluate(() => window.__pw!.store.getState().hover)
  expect(hover).toEqual(behind)
  expect(await page.evaluate(() => window.__pw!.store.getState().selected)).not.toBe('rowan')
})

test('rule 27: wheel zooms to the cursor, right-drag rotates and tilts, middle-drag pans, left-drag pans until a middle press', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: DESKTOP })
  const page = await ctx.newPage()
  await open(page, 's1-fennick-ford')
  await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
  const view = (): Promise<{ tx: number; tz: number; az: number; theta: number; dist: number }> => page.evaluate(() => ({ ...window.__pw!.view.cam.view }))
  const base = await view()
  // wheel zoom towards the cursor keeps the table point under it
  const cx = 800, cy = 420
  await page.mouse.move(cx, cy)
  const g0 = await page.evaluate(([x, y]) => { const g = window.__pw!.view.cam.ground(x, y); return { x: g.x, z: g.z } }, [cx, cy])
  await page.mouse.wheel(0, -500)
  await page.waitForTimeout(300)
  const z1 = await view()
  expect(z1.dist).toBeLessThan(base.dist)
  const g1 = await page.evaluate(([x, y]) => { const g = window.__pw!.view.cam.ground(x, y); return { x: g.x, z: g.z } }, [cx, cy])
  expect(Math.hypot(g1.x - g0.x, g1.z - g0.z)).toBeLessThan(0.35)
  // right-drag rotates and tilts
  await page.mouse.move(600, 400)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(700, 440, { steps: 12 })
  await page.mouse.up({ button: 'right' })
  const r = await view()
  expect(r.az).not.toBeCloseTo(z1.az, 2)
  expect(r.theta).not.toBeCloseTo(z1.theta, 2)
  // left-drag pans on a fresh profile
  await page.mouse.move(600, 400)
  await page.mouse.down()
  await page.mouse.move(520, 380, { steps: 12 })
  await page.mouse.up()
  const l = await view()
  expect(Math.hypot(l.tx - r.tx, l.tz - r.tz)).toBeGreaterThan(0.2)
  expect(await page.evaluate(() => window.__pw!.store.getState().selected)).toBeNull()
  // middle-drag pans
  await page.mouse.move(600, 400)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(680, 430, { steps: 12 })
  await page.mouse.up({ button: 'middle' })
  const m = await view()
  expect(Math.hypot(m.tx - l.tx, m.tz - l.tz)).toBeGreaterThan(0.2)
  // after a middle press the left button only picks
  await page.mouse.move(600, 400)
  await page.mouse.down()
  await page.mouse.move(540, 380, { steps: 12 })
  await page.mouse.up()
  const l2 = await view()
  expect(Math.hypot(l2.tx - m.tx, l2.tz - m.tz)).toBeLessThan(0.01)
  await ctx.close()
})

test('phone layout: large targets, panels leave the board centre free', async ({ page }) => {
  await page.setViewportSize(PHONE)
  await open(page, 's1-fennick-ford')
  await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
  const first = await page.evaluate(() => { const u = window.__pw!.getShown().units.find((q: any) => q.id === 'rowan'); return { x: u.x, y: u.y } })
  await clickTile(page, first.x, first.y)
  await sweep(page, 'phone selected')
  await shot(page, 'phone-selected')
  const small = await page.evaluate(() => [...document.querySelectorAll('.bt-hud button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent, h: r.height, w: r.width } }).filter((b) => b.h < 36))
  expect(small).toEqual([])
  const centreCovered = await page.evaluate(() => {
    const cx = innerWidth / 2, cy = innerHeight * 0.45
    return [...document.querySelectorAll('.bt-hud .bt-panel, .bt-hud .bt-bar')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && cx > r.left && cx < r.right && cy > r.top && cy < r.bottom })
  })
  expect(centreCovered).toBe(false)
  await shot(page, 'phone-full')
})

test('screenshots: full board and close-up for each stage', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  for (const [i, stage] of STAGES.entries()) {
    await open(page, stage)
    await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
    await shot(page, `board-s${i + 1}-full`)
    const u = await page.evaluate(() => { const s = window.__pw!.getShown(); const c = s.units.find((q: any) => q.id === 'rowan'); return { x: c.x, y: c.y, w: s.map.w, h: s.map.h } })
    await page.evaluate(({ x, y, w, h }) => window.__pw!.view.cam.setView({ tx: x - (w - 1) / 2, tz: y - (h - 1) / 2, dist: 5.4, theta: 0.95, az: 0.3 }), u)
    await page.waitForTimeout(500)
    await shot(page, `board-s${i + 1}-close`)
  }
})

test('story dialogue over the battle advances on a tap anywhere (not only Space or Skip)', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await page.goto('/?battle=s1-fennick-ford&anim=instant')
  const overlay = page.getByTestId('dialogue-overlay')
  await overlay.waitFor({ timeout: 120_000 })
  await expect(overlay).toContainText('1/')
  await page.waitForTimeout(500)
  // the upper middle of the screen is the dimmed backdrop over the board, away from the box and its buttons
  const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('[data-testid="dialogue-overlay"]') }, [DESKTOP.width / 2, DESKTOP.height / 3])
  expect(hit, 'the dialogue layer must be what a tap on the backdrop hits').toBe(true)
  await page.mouse.click(DESKTOP.width / 2, DESKTOP.height / 3)
  await expect(overlay).toContainText('2/')
})

// ---- battle scenes (cut-away clash scene) ----
async function attackStage(page: Page, mode: 'normal' | 'instant', extra = ''): Promise<{ target: string; before: number }> {
  await open(page, 's1-fennick-ford', extra)
  await page.evaluate(() => window.__pw!.store.setState({ coach: -1 }))
  const a = await page.evaluate(() => {
    const pw = window.__pw!
    const act = pw.legal().find((q: any) => q.type === 'attack')
    if (!act) return null
    const t = pw.getState().units.find((u: any) => u.id === act.targetId)
    return { act, target: act.targetId as string, before: t.strength as number }
  })
  if (!a) {
    // advance until an attack is available
    for (let i = 0; i < 6; i++) {
      const has = await page.evaluate(() => !!window.__pw!.legal().find((q: any) => q.type === 'attack'))
      if (has) break
      await page.evaluate(() => window.__pw!.dispatch(window.__pw!.hint()))
    }
  }
  const b = await page.evaluate(() => {
    const pw = window.__pw!
    const act = pw.legal().find((q: any) => q.type === 'attack')
    const t = pw.getState().units.find((u: any) => u.id === act.targetId)
    return { target: act.targetId as string, before: t.strength as number }
  })
  if (mode === 'normal') await page.evaluate(() => window.__pw!.speed('normal'))
  return b
}
const fireAttack = (page: Page): Promise<void> => page.evaluate(() => { const pw = window.__pw!; void pw.dispatch(pw.legal().find((q: any) => q.type === 'attack')) })

test.describe('battle scenes', () => {
  test.setTimeout(240_000)
  test('normal speed: scene appears, ends, state moved on with the event losses', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    const t = await attackStage(page, 'normal')
    await fireAttack(page)
    await expect(page.getByTestId('clash-scene')).toBeVisible({ timeout: 60_000 })
    expect(await page.evaluate(() => window.__pw!.clash.playing)).toBe(true)
    await expect(page.getByTestId('clash-scene')).toBeHidden({ timeout: 120_000 })
    await page.waitForFunction(() => !window.__pw!.store.getState().presenting, null, { timeout: 120_000 })
    const r = await page.evaluate((id) => ({ s: window.__pw!.getState().units.find((u: any) => u.id === id)?.strength ?? 0, last: window.__pw!.clash.last, count: window.__pw!.clash.count }), t.target)
    expect(r.count).toBeGreaterThan(0)
    expect(r.s).toBeLessThanOrEqual(t.before)
    expect(t.before - r.s).toBe(r.last.delta.right)
    expect(r.last.fell.right).toBe(r.last.delta.right)
    expect(r.last.fell.left).toBe(r.last.delta.left)
  })
  test('a tap skips the scene', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    const t = await attackStage(page, 'normal')
    await fireAttack(page)
    await expect(page.getByTestId('clash-scene')).toBeVisible({ timeout: 60_000 })
    await page.mouse.click(640, 400)
    await expect(page.getByTestId('clash-scene')).toBeHidden({ timeout: 20_000 })
    await page.waitForFunction(() => !window.__pw!.store.getState().presenting, null, { timeout: 120_000 })
    const s = await page.evaluate((id) => window.__pw!.getState().units.find((u: any) => u.id === id)?.strength ?? 0, t.target)
    expect(s).toBeLessThanOrEqual(t.before)
  })
  test('no scene with ?anim=instant', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await attackStage(page, 'instant')
    await fireAttack(page)
    await page.waitForTimeout(1500)
    expect(await page.getByTestId('clash-scene').count()).toBe(0)
    expect(await page.evaluate(() => window.__pw!.clash.count)).toBe(0)
  })
  test('no scene with Battle scenes Off', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.addInitScript(() => localStorage.setItem('pw-settings', JSON.stringify({ state: { animSpeed: 'normal', battleScenes: false }, version: 0 })))
    await attackStage(page, 'normal')
    await fireAttack(page)
    await page.waitForFunction(() => !window.__pw!.store.getState().presenting, null, { timeout: 120_000 })
    expect(await page.getByTestId('clash-scene').count()).toBe(0)
    expect(await page.evaluate(() => window.__pw!.clash.count)).toBe(0)
  })
})
