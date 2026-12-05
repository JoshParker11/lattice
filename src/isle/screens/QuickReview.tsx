// Quick review: everything due, on every island, with no 3D world at all. For two-minute
// sessions on the phone.

import { useEffect } from 'react'
import { href } from '../../lib/router'
import { syncNow } from '../../lib/useSync'
import { useAuth } from '../../lib/google'
import { DeckTop, Interlude, SvgDefs, useParchment } from '../kit'
import { dueCards, ReviewCard, useSession } from '../review'

export default function QuickReview() {
  useParchment('ledger-page')
  const signedIn = useAuth().status === 'signed-in'
  const s = useSession(() => dueCards(() => true), 'srs')
  const finished = !s.card || !s.item
  useEffect(() => {
    if (finished && s.done && signedIn) void syncNow()
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ledger quick">
      <SvgDefs />
      <div className="quick-top">
        <a className="btn sm" href={href('isle')}>
          ⛵ Island
        </a>
        <a className="btn sm ghost" href={href('ledger')}>
          Ledger
        </a>
      </div>
      {finished ? (
        <article className="parchment frame ledger-book">
          <Interlude title={s.done ? 'All caught up' : 'Nothing due'} sub="quick review" seal={<><span className="glyph">✓</span>{s.done || '—'}</>} sealClass="gold">
            <p>{s.done ? `${s.done} answers, ${s.again} to see again soon.` : 'Every island is watered and the shores are clear.'}</p>
            <div className="actions">
              <a className="btn sea" href={href('isle')}>
                To the island
              </a>
            </div>
          </Interlude>
        </article>
      ) : (
        <div className="quick-card">
          <DeckTop kicker="Quick review" sub={`${s.left} due`} progress={s.done / Math.max(1, s.total)} />
          <ReviewCard key={s.turn} card={s.card!} item={s.item!} mode="srs" onGrade={s.grade} />
        </div>
      )}
    </div>
  )
}
