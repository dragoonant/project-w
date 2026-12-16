import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
function exe() {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch {}
  const root = path.join(process.env.LOCALAPPDATA, 'ms-playwright')
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
}
const [w = '390', h = '844', stage = 's1-fennick-ford', out = 'e2e-out/dbg.png'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +w, height: +h } })
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.goto(`http://localhost:5291/?battle=${stage}&anim=instant&dialogue=skip`)
await page.waitForFunction(() => window.__pw && window.__pw.store.getState().ready && !window.__pw.store.getState().presenting, null, { timeout: 90000 })
await page.waitForTimeout(1500)
console.log(JSON.stringify(await page.evaluate(() => window.__pw.view.stats())))
await page.screenshot({ path: out })
await browser.close()
