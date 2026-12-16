// Playwright config for e2e/battle.spec.ts:  PW_PORT=5291 npx playwright test -c e2e/battle.config.ts
import { defineConfig } from '@playwright/test'
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const port = Number(process.env.PW_PORT ?? 5291)

function exe(): string | undefined {
  try { if (fs.existsSync(chromium.executablePath())) return undefined } catch { /* fall through */ }
  const root = path.join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
  if (!fs.existsSync(root)) return undefined
  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('chromium_headless_shell-')).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
  for (const d of dirs) { const e = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'); if (fs.existsSync(e)) return e }
  return undefined
}

export default defineConfig({
  testDir: '.',
  testMatch: 'battle.spec.ts',
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  outputDir: '../test-results/battle',
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: exe(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: `npx vite --port ${port} --strictPort`, port, reuseExistingServer: true, timeout: 60_000, cwd: '..' },
})
