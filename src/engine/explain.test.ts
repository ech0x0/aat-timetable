import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm, placedSessions } from '../model'
import type { Day, PlannerData, Session } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { BENDABLE, explainUncovered } from './explain'
import { generate } from './generate'
import { context, hardCodes, sessionViolations } from './validate'

const absent = (d: PlannerData, therapistId: string, day: Day): PlannerData => ({
  ...d,
  blocks: [...d.blocks, { therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' }],
})
const onlyFrom = (d: PlannerData, childId: string, from: number): PlannerData => ({
  ...d,
  children: d.children.map((c) => (c.id === childId ? { ...c, availability: DAYS.map((day) => ({ day, start: from, end: DAY_END })) } : c)),
})
// Demo mic with A.S. available only after 14:00 (milestone 3 and 8).
const as14 = onlyFrom(demoData, 'as', hm(14))

describe('explainUncovered', () => {
  it('on Demo mic with A.S. only after 14:00, explains the A.S. Tuesday session per compatible therapist', () => {
    const s = demoWeek.sessions.find((x) => x.id === 'l-1-810')! // Marți 13:30-14:30 A.S. with L.
    const rest = demoWeek.sessions.filter((x) => x !== s)
    const ex = explainUncovered(s, rest, as14)
    // A.S. is compatible with all three therapists.
    expect(ex.therapists.map((t) => t.therapistId)).toEqual(['aa', 'l', 's'])
    for (const t of ex.therapists) expect(t.slot.day).toBe(1)
    // L. is free on Tuesday only until 15:00, and A.S. is with A.A. from 14:30.
    expect(ex.therapists.find((t) => t.therapistId === 'l')!.reasons.length).toBeGreaterThan(0)
    expect(ex.nearest!.session.day).toBe(1)
    expect(ex.nearest!.session.start).toBeGreaterThanOrEqual(hm(14))
    expect(explainUncovered(s, rest, as14)).toEqual(ex) // deterministic
  })

  it('says why with no nearest slot when only hard rules are left', () => {
    // A.S. only with A.A., only Tuesday and Friday 14:00-16:00: generate leaves one A.S. session uncovered.
    const data: PlannerData = {
      ...as14,
      compat: as14.compat.filter((c) => c.childId !== 'as' || c.therapistId === 'aa'),
      children: as14.children.map((c) =>
        c.id === 'as' ? { ...c, availability: ([1, 4] as Day[]).map((day) => ({ day, start: hm(14), end: hm(16) })) } : c),
    }
    const p = generate(demoWeek, data)
    const uncovered = p.filter((i) => i.status === 'uncovered')
    expect(uncovered.length).toBeGreaterThan(0)
    for (const i of uncovered) {
      const ex = explainUncovered(i.session, placedSessions(p), data)
      expect(ex.therapists.map((t) => t.therapistId)).toEqual(['aa'])
      expect(ex.therapists[0].reasons.length).toBeGreaterThan(0)
      expect(ex.nearest).toBeUndefined()
      expect(ex.candidates).toEqual([])
    }
  })

  it('offers the same-day slot that only bends the daily cap', () => {
    // A.A. works 6 h on Tuesday; L. and Ș. are absent: A.S. fits on Tuesday only past A.A.'s 6.5 h cap.
    const data = absent(absent(as14, 'l', 1), 's', 1)
    const week: Session[] = [{ id: 'x', day: 1, start: hm(8), end: hm(14), therapistId: 'aa', childIds: ['ac'] }]
    const s: Session = { id: 'y', day: 1, start: hm(14), end: hm(15), therapistId: 'l', childIds: ['as'] }
    const ex = explainUncovered(s, week, data)
    expect(ex.nearest).toEqual({ session: { ...s, therapistId: 'aa' }, bends: ['dailyCap'] })
    expect(ex.therapists).toEqual([
      { therapistId: 'aa', reasons: ['dailyCap'], slot: { ...s, therapistId: 'aa' } },
      expect.objectContaining({ therapistId: 'l', reasons: ['blocked'] }),
      expect.objectContaining({ therapistId: 's', reasons: ['blocked'] }),
    ])
  })

  it('offers up to three slots, same day first, one per therapist and day', () => {
    const data = absent(absent(as14, 'l', 1), 's', 1)
    const week: Session[] = [{ id: 'x', day: 1, start: hm(8), end: hm(14), therapistId: 'aa', childIds: ['ac'] }]
    const s: Session = { id: 'y', day: 1, start: hm(14), end: hm(15), therapistId: 'l', childIds: ['as'] }
    const ex = explainUncovered(s, week, data)
    expect(ex.candidates).toEqual([
      { session: { ...s, therapistId: 'aa' }, bends: ['dailyCap'] },
      // Then the nearest other day, at the same hour: the session's own therapist first.
      { session: { ...s, day: 0 }, bends: [] },
      { session: { ...s, day: 0, therapistId: 'aa' }, bends: [] },
    ])
    expect(ex.nearest).toBe(ex.candidates[0])
  })

  it('does not count a wait at the original day and time, as generate does not', () => {
    // a waits an hour between 09-10 with y and the uncovered 11-12 with x (absent); that wait was already in the week.
    const all = DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END }))
    const data: PlannerData = {
      therapists: ['x', 'y'].map((id) => ({ id, name: id, contractHours: 8 as const, specialty: '', room: '' })),
      children: [{ id: 'a', initials: 'a', availability: all }],
      compat: ['x', 'y'].map((therapistId) => ({ childId: 'a', therapistId })),
      groups: { allowed: [], forbidden: [] },
      blocks: [{ therapistId: 'x', day: 0, start: DAY_START, end: DAY_END, kind: 'absent' }],
    }
    const week: Session[] = [{ id: 'w', day: 0, start: hm(9), end: hm(10), therapistId: 'y', childIds: ['a'] }]
    const s: Session = { id: 's', day: 0, start: hm(11), end: hm(12), therapistId: 'x', childIds: ['a'] }
    expect(explainUncovered(s, week, data).nearest).toEqual({ session: { ...s, therapistId: 'y' }, bends: [] })
    expect(explainUncovered(s, week, data).therapists.find((t) => t.therapistId === 'y')).toMatchObject({ reasons: [], slot: { start: hm(11) } })
  })

  it('never bends a child\'s daily maximum or absence', () => {
    // A.S. may get only 1 h a day and is absent Monday; a 1 h A.S. session already sits on Tuesday to Friday.
    const data: PlannerData = {
      ...demoData,
      children: demoData.children.map((c) => (c.id === 'as' ? { ...c, dailyMaxMinutes: 60 } : c)),
      childAbsences: [{ childId: 'as', day: 0 }],
    }
    const week: Session[] = ([1, 2, 3, 4] as Day[]).map((day) => ({ id: `w${day}`, day, start: hm(9), end: hm(10), therapistId: 'aa', childIds: ['as'] }))
    const s: Session = { id: 'y', day: 0, start: hm(14), end: hm(15), therapistId: 'l', childIds: ['as'] }
    const ex = explainUncovered(s, week, data)
    expect(ex.candidates).toEqual([])
    for (const t of ex.therapists) expect(t.reasons).toContain('childAbsent')
    expect(explainUncovered({ ...s, day: 1 }, week, data).therapists.every((t) => t.reasons.includes('childDailyCap'))).toBe(true)
  })

  it('never suggests a slot past an absence, a block, an overlap, incompatibility or availability', () => {
    const cases: [PlannerData, Session[]][] = [
      [as14, demoWeek.sessions],
      [absent(as14, 'l', 1), demoWeek.sessions],
      [absent(absent(as14, 'aa', 1), 's', 4), demoWeek.sessions],
      [absent(onlyFrom(demoLargeData, demoLargeData.children[0].id, hm(15)), demoLargeData.therapists[0].id, 2), demoLargeWeek.sessions],
    ]
    let offered = 0
    for (const [data, week] of cases) {
      const ctx = context(data)
      for (const s of week) {
        const rest = week.filter((x) => x !== s)
        for (const n of explainUncovered(s, rest, data).candidates) {
          offered++
          expect(sessionViolations(n.session, rest, ctx, false)).toEqual([])
          // At the session's own day and time, a long block was already in the week (as in generate).
          const same = n.session.day === s.day && n.session.start === s.start
          expect(hardCodes(n.session, rest, ctx, false).every((c) => BENDABLE.includes(c) || (same && c === 'childLongBlock'))).toBe(true)
          expect(n.bends.every((c) => BENDABLE.includes(c))).toBe(true)
        }
      }
    }
    expect(offered).toBeGreaterThan(0)
  })
})
