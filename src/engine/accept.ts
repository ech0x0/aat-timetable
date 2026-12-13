import { DAYS } from '../model/constants'
import { placedSessions } from '../model/session'
import type { Proposal, ProposalItem, Session } from '../model/types'
import { overlaps } from './validate'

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

/** Reasons for moving a session that broke no rule: its old slot still fits, so the move may be refused. */
const COMFORT = new Set(['shortenGap', 'makeRoom', 'balance', 'merged'])
/** Stands for the changes that apply whatever is ticked: a session that broke a rule cannot go back. */
const FORCED = ''

/** The children an item touches: its session's and, for a move, the original's (a group that lost a member). */
const kids = (i: ProposalItem) => [...new Set([...i.session.childIds, ...(i.from?.childIds ?? [])])]
const changed = (i: ProposalItem) => i.status !== 'kept' && kids(i).length > 0

/** Minutes the child waits between their sessions, summed over the week's days. */
function waitOf(sessions: Session[], childId: string): number {
  let total = 0
  for (const day of DAYS) {
    const list = sessions.filter((s) => s.day === day && s.childIds.includes(childId)).sort((a, b) => a.start - b.start)
    let end = list[0]?.end ?? 0
    for (const s of list.slice(1)) {
      total += Math.max(0, s.start - end)
      end = Math.max(end, s.end)
    }
  }
  return total
}

/** Each pair of sessions that share a therapist or a child at the same time, as a comparable key. */
function clashes(sessions: Session[]): [Session, Session, string][] {
  const place = (s: Session) => `${s.id}|${s.therapistId}|${s.day}|${s.start}|${s.end}|${s.childIds.join()}`
  const out: [Session, Session, string][] = []
  sessions.forEach((a, i) => {
    for (const b of sessions.slice(i + 1))
      if (a.day === b.day && overlaps(a, b) && (a.therapistId === b.therapistId || a.childIds.some((c) => b.childIds.includes(c))))
        out.push([a, b, [place(a), place(b)].sort().join('#')])
  })
  return out
}

/**
 * The proposal with only the changes `on` takes; every other changed item goes back to where its session
 * was in `base` (kept), or stays unplaced when it was not in `base`. Items going back to one session (a
 * split group) give it once. `owner` maps each resulting session to the children of the items behind it.
 */
function build(base: Session[], proposal: Proposal, on: (i: ProposalItem) => boolean) {
  const inBase = new Set(base.map((s) => s.id))
  const items: Proposal = []
  const owner = new Map<Session, string[]>()
  const back = new Set<string>()
  for (const i of proposal) {
    if (!changed(i) || on(i)) {
      items.push(i)
      if (i.status !== 'uncovered') owner.set(i.session, [...(owner.get(i.session) ?? []), ...(changed(i) ? kids(i) : [])])
      continue
    }
    const s = i.from ?? i.session
    if (back.has(s.id)) continue
    back.add(s.id)
    if (!inBase.has(s.id)) {
      items.push({ session: s, status: 'uncovered', reasons: i.reasons })
      continue
    }
    items.push({ session: s, status: 'kept', reasons: [] })
    owner.set(s, kids(i))
  }
  return { items, owner }
}

/**
 * Groups the changed children into sets that are approved or refused together. A child is linked to the
 * others of a shared item (a group), to every change that hands sessions between the same therapists or
 * days (the caps), and to any change whose session would clash with theirs if one were applied without
 * the other. Changes to sessions that broke a rule are always applied, so whatever clashes with them is
 * too. Linking is symmetric (connected components).
 */
function components(base: Session[], proposal: Proposal) {
  const parent = new Map<string, string>([[FORCED, FORCED]])
  const find = (x: string): string => {
    while (parent.get(x) !== x) x = parent.get(x)!
    return x
  }
  const union = (a: string, b: string) => {
    const [ra, rb] = [find(a), find(b)]
    if (ra === rb) return false
    // FORCED stays a root, so a forced set is easy to tell.
    if (rb === FORCED) parent.set(ra, rb)
    else parent.set(rb, ra)
    return true
  }
  const items = proposal.filter(changed)
  for (const i of items) for (const c of kids(i)) if (!parent.has(c)) parent.set(c, c)
  /** One child of each therapist that gains or loses minutes on a day: those changes go together. */
  const byTherapist = new Map<string, string>()
  for (const i of items) {
    const [first, ...rest] = kids(i)
    for (const c of rest) union(first, c)
    if (!(i.status === 'moved' && i.reasons.every((r) => COMFORT.has(r)))) union(first, FORCED)
    if (i.from && (i.from.therapistId !== i.session.therapistId || i.from.day !== i.session.day))
      for (const t of [i.from.therapistId, i.session.therapistId]) {
        if (byTherapist.has(t)) union(byTherapist.get(t)!, first)
        else byTherapist.set(t, first)
      }
  }
  // A clash is fine when it was already in the base week or is in the whole proposal (an approved group).
  const allowed = new Set([...clashes(base), ...clashes(placedSessions(proposal))].map(([, , k]) => k))
  const root = (i: ProposalItem) => find(kids(i)[0])
  // Each pair of sets meets in a mixed state when one of them is applied alone, or none is: those cover
  // every clash between two sets, so the loop ends once none links anything more.
  for (let again = true; again; ) {
    again = false
    const roots = [...new Set([...parent.keys()].map(find))].filter((r) => r !== FORCED)
    for (const r of [FORCED, ...roots]) {
      const { items: out, owner } = build(base, proposal, (i) => root(i) === FORCED || root(i) === r)
      for (const [a, b, k] of clashes(placedSessions(out))) {
        if (allowed.has(k)) continue
        const who = [...(owner.get(a) ?? []), ...(owner.get(b) ?? [])]
        // A clash with an unchanged session: the changed side can only be applied (that is the proposal).
        if (!owner.get(a)?.length || !owner.get(b)?.length) who.push(FORCED)
        for (const c of who.slice(1)) again = union(who[0], c) || again
      }
    }
  }
  return { find, root, has: (c: string) => c !== FORCED && parent.has(c) }
}

/** The changes of a proposal, grouped by child, with the child's waiting before and after and the children linked to them. */
export function changesByChild(base: Session[], proposal: Proposal): ChildChange[] {
  const { find } = components(base, proposal)
  const byChild = new Map<string, Proposal>()
  for (const i of proposal.filter(changed)) for (const c of kids(i)) byChild.set(c, [...(byChild.get(c) ?? []), i])
  const after = placedSessions(proposal)
  return [...byChild].map(([childId, items]) => ({
    childId,
    items,
    wait: { before: waitOf(base, childId), after: waitOf(after, childId) },
    linked: [...byChild.keys()].filter((c) => c !== childId && find(c) === find(childId)),
  }))
}

/**
 * The proposal with only the changes of `accepted` children; every other child's sessions stay as in
 * `base`. A child linked to an accepted one (changesByChild) is applied too, and so are changes to
 * sessions that broke a rule, which cannot go back, so the result never breaks a hard rule the whole
 * proposal does not.
 */
export function applyAccepted(base: Session[], proposal: Proposal, accepted: Set<string>): Proposal {
  const { find, root, has } = components(base, proposal)
  const on = new Set([FORCED, ...[...accepted].filter(has).map(find)])
  return build(base, proposal, (i) => on.has(root(i))).items
}
