import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryDrive } from './drive'
import { merge, parse, serialize, tabPath, type Tab } from './hub'
import { LOCK_RETRY_MS, reconcile, setDrive } from './orchestrator'
import { _setState, applyContent, emptyState, getState, updateSettings } from '../state/store'
import { freshState, passGate, T0 } from '../test/fixtures'

let drive: MemoryDrive

beforeEach(async () => {
  _setState(emptyState())
  applyContent()
  updateSettings({ timeZone: 'America/Los_Angeles' })
  drive = new MemoryDrive()
  setDrive(drive)
})

describe('the daily loop', () => {
  it("plans the day from the shared files, not this device's out-of-date copy", async () => {
    // Another device passed Unit 1 and synced; this device has never seen that work.
    const other = passGate(freshState(), 'te.l01.u01', T0)
    for (const [t, text] of Object.entries(serialize(other))) await drive.write(tabPath(t as Tab), text)
    await reconcile('startup', T0 + 86_400_000)
    const active = Object.values(getState().packets).filter((p) => p.status === 'active')
    expect(active).toHaveLength(1)
    expect(active[0].primaryUnitId).toBe('te.l01.u02')
  })

  it("waits for another device's sync instead of planning from this device's copy", async () => {
    // The retry plans with the clock's own time, so pin the clock to the test's day.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(T0 + 86_400_000)
    try {
      const other = passGate(freshState(), 'te.l01.u01', T0)
      for (const [t, text] of Object.entries(serialize(other))) await drive.write(tabPath(t as Tab), text)
      await drive.lock('lattice', 'other-device', 60_000)
      await reconcile('startup', T0 + 86_400_000)
      expect(Object.values(getState().packets)).toHaveLength(0)
      // The other device finishes; the retry syncs, then plans from the shared data.
      await drive.unlock('lattice', 'other-device')
      await vi.advanceTimersByTimeAsync(LOCK_RETRY_MS)
      await reconcile('timer', T0 + 86_400_000)
      const active = Object.values(getState().packets).filter((p) => p.status === 'active')
      expect(active.map((p) => p.primaryUnitId)).toEqual(['te.l01.u02'])
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })

  it("cold start plans today and writes the shared hub; no Muse session files", async () => {
    await reconcile('startup', T0)
    const packets = Object.values(getState().packets)
    expect(packets).toHaveLength(1)
    expect(packets[0].unitIds).toEqual(['te.l01.u00', 'te.l01.u01'])
    expect(await drive.read('Language Hub/learning_packets.csv')).toContain(packets[0].packetId)
    expect([...drive.files.keys()].some((p) => p.startsWith('Speaking/'))).toBe(false)
  })

  it('reopening the same day reuses the plan without rewriting unchanged files', async () => {
    await reconcile('startup', T0)
    const before = drive.writes.length
    await reconcile('startup', T0 + 3_600_000)
    expect(Object.values(getState().packets)).toHaveLength(1)
    expect(drive.writes.length).toBe(before)
  })

  it('offline: study continues on this device and the hub catches up later', async () => {
    drive.up = false
    await reconcile('startup', T0)
    expect(Object.values(getState().packets)).toHaveLength(1)
    expect(drive.files.size).toBe(0)
    drive.up = true
    await reconcile('foreground', T0 + 60_000)
    expect(await drive.read('Language Hub/learning_packets.csv')).toContain(Object.values(getState().packets)[0].packetId)
  })
})

describe('hub merge (two devices)', () => {
  it('unions evidence, keeps the earliest introduction and flags a changed observation', () => {
    const a = freshState()
    const b = freshState()
    const e = { id: 'x:1:t', sessionId: 'x', promptId: '1', targetId: 'te.form.progressive.1sg', skill: 'production' as const, modality: 'text' as const, outcome: 'correct' as const, assistance: 'none' as const, novel: false, errorTags: [], confidence: 'high' as const, at: '2026-12-08T10:00:00.000Z', source: 'drill' as const, trust: 'planned' as const, first: true }
    a.evidence[e.id] = e
    b.evidence[e.id] = { ...e, outcome: 'incorrect' }
    b.evidence['y:1:t'] = { ...e, id: 'y:1:t', sessionId: 'y' }
    a.events['intro:te.lex.nenu'] = { id: 'intro:te.lex.nenu', at: '2026-12-08T10:00:00.000Z', type: 'introduced', targetId: 'te.lex.nenu', source: 'app' }
    b.events['intro:te.lex.nenu'] = { id: 'intro:te.lex.nenu', at: '2026-12-07T10:00:00.000Z', type: 'introduced', targetId: 'te.lex.nenu', source: 'card' }
    const r = merge(a, parse(serialize(b)))
    expect(Object.keys(r.state.evidence).sort()).toEqual(['x:1:t', 'y:1:t'])
    expect(r.state.evidence['x:1:t'].outcome).toBe('correct')
    expect(r.conflicts.map((c) => c.kind)).toContain('evidence')
    expect(r.state.events['intro:te.lex.nenu'].at).toBe('2026-12-07T10:00:00.000Z')
  })
})
