// Audio for Telugu text. Every play button in the game goes through say().
//
// For now this is a stub: the browser's own Telugu voice (Web Speech, te-IN) when it has one,
// otherwise nothing but the button's "playing" pulse. The Azure Speech voice (cached clips in
// Drive's Audio folder) replaces it once the Azure resource is set up; only this file changes.

let voice: SpeechSynthesisVoice | null = null
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined

function pickVoice() {
  voice = synth?.getVoices().find((v) => v.lang?.toLowerCase().startsWith('te')) ?? null
}
if (synth) {
  pickVoice()
  synth.addEventListener?.('voiceschanged', pickVoice)
}

/** Whether a real Telugu voice is available (false = the buttons only pulse). */
export const hasVoice = () => !!voice

/** Speaks Telugu text. Resolves when it finishes (or after a short pause when there's no voice). */
export function say(text: string): Promise<void> {
  if (!text) return Promise.resolve()
  if (!synth || !voice) return new Promise((r) => setTimeout(r, 700))
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'te-IN'
    u.voice = voice
    u.rate = 0.85
    u.onend = u.onerror = () => resolve()
    synth.cancel()
    synth.speak(u)
    setTimeout(resolve, 6000)
  })
}
