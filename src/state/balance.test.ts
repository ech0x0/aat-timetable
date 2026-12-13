import { describe, expect, it, vi } from 'vitest'
import { applyAccepted, balanceWeek, changesByChild } from '../engine'
import { demoWeek } from '../model'
import type { Proposal } from '../model'
import { setAccepted } from './approval'
import { commit, startHistory, undo } from './history'
import { labels } from './labels'
import { approve, checkState, initialState } from './store'
import { focus, onView, proposeBalance } from './weeks'

// Coded against the engine's contract: Echilibrează gives a hand-made proposal that hands two children's sessions
// to another compatible therapist (M.B. Ș. → L. on Wednesday, D.C. Ș. → A.A. on Tuesday), and in the approval
// test the two children are not linked, so each can be ticked alone.
vi.mock('../engine', async (importOriginal) => {
  const m = await importOriginal<typeof import('../engine')>()
  return { ...m, balanceWeek: vi.fn(m.balanceWeek), changesByChild: vi.fn(m.changesByChild), applyAccepted: vi.fn(m.applyAccepted) }
})
const HANDS: Record<string, string> = { 's-2-720': 'l', 's-1-1020': 'aa' }
const handMade: Proposal = demoWeek.sessions.map((s) =>
  HANDS[s.id]
    ? { session: { ...s, therapistId: HANDS[s.id] }, status: 'moved', from: s, reasons: ['balance'] }
    : { session: s, status: 'kept', reasons: [] })

describe('Echilibrează proposal', () => {
  it('is one undo step named Echilibrează, with every changed child ticked', () => {
    vi.mocked(balanceWeek).mockReturnValueOnce(handMade)
    const before = initialState()
    const h = commit(startHistory(before), proposeBalance(before), labels.balance)
    expect(h.past.map((p) => p.label)).toEqual(['Echilibrează'])
    expect(h.state.proposalKind).toBe('balance')
    expect(h.state.proposal).toBe(handMade)
    expect([...h.state.accepted!].sort()).toEqual(['dc', 'mb'])
    expect(undo(h).state).toBe(before)
    expect(checkState(JSON.parse(JSON.stringify(h.state)))?.proposalKind).toBe('balance')
  })

  it('opens no proposal and makes no undo step when nothing changes', () => {
    vi.mocked(balanceWeek).mockReturnValueOnce(demoWeek.sessions.map((s) => ({ session: s, status: 'kept', reasons: [] })))
    const before = initialState()
    const after = proposeBalance(before)
    expect(after).toBe(before)
    expect(after.proposal).toBeNull()
    expect(commit(startHistory(before), after, labels.balance).past).toEqual([])
  })

  it('applies only the ticked children on Aprobă', () => {
    vi.mocked(balanceWeek).mockReturnValueOnce(handMade)
    vi.mocked(changesByChild).mockReturnValue(['mb', 'dc'].map((childId) => ({ childId, items: [], wait: { before: 0, after: 0 }, linked: [] })))
    const onlyMb = handMade.map((i) => (i.session.id === 's-1-1020' ? { session: i.from!, status: 'kept' as const, reasons: [] } : i))
    vi.mocked(applyAccepted).mockReturnValueOnce(onlyMb)
    const s = onView(proposeBalance(initialState()), (x) => setAccepted(x, 'dc', false))
    expect(s.accepted).toEqual(['mb'])
    expect(labels.approve(s)).toBe('Aprobă 1 din 2 copii')
    const after = focus(approve(s)).week.sessions
    expect(applyAccepted).toHaveBeenCalledWith(demoWeek.sessions, handMade, new Set(['mb']), initialState().data)
    expect(after.find((x) => x.id === 's-2-720')?.therapistId).toBe('l')
    expect(after.find((x) => x.id === 's-1-1020')?.therapistId).toBe('s')
  })
})
