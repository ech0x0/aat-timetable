import { describe, expect, it } from 'vitest'
import { generate } from '../../engine'
import { DAYS, demoData, demoWeek, hm } from '../../model'
import type { Session } from '../../model'
import {
  addChild,
  parseBlockHours,
  parseDailyHours,
  parseWeeklyHours,
  setChildMinutes,
  addTherapist,
  count,
  overDailyMax,
  formatGroup,
  formatIntervals,
  parseGroup,
  parseIntervals,
  parseName,
  pruneWeek,
  removeChild,
  removeTherapist,
  sessionsOf,
  setAvailability,
  toggleCompat,
} from './edits'

const value = <T,>(r: { ok: true; value: T } | { ok: false; error: string }) => {
  if (!r.ok) throw new Error(r.error)
  return r.value
}

describe('parseIntervals', () => {
  it('reads the sheet notation and colons, sorted', () => {
    expect(value(parseIntervals('14.00-18.30, 8:00 - 12', 2))).toEqual([
      { day: 2, start: hm(8), end: hm(12) },
      { day: 2, start: hm(14), end: hm(18, 30) },
    ])
    expect(formatIntervals(value(parseIntervals('8-9.30', 0)))).toBe('8.00-9.30')
  })

  it('reads short input, with hours 1 to 6 as the afternoon, and several intervals', () => {
    expect(formatIntervals(value(parseIntervals('14-16', 0)))).toBe('14.00-16.00')
    expect(value(parseIntervals('8-12, 4-6', 0))).toEqual([
      { day: 0, start: hm(8), end: hm(12) },
      { day: 0, start: hm(16), end: hm(18) },
    ])
    expect(formatIntervals(value(parseIntervals('8-12, 4-6', 0)))).toBe('8.00-12.00, 16.00-18.00')
    expect(formatIntervals(value(parseIntervals('12-2; 3.30-6.30', 0)))).toBe('12.00-14.00, 15.30-18.30')
    expect(formatIntervals(value(parseIntervals('8-4', 0)))).toBe('8.00-16.00')
  })

  it('reads an empty cell as not available', () => {
    expect(value(parseIntervals('  ', 0))).toEqual([])
  })

  it('rejects bad input with a Romanian message', () => {
    for (const bad of ['8.15-9.00', '10.00-9.00', '10.00-10.00', '7.30-9.00', '17.00-19.00', 'dimineața', '8-9-10', '8.00-10.00, 9.30-11.00'])
      expect(parseIntervals(bad, 0).ok, bad).toBe(false)
  })
})

describe('parseGroup', () => {
  const kids = demoData.children

  it('matches initials loosely and drops repeats', () => {
    expect(value(parseGroup('a.c. + AS, A.C.', kids))).toEqual(['ac', 'as'])
    expect(formatGroup(['ac', 'as'], kids)).toBe('A.C. + A.S.')
  })

  it('needs two known children', () => {
    expect(parseGroup('A.C.', kids).ok).toBe(false)
    expect(parseGroup('A.C. + X.Y.', kids).ok).toBe(false)
  })
})

describe('parseName', () => {
  it('trims and refuses empty or duplicate initials', () => {
    expect(value(parseName(' B.B. ', ['A.S.'], 'child'))).toBe('B.B.')
    expect(parseName('', [], 'child').ok).toBe(false)
    expect(parseName('a.s.', ['A.S.'], 'child').ok).toBe(false)
  })
})

describe('data edits', () => {
  it('adds a therapist and a child with unique ids and names', () => {
    const a = addTherapist(demoData)
    const b = addTherapist(a.data)
    expect(a.id).not.toBe(b.id)
    expect(b.data.therapists.map((t) => t.name).slice(-2)).toEqual(['Terapeut 4', 'Terapeut 5'])
    const c = addChild(demoData)
    expect(c.data.children.at(-1)).toMatchObject({ id: c.id, initials: 'Copil 11' })
    expect(c.data.children.at(-1)!.availability).toHaveLength(5)
  })

  it('removing a therapist drops its compatibilities and blocks', () => {
    const d = removeTherapist(demoData, 'l')
    expect(d.therapists.some((t) => t.id === 'l')).toBe(false)
    expect(d.compat.some((c) => c.therapistId === 'l')).toBe(false)
    expect(d.blocks.some((b) => b.therapistId === 'l')).toBe(false)
  })

  it('removing a child prunes groups below two members', () => {
    const d = removeChild(demoData, 'db')
    expect(d.groups.forbidden).toEqual([]) // D.B. + D.C. had only two members
    expect(d.compat.some((c) => c.childId === 'db')).toBe(false)
    expect(removeChild({ ...demoData, childAbsences: [{ childId: 'db', day: 1 }, { childId: 'as', day: 2 }] }, 'db').childAbsences).toEqual([{ childId: 'as', day: 2 }])
    const e = removeChild(demoData, 'as')
    expect(e.groups.allowed).toEqual([['ac', 'nd'], ['ac', 'nd']])
  })

  it('sets one day of availability and toggles compatibility', () => {
    const d = setAvailability(demoData, 'as', 1, [{ day: 1, start: hm(14), end: hm(18, 30) }])
    const as = d.children.find((c) => c.id === 'as')!
    expect(as.availability.filter((w) => w.day === 1)).toEqual([{ day: 1, start: hm(14), end: hm(18, 30) }])
    expect(as.availability).toHaveLength(5)
    const off = toggleCompat(demoData, 'as', 'aa')
    expect(off.compat.length).toBe(demoData.compat.length - 1)
    expect(toggleCompat(off, 'as', 'aa').compat).toContainEqual({ childId: 'as', therapistId: 'aa' })
  })
})

describe('pruneWeek', () => {
  it('moves a removed therapist’s sessions to unplaced', () => {
    const own = sessionsOf(demoWeek, { therapistId: 'l' })
    expect(own.length).toBeGreaterThan(0)
    const w = pruneWeek(demoWeek, removeTherapist(demoData, 'l'))
    expect(w.sessions.length).toBe(demoWeek.sessions.length - own.length)
    expect(w.unplaced).toEqual(own)
    expect(pruneWeek(w, removeTherapist(demoData, 'l'))).toEqual(w)
  })

  it('drops the pin of a removed therapist’s session when it moves to unplaced', () => {
    const own = sessionsOf(demoWeek, { therapistId: 'l' })[0]
    const week = { sessions: demoWeek.sessions.map((s) => (s === own ? { ...s, pinned: true as const } : s)) }
    const w = pruneWeek(week, removeTherapist(demoData, 'l'))
    expect(w.unplaced?.find((s) => s.id === own.id)).toEqual(own)
  })

  it('takes a removed child out of group sessions and drops its solo ones', () => {
    const group: Session = { id: 'g', day: 0, start: hm(8), end: hm(9), therapistId: 's', childIds: ['ac', 'as'] }
    const week = { sessions: [...demoWeek.sessions, group] }
    const solo = sessionsOf(demoWeek, { childId: 'as' }).length
    const w = pruneWeek(week, removeChild(demoData, 'as'))
    expect(w.sessions.length).toBe(week.sessions.length - solo)
    expect(w.sessions.find((s) => s.id === 'g')!.childIds).toEqual(['ac'])
    expect(w.sessions.filter((s) => s.id !== 'g').every((s, i) => s === demoWeek.sessions.filter((x) => !x.childIds.includes('as'))[i])).toBe(true)
  })
})

describe('count', () => {
  it('uses Romanian plural forms', () => {
    expect(count(1, 'ședință', 'ședințe')).toBe('1 ședință')
    expect(count(5, 'ședință', 'ședințe')).toBe('5 ședințe')
    expect(count(20, 'ședință', 'ședințe')).toBe('20 de ședințe')
    expect(count(101, 'ședință', 'ședințe')).toBe('101 ședințe')
  })
})

describe('milestone 3 scenario', () => {
  it('A.S. only after 14:00: generate never places A.S. earlier', () => {
    const data = DAYS.reduce((d, day) => setAvailability(d, 'as', day, value(parseIntervals('14.00-18.30', day))), demoData)
    const items = generate(demoWeek, data).filter((i) => i.session.childIds.includes('as'))
    expect(items.length).toBeGreaterThan(0)
    for (const i of items)
      if (i.status === 'uncovered') expect(i.reasons.length).toBeGreaterThan(0)
      else expect(i.session.start).toBeGreaterThanOrEqual(hm(14))
  })
})

describe('weekly hours target', () => {
  it('reads hours in half-hour steps, with a comma or a dot; empty means none', () => {
    expect(parseWeeklyHours('7,5')).toEqual({ ok: true, value: 450 })
    expect(parseWeeklyHours(' 10 ')).toEqual({ ok: true, value: 600 })
    expect(parseWeeklyHours('')).toEqual({ ok: true, value: undefined })
    for (const bad of ['7,25', '0', '-2', 'zece', '51']) expect(parseWeeklyHours(bad).ok).toBe(false)
  })

  it('reads a daily maximum up to the whole day', () => {
    expect(parseDailyHours('2')).toEqual({ ok: true, value: 120 })
    expect(parseDailyHours('10,5')).toEqual({ ok: true, value: 630 })
    expect(parseDailyHours('')).toEqual({ ok: true, value: undefined })
    for (const bad of ['1,25', '0', '11']) expect(parseDailyHours(bad).ok).toBe(false)
    expect(parseBlockHours('1,5')).toEqual({ ok: true, value: 90 })
    expect(parseBlockHours('')).toEqual({ ok: true, value: undefined })
    for (const bad of ['0,25', '-1', '11']) expect(parseBlockHours(bad).ok).toBe(false)
  })

  it('sets and clears the target without touching other children', () => {
    const set = setChildMinutes(demoData, 'as', 'weeklyMinutes', 600)
    expect(set.children.find((c) => c.id === 'as')?.weeklyMinutes).toBe(600)
    expect(set.children.filter((c) => c.id !== 'as')).toEqual(demoData.children.filter((c) => c.id !== 'as'))
    expect(setChildMinutes(set, 'as', 'weeklyMinutes', undefined)).toEqual(demoData)
    const daily = setChildMinutes(set, 'as', 'dailyMaxMinutes', 120)
    expect(daily.children.find((c) => c.id === 'as')).toMatchObject({ weeklyMinutes: 600, dailyMaxMinutes: 120 })
    expect(setChildMinutes(daily, 'as', 'dailyMaxMinutes', undefined)).toEqual(set)
    const block = setChildMinutes(daily, 'as', 'maxBlockMinutes', 120)
    expect(block.children.find((c) => c.id === 'as')).toMatchObject({ dailyMaxMinutes: 120, maxBlockMinutes: 120 })
    expect(setChildMinutes(block, 'as', 'maxBlockMinutes', undefined)).toEqual(daily)
  })
})

describe('overDailyMax', () => {
  const week = { sessions: [{ id: 's1', day: 1 as const, start: hm(10, 0), end: hm(12, 0), therapistId: 't', childIds: ['c'] }] }
  const child = { id: 'c', initials: 'C.', availability: [] }

  it('names a session longer than the daily maximum, and goes away once it fits', () => {
    expect(overDailyMax(week, child)).toEqual([])
    expect(overDailyMax(week, { ...child, dailyMaxMinutes: 60 })).toEqual([
      'Ședința de marți 10.00-12.00 (2 h) depășește maximul zilnic de 1 h al copilului; scurtați-o sau împărțiți-o.',
    ])
    expect(overDailyMax(week, { ...child, dailyMaxMinutes: 120 })).toEqual([])
  })
})
