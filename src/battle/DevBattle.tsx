// Standalone dev entry: `/?battle=s1-fennick-ford` opens a stage directly with its recommended loadout, bypassing the shell.
import type React from 'react'
import { useMemo } from 'react'
import { STAGE_ORDER, stageData } from '../engine'
import { makeSetup, newCampaign, recommendedLoadout } from '../campaign'
import type { CampaignState } from '../campaign'
import { BattleScreen } from './index'
import type { BattleSave } from './types'
import ClashDemo from './clash/demo'

const DEV_SAVE = 'pw-dev-battle'

function DevBattleGame(): React.JSX.Element {
  const stageId = new URLSearchParams(location.search).get('battle') || STAGE_ORDER[0] as string
  const setup = useMemo(() => {
    const idx = Math.max(0, STAGE_ORDER.indexOf(stageId))
    const st = stageData(STAGE_ORDER[idx] as string)
    const c0 = newCampaign()
    const heroes: CampaignState['heroes'] = {}
    for (const h of st.player.heroes) heroes[h.id] = { level: Math.max(1, st.expectedLevel), xp: 0 }
    const c: CampaignState = { ...c0, stageIndex: idx, gold: Math.max(c0.gold, st.budget), heroes }
    const seedParam = Number(new URLSearchParams(location.search).get('seed'))
    const made = makeSetup(c, recommendedLoadout(c), seedParam > 0 ? seedParam : 42)
    if (!made.ok) throw new Error(made.errors.join(', '))
    return made.setup
  }, [stageId])
  // `?resume` reopens the last dev autosave without replaying animation (SAVE-1 path)
  const resume = useMemo<BattleSave | undefined>(() => {
    if (!new URLSearchParams(location.search).has('resume')) return undefined
    try { return JSON.parse(localStorage.getItem(DEV_SAVE) ?? '') as BattleSave } catch { return undefined }
  }, [])
  return (
    <BattleScreen
      setup={setup}
      {...(resume ? { resume } : {})}
      onAutosave={(b) => { try { localStorage.setItem(DEV_SAVE, JSON.stringify(b)) } catch { /* quota */ } }}
      onFinish={() => { console.info('battle finished') }}
      onQuitToTitle={() => { location.search = '' }}
    />
  )
}

/** `?clashdemo=<kind>` opens the battle-scene review page instead of a game position. */
export function DevBattle(): React.JSX.Element {
  return new URLSearchParams(location.search).has('clashdemo') ? <ClashDemo /> : <DevBattleGame />
}

export default DevBattle
