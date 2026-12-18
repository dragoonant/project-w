// Campaign shell e2e: title, story, muster, battle seam, result, save/Continue (rule 22), selection (rule 24), text sweep.
import { chromium, expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { browserExecutable } from './chromePath'

const PORT = Number(process.env.PW_PORT ?? 5292)
const URL = `http://localhost:${PORT}/?anim=instant&e2e`
const OUT = path.resolve('e2e-out')
fs.mkdirSync(OUT, { recursive: true })

const PHONE = { width: 390, height: 844 }
const DESKTOP = { width: 1280, height: 800 }

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: path.join(OUT, `${name}.png`) })

async function sweep(page: Page, where: string): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText)
  expect(text, `text sweep on ${where}`).not.toMatch(/\b(undefined|NaN|null)\b/)
}

/** Click Skip then confirm, on a story scene. */
async function skipScene(page: Page): Promise<void> {
  await page.getByTestId('skip-btn').click()
  await page.getByTestId('skip-confirm').click()
}

async function toMuster(page: Page): Promise<void> {
  await page.goto(URL)
  await page.getByTestId('new-game').click()
  await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 'prologue')
  await skipScene(page)
  await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 's1-before')
  await skipScene(page)
  await expect(page.getByTestId('muster')).toBeVisible()
}

const savedEnvelope = (page: Page): Promise<{ screen: string; scene?: string; battle?: { snapshot: { turn: number } }; campaign: { stageIndex: number; gold: number } } | null> =>
  page.evaluate(() => { const t = localStorage.getItem('pw-save'); return t ? JSON.parse(t) : null })

test.describe('story script', () => {
  test('every script id in docs/SCRIPT-IDS.md has 2-5 lines, scenes have 12-20, narration is verbatim, every speaker is known', () => {
    type Line = { speaker: string; text: string; voice?: string | null }
    const story = JSON.parse(fs.readFileSync('src/data/story.json', 'utf8')) as { scenes: Record<string, { lines: Line[] }>; battle: Record<string, Line[]>; speakers: Record<string, unknown> }
    const ids = [...fs.readFileSync('docs/SCRIPT-IDS.md', 'utf8').matchAll(/^\| `(s\d-[a-z-]+)` \|/gm)].map((m) => m[1] as string)
    expect(ids.length).toBe(23)
    for (const id of ids) {
      const n = story.battle[id]?.length ?? 0
      expect(n, id).toBeGreaterThanOrEqual(2)
      expect(n, id).toBeLessThanOrEqual(5)
    }
    for (const id of ['prologue', 's1-before', 's1-after', 's2-before', 's2-after', 's3-before', 's3-after', 'epilogue']) {
      const n = story.scenes[id]?.lines.length ?? 0
      expect(n, id).toBeGreaterThanOrEqual(12)
      expect(n, id).toBeLessThanOrEqual(20)
    }
    const design = fs.readFileSync('docs/GAME-DESIGN.md', 'utf8')
    const allLines = [...Object.values(story.scenes).flatMap((sc) => sc.lines), ...Object.values(story.battle).flat()]
    for (const nar of ['prologue', 's1', 's2', 's3', 'epilogue']) {
      const want = new RegExp('`nar-' + nar + '`: "([^"]+)"').exec(design)?.[1]
      expect(allLines.find((l) => l.voice === `nar-${nar}`)?.text, nar).toBe(want)
    }
    for (const l of allLines) expect(story.speakers[l.speaker], l.speaker).toBeTruthy()
  })
})

test.describe('title and story', () => {
  test('title renders with the wordmark, menu and no stray text', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(URL)
    await expect(page.getByTestId('wordmark')).toHaveText('Project W')
    await expect(page.getByText('working title')).toBeVisible()
    await expect(page.getByTestId('new-game')).toBeVisible()
    await expect(page.getByTestId('continue')).toHaveCount(0)
    await expect(page.getByText('an original game by evilgouki')).toBeVisible()
    await shot(page, 'title-desktop')
    await sweep(page, 'title')
    await page.setViewportSize(PHONE)
    await shot(page, 'title-phone')
    await page.getByTestId('settings-btn').click()
    await expect(page.getByTestId('settings')).toBeVisible()
    await page.getByTestId('anim-fast').click()
    await page.getByTestId('settings-close').click()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pw-settings') ?? '{}').state.animSpeed)).toBe('fast')
  })

  test('new game opens the prologue; the box types, advances, keeps a backlog and skips once confirmed', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await page.goto(URL)
    await page.getByTestId('new-game').click()
    const text = page.getByTestId('dialogue-text')
    await expect(text).toContainText('In the Tessel Reach, the lanterns keep the roads')
    await page.waitForTimeout(500)
    await shot(page, 'story-desktop')
    await sweep(page, 'story')
    await page.keyboard.press('Space')
    await expect(page.getByTestId('dialogue-name')).toHaveCount(0) // second line is narration too
    await page.keyboard.press('Space')
    await expect(page.getByTestId('dialogue-name')).toHaveText('Tam')
    await page.getByTestId('backlog-btn').click()
    await expect(page.getByTestId('backlog')).toContainText('Tessel Reach')
    await page.keyboard.press('Escape')
    await page.setViewportSize(PHONE)
    await page.waitForTimeout(500)
    await shot(page, 'story-phone')
    await page.getByTestId('skip-btn').click()
    await page.getByTestId('skip-cancel').click()
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 'prologue')
    await skipScene(page)
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 's1-before')
  })
})

test.describe('muster and the battle seam', () => {
  test('muster: briefing, picker, Recommended, gold, March mounts the battle behind a loading step', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await toMuster(page)
    await expect(page.getByTestId('briefing')).toContainText('Defeat Captain Dolf Brack')
    await expect(page.getByTestId('map-preview')).toBeVisible()
    await expect(page.getByTestId('gold-left')).toHaveAttribute('data-gold', '420')
    await page.getByTestId('slot-rowan-0').click()
    await expect(page.getByTestId('picker')).toContainText('Beats')
    await page.getByTestId('pick-pike').click()
    await expect(page.getByTestId('gold-left')).not.toHaveAttribute('data-gold', '420')
    await page.getByTestId('recommended').click()
    const left = Number(await page.getByTestId('gold-left').getAttribute('data-gold'))
    expect(left).toBeGreaterThanOrEqual(0)
    expect(left).toBeLessThan(420)
    await sweep(page, 'muster')
    await shot(page, 'muster-desktop')
    await page.setViewportSize(PHONE)
    await shot(page, 'muster-phone')
    await page.getByTestId('march').click()
    await expect(page.getByTestId('muster')).toHaveCount(0)
    await expect.poll(async () => (await savedEnvelope(page))?.screen).toBe('battle')
    // The battle screen mounts after the loading step (the loading step may be too quick to see).
    await expect(page.getByTestId('loading')).toHaveCount(0, { timeout: 60_000 })
    await shot(page, 'battle-mounted')
  })

  test('a won stage reaches the result screen, then the after-story and the next stage briefing', async ({ page }) => {
    await page.setViewportSize(DESKTOP)
    await toMuster(page)
    await page.getByTestId('recommended').click()
    expect(await page.evaluate(() => (window as unknown as { __pwApp: { winStage(): boolean } }).__pwApp.winStage())).toBe(true)
    await expect(page.getByTestId('campaign-result')).toHaveAttribute('data-outcome', 'victory')
    await expect(page.getByTestId('gold-table')).toContainText('Stage reward')
    await sweep(page, 'result')
    await page.waitForTimeout(400)
    await shot(page, 'result-desktop')
    await page.setViewportSize(PHONE)
    await shot(page, 'result-phone')
    await page.getByTestId('result-continue').click()
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 's1-after')
    await expect(page.getByTestId('dialogue-text')).toContainText('The green line did not rout')
    await skipScene(page)
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 's2-before')
    await skipScene(page)
    await expect(page.getByTestId('muster')).toBeVisible()
    await expect(page.getByTestId('hero-osk')).toBeVisible() // Osk joined after stage 1
    await expect(page.getByTestId('briefing')).toContainText('Defeat Dame Sable Ulric')
    await sweep(page, 'stage 2 muster')
  })
})

test.describe('a whole stage through the real battle screen', () => {
  test('the sensible bot plays stage 1: battle result modal, then the campaign result, then the story goes on', async ({ page }) => {
    test.setTimeout(420_000)
    await page.setViewportSize(DESKTOP)
    await page.goto(URL.replace('&e2e', '') + '&bot=sensible&dialogue=skip')
    await page.getByTestId('new-game').click()
    await skipScene(page)
    await skipScene(page)
    for (let attempt = 0; attempt < 4; attempt++) {
      await page.getByTestId('recommended').click()
      await page.getByTestId('march').click()
      await expect(page.getByTestId('result')).toBeVisible({ timeout: 200_000 }) // the battle screen's own banner
      await shot(page, 'battle-result-modal')
      await page.getByTestId('result').getByRole('button', { name: 'Continue' }).click()
      await expect(page.getByTestId('campaign-result')).toBeVisible()
      if ((await page.getByTestId('campaign-result').getAttribute('data-outcome')) === 'victory') break
      await shot(page, 'result-defeat')
      await page.getByTestId('result-retry').click()
    }
    await expect(page.getByTestId('campaign-result')).toHaveAttribute('data-outcome', 'victory')
    await page.getByTestId('result-continue').click()
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 's1-after')
  })
})

test.describe('save and Continue (rule 22)', () => {
  let ctx: BrowserContext | null = null
  let dir = ''
  // A fresh profile per test; `again` reopens the same one (close, reopen).
  const open = async (again = false): Promise<Page> => {
    if (!again) dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-profile-'))
    ctx = await chromium.launchPersistentContext(dir, { viewport: DESKTOP, executablePath: browserExecutable(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    return ctx.pages()[0] ?? (await ctx.newPage())
  }
  test.afterEach(async () => { await ctx?.close(); ctx = null })

  test('play into a battle, close, reopen: Continue names it and reopens on the same turn', async () => {
    let page = await open()
    await page.goto(URL + '&dialogue=skip')
    await page.getByTestId('new-game').click()
    await skipScene(page)
    await skipScene(page)
    await page.getByTestId('recommended').click()
    await page.getByTestId('march').click()
    await expect.poll(async () => (await savedEnvelope(page))?.screen).toBe('battle')
    // Play one real turn through the battle screen: end the player phase and let the enemy answer.
    await page.waitForFunction(() => (window as unknown as { __pw?: { ready(): boolean } }).__pw?.ready(), null, { timeout: 90_000 })
    await page.evaluate(() => (window as unknown as { __pw: { dispatch(a: object): void } }).__pw.dispatch({ type: 'endPhase' }))
    await expect.poll(async () => (await savedEnvelope(page))?.battle?.snapshot.turn, { timeout: 90_000 }).toBeGreaterThanOrEqual(2)
    await page.waitForTimeout(500)
    const env = await savedEnvelope(page)
    const turn = env?.battle?.snapshot.turn ?? 0
    expect(turn).toBeGreaterThanOrEqual(2)
    await ctx?.close()
    page = await open(true)
    await page.goto(URL + '&dialogue=skip')
    await expect(page.getByTestId('continue-desc')).toContainText(`The Toll at Fennick Ford (battle, turn ${turn})`)
    await expect(page.getByTestId('continue-desc')).toContainText('gold')
    await page.getByTestId('continue').click()
    await page.waitForFunction(() => (window as unknown as { __pw?: { ready(): boolean } }).__pw?.ready(), null, { timeout: 90_000 })
    const live = await page.evaluate(() => { const st = (window as unknown as { __pw: { getState(): { turn: number; phase: string } } }).__pw.getState(); return { turn: st.turn, phase: st.phase } })
    expect(live).toEqual({ turn, phase: 'player' })
    await shot(page, 'battle-continued')
  })

  test('Continue reopens a story scene and a muster with its loadout; New game over a save asks first', async () => {
    const page = await open()
    await page.goto(URL)
    await page.getByTestId('new-game').click()
    await page.keyboard.press('Space') // finish typing line 1 (instant), then advance
    await skipScene(page)
    await skipScene(page)
    await page.getByTestId('recommended').click()
    const gold = await page.getByTestId('gold-left').getAttribute('data-gold')
    await page.reload()
    await expect(page.getByTestId('continue-desc')).toContainText('mustering')
    await page.getByTestId('continue').click()
    await expect(page.getByTestId('muster')).toBeVisible()
    await expect(page.getByTestId('gold-left')).toHaveAttribute('data-gold', gold ?? '')
    await page.getByRole('button', { name: 'Title' }).click()
    await page.getByTestId('new-game').click()
    await expect(page.getByTestId('confirm-new')).toBeVisible()
    await page.getByTestId('confirm-cancel').click()
    await expect(page.getByTestId('continue')).toBeVisible()
    await page.getByTestId('new-game').click()
    await page.getByTestId('confirm-yes').click()
    await expect(page.getByTestId('story')).toHaveAttribute('data-scene', 'prologue')
  })

  test('a corrupt save, a wrong version and missing content each say why and offer to discard', async () => {
    const page = await open()
    await page.goto(URL)
    for (const [bad, why] of [['{not json', /unreadable/], [JSON.stringify({ v: 99, campaign: { stageIndex: 0 }, screen: 'title' }), /different version/], [JSON.stringify({ v: 1, campaign: { stageIndex: 0, gold: 1, heroes: {}, cleared: [] }, screen: 'story', scene: 'nope' }), /no longer exists/]] as const) {
      await page.evaluate((t) => localStorage.setItem('pw-save', t), bad)
      await page.reload()
      await expect(page.getByTestId('bad-save')).toContainText(why)
      await expect(page.getByTestId('continue')).toHaveCount(0)
    }
    await page.getByTestId('discard-save').click()
    await expect(page.getByTestId('bad-save')).toHaveCount(0)
    expect(await savedEnvelope(page)).toBeNull()
  })

  test('finishing the campaign shows credits with To be continued, keeps a cleared record and nothing to continue', async () => {
    const page = await open()
    await page.goto(URL)
    const env = { v: 1, campaign: { stageIndex: 3, gold: 777, heroes: { rowan: { level: 4, xp: 3 }, mirelle: { level: 3, xp: 0 }, osk: { level: 3, xp: 0 } }, cleared: ['s1-fennick-ford', 's2-thornwood', 's3-harrowmere'] }, screen: 'story', scene: 'epilogue' }
    await page.evaluate((t) => localStorage.setItem('pw-save', t), JSON.stringify(env))
    await page.reload()
    await expect(page.getByTestId('continue-desc')).toContainText('story')
    await page.getByTestId('continue').click()
    await expect(page.getByTestId('dialogue-text')).toContainText('wick-bearers')
    await skipScene(page)
    await expect(page.getByTestId('tbc')).toHaveText('To be continued')
    await shot(page, 'credits')
    await sweep(page, 'credits')
    await page.getByTestId('credits-done').click()
    await expect(page.getByTestId('cleared')).toBeVisible()
    await expect(page.getByTestId('continue')).toHaveCount(0)
    expect(await savedEnvelope(page)).toBeNull()
  })

  test('refused storage shows a notice instead of failing silently', async () => {
    const page = await open()
    await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError') } })
    await page.goto(URL)
    await page.getByTestId('new-game').click()
    await skipScene(page)
    await skipScene(page)
    await page.getByRole('button', { name: 'Title' }).click()
    await expect(page.getByTestId('storage-notice')).toBeVisible()
  })
})

test.describe('rule 24: no text selection on a phone', () => {
  test('body user-select is none and a triple click on HUD text leaves the selection empty', async ({ page }) => {
    await page.setViewportSize(PHONE)
    await toMuster(page)
    expect(await page.evaluate(() => getComputedStyle(document.body).userSelect)).toBe('none')
    await page.getByTestId('briefing').locator('li').first().click({ clickCount: 3 })
    expect(await page.evaluate(() => (getSelection()?.toString() ?? ''))).toBe('')
    await page.getByTestId('muster-msg').click({ clickCount: 3 })
    expect(await page.evaluate(() => (getSelection()?.toString() ?? ''))).toBe('')
  })
})

test.describe('dialogue typing', () => {
  test('at normal speed a tap completes the typing line and the typewriter does not undo it; the next tap advances', async ({ page }) => {
    await page.goto('/?e2e')
    await page.evaluate(() => localStorage.setItem('pw-settings', JSON.stringify({ animSpeed: 'normal' })))
    await page.reload()
    await page.getByTestId('new-game').click()
    await page.getByTestId('dialogue').waitFor()
    // one evaluate: the tap lands while the line types, and the reading is taken a few frames later without retries
    const r = await page.evaluate(async () => {
      const frames = (n: number): Promise<void> => new Promise((res) => { const f = (): void => { if (--n <= 0) res(); else requestAnimationFrame(f) }; requestAnimationFrame(f) })
      const text = document.querySelector('[data-testid="dialogue-text"]') as HTMLElement
      const before = text.dataset.complete
      const t0 = performance.now()
      ;(document.querySelector('[data-testid="dialogue"]') as HTMLElement).click()
      await frames(4)
      return { before, after: text.dataset.complete, ms: performance.now() - t0, len: (text.textContent ?? "").length }
    })
    expect(r.before, 'the line must still be typing when tapped').toBe('0')
    expect(r.ms, 'frames must be quick enough for the reading to mean anything').toBeLessThan(r.len * 10)
    expect(r.after, 'a tap completes the line and it stays complete').toBe('1')
    const first = await page.getByTestId('dialogue-text').innerText()
    await page.getByTestId('dialogue').click({ position: { x: 300, y: 200 } })
    await expect(page.getByTestId('dialogue-text')).not.toHaveText(first)
  })
})
