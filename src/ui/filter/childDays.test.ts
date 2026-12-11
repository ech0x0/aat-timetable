import { describe, expect, it } from 'vitest'
import { hm } from '../../model'
import type { Session } from '../../model'
import { childDays } from './childDays'

const s = (id: string, start: number, end: number, childIds = ['a'], day: 0 | 1 = 0): Session => ({
  id,
  day,
  start,
  end,
  therapistId: 't',
  childIds,
})

describe('childDays', () => {
  it("lists the child's sessions per day in order, with the waits between them", () => {
    const week = { sessions: [s('late', hm(13), hm(14)), s('early', hm(9), hm(10)), s('next', hm(10), hm(11)), s('other', hm(9), hm(10), ['b']), s('tue', hm(9), hm(10), ['a'], 1)] }
    const days = childDays('a', week)
    expect(days[0].map((e) => (e.kind === 'gap' ? `gap ${e.start}-${e.end}` : e.session.id))).toEqual([
      'early',
      'next',
      `gap ${hm(11)}-${hm(13)}`,
      'late',
    ])
    expect(days[1]).toHaveLength(1)
    expect(days[2]).toEqual([])
  })

  it('shows uncovered proposal items without letting them close a gap', () => {
    const [a, b, c] = [s('a1', hm(9), hm(10)), s('a2', hm(10), hm(11)), s('a3', hm(11), hm(12))]
    const days = childDays('a', { sessions: [] }, [
      { session: a, status: 'kept', reasons: [] },
      { session: b, status: 'uncovered', reasons: ['blocked'] },
      { session: c, status: 'moved', from: c, reasons: ['blocked'] },
    ])
    expect(days[0].map((e) => (e.kind === 'gap' ? 'gap' : e.status))).toEqual(['kept', 'uncovered', 'gap', 'moved'])
  })
})
