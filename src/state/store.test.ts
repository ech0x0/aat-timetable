import { describe, expect, it } from 'vitest'
import { generate } from '../engine'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm } from '../model'
import type { PlannerData, Session } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { applyImport, approve, initialState, isAbsent, resetDemo, toggleAbsent, toggleSlot } from './store'

describe('store actions', () => {
  it('toggles a whole-day absence on and off', () => {
    const on = toggleAbsent(demoData, 'l', 1)
    expect(isAbsent(on, 'l', 1)).toBe(true)
    expect(isAbsent(toggleAbsent(on, 'l', 1), 'l', 1)).toBe(false)
  })

  it('adds a red slot, and splits a longer red block when one slot is cleared', () => {
    const base = {
      ...demoData,
      blocks: [{ therapistId: 'aa', day: 0 as const, start: hm(9), end: hm(10, 30), kind: 'roșu' as const }],
    }
    const split = toggleSlot(base, 'aa', 0, hm(9, 30)).blocks.map((b) => [b.start, b.end])
    expect(split).toEqual([
      [hm(9), hm(9, 30)],
      [hm(10), hm(10, 30)],
    ])
    expect(toggleSlot(base, 'aa', 0, hm(12)).blocks).toHaveLength(2)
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
    const imported: PlannerData = { ...demoData, therapists: demoData.therapists.slice(0, 1), blocks: [] }
    const week = { sessions: demoWeek.sessions.slice(0, 2) }
    expect(applyImport({ data: imported, week, warnings: ['w'] })).toEqual({
      data: imported,
      week,
      proposal: null,
      unplacedReasons: {},
      importWarnings: ['w'],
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
