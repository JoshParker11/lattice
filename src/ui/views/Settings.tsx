import { useEffect, useState } from 'react'
import { CURRICULUM } from '../../core/content'
import { deviceTimeZone } from '../../core/time'
import { currentVoiceName, say, setPreferredVoice, teluguVoices } from '../../io/audio'
import { useAuth } from '../../io/google'
import { GoogleDrive } from '../../io/googleDrive'
import { getDrive, reconcile, replanToday, useLoopStatus } from '../../io/orchestrator'
import { connectGoogle, disconnectGoogle, usesGoogle } from '../connect'
import { exportJson, resetLocal, updateSettings, useStore, type Settings as S } from '../../state/store'
import { Seg } from '../kit'

export default function Settings() {
  const st = useStore((s) => s.settings)
  const conflicts = useStore((s) => s.conflicts)
  const lastSync = useStore((s) => s.lastSync)
  const loop = useLoopStatus()
  const [confirmReset, setConfirmReset] = useState(false)
  const auth = useAuth()
  const google = usesGoogle()
  const d = getDrive()
  const folderUrl = d instanceof GoogleDrive && auth.status === 'signed-in' ? d.folderUrl() : ''
  const set = (patch: Partial<S>, replan = false) => {
    updateSettings(patch)
    if (replan) replanToday()
    else void reconcile('settings')
  }
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <h1>Settings</h1>

      <div className="card stack">
        <h2>Your day</h2>
        <label className="field">
          Daily time
          <Seg value={st.budgetMinutes} options={[[60, '60 min'], [90, '90 min'], [120, '120 min']]} onChange={(v) => set({ budgetMinutes: v }, true)} />
        </label>
        <span className="muted small">Changing it replans today's optional work; your due reviews and progress stay as they are.</span>
        <label className="field">
          Time zone (study days roll over at local midnight)
          <input className="input" value={st.timeZone} placeholder={`This device: ${deviceTimeZone()}`} onChange={(e) => updateSettings({ timeZone: e.target.value.trim() })} />
        </label>
      </div>

      <div className="card stack">
        <h2>Muse</h2>
        <label className="field">
          Voice sessions prepared per day
          <Seg value={st.slotsPerDay} options={[1, 2, 3, 4, 5, 6].map((n) => [n, String(n)] as [number, string])} onChange={(v) => set({ slotsPerDay: v })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={st.maintenanceSlot} onChange={(e) => set({ maintenanceSlot: e.target.checked })} />
          Also prepare a maintenance session for tomorrow (familiar language only), in case Lattice isn't opened
        </label>
        <label className="field">
          Spoken review credit
          <Seg value={st.spokenCredit} options={[['off', 'Off'], ['confirm', 'Ask me'], ['auto', 'Automatic']]} onChange={(v) => set({ spokenCredit: v })} />
        </label>
        <span className="muted small">
          When Muse asks a due flashcard aloud and you answer it first time, unaided and clearly, Lattice can count it as a Good review (once per due card). “Ask me” shows one Apply button on Today.
          Muse never changes your cards itself.
        </span>
      </div>

      <div className="card stack">
        <h2>Display</h2>
        <label className="check"><input type="checkbox" checked={st.showScript} onChange={(e) => updateSettings({ showScript: e.target.checked })} />Show Telugu script</label>
        <label className="check"><input type="checkbox" checked={st.showRomanOnFront} onChange={(e) => updateSettings({ showRomanOnFront: e.target.checked })} />Show romanization on the front of Telugu → English cards</label>
        <label className="check"><input type="checkbox" checked={st.autoplay} onChange={(e) => updateSettings({ autoplay: e.target.checked })} />Play audio automatically</label>
        <VoicePicker value={st.voice} />
      </div>

      <div className="card stack">
        <h2>{google ? 'Google Drive' : 'Data folder'}</h2>
        {google ? (
          <>
            <p className="small">
              Lattice keeps a shared copy of your progress (the Language Hub) and Muse's session files in a <b>Lattice</b> folder in your Google Drive. It can only see
              files it created there, nothing else in your Drive.{' '}
              {folderUrl && (
                <a href={folderUrl} target="_blank" rel="noreferrer">
                  Open the folder ↗
                </a>
              )}
            </p>
            <div className="row">
              {auth.status === 'signed-in' ? (
                <button className="btn ghost" onClick={disconnectGoogle}>Disconnect</button>
              ) : (
                <button className="btn primary" onClick={() => void connectGoogle()} disabled={auth.status === 'signing-in'}>
                  {auth.status === 'signing-in' ? 'Waiting for Google…' : auth.wasConnected ? 'Reconnect Google Drive' : 'Connect Google Drive'}
                </button>
              )}
              <span className="small muted">{auth.status === 'signed-in' ? 'Connected' : 'Not connected'}</span>
            </div>
            {auth.error && <div className="notice err small">{auth.error}</div>}
          </>
        ) : (
          <p className="small">
            Lattice keeps a shared copy of your progress and Muse's session files in one local folder:{' '}
            <span className="mono">{loop.location || 'not reachable'}</span>
          </p>
        )}
        <span className="muted small">
          {loop.state === 'offline' ? loop.message : `Last synced ${lastSync ? new Date(lastSync).toLocaleString() : 'never'}.`} Your study works offline either way; this device keeps its own copy.
        </span>
        <div className="row">
          <button className="btn" onClick={() => void reconcile('manual')}>Sync now</button>
          <button className="btn ghost" onClick={() => {
            const blob = new Blob([exportJson()], { type: 'application/json' })
            const a = document.createElement('a')
            a.href = URL.createObjectURL(blob)
            a.download = `lattice-export-${new Date().toISOString().slice(0, 10)}.json`
            a.click()
          }}>Export everything (JSON)</button>
        </div>
        {conflicts.length > 0 && (
          <details>
            <summary>{conflicts.length} sync conflict{conflicts.length > 1 ? 's' : ''} (kept safely, nothing double-counted)</summary>
            <ul className="plain small">
              {conflicts.slice(-20).map((c) => <li key={`${c.kind}:${c.id}`}>{c.at.slice(0, 16).replace('T', ' ')} · {c.kind} {c.id}: {c.detail}</li>)}
            </ul>
          </details>
        )}
      </div>

      <div className="card stack">
        <h2>Content</h2>
        <span className="small muted">
          Curriculum {CURRICULUM.revision}: {CURRICULUM.units.length} units, {Object.keys(CURRICULUM.cells).length} grammar cells, {Object.keys(CURRICULUM.inputs).length} dialogues. Lines marked draft were built from your tutor's own
          spellings and await a tutor check (content/curriculum/te/REVIEW.md).
        </span>
      </div>

      <div className="card stack">
        <h2>Reset</h2>
        <p className="muted small">Forget this device's copy. {google ? 'Your Google Drive' : 'The data folder'} keeps its copy and syncs it back.</p>
        {confirmReset ? (
          <div className="row">
            <button className="btn danger" onClick={() => { resetLocal(); setConfirmReset(false); void reconcile('reset') }}>Yes, reset this device</button>
            <button className="btn ghost" onClick={() => setConfirmReset(false)}>Cancel</button>
          </div>
        ) : (
          <button className="btn danger" onClick={() => setConfirmReset(true)}>Reset this device…</button>
        )}
      </div>
    </div>
  )
}

function VoicePicker({ value }: { value: string }) {
  const [voices, setVoices] = useState(teluguVoices)
  const [active, setActive] = useState(currentVoiceName)
  useEffect(() => {
    const refresh = () => {
      setVoices(teluguVoices())
      setActive(currentVoiceName())
    }
    refresh()
    window.speechSynthesis?.addEventListener?.('voiceschanged', refresh)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', refresh)
  }, [])
  const choose = (uri: string) => {
    updateSettings({ voice: uri })
    setPreferredVoice(uri)
    setActive(currentVoiceName())
    void say('నమస్కారం, మీరు ఎలా ఉన్నారు?')
  }
  if (!voices.length) {
    return <span className="small muted">This browser has no Telugu voice, so play buttons only pulse. Microsoft Edge includes the male Telugu voice (Mohan).</span>
  }
  return (
    <label className="field">
      Telugu voice
      <select className="input" value={voices.some((v) => v.voiceURI === value) ? value : ''} onChange={(e) => choose(e.target.value)}>
        <option value="">Default: male voice</option>
        {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
      </select>
      <span className="small muted">Speaking with: {active || 'none'}</span>
    </label>
  )
}
