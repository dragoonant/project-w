// Typed access to src/data/story.json.
import storyJson from '../data/story.json'

export interface StoryLine {
  speaker: string
  text: string
  mood?: string
  voice?: string | null
  bg?: string
}
export interface StoryScene { bg: string; music: string; lines: StoryLine[] }
interface StoryFile {
  speakers: Record<string, { name: string }>
  scenes: Record<string, StoryScene>
  battle: Record<string, StoryLine[]>
}
const story = storyJson as unknown as StoryFile

export const sceneIds = (): string[] => Object.keys(story.scenes)
export const getScene = (id: string): StoryScene | null => story.scenes[id] ?? null
export const getBattleLines = (id: string): StoryLine[] | null => story.battle[id] ?? null
export const battleScriptIds = (): string[] => Object.keys(story.battle)
export const speakerName = (id: string): string => story.speakers[id]?.name ?? id
