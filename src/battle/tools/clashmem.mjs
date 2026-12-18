// Dev helper: renderer.info.memory before/after 20 demo scenes; also checks fell == delta.
// node src/battle/tools/clashmem.mjs [port]
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
function exe() {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch {}
  const root = path.join(process.env.LOCALAPPDATA, 'ms-playwright')
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
}
const port = process.argv[2] ?? '5293'
const browser = await chromium.launch({ executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.goto(`http://localhost:${port}/?clashdemo=blade&paused=1`)
await page.waitForFunction(() => window.__pw && window.__pw.clash, null, { timeout: 120000 })
await page.waitForTimeout(600)
const kinds = ['blade', 'pike', 'rider', 'bow', 'commander', 'commander-defeat', 'firebolt', 'mend', 'rallying-cry', 'briar-lash', 'lightning', 'ice', 'commander-sable', 'commander-ysolt', 'commander-brack', 'commander-mirelle', 'commander-morrow', 'commander-sergeant', 'commander-osk', 'blade']
const kinds2 = kinds.concat(kinds)
const mem = []
const bad = []
for (let i = 0; i < kinds2.length; i++) {
  const r = await page.evaluate(async (k) => {
    const c = window.__pw.clash
    await c.freeze(window.__pw.demoSpec(k), 999) // seek to the end
    return { fell: c.last?.fell ?? null, mem: c.mem() }
  }, kinds2[i])
  // freeze keeps the scene open; the last record is written on the next dispose
  mem.push(r.mem)
  console.log(i, kinds2[i], JSON.stringify(r.mem))
}
await page.evaluate(() => window.__pw.clash.skip())
await page.waitForTimeout(800)
console.log('after', JSON.stringify(await page.evaluate(() => window.__pw.clash.mem())))
await browser.close()
