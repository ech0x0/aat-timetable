import { describe, expect, it } from 'vitest'
import { demoData, demoWeek, hm } from '../model'
import type { Session, Therapist } from '../model'
import { therapistTotals } from './totals'

const t6: Therapist = { id: 't', name: 'T.', contractHours: 6, specialty: '', room: '' }
const s = (id: string, day: 0 | 1, start: number, end: number, childIds = ['x']): Session => ({
  id,
  day,
  start,
  end,
  therapistId: 't',
  childIds,
})

describe('therapistTotals', () => {
  it('sums per day and per week, ignoring other therapists', () => {
    const r = therapistTotals(
      { sessions: [s('a', 0, hm(9), hm(10)), s('b', 1, hm(13), hm(14, 30)), { ...s('c', 0, hm(8), hm(18)), therapistId: 'o' }] },
      t6,
    )
    expect(r.days).toEqual([60, 90, 0, 0, 0])
    expect(r.week).toBe(150)
    expect(r.weekOver).toBe(false)
  })

  it('counts a group, or overlapping sessions, once', () => {
    const r = therapistTotals(
      { sessions: [s('g', 0, hm(9), hm(10), ['a', 'b']), s('h', 0, hm(9, 30), hm(10, 30))] },
      t6,
    )
    expect(r.days[0]).toBe(90)
  })

  it('flags days and weeks over the contract cap', () => {
    const r = therapistTotals({ sessions: [s('a', 0, hm(8), hm(13, 30)), s('b', 1, hm(8), hm(13))] }, t6)
    expect(r.dayCap).toBe(300)
    expect(r.dayOver).toEqual([true, false, false, false, false])
  })

  it('matches the demo sheet totals', () => {
    const aa = therapistTotals(demoWeek, demoData.therapists[0])
    expect(aa.days).toEqual([150, 90, 270, 180, 150])
    expect(aa.week).toBe(840)
  })
})
