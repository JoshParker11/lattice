// Audio for Telugu text in reviews and shadowing. Every play button goes through say(), which uses
// the app's audio (src/lib/audio.ts): saved clips, Azure's Telugu voice, or the browser's own.

import { audioMode, playText } from '../lib/audio'

/** Whether any Telugu voice is available (false = the buttons only pulse). */
export const hasVoice = () => audioMode() !== 'none'

/** Speaks Telugu text. Resolves when it finishes (or after a short pause when there's no voice). */
export function say(text: string): Promise<void> {
  return playText(text).then(
    () => undefined,
    () => undefined,
  )
}
