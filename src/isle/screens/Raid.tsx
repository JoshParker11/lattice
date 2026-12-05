// The raid: words you're learning wash up as monsters when they're due. Recognition only
// (Telugu → English), on the SRS, in waves you can stop between.

import { useEffect, useState } from 'react'
import { markFlag } from '../../game/quests'
import { DeckTop, Interlude, Seal } from '../kit'
import { dueCards, ReviewCard, useSession } from '../review'
import { inSet } from './Market'

const WAVE = 12

export function Raid({ setId, onClose, onMarket }: { setId: string; onClose: () => void; onMarket: () => void }) {
  const s = useSession(() => dueCards((c, i) => c.direction === 'recognize' && i.kind === 'word' && inSet(i, setId)), 'srs')
  const [waveStart, setWaveStart] = useState(0)
  const wave = Math.floor(waveStart / WAVE) + 1
  const cleared = !s.card && s.done > 0
  useEffect(() => {
    if (cleared) markFlag(`raid:${setId}`)
  }, [cleared, setId])
  if (!s.card || !s.item)
    return s.done ? (
      <Interlude title="The shore is clear" sub="every raider sent packing" seal={<><span className="glyph">✓</span>Raid</>} sealClass="gold">
        <p>
          {s.done} answers, {s.again} to see again. Every word you reviewed woke its villager.
        </p>
        <div className="actions">
          <button className="btn sea" onClick={onMarket}>
            To the market
          </button>
        </div>
      </Interlude>
    ) : (
      <Interlude title="All quiet on the shore" sub="the raid">
        <p>No words are due. Monsters only come for words when they're due.</p>
        <div className="actions">
          <button className="btn" onClick={onMarket}>
            To the market
          </button>
        </div>
      </Interlude>
    )
  if (s.done - waveStart >= WAVE && s.left > 4)
    return (
      <Interlude title={`Wave ${wave} cleared`} sub={`${s.left} still on the shore`} seal={<><span className="glyph">{wave}</span>wave</>}>
        <p className="muted">Stopping here is fine. The rest wait on the shore, and nothing is lost.</p>
        <div className="actions">
          <button className="btn" onClick={onClose}>
            Stop here
          </button>
          <Seal glyph="⚔" label="Next wave" onClick={() => setWaveStart(s.done)} />
        </div>
      </Interlude>
    )
  const monster = s.card.lapses >= 3 ? '✹ Stubborn monster' : '✹ Raider'
  return (
    <div>
      <DeckTop kicker={`Raid · wave ${wave}`} sub={`${s.left} on the shore`} progress={s.done / Math.max(1, s.total)} />
      <ReviewCard key={s.turn} card={s.card} item={s.item} mode="srs" chip={<span className="chip monster">{monster}</span>} onGrade={s.grade} />
    </div>
  )
}
