import { describe, expect, it } from 'vitest'
import { createGame, query, step, STAGE_ORDER, TROOPS } from '../../src/engine'
import type { State } from '../../src/engine'
import {
  SAVE_KEY, applyBattleResult, currentStageId, describeSave, fromEnvelope, isComplete, loadoutCost, makeSetup, musterHeroes, newCampaign, recommendedLoadout, toEnvelope, validateMuster,
} from '../../src/campaign'
import type { CampaignState, Loadout } from '../../src/campaign'

/** A won battle for the campaign's current stage: the boss is gone and some troops remain. */
function won(c: CampaignState, l: Loadout, extra?: (s: State) => void): State {
  const made = makeSetup(c, l, 1)
  if (!made.ok) throw new Error(made.errors.join('; '))
  const s = createGame(made.setup)
  s.units = s.units.filter((u) => u.id !== s.bossId && u.leaderId !== s.bossId)
  s.result = { winner: 'player', reason: 'bossDefeated' }
  extra?.(s)
  return s
}

describe('campaign', () => {
  it('GOLD-1 each hero has troop slots filled with one troop type or left empty; costs per UNIT-3; troops do not carry over', () => {
    const c = newCampaign()
    expect(musterHeroes(c)).toEqual(['rowan', 'mirelle'])
    expect(validateMuster(c, { rowan: ['pike', 'bow', 'blade', null], mirelle: ['blade'] })).toMatchObject({ ok: true, cost: TROOPS.pike.cost + TROOPS.bow.cost + 2 * TROOPS.blade.cost })
    expect(validateMuster(c, { rowan: ['pike', 'bow', 'blade', 'blade', 'blade'] }).ok).toBe(false) // five slots
    expect(validateMuster(c, { mirelle: ['blade', 'blade', 'blade', 'blade'] }).errors[0]).toMatch(/3 troop slots/)
    expect(validateMuster(c, { rowan: ['dragon' as never] }).ok).toBe(false)
    expect(validateMuster(c, { osk: ['rider'] }).ok).toBe(false) // not in this stage's company
    expect(validateMuster(c, { rowan: ['rider', 'rider', 'rider', 'rider'], mirelle: ['rider', 'rider', 'rider'] }).errors[0]).toMatch(/gold/)
    expect(loadoutCost({ a: ['rider', null, 'bow'] })).toBe(TROOPS.rider.cost + TROOPS.bow.cost)
    const made = makeSetup(c, { rowan: ['pike', null, null, null] }, 9)
    expect(made.ok && made.setup.roster.troops).toEqual({ rowan: ['pike', null, null, null], mirelle: [] })
    const after = applyBattleResult(c, { rowan: ['pike'] }, won(c, { rowan: ['pike'] }))
    expect(JSON.stringify(after)).not.toMatch(/troops|loadout/) // the campaign holds no troops
  })

  it('GOLD-2 starting gold 420; a victory pays the stage reward plus 15 per surviving player troop unit; unspent gold carries; a defeat changes nothing', () => {
    let c = newCampaign()
    expect(c.gold).toBe(420)
    const l: Loadout = { rowan: ['pike', 'bow', null, null], mirelle: ['blade'] }
    const s = won(c, l)
    expect(query.battleResult(s)!.survivingTroops).toBe(3) // two on the field, Mirelle's squad still in reserve
    c = applyBattleResult(c, l, s)
    expect(c.gold).toBe(420 - (TROOPS.pike.cost + TROOPS.bow.cost + TROOPS.blade.cost) + 450 + 15 * 3)
    expect(c.stageIndex).toBe(1)
    expect(c.cleared).toEqual(['s1-fennick-ford'])
    // a lost battle: nothing spent, nothing kept
    const lost = won(c, { rowan: [] })
    lost.result = { winner: 'enemy', reason: 'rowanDefeated' }
    expect(applyBattleResult(c, { rowan: [] }, lost)).toBe(c)
    // stage 2 reward
    const l2: Loadout = { rowan: ['pike'] }
    const c2 = applyBattleResult(c, l2, won(c, l2))
    expect(c2.gold).toBe(c.gold - TROOPS.pike.cost + 600 + 15 * 1)
  })

  it('GOLD-3 the muster offers a recommended loadout that is affordable and valid for every stage', () => {
    let c = newCampaign()
    for (let i = 0; i < 3; i++) {
      c = { ...c, stageIndex: i, gold: i === 0 ? 420 : 700, heroes: { rowan: { level: 1, xp: 0 }, mirelle: { level: 1, xp: 0 }, osk: { level: 1, xp: 0 } } }
      const rec = recommendedLoadout(c)
      expect(Object.keys(rec)).toEqual(musterHeroes(c))
      expect(validateMuster(c, rec).ok).toBe(true)
      expect(Object.values(rec).flat().filter(Boolean).length).toBeGreaterThan(2)
    }
    // a poor player still gets something affordable
    const poor = recommendedLoadout({ ...newCampaign(), gold: 100 })
    expect(validateMuster({ ...newCampaign(), gold: 100 }, poor).ok).toBe(true)
  })

  it('GOLD-4 campaign state is plain JSON { stageIndex, gold, heroes, cleared }; all three stages play through and Osk joins after stage 1', () => {
    let c = newCampaign()
    expect(Object.keys(c).sort()).toEqual(['cleared', 'gold', 'heroes', 'stageIndex'])
    expect(JSON.parse(JSON.stringify(c))).toEqual(c)
    for (let i = 0; i < 3; i++) {
      expect(currentStageId(c)).toBe(STAGE_ORDER[i])
      const l = recommendedLoadout(c)
      const s = won(c, l, (st) => { st.heroes.rowan = { level: 3 + i, xp: 7 } })
      c = applyBattleResult(c, l, s)
      expect(JSON.parse(JSON.stringify(c))).toEqual(c)
      if (i === 0) expect(c.heroes.osk).toEqual({ level: 3, xp: 0 }) // joins at Rowan's level
    }
    expect(isComplete(c)).toBe(true)
    expect(c.cleared).toEqual(STAGE_ORDER)
    expect(c.heroes.rowan).toEqual({ level: 5, xp: 7 })
    expect(currentStageId(c)).toBeNull()
    expect(makeSetup(c, {}, 1).ok).toBe(false)
  })

  it('XP-3 hero level and xp earned in battle carry into the next stage\'s roster', () => {
    const c = newCampaign()
    const l = recommendedLoadout(c)
    const s = won(c, l, (st) => { st.heroes.mirelle = { level: 2, xp: 40 } })
    const next = applyBattleResult(c, l, s)
    const made = makeSetup(next, recommendedLoadout(next), 5)
    expect(made.ok && made.setup.roster.heroes.mirelle).toEqual({ level: 2, xp: 40 })
    if (!made.ok) throw new Error('muster')
    const game = createGame(made.setup)
    expect(game.units.find((u) => u.id === 'mirelle')).toMatchObject({ level: 2, xp: 40, maxMp: 7 })
  })

  it('SAVE-1 one versioned envelope under pw-save: campaign, screen, and the battle (setup, seed, log, snapshot); Continue names what it reopens', () => {
    expect(SAVE_KEY).toBe('pw-save')
    const c = newCampaign()
    const l = recommendedLoadout(c)
    const made = makeSetup(c, l, 4)
    if (!made.ok) throw new Error('muster')
    let st = createGame(made.setup)
    const r = step(st, { type: 'endPhase' })
    if (!r.ok) throw new Error(r.reason)
    st = r.state
    const text = toEnvelope({ campaign: c, screen: 'battle', loadout: l, battle: { setup: made.setup, seed: 4, log: st.log, snapshot: st } })
    const back = fromEnvelope(text)
    expect(back.ok && back.save.battle?.snapshot).toEqual(st)
    expect(back.ok && back.save.v).toBe(1)
    if (back.ok) expect(describeSave(back.save)).toMatch(/Fennick Ford.*battle, turn 1.*420 gold/)
    expect(fromEnvelope(null).ok).toBe(false)
    expect(fromEnvelope('{"v":99}').ok).toBe(false)
    expect(fromEnvelope('not json').ok).toBe(false)
    expect(query.objectives(st).length).toBe(3)
  })
})
