// Web Audio manager: music with crossfade and looping, one voice line at a time (ducking the music), pooled SFX.
// Files come from the manifest; a missing id is a silent no-op (logged once). The context unlocks on the first
// pointerup / touchend / click and the listeners stay for the session (iOS resumes a context only from those).
import { assetUrl, getManifest } from '../assets/manifest'
import type { AudioEntry } from '../assets/manifest'
import { useSettings } from '../ui/settings'

type Kind = 'music' | 'sfx' | 'voice'

let ctx: AudioContext | null = null
let musicBus: GainNode | null = null   // user music volume
let duckBus: GainNode | null = null    // ducking under voice
let sfxBus: GainNode | null = null
let voiceBus: GainNode | null = null

const buffers = new Map<string, Promise<AudioBuffer | null>>()
const warned = new Set<string>()
const lastSfx = new Map<string, number>()
let listening = false
let unlocked = false

interface Playing { id: string; src: AudioBufferSourceNode; gain: GainNode }
let currentMusic: Playing | null = null
let wantedMusic: { id: string | null; fadeMs: number } = { id: null, fadeMs: 800 }
let musicToken = 0
let voiceNow: { src: AudioBufferSourceNode; done: () => void } | null = null
let voiceToken = 0

function warnOnce(key: string, msg: string): void {
  if (warned.has(key)) return
  warned.add(key)
  console.info(`[audio] ${msg}`)
}

function ensureContext(): AudioContext | null {
  if (ctx) return ctx
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try { ctx = new Ctor() } catch { return null }
  duckBus = ctx.createGain()
  musicBus = ctx.createGain()
  sfxBus = ctx.createGain()
  voiceBus = ctx.createGain()
  musicBus.connect(duckBus)
  duckBus.connect(ctx.destination)
  sfxBus.connect(ctx.destination)
  voiceBus.connect(ctx.destination)
  applyVolumes()
  return ctx
}

function applyVolumes(): void {
  const s = useSettings.getState()
  if (musicBus) musicBus.gain.value = s.musicVol
  if (sfxBus) sfxBus.gain.value = s.sfxVol
  if (voiceBus) voiceBus.gain.value = s.voiceVol
}
useSettings.subscribe(applyVolumes)

function entry(kind: Kind, id: string): AudioEntry | null {
  const e = getManifest()[kind][id]
  if (!e || !e.file) { warnOnce(`${kind}:${id}`, `no ${kind} "${id}" in the manifest (silent)`); return null }
  return e
}

function load(kind: Kind, id: string): Promise<AudioBuffer | null> {
  const key = `${kind}:${id}`
  const hit = buffers.get(key)
  if (hit) return hit
  const e = entry(kind, id)
  const c = ensureContext()
  if (!e || !c) return Promise.resolve(null)
  const p = fetch(assetUrl(e.file))
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer() })
    .then((data) => c.decodeAudioData(data))
    .catch((err: unknown) => { warnOnce(key + ':load', `could not load ${key}: ${String(err)}`); buffers.delete(key); return null })
  buffers.set(key, p)
  return p
}

function unlockNow(): void {
  const c = ensureContext()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => undefined)
  if (!unlocked) {
    unlocked = true
    try {
      const b = c.createBuffer(1, 1, 22050)
      const s = c.createBufferSource()
      s.buffer = b
      s.connect(c.destination)
      s.start(0)
    } catch { /* ignore */ }
    // Start whatever music was asked for before the first gesture.
    if (wantedMusic.id) startMusic(wantedMusic.id, wantedMusic.fadeMs)
  }
}

function installListeners(): void {
  if (listening || typeof document === 'undefined') return
  listening = true
  for (const ev of ['pointerup', 'touchend', 'click'] as const) document.addEventListener(ev, unlockNow, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return
    if (document.hidden) void ctx.suspend().catch(() => undefined)
    else if (unlocked) void ctx.resume().catch(() => undefined)
  })
}
installListeners()

function stopMusicNode(p: Playing, fadeMs: number): void {
  if (!ctx) return
  const t = ctx.currentTime
  const d = Math.max(0.02, fadeMs / 1000)
  p.gain.gain.cancelScheduledValues(t)
  p.gain.gain.setValueAtTime(p.gain.gain.value, t)
  p.gain.gain.linearRampToValueAtTime(0, t + d)
  try { p.src.stop(t + d + 0.05) } catch { /* already stopped */ }
}

function startMusic(id: string, fadeMs: number): void {
  const token = ++musicToken
  void load('music', id).then((buf) => {
    if (!buf || token !== musicToken || !ctx || !musicBus || ctx.state === 'closed') return
    const g = getManifest().music[id]?.gain ?? 1
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const gain = ctx.createGain()
    const t = ctx.currentTime
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(g, t + Math.max(0.02, fadeMs / 1000))
    src.connect(gain)
    gain.connect(musicBus)
    src.start(0)
    if (currentMusic) stopMusicNode(currentMusic, fadeMs)
    currentMusic = { id, src, gain }
  })
}

function setDuck(on: boolean): void {
  if (!ctx || !duckBus) return
  const t = ctx.currentTime
  duckBus.gain.cancelScheduledValues(t)
  duckBus.gain.setValueAtTime(duckBus.gain.value, t)
  duckBus.gain.linearRampToValueAtTime(on ? 0.3 : 1, t + 0.25)
}

export const audio = {
  /** Call from any user gesture (the listeners installed above already do). */
  unlock(): void { unlockNow() },

  music(id: string | null, opts?: { fadeMs?: number }): void {
    const fadeMs = opts?.fadeMs ?? 900
    const same = id === wantedMusic.id
    wantedMusic = { id, fadeMs }
    if (same && (id === null || currentMusic?.id === id || !unlocked)) return
    if (id === null || !getManifest().music[id]) {
      if (id !== null) warnOnce(`music:${id}`, `no music "${id}" in the manifest (silent)`)
      musicToken++
      if (currentMusic) { stopMusicNode(currentMusic, fadeMs); currentMusic = null }
      return
    }
    if (unlocked) startMusic(id, fadeMs)
  },

  sfx(id: string, opts?: { gain?: number; rate?: number }): void {
    if (!unlocked || !ctx || !sfxBus) { if (!getManifest().sfx[id]) warnOnce(`sfx:${id}`, `no sfx "${id}" in the manifest (silent)`); return }
    const now = performance.now()
    if (now - (lastSfx.get(id) ?? -1e9) < 30) return
    lastSfx.set(id, now)
    void load('sfx', id).then((buf) => {
      if (!buf || !ctx || !sfxBus) return
      const src = ctx.createBufferSource()
      src.buffer = buf
      if (opts?.rate) src.playbackRate.value = opts.rate
      const g = ctx.createGain()
      g.gain.value = (opts?.gain ?? 1) * (getManifest().sfx[id]?.gain ?? 1)
      src.connect(g)
      g.connect(sfxBus)
      src.start(0)
    })
  },

  /** Plays one voice line at a time; resolves when it ends (or at once when silent). */
  voice(id: string): Promise<void> {
    audio.stopVoice()
    if (!unlocked || !ctx || !voiceBus) { if (!getManifest().voice[id]) warnOnce(`voice:${id}`, `no voice "${id}" in the manifest (silent)`); return Promise.resolve() }
    const token = ++voiceToken
    return load('voice', id).then((buf) => new Promise<void>((resolve) => {
      if (!buf || !ctx || !voiceBus || token !== voiceToken) { resolve(); return }
      const src = ctx.createBufferSource()
      src.buffer = buf
      const g = ctx.createGain()
      g.gain.value = getManifest().voice[id]?.gain ?? 1
      src.connect(g)
      g.connect(voiceBus)
      let finished = false
      const done = (): void => {
        if (finished) return
        finished = true
        if (voiceNow?.src === src) { voiceNow = null; setDuck(false) }
        resolve()
      }
      src.onended = done
      voiceNow = { src, done }
      setDuck(true)
      src.start(0)
    }))
  },

  stopVoice(): void {
    voiceToken++
    const v = voiceNow
    if (!v) return
    voiceNow = null
    try { v.src.stop() } catch { /* ended */ }
    v.done()
    setDuck(false)
  },
}
