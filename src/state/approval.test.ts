import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChildChange } from '../engine'
import { applyAccepted, changesByChild } from '../engine'
import { demoWeek } from '../model'
import type { Proposal } from '../model'
import { allAccepted, linkedGroups, setAccepted, setAllAccepted, tickChild } from './approval'
import { labels } from './labels'
import { approve, checkState, initialState } from './store'
import type { AppState } from './store'
import { focus, onView, propose } from './weeks'

// The engine's grouping and partial apply are coded against their contract, so the tests set what they return.
vi.mock('../engine', async (importOriginal) => {
  const m = await importOriginal<typeof import('../engine')>()
  return { ...m, changesByChild: vi.fn(m.changesByChild), applyAccepted: vi.fn(m.applyAccepted) }
})
afterEach(() => {
  vi.mocked(changesByChild).mockReset()
  vi.mocked(applyAccepted).mockReset()
})

const change = (childId: string, linked: string[] = []): ChildChange => ({ childId, items: [], wait: { before: 0, after: 0 }, linked })
// b and c must go together (c names nobody: links count both ways).
const CHANGES = [change('a'), change('b', ['c']), change('c'), change('d')]
const proposal: Proposal = demoWeek.sessions.map((session) => ({ session, status: 'kept', reasons: [] }))
const optimized = (accepted: string[]): AppState => ({ ...initialState(), proposal, accepted })

describe('per-child approval', () => {
  it('ticks every changed child after Optimizează, and none of that after Generează', () => {
    const s = propose(initialState(), true)
    expect(s.accepted).toEqual(allAccepted(focus(s)))
    expect(s.accepted).toEqual(changesByChild(s.week.sessions, s.proposal!).map((c) => c.childId))
    expect(propose(initialState()).accepted).toBeNull()
  })

  it('groups linked children both ways and through each other', () => {
    expect(linkedGroups(CHANGES)).toEqual([['a'], ['b', 'c'], ['d']])
    expect(linkedGroups([change('a', ['b']), change('b'), change('c', ['b'])])).toEqual([['a', 'b', 'c']])
  })

  it('toggles one child, and linked children together', () => {
    const all = ['a', 'b', 'c', 'd']
    expect(tickChild(all, CHANGES, 'a', false)).toEqual(['b', 'c', 'd'])
    expect(tickChild(['b', 'c', 'd'], CHANGES, 'a', true).sort()).toEqual(all)
    expect(tickChild(all, CHANGES, 'c', false)).toEqual(['a', 'd'])
    expect(tickChild(['a', 'd'], CHANGES, 'b', true).sort()).toEqual(all)
  })

  it('toggles through the state, Bifează tot and Debifează tot; after Generează there is nothing to tick', () => {
    vi.mocked(changesByChild).mockReturnValue(CHANGES)
    const s = optimized(['a', 'b', 'c', 'd'])
    const off = onView(s, (x) => setAccepted(x, 'b', false))
    expect(off.accepted).toEqual(['a', 'd'])
    expect(setAllAccepted(off, false).accepted).toEqual([])
    expect(setAllAccepted(optimized([]), true).accepted).toEqual(['a', 'b', 'c', 'd'])
    const generated = { ...s, accepted: null }
    expect(setAccepted(generated, 'a', false)).toBe(generated)
  })

  it('approves only the ticked children, as one step named with the count', () => {
    vi.mocked(changesByChild).mockReturnValue(CHANGES)
    const result: Proposal = proposal.slice(1)
    vi.mocked(applyAccepted).mockReturnValueOnce(result)
    const s = optimized(['a'])
    expect(labels.approve(s)).toBe('Aprobă 1 din 4 copii')
    const after = approve(s)
    expect(applyAccepted).toHaveBeenCalledWith(s.week.sessions, proposal, new Set(['a']), s.data)
    expect(after.week.sessions).toEqual(result.map((i) => i.session))
    expect(after.proposal).toBeNull()
    expect(after.accepted).toBeNull()
  })

  it('approves a Generează proposal whole', () => {
    const s = { ...optimized([]), accepted: null }
    expect(labels.approve(s)).toBe('aprobarea propunerii')
    expect(approve(s).week.sessions).toEqual(demoWeek.sessions)
    expect(applyAccepted).not.toHaveBeenCalled()
  })

  it('keeps the ticked set through a reload; older saves load with none', () => {
    const s = optimized(['a'])
    expect(checkState(JSON.parse(JSON.stringify(s)))?.accepted).toEqual(['a'])
    const { accepted: _, ...old } = s
    expect(checkState(JSON.parse(JSON.stringify(old)))?.accepted).toBeNull()
    expect(checkState({ ...s, accepted: [1] })).toBeNull()
  })
})
