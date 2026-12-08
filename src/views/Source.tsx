// A video or song behind a quest line: the player (once its YouTube link is in quests.json), and
// its parts in order.

import { QUESTLINES } from '../lib/content'
import { href } from '../lib/router'

/** The YouTube video id from a watch, short, youtu.be or embed link. */
export function youtubeId(url: string): string {
  const m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(url)
  return m ? m[1] : ''
}

export default function Source({ setId }: { setId?: string }) {
  const line = setId ? QUESTLINES[setId] : undefined
  const src = line?.source
  if (!setId || !line || !src) {
    return (
      <div className="card">
        <h2>No video or song here</h2>
        <a href={href('quests')}>Back to quests</a>
      </div>
    )
  }
  const vid = youtubeId(src.url)
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <div className="stack" style={{ gap: '0.1rem' }}>
          <span className="section-title">{src.kind}</span>
          <h1>{line.title}</h1>
          {(src.by || src.minutes > 0) && <span className="muted small">{[src.by, src.minutes ? `${src.minutes} min` : ''].filter(Boolean).join(' · ')}</span>}
        </div>
        <div className="row" style={{ gap: '0.4rem' }}>
          <a className="btn" href={href('input', setId)}>
            Read the {src.kind === 'song' ? 'lyrics' : 'transcript'}
          </a>
          <a className="btn" href={href('quests', setId)}>
            Quest line
          </a>
        </div>
      </div>
      {vid ? (
        <div className="embed">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${vid}?cc_load_policy=1&cc_lang_pref=te&rel=0`}
            title={line.title}
            allow="encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : (
        <div className="embed empty">
          <p>
            No link yet. Add the YouTube link as <code>source.url</code> in <code>content/sets/{setId}/quests.json</code>.
          </p>
        </div>
      )}
      {src.parts.length > 0 && (
        <section className="card stack" style={{ gap: '0.25rem' }}>
          <h3>{src.kind === 'song' ? 'Its parts' : 'Chapters'}</h3>
          <ol className="parts">
            {src.parts.map((p, i) => (
              <li key={i}>
                <span className="n">{i + 1}</span>
                <div className="stack" style={{ gap: '0.15rem' }}>
                  <b>{p.title}</b>
                  {p.sub && <span className="muted small">{p.sub}</span>}
                  {p.text && <span className="small">{p.text}</span>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
