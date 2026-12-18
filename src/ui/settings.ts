// Player settings, persisted under 'pw-settings'.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type AnimSpeed = 'normal' | 'fast' | 'instant'

export interface Settings {
  animSpeed: AnimSpeed
  /** cut away to the battle scene on every clash and spell */
  battleScenes: boolean
  musicVol: number
  sfxVol: number
  voiceVol: number
  setAnimSpeed(v: AnimSpeed): void
  setBattleScenes(v: boolean): void
  setMusicVol(v: number): void
  setSfxVol(v: number): void
  setVoiceVol(v: number): void
}

// Refused or full storage must never break the game.
const safeStorage = {
  getItem: (k: string): string | null => { try { return window.localStorage.getItem(k) } catch { return null } },
  setItem: (k: string, v: string): void => { try { window.localStorage.setItem(k, v) } catch { /* ignore */ } },
  removeItem: (k: string): void => { try { window.localStorage.removeItem(k) } catch { /* ignore */ } },
}

const clamp = (v: number): number => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      animSpeed: 'normal',
      battleScenes: true,
      musicVol: 0.7,
      sfxVol: 0.8,
      voiceVol: 1,
      setAnimSpeed: (animSpeed) => set({ animSpeed }),
      setBattleScenes: (battleScenes) => set({ battleScenes }),
      setMusicVol: (v) => set({ musicVol: clamp(v) }),
      setSfxVol: (v) => set({ sfxVol: clamp(v) }),
      setVoiceVol: (v) => set({ voiceVol: clamp(v) }),
    }),
    {
      name: 'pw-settings',
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ animSpeed: s.animSpeed, battleScenes: s.battleScenes, musicVol: s.musicVol, sfxVol: s.sfxVol, voiceVol: s.voiceVol }),
    },
  ),
)
