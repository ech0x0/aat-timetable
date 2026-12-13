import { describe, expect, it } from 'vitest'
import type { Day } from '../../model'
import { absenceDays } from './helpers'

describe('absenceDays', () => {
  const absentOn = (...days: Day[]) => (d: Day) => days.includes(d)
  it('marks the picked days not yet absent', () => {
    expect(absenceDays([0, 1, 2, 3], absentOn(1))).toEqual({ clear: false, days: [0, 2, 3] })
  })
  it('clears them all once every picked day is absent', () => {
    expect(absenceDays([1, 2], absentOn(1, 2, 4))).toEqual({ clear: true, days: [1, 2] })
  })
})
