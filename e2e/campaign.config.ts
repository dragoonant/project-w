// Playwright config for e2e/campaign.spec.ts:  npx playwright test -c e2e/campaign.config.ts   (PW_PORT=5292)
import { defineConfig } from '@playwright/test'
import { browserExecutable } from './chromePath'

const port = Number(process.env.PW_PORT ?? 5292)

export default defineConfig({
  testDir: '.',
  testMatch: 'campaign.spec.ts',
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  outputDir: '../test-results/campaign',
  use: {
    baseURL: `http://localhost:${port}`,
    launchOptions: { executablePath: browserExecutable(), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: `npx vite --port ${port} --strictPort --bypass-lock`, port, reuseExistingServer: true, timeout: 60_000, cwd: '..' },
})
