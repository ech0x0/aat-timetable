import { describe, expect, it } from 'vitest'
import { demoWeek, hm } from '../model'
import type { GapFix } from '../engine'
import { commit, startHistory, undo } from './history'
import { labels } from './labels'
import { initialState, moveAnyway } from './store'
import { focus, markAbsent, onView } from './weeks'

// D.C. waits from 10:00 to 14:30 on Thursday; the fix brings Ș.'s session forward, across 13:00.
const from = demoWeek.sessions.find((s) => s.id === 's-3-870')!
const fix: GapFix = { childId: 'dc', day: 3, wait: 270, moves: [{ from, to: { ...from, start: hm(10), end: hm(11, 30) } }], bends: ['bigShift', 'otherHalf'] }

describe('Mută oricum', () => {
  it('pins the moved sessions in the week on screen, as one undo step named after the wait', () => {
    const s = markAbsent(initialState(), 'l', 1) // the current week is on screen
    const label = labels.moveAnyway(s, fix.childId, fix.day)
    const h = commit(startHistory(s), onView(s, (x) => moveAnyway(x, fix.moves)), label)

    const week = focus(h.state).week.sessions
    expect(week.find((x) => x.id === from.id)).toEqual({ ...fix.moves[0].to, pinned: true })
    expect(week.length).toBe(focus(s).week.sessions.length)
    expect(week.filter((x) => x.id !== from.id)).toEqual(focus(s).week.sessions.filter((x) => x.id !== from.id))
    expect(h.state.week).toBe(s.week) // the usual week is untouched
    expect(label).toBe('Mută oricum: așteptarea lui D.C. joi')
    expect(h.past.map((p) => p.label)).toEqual([label])
    expect(undo(h).state).toBe(s)
  })
})
