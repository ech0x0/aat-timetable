import { describe, expect, it } from 'vitest'
import { demoData, demoWeek } from '../model'
import { approve, checkState, initialState, isAbsent, setBlocked } from './store'
import type { AppState } from './store'
import { backToUsual, editShared, focus, markAbsent, onView, propose, setView, unfocus, weekDiff } from './weeks'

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
    expect(edited.data).toEqual(demoData)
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
})
