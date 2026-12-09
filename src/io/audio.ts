// Audio for Telugu text: the browser's Telugu voice (Web Speech, te-IN) when the device has one.
// In Microsoft Edge these are Azure's neural voices: "Microsoft Mohan Online (Natural)" (male)
// and "Microsoft Shruti Online (Natural)" (female). The male voice is the default; Settings can
// pick another. Script is spoken, never romanization.

let voice: SpeechSynthesisVoice | null = null
let preferred = ''
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined

/** Male Telugu voices by name. `\bmale` never matches "female". */
const MALE = /mohan|\bmale\b/i

type VoiceLike = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI'>

/** The chosen voice if present, else a male Telugu voice, else any Telugu voice. */
export function chooseVoice<V extends VoiceLike>(voices: V[], preferredUri = ''): V | null {
  const te = voices.filter((v) => v.lang?.toLowerCase().startsWith('te'))
  return te.find((v) => preferredUri && v.voiceURI === preferredUri) ?? te.find((v) => MALE.test(v.name)) ?? te[0] ?? null
}

export const teluguVoices = (): VoiceLike[] => (synth?.getVoices() ?? []).filter((v) => v.lang?.toLowerCase().startsWith('te'))

function pickVoice() {
  voice = chooseVoice(synth?.getVoices() ?? [], preferred)
}
if (synth) {
  pickVoice()
  synth.addEventListener?.('voiceschanged', pickVoice)
}

/** Use a specific voice (its voiceURI); blank = the male Telugu voice. */
export function setPreferredVoice(uri: string) {
  preferred = uri
  pickVoice()
}

export const currentVoiceName = () => voice?.name ?? ''

/** Whether a real Telugu voice is available (otherwise play buttons only pulse). */
export const hasVoice = () => !!voice

export function say(text: string, rate = 0.85): Promise<void> {
  if (!text) return Promise.resolve()
  if (!synth || !voice) return new Promise((r) => setTimeout(r, 600))
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'te-IN'
    u.voice = voice
    u.rate = rate
    u.onend = u.onerror = () => resolve()
    synth.cancel()
    synth.speak(u)
    setTimeout(resolve, 8000)
  })
}

export async function sayAll(lines: string[], gapMs = 700) {
  for (const l of lines) {
    await say(l)
    await new Promise((r) => setTimeout(r, gapMs))
  }
}
