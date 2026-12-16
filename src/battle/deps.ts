// The seam to the shell's modules (audio, manifest, dialogue overlay, settings), re-exported in one place.
import { audio } from '../audio'
import { assetUrl, loadManifest, type Manifest } from '../assets/manifest'
import { DialogueOverlay } from '../story/DialogueOverlay'
import { useSettings, type AnimSpeed } from '../ui/settings'

export { audio, assetUrl, DialogueOverlay, useSettings }
export type { AnimSpeed, Manifest }

export async function loadManifestSafe(): Promise<Manifest> { return loadManifest() }

const urlAnim = (): AnimSpeed | null => {
  const a = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('anim') : null
  return a === 'instant' || a === 'fast' || a === 'normal' ? a : null
}
/** The effective animation speed: the URL switch wins over the stored setting. */
let override: AnimSpeed | null = null
/** Dev hook: change the effective speed at run time (window.__pw.speed). */
export function setAnimOverride(v: AnimSpeed | null): void { override = v }
export function animSpeed(): AnimSpeed { return override ?? urlAnim() ?? useSettings.getState().animSpeed ?? 'normal' }
