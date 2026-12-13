import type { Proposal, Session } from '../model'

/** One child's part of a proposal, for per-child approval (M11). */
export interface ChildChange {
  childId: string
  /** The proposal items that touch this child (moved or uncovered). */
  items: Proposal
  /** The child's waiting that week, in minutes, before and after (gaps between their sessions on one day). */
  wait: { before: number; after: number }
  /** Children whose changes must be approved or rejected together with this one (applying one alone would break a hard rule). */
  linked: string[]
}

/**
 * The changes of a proposal, grouped by child.
 * shortcut: stub until the M11 engine task fills `wait` and `linked`; returns no links and zero waits.
 */
export function changesByChild(_base: Session[], proposal: Proposal): ChildChange[] {
  const byChild = new Map<string, Proposal>()
  for (const i of proposal)
    if (i.status !== 'kept') for (const c of i.session.childIds) byChild.set(c, [...(byChild.get(c) ?? []), i])
  return [...byChild].map(([childId, items]) => ({ childId, items, wait: { before: 0, after: 0 }, linked: [] }))
}

/**
 * The week after approving only the changes of `accepted` children; every other child's sessions stay as in `base`.
 * shortcut: stub until the M11 engine task; today it applies the whole proposal.
 */
export function applyAccepted(_base: Session[], proposal: Proposal, _accepted: Set<string>): Proposal {
  return proposal
}
