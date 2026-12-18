// Look-and-feel tables of the battle scene: side colours, commander signature moves, spell elements. Presentation only.
export const SIDE_COLOR = { player: '#5aa3ff', enemy: '#8fe05a' } as const
export const SIDE_DEEP = { player: '#2a56b8', enemy: '#2f6a34' } as const

export type Arc = 'cleave' | 'thrust' | 'slam' | 'burst' | 'dash'
export interface CommanderStyle { glow: string; accent: string; arc: Arc; lightning?: boolean; embers?: boolean; thorns?: boolean; light?: boolean }

export const COMMANDER_STYLE: Record<string, CommanderStyle> = {
  rowan: { glow: '#8fd0ff', accent: '#ffffff', arc: 'cleave' },
  osk: { glow: '#ffc24a', accent: '#fff2c0', arc: 'thrust', embers: true },
  mirelle: { glow: '#ffe6a0', accent: '#fff8e0', arc: 'burst', light: true },
  brack: { glow: '#ff7a3a', accent: '#ffd08a', arc: 'slam', embers: true },
  sergeant: { glow: '#b8e07a', accent: '#f0ffd0', arc: 'cleave' },
  sable: { glow: '#a07aff', accent: '#d8ffb0', arc: 'dash', lightning: true },
  ysolt: { glow: '#7be05a', accent: '#d8ff9a', arc: 'burst', thorns: true },
  morrow: { glow: '#ffb84a', accent: '#fff0c0', arc: 'thrust', embers: true },
}
export const styleOf = (defId: string, side: 'player' | 'enemy'): CommanderStyle => COMMANDER_STYLE[defId] ?? { glow: SIDE_COLOR[side], accent: '#ffffff', arc: 'cleave' }

export type Element = 'fire' | 'lightning' | 'ice' | 'vines' | 'heal' | 'rally' | 'arcane'
export interface SpellStyle { element: Element; color: string; hot: string }
export const SPELL_STYLE: Record<string, SpellStyle> = {
  firebolt: { element: 'fire', color: '#ff7a1a', hot: '#ffe08a' },
  mend: { element: 'heal', color: '#8cff9a', hot: '#f0fff0' },
  'rallying-cry': { element: 'rally', color: '#ffd45a', hot: '#fff6d0' },
  rally: { element: 'rally', color: '#ffd45a', hot: '#fff6d0' },
  'briar-lash': { element: 'vines', color: '#5fc03a', hot: '#d8ff9a' },
  lightning: { element: 'lightning', color: '#9ac8ff', hot: '#ffffff' },
  ice: { element: 'ice', color: '#8fe0ff', hot: '#f0ffff' },
}
export const spellStyle = (id: string | null, heal: boolean): SpellStyle => (id && SPELL_STYLE[id]) || (heal ? { element: 'heal', color: '#8cff9a', hot: '#f0fff0' } : { element: 'arcane', color: '#c08aff', hot: '#fff0ff' })
