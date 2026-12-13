import { describe, expect, it } from 'vitest'
import { DAY_END, DAY_START, DAYS, hm, placedSessions } from '../model'
import type { PlannerData, Session, Therapist } from '../model'
import { generate } from './generate'
import { pauseOk, pauseSlot, unneededPauses } from './pauses'
import { validate } from './validate'

const t: Therapist = { id: 't', name: 'T', contractHours: 8, specialty: '', room: '' }
const kids = ['a', 'b', 'c', 'd', 'e', 'f']
const base: PlannerData = {
  therapists: [t],
  children: kids.map((id) => ({ id, initials: id, availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) })),
  compat: kids.map((childId) => ({ childId, therapistId: 't' })),
  groups: { allowed: [], forbidden: [] },
  blocks: [],
}
const at = (id: string, h: number, m = 0, len = 60): Session => ({ id, day: 0, start: hm(h, m), end: hm(h, m) + len, therapistId: 't', childIds: [id] })
const withPause = (data: PlannerData): PlannerData => ({ ...data, pauses: [{ therapistId: 't', day: 0, minutes: 30 }] })

describe('pauses', () => {
  it('places a flexible pause in the free stretch nearest 13:00, and needs none without one entered', () => {
    const day = [at('a', 11), at('b', 12), at('c', 14)]
    expect(pauseSlot('t', 0, day, base)).toBeUndefined()
    expect(pauseSlot('t', 0, day, withPause(base))).toEqual({ start: hm(13), end: hm(13, 30) })
    // A fixed pause counts as free time; red time does not.
    const red = { ...withPause(base), blocks: [{ therapistId: 't', day: 0 as const, start: hm(13), end: hm(14), kind: 'roșu' as const }] }
    expect(pauseSlot('t', 0, day, red)).toBeNull()
  })

  it('needs a 30-minute break in any run of sessions of 5 hours or more', () => {
    expect(pauseOk('t', 0, [at('a', 8), at('b', 9), at('c', 10), at('d', 11), at('e', 12, 0, 30)], base)).toBe(true) // 4.5 hours
    expect(pauseOk('t', 0, [at('a', 8), at('b', 9), at('c', 10), at('d', 11), at('e', 12)], base)).toBe(false) // exactly 5
    // A 30-minute gap splits the run; a shorter one does not.
    expect(pauseOk('t', 0, [at('a', 8), at('b', 9), at('c', 10), at('d', 11, 30), at('e', 12, 30)], base)).toBe(true)
    expect(pauseOk('t', 0, [at('a', 8), at('b', 9), at('c', 10, 0, 90), at('d', 11, 30, 60), at('e', 12, 30)], base)).toBe(false)
    // An absent day needs nothing.
    const absent = { ...base, blocks: [{ therapistId: 't', day: 0 as const, start: DAY_START, end: DAY_END, kind: 'absent' as const }] }
    expect(pauseOk('t', 0, [at('a', 8), at('b', 9), at('c', 10), at('d', 11), at('e', 12)], absent)).toBe(true)
  })

  it('does not blame the sessions for a pause that red time alone leaves no room for', () => {
    const red = { ...withPause(base), blocks: [{ therapistId: 't', day: 0 as const, start: hm(11), end: hm(15), kind: 'roșu' as const }] }
    expect(pauseOk('t', 0, [at('a', 9)], red)).toBe(true)
  })

  it('leaves a pause out rather than make a child wait, and hands a session over when someone is free', () => {
    // Child a has 5 hours straight with t: any pause for t would leave a waiting in between.
    const sessions = [9, 10, 11, 12, 13].map((h) => ({ ...at('a', h), id: `s${h}` }))
    const alone = placedSessions(generate({ sessions }, base, { optimize: true }))
    // Nothing moves for the pause; the five hours only become one session.
    expect(alone).toMatchObject([{ start: hm(9), end: hm(14), therapistId: 't' }])
    expect(validate({ sessions: alone }, base).map((v) => v.code)).toEqual(['noPause'])

    // With u free and compatible (and keepTherapist off), a session goes to u at the same time: a's hours stay, t gets a break.
    const u: Therapist = { ...t, id: 'u', name: 'U' }
    const two = { ...base, therapists: [t, u], compat: [...base.compat, { childId: 'a', therapistId: 'u' }] }
    const p = generate({ sessions }, two, { optimize: true, keepTherapist: false })
    const placed = placedSessions(p)
    expect(p.some((i) => i.status === 'uncovered')).toBe(false)
    // a still has 9:00-14:00 without a break, split between t and u.
    const covered = placed.flatMap((s) => Array.from({ length: (s.end - s.start) / 60 }, (_, k) => s.start + 60 * k)).sort((x, y) => x - y)
    expect(covered).toEqual(sessions.map((s) => s.start))
    expect(validate({ sessions: placed }, two)).toEqual([])
  })

  it('makes room for a flexible pause and breaks up a long run when generating', () => {
    // Sessions fill 11:00-15:00 with no break: no room for the pause, and 4 hours plus one more session in a row.
    const sessions = [at('a', 10), at('b', 11), at('c', 12), at('d', 13), at('e', 14)]
    const data = withPause(base)
    expect(validate({ sessions }, data).map((v) => v.code)).toContain('noPause')
    const p = generate({ sessions }, data, { optimize: true })
    const placed = { sessions: p.filter((i) => i.status !== 'uncovered').map((i) => i.session) }
    expect(validate(placed, data).filter((v) => v.code !== 'childGap')).toEqual([])
    expect(p.some((i) => i.status === 'moved' && i.reasons.includes('noPause'))).toBe(true)
    expect(pauseSlot('t', 0, placed.sessions, data)).not.toBeNull()
  })
})

describe('unneededPauses', () => {
  const at = (id: string, h: number, len = 1): Session => ({ id, therapistId: 't', childIds: ['a'], day: 0, start: hm(h), end: hm(h + len) })
  const pause = { therapistId: 't', day: 0 as const, start: hm(12), end: hm(13), kind: 'pauză' as const }
  const data: PlannerData = { therapists: [t], children: [], compat: [], groups: { allowed: [], forbidden: [] }, blocks: [pause] }
  const before = { sessions: [at('x', 11), at('y', 13)] }

  it('keeps a pause between two sessions and drops one left at the edge of the day', () => {
    expect(unneededPauses(before, before, data)).toEqual([])
    expect(unneededPauses(before, { sessions: [at('y', 13)] }, data)).toEqual([pause])
    expect(unneededPauses(before, { sessions: [at('x', 9), at('y', 10)] }, data)).toEqual([pause])
    // Every session gone from that day: no break is needed either.
    expect(unneededPauses(before, { sessions: [] }, data)).toEqual([pause])
  })

  it('keeps pauses planned ahead, on an absent day and under a session', () => {
    expect(unneededPauses({ sessions: [] }, { sessions: [] }, data)).toEqual([])
    const absent = { ...data, blocks: [...data.blocks, { ...pause, start: DAY_START, end: DAY_END, kind: 'absent' as const }] }
    expect(unneededPauses(before, { sessions: [] }, absent)).toEqual([])
    expect(unneededPauses(before, { sessions: [at('p', 12, 2)] }, data)).toEqual([])
  })

  it('leaves red blocks and other days alone', () => {
    const red = { ...pause, kind: 'roșu' as const }
    expect(unneededPauses(before, { sessions: [at('y', 13)] }, { ...data, blocks: [red] })).toEqual([])
    expect(unneededPauses(before, { sessions: [{ ...at('y', 13), day: 1 }] }, data)).toEqual([pause])
  })
})
