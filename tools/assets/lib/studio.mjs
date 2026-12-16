// Shared helpers for the local AI studios (Flux 7880, Hunyuan 7860, Audio 7890). Plain Node, no dependencies.
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '../../..');
export const PORTS = { flux: 7880, hunyuan: 7860, audio: 7890 };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const api = (studio) => `http://127.0.0.1:${PORTS[studio]}`;

export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) o[k] = true;
      else { o[k] = next; i++; }
    } else o._.push(a);
  }
  return o;
}

export async function post(studio, route, body) {
  const r = await fetch(api(studio) + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const text = await r.text();
  try { return JSON.parse(text); } catch { return { error: text.slice(0, 300) }; }
}

export async function getJson(studio, route) {
  const r = await fetch(api(studio) + route);
  return r.json();
}

export const DONE = ['done', 'completed'];
export const FAILED = ['failed', 'cancelled', 'error'];

/** Poll a job until it finishes. Returns the final job object. */
export async function waitJob(studio, id, { every = 3000, timeoutMs = 25 * 60 * 1000, stopOn = [] } = {}) {
  const t0 = Date.now();
  for (;;) {
    await sleep(every);
    const j = await getJson(studio, `/api/jobs/${id}`);
    if (DONE.includes(j.status) || FAILED.includes(j.status) || stopOn.includes(j.status)) return j;
    if (Date.now() - t0 > timeoutMs) return { ...j, status: 'timeout' };
  }
}

/** Refuse to queue behind another GPU job: every studio shares one GPU. */
export async function assertIdle() {
  for (const s of ['flux', 'audio']) {
    try {
      const st = await (await fetch(api(s) + '/api/status')).json();
      const busy = (st.running ?? 0) + (st.queued ?? 0);
      if (busy) throw new Error(`${s} studio busy: ${JSON.stringify(st)}`);
    } catch (e) { if (String(e.message).includes('busy')) throw e; }
  }
}

export const dataUrl = (file) => {
  const ext = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg');
  return `data:image/${ext};base64,` + fs.readFileSync(file).toString('base64');
};

export function appendLog(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...obj }) + '\n');
}
