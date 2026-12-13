// Per-child approval after Optimizează (M11): which children's changes Aprobă applies.
import { applyAccepted, changesByChild } from '../engine'
import type { ChildChange } from '../engine'
import type { Proposal } from '../model/types'
import type { AppState } from './store'

/**
 * Children whose changes are approved or rejected together, each set sharing one checkbox, in the order of
 * `changes`. Links are followed both ways and through other children, so a set is never split.
 */
export function linkedGroups(changes: ChildChange[]): string[][] {
  const ids = new Set(changes.map((c) => c.childId))
  const next = new Map(changes.map((c) => [c.childId, new Set<string>()]))
  for (const c of changes)
    for (const l of c.linked)
      if (ids.has(l)) {
        next.get(c.childId)!.add(l)
        next.get(l)!.add(c.childId)
      }
  const seen = new Set<string>()
  const groups: string[][] = []
  for (const { childId } of changes) {
    if (seen.has(childId)) continue
    const group: string[] = []
    const todo = [childId]
    seen.add(childId)
    while (todo.length) {
      const id = todo.pop()!
      group.push(id)
      for (const l of next.get(id)!) if (!seen.has(l)) todo.push(l), seen.add(l)
    }
    groups.push(changes.map((c) => c.childId).filter((id) => group.includes(id)))
  }
  return groups
}

/** `accepted` with `childId` and every child linked to it ticked (`on`) or unticked together. */
export function tickChild(accepted: string[], changes: ChildChange[], childId: string, on: boolean): string[] {
  const group = linkedGroups(changes).find((g) => g.includes(childId)) ?? [childId]
  const rest = accepted.filter((id) => !group.includes(id))
  return on ? [...rest, ...group] : rest
}

/** The open proposal's changes for the week in `s` (a focused state), by child. */
export const proposalChanges = (s: AppState): ChildChange[] => (s.proposal ? changesByChild(s.week.sessions, s.proposal, s.data) : [])

/** Every changed child ticked: the default after Optimizează, and "Bifează tot". */
export const allAccepted = (s: AppState): string[] => proposalChanges(s).map((c) => c.childId)

/** A checkbox in the per-child list; `s` is a focused state. Without per-child approval (after Generează) nothing changes. */
export function setAccepted(s: AppState, childId: string, on: boolean): AppState {
  if (!s.proposal || !s.accepted) return s
  return { ...s, accepted: tickChild(s.accepted, proposalChanges(s), childId, on) }
}

/** "Bifează tot" or "Debifează tot". */
export function setAllAccepted(s: AppState, on: boolean): AppState {
  if (!s.proposal || !s.accepted) return s
  return { ...s, accepted: on ? allAccepted(s) : [] }
}

/**
 * What Aprobă would apply, for a focused state: the whole proposal after Generează, or only the ticked
 * children's changes after Optimizează (everyone else stays as in the week).
 */
export function effectiveProposal(s: AppState): Proposal | null {
  if (!s.proposal || !s.accepted) return s.proposal
  return applyAccepted(s.week.sessions, s.proposal, new Set(s.accepted), s.data)
}
