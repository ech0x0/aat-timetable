import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, demoData, demoWeek, hm, moves, placedSessions } from '../model'
import type { Day, PlannerData, Proposal, Session, Therapist, Week } from '../model'
import { demoLargeData, demoLargeWeek } from '../model/demoLarge'
import { applyAccepted, changesByChild } from './accept'
import { generate, type GenerateOptions } from './generate'
import { therapistTotals } from './totals'
import { childBlocks, context, hardCodes, isHard, maxBlock, validate } from './validate'

const absent = (data: PlannerData, therapistId: string, day: Day): PlannerData => ({
  ...data,
  blocks: [...data.blocks, { therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' }],
})

/** Reasons for moving a session that breaks no rule: shorter waits, a fairer load, one longer session. */
const COMFORT = ['shortenGap', 'makeRoom', 'balance', 'merged']
const comfortOnly = (item: Proposal[number]) => item.reasons.every((r) => COMFORT.includes(r))

const weekOf = (p: Proposal): Week => ({ sessions: placedSessions(p) })
const hardViolations = (p: Proposal, data: PlannerData) => validate(weekOf(p), data).filter((v) => isHard(v.code))

/** Shape checks that hold for any proposal. */
function checkProposal(base: Week, p: Proposal, data: PlannerData, opts?: GenerateOptions) {
  expect(p).toHaveLength(base.sessions.length)
  expect(hardViolations(p, data)).toEqual([])
  p.forEach((item, i) => {
    if (item.status === 'kept') expect(item.session).toBe(base.sessions[i])
    if (item.status === 'moved') {
      expect(item.from).toBe(base.sessions[i])
      expect(item.reasons.length).toBeGreaterThan(0)
    }
    if (item.status === 'uncovered') {
      expect(item.session).toBe(base.sessions[i])
      expect(item.reasons.length).toBeGreaterThan(0)
    }
  })
  expect(generate(base, data, opts)).toEqual(p)
}

describe('generate on the demo week', () => {
  for (const day of DAYS) {
    it(`re-places L.'s sessions when L. is absent on day ${day}`, () => {
      const data = absent(demoData, 'l', day)
      const p = generate(demoWeek, data)
      checkProposal(demoWeek, p, data)
      p.forEach((item, i) => {
        const s = demoWeek.sessions[i]
        if (s.therapistId === 'l' && s.day === day) {
          expect(item.status).not.toBe('kept')
          if (item.status === 'moved') expect(item.reasons).toContain('blocked')
        } else if (item.status === 'moved') {
          // Any other change shortens a child's wait or evens out the load; a balance hand-over alone keeps the time.
          expect(comfortOnly(item)).toBe(true)
          if (item.reasons.join() === 'balance') expect([item.session.day, item.session.start, item.session.end]).toEqual([s.day, s.start, s.end])
        }
      })
    })
  }

  it('moves A.S. sessions before 14:00 or leaves them uncovered with childUnavailable', () => {
    const data: PlannerData = {
      ...demoData,
      children: demoData.children.map((c) =>
        c.id === 'as' ? { ...c, availability: DAYS.map((day) => ({ day, start: hm(14), end: DAY_END })) } : c,
      ),
    }
    const p = generate(demoWeek, data)
    checkProposal(demoWeek, p, data)
    const affected = p.filter((_, i) => demoWeek.sessions[i].childIds.includes('as') && demoWeek.sessions[i].start < hm(14))
    expect(affected.length).toBeGreaterThan(0)
    for (const item of affected) {
      if (item.status === 'moved') expect(item.session.start).toBeGreaterThanOrEqual(hm(14))
      else expect(item.reasons).toContain('childUnavailable')
    }
  })
})

describe('Generează repairs only what broke', () => {
  it('on Demo mic with L. absent Tuesday, moves only L.\'s Tuesday sessions and keeps every other one exactly', () => {
    const data = absent(demoData, 'l', 1)
    const p = generate(demoWeek, data)
    checkProposal(demoWeek, p, data)
    expect(p.some((i) => i.status === 'moved')).toBe(true)
    p.forEach((item, i) => {
      const s = demoWeek.sessions[i]
      if (item.status === 'moved') expect([item.from!.therapistId, item.from!.day]).toEqual(['l', 1])
      if (s.therapistId !== 'l' || s.day !== 1) expect(item).toEqual({ session: s, status: 'kept', reasons: [] })
    })
  })

  it('tries another therapist at the same time first, then the same day, the other day last', () => {
    // Demo mic, L. and Ș. absent Monday-Thursday (the coordinator's critique).
    const data = absent(absent(absent(absent(demoData, 'l', 0), 'l', 1), 'l', 2), 'l', 3)
    const both = [0, 1, 2, 3].reduce((d, day) => absent(d, 's', day as Day), data)
    const p = generate(demoWeek, both)
    checkProposal(demoWeek, p, both)
    const at = (id: string) => p[demoWeek.sessions.findIndex((s) => s.id === id)].session
    // D.B. Luni 11-12 with L.: A.A. is free then, so the time stays (it used to move to 10:00).
    expect(at('l-0-660')).toMatchObject({ therapistId: 'aa', day: 0, start: hm(11) })
    // N.D. Miercuri 9-10 keeps 9:00 with A.A. (it used to move to 10:00 and push D.B. 10-12 to Tuesday).
    // A.A.'s own N.D. 11-12 and daily cap (6.5 h) leave room for only one of the two that Wednesday.
    expect(at('l-2-540')).toMatchObject({ therapistId: 'aa', day: 2, start: hm(9) })
    expect(at('l-2-600').day).not.toBe(2)
    // D.C. Luni 15-16 with Ș.: A.A. has A.C. at 15:00, so the next time that day, by D.C.'s 17:00 session.
    expect(at('s-0-900')).toMatchObject({ therapistId: 'aa', day: 0, start: hm(16) })
    // Searched together, fewer sessions change day than one by one (10 before).
    expect(p.filter((i) => i.status === 'moved' && i.session.day !== i.from!.day).length).toBeLessThanOrEqual(7)
  })

  it('searches the re-placed sessions together, so one does not push another to another day', () => {
    // x is absent; y is free on Monday only 08-11. b comes on Monday only from 10:00. In base order a takes
    // y 09-11 (its own time), which would push b to Tuesday; together, a goes to 08-10 and b keeps 10-11.
    const all = DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END }))
    const s = (id: string, child: string, from: number, to: number): Session => ({ id, therapistId: 'x', childIds: [child], day: 0, start: hm(from), end: hm(to) })
    const week: Week = { sessions: [s('1', 'a', 9, 11), s('2', 'b', 10, 11)] }
    const t = (id: string): Therapist => ({ id, name: id, contractHours: 8, specialty: '', room: '' })
    const data: PlannerData = {
      therapists: [t('x'), t('y')],
      children: [{ id: 'a', initials: 'a', availability: all }, { id: 'b', initials: 'b', availability: all.map((w) => (w.day ? w : { ...w, start: hm(10) })) }],
      compat: ['x', 'y'].flatMap((therapistId) => ['a', 'b'].map((childId) => ({ childId, therapistId }))),
      groups: { allowed: [], forbidden: [] },
      blocks: [
        ...DAYS.map((day) => ({ therapistId: 'x', day, start: DAY_START, end: DAY_END, kind: 'absent' as const })),
        { therapistId: 'y', day: 0, start: hm(11), end: DAY_END, kind: 'roșu' },
      ],
    }
    const p = generate(week, data)
    checkProposal(week, p, data)
    expect(p.map((i) => [i.session.therapistId, i.session.day, i.session.start])).toEqual([['y', 0, hm(8)], ['y', 0, hm(10)]])
  })

  it('moves nothing when nothing was edited', () => {
    for (const [data, base] of [[demoData, demoWeek], [demoLargeData, demoLargeWeek]] as const)
      expect(generate(base, data).every((i, k) => i.status === 'kept' && i.session === base.sessions[k])).toBe(true)
  })
})

describe('balancing the therapists', () => {
  const loadRatios = (week: Week, data: PlannerData) =>
    data.therapists.map((t) => {
      const totals = therapistTotals(week, t)
      return totals.week / totals.weekCap
    })
  const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs)

  it('evens out the demo week by contract hours, keeping the time of each hand-over, and is stable on its result', () => {
    const p = generate(demoWeek, demoData, { optimize: true, keepTherapist: false })
    checkProposal(demoWeek, p, demoData, { optimize: true, keepTherapist: false })
    expect(p.some((i) => i.status === 'moved')).toBe(true)
    expect(spread(loadRatios(weekOf(p), demoData))).toBeLessThan(spread(loadRatios(demoWeek, demoData)))
    p.forEach((item, i) => {
      if (item.reasons.join() === 'balance') expect([item.session.day, item.session.start]).toEqual([demoWeek.sessions[i].day, demoWeek.sessions[i].start])
    })
    // Approving the proposal and generating again changes nothing more.
    expect(generate(weekOf(p), demoData, { optimize: true, keepTherapist: false }).every((i) => i.status === 'kept')).toBe(true)
  })

  it('with keepTherapist (the default), Optimizează never hands a session to another therapist', () => {
    const p = generate(demoWeek, demoData, { optimize: true })
    checkProposal(demoWeek, p, demoData, { optimize: true })
    expect(p.some((i) => i.status === 'moved')).toBe(true)
    p.forEach((item, i) => expect(item.session.therapistId).toBe(demoWeek.sessions[i].therapistId))
    expect(p.some((i) => i.reasons.includes('balance'))).toBe(false)
  })

  it('spreads each therapist evenly over the days, and never to an incompatible therapist', () => {
    const t = (id: string): Therapist => ({ id, name: id, contractHours: 8, specialty: '', room: '' })
    const kids = ['a', 'b', 'c', 'd', 'e']
    // Everything starts with t1. e is compatible with t1 only, so its session stays.
    const sessions: Session[] = ([[0, 9], [0, 10], [1, 9], [1, 10], [2, 9]] as const).map(([day, h], i) => ({
      id: kids[i], day, start: hm(h), end: hm(h + 1), therapistId: 't1', childIds: [kids[i]],
    }))
    const data: PlannerData = {
      therapists: [t('t1'), t('t2')],
      children: kids.map((id) => ({ id, initials: id, availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) })),
      compat: kids.flatMap((childId) => (childId === 'e' ? ['t1'] : ['t1', 't2']).map((therapistId) => ({ childId, therapistId }))),
      groups: { allowed: [], forbidden: [] },
      blocks: [],
    }
    const p = generate({ sessions }, data, { optimize: true, keepTherapist: false })
    checkProposal({ sessions }, p, data, { optimize: true, keepTherapist: false })
    expect(p[4]).toMatchObject({ status: 'kept', session: { therapistId: 't1' } })
    // Monday and Tuesday each have one session per therapist.
    for (const day of [0, 1]) expect(p.filter((i) => i.session.day === day).map((i) => i.session.therapistId).sort()).toEqual(['t1', 't2'])
  })

  it('on Demo mic, moves a session at most 60 minutes, the same day and half of the day, to end a wait over 30 minutes, and makes no block longer than the child already has', () => {
    const p = generate(demoWeek, demoData, { optimize: true })
    checkProposal(demoWeek, p, demoData, { optimize: true })
    const gaps = (w: Week) => validate(w, demoData).filter((v) => v.code === 'childGap').length
    expect(gaps(weekOf(p))).toBeLessThan(gaps(demoWeek))
    const moved = p.filter((i) => i.status === 'moved')
    expect(moved.length).toBeGreaterThan(0)
    for (const i of moved) {
      expect(comfortOnly(i) && !i.reasons.includes('balance')).toBe(true)
      expect(i.session.day).toBe(i.from!.day)
      // A merged part sits at the start or the end of the merged session.
      const shift = Math.min(Math.abs(i.session.start - i.from!.start), i.reasons.includes('merged') ? Math.abs(i.session.end - i.from!.end) : Infinity)
      expect(shift).toBeLessThanOrEqual(60)
      expect(i.session.start < hm(13)).toBe(i.from!.start < hm(13))
    }
    // No Max. bloc is set, so each child's cap is their longest block in the base week (at least 60 minutes).
    const ctx = context(demoData, demoWeek.sessions)
    for (const c of demoData.children)
      for (const d of DAYS)
        for (const b of childBlocks(weekOf(p).sessions, c.id, d))
          if (b.length > 1) expect(Math.max(...b.map((s) => s.end)) - b[0].start, `${c.id} ${d}`).toBeLessThanOrEqual(maxBlock(ctx, c.id)!)
    const days = (w: Week, c: string) => new Set(w.sessions.filter((s) => s.childIds.includes(c)).map((s) => s.day))
    for (const c of demoData.children) expect([...days(weekOf(p), c.id)].every((d) => days(demoWeek, c.id).has(d))).toBe(true)
  })

  it('on Demo mic, moves M.N. 10:00 to 9:00 with Ș. on Wednesday to make room for M.B. (makeRoom), and links them for approval', () => {
    const p = generate(demoWeek, demoData, { optimize: true })
    checkProposal(demoWeek, p, demoData, { optimize: true })
    const wed = (c: string) => weekOf(p).sessions.filter((s) => s.day === 2 && s.childIds.includes(c)).map((s) => [s.start, s.end, s.therapistId])
    // M.B.'s 9:00-10:00 and 12:00-12:30 become 10:00-11:00 and 11:00-11:30, joined into one session.
    expect(wed('mb')).toEqual([[hm(10), hm(11.5), 's']])
    expect(wed('mn')).toEqual([[hm(9), hm(10), 's']])
    expect(p.find((i) => i.from?.id === 's-2-600')!.reasons).toEqual(['makeRoom'])
    expect(validate(weekOf(p), demoData).some((v) => v.code === 'childGap' && v.childId === 'mb' && v.day === 2)).toBe(false)
    const changes = changesByChild(demoWeek.sessions, p)
    expect(changes.find((c) => c.childId === 'mb')!.linked).toContain('mn')
    expect(changes.find((c) => c.childId === 'mn')!.linked).toContain('mb')
    // Refusing M.B. refuses M.N.'s move too: both stay as they were.
    const rest = new Set(changes.map((c) => c.childId).filter((c) => c !== 'mb' && c !== 'mn'))
    const kept = weekOf(applyAccepted(demoWeek.sessions, p, rest)).sessions
    for (const id of ['s-2-540', 's-2-600', 's-2-720']) expect(kept).toContainEqual(demoWeek.sessions.find((s) => s.id === id))
  })

  it('on Demo mare, where no child waits over 30 minutes, changes nothing', () => {
    expect(validate(demoLargeWeek, demoLargeData).some((v) => v.code === 'childGap')).toBe(false)
    expect(generate(demoLargeWeek, demoLargeData, { optimize: true }).every((i) => i.status === 'kept')).toBe(true)
  })

  it('closes a gap on the same day with the same therapist, then joins the two into one session', () => {
    const t: Therapist = { id: 't', name: 't', contractHours: 8, specialty: '', room: '' }
    const at = (id: string, h: number, long = 0.5): Session => ({ id, day: 0, start: hm(h), end: hm(h + long), therapistId: 't', childIds: ['a'] })
    const data: PlannerData = {
      therapists: [t],
      children: [{ id: 'a', initials: 'a', availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) }],
      compat: [{ childId: 'a', therapistId: 't' }],
      groups: { allowed: [], forbidden: [] },
      blocks: [],
    }
    const base = { sessions: [at('x', 9), at('y', 10.5)] }
    const p = generate(base, data, { optimize: true })
    checkProposal(base, p, data, { optimize: true })
    // One session moved next to the other, then both became one one-hour session.
    expect(p.map((i) => i.reasons.includes('shortenGap'))).toContain(true)
    expect(p.every((i) => i.status === 'moved' && i.reasons.includes('merged'))).toBe(true)
    expect(weekOf(p).sessions).toHaveLength(1)
    expect(weekOf(p).sessions[0]).toMatchObject({ day: 0, therapistId: 't', childIds: ['a'] })
    expect(weekOf(p).sessions[0].end - weekOf(p).sessions[0].start).toBe(60)
    // A pinned session never moves, nor merges: the other one comes to it and stays separate.
    const pinned = { sessions: [at('x', 9), { ...at('y', 10.5), pinned: true as const }] }
    const q = generate(pinned, data, { optimize: true })
    expect(q[1].status).toBe('kept')
    expect(q[0]).toMatchObject({ status: 'moved', session: { start: hm(10) } })
    // A wait it cannot end within 60 minutes stays; so does one only a move across 13:00 would end.
    expect(generate({ sessions: [at('x', 9, 1), at('y', 13, 1)] }, data, { optimize: true }).every((i) => i.status === 'kept')).toBe(true)
    const noon = { sessions: [{ ...at('x', 11, 1), pinned: true as const }, at('y', 13)] }
    expect(generate(noon, data, { optimize: true }).every((i) => i.status === 'kept')).toBe(true)
    // Never into a block over the child's Max. bloc: with 10:30-11:00 blocked, only 10:00 would end the
    // wait, making 8:30-10:30 one block of 120 minutes, so the session stays.
    const red = { ...data, blocks: [{ therapistId: 't', day: 0 as const, start: hm(10.5), end: hm(11), kind: 'roșu' as const }] }
    const tight = { sessions: [{ ...at('x', 8.5, 1.5), pinned: true as const }, at('y', 11)] }
    expect(generate(tight, red, { optimize: true })[1].status).toBe('kept')
    expect(generate(tight, { ...red, children: [{ ...data.children[0], maxBlockMinutes: 120 }] }, { optimize: true })[1].session.start).toBe(hm(10))
  })

  it('never moves a session to another day to shorten a wait of 30 minutes or less', () => {
    // In the large demo, O.V. waits 30 minutes on Tuesday (allowed): that session stays on Tuesday.
    const p = generate(demoLargeWeek, absent(demoLargeData, 'bi', 0), { optimize: true, keepTherapist: false })
    expect(p.find((i) => i.session.id === 'cp-1-870' || i.from?.id === 'cp-1-870')!.session.day).toBe(1)
  })

    it('leaves pinned sessions with their therapist', () => {
    const pinned = { sessions: demoWeek.sessions.map((s) => ({ ...s, pinned: true as const })) }
    expect(generate(pinned, demoData).every((i) => i.status === 'kept')).toBe(true)
  })
})

describe('merging back-to-back sessions', () => {
  /** Pairs of placed sessions with the same therapist and children where one starts as the other ends. */
  const backToBack = (w: Week) =>
    w.sessions.filter((a) => w.sessions.some((b) =>
      b !== a && b.therapistId === a.therapistId && b.day === a.day && b.start === a.end &&
      [...b.childIds].sort().join() === [...a.childIds].sort().join() && (b.note ?? '') === (a.note ?? '')))

  it("leaves no two sessions of the same child and therapist end to end in either demo, unless together they pass the child's Max. bloc", () => {
    for (const [data, base] of [[demoData, demoWeek], [demoLargeData, demoLargeWeek]] as const) {
      const p = generate(base, data, { optimize: true })
      checkProposal(base, p, data, { optimize: true })
      const ctx = context(data, base.sessions)
      const cap = (s: Session) => Math.min(...s.childIds.map((c) => maxBlock(ctx, c)!))
      const week = weekOf(p)
      for (const a of backToBack(week)) {
        const b = week.sessions.find((b) => b !== a && b.therapistId === a.therapistId && b.day === a.day && b.start === a.end)
        if (b) expect(b.end - a.start).toBeGreaterThan(cap(a))
      }
      for (const i of p) if (i.reasons.includes('merged')) expect(i.session.end - i.session.start).toBeLessThanOrEqual(cap(i.session))
    }
  })

  it('keeps sessions with different notes apart', () => {
    const t: Therapist = { id: 't', name: 't', contractHours: 8, specialty: '', room: '' }
    const data: PlannerData = {
      therapists: [t],
      children: [{ id: 'a', initials: 'a', availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) }],
      compat: [{ childId: 'a', therapistId: 't' }],
      groups: { allowed: [], forbidden: [] },
      blocks: [],
    }
    const s = (id: string, h: number, note?: string): Session => ({ id, day: 0, start: hm(h), end: hm(h + 0.5), therapistId: 't', childIds: ['a'], ...(note && { note }) })
    expect(weekOf(generate({ sessions: [s('x', 9), s('y', 9.5, 'psped')] }, data, { optimize: true })).sessions).toHaveLength(2)
    expect(weekOf(generate({ sessions: [s('x', 9), s('y', 9.5)] }, data, { optimize: true })).sessions).toHaveLength(1)
    // Joined where they already were: one session, and for the grid and the counters nothing moved.
    expect(moves(generate({ sessions: [s('x', 9), s('y', 9.5)] }, data, { optimize: true })).size).toBe(0)
    // Never past the child's Max. bloc: of four half hours in a row, with 90 minutes set, the first three join.
    const capped = { ...data, children: [{ ...data.children[0], maxBlockMinutes: 90 }] }
    const four = weekOf(generate({ sessions: [s('w', 9), s('x', 9.5), s('y', 10), s('z', 10.5)] }, capped, { optimize: true })).sessions
    expect(four.map((x) => x.end - x.start)).toEqual([90, 30])
  })
})

describe('generate edge cases', () => {
  const t = (id: string): Therapist => ({ id, name: id, contractHours: 6, specialty: '', room: '' })
  const s = (id: string, therapistId: string, childIds: string[]): Session => ({
    id,
    therapistId,
    childIds,
    day: 0,
    start: hm(9),
    end: hm(10),
  })
  const base: Week = { sessions: [s('x', 't', ['a']), s('y', 'u', ['b'])] }
  // t is free only Monday 09:00-10:00, u is absent all week.
  const data: PlannerData = {
    therapists: [t('t'), t('u')],
    children: ['a', 'b'].map((id) => ({ id, initials: id, availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) })),
    compat: ['t', 'u'].flatMap((therapistId) => ['a', 'b'].map((childId) => ({ childId, therapistId }))),
    groups: { allowed: [['a', 'b']], forbidden: [] },
    blocks: DAYS.flatMap((day) => [
      { therapistId: 'u', day, start: DAY_START, end: DAY_END, kind: 'absent' as const },
      ...(day === 0
        ? [
            { therapistId: 't', day, start: DAY_START, end: hm(9), kind: 'roșu' as const },
            { therapistId: 't', day, start: hm(10), end: DAY_END, kind: 'roșu' as const },
          ]
        : [{ therapistId: 't', day, start: DAY_START, end: DAY_END, kind: 'roșu' as const }]),
    ]),
  }

  it('uses an approved group as a last resort', () => {
    const p = generate(base, data)
    checkProposal(base, p, data)
    expect(p[1]).toMatchObject({ status: 'moved', session: { therapistId: 't', day: 0, start: hm(9) } })
  })

  it('leaves the session uncovered, with reasons, when no group is approved', () => {
    const noGroup = { ...data, groups: { allowed: [], forbidden: [] } }
    const p = generate(base, noGroup)
    checkProposal(base, p, noGroup)
    expect(p[1].status).toBe('uncovered')
    expect(p[1].reasons[0]).toBe('blocked')
    expect(p[1].reasons).toContain('therapistOverlap')
  })

  it('never moves a session where the child would wait over 30 minutes (the brief\'s example)', () => {
    // A. has 09-10 with X and 10-11 with Y on Monday; the third session (Z, absent) fits Y only at 12-13
    // on Monday, or on Tuesday. Monday 12-13 would leave A. waiting an hour.
    const one = (id: string, therapistId: string, day: Day, h: number): Session => ({ id, therapistId, childIds: ['a'], day, start: hm(h), end: hm(h + 1) })
    const tri: PlannerData = {
      therapists: [t('x'), t('y'), t('z')],
      children: [{ id: 'a', initials: 'A.', availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) }],
      compat: ['x', 'y', 'z'].map((therapistId) => ({ childId: 'a', therapistId })),
      groups: { allowed: [], forbidden: [] },
      blocks: [
        { therapistId: 'z', day: 0, start: DAY_START, end: DAY_END, kind: 'absent' },
        { therapistId: 'x', day: 0, start: DAY_START, end: hm(9), kind: 'roșu' },
        { therapistId: 'x', day: 0, start: hm(10), end: DAY_END, kind: 'roșu' },
        { therapistId: 'y', day: 0, start: DAY_START, end: hm(10), kind: 'roșu' },
        { therapistId: 'y', day: 0, start: hm(11), end: hm(12), kind: 'roșu' },
        { therapistId: 'y', day: 0, start: hm(13), end: DAY_END, kind: 'roșu' },
        ...(['x', 'z'] as const).map((therapistId) => ({ therapistId, day: 1 as Day, start: DAY_START, end: DAY_END, kind: 'roșu' as const })),
        ...([2, 3, 4] as Day[]).flatMap((day) => ['x', 'y', 'z'].map((therapistId) => ({ therapistId, day, start: DAY_START, end: DAY_END, kind: 'roșu' as const }))),
      ],
    }
    const week: Week = { sessions: [one('1', 'x', 0, 9), one('2', 'y', 0, 10), one('3', 'z', 0, 11)] }
    const p = generate(week, tri)
    expect(p[2]).toMatchObject({ status: 'moved', session: { therapistId: 'y', day: 1 } })
    // With Tuesday blocked too, the session stays uncovered and says why, instead of the one-hour wait.
    const full = { ...tri, blocks: [...tri.blocks, { therapistId: 'y', day: 1 as Day, start: DAY_START, end: DAY_END, kind: 'roșu' as const }] }
    const q = generate(week, full)
    expect(q[2].status).toBe('uncovered')
    expect(q[2].reasons).toContain('childWait')
  })

  it('moves a re-placed session to its other valid slot so the next one fits (no order dependence)', () => {
    // x is absent all week; y is free only 09-10 on Monday and Tuesday. a comes any day, b only on Monday.
    // In base order a takes y Monday 09-10 first, the only slot b has; a can go to Tuesday instead.
    const one = (id: string, child: string, h: number): Session => ({ id, therapistId: 'x', childIds: [child], day: 0, start: hm(h), end: hm(h + 1) })
    const week: Week = { sessions: [one('1', 'a', 9), one('2', 'b', 10)] }
    const two: PlannerData = {
      therapists: [t('x'), t('y')],
      children: [
        { id: 'a', initials: 'a', availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) },
        { id: 'b', initials: 'b', availability: [{ day: 0, start: DAY_START, end: DAY_END }] },
      ],
      compat: ['x', 'y'].flatMap((therapistId) => ['a', 'b'].map((childId) => ({ childId, therapistId }))),
      groups: { allowed: [], forbidden: [] },
      blocks: [
        ...DAYS.map((day) => ({ therapistId: 'x', day, start: DAY_START, end: DAY_END, kind: 'absent' as const })),
        ...DAYS.flatMap((day) => (day > 1
          ? [{ therapistId: 'y', day, start: DAY_START, end: DAY_END, kind: 'roșu' as const }]
          : [{ therapistId: 'y', day, start: DAY_START, end: hm(9), kind: 'roșu' as const }, { therapistId: 'y', day, start: hm(10), end: DAY_END, kind: 'roșu' as const }])),
      ],
    }
    const p = generate(week, two)
    checkProposal(week, p, two)
    expect(p.map((i) => [i.status, i.session.therapistId, i.session.day, i.session.start])).toEqual([['moved', 'y', 1, hm(9)], ['moved', 'y', 0, hm(9)]])
  })

  it('never pairs a child with an incompatible therapist', () => {
    const noCompat = { ...data, compat: data.compat.filter((c) => !(c.childId === 'b' && c.therapistId === 't')) }
    const p = generate(base, noCompat)
    expect(p[1]).toMatchObject({ status: 'uncovered', reasons: ['blocked'] })
  })
})

describe('generate on a larger synthetic week', () => {
  // 6 therapists, 20 children; each hour slot gives every therapist a distinct child.
  const therapists: Therapist[] = Array.from({ length: 6 }, (_, i) => ({
    id: `t${i}`,
    name: `T${i}`,
    contractHours: i < 3 ? 8 : 6,
    specialty: '',
    room: '',
  }))
  const children = Array.from({ length: 20 }, (_, i) => ({
    id: `c${i}`,
    initials: `C${i}`,
    availability: DAYS.map((day) => ({ day, start: i === 5 ? hm(13) : DAY_START, end: DAY_END })),
  }))
  const starts = [hm(9), hm(10), hm(11), hm(14)]
  const sessions: Session[] = DAYS.flatMap((day) =>
    starts.flatMap((start, k) =>
      therapists.map((t, i) => ({
        id: `${t.id}-${day}-${start}`,
        day,
        start,
        end: start + 60,
        therapistId: t.id,
        childIds: [`c${(i + 6 * k + 3 * day) % 20}`],
      })),
    ),
  )
  const pairs = new Set(sessions.map((s) => `${s.childIds[0]}|${s.therapistId}`))
  children.forEach((c, i) => pairs.add(`${c.id}|t${(i + 2) % 6}`))
  const base: Week = { sessions }
  const data: PlannerData = {
    therapists,
    children,
    compat: [...pairs].map((p) => {
      const [childId, therapistId] = p.split('|')
      return { childId, therapistId }
    }),
    groups: { allowed: [['c0', 'c1'], ['c2', 'c3', 'c4']], forbidden: [['c6', 'c7']] },
    blocks: [{ therapistId: 't1', day: 4, start: hm(13), end: DAY_END, kind: 'roșu' }],
  }

  it('changes a week with no broken rule only to shorten gaps or even out the load', () => {
    const free = { ...data, blocks: [], children: children.map((c) => ({ ...c, availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) })) }
    const p = generate(base, free)
    checkProposal(base, p, free)
    expect(p.every((i) => i.status === 'kept' || comfortOnly(i))).toBe(true)
  })

  it('handles two absences and a restricted child', () => {
    const changed = absent(absent(data, 't0', 2), 't3', 3)
    const p = generate(base, changed)
    checkProposal(base, p, changed)
    expect(p.filter((i) => i.status === 'moved').length).toBeGreaterThan(0)
    // The absences, the restricted child and the Friday block force under 20 moves; every other change is for comfort.
    expect(p.filter((i) => !comfortOnly(i)).length).toBeLessThan(20)
  })
})

describe('pinned sessions', () => {
  it('keeps a pinned session in place even when it breaks a rule, and moves the others around it', () => {
    const first0 = demoWeek.sessions[0]
    const [first, second] = demoWeek.sessions.filter((s) => s.therapistId === first0.therapistId && s.day === first0.day)
    // A copy of `second` pinned over `first`'s slot: an overlap the generator must not resolve by moving the pin.
    const pin: Session = { ...second, id: 'pin', start: first.start, end: first.start + (second.end - second.start), pinned: true }
    const base: Week = { sessions: [first, pin, ...demoWeek.sessions.filter((s) => s !== first && s !== second)] }
    const p = generate(base, demoData)
    expect(p[1]).toEqual({ session: pin, status: 'kept', reasons: [] })
    expect(p[0].status).not.toBe('kept')
    expect(generate(base, demoData)).toEqual(p)
  })

  it('moves nothing when a pinned session puts A.A. over the daily cap (Plasează oricum)', () => {
    // A.A. works 4.5 h of 6.5 h on Wednesday: the first 3-hour pin there that breaks only the daily cap.
    const ctx = context(demoData)
    const pin = demoData.children.flatMap((c) =>
      Array.from({ length: (DAY_END - DAY_START) / 30 }, (_, k): Session =>
        ({ id: 'pin', day: 2, start: DAY_START + k * 30, end: DAY_START + k * 30 + 180, therapistId: 'aa', childIds: [c.id], pinned: true })),
    ).find((p) => p.end <= DAY_END && hardCodes(p, demoWeek.sessions, ctx).join() === 'dailyCap')!
    expect(pin).toBeDefined()
    const p = generate({ sessions: [...demoWeek.sessions, pin] }, demoData)
    expect(p.filter((i) => i.status !== 'kept')).toEqual([])
  })

  it('places a pinned session from unplaced as an ordinary one', () => {
    // A pin has no slot to keep once unplaced (e.g. "Fixată: da" typed on a Neplasate row in Excel).
    const [first, ...rest] = demoWeek.sessions
    const p = generate({ sessions: rest, unplaced: [{ ...first, pinned: true }] }, demoData)
    const item = p.at(-1)!
    expect(item.status).toBe('moved')
    expect('pinned' in item.session).toBe(false)
  })

  it('keeps two pinned sessions that overlap each other and places nothing generated over them', () => {
    // A.A. is red on Thursday from 16.00; both pins sit inside that block and on each other.
    const [c0, c1] = demoData.children.map((c) => c.id)
    const pins: Session[] = [
      { id: 'p1', day: 3, start: hm(16), end: hm(17), therapistId: 'aa', childIds: [c0], pinned: true },
      { id: 'p2', day: 3, start: hm(16), end: hm(17), therapistId: 'aa', childIds: [c1], pinned: true },
    ]
    const base: Week = { sessions: [...demoWeek.sessions, ...pins] }
    const p = generate(base, absent(demoData, 'l', 3))
    expect(p.slice(-2).map((i) => [i.session.id, i.status])).toEqual([['p1', 'kept'], ['p2', 'kept']])
    const clash = p.filter(
      (i) => !i.session.pinned && i.status !== 'uncovered' && i.session.therapistId === 'aa' && i.session.day === 3 &&
        i.session.start < hm(17) && hm(16) < i.session.end,
    )
    expect(clash).toEqual([])
  })
})

describe('child daily maximum and absences (M9)', () => {
  const withChild = (data: PlannerData, id: string, patch: Partial<PlannerData['children'][number]>): PlannerData => ({
    ...data,
    children: data.children.map((c) => (c.id === id ? { ...c, ...patch } : c)),
  })
  const childDay = (w: Week, child: string, day: number) =>
    w.sessions.filter((s) => s.day === day && s.childIds.includes(child)).reduce((a, s) => a + s.end - s.start, 0)

  it('Demo mic, D.B. max 2 h/day and A.S. absent Tuesday: A.S.\'s Tuesday sessions move to other days, valid, no child over the maximum', () => {
    const data: PlannerData = { ...withChild(demoData, 'db', { dailyMaxMinutes: 120 }), childAbsences: [{ childId: 'as', day: 1 }] }
    const before = childDay(demoWeek, 'as', 1)
    expect(before).toBeGreaterThan(0)
    for (const opts of [{}, { optimize: true }, { optimize: true, keepTherapist: false }]) {
      const p = generate(demoWeek, data, opts)
      const w = weekOf(p)
      expect(validate(w, data).filter((v) => isHard(v.code))).toEqual([])
      for (const day of DAYS) expect(childDay(w, 'db', day)).toBeLessThanOrEqual(120)
      expect(childDay(w, 'as', 1)).toBe(0)
      expect(p.filter((i) => i.status === 'moved' && i.reasons.includes('childAbsent'))).toHaveLength(3)
    }
  })

  it('re-places an absent child\'s sessions on other days, the same therapist first', () => {
    // A.S. has three sessions on Tuesday (A.A., L., Ș.).
    const data: PlannerData = { ...demoData, childAbsences: [{ childId: 'as', day: 1 }] }
    const p = generate(demoWeek, data)
    checkProposal(demoWeek, p, data)
    const tuesday = p.filter((i) => i.from?.day === 1 && i.from.childIds.includes('as'))
    expect(tuesday).toHaveLength(3)
    for (const i of tuesday) {
      expect(i.reasons[0]).toBe('childAbsent')
      expect(i.session.day).not.toBe(1)
    }
    expect(tuesday.filter((i) => i.session.therapistId === i.from!.therapistId).length).toBeGreaterThanOrEqual(2)
  })

  it('never goes over a child\'s daily maximum, and leaves uncovered what cannot fit under it', () => {
    // D.B. has 2 h on Monday (two sessions) and one 2 h session on Wednesday.
    const data = withChild(demoData, 'db', { dailyMaxMinutes: 60 })
    for (const opts of [{}, { optimize: true }]) {
      const p = generate(demoWeek, data, opts)
      expect(hardViolations(p, data)).toEqual([])
      for (const day of DAYS) expect(childDay(weekOf(p), 'db', day)).toBeLessThanOrEqual(60)
      const wed = p.find((i) => i.from?.id === 'l-2-600' || i.session.id === 'l-2-600')!
      expect(wed.status).toBe('uncovered')
      expect(wed.reasons[0]).toBe('childDailyCap')
    }
  })

  it('keeps a group\'s slot without the absent member and re-places their part alone', () => {
    // Large demo: A.B. + A.D. on Tuesday 9:00-10:00.
    const group = demoLargeWeek.sessions.find((s) => s.day === 1 && s.childIds.length === 2 && s.childIds.includes('ad'))!
    const data: PlannerData = { ...demoLargeData, childAbsences: [{ childId: 'ad', day: 1 }] }
    const p = generate(demoLargeWeek, data)
    expect(p).toHaveLength(demoLargeWeek.sessions.length + 1)
    expect(hardViolations(p, data)).toEqual([])
    const i = p.findIndex((x) => x.session.id === group.id)
    // Same slot, one child fewer: a change, from the whole group.
    expect(p[i]).toEqual({ session: { ...group, childIds: group.childIds.filter((c) => c !== 'ad') }, status: 'moved', from: group, reasons: ['childAbsent'] })
    const part = p[i + 1]
    expect(part.session.childIds).toEqual(['ad'])
    expect(part.reasons[0]).toBe('childAbsent')
    if (part.status === 'moved') expect(part.session.day).not.toBe(1)
    expect(generate(demoLargeWeek, data)).toEqual(p)
  })
})

describe('audit decisions', () => {
  const t = (id: string): Therapist => ({ id, name: id, contractHours: 8, specialty: '', room: '' })
  const all = DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END }))
  const one = (id: string, therapistId: string, childIds: string[], day: Day, h: number): Session =>
    ({ id, therapistId, childIds, day, start: hm(h), end: hm(h + 1) })
  const setup = (therapists: string[], compat: [string, string][], patch: Partial<PlannerData> = {}): PlannerData => ({
    therapists: therapists.map(t),
    children: [...new Set(compat.map(([c]) => c))].map((id) => ({ id, initials: id, availability: all })),
    compat: compat.map(([childId, therapistId]) => ({ childId, therapistId })),
    groups: { allowed: [], forbidden: [] },
    blocks: [],
    ...patch,
  })
  const away = (therapistId: string, days: readonly Day[] = DAYS) => days.map((day) => ({ therapistId, day, start: DAY_START, end: DAY_END, kind: 'absent' as const }))

  it('Generează keeps the therapist the search found; only Optimizează evens out the load', () => {
    // x is absent Monday; y (first in the list) is free at a's time but busy all week, z is free.
    const data = setup(['x', 'y', 'z'], [['a', 'x'], ['a', 'y'], ['a', 'z'], ['b', 'y']], { blocks: away('x', [0]) })
    const busy = DAYS.map((day) => ({ ...one(`b${day}`, 'y', ['b'], day, 10), end: hm(14) }))
    const base: Week = { sessions: [one('s', 'x', ['a'], 0, 9), ...busy] }
    const p = generate(base, data)
    checkProposal(base, p, data)
    expect(p[0]).toMatchObject({ status: 'moved', reasons: ['blocked'], session: { therapistId: 'y', day: 0, start: hm(9) } })
    const q = generate(base, data, { optimize: true, keepTherapist: false })
    expect(q.some((i) => i.reasons.includes('balance'))).toBe(true)
  })

  describe("a child's daily maximum keeps the session with the child's usual therapist", () => {
    const data = setup(['x', 'y'], [['a', 'x'], ['a', 'y']], { children: [{ id: 'a', initials: 'a', availability: all, dailyMaxMinutes: 60 }] })
    const monday = [one('early', 'x', ['a'], 0, 9), one('late', 'y', ['a'], 0, 11)]
    const kept = (sessions: Session[]) => generate({ sessions }, data).filter((i) => i.status === 'kept').map((i) => i.session.id)

    it('keeps the later session when it is with the usual therapist, whatever the base order', () => {
      // y has the most minutes with a in the base week.
      const sessions = [...monday, one('tue', 'y', ['a'], 1, 9), one('wed', 'y', ['a'], 2, 9)]
      expect(kept(sessions)).toContain('late')
      expect(kept(sessions)).not.toContain('early')
      expect(kept([...sessions].reverse()).sort()).toEqual(kept(sessions).sort())
    })

    it('keeps the earlier start on a tie, whatever the base order', () => {
      expect(kept(monday)).toEqual(['early'])
      expect(kept([...monday].reverse())).toEqual(['early'])
    })
  })

  it('splits a group that fits nowhere whole into one moved session per child, from the group', () => {
    // Only x suits both children together, and x is absent all week; y suits a, z suits b.
    const data = setup(['x', 'y', 'z'], [['a', 'x'], ['b', 'x'], ['a', 'y'], ['b', 'z']], { groups: { allowed: [['a', 'b']], forbidden: [] }, blocks: away('x') })
    const group = one('g', 'x', ['a', 'b'], 0, 9)
    const p = generate({ sessions: [group] }, data)
    expect(hardViolations(p, data)).toEqual([])
    expect(p).toEqual([
      { session: { ...group, id: 'g-a', childIds: ['a'], therapistId: 'y' }, status: 'moved', from: group, reasons: ['blocked', 'groupSplit'] },
      { session: { ...group, id: 'g-b', childIds: ['b'], therapistId: 'z' }, status: 'moved', from: group, reasons: ['blocked', 'groupSplit'] },
    ])
    expect(generate({ sessions: [group] }, data)).toEqual(p)
    // With a free therapist for the whole group, it stays one group.
    const whole = { ...data, compat: [...data.compat, { childId: 'a', therapistId: 'z' }] }
    expect(generate({ sessions: [group] }, whole)).toMatchObject([{ status: 'moved', session: { therapistId: 'z', childIds: ['a', 'b'] } }])
  })

  it("gives a Neplasată session its own reasons and its best slot's blockers, not every code of the week", () => {
    // x is absent; y is red all week but Monday 09-10, where b has a session. a does not come on Tuesday.
    const data = setup(['x', 'y'], [['a', 'x'], ['a', 'y'], ['b', 'y']], {
      children: [{ id: 'a', initials: 'a', availability: all.filter((w) => w.day !== 1) }, { id: 'b', initials: 'b', availability: all }],
      blocks: [...away('x'), { therapistId: 'y', day: 0, start: DAY_START, end: hm(9), kind: 'roșu' }, { therapistId: 'y', day: 0, start: hm(10), end: DAY_END, kind: 'roșu' },
        ...([1, 2, 3, 4] as Day[]).map((day) => ({ therapistId: 'y', day, start: DAY_START, end: DAY_END, kind: 'roșu' as const }))],
    })
    const p = generate({ sessions: [one('s', 'x', ['a'], 0, 9), one('o', 'y', ['b'], 0, 9)] }, data)
    expect(p[0]).toMatchObject({ status: 'uncovered', reasons: ['blocked', 'therapistOverlap'] })
  })
})
