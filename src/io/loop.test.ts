import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyResponse } from '../core/speakingV3'
import type { DiscoveryManifest, SessionResponse, VoiceSlot } from '../core/types'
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

/** What Muse does: read the manifest, take the first slot whose response is still empty. */
async function museTakesNextSlot(fill: (stub: SessionResponse, slot: DiscoveryManifest['slots'][number], prompt: string) => SessionResponse) {
  const mf = JSON.parse((await drive.read('Speaking/CURRENT.json'))!) as DiscoveryManifest
  for (const slot of mf.slots) {
    const stub = JSON.parse((await drive.read(slot.responsePath))!) as SessionResponse
    if (stub.status !== 'empty') continue
    const prompt = (await drive.read(slot.promptPath))!
    await drive.write(slot.responsePath, JSON.stringify(fill(stub, slot, prompt)))
    return slot
  }
  return null
}

const finished = (stub: SessionResponse, obs: SessionResponse['observations'] = []): SessionResponse => ({
  ...stub, status: 'final', completion: 'complete', endedAt: new Date(T0 + 3_600_000).toISOString(), minutes: 12, observations: obs, summary: 'ok',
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
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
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

  it('cold start publishes today\'s packet, three slots, a maintenance slot and the manifest', async () => {
    await reconcile('startup', T0)
    const s = getState()
    const packets = Object.values(s.packets)
    expect(packets).toHaveLength(1)
    expect(packets[0].unitIds).toEqual(['te.l01.u00', 'te.l01.u01'])
    const mf = JSON.parse((await drive.read('Speaking/CURRENT.json'))!) as DiscoveryManifest
    expect(mf.slots.map((x) => x.kind)).toEqual(['daily-guided', 'flexible', 'flexible', 'maintenance'])
    for (const x of mf.slots) {
      expect(await drive.read(x.promptPath)).toContain('# Telugu with Muse')
      expect(JSON.parse((await drive.read(x.responsePath))!).status).toBe('empty')
    }
    expect(await drive.read('Speaking/RULES-v3.md')).toContain('Lattice speaking rules v3')
    expect(await drive.read('Language Hub/learning_packets.csv')).toContain(packets[0].packetId)
  })

  it('reopening the same day reuses the packet and slots without re-uploading', async () => {
    await reconcile('startup', T0)
    const before = drive.writes.filter((p) => p.endsWith('prompt.md')).length
    await reconcile('startup', T0 + 3_600_000)
    expect(Object.values(getState().packets)).toHaveLength(1)
    expect(Object.values(getState().slots)).toHaveLength(4)
    expect(drive.writes.filter((p) => p.endsWith('prompt.md')).length).toBe(before)
  })

  it('three Muse sessions while the app is closed are all imported exactly once', async () => {
    await reconcile('startup', T0)
    for (let i = 0; i < 3; i++)
      await museTakesNextSlot((stub, _slot, prompt) => {
        const probe = prompt.match(/\| (p\d+) \| \w+ \| (g\d+)/)
        return finished(stub, probe ? [{ id: 'o1', turn: 3, probeId: probe[1], targetKey: probe[2], skill: 'production', modality: 'speech', outcome: 'correct', assistance: 'none', novel: true, confidence: 'high', prompt: 'p', quote: 'Nenu intiki velthunnaanu', expected: '', errorTags: [] }] : [])
      })
    expect(getState().dirty).toBe(false)
    await reconcile('foreground', T0 + 2 * 3_600_000)
    const s = getState()
    const imported = Object.values(s.slots).filter((x) => x.status === 'imported')
    expect(imported).toHaveLength(3)
    expect(Object.keys(s.receipts)).toHaveLength(3)
    const count = Object.keys(s.evidence).length
    expect(count).toBeGreaterThan(0)
    await reconcile('timer', T0 + 3 * 3_600_000)
    expect(Object.keys(getState().evidence)).toHaveLength(count)
  })

  it('a result changed after import is quarantined, not applied twice', async () => {
    await reconcile('startup', T0)
    const slot = (await museTakesNextSlot((stub) => finished(stub)))!
    await reconcile('timer', T0 + 3_600_000)
    const resp = JSON.parse((await drive.read(slot.responsePath))!) as SessionResponse
    await drive.write(slot.responsePath, JSON.stringify({ ...resp, summary: 'edited later' }))
    await reconcile('timer', T0 + 2 * 3_600_000)
    const x = getState().slots[slot.sessionId]
    expect(x.status).toBe('imported')
    expect(x.problems[0]).toMatch(/changed after it was imported/)
    expect(x.response?.summary).toBe('ok')
    expect(Object.keys(getState().receipts)).toHaveLength(1)
  })

  it('a malformed result stays pending with a readable problem and changes nothing', async () => {
    await reconcile('startup', T0)
    const slot = (await museTakesNextSlot((stub) => ({ ...finished(stub), contractHash: 'sha256-wrong' })))!
    await reconcile('timer', T0 + 3_600_000)
    const x: VoiceSlot = getState().slots[slot.sessionId]
    expect(x.status).toBe('needs_attention')
    expect(x.problems.join(' ')).toMatch(/contractHash/)
    expect(Object.keys(getState().evidence)).toHaveLength(0)
  })

  it('when every slot is used, opening the app adds one more and never overwrites a result', async () => {
    await reconcile('startup', T0)
    for (let i = 0; i < 3; i++) await museTakesNextSlot((stub) => finished(stub))
    await reconcile('timer', T0 + 3_600_000)
    const today = Object.values(getState().slots).filter((x) => x.kind !== 'maintenance')
    expect(today).toHaveLength(4)
    expect(today.filter((x) => x.status === 'imported')).toHaveLength(3)
  })

  it('republishes unused session files that went missing, but never re-offers a finished one', async () => {
    await reconcile('startup', T0)
    const done = (await museTakesNextSlot((stub) => finished(stub)))!
    await reconcile('timer', T0 + 60_000)
    for (const k of [...drive.files.keys()]) if (k.startsWith('Speaking/packets/')) drive.files.delete(k)
    await reconcile('timer', T0 + 120_000)
    const slots = Object.values(getState().slots)
    for (const x of slots.filter((y) => y.status === 'ready')) {
      expect(await drive.read(x.promptPath)).toContain('# Telugu with Muse')
      expect(await drive.read(x.responsePath)).toContain('"status": "empty"')
    }
    expect(await drive.read(done.responsePath)).toBeNull()
    expect(getState().slots[done.sessionId].status).toBe('imported')
  })

  it('offline: study continues and publishing catches up later; an interrupted upload resumes', async () => {
    drive.up = false
    await reconcile('startup', T0)
    expect(Object.values(getState().packets)).toHaveLength(1)
    expect(drive.files.size).toBe(0)
    drive.up = true
    const realWrite = drive.write.bind(drive)
    let failed = false
    drive.write = async (path, text, opts) => {
      if (!failed && path.endsWith('response.json')) {
        failed = true
        throw new Error('network dropped')
      }
      return realWrite(path, text, opts)
    }
    await reconcile('foreground', T0 + 60_000)
    await reconcile('foreground', T0 + 120_000)
    const slots = Object.values(getState().slots)
    expect(slots).toHaveLength(4)
    expect(slots.every((x) => x.published.prompt && x.published.response && x.status === 'ready')).toBe(true)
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

  it('a session imported on one device stays imported; one receipt, no double credit', () => {
    const a = freshState()
    const b = freshState()
    const stubSlot = { sessionId: 's1', packetId: 'p', studyDate: '2026-12-08', sequence: 1, kind: 'daily-guided', status: 'ready', folder: 'f', promptPath: 'f/prompt.md', responsePath: 'f/response.json', contractHash: 'h', createdAt: 'c', updated: '2026-12-08T10:00:00Z', importedAt: '', problems: [], request: { probes: [] }, response: null, published: { prompt: true, response: true }, lastChecked: '' } as unknown as VoiceSlot
    a.slots.s1 = stubSlot
    b.slots.s1 = { ...stubSlot, status: 'imported', updated: '2026-12-08T09:00:00Z', response: emptyResponse({ sessionId: 's1', packetId: 'p', attempt: 1 } as never, 'h') }
    b.receipts.s1 = { sessionId: 's1', digest: 'd1', importedAt: '2026-12-08T09:00:00Z', evidenceIds: [], stale: false, problems: [] }
    b.credits['c@1'] = { key: 'c@1', cardId: 'c', cardRevision: '1', sessionId: 's1', observationId: 'o1', grade: 3, status: 'applied', reason: '', at: '' }
    a.credits['c@1'] = { ...b.credits['c@1'], status: 'pending' }
    const r = merge(a, parse(serialize(b)))
    expect(r.state.slots.s1.status).toBe('imported')
    expect(Object.keys(r.state.receipts)).toEqual(['s1'])
    expect(r.state.credits['c@1'].status).toBe('applied')
  })
})
