// Dev helper: play to the first player attack at normal speed and capture frames during the clash. node src/battle/tools/clash.mjs <stage> <prefix>
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
function exe() {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch {}
  const root = path.join(process.env.LOCALAPPDATA, 'ms-playwright')
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
}
const [stage = 's1-fennick-ford', prefix = 'e2e-out/clash', speed = 'normal'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const logs = []
page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()) })
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await page.goto(`http://localhost:5291/?battle=${stage}&anim=instant&dialogue=skip`)
await page.waitForFunction(() => window.__pw && window.__pw.store.getState().ready && !window.__pw.store.getState().presenting, null, { timeout: 90000 })
await page.evaluate(() => window.__pw.store.setState({ coach: -1 }))
let att = null
for (let i = 0; i < 300 && !att; i++) {
  att = await page.evaluate(() => { const a = window.__pw.legal().find((q) => q.type === 'attack'); return a ?? null })
  if (!att) { const h = await page.evaluate(() => window.__pw.hint()); await page.evaluate((a) => window.__pw.dispatch(a), h) }
}
console.log('attack', JSON.stringify(att))
await page.evaluate(() => { window.__pw.speed('normal'); window.__pw.slow(5) })
const act = await page.evaluate(() => { const st = window.__pw.getState(); const a = window.__pw.legal().find((q) => q.type === 'attack'); return a })
// select via the engine's own pending path: dispatch directly (the clash plays at normal speed)
page.evaluate((a) => { window.__pw.dispatch(a) }, act)
for (let i = 0; i < 14; i++) { await page.waitForTimeout(900); await page.screenshot({ path: `${prefix}-${String(i).padStart(2, '0')}.png` }) }
console.log(logs.join('\n'))
await browser.close()
