// Every rule id in docs/spec/10-rules.md must appear in at least one test name (tests are named by rule id).
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '..', '..')

function idsInSpec(file: string): string[] {
  const text = readFileSync(join(root, 'docs/spec', file), 'utf8')
  const ids = new Set<string>()
  for (const m of text.matchAll(/^- \*\*([A-Z]+-\d+)\b/gm)) ids.add(m[1] as string)
  return [...ids]
}

function testNames(): string {
  let names = ''
  for (const d of ['tests/engine', 'tests/data', 'tests/campaign', 'tests/ai']) {
    for (const f of readdirSync(join(root, d)).filter((x) => x.endsWith('.test.ts') && x !== 'coverage.test.ts')) {
      const src = readFileSync(join(root, d, f), 'utf8')
      for (const m of src.matchAll(/\bit\(\s*(['"`])([\s\S]*?)\1\s*,/g)) names += `${m[2]}\n`
    }
  }
  return names
}

describe('tests are named by rule id', () => {
  it('ARCH-1 every rule id in the spec appears in at least one test name', () => {
    const ids = idsInSpec('10-rules.md')
    expect(ids.length).toBeGreaterThan(50)
    const names = testNames()
    const missing = ids.filter((id) => !new RegExp(`(^|[^A-Z0-9-])${id}(?![0-9])`).test(names))
    expect(missing).toEqual([])
  })
})
