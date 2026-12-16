// Writes tools/out/artifact/assets/manifest.json: the built manifest with each model pointed at its uploaded
// Artifact asset (/_blob/<id>), because an Artifact does not serve .glb as a page file. Run after `npm run build`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const m = JSON.parse(readFileSync('dist/assets/manifest.json', 'utf8'))
const blobs = JSON.parse(readFileSync('tools/artifact/blobs.json', 'utf8'))
for (const slug of Object.keys(m.models)) {
  if (!blobs[slug]) throw new Error(`no uploaded asset for model ${slug}`)
  m.models[slug].file = `/_blob/${blobs[slug]}`
}
mkdirSync('tools/out/artifact/assets', { recursive: true })
writeFileSync('tools/out/artifact/assets/manifest.json', JSON.stringify(m, null, 2))
console.log('models:', Object.keys(m.models).length)
