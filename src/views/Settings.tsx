import { useRef, useState } from 'react'
import { getClientId, signIn, signOut, useAuth } from '../lib/google'
import { importFiles } from '../lib/importer'
import { folderUrl } from '../lib/drive'
import { sheetUrl } from '../lib/sheets'
import { importContent, resetLocalData, updateSettings, useStore } from '../lib/store'
import { createSheetAndSync, syncNow, useSyncStatus } from '../lib/useSync'

function GoogleSection() {
  const auth = useAuth()
  const sync = useSyncStatus()
  const settings = useStore((s) => s.settings)
  const lastSync = useStore((s) => s.lastSync)
  const configured = !!getClientId()
  const signedIn = auth.status === 'signed-in'
  const busy = sync.state === 'syncing'

  let body
  if (!configured) {
    body = (
      <div className="notice">
        Google sign-in isn't switched on for this site yet. It needs a one-time setup in Google Cloud (see the README), after
        which this becomes a normal “Sign in with Google” button.
      </div>
    )
  } else if (!signedIn) {
    body = (
      <div className="row">
        <button className="btn primary" onClick={() => void signIn()} disabled={auth.status === 'signing-in'}>
          {auth.status === 'signing-in' ? 'Waiting for Google…' : 'Sign in with Google'}
        </button>
        {settings.spreadsheetTitle && <span className="muted small">Last used: {settings.spreadsheetTitle}</span>}
      </div>
    )
  } else if (sync.state === 'needs-sheet') {
    body = (
      <div className="stack" style={{ gap: '0.75rem' }}>
        <div className="notice">
          You're signed in, but there's no Lattice sheet in your Drive yet. Create it once; every browser you sign in from will
          then use that same sheet.
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => void createSheetAndSync()} disabled={busy}>
            Create my Lattice sheet
          </button>
          <button className="btn ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    )
  } else {
    body = (
      <div className="stack" style={{ gap: '0.75rem' }}>
        {settings.spreadsheetId && (
          <p>
            Saving to{' '}
            <a href={sheetUrl(settings.spreadsheetId)} target="_blank" rel="noopener noreferrer">
              <b>{settings.spreadsheetTitle || 'your Lattice sheet'}</b> ↗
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
        <div className="row">
          <button className="btn primary" onClick={() => void syncNow()} disabled={busy}>
            {busy ? 'Syncing…' : 'Sync now'}
          </button>
          <button className="btn ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
        {lastSync && <p className="faint small">Last synced {new Date(lastSync).toLocaleString()}</p>}
      </div>
    )
  }

  return (
    <section className="card stack">
      <div className="spread">
        <h2>Google Sheets</h2>
        {signedIn ? <span className="pill mature">Signed in</span> : <span className="pill">Signed out</span>}
      </div>
      <p className="muted small">
        Your progress is saved to one sheet in your own Google Drive, the same sheet from every browser, so other tools (like an
        AI agent with access to your Drive) can read it too. It lives in a <b>Lattice</b> folder in your Drive, with Audio, Sets
        and Game subfolders for what comes next. Lattice can only open files it created; it can't see anything else in your Drive.
      </p>
      {auth.error && <div className="notice err">{auth.error}</div>}
      {sync.error && <div className="notice err">{sync.error}</div>}
      {body}
    </section>
  )
}

function ImportSection() {
  const [over, setOver] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const handle = async (files: FileList | null) => {
    if (!files?.length) return
    try {
      const r = await importFiles([...files])
      const out = importContent(r.set, r.items, r.pages)
      const again = out.revisited ? ` ${out.revisited} you'd already met were linked to this set and kept their progress.` : ''
      setMsg({ ok: true, text: `Imported ${r.summary}: ${out.added} new.${again}` })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }

  return (
    <section className="card stack">
      <h2>Import a study set</h2>
      <p className="muted small">
        Drop one study-set workbook (<code>.xlsx</code> with Words and Sentences sheets), or the notebook export{' '}
        <code>.zip</code>. Each import is dated and kept as a set. Words you already have are matched by their script and
        keep their progress. Re-importing the same set updates it.{' '}
        <a href="https://github.com/joshparker11/lattice/blob/main/docs/IMPORT_FORMAT.md" target="_blank" rel="noopener noreferrer">
          Format guide ↗
        </a>
      </p>
      <div
        className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void handle(e.dataTransfer.files)
        }}
      >
        <p>Drop files here, or</p>
        <button className="btn" style={{ marginTop: '0.5rem' }} onClick={() => input.current?.click()}>
          Choose files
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
      {msg && <div className={`notice ${msg.ok ? 'ok' : 'err'}`}>{msg.text}</div>}
    </section>
  )
}

function StudySection() {
  const settings = useStore((s) => s.settings)
  return (
    <section className="card stack">
      <h2>Study</h2>
      <label className="field" style={{ maxWidth: 220 }}>
        New cards per day
        <input
          className="input"
          type="number"
          min={0}
          max={200}
          value={settings.newPerDay}
          onChange={(e) => updateSettings({ newPerDay: Math.max(0, Number(e.target.value) || 0) })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={settings.showRomanOnFront}
          onChange={(e) => updateSettings({ showRomanOnFront: e.target.checked })}
        />
        Show romanization on the front of Telugu → English cards
      </label>
    </section>
  )
}

function DataSection() {
  const counts = {
    items: useStore((s) => Object.keys(s.items).length),
    log: useStore((s) => s.log.length),
  }
  const [confirming, setConfirming] = useState(false)
  return (
    <section className="card stack">
      <h2>This device</h2>
      <p className="muted small">
        A copy of everything is cached in this browser so the app works offline ({counts.items} items, {counts.log} reviews). Clearing it
        does not touch your Google Sheet.
      </p>
      <div className="row">
        {confirming ? (
          <>
            <button className="btn danger" onClick={() => (resetLocalData(), setConfirming(false))}>
              Yes, clear the local copy
            </button>
            <button className="btn ghost" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button className="btn ghost danger" onClick={() => setConfirming(true)}>
            Clear local copy…
          </button>
        )}
      </div>
    </section>
  )
}

export default function Settings() {
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <h1>Settings</h1>
      <GoogleSection />
      <ImportSection />
      <StudySection />
      <DataSection />
    </div>
  )
}
