// Read one text from the Input tab: all of it at once, or one sentence at a time with its
// word-by-word breakdown and grammar. Tap any word for its meaning (and to hear it); play the whole
// text or any sentence. Words you haven't started are tinted, like LingQ.

import { useEffect, useMemo, useRef, useState } from 'react'
import { audioMode, playSegment, playText, prefetch, stopAudio, useNowPlaying, useTts, setTts, AudioError } from '../lib/audio'
import { QUESTLINES } from '../lib/content'
import { useAuth } from '../lib/google'
import { importText, removeText, REPO_STORIES, useText, useWordStatus } from '../lib/input'
import { bare, coverage, PATTERN_BY_ID, sentencePatterns, tokenStatus, type ReaderSentence, type ReaderText, type ReaderToken, type WordStatus } from '../lib/reader'
import { href } from '../lib/router'

type Script = 'ro' | 'te' | 'both'
const SCRIPT_KEY = 'lattice:reader-script'
const EN_KEY = 'lattice:reader-english'
const TINT_KEY = 'lattice:reader-tint'

/** A word picked by tapping: which sentence and which token in it. */
type Pick = { s: number; i: number }
type StatusOf = (te: string, ro: string) => WordStatus

const go = (id: string, at?: number) => (location.hash = at === undefined ? href('input', id) : href('input', id, String(at)))

export default function ReaderPage({ id, at: atRaw }: { id: string; at?: string }) {
  const { text, state, error, reload } = useText(id)
  useEffect(() => () => stopAudio(), [])
  if (state === 'loading') return <p className="muted">Opening…</p>
  if (!text) return <Missing id={id} error={error} onLoaded={reload} />
  const at = atRaw === undefined ? undefined : Math.min(Math.max(0, Number(atRaw) || 0), text.sentences.length - 1)
  return <Reader text={text} at={at} />
}

// ── A text that isn't on this device ────────────────────────────────────────

function Missing({ id, error, onLoaded }: { id: string; error?: string; onLoaded: () => void }) {
  const line = QUESTLINES[id]
  const signedIn = useAuth().status === 'signed-in'
  const [msg, setMsg] = useState(error ?? '')
  const media = line?.source

  async function pick(file: File | undefined) {
    if (!file) return
    try {
      const { text } = await importText(await file.text())
      if (text.id !== id) throw new Error(`That file is "${text.id}", not "${id}". It's in your library now; open it from there.`)
      onLoaded()
    } catch (e) {
      setMsg((e as Error).message)
    }
  }

  return (
    <div className="stack">
      <a className="small" href={href('input')}>
        ‹ Input
      </a>
      <h1>{line?.title ?? id}</h1>
      <section className="card stack" style={{ gap: '0.6rem' }}>
        {media ? (
          <>
            <h3>The {media.kind === 'song' ? 'lyrics aren\'t' : 'transcript isn\'t'} on this device yet</h3>
            <p className="small">
              It stays out of the public app. Build the reader file on your computer, then import it here once.{' '}
              {signedIn ? 'A copy goes to your Drive, so your other devices pick it up on their own.' : 'Connect Google first and a copy goes to your Drive for your other devices.'}
            </p>
            <pre className="small">npx tsx scripts/reader.ts</pre>
            <p className="small muted">
              It writes <code>local-data/readers/{id}.reader.json</code>.
            </p>
          </>
        ) : (
          <>
            <h3>Not on this device</h3>
            <p className="small">{signedIn ? "It isn't in your Drive either." : 'If you saved it on another device, connect Google to fetch it from Drive.'}</p>
          </>
        )}
        <label className="btn primary" style={{ alignSelf: 'flex-start' }}>
          Import a file
          <input type="file" accept=".json,application/json" hidden onChange={(e) => void pick(e.target.files?.[0])} />
        </label>
        {msg && <p className="small bad">{msg}</p>}
      </section>
    </div>
  )
}

// ── The reader ──────────────────────────────────────────────────────────────

function useStored<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem(key) as T) || initial)
  return [
    v,
    (x: T) => {
      localStorage.setItem(key, x)
      setV(x)
    },
  ]
}

function Reader({ text, at }: { text: ReaderText; at?: number }) {
  const mode = at === undefined ? 'whole' : 'sentence'
  const [script, setScript] = useStored<Script>(SCRIPT_KEY, 'ro')
  const [english, setEnglish] = useStored<'1' | '0'>(EN_KEY, '0')
  const [tint, setTint] = useStored<'1' | '0'>(TINT_KEY, '1')
  const [picked, setPicked] = useState<Pick | null>(null)
  const { statusOf, itemOf } = useWordStatus()
  const tts = useTts()
  const playing = useNowPlaying()
  const hasTe = text.sentences.some((s) => s.te)
  const hasEn = text.sentences.some((s) => s.en)
  const cov = useMemo(() => coverage(text, statusOf), [text, statusOf])
  const player = usePlayer(text)

  useEffect(() => setPicked(null), [at])

  // Arrow keys step through sentences; Escape closes the word panel; space plays.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape') setPicked(null)
      if (at === undefined) return
      if (e.key === 'ArrowRight' && at < text.sentences.length - 1) go(text.id, at + 1)
      if (e.key === 'ArrowLeft' && at > 0) go(text.id, at - 1)
      if (e.key === ' ') {
        e.preventDefault()
        void player.sentence(at)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [at, text, player])

  function pickWord(s: number, i: number) {
    setPicked({ s, i })
    const te = text.sentences[s].toks[i].te
    if (tts.wordTap && te) void playText(bare(te), { tag: `w${s}.${i}` }).catch(() => undefined)
  }

  const view: View = {
    text,
    script,
    tint: tint === '1',
    statusOf,
    playing,
    picked,
    onPick: pickWord,
  }
  const pct = cov.tokens ? Math.round((100 * (cov.known + cov.learning)) / cov.tokens) : 0

  return (
    <div className="stack reader">
      <div className="stack" style={{ gap: '0.15rem' }}>
        <a className="small" href={href('input')}>
          ‹ Input
        </a>
        <span className="section-title">
          {text.kind}
          {text.level ? ` · level ${text.level}` : ''}
        </span>
        <h1>
          {text.title} {text.titleTe && <span className="te muted reader-title-te">{text.titleTe}</span>}
        </h1>
        {text.titleEn && text.titleEn !== text.title && <span className="muted">{text.titleEn}</span>}
        {text.summary && <p className="small muted">{text.summary}</p>}
        <span className="small muted">
          {pct}% familiar · {cov.newWords} new {cov.newWords === 1 ? 'word' : 'words'}
          {(text.kind === 'video' || text.kind === 'song') && QUESTLINES[text.id]?.source && (
            <>
              {' · '}
              <a href={href('source', text.id)}>the {text.kind}</a>
            </>
          )}
        </span>
      </div>

      <div className="reader-bar">
        <div className="seg">
          <button className={mode === 'whole' ? 'on' : ''} onClick={() => go(text.id)}>
            Whole text
          </button>
          <button className={mode === 'sentence' ? 'on' : ''} onClick={() => go(text.id, picked?.s ?? player.at ?? 0)}>
            Sentences
          </button>
        </div>
        {hasTe && (
          <div className="seg">
            {(['ro', 'te', 'both'] as const).map((k) => (
              <button key={k} className={script === k ? 'on' : ''} onClick={() => setScript(k)}>
                {k === 'ro' ? 'Roman' : k === 'te' ? 'తెలుగు' : 'Both'}
              </button>
            ))}
          </div>
        )}
        <AudioControls text={text} player={player} from={at ?? 0} />
        <details className="reader-more">
          <summary className="btn small ghost">Options</summary>
          <div className="stack small" style={{ gap: '0.4rem' }}>
            {hasEn && (
              <label className="row" style={{ gap: '0.35rem' }}>
                <input type="checkbox" checked={english === '1'} onChange={(e) => setEnglish(e.target.checked ? '1' : '0')} />
                English under each sentence (whole text)
              </label>
            )}
            <label className="row" style={{ gap: '0.35rem' }}>
              <input type="checkbox" checked={tint === '1'} onChange={(e) => setTint(e.target.checked ? '1' : '0')} />
              Tint words I haven't started
            </label>
            <label className="row" style={{ gap: '0.35rem' }}>
              <input type="checkbox" checked={tts.wordTap} onChange={(e) => setTts({ wordTap: e.target.checked })} />
              Say a word when I tap it
            </label>
          </div>
        </details>
      </div>
      {player.error && <p className="small bad">{player.error}</p>}

      {mode === 'whole' ? (
        <Whole view={view} english={english === '1'} player={player} />
      ) : (
        <SentenceView view={view} at={at!} itemOf={itemOf} player={player} />
      )}

      <p className="small muted">
        Grammar notes marked “spotted” come from word endings, so treat them as a guide.
        {!REPO_STORIES[text.id] && (
          <>
            {' '}
            <button
              className="link"
              onClick={() => {
                if (!confirm(`Remove "${text.title}" from this device? It stays in your Drive if it's there.`)) return
                void removeText(text.id, false).then(() => (location.hash = href('input')))
              }}
            >
              Remove from this device
            </button>
          </>
        )}
      </p>

      {picked && (
        <WordSheet view={view} pick={picked} itemOf={itemOf} showSentenceLink={mode === 'whole'} onClose={() => setPicked(null)} />
      )}
    </div>
  )
}

interface View {
  text: ReaderText
  script: Script
  tint: boolean
  statusOf: StatusOf
  playing: string
  picked: Pick | null
  onPick: (s: number, i: number) => void
}

// ── Audio ───────────────────────────────────────────────────────────────────

interface Player {
  /** The sentence playing (or last played), for "Sentences" to open at. */
  at?: number
  running: boolean
  error: string
  sentence: (i: number) => Promise<boolean>
  from: (i: number, follow?: boolean) => Promise<void>
  stop: () => void
}

function usePlayer(text: ReaderText): Player {
  const [running, setRunning] = useState(false)
  const [at, setAt] = useState<number>()
  const [error, setError] = useState('')
  const run = useRef(0)

  async function sentence(i: number): Promise<boolean> {
    setError('')
    setAt(i)
    const s = text.sentences[i]
    const seg = text.audio?.sentences[i]
    try {
      const r = seg ? await playSegment(text.audio!.src, seg[0], seg[1], { tag: `s${i}` }) : await playText(s.te || s.ro, { tag: `s${i}` })
      return r !== 'stopped'
    } catch (e) {
      setError(e instanceof AudioError ? e.message : `Couldn't play that: ${(e as Error).message}`)
      return false
    }
  }

  async function from(i: number, follow = false) {
    const me = ++run.current
    setRunning(true)
    for (let k = i; k < text.sentences.length; k++) {
      if (follow) go(text.id, k)
      const ok = await sentence(k)
      if (!ok || run.current !== me) break
      await new Promise((r) => setTimeout(r, 250))
      if (run.current !== me) break
    }
    if (run.current === me) setRunning(false)
  }

  function stop() {
    run.current++
    setRunning(false)
    stopAudio()
  }

  return { at, running, error, sentence, from, stop }
}

function AudioControls({ text, player, from }: { text: ReaderText; player: Player; from: number }) {
  const tts = useTts()
  const [saving, setSaving] = useState('')
  const mode = audioMode()
  const sentenceMode = location.hash.split('/').length > 3

  async function saveOffline() {
    const texts = [...text.sentences.map((s) => s.te ?? ''), ...text.sentences.flatMap((s) => s.toks.map((t) => bare(t.te ?? '')))]
    try {
      setSaving('0%')
      const r = await prefetch(texts, (d, n) => setSaving(`${Math.round((100 * d) / n)}%`))
      setSaving(r.failed ? `Saved, but ${r.failed} clips failed` : 'Saved for offline')
    } catch (e) {
      setSaving((e as Error).message)
    }
  }

  return (
    <div className="row" style={{ gap: '0.4rem' }}>
      {player.running ? (
        <button className="btn small primary" onClick={player.stop}>
          ❚❚ Stop
        </button>
      ) : (
        <button className="btn small primary" onClick={() => void player.from(sentenceMode ? from : (player.at ?? 0), sentenceMode)}>
          ▶ {sentenceMode ? 'Play from here' : player.at ? 'Play on' : 'Play all'}
        </button>
      )}
      <select className="input small-select" value={tts.rate} onChange={(e) => setTts({ rate: Number(e.target.value) })} aria-label="Speed">
        {[0.6, 0.75, 0.9, 1, 1.15].map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      {mode === 'azure' && !text.audio && (
        <button className="btn small ghost" onClick={() => void saveOffline()} disabled={!!saving && saving.endsWith('%')}>
          {saving || 'Save audio'}
        </button>
      )}
      {mode === 'none' && !text.audio && (
        <a className="small muted" href={href('settings')}>
          No Telugu voice here: add Azure in Settings
        </a>
      )}
    </div>
  )
}

// ── Words ───────────────────────────────────────────────────────────────────

function Tok({ view, s, i, tok, script }: { view: View; s: number; i: number; tok: ReaderToken; script: Script }) {
  const showTe = script !== 'ro' && tok.te
  const showRo = script !== 'te' || !tok.te
  const tappable = /\p{L}/u.test(tok.t)
  const w = tok.w !== undefined ? view.text.words[tok.w] : undefined
  const st = tappable && w && !w.name ? tokenStatus(tok, w, view.statusOf) : 'known'
  const on = view.picked?.s === s && view.picked.i === i
  const cls = [
    'tok',
    on && 'on',
    tok.w === undefined && 'plain',
    script === 'both' && 'both',
    view.tint && st !== 'known' && `st-${st}`,
    view.playing === `w${s}.${i}` && 'speaking',
  ]
    .filter(Boolean)
    .join(' ')
  const body = (
    <>
      {showRo && <span className="ro">{tok.t}</span>}
      {showTe && <span className="te">{tok.te}</span>}
    </>
  )
  return tappable ? (
    <button className={cls} onClick={() => view.onPick(s, i)}>
      {body}
    </button>
  ) : (
    <span className={cls}>{body}</span>
  )
}

function Line({ view, s, si, script }: { view: View; s: ReaderSentence; si: number; script: Script }) {
  return (
    <>
      {s.toks.map((t, i) => (
        <Tok key={i} view={view} s={si} i={i} tok={t} script={script} />
      ))}
    </>
  )
}

function Whole({ view, english, player }: { view: View; english: boolean; player: Player }) {
  const { text } = view
  const sections = text.sections.length ? text.sections : [{ title: '', from: 0, to: text.sentences.length - 1 }]
  const lines = text.kind === 'song'
  const box = useRef<HTMLDivElement>(null)

  // Keep the sentence being read on screen.
  useEffect(() => {
    if (!player.running || !view.playing.startsWith('s')) return
    box.current?.querySelector(`[data-s="${view.playing.slice(1)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [view.playing, player.running])

  return (
    <div className="stack" style={{ gap: '1.25rem' }} ref={box}>
      {sections.map((sec, k) => (
        <section key={k} className="card stack" style={{ gap: '0.6rem' }}>
          {sec.title && (
            <div className="stack" style={{ gap: '0.1rem' }}>
              <h3>
                {sections.length > 1 && <span className="muted">{k + 1}. </span>}
                {sec.title}
              </h3>
              {sec.titleRo && <span className="small muted">{sec.titleRo}</span>}
            </div>
          )}
          <div className={lines ? 'reader-lines' : 'reader-prose'}>
            {text.sentences.slice(sec.from, sec.to + 1).map((s, j) => {
              const si = sec.from + j
              return (
                <span key={si} data-s={si} className={`sent${view.playing === `s${si}` ? ' reading' : ''}`}>
                  <Line view={view} s={s} si={si} script={view.script} />
                  <button className="sent-play" onClick={() => void player.sentence(si)} title="Play this sentence" aria-label={`Play sentence ${si + 1}`}>
                    ▶
                  </button>
                  <a className="sent-n" href={href('input', text.id, String(si))} title="Break it down">
                    {si + 1}
                  </a>
                  {english && s.en && <span className="sent-en">{s.en}</span>}
                </span>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

function sectionOf(text: ReaderText, si: number) {
  return [...text.sections].reverse().find((s) => s.from <= si && si <= s.to)
}

function lastIndex<T>(xs: T[], ok: (x: T) => boolean) {
  for (let i = xs.length - 1; i >= 0; i--) if (ok(xs[i])) return i
  return -1
}

const meaningOf = (t: ReaderToken, text: ReaderText) => {
  const w = t.w !== undefined ? text.words[t.w] : undefined
  return t.en ?? (w ? (w.name ? null : w.en) : undefined)
}

function SentenceView({ view, at, itemOf, player }: { view: View; at: number; itemOf: (te: string, ro: string) => ReturnType<ReturnType<typeof useWordStatus>['itemOf']>; player: Player }) {
  const { text } = view
  const s = text.sentences[at]
  const sec = sectionOf(text, at)
  const [showEn, setShowEn] = useState(false)
  useEffect(() => setShowEn(false), [at])
  const grammar = sentencePatterns(s)
  const last = s.toks[lastIndex(s.toks, (t) => /\p{L}/u.test(t.t))]
  const lastMeaning = last && meaningOf(last, text)
  const prev = at > 0 ? href('input', text.id, String(at - 1)) : undefined
  const next = at < text.sentences.length - 1 ? href('input', text.id, String(at + 1)) : undefined
  const unit = text.kind === 'song' ? 'line' : 'sentence'
  const glossed = s.toks.filter((t) => t.g)

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <span className="small muted">
          {sec?.title ? `${sec.title} · ` : ''}
          {unit} {at + 1} of {text.sentences.length}
        </span>
        <div className="row" style={{ gap: '0.4rem' }}>
          <a className={`btn small${prev ? '' : ' disabled'}`} href={prev} aria-disabled={!prev}>
            ‹ Back
          </a>
          <a className={`btn small${next ? '' : ' disabled'}`} href={next} aria-disabled={!next}>
            Next ›
          </a>
        </div>
      </div>

      <section className={`card stack${view.playing === `s${at}` ? ' reading' : ''}`} style={{ gap: '0.75rem' }}>
        <div className="reader-sentence">
          <Line view={view} s={s} si={at} script={view.script === 'te' ? 'te' : 'ro'} />
        </div>
        {view.script === 'both' && s.te && <div className="te reader-te">{s.te}</div>}
        <div className="row" style={{ gap: '0.5rem' }}>
          <button className="btn small" onClick={() => void player.sentence(at)}>
            ▶ Play {unit}
          </button>
          {s.en &&
            (showEn ? null : (
              <button className="btn small" onClick={() => setShowEn(true)}>
                Show the English
              </button>
            ))}
        </div>
        {s.en && showEn && <p className="reader-en">{s.en}</p>}
      </section>

      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h3>Word by word</h3>
        <table className="breakdown">
          <tbody>
            {s.toks.map((t, i) => {
              if (!/\p{L}/u.test(t.t)) return null
              const w = t.w !== undefined ? text.words[t.w] : undefined
              const item = itemOf(bare(t.te ?? ''), bare(t.t)) ?? (w && itemOf(w.te, w.ro))
              const m = meaningOf(t, text)
              return (
                <tr key={i} onClick={() => view.onPick(at, i)}>
                  <td>
                    <b>{bare(t.t)}</b>
                    {t.te && <div className="te muted small">{bare(t.te)}</div>}
                  </td>
                  <td>
                    {m === null ? <i className="muted">a name</i> : (m ?? <span className="faint">—</span>)}
                    {w && !w.name && bare(t.t).toLowerCase() !== w.ro.toLowerCase() && (
                      <div className="small muted">
                        from {w.ro}
                        {w.en && t.en ? ` (${w.en})` : ''}
                      </div>
                    )}
                    {t.g && <div className="small gnote">{t.g}</div>}
                  </td>
                  <td className="tags">
                    {!t.g &&
                      t.p?.map((p) => (
                        <span key={p} className="gtag">
                          {PATTERN_BY_ID[p]?.name.split(':')[0]}
                        </span>
                      ))}
                    {item && <span className={`pill ${item.status}`}>{item.status}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </section>

      <section className="card stack" style={{ gap: '0.6rem' }}>
        <h3>Grammar</h3>
        {s.note && (
          <div className="grammar-row">
            <p className="small">{s.note}</p>
          </div>
        )}
        {glossed.length > 0 && (
          <div className="grammar-row">
            <b className="small">The forms here</b>
            <ul className="plain small">
              {glossed.map((t, i) => (
                <li key={i}>
                  <b>{bare(t.t)}</b>: {t.g}
                </li>
              ))}
            </ul>
          </div>
        )}
        {last && (
          <p className="small">
            Telugu puts the verb (or whatever is being said about the subject) at the end. This {unit} ends on <b>{bare(last.t)}</b>
            {lastMeaning ? ` (${lastMeaning})` : ''}.
          </p>
        )}
        {grammar.map(({ pattern, tokens }) => (
          <div key={pattern.id} className="grammar-row">
            <div className="spread" style={{ gap: '0.5rem' }}>
              <b className="small">
                {pattern.name} <span className="faint">· spotted</span>
              </b>
              <span className="small muted">{tokens.join(', ')}</span>
            </div>
            <p className="small">{pattern.explain}</p>
          </div>
        ))}
        {s.phrases && s.phrases.length > 0 && (
          <div className="grammar-row">
            <b className="small">Set phrases</b>
            <ul className="plain small">
              {s.phrases.map((p) => (
                <li key={p.ro}>
                  <b>{p.ro}</b>: {p.en}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  )
}

function WordSheet({
  view,
  pick,
  itemOf,
  showSentenceLink,
  onClose,
}: {
  view: View
  pick: Pick
  itemOf: ReturnType<typeof useWordStatus>['itemOf']
  showSentenceLink: boolean
  onClose: () => void
}) {
  const { text } = view
  const tok = text.sentences[pick.s].toks[pick.i]
  const w = tok.w !== undefined ? text.words[tok.w] : undefined
  const surface = bare(tok.t)
  const te = bare(tok.te ?? '')
  const item = itemOf(te, surface) ?? (w && itemOf(w.te, w.ro))
  const m = meaningOf(tok, text)
  const differs = w && !w.name && surface.toLowerCase() !== w.ro.toLowerCase()
  return (
    <div className="word-sheet" role="dialog" aria-label={`The word ${surface}`}>
      <div className="spread" style={{ alignItems: 'flex-start' }}>
        <div className="stack" style={{ gap: '0.1rem' }}>
          <div className="row" style={{ gap: '0.6rem', alignItems: 'baseline' }}>
            <b className="ws-ro">{surface}</b>
            {te && <span className="te ws-te">{te}</span>}
            {te && (
              <button className="btn ghost small" onClick={() => void playText(te, { tag: `w${pick.s}.${pick.i}` }).catch(() => undefined)} aria-label="Say it">
                🔊
              </button>
            )}
          </div>
          {differs && (
            <span className="small muted">
              from <b>{w.ro}</b> {w.te && <span className="te">{w.te}</span>}
              {w.en && tok.en ? `: ${w.en}` : ''}
              {w.te && (
                <button className="btn ghost small" onClick={() => void playText(w.te).catch(() => undefined)} aria-label="Say the dictionary form">
                  🔊
                </button>
              )}
            </span>
          )}
        </div>
        <button className="btn ghost small" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <p className="ws-en">{m === null ? 'A name.' : (m ?? 'No meaning given for this word yet.')}</p>
      {tok.g && <p className="small gnote">{tok.g}</p>}
      <div className="row small muted" style={{ gap: '0.6rem' }}>
        {w && <span>{differs ? `${w.ro}: ` : ''}{w.n === 1 ? 'only here in this text' : `${w.n} times in this text`}</span>}
        {item ? (
          <span className={`pill ${item.status}`}>{item.status === 'new' ? 'in your lessons, not started' : item.status}</span>
        ) : (
          w && !w.name && <span className="pill">not in your lessons</span>
        )}
      </div>
      {!tok.g &&
        tok.p?.map((id) => {
          const p = PATTERN_BY_ID[id]
          return p ? (
            <div key={id} className="grammar-row">
              <b className="small">
                {p.name} <span className="faint">· spotted</span>
              </b>
              <p className="small">{p.explain}</p>
            </div>
          ) : null
        })}
      {showSentenceLink && (
        <a className="btn small" style={{ alignSelf: 'flex-start' }} href={href('input', text.id, String(pick.s))}>
          Break down this {text.kind === 'song' ? 'line' : 'sentence'} ›
        </a>
      )}
    </div>
  )
}
