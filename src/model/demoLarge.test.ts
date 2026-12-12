import { describe, expect, it } from 'vitest'
import { generate, validate } from '../engine'
import { therapistTotals } from '../engine/totals'
import { isHard } from '../engine/validate'
import { DAY_END, DAY_START, DAYS } from './constants'
import { demoLargeData as data, demoLargeWeek as week } from './demoLarge'
import type { PlannerData } from './types'

describe('large demo dataset', () => {
  it('has 6 therapists, 20 children, each child compatible with 2 or 3 therapists', () => {
    expect(data.therapists).toHaveLength(6)
    expect(data.children).toHaveLength(20)
    for (const c of data.children) {
      const n = data.compat.filter((x) => x.childId === c.id).length
      expect(n, c.initials).toBeGreaterThanOrEqual(2)
      expect(n, c.initials).toBeLessThanOrEqual(3)
    }
  })

  it('base week breaks no rule, only lacks some pauses, and every therapist is under the caps', () => {
    // D.M. and G.V. work 5 hours without a break on some days: a warning, not a broken rule.
    const pauses = validate(week, data).filter((v) => v.code === 'noPause')
    expect(pauses.length).toBeGreaterThan(0)
    expect(validate(week, data).filter((v) => v.code !== 'noPause')).toEqual([])
    // Generează adds the pauses it can without leaving a session uncovered or a child waiting.
    const p = generate(week, data, { optimize: true })
    const placed = { sessions: p.filter((i) => i.status !== 'uncovered').map((i) => i.session) }
    expect(p.some((i) => i.status === 'uncovered')).toBe(false)
    expect(validate(placed, data).filter((v) => isHard(v.code) || v.code === 'childGap')).toEqual([])
    expect(validate(placed, data).filter((v) => v.code === 'noPause').length).toBeLessThan(pauses.length)
    for (const t of data.therapists) {
      const tot = therapistTotals(week, t)
      expect(tot.week).toBeLessThan(tot.weekCap)
      expect(tot.week).toBeGreaterThan(tot.weekCap - 5 * 60)
    }
  })

  for (const t of data.therapists)
    for (const day of DAYS)
      it(`stays valid when ${t.name} is absent on day ${day}`, () => {
        const changed: PlannerData = {
          ...data,
          blocks: [...data.blocks, { therapistId: t.id, day, start: DAY_START, end: DAY_END, kind: 'absent' }],
        }
        const p = generate(week, changed)
        expect(p).toHaveLength(week.sessions.length)
        const placed = { sessions: p.filter((i) => i.status !== 'uncovered').map((i) => i.session) }
        expect(validate(placed, changed).filter((v) => isHard(v.code))).toEqual([])
        expect(placed.sessions.some((s) => s.therapistId === t.id && s.day === day)).toBe(false)
      })
})
