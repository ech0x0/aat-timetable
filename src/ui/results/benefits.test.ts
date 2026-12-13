import { describe, expect, it } from 'vitest'
import { generate } from '../../engine'
import { demoData, demoWeek } from '../../model'
import { toggleAbsent } from '../../state'
import { balanceLines, benefits } from './benefits'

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

describe('balanceLines', () => {
  it('gives each therapist share of the contract and day spread, before → after', () => {
    // Ș.'s Wednesday 12:00 session (M.B.) goes to L.
    const proposal = demoWeek.sessions.map((s) =>
      s.id === 's-2-720'
        ? { session: { ...s, therapistId: 'l' }, status: 'moved' as const, from: s, reasons: ['balance' as const] }
        : { session: s, status: 'kept' as const, reasons: [] })
    expect(balanceLines(demoWeek, demoData, proposal)).toEqual([
      'A.A.: 43% → 43%, diferența dintre zile 3 h → 3 h',
      'L.: 56% → 58%, diferența dintre zile 3 h → 3,5 h',
      'Ș.: 75% → 74%, diferența dintre zile 3 h → 3 h',
    ])
  })
})
