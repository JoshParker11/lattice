import { useState } from 'react'
import { AudioError, audioMode, playText, setTts, useTts, VOICES } from '../lib/audio'
import { getClientId, signIn, signOut, useAuth } from '../lib/google'
import { CONTENT } from '../lib/content'
import { folderUrl } from '../lib/drive'
import { sheetUrl } from '../lib/sheets'
import { applyContent, resetLocalData, updateSettings, useStore } from '../lib/store'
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

function NumberField({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      {label}
      <input
        className="input"
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.min(max, Math.max(0, Number(e.target.value) || 0)))}
      />
    </label>
  )
}

function StudySection() {
  const settings = useStore((s) => s.settings)
  return (
    <section className="card stack">
      <h2>Study</h2>
      <div className="grid-2">
        <NumberField label="New words a day" value={settings.newPerDay} max={200} onChange={(v) => updateSettings({ newPerDay: v })} />
        <NumberField label="New sentences a day" value={settings.newSentencesPerDay} max={100} onChange={(v) => updateSettings({ newSentencesPerDay: v })} />
        <NumberField label="Sentences to shadow a day" value={settings.shadowSentences} max={20} onChange={(v) => updateSettings({ shadowSentences: v })} />
        <NumberField label="Times to say each one" value={settings.shadowReps} max={10} onChange={(v) => updateSettings({ shadowReps: v })} />
        <NumberField label="Quest lines on Today" value={settings.questsOnToday} max={20} onChange={(v) => updateSettings({ questsOnToday: v })} />
      </div>
      <p className="muted small">Reviews are never capped. A new word is learned Telugu → English first; its English → Telugu card follows the next day and doesn't count against the allowance. Changes to the shadowing set take effect tomorrow. Today shows only unfinished quest lines, in lesson order; the rest are on the Quests tab.</p>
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

function AudioSection() {
  const tts = useTts()
  const [key, setKey] = useState(tts.key)
  const [region, setRegion] = useState(tts.region)
  const [msg, setMsg] = useState('')
  const dirty = key.trim() !== tts.key || region.trim() !== tts.region
  const mode = audioMode()

  async function test() {
    setMsg('')
    try {
      const r = await playText('నమస్తే. ఈ రోజు మనం తెలుగు చదువుదాం.')
      setMsg(r === 'played' ? (mode === 'azure' ? 'Azure works. Clips are saved in this browser as you play them.' : 'Played.') : r === 'spoken' ? "That was the browser's own voice." : 'No Telugu voice here yet.')
    } catch (e) {
      setMsg(e instanceof AudioError ? e.message : (e as Error).message)
    }
  }

  return (
    <section className="card stack">
      <h2>Audio</h2>
      <p className="muted small">
        Stories, sentences and words are read by Azure's Telugu neural voice. It needs a key from an Azure Speech resource (the free F0 tier gives
        half a million characters a month, far more than reading needs). The key is kept in this browser only: type it here on each device, and
        never paste it into a chat. Without one, the app uses the device's own Telugu voice if it has one.
      </p>
      <div className="grid-2">
        <label className="field">
          Azure Speech key
          <input className="input mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="not set" />
        </label>
        <label className="field">
          Region
          <input className="input" value={region} onChange={(e) => setRegion(e.target.value)} placeholder="eastus" />
        </label>
        <label className="field">
          Voice
          <select className="input" value={tts.voice} onChange={(e) => setTts({ voice: e.target.value })}>
            {VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Speed
          <select className="input" value={tts.rate} onChange={(e) => setTts({ rate: Number(e.target.value) })}>
            {[0.6, 0.75, 0.9, 1, 1.15].map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={tts.wordTap} onChange={(e) => setTts({ wordTap: e.target.checked })} />
        Say a word when I tap it in a story
      </label>
      <div className="row">
        {dirty && (
          <button className="btn primary" onClick={() => (setTts({ key: key.trim(), region: region.trim() || 'eastus' }), setMsg('Saved on this device.'))}>
            Save
          </button>
        )}
        <button className="btn" onClick={() => void test()} disabled={dirty}>
          Test the voice
        </button>
        {tts.key && (
          <button className="btn ghost danger" onClick={() => (setTts({ key: '' }), setKey(''), setMsg('Key removed from this device.'))}>
            Remove the key
          </button>
        )}
        <span className="small muted">
          Now using: {mode === 'azure' ? `Azure (${VOICES.find((v) => v.id === tts.voice)?.label})` : mode === 'browser' ? "this device's voice" : 'no voice'}
        </span>
      </div>
      {msg && <p className="small">{msg}</p>}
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
            <button className="btn danger" onClick={() => (resetLocalData(), applyContent(CONTENT), setConfirming(false))}>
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
      <StudySection />
      <AudioSection />
      <DataSection />
    </div>
  )
}
