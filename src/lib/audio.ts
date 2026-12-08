// Telugu audio for the whole app: stories, sentences, words, reviews and shadowing.
//
// Where a clip comes from, first that works:
//   1. A recording that came with the text (TextAudio), played by segment.
//   2. A clip saved in this browser (IndexedDB, "tts:<voice>:<text>"): instant and offline.
//   3. Azure's Telugu neural voice, made on the spot and then saved (2). Needs your Azure Speech key,
//      entered in Settings and kept only in this browser; it never goes to Google or the repo.
//   4. The browser's own Telugu voice (Web Speech), where the device has one.
//   5. Nothing: the call just waits a moment, so buttons still behave.

import { useSyncExternalStore } from 'react'
import { idbGet, idbSet } from './idb'

// ── Settings (this device only) ─────────────────────────────────────────────

export interface TtsConfig {
  /** Azure Speech resource key; empty = no Azure. */
  key: string
  /** Azure region, e.g. "eastus". */
  region: string
  voice: string
  /** Playback speed, 0.5–1.25. */
  rate: number
  /** Say a word when you tap it in the reader. */
  wordTap: boolean
}

export const VOICES = [
  { id: 'te-IN-ShrutiNeural', label: 'Shruti (female)' },
  { id: 'te-IN-MohanNeural', label: 'Mohan (male)' },
]

const CONFIG_KEY = 'lattice:tts'
const DEFAULTS: TtsConfig = { key: '', region: 'eastus', voice: VOICES[0].id, rate: 1, wordTap: true }
let config: TtsConfig = { ...DEFAULTS, ...readConfig() }

function readConfig(): Partial<TtsConfig> {
  try {
    return typeof localStorage === 'undefined' ? {} : (JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') as Partial<TtsConfig>)
  } catch {
    return {}
  }
}

const cfgListeners = new Set<() => void>()
export const getTts = () => config
export function setTts(patch: Partial<TtsConfig>) {
  config = { ...config, ...patch }
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
  cfgListeners.forEach((l) => l())
}
export function useTts(): TtsConfig {
  return useSyncExternalStore(
    (l) => {
      cfgListeners.add(l)
      return () => cfgListeners.delete(l)
    },
    () => config,
  )
}

// ── The browser's voice ─────────────────────────────────────────────────────

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
let webVoice: SpeechSynthesisVoice | null = null
function pickVoice() {
  webVoice = synth?.getVoices().find((v) => v.lang?.toLowerCase().startsWith('te')) ?? null
}
if (synth) {
  pickVoice()
  synth.addEventListener?.('voiceschanged', pickVoice)
}

/** Where audio will come from on this device. */
export function audioMode(): 'azure' | 'browser' | 'none' {
  return config.key ? 'azure' : webVoice ? 'browser' : 'none'
}

// ── Clips ───────────────────────────────────────────────────────────────────

const clipKey = (text: string, voice = config.voice) => `tts:${voice}:${text.normalize('NFC')}`
const escapeXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class AudioError extends Error {}

async function azure(text: string): Promise<Blob> {
  const ssml = `<speak version="1.0" xml:lang="te-IN"><voice name="${config.voice}">${escapeXml(text)}</voice></speak>`
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(`https://${config.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': config.key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        },
        body: ssml,
      })
    } catch {
      throw new AudioError(`Couldn't reach Azure in region "${config.region}". Check the region and your connection.`)
    }
    if (res.ok) return res.blob()
    // The free tier allows about 20 requests a minute: wait and try again.
    if (res.status === 429 && attempt < 6) {
      await wait(3000 * (attempt + 1))
      continue
    }
    if (res.status === 401 || res.status === 403) throw new AudioError('Azure turned down the key. Check the key and region in Settings.')
    throw new AudioError(`Azure: ${res.status} ${res.statusText}`)
  }
}

/** The saved clip for this text, made with Azure if needed. Undefined when there's no key. */
export async function clipFor(text: string): Promise<Blob | undefined> {
  const k = clipKey(text)
  const saved = await idbGet<Blob>(k).catch(() => undefined)
  if (saved) return saved
  if (!config.key) return undefined
  const blob = await azure(text)
  await idbSet(k, blob).catch(() => undefined)
  return blob
}

/** Whether a clip for this text is already saved in this browser. */
export const hasClip = (text: string) => idbGet<Blob>(clipKey(text)).then((b) => !!b, () => false)

/** Makes and saves clips ahead of time (a story's sentences and words), one at a time. */
export async function prefetch(texts: string[], onProgress?: (done: number, total: number) => void): Promise<{ made: number; failed: number }> {
  const todo = [...new Set(texts.map((t) => t.normalize('NFC')).filter(Boolean))]
  let made = 0
  let failed = 0
  for (const [i, t] of todo.entries()) {
    try {
      if (!(await hasClip(t))) {
        await clipFor(t)
        made++
      }
    } catch (e) {
      failed++
      if (e instanceof AudioError && /key|region/.test(e.message)) throw e
    }
    onProgress?.(i + 1, todo.length)
  }
  return { made, failed }
}

// ── Playing ─────────────────────────────────────────────────────────────────

let el: HTMLAudioElement | null = null
let generation = 0
let unlocked = false
let objectUrl = ''
// A moment of silence: playing it inside a tap lets iOS play the real clip after an await.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

function element(): HTMLAudioElement {
  el ??= new Audio()
  return el
}

/** Call synchronously inside a tap, before any await (playText does this itself). */
export function unlockAudio() {
  if (unlocked || typeof window === 'undefined') return
  const a = element()
  a.src = SILENCE
  void a.play().then(
    () => (unlocked = true),
    () => undefined,
  )
}

// What's playing, so the reader can highlight it.
let nowPlaying = ''
const playListeners = new Set<() => void>()
function setNowPlaying(tag: string) {
  nowPlaying = tag
  playListeners.forEach((l) => l())
}
export function useNowPlaying(): string {
  return useSyncExternalStore(
    (l) => {
      playListeners.add(l)
      return () => playListeners.delete(l)
    },
    () => nowPlaying,
  )
}

/** Stops whatever is playing; any pending play resolves as 'stopped'. */
export function stopAudio() {
  generation++
  el?.pause()
  synth?.cancel()
  setNowPlaying('')
}

export type PlayResult = 'played' | 'spoken' | 'silent' | 'stopped'

function playBlobOrUrl(src: Blob | string, gen: number, rate: number, from = 0, to = Infinity): Promise<PlayResult> {
  const a = element()
  if (objectUrl) URL.revokeObjectURL(objectUrl)
  objectUrl = typeof src === 'string' ? '' : URL.createObjectURL(src)
  a.src = typeof src === 'string' ? src : objectUrl
  a.playbackRate = rate
  a.currentTime = from
  return new Promise<PlayResult>((resolve) => {
    let done = false
    const finish = (r: PlayResult) => {
      if (done) return
      done = true
      a.removeEventListener('ended', onEnd)
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('pause', onPause)
      clearInterval(poll)
      if (to !== Infinity) a.pause()
      resolve(r)
    }
    const onEnd = () => finish('played')
    const onTime = () => a.currentTime >= to && finish('played')
    const onPause = () => gen !== generation && finish('stopped')
    const poll = setInterval(() => gen !== generation && finish('stopped'), 200)
    a.addEventListener('ended', onEnd)
    a.addEventListener('timeupdate', onTime)
    a.addEventListener('pause', onPause)
    a.play().catch(() => finish('silent'))
  })
}

function speak(text: string, gen: number, rate: number): Promise<PlayResult> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'te-IN'
    u.voice = webVoice
    u.rate = 0.85 * rate
    const end = () => resolve(gen === generation ? 'spoken' : 'stopped')
    u.onend = u.onerror = end
    synth!.cancel()
    synth!.speak(u)
    setTimeout(end, 4000 + text.length * 150)
  })
}

/**
 * Plays Telugu text (Telugu script works best). `tag` is what useNowPlaying() reports meanwhile.
 * Stops anything already playing. Throws AudioError when Azure fails (a bad key, no connection).
 */
export async function playText(text: string, opts: { tag?: string; rate?: number } = {}): Promise<PlayResult> {
  unlockAudio()
  stopAudio()
  const gen = generation
  const rate = opts.rate ?? config.rate
  if (!text.trim()) return 'silent'
  setNowPlaying(opts.tag ?? text)
  try {
    const clip = await clipFor(text).catch((e) => {
      // Fall back to the browser's voice rather than going silent.
      if (webVoice) return undefined
      throw e
    })
    if (gen !== generation) return 'stopped'
    if (clip) return await playBlobOrUrl(clip, gen, rate)
    if (synth && webVoice) return await speak(text, gen, rate)
    await wait(600)
    return gen === generation ? 'silent' : 'stopped'
  } finally {
    if (gen === generation) setNowPlaying('')
  }
}

/** Plays part of a recording (seconds). */
export async function playSegment(src: string, from: number, to: number, opts: { tag?: string; rate?: number } = {}): Promise<PlayResult> {
  unlockAudio()
  stopAudio()
  const gen = generation
  setNowPlaying(opts.tag ?? src)
  try {
    return await playBlobOrUrl(src, gen, opts.rate ?? config.rate, from, to)
  } finally {
    if (gen === generation) setNowPlaying('')
  }
}

/** Whether a stop has happened since `gen` was read: for loops that play one clip after another. */
export const currentGeneration = () => generation
