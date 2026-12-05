// The Ship's ledger: Google sign-in and sync, importing study sets (each one raises an island),
// settings, every word and sentence, and this device's copy. Replaces Lattice's Settings and
// Library pages; the classic pages stay reachable under #/classic until the slice is done.

import { useMemo, useRef, useState } from 'react'
import { folderUrl } from '../../lib/drive'
import { getClientId, signIn, signOut, useAuth } from '../../lib/google'
import { importFiles } from '../../lib/importer'
import { href } from '../../lib/router'
import { sheetUrl } from '../../lib/sheets'
import { formatInterval } from '../../lib/srs'
import { cardsFor, getState, importContent, markKnown, resetLocalData, saveIsland, setSuspended, updateSettings, useStore } from '../../lib/store'
import type { IslandManifest, Item } from '../../lib/types'
import { createSheetAndSync, syncNow, useSyncStatus } from '../../lib/useSync'
import { Corners, Head, SvgDefs, useParchment } from '../kit'

const TABS = [
  ['sync', 'Sync'],
  ['import', 'Import'],
  ['words', 'Words'],
  ['settings', 'Settings'],
  ['device', 'This device'],
] as const
type Tab = (typeof TABS)[number][0]

export default function Ledger({ tab: initial }: { tab?: string }) {
  useParchment('ledger-page')
  const [tab, setTab] = useState<Tab>((TABS.find(([t]) => t === initial)?.[0] as Tab) ?? 'sync')
  return (
    <div className="ledger">
      <SvgDefs />
      <article className="parchment frame ledger-book">
        <Corners />
        <div className="rowx">
          <div>
            <div className="kicker">Telugu Isle</div>
            <h1 className="title">The ship's ledger</h1>
          </div>
          <a className="btn sea" href={href('isle')}>
            ⛵ Back to the island
          </a>
        </div>
        <div className="seg ledger-tabs">
          {TABS.map(([t, label]) => (
            <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </div>
        <div className="rule" />
        {tab === 'sync' && <SyncTab />}
        {tab === 'import' && <ImportTab />}
        {tab === 'words' && <WordsTab />}
        {tab === 'settings' && <SettingsTab />}
        {tab === 'device' && <DeviceTab />}
      </article>
    </div>
  )
}

function SyncTab() {
  const auth = useAuth()
  const sync = useSyncStatus()
  const settings = useStore((s) => s.settings)
  const lastSync = useStore((s) => s.lastSync)
  const signedIn = auth.status === 'signed-in'
  const busy = sync.state === 'syncing'
  return (
    <section>
      <Head title="Google Drive" sub={signedIn ? 'signed in' : 'signed out'} />
      <p className="need">
        Everything you learn is kept in one sheet in your own Google Drive, in a <b>Lattice</b> folder with Audio, Sets and Game. The game
        save is backed up there too. The app can only open files it created.
      </p>
      {auth.error && <p className="ledger-err">{auth.error}</p>}
      {sync.error && <p className="ledger-err">{sync.error}</p>}
      {!getClientId() ? (
        <p>Google sign-in isn't set up for this site.</p>
      ) : !signedIn ? (
        <div className="actions">
          <button className="btn sea" onClick={() => void signIn()} disabled={auth.status === 'signing-in'}>
            {auth.status === 'signing-in' ? 'Waiting for Google…' : 'Sign in with Google'}
          </button>
          {settings.spreadsheetTitle && <span className="muted">Last used: {settings.spreadsheetTitle}</span>}
        </div>
      ) : sync.state === 'needs-sheet' ? (
        <>
          <p>You're signed in, but your Drive has no Lattice sheet yet. Create it once; every device then uses the same one.</p>
          <div className="actions">
            <button className="btn sea" onClick={() => void createSheetAndSync()} disabled={busy}>
              Create my Lattice sheet
            </button>
            <button className="btn ghost" onClick={signOut}>
              Sign out
            </button>
          </div>
        </>
      ) : (
        <>
          {settings.spreadsheetId && (
            <p>
              Saving to{' '}
              <a href={sheetUrl(settings.spreadsheetId)} target="_blank" rel="noopener noreferrer">
                {settings.spreadsheetTitle || 'your Lattice sheet'} ↗
              </a>
              {settings.driveFolderId && (
                <>
                  {' '}in the{' '}
                  <a href={folderUrl(settings.driveFolderId)} target="_blank" rel="noopener noreferrer">
                    Lattice folder ↗
                  </a>
                </>
              )}
            </p>
          )}
          <div className="actions">
            <button className="btn sea" onClick={() => void syncNow()} disabled={busy}>
              {busy ? 'Syncing…' : 'Sync now'}
            </button>
            <button className="btn ghost" onClick={signOut}>
              Sign out
            </button>
          </div>
          {lastSync && <p className="need">Last synced {new Date(lastSync).toLocaleString()}</p>}
        </>
      )}
    </section>
  )
}

function ImportTab() {
  const input = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string; setId?: string } | null>(null)
  const handle = async (files: FileList | null) => {
    if (!files?.length) return
    try {
      // An island file (lesson book, quests, pictures) rather than a study set.
      const island = [...files].find((f) => /\.json$/i.test(f.name) && /island/i.test(f.name))
      if (island) {
        const m = JSON.parse(await island.text()) as IslandManifest
        if (!m.setId) throw new Error('This island file has no setId: which study set is it for?')
        saveIsland(m)
        const title = m.title ?? getState().sets[m.setId]?.title ?? m.setId
        setMsg({ ok: true, text: `Island file for ${title}: ${m.book?.length ?? 0} book pages, ${m.quests?.length ?? 0} quests.`, setId: m.setId })
        return
      }
      const r = await importFiles([...files])
      const out = importContent(r.set, r.items, r.pages)
      const again = out.revisited ? ` ${out.revisited} you'd already met kept their progress.` : ''
      setMsg({ ok: true, text: `Imported ${r.summary}: ${out.added} new.${again}`, setId: r.set.id })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }
  return (
    <section>
      <Head title="A new island" sub="import a study set" />
      <p className="need">
        Pick one study-set workbook (<code>.xlsx</code> with Words and Sentences sheets) or the notebook export <code>.zip</code>. Each set
        rises as its own island. An island file (<code>…island.json</code>) adds a lesson book and quests to an island. Words you already have keep their progress; re-importing a set updates it.{' '}
        <a href="https://github.com/joshparker11/lattice/blob/main/docs/IMPORT_FORMAT.md" target="_blank" rel="noopener noreferrer">
          Format guide ↗
        </a>
      </p>
      <div className="actions">
        <button className="btn sea" onClick={() => input.current?.click()}>
          Choose a file
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept=".xlsx,.zip,.csv,.json"
          hidden
          onChange={(e) => {
            void handle(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {msg && (
        <p className={msg.ok ? 'hand' : 'ledger-err'}>
          {msg.text}{' '}
          {msg.setId && (
            <a className="btn sm" href={href('isle', msg.setId)}>
              Sail there
            </a>
          )}
        </p>
      )}
    </section>
  )
}

function WordDetail({ item }: { item: Item }) {
  const state = useStore((s) => s)
  const cards = cardsFor(item.id, state)
  const history = state.history.filter((h) => h.itemId === item.id)
  return (
    <div className="ledger-detail">
      {item.hint && <p className="need">Hint: {item.hint}</p>}
      {item.gloss && <p className="need">Gloss: {item.gloss}</p>}
      {item.notes && <p className="need">{item.notes}</p>}
      {cards.map((c) => (
        <p key={c.id} className="need">
          {c.direction === 'recognize' ? 'Telugu → English' : 'English → Telugu'}:{' '}
          {c.state === 'new' ? 'not started' : `${c.state} · ${c.reps} reviews · ${c.lapses} lapses · next in ${formatInterval(c)}`}
        </p>
      ))}
      {history.length > 0 && (
        <p className="need" style={{ whiteSpace: 'pre-line' }}>
          {history.map((h) => `${h.ts.slice(0, 10)}  ${h.event === 'status' ? h.detail : `${h.event} · ${state.sets[h.setId]?.title ?? h.setId}`}`).join('\n')}
        </p>
      )}
      <div className="actions">
        {item.status !== 'mature' && (
          <button className="btn sm" onClick={() => markKnown([item.id])}>
            Mark known
          </button>
        )}
        <button className="btn sm ghost" onClick={() => setSuspended(item.id, !item.suspended)}>
          {item.suspended ? 'Unsuspend' : 'Suspend from reviews'}
        </button>
      </div>
    </div>
  )
}

function WordsTab() {
  const items = useStore((s) => s.items)
  const sets = useStore((s) => s.sets)
  const [q, setQ] = useState('')
  const [setId, setSetId] = useState('')
  const [kind, setKind] = useState<'all' | 'word' | 'sentence'>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState(80)
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return Object.values(items)
      .filter((i) => kind === 'all' || i.kind === kind)
      .filter((i) => !setId || i.sets.split(';').some((x) => x.trim() === setId))
      .filter((i) => !needle || `${i.target} ${i.rom} ${i.en}`.toLowerCase().includes(needle))
      .sort((a, b) => a.rom.localeCompare(b.rom))
  }, [items, q, kind, setId])
  return (
    <section>
      <div className="rowx" style={{ flexWrap: 'wrap' }}>
        <input className="pick" style={{ flex: '1 1 12rem' }} placeholder="Search Telugu, romanization or English…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="pick" value={setId} onChange={(e) => setSetId(e.target.value)}>
          <option value="">Every island</option>
          {Object.values(sets).map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <div className="seg">
          {(['all', 'word', 'sentence'] as const).map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : k === 'word' ? 'Words' : 'Sentences'}
            </button>
          ))}
        </div>
      </div>
      <p className="need">{list.length} shown</p>
      <ul className="list">
        {list.slice(0, limit).map((i) => (
          <li key={i.id}>
            <div className="rowx" style={{ cursor: 'pointer' }} onClick={() => setOpen(open === i.id ? null : i.id)}>
              <span>
                <span className="ro" style={{ fontSize: 18 }}>
                  {i.rom}
                </span>{' '}
                <span className="te">{i.target}</span>
                <br />
                <span className="muted">{i.en}</span>
              </span>
              <span className="chip">{i.status === 'mature' ? 'known' : i.status}</span>
            </div>
            {open === i.id && <WordDetail item={i} />}
          </li>
        ))}
      </ul>
      {list.length > limit && (
        <button className="btn" onClick={() => setLimit((l) => l + 80)}>
          Show more
        </button>
      )}
    </section>
  )
}

function SettingsTab() {
  const s = useStore((st) => st.settings)
  return (
    <section className="ledger-settings">
      <Head title="Settings" sub="how the island teaches" />
      <label className="rowx">
        <span>
          Show the Telugu script on cards
          <br />
          <span className="need">Romanization is always shown.</span>
        </span>
        <input type="checkbox" checked={s.showScript} onChange={(e) => updateSettings({ showScript: e.target.checked })} />
      </label>
      <label className="rowx">
        <span>
          Play audio automatically
          <br />
          <span className="need">Uses your browser's Telugu voice until the Azure voice is set up.</span>
        </span>
        <input type="checkbox" checked={s.autoplay} onChange={(e) => updateSettings({ autoplay: e.target.checked })} />
      </label>
      <label className="rowx">
        <span>
          Trees you can plant per day
          <br />
          <span className="need">Each tree is its sentences in both directions (a 4-sentence tree is 8 new cards).</span>
        </span>
        <input className="pick" type="number" min={1} max={50} style={{ width: 80 }} value={s.treesPerDay} onChange={(e) => updateSettings({ treesPerDay: Math.max(1, Number(e.target.value) || 1) })} />
      </label>
    </section>
  )
}

function DeviceTab() {
  const items = useStore((s) => Object.keys(s.items).length)
  const log = useStore((s) => s.log.length)
  const [confirming, setConfirming] = useState(false)
  return (
    <section>
      <Head title="This device" sub="the local copy" />
      <p className="need">
        A copy of everything is kept in this browser so the island works offline ({items} items, {log} reviews). Clearing it doesn't touch
        your Google sheet.
      </p>
      <div className="actions">
        {confirming ? (
          <>
            <button className="btn ink" onClick={() => (resetLocalData(), setConfirming(false))}>
              Yes, clear the local copy
            </button>
            <button className="btn ghost" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button className="btn ghost" onClick={() => setConfirming(true)}>
            Clear local copy…
          </button>
        )}
      </div>
      <p className="need">
        The classic Lattice pages (notebook, plain review) are still here while the island is being built:{' '}
        <a href={href('today')}>open classic Lattice</a>.
      </p>
    </section>
  )
}
