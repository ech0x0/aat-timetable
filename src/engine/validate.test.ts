import { describe, expect, it } from 'vitest'
import { CAPS, DAYS, demoData, demoWeek, hm, STEP } from '../model'
import type { PlannerData, Session } from '../model'
import { generate } from './generate'
import { context, maxBlock, validate } from './validate'

describe('demo seed', () => {
  it('references known therapists and children, with 30-minute steps', () => {
    const therapistIds = new Set(demoData.therapists.map((t) => t.id))
    const childIds = new Set(demoData.children.map((c) => c.id))
    expect(demoWeek.sessions.length).toBeGreaterThan(0)
    for (const s of demoWeek.sessions) {
      expect(therapistIds.has(s.therapistId)).toBe(true)
      s.childIds.forEach((id) => expect(childIds.has(id)).toBe(true))
      expect(s.start % STEP).toBe(0)
      expect(s.end % STEP).toBe(0)
      expect(s.end).toBeGreaterThan(s.start)
    }
  })

  it('only pairs children with compatible therapists', () => {
    const ok = new Set(demoData.compat.map((c) => `${c.childId}|${c.therapistId}`))
    for (const s of demoWeek.sessions) for (const c of s.childIds) expect(ok.has(`${c}|${s.therapistId}`)).toBe(true)
  })

  it('stays within the contract day caps', () => {
    for (const t of demoData.therapists) {
      for (let day = 0; day < 5; day++) {
        const mins = demoWeek.sessions
          .filter((s) => s.therapistId === t.id && s.day === day)
          .reduce((n, s) => n + s.end - s.start, 0)
        expect(mins).toBeLessThanOrEqual(CAPS[t.contractHours].dayMinutes)
      }
    }
  })
})

describe('validate', () => {
  it('reports only child gaps on the demo week (the sheet omits sessions with other therapists)', () => {
    const codes = new Set(validate(demoWeek, demoData).map((v) => v.code))
    expect([...codes]).toEqual(['childGap'])
    // Nothing breaks a rule, so the only changes shorten the children's gaps or even out the load.
    const comfort = ['shortenGap', 'balance', 'merged']
    expect(generate(demoWeek, demoData).every((i) => i.status === 'kept' || i.reasons.every((r) => comfort.includes(r)))).toBe(true)
  })

  const data: PlannerData = {
    therapists: [
      { id: 't1', name: 'T1', contractHours: 6, specialty: '', room: '' },
      { id: 't2', name: 'T2', contractHours: 8, specialty: '', room: '' },
    ],
    children: ['a', 'b', 'c', 'd'].map((id) => ({
      id,
      initials: id,
      availability: DAYS.map((day) => ({ day, start: id === 'd' ? hm(14) : hm(8), end: hm(18, 30) })),
    })),
    compat: ['a', 'b', 'c', 'd'].flatMap((c) => ['t1', 't2'].filter((t) => c !== 'c' || t === 't1').map((t) => ({ childId: c, therapistId: t }))),
    groups: { allowed: [['a', 'b']], forbidden: [['a', 'c']] },
    blocks: [{ therapistId: 't1', day: 0, start: hm(12), end: hm(13), kind: 'roșu' }],
  }
  let n = 0
  const s = (therapistId: string, day: 0 | 1 | 2 | 3 | 4, start: number, end: number, ...childIds: string[]): Session => ({
    id: `s${n++}`,
    therapistId,
    day,
    start,
    end,
    childIds,
  })
  const codes = (...sessions: Session[]) => validate({ sessions }, data).map((v) => v.code).sort()

  it('flags blocks, incompatibility and child availability', () => {
    expect(codes(s('t1', 0, hm(12), hm(12, 30), 'a'))).toEqual(['blocked'])
    expect(codes(s('t2', 1, hm(9), hm(10), 'c'))).toEqual(['incompatible'])
    expect(codes(s('t2', 1, hm(13, 30), hm(14, 30), 'd'))).toEqual(['childUnavailable'])
    expect(codes(s('t2', 1, hm(14), hm(15), 'd'))).toEqual([])
  })

  it('flags overlaps, except approved groups', () => {
    expect(codes(s('t1', 1, hm(9), hm(10), 'a'), s('t1', 1, hm(9), hm(10), 'b'))).toEqual([])
    expect(codes(s('t1', 1, hm(9), hm(10), 'a'), s('t1', 1, hm(9, 30), hm(10), 'c'))).toEqual(['forbiddenGroup', 'forbiddenGroup'])
    // Not approved is not forbidden: forbiddenGroup is only for a forbidden set.
    expect(codes(s('t1', 1, hm(9), hm(10), 'b'), s('t1', 1, hm(9), hm(10), 'c'))).toEqual(['therapistOverlap', 'therapistOverlap'])
    expect(codes(s('t1', 1, hm(9), hm(10), 'a'), s('t2', 1, hm(9, 30), hm(10), 'a'))).toEqual(['childOverlap', 'childOverlap'])
    expect(codes(s('t1', 1, hm(9), hm(10), 'b', 'c'))).toEqual(['groupNotApproved'])
    expect(codes(s('t1', 1, hm(9), hm(10), 'a', 'c'))).toEqual(['forbiddenGroup'])
  })

  it('flags caps and child gaps over 30 minutes', () => {
    expect(codes(s('t1', 1, hm(8), hm(13, 30), 'a'))).toEqual(['dailyCap'])
    expect(codes(...DAYS.map((d) => s('t2', d, hm(8), hm(15), 'b')))).toEqual([...DAYS.map(() => 'dailyCap'), 'weeklyCap'])
    expect(codes(s('t1', 2, hm(8), hm(9), 'a'), s('t2', 2, hm(9, 30), hm(10), 'a'))).toEqual([])
    expect(codes(s('t1', 2, hm(8), hm(9), 'a'), s('t2', 2, hm(10), hm(11), 'a'))).toEqual(['childGap'])
  })

  it("warns once about back-to-back sessions longer than the Max. bloc the coordinator set, on the block's last session", () => {
    const week = { sessions: [s('t1', 2, hm(8), hm(9), 'a'), s('t2', 2, hm(9), hm(10), 'a')] }
    const capped = (minutes: number) => ({ ...data, children: data.children.map((c) => (c.id === 'a' ? { ...c, maxBlockMinutes: minutes } : c)) })
    expect(validate(week, capped(90))).toEqual([{ code: 'childLongBlock', sessionId: week.sessions[1].id, childId: 'a', day: 2 }])
    // None set (the generator then keeps the child's own longest block), a longer one, or one long session alone: fine.
    expect(validate(week, data)).toEqual([])
    expect(validate(week, capped(120))).toEqual([])
    expect(validate({ sessions: [s('t1', 2, hm(8), hm(10), 'a')] }, capped(90))).toEqual([])
  })

  it("takes a child's Max. bloc from the base week when none is set, never below 60 minutes", () => {
    const base = [s('t1', 2, hm(8), hm(9), 'a'), s('t2', 2, hm(9), hm(10, 30), 'a'), s('t1', 3, hm(8), hm(8, 30), 'b')]
    const ctx = context(data, base)
    expect([maxBlock(ctx, 'a'), maxBlock(ctx, 'b'), maxBlock(ctx, 'c')]).toEqual([150, 60, 60])
    expect(maxBlock(context({ ...data, children: data.children.map((c) => (c.id === 'a' ? { ...c, maxBlockMinutes: 90 } : c)) }, base), 'a')).toBe(90)
    expect(maxBlock(context(data), 'a')).toBeUndefined()
  })
})

describe('child daily maximum and absences', () => {
  const data: PlannerData = {
    therapists: [{ id: 't', name: 'T', contractHours: 8, specialty: '', room: '' }],
    children: ['a', 'b'].map((id) => ({ id, initials: id, availability: DAYS.map((day) => ({ day, start: hm(8), end: hm(18, 30) })) })),
    compat: ['a', 'b'].map((childId) => ({ childId, therapistId: 't' })),
    groups: { allowed: [['a', 'b']], forbidden: [] },
    blocks: [],
  }
  const at = (id: string, day: 0 | 1, start: number, end: number, ...childIds: string[]): Session => ({ id, day, start, end, therapistId: 't', childIds })

  it('flags a child over their daily maximum once per day, on the last session', () => {
    const capped = { ...data, children: data.children.map((c) => (c.id === 'a' ? { ...c, dailyMaxMinutes: 120 } : c)) }
    const week = { sessions: [at('x', 0, hm(9), hm(10), 'a'), at('y', 0, hm(10, 30), hm(12), 'a', 'b'), at('z', 1, hm(9), hm(11), 'a')] }
    expect(validate(week, capped)).toEqual([{ code: 'childDailyCap', sessionId: 'y', childId: 'a', day: 0 }])
    expect(validate(week, data)).toEqual([])
  })

  it('flags a session on a day its child is absent', () => {
    const away = { ...data, childAbsences: [{ childId: 'b', day: 0 as const }] }
    expect(validate({ sessions: [at('x', 0, hm(9), hm(10), 'a', 'b'), at('y', 1, hm(9), hm(10), 'b')] }, away).map((v) => [v.code, v.sessionId, v.childId]))
      .toEqual([['childAbsent', 'x', 'b']])
  })
})

describe('weekly hours target per child', () => {
  // A.S. has 0.5 + 1 + 0.5 + 1 + 1.5 = 4.5 hours in the demo week.
  const withTarget = (h: number): PlannerData => ({
    ...demoData,
    children: demoData.children.map((c) => (c.id === 'as' ? { ...c, weeklyMinutes: h * 60 } : c)),
  })
  const short = (data: PlannerData) => validate(demoWeek, data).filter((v) => v.code === 'childHours')

  it('warns when the week gives a child fewer hours than the target, and only then', () => {
    expect(short(withTarget(5))).toEqual([{ code: 'childHours', sessionId: '', childId: 'as' }])
    expect(short(withTarget(4.5))).toEqual([])
    expect(short(demoData)).toEqual([])
  })

  it('is a warning: the generator plans the same week with or without it', () => {
    expect(generate(demoWeek, withTarget(10))).toEqual(generate(demoWeek, demoData))
  })
})
