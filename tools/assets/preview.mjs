// Render front / side / back preview sheets of figures through Blender (bpy in the Hunyuan 2.1 venv).
//   node tools/assets/preview.mjs <slug> [...]    -> art/work/preview/<slug>_sheet.png (front = what faces +Z)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { ROOT } from './lib/studio.mjs';
const py = path.join(os.homedir(), 'Hunyuan3D-2.1', '.venv', 'Scripts', 'python.exe');
const script = path.join(os.homedir(), 'Hunyuan3D-2', 'render_views.py');
for (const slug of process.argv.slice(2)) {
  const glb = path.join(ROOT, 'art/work/preview', `${slug}.glb`);
  const r = spawnSync(py, [script, glb], { cwd: path.join(os.homedir(), 'Hunyuan3D-2'), encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  console.log(slug, r.status, (r.stderr || '').slice(-200));
}
