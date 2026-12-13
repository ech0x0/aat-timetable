import { describe, expect, it } from 'vitest'
import { hm } from '../model'
import { setAvailability } from '../ui/editors/edits'
import { HISTORY_LIMIT, commit, redo, replace, startHistory, undo, undoStep } from './history'
import type { History } from './history'
import { labels } from './labels'
import { approve, initialState, resetDemo } from './store'
import type { AppState } from './store'
import { editShared, focus, markAbsent, onView, propose } from './weeks'
import { recordingUpdater } from './useAppState'

const times = (n: number, f: (h: History) => History, h: History) => Array.from({ length: n }).reduce<History>((x) => f(x), h)

describe('undo and redo (M10)', () => {
  it('on Demo mic: L. absent Tuesday, Generează, Aprobă; three undos bring the original week back, three redos the approved one', () => {
    const start = resetDemo('mic')
    let h = startHistory(start)
    h = commit(h, markAbsent(h.state, 'l', 1), labels.absence(h.state, { therapistId: 'l' }, [1]))
    h = commit(h, propose(h.state), labels.generate)
    expect(h.state.proposal).not.toBeNull()
    h = commit(h, onView(h.state, approve), labels.approve(h.state))
    const approved = h.state
    expect(focus(approved, 'current').week).not.toEqual(start.week)

    const undone = times(3, undo, h)
    expect(undone.state).toBe(start)
    expect(undone.past).toEqual([])
    expect(times(3, redo, undone).state).toBe(approved)
  })

  it('takes back a change to a child availability', () => {
    const s = initialState()
    const child = s.data.children[0]
    const h = commit(startHistory(s), editShared(s, setAvailability(s.data, child.id, 0, [{ day: 0, start: hm(14), end: hm(18) }])), labels.editData)
    expect(h.state.data.children[0].availability).not.toEqual(child.availability)
    expect(undo(h).state.data.children[0].availability).toEqual(child.availability)
  })

  it('names each step for the buttons, from the state before it', () => {
    const s = initialState()
    expect(labels.absence(s, { therapistId: 'l' }, [1])).toBe('absența lui L. marți')
    expect(labels.absence(markAbsent(s, 'l', 1), { therapistId: 'l' }, [1])).toBe('anularea absenței lui L. marți')
  })

  it('keeps the last 50 steps, makes no step of a change that changes nothing, and drops the redo steps on a new change', () => {
    let h = startHistory(initialState())
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = commit(h, { ...h.state, importWarnings: [String(i)] }, `pas ${i}`)
    expect(h.past).toHaveLength(HISTORY_LIMIT)
    expect(h.past[0].label).toBe('pas 5')
    expect(commit(h, h.state, 'nimic')).toBe(h)

    const back = undo(undo(h))
    expect(back.future).toHaveLength(2)
    const branched = commit(back, { ...back.state, importWarnings: [] }, 'altceva')
    expect(branched.future).toEqual([])
    expect(redo(branched)).toBe(branched)
  })

  it('leaves the "Păstrează terapeutul copilului" preference as it is now', () => {
    const s = initialState()
    let h = commit(startHistory(s), { ...s, proposal: null, importWarnings: ['x'] }, 'pas')
    h = replace(h, { ...h.state, keepTherapist: !s.keepTherapist })
    expect(h.past).toHaveLength(1)
    expect(undo(h).state.keepTherapist).toBe(!s.keepTherapist)
    expect(undo(h).state.importWarnings).toEqual([])
  })

  it('lets a toast undo only its own step while it is still the newest', () => {
    const s = initialState()
    const a = commit(startHistory(s), { ...s, importWarnings: ['a'] }, 'a')
    const step = a.past[0]
    expect(undoStep(a, step)!.state).toBe(s)
    // A newer step, the step already undone, or a history cleared by a newer state from the server: nothing to do.
    expect(undoStep(commit(a, { ...a.state, importWarnings: ['b'] }, 'b'), step)).toBeNull()
    expect(undoStep(undo(a), step)).toBeNull()
    expect(undoStep(startHistory(a.state), step)).toBeNull()
    // Undone then redone, it is the newest step again.
    expect(undoStep(redo(undo(a)), step)!.state).toBe(s)
  })

  it('records one step even when React runs the updater twice (StrictMode)', () => {
    const rec: { before?: History; after?: History } = {}
    const update = recordingUpdater((h: History) => commit(h, { ...h.state, proposal: null, importWarnings: ['x'] } as AppState, 'pas'), rec)
    const h = startHistory(initialState())
    expect(update(h)).toBe(update(h))
    expect(rec.after!.past).toHaveLength(1)
  })
})
