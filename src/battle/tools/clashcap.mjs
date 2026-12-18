// Dev helper: capture frames of a battle-scene demo at chosen scene times.
// node src/battle/tools/clashcap.mjs <kind> <WxH> <t1,t2,...> <out-prefix> [port]
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
function exe() {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch {}
  const root = path.join(process.env.LOCALAPPDATA, 'ms-playwright')
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
}
const [kind = 'blade', size = '1280x800', times = '0.3,1,1.7,2.2,3', prefix = 'e2e-out/clashcap/shot', port = '5293'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
fs.mkdirSync(path.dirname(prefix), { recursive: true })
const browser = await chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: w, height: h } })
const logs = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()) })
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await page.goto(`http://localhost:${port}/?clashdemo=${kind}&paused=1`)
await page.waitForFunction(() => window.__pw && window.__pw.clash, null, { timeout: 120000 })
await page.waitForTimeout(600)
let i = 0
for (const t of times.split(',')) {
  await page.evaluate(([k, tt]) => window.__pw.clash.freeze(window.__pw.demoSpec(k), tt), [kind, Number(t)])
  await page.screenshot({ path: `${prefix}-${i}.png` })
  console.log('shot', i, 't=', t)
  i++
}
console.log(JSON.stringify(await page.evaluate(() => window.__pw.clash.mem())))
console.log(logs.join('\n'))
await browser.close()
