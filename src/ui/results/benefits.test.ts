import { describe, expect, it } from 'vitest'
import { generate } from '../../engine'
import { demoData, demoWeek } from '../../model'
import { toggleAbsent } from '../../state'
import { benefits } from './benefits'

describe('benefits', () => {
  it('changes nothing when every session is kept', () => {
    const kept = demoWeek.sessions.map((session) => ({ session, status: 'kept' as const, reasons: [] }))
    const b = benefits(demoWeek, demoData, kept)
    expect(b.families).toBe(0)
    for (const [, before, after] of b.rows) expect(after).toBe(before)
  })

  it('counts the children of the sessions an absence moves or leaves uncovered', () => {
    const data = toggleAbsent(demoData, 'l', 1)
    const hit = new Set(demoWeek.sessions.filter((s) => s.therapistId === 'l' && s.day === 1).flatMap((s) => s.childIds))
    expect(hit.size).toBeGreaterThan(0)
    expect(benefits(demoWeek, data, generate(demoWeek, data)).families).toBe(hit.size)
  })
})
