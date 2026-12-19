// Telugu text-to-speech through the browser. Edge ships natural Telugu voices (Microsoft Mohan /
// Shruti Online); Chrome usually has none on Windows.
let voices = []
const listeners = new Set()

export function refresh() {
  voices = (globalThis.speechSynthesis?.getVoices() ?? []).filter((v) => /^te(?:[-_]|$)/i.test(v.lang))
  for (const f of listeners) f(voices)
}
if (globalThis.speechSynthesis) {
  refresh()
  speechSynthesis.addEventListener?.('voiceschanged', refresh)
}

export const teluguVoices = () => voices
export const onVoices = (f) => {
  listeners.add(f)
  f(voices)
  return () => listeners.delete(f)
}

export function selectedVoice(name) {
  return voices.find((v) => v.name === name) ?? voices.find((v) => /natural|online/i.test(v.name)) ?? voices[0]
}

export function voiceLabel(v) {
  if (/\bmohan(?:neural)?\b/i.test(v.name)) return 'Mohan · male'
  if (/\bshruti(?:neural)?\b/i.test(v.name)) return 'Shruti · female'
  return v.name
}

export function speak(text, { voice = '', rate = 0.9 } = {}) {
  if (!globalThis.speechSynthesis || !voices.length || !text) return false
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = selectedVoice(voice)
  u.lang = u.voice.lang
  u.rate = rate
  speechSynthesis.speak(u)
  return true
}

export const stop = () => globalThis.speechSynthesis?.cancel()
