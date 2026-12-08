// The Input tab: everything you read and listen to. Graded stories (from the repo, or private ones
// you import or paste), and the transcripts and songs behind the quest lines.

import { useEffect, useMemo, useState } from 'react'
import { audioMode } from '../lib/audio'
import { QUESTLINES } from '../lib/content'
import { importText, loadText, useLibrary, useWordStatus, type InputEntry } from '../lib/input'
import { coverage, type Coverage } from '../lib/reader'
import { href } from '../lib/router'
import { getState, useStore } from '../lib/store'
import { storyPrompt, suggestLevel } from '../lib/stories'
import { dateKey } from '../lib/store'

/** Coverage for each text in the list (private ones are loaded from this device). */
function useCoverages(entries: InputEntry[]): Record<string, Coverage> {
  const { statusOf } = useWordStatus()
  const [out, setOut] = useState<Record<string, Coverage>>({})
  const ids = entries.filter((e) => e.where !== 'drive').map((e) => e.id).join('|')
  useEffect(() => {
    let live = true
    void (async () => {
      const next: Record<string, Coverage> = {}
      for (const id of ids.split('|').filter(Boolean)) {
        const t = await loadText(id).catch(() => undefined)
        if (t) next[id] = coverage(t, statusOf)
      }
      if (live) setOut(next)
    })()
    return () => {
      live = false
    }
  }, [ids, statusOf])
  return out
}

function Row({ e, cov }: { e: InputEntry; cov?: Coverage }) {
  const pct = cov?.tokens ? Math.round((100 * (cov.known + cov.learning)) / cov.tokens) : undefined
  return (
    <a className="input-row" href={href('input', e.id)}>
      <div className="stack" style={{ gap: '0.1rem' }}>
        <b>{e.title}</b>
        <span className="small muted">
          {[e.titleEn !== e.title && e.titleEn, e.sentences ? `${e.sentences} ${e.kind === 'song' ? 'lines' : 'sentences'}` : '', e.where === 'drive' ? 'in your Drive' : e.where === 'device' ? 'private' : '']
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {cov && pct !== undefined && (
        <div className={`cov ${pct >= 95 ? 'good' : pct >= 85 ? 'ok' : 'hard'}`} title={`${cov.newWords} new words`}>
          <b>{pct}%</b>
          <span>{cov.newWords} new</span>
        </div>
      )}
    </a>
  )
}

export default function InputLibrary() {
  const all = useLibrary()
  const covs = useCoverages(all)
  const media = Object.entries(QUESTLINES).filter(([, l]) => l.source)
  const mediaIds = new Set(media.map(([id]) => id))
  const stories = all.filter((e) => !mediaIds.has(e.id))
  const levels = [...new Set(stories.map((e) => e.level ?? 0))].sort((a, b) => a - b)
  const [msg, setMsg] = useState('')

  async function take(raw: string) {
    setMsg('')
    try {
      const { text, drive } = await importText(raw)
      setMsg(`Added "${text.title}"${drive ? '' : " on this device (the Drive copy didn't go through; connect Google and import again to share it)"}.`)
      return true
    } catch (e) {
      setMsg((e as Error).message)
      return false
    }
  }

  return (
    <div className="stack">
      <div className="stack" style={{ gap: '0.2rem' }}>
        <h1>Input</h1>
        <p className="muted small">
          Stories and transcripts to read and listen to. Tap any word for its meaning and sound. The percentage is how much of the text you
          already know or are learning: 95% and up reads comfortably.
        </p>
        {audioMode() === 'none' && (
          <p className="small">
            <a href={href('settings')}>Add an Azure voice in Settings</a> to hear the stories: this device has no Telugu voice of its own.
          </p>
        )}
      </div>

      {levels.map((lv) => (
        <section key={lv} className="card stack" style={{ gap: '0.25rem' }}>
          <span className="section-title">{lv ? `Level ${lv}` : 'Other texts'}</span>
          {stories
            .filter((e) => (e.level ?? 0) === lv)
            .map((e) => (
              <Row key={e.id} e={e} cov={covs[e.id]} />
            ))}
        </section>
      ))}
      {stories.length === 0 && <p className="muted">No stories yet. Write one below.</p>}

      <section className="card stack" style={{ gap: '0.25rem' }}>
        <span className="section-title">Videos and songs</span>
        {media.map(([id, l]) => {
          const e = all.find((x) => x.id === id)
          return e ? (
            <Row key={id} e={e} cov={covs[id]} />
          ) : (
            <a key={id} className="input-row" href={href('input', id)}>
              <div className="stack" style={{ gap: '0.1rem' }}>
                <b>{l.title}</b>
                <span className="small muted">{l.source!.kind} · the text needs importing on this device</span>
              </div>
            </a>
          )
        })}
      </section>

      <NewStory existing={all.map((e) => e.id)} />

      <section className="card stack" style={{ gap: '0.6rem' }}>
        <h3>Add a text</h3>
        <p className="small muted">
          A story's JSON (story/1) or a transcript file from <code>scripts/reader.ts</code> (reader/1). It stays private: on this device and in your Drive.
          Stories for everyone go in the repo instead, as <code>content/input/&lt;id&gt;.story.json</code>.
        </p>
        <PasteBox onTake={take} />
        <label className="btn" style={{ alignSelf: 'flex-start' }}>
          Import a file
          <input
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(ev) => {
              const f = ev.target.files?.[0]
              if (f) void f.text().then(take)
              ev.target.value = ''
            }}
          />
        </label>
        {msg && <p className="small">{msg}</p>}
      </section>
    </div>
  )
}

function PasteBox({ onTake }: { onTake: (raw: string) => Promise<boolean> }) {
  const [raw, setRaw] = useState('')
  return (
    <div className="stack" style={{ gap: '0.4rem' }}>
      <textarea className="input mono" rows={4} placeholder="Paste a story's JSON here" value={raw} onChange={(e) => setRaw(e.target.value)} />
      <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!raw.trim()} onClick={() => void onTake(raw).then((ok) => ok && setRaw(''))}>
        Add the pasted story
      </button>
    </div>
  )
}

function NewStory({ existing }: { existing: string[] }) {
  const known = useStore((s) => Object.values(s.items).filter((i) => i.kind === 'word' && (i.status === 'review' || i.status === 'mature')).length)
  const [level, setLevel] = useState(() => suggestLevel(known))
  const [topic, setTopic] = useState('')
  const [include, setInclude] = useState('')
  const [copied, setCopied] = useState(false)
  const prompt = useMemo(
    () => storyPrompt(getState(), { level, topic, include, existing, date: dateKey() }),
    // getState() is read when the inputs change; the word lists don't need to be live here.
    [level, topic, include, existing],
  )

  return (
    <section className="card stack" style={{ gap: '0.6rem' }}>
      <h3>Write a new story</h3>
      <p className="small muted">
        This builds a prompt with the story rules and your word lists. Give it to Claude (or any agent), then paste the JSON it writes into “Add a text” below, or
        save it in the repo as <code>content/input/&lt;id&gt;.story.json</code>.
      </p>
      <div className="row" style={{ gap: '0.6rem' }}>
        <label className="row small" style={{ gap: '0.35rem' }}>
          Level
          <select className="input" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
            {[1, 2, 3, 4].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <input className="input" style={{ flex: 1, minWidth: '12rem' }} placeholder="Topic (optional): a trip to the market…" value={topic} onChange={(e) => setTopic(e.target.value)} />
      </div>
      <input className="input" placeholder="Words to bring in (optional): vanta, intiki…" value={include} onChange={(e) => setInclude(e.target.value)} />
      <div className="row" style={{ gap: '0.5rem' }}>
        <button
          className="btn primary"
          onClick={() =>
            void navigator.clipboard.writeText(prompt).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          {copied ? 'Copied' : 'Copy the prompt'}
        </button>
        <span className="small muted">{Math.round(prompt.length / 1000)}k characters</span>
      </div>
      <details>
        <summary className="small muted">See the prompt</summary>
        <pre className="prompt-preview small">{prompt}</pre>
      </details>
    </section>
  )
}
