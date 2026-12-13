import { describe, expect, it } from 'vitest'
import { demoData } from '../../model'
import type { Day } from '../../model'
import { demoLargeData } from '../../model/demoLarge'
import { toggleAbsent } from '../../state'
import { absenceDays, isDemoData } from './helpers'

describe('isDemoData', () => {
  it('knows both demos, also after a JSON round trip and with absences marked', () => {
    expect(isDemoData(demoData)).toBe(true)
    expect(isDemoData(JSON.parse(JSON.stringify(demoLargeData)))).toBe(true)
    expect(isDemoData(toggleAbsent(demoData, 'l', 1))).toBe(true)
  })

  it('asks before replacing anything else: imported or edited data', () => {
    expect(isDemoData({ ...demoData, children: demoData.children.slice(1) })).toBe(false)
    expect(isDemoData({ ...demoData, therapists: demoData.therapists.map((t, i) => (i ? t : { ...t, room: 'Sala 9' })) })).toBe(false)
  })
})

describe('absenceDays', () => {
  const absentOn = (...days: Day[]) => (d: Day) => days.includes(d)
  it('marks the picked days not yet absent', () => {
    expect(absenceDays([0, 1, 2, 3], absentOn(1))).toEqual({ clear: false, days: [0, 2, 3] })
  })
  it('clears them all once every picked day is absent', () => {
    expect(absenceDays([1, 2], absentOn(1, 2, 4))).toEqual({ clear: true, days: [1, 2] })
  })
})
