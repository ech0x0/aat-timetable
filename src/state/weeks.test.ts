import { describe, expect, it } from 'vitest'
import { demoData, demoWeek } from '../model'
import { generate } from '../engine'
import { approve, checkState, initialState, isAbsent, setBlocked, toggleAbsent } from './store'
import type { AppState } from './store'
import { absentIn, backToUsual, editShared, focus, markAbsent, markAbsentDays, onView, propose, setView, unfocus, weekDiff } from './weeks'

const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

describe('usual week and current week', () => {
  it('an absence, Generează and Aprobă change the current week only', () => {
    const usual = initialState()
    const absent = markAbsent(usual, 'l', 1)
    expect(absent.view).toBe('current')
    const approved = onView(propose(absent), approve)
    // The usual week and its blocks are the very same objects as before.
    expect(approved.week).toBe(usual.week)
    expect(approved.data.blocks).toBe(usual.data.blocks)
    expect(isAbsent(approved.data, 'l', 1)).toBe(false)
    const now = focus(approved)
    expect(isAbsent(now.data, 'l', 1)).toBe(true)
    expect(now.week.sessions.some((s) => s.therapistId === 'l' && s.day === 1)).toBe(false)
    const diff = weekDiff(approved)!
    expect(diff.absences).toEqual([{ therapistId: 'l', day: 1 }])
    expect(diff.sessions).toBeGreaterThan(0)
    // The usual view shows the usual week.
    expect(focus(setView(approved, 'usual')).week).toBe(usual.week)
  })

  it('Revino la săptămâna obișnuită brings the usual week back', () => {
    const s = onView(propose(markAbsent(initialState(), 'l', 1)), approve)
    const back = backToUsual(s)
    expect(back.current).toBeNull()
    expect(focus(back).week).toBe(demoWeek)
    expect(weekDiff(back)).toBeNull()
  })

  it('the lens round-trips, and an edit in an unchanged current week copies the usual one first', () => {
    const fresh = { ...initialState(), view: 'current' as const }
    expect(onView(fresh, (x) => x)).toBe(fresh)
    const edited = onView(fresh, (x) => ({ ...x, data: setBlocked(x.data, 'aa', 2, 600, 660, true) }))
    expect(edited.current!.week).toBe(demoWeek)
    expect(edited.data).toEqual(initialState().data)
    expect(weekDiff(edited)).toEqual({ absences: [], sessions: 0, blocks: true })
    expect(unfocus(edited, focus(edited))).toEqual(edited)
    const f = { ...focus(edited), week: { sessions: [] } }
    // Same view of the week; only `current` itself now holds the new week.
    expect({ ...focus(unfocus(edited, f)), current: null }).toEqual({ ...f, current: null })
  })

  it('switching week drops the open proposal', () => {
    const s = propose(initialState())
    expect(s.proposal).not.toBeNull()
    expect(setView(s, 'current')).toMatchObject({ view: 'current', proposal: null })
    expect(setView(s, 'usual')).toBe(s)
  })

  it('removing a therapist prunes both weeks', () => {
    const s = markAbsent(initialState(), 'l', 1)
    const data = { ...focus(s).data, therapists: demoData.therapists.filter((t) => t.id !== 'l') }
    const out = editShared(s, data)
    for (const x of [focus(out, 'usual'), focus(out, 'current')]) {
      expect(x.week.sessions.some((t) => t.therapistId === 'l')).toBe(false)
      expect(x.data.blocks.some((b) => b.therapistId === 'l')).toBe(false)
      expect(x.data.therapists).toBe(data.therapists)
    }
  })

  it('loads an older saved state as the usual week, and both weeks after a reload', () => {
    const { view: _v, current: _c, ...old } = initialState()
    expect(checkState(json(old))).toMatchObject({ view: 'usual', current: null })
    const both: AppState = onView(propose(markAbsent(initialState(), 'l', 1)), approve)
    expect(checkState(json(both))).toEqual(json(both))
    expect(checkState({ ...json(both), view: 'other' })).toBeNull()
    expect(checkState({ ...json(both), current: { ...json(both.current), blocks: [{ kind: 'x' }] } })).toBeNull()
  })
  it('an absence saved in the usual week (older state) is cleared from both weeks, and Revino does not bring it back', () => {
    const base = initialState()
    const { view: _v, current: _c, ...old } = { ...base, data: toggleAbsent(base.data, 'l', 1) }
    const loaded = checkState(json(old))!
    expect(absentIn(loaded, 'l', 1)).toBe('usual')
    // With current null: cleared in place, no view switch.
    const cleared = markAbsent(loaded, 'l', 1)
    expect(cleared.view).toBe('usual')
    expect(absentIn(cleared, 'l', 1)).toBeNull()
    expect(isAbsent(focus(cleared, 'current').data, 'l', 1)).toBe(false)
    expect(isAbsent(focus(backToUsual(cleared)).data, 'l', 1)).toBe(false)
    // With a current week that copied the absence: both lose it.
    const edited = onView({ ...loaded, view: 'current' }, (x) => ({ ...x, data: setBlocked(x.data, 'aa', 2, 600, 660, true) }))
    const both = markAbsent({ ...edited, view: 'usual' }, 'l', 1)
    expect(both.view).toBe('usual')
    expect(isAbsent(focus(both, 'usual').data, 'l', 1)).toBe(false)
    expect(isAbsent(focus(both, 'current').data, 'l', 1)).toBe(false)
    expect(isAbsent(focus(backToUsual(both)).data, 'l', 1)).toBe(false)
    // Marking again goes to the current week only.
    const again = markAbsent(both, 'l', 1)
    expect(again.view).toBe('current')
    expect(absentIn(again, 'l', 1)).toBe('current')
    expect(isAbsent(again.data, 'l', 1)).toBe(false)
  })
})

describe('child absences', () => {
  const as = { childId: 'as' }

  it('a child absence goes to the current week only; Generează, Aprobă and Revino bring the usual week back', () => {
    const usual = initialState()
    const absent = markAbsent(usual, as, 2)
    expect(absent.view).toBe('current')
    expect(absentIn(absent, as, 2)).toBe('current')
    // The lens shows the absence in the current week's data only.
    expect(focus(absent).data.childAbsences).toEqual([{ childId: 'as', day: 2 }])
    expect(absent.data.childAbsences).toBeUndefined()
    expect(isAbsent(focus(absent, 'usual').data, as, 2)).toBe(false)
    expect(weekDiff(absent)).toEqual({ absences: [{ childId: 'as', day: 2 }], sessions: 0, blocks: false })
    const approved = onView(propose(absent), approve)
    expect(approved.week).toBe(usual.week)
    expect(isAbsent(focus(approved).data, as, 2)).toBe(true)
    const back = backToUsual(approved)
    expect(focus(back).week).toBe(demoWeek)
    expect(isAbsent(focus(back).data, as, 2)).toBe(false)
    expect(weekDiff(back)).toBeNull()
  })

  it('marks several days in one step, releases the child\'s pins that day, and clears them again', () => {
    const pinned = { ...initialState(), week: { sessions: demoWeek.sessions.map((s) => ({ ...s, pinned: true as const })) } }
    const s = markAbsentDays(pinned, as, [1, 3])
    expect(([1, 3] as const).every((d) => absentIn(s, as, d) === 'current')).toBe(true)
    // A.S. comes on Tuesday in Demo mic.
    const tue = focus(s).week.sessions.filter((x) => x.day === 1)
    expect(tue.some((x) => x.childIds.includes('as'))).toBe(true)
    for (const x of tue) expect(x.pinned).toBe(x.childIds.includes('as') ? undefined : true)
    expect(([1, 3] as const).some((d) => absentIn(markAbsentDays(s, as, [1, 3]), as, d))).toBe(false)
  })

  it('a reload keeps them; a save without them loads with none', () => {
    const s = markAbsent(initialState(), as, 2)
    expect(checkState(json(s))).toEqual(json(s))
    const { childAbsences: _, ...oldCurrent } = json(s.current!)
    expect(checkState({ ...json(s), current: oldCurrent })!.current!.childAbsences).toEqual([])
    expect(checkState({ ...json(s), current: { ...oldCurrent, childAbsences: [{ childId: 1, day: 2 }] } })).toBeNull()
  })

  it('removing a child drops their absences', () => {
    const s = markAbsent(initialState(), as, 2)
    const data = { ...focus(s).data, children: demoData.children.filter((c) => c.id !== 'as') }
    expect(focus(editShared(s, data)).data.childAbsences).toEqual([])
  })
})

describe('markAbsentDays', () => {
  it('marks several days in the current week in one step, and clears them again', () => {
    const s = markAbsentDays(initialState(), 'l', [0, 1, 2, 3])
    expect(s.view).toBe('current')
    expect(([0, 1, 2, 3] as const).every((d) => absentIn(s, 'l', d) === 'current')).toBe(true)
    expect(absentIn(s, 'l', 4)).toBeNull()
    expect(isAbsent(s.data, 'l', 0)).toBe(false) // the usual week is untouched
    const back = markAbsentDays(s, 'l', [0, 1, 2, 3])
    expect(([0, 1, 2, 3] as const).some((d) => absentIn(back, 'l', d))).toBe(false)
  })
})

describe('Păstrează terapeutul copilului', () => {
  it('is on by default and Optimizează then keeps every child with their therapist', () => {
    const s = initialState()
    expect(s.keepTherapist).toBe(true)
    expect(propose(s, true).proposal).toEqual(generate(demoWeek, demoData, { optimize: true, keepTherapist: true }))
  })

  it('unticked, Optimizează may hand sessions to another therapist', () => {
    const on = propose(initialState(), true).proposal
    const off = propose({ ...initialState(), keepTherapist: false }, true).proposal
    expect(off).toEqual(generate(demoWeek, demoData, { optimize: true, keepTherapist: false }))
    expect(off).not.toEqual(on)
  })

  it('is saved: a saved state keeps it, an older one without it gets it on', () => {
    expect(checkState(json({ ...initialState(), keepTherapist: false }))!.keepTherapist).toBe(false)
    const { keepTherapist: _, ...old } = initialState()
    expect(checkState(json(old))!.keepTherapist).toBe(true)
    expect(checkState(json({ ...initialState(), keepTherapist: 'da' }))).toBeNull()
  })

  it('loads a save from before M9 that still holds the noPause warning', () => {
    const s = initialState()
    const old = { ...json(s), unplacedReasons: { x: ['noPause', 'dailyCap'] } }
    expect(checkState(old)!.unplacedReasons).toEqual({ x: ['dailyCap'] })
  })
})
