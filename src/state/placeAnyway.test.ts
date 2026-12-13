import { describe, expect, it } from 'vitest'
import { demoWeek, hm } from '../model'
import type { Session } from '../model'
import { initialState, placeAnyway } from './store'
import type { AppState } from './store'
import { recordingUpdater } from './useAppState'
import { focus, markAbsent, onView, propose } from './weeks'

describe('Plasează oricum', () => {
  it('places an uncovered session of the open proposal, pinned, in the current week only, and can be undone', () => {
    const p = propose(markAbsent(initialState(), 'l', 1))
    // L.'s Tuesday A.S. session, shown as uncovered in the open proposal.
    const orig = demoWeek.sessions.find((s) => s.id === 'l-1-810')!
    const s = { ...p, proposal: p.proposal!.map((i) => (i.from?.id === orig.id ? { session: orig, status: 'uncovered' as const, reasons: ['blocked' as const] } : i)) }
    const at: Session = { ...orig, therapistId: 'aa', start: hm(16), end: hm(17) }
    const rec: { before?: AppState; after?: AppState } = {}
    const out = recordingUpdater((x) => onView(x, (y) => placeAnyway(y, orig.id, at)), rec)(s)

    const placed = { ...at, pinned: true }
    expect(focus(out).week.sessions.filter((x) => x.id === orig.id)).toEqual([placed])
    expect(out.proposal!.find((i) => i.session.id === orig.id)).toEqual({ session: placed, status: 'kept', reasons: [] })
    expect(out.proposal!.filter((i) => i.status === 'uncovered')).toEqual([])
    expect(out.week).toBe(s.week) // the usual week is untouched
    expect(rec.before).toBe(s) // undo puts this state back
  })

  it('moves an unplaced session of the base week into the week and drops its reasons', () => {
    const [a, ...rest] = demoWeek.sessions
    const s = { ...initialState(), week: { sessions: rest, unplaced: [a] }, unplacedReasons: { [a.id]: ['blocked' as const] } }
    const at: Session = { ...a, start: a.start + 60, end: a.end + 60 }
    const out = onView(s, (x) => placeAnyway(x, a.id, at))
    expect(out.week.unplaced).toEqual([])
    expect(out.week.sessions.at(-1)).toEqual({ ...at, pinned: true })
    expect(out.unplacedReasons).toEqual({})
    expect(out.proposal).toBeNull()
  })
})
