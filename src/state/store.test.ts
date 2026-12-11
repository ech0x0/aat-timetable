import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../model'
import { approve, initialState, isAbsent, toggleAbsent, toggleSlot } from './store'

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

  it('approving makes the proposal the base week, without uncovered sessions', () => {
    const [first, ...rest] = demoWeek.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] }))
    const next = approve({ ...initialState(), proposal: [{ ...first, status: 'uncovered' }, ...rest] })
    expect(next.proposal).toBeNull()
    expect(next.week.sessions).toHaveLength(demoWeek.sessions.length - 1)
  })
})
