import { useEffect } from 'react'
import type { JSX } from 'react'
import { audio } from '../audio'
import { StoryScreen } from '../story/StoryScreen'
import { getScene } from '../story/script'
import { BattleHost } from './BattleHost'
import { CreditsScreen } from './CreditsScreen'
import { MusterScreen } from './MusterScreen'
import { ResultScreen } from './ResultScreen'
import { TitleScreen } from './TitleScreen'
import { useApp } from './store'

export function App(): JSX.Element {
  const screen = useApp((s) => s.screen)
  const scene = useApp((s) => s.scene)
  const finishScene = useApp((s) => s.finishScene)

  // Music per screen (the battle screen sets its own; result sets victory/defeat itself).
  useEffect(() => {
    if (screen === 'title') audio.music('title')
    else if (screen === 'story') audio.music(getScene(scene ?? '')?.music ?? 'story')
    else if (screen === 'muster') audio.music('muster')
    else if (screen === 'credits') audio.music('ending')
  }, [screen, scene])

  switch (screen) {
    case 'title': return <TitleScreen />
    case 'story': return <StoryScreen key={scene ?? 'none'} sceneId={scene ?? 'prologue'} onDone={finishScene} />
    case 'muster': return <MusterScreen />
    case 'battle': return <BattleHost />
    case 'result': return <ResultScreen />
    case 'credits': return <CreditsScreen />
  }
}
