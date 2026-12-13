import { afterEach, describe, expect, it, vi } from 'vitest'
import { generate } from '../engine'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm } from '../model'
import type { PlannerData, Session } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import {
  CORRUPT_WARNING, addSession, applyImport, approve, initialState, isAbsent, loadState, releaseDay, removeSession, resetDemo, saveState,
  setBlocked, toggleAbsent, unpin,
} from './store'

describe('store actions', () => {
  it('toggles a whole-day absence on and off', () => {
    const on = toggleAbsent(demoData, 'l', 1)
    expect(isAbsent(on, 'l', 1)).toBe(true)
    expect(isAbsent(toggleAbsent(on, 'l', 1), 'l', 1)).toBe(false)
  })

  it('toggles a child absence on and off, apart from therapist absences', () => {
    const on = toggleAbsent(demoData, { childId: 'as' }, 2)
    expect(on.childAbsences).toEqual([{ childId: 'as', day: 2 }])
    expect(isAbsent(on, { childId: 'as' }, 2)).toBe(true)
    expect(on.blocks).toBe(demoData.blocks)
    expect(isAbsent(toggleAbsent(on, { childId: 'as' }, 2), { childId: 'as' }, 2)).toBe(false)
  })

  it('approving keeps every block, fixed pauses included', () => {
    const state = { ...initialState(), proposal: generate(demoWeek, demoData, { optimize: true, keepTherapist: false }) }
    expect(approve(state).data).toBe(state.data)
  })

    it('approves a merged session once, even after the proposal went through JSON (reload or server)', () => {
    const fresh = { ...initialState(), proposal: generate(demoWeek, demoData, { optimize: true, keepTherapist: false }) }
    expect(fresh.proposal.some((i) => i.reasons.includes('merged'))).toBe(true)
    const stored = JSON.parse(JSON.stringify(fresh))
    const week = approve(stored).week
    expect(new Set(week.sessions.map((s) => s.id)).size).toBe(week.sessions.length)
    expect(week).toEqual(approve(fresh).week)
  })

  it('adds and removes a fixed pause without touching red time', () => {
    const fixed = setBlocked(demoData, 'aa', 0, hm(12), hm(13), true, 'pauză')
    expect(fixed.blocks).toContainEqual({ therapistId: 'aa', day: 0, start: hm(12), end: hm(13), kind: 'pauză' })
    expect(setBlocked(fixed, 'aa', 0, hm(12), hm(13), false, 'pauză').blocks).toEqual(demoData.blocks)
    // Clearing a pause over red time leaves the red time.
    expect(setBlocked(demoData, 'l', 0, DAY_START, hm(10), false, 'pauză').blocks).toEqual(demoData.blocks)
  })

  it('setBlocked splits red blocks to clear a range and adds one block to set it', () => {
    const pause = { therapistId: 'aa', day: 0 as const, start: hm(9, 30), end: hm(10), kind: 'pauză' as const }
    const base = {
      ...demoData,
      blocks: [{ therapistId: 'aa', day: 0 as const, start: hm(9), end: hm(10, 30), kind: 'roșu' as const }, pause],
    }
    const red = (d: PlannerData) =>
      d.blocks.filter((b) => b.kind === 'roșu').map((b) => [b.start, b.end]).sort((a, b) => a[0] - b[0])
    const cleared = setBlocked(base, 'aa', 0, hm(9, 30), hm(10), false)
    expect(red(cleared)).toEqual([
      [hm(9), hm(9, 30)],
      [hm(10), hm(10, 30)],
    ])
    const set = setBlocked(base, 'aa', 0, hm(10), hm(11), true)
    expect(red(set)).toEqual([
      [hm(9), hm(10)],
      [hm(10), hm(11)],
    ])
    expect(cleared.blocks).toContain(pause)
    expect(set.blocks).toContain(pause)
  })

  it('adds a pinned session with a fresh id, removes it, and unpins it', () => {
    const { week, session } = addSession(demoWeek, { day: 2, start: hm(9), end: hm(10), therapistId: 'aa', childIds: [demoData.children[0].id] })
    expect(session).toMatchObject({ pinned: true, day: 2, start: hm(9) })
    expect(demoWeek.sessions.some((s) => s.id === session.id)).toBe(false)
    expect(week.sessions.at(-1)).toBe(session)
    expect('pinned' in unpin(week, session.id).sessions.at(-1)!).toBe(false)
    expect(removeSession(week, session.id).sessions).toEqual(demoWeek.sessions)
    expect(addSession(week, session).session.id).not.toBe(session.id)
  })

  it('releases the pins of a therapist on a day', () => {
    const c = demoData.children[0].id
    const tue: Session = { id: 'p1', day: 1, start: hm(9), end: hm(10), therapistId: 'aa', childIds: [c], pinned: true }
    const wed: Session = { ...tue, id: 'p2', day: 2 }
    const week = { sessions: [tue, wed] }
    const out = releaseDay(week, 'aa', 1)
    expect(out.sessions.map((s) => s.pinned)).toEqual([undefined, true])
    expect(releaseDay(demoWeek, 'aa', 1)).toBe(demoWeek)
  })

  it('approving makes the proposal the base week and keeps uncovered sessions as unplaced', () => {
    const [first, ...rest] = demoWeek.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] }))
    const next = approve({
      ...initialState(),
      proposal: [{ ...first, status: 'uncovered', reasons: ['blocked'] }, ...rest],
    })
    expect(next.proposal).toBeNull()
    expect(next.week.sessions).toHaveLength(demoWeek.sessions.length - 1)
    expect(next.week.unplaced).toEqual([first.session])
    expect(next.unplacedReasons).toEqual({ [first.session.id]: ['blocked'] })
  })

  it('retries unplaced sessions on regenerate and places them once the block is gone', () => {
    const s: Session = { id: 'x', day: 0, start: hm(9), end: hm(10), therapistId: 't', childIds: ['a'] }
    const free: PlannerData = {
      therapists: [{ id: 't', name: 'T', contractHours: 6, specialty: '', room: '' }],
      children: [{ id: 'a', initials: 'A', availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) }],
      compat: [{ childId: 'a', therapistId: 't' }],
      groups: { allowed: [], forbidden: [] },
      blocks: [],
    }
    const blocked: PlannerData = { ...free, blocks: DAYS.map((day) => ({ therapistId: 't', day, start: DAY_START, end: DAY_END, kind: 'absent' as const })) }
    const run = (state: ReturnType<typeof initialState>, data: PlannerData) =>
      approve({ ...state, data, proposal: generate(state.week, data) })

    let state = run({ ...initialState(), week: { sessions: [s] } }, blocked)
    expect(state.week).toEqual({ sessions: [], unplaced: [s] })
    expect(state.unplacedReasons.x).toContain('blocked')

    state = run(state, blocked)
    expect(state.week).toEqual({ sessions: [], unplaced: [s] })

    state = run(state, free)
    expect(state.week).toEqual({ sessions: [s], unplaced: [] })
    expect(state.unplacedReasons).toEqual({})
  })

  it('import replaces data and base week, drops the proposal and keeps the warnings', () => {
    const imported: PlannerData = { ...initialState().data, therapists: demoData.therapists.slice(0, 1), blocks: [] }
    const week = { sessions: demoWeek.sessions.slice(0, 2) }
    expect(applyImport({ data: imported, week, warnings: ['w'] })).toEqual({
      data: imported,
      week,
      proposal: null,
      unplacedReasons: {},
      importWarnings: ['w'],
      view: 'usual',
      current: null,
      keepTherapist: true,
      accepted: null,
      proposalKind: 'generate',
    })
  })

  it('resets to the small or the large demo, with no proposal', () => {
    expect(resetDemo('mic')).toEqual(initialState())
    const big = resetDemo('mare')
    expect(big.data).toBe(demoLargeData)
    expect(big.week).toBe(demoLargeWeek)
    expect(big.proposal).toBeNull()
  })
})

describe('loadState', () => {
  const stub = (value: string | null) => {
    const store = new Map(value === null ? [] : [['aat-orar-v1', value]])
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    })
  }
  afterEach(() => vi.unstubAllGlobals())

  it('loads the demo quietly when nothing is stored, and a saved state as it was', () => {
    stub(null)
    expect(loadState()).toEqual(initialState())
    const state = { ...resetDemo('mare'), unplacedReasons: { constructor: ['blocked' as const] } }
    saveState(state)
    expect(loadState()).toEqual(state)
  })

  it('loads a proposal with a balance hand-over', () => {
    stub(null)
    const state = { ...initialState(), proposal: generate(demoWeek, demoData, { optimize: true, keepTherapist: false }) }
    expect(state.proposal.some((i) => i.reasons.includes('balance'))).toBe(true)
    saveState(state)
    expect(loadState()).toEqual(state)
  })

  it('drops the flexible pauses of an older save, in both weeks', () => {
    stub(null)
    const pauses = [{ therapistId: 'aa', day: 0, minutes: 30 }]
    const good = JSON.parse(JSON.stringify(initialState()))
    localStorage.setItem('aat-orar-v1', JSON.stringify({
      ...good, data: { ...good.data, pauses }, view: 'current', current: { week: good.week, blocks: good.data.blocks, pauses, unplacedReasons: {} },
    }))
    const loaded = loadState()
    expect('pauses' in loaded.data).toBe(false)
    expect(loaded.current).toEqual({ week: good.week, blocks: good.data.blocks, childAbsences: [], unplacedReasons: {} })
  })

  it('loads a pinned session', () => {
    stub(null)
    const state = { ...initialState(), week: { sessions: [{ ...demoWeek.sessions[0], pinned: true as const }] } }
    saveState(state)
    expect(loadState()).toEqual(state)
  })

  it('falls back to the demo with a warning when the stored state is corrupt', () => {
    const good = JSON.parse(JSON.stringify(initialState()))
    for (const bad of [
      '{not json',
      'null',
      JSON.stringify({ ...good, week: { sessions: [{ ...demoWeek.sessions[0], day: 9 }] } }),
      JSON.stringify({ ...good, data: { ...good.data, therapists: [{ ...demoData.therapists[0], contractHours: 7 }] } }),
      JSON.stringify({ ...good, unplacedReasons: { s1: ['toString'] } }),
      JSON.stringify({ ...good, proposal: [{ session: 'x', status: 'kept', reasons: [] }] }),
      JSON.stringify({ ...good, week: { sessions: [{ ...demoWeek.sessions[0], pinned: false }] } }),
      JSON.stringify({ ...good, week: { sessions: [{ ...demoWeek.sessions[0], pinned: 'da' }] } }),
      JSON.stringify({ ...good, data: { ...good.data, childAbsences: [{ childId: 'as', day: 7 }] } }),
    ]) {
      stub(bad)
      expect(loadState()).toEqual({ ...initialState(), importWarnings: [CORRUPT_WARNING] })
    }
  })
})
