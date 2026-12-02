import { useRef, useState } from 'react'
import { getClientId, signIn, signOut, useAuth } from '../lib/google'
import { importFiles } from '../lib/importer'
import { sheetUrl } from '../lib/sheets'
import { importContent, resetLocalData, updateSettings, useStore } from '../lib/store'
import { syncNow, useSyncStatus } from '../lib/useSync'

const ORIGINS = ['http://localhost:5173', 'https://joshparker11.github.io']

function GoogleSection() {
  const auth = useAuth()
  const sync = useSyncStatus()
  const settings = useStore((s) => s.settings)
  const lastSync = useStore((s) => s.lastSync)
  const builtInId = !!import.meta.env.VITE_GOOGLE_CLIENT_ID
  const [draftId, setDraftId] = useState(settings.clientId)
  const hasClientId = !!getClientId()
  const signedIn = auth.status === 'signed-in'

  return (
    <section className="card stack">
      <div className="spread">
        <h2>Google Sheets</h2>
        {signedIn ? <span className="pill mature">Connected</span> : <span className="pill">Not connected</span>}
      </div>
      <p className="muted small">
        Lattice keeps your words, sentences, notebook pages and review history in a spreadsheet named{' '}
        <b>Lattice — Language Hub</b> in your Google Drive. It can only see spreadsheets it created itself, nothing else in your Drive.
        Your sign-in lasts for this browser tab only and is never stored.
      </p>

      {!builtInId && (
        <div className="stack" style={{ gap: '0.5rem' }}>
          <label className="field">
            OAuth client ID
            <input
              className="input"
              placeholder="1234567890-abc….apps.googleusercontent.com"
              value={draftId}
              onChange={(e) => setDraftId(e.target.value.trim())}
            />
          </label>
          <div className="row">
            <button className="btn" disabled={draftId === settings.clientId} onClick={() => updateSettings({ clientId: draftId })}>
              Save client ID
            </button>
            <span className="faint small">A client ID is public, not a password. See setup steps below.</span>
          </div>
        </div>
      )}

      {auth.error && <div className="notice err">{auth.error}</div>}
      {sync.error && <div className="notice err">{sync.error}</div>}

      <div className="row">
        {signedIn ? (
          <>
            <button className="btn primary" onClick={() => void syncNow()} disabled={sync.state === 'syncing'}>
              {sync.state === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
            {settings.spreadsheetId && (
              <a className="btn" href={sheetUrl(settings.spreadsheetId)} target="_blank" rel="noopener noreferrer">
                Open the sheet ↗
              </a>
            )}
            <button className="btn ghost" onClick={signOut}>
              Disconnect
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={() => void signIn()} disabled={!hasClientId || auth.status === 'signing-in'}>
            {auth.status === 'signing-in' ? 'Waiting for Google…' : auth.wasConnected ? 'Reconnect Google' : 'Sign in with Google'}
          </button>
        )}
      </div>
      {lastSync && <p className="faint small">Last synced {new Date(lastSync).toLocaleString()}</p>}

      <details>
        <summary>One-time Google Cloud setup (about 5 minutes)</summary>
        <ol className="steps">
          <li>
            Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud Console</a> and
            create a project (e.g. “Lattice”).
          </li>
          <li>
            Under <b>APIs &amp; Services → Library</b>, enable the <b>Google Sheets API</b> and the <b>Google Drive API</b>.
          </li>
          <li>
            Under <b>Google Auth Platform</b> (OAuth consent screen): choose <b>External</b>, fill in the app name and your email, and add
            yourself under <b>Test users</b>. Leave it in Testing mode; only listed test users can sign in.
          </li>
          <li>
            Add the scope <code>…/auth/drive.file</code> under <b>Data access</b>.
          </li>
          <li>
            Under <b>Clients</b>, create an OAuth client ID of type <b>Web application</b>. Add these <b>Authorized JavaScript origins</b>:{' '}
            {ORIGINS.map((o, i) => (
              <span key={o}>
                {i > 0 && ' and '}
                <code>{o}</code>
              </span>
            ))}
            . No redirect URIs are needed.
          </li>
          <li>Paste the client ID above (or set <code>VITE_GOOGLE_CLIENT_ID</code> in <code>.env.local</code>) and sign in.</li>
        </ol>
      </details>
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
      importContent(r.items, r.pages)
      setMsg({ ok: true, text: `Imported ${r.summary}. Review progress for existing items was kept.` })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }

  return (
    <section className="card stack">
      <h2>Import notebook export</h2>
      <p className="muted small">
        Drop the <code>telugu-notebook-export.zip</code>, or its <code>vocab.csv</code>, <code>sentences.csv</code> and{' '}
        <code>verb-seed-trees.json</code>. Re-importing updates content and keeps your review history.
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
          accept=".zip,.csv,.json"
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
