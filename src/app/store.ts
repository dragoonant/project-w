// One screen state machine in one zustand store. The campaign state itself only ever comes from src/campaign functions.
import { create } from 'zustand'
import { applyBattleResult, currentStageId, isComplete, makeSetup, newCampaign, recommendedLoadout } from '../campaign'
import type { CampaignState, Loadout, Screen } from '../campaign'
import { createGame, STAGE_ORDER } from '../engine'
import type { GameSetup, State } from '../engine'
import type { BattleResult, BattleSave } from '../battle/types'
import { clearSave, readCleared, readSave, storageBlocked, writeCleared, writeSave } from './storage'
import type { SaveInfo } from './storage'

export type { SaveInfo }

export interface AppState {
  screen: Screen
  campaign: CampaignState | null
  scene: string | null
  loadout: Loadout
  battle: BattleSave | null
  /** Passed to BattleScreen: set only when reopening a battle already under way. */
  resume: BattleSave | null
  setup: GameSetup | null
  saveInfo: SaveInfo
  cleared: { at: number; gold: number } | null
  storageRefused: boolean
  /** Bumps on every battle start so the battle screen remounts (retry, continue). */
  battleKey: number

  refresh(): void
  newGame(): void
  continueGame(): void
  discardSave(): void
  finishScene(): void
  setLoadout(l: Loadout): void
  useRecommended(): void
  march(): void
  autosave(b: BattleSave): void
  finishBattle(r: BattleResult): void
  retry(): void
  afterResult(): void
  toTitle(): void
  finishCredits(): void
}

const seedNow = (): number => {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('seed') : null
  return q && Number.isFinite(Number(q)) ? Number(q) : Math.floor(Math.random() * 2 ** 31)
}

/** The scene that follows a given one (null: go to the muster). */
export function sceneAfter(id: string): { scene: string } | { muster: true } | { credits: true } {
  if (id === 'prologue') return { scene: 's1-before' }
  if (id === 'epilogue') return { credits: true }
  const m = /^s(\d)-(before|after)$/.exec(id)
  if (!m) return { muster: true }
  const n = Number(m[1])
  if (m[2] === 'before') return { muster: true }
  return n < STAGE_ORDER.length ? { scene: `s${n + 1}-before` } : { scene: 'epilogue' }
}

export const useApp = create<AppState>()((set, get) => {
  /** Write the save for the state we are about to show, then show it (rule 22: save before the first render). */
  const go = (patch: Partial<AppState>): void => {
    const n = { ...get(), ...patch }
    if (n.campaign && n.screen !== 'title' && n.screen !== 'credits') {
      const ok = writeSave({
        campaign: n.campaign, screen: n.screen,
        ...(n.screen === 'story' && n.scene ? { scene: n.scene } : {}),
        ...(n.screen === 'muster' || n.screen === 'battle' || n.screen === 'result' ? { loadout: n.loadout } : {}),
        ...((n.screen === 'battle' || n.screen === 'result') && n.battle ? { battle: n.battle } : {}),
      })
      patch = { ...patch, storageRefused: !ok }
    }
    set(patch)
  }

  return {
    screen: 'title', campaign: null, scene: null, loadout: {}, battle: null, resume: null, setup: null,
    saveInfo: { status: 'none' }, cleared: null, storageRefused: false, battleKey: 0,

    refresh: () => set({ saveInfo: readSave(), cleared: readCleared(), storageRefused: storageBlocked() }),

    newGame: () => {
      const campaign = newCampaign()
      go({ campaign, screen: 'story', scene: 'prologue', loadout: {}, battle: null, resume: null, setup: null })
    },

    continueGame: () => {
      const info = readSave()
      if (info.status !== 'ok') { set({ saveInfo: info }); return }
      const s = info.save
      const base = { campaign: s.campaign, loadout: s.loadout ?? {}, battle: null, resume: null, setup: null, scene: null }
      if (s.screen === 'story') go({ ...base, screen: 'story', scene: s.scene ?? 'prologue' })
      else if (s.screen === 'battle' && s.battle) {
        const fresh = s.battle.log.length === 0
        go({ ...base, screen: 'battle', setup: s.battle.setup, battle: s.battle, resume: fresh ? null : s.battle, battleKey: get().battleKey + 1 })
      } else if (s.screen === 'result' && s.battle) go({ ...base, screen: 'result', battle: s.battle, setup: s.battle.setup })
      else if (s.screen === 'credits' || isComplete(s.campaign)) go({ ...base, screen: 'story', scene: 'epilogue' })
      else go({ ...base, screen: 'muster', loadout: s.loadout ?? {} })
    },

    discardSave: () => { clearSave(); set({ saveInfo: { status: 'none' }, storageRefused: storageBlocked() }) },

    finishScene: () => {
      const { scene, campaign } = get()
      if (!scene || !campaign) { set({ screen: 'title' }); return }
      const next = sceneAfter(scene)
      if ('scene' in next) go({ screen: 'story', scene: next.scene })
      else if ('credits' in next) {
        writeCleared(campaign.gold)
        clearSave()
        set({ screen: 'credits', scene: null, cleared: readCleared(), saveInfo: { status: 'none' } })
      } else go({ screen: 'muster', scene: null, loadout: get().loadout })
    },

    setLoadout: (loadout) => go({ loadout }),
    useRecommended: () => { const c = get().campaign; if (c) go({ loadout: recommendedLoadout(c) }) },

    march: () => {
      const { campaign, loadout } = get()
      if (!campaign) return
      const made = makeSetup(campaign, loadout, seedNow())
      if (!made.ok) return
      const snapshot: State = createGame(made.setup)
      const battle: BattleSave = { setup: made.setup, seed: made.setup.seed, log: [], snapshot }
      go({ screen: 'battle', setup: made.setup, battle, resume: null, battleKey: get().battleKey + 1 })
    },

    autosave: (b) => {
      const { campaign, loadout } = get()
      if (!campaign) return
      const ok = writeSave({ campaign, screen: 'battle', loadout, battle: b })
      // Keep the latest battle in memory without re-rendering the board: `resume` stays as it was.
      useApp.setState({ battle: b, storageRefused: !ok })
    },

    finishBattle: (r) => {
      const { campaign, setup, loadout } = get()
      if (!campaign || !setup) return
      const battle: BattleSave = { setup, seed: setup.seed, log: r.state.log, snapshot: r.state }
      go({ screen: 'result', battle, resume: null, loadout })
    },

    retry: () => go({ screen: 'muster', battle: null, resume: null, setup: null }),

    afterResult: () => {
      const { campaign, loadout, battle } = get()
      if (!campaign || !battle) return
      const after = applyBattleResult(campaign, loadout, battle.snapshot)
      if (after === campaign) { get().retry(); return }
      go({ campaign: after, screen: 'story', scene: `s${campaign.stageIndex + 1}-after`, battle: null, resume: null, setup: null, loadout: {} })
    },

    toTitle: () => { set({ screen: 'title', saveInfo: readSave(), cleared: readCleared(), storageRefused: storageBlocked() }) },

    finishCredits: () => { set({ screen: 'title', campaign: null, saveInfo: readSave(), cleared: readCleared() }) },
  }
})

export { currentStageId }
