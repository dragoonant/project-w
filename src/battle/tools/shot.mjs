// Dev helper: node src/battle/tools/shot.mjs <stage> <out.png> [width height] [js-to-eval]
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
function exe() {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch {}
  const root = path.join(process.env.LOCALAPPDATA, 'ms-playwright')
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
}
const [stage, out, w = '1280', h = '800', script] = process.argv.slice(2)
const port = process.env.PW_PORT ?? '5291'
const browser = await chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +w, height: +h } })
const logs = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()) })
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message))
await page.goto(`http://localhost:${port}/?battle=${stage}&anim=instant&dialogue=skip`)
try { await page.waitForFunction(() => window.__pw && window.__pw.ready && window.__pw.ready(), null, { timeout: 60000 }) } catch (e) { logs.push('TIMEOUT waiting for ready') }
await page.waitForTimeout(1500)
if (script) { await page.evaluate(script); await page.waitForTimeout(1500) }
await page.screenshot({ path: out })
console.log(logs.slice(0, 15).join('\n'))
await browser.close()
