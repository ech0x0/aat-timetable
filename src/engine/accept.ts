import { DAYS } from '../model/constants'
import { placedSessions } from '../model/session'
import type { PlannerData, Proposal, ProposalItem, Session } from '../model/types'
import { therapistTotals } from './totals'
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
const COMFORT = new Set(['shortenGap', 'makeRoom', 'balance', 'balanceDay', 'merged', 'childLongBlock', 'childHours'])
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
 * others of a shared item (a group), to the changes that take minutes from a therapist's day or week
 * when theirs adds minutes there past the cap, and to any change whose session would clash with theirs if
 * one were applied without the other. Changes to sessions that broke a rule are always applied, so whatever clashes with them is
 * too. Linking is symmetric (connected components).
 */
function components(base: Session[], proposal: Proposal, data?: PlannerData) {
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
  /**
   * Per therapist day ('t|d') and week ('t'): the children of the changes that add minutes there, with the
   * minutes added, and of those that take minutes away, with the minutes taken. A cap can only break where
   * changes adding minutes are applied without enough taken away: those are linked to the first changes
   * taking away enough, never to each other alone. With `data`, enough is what the cap needs (nothing when
   * every minute added fits anyway); without it, every change taking minutes away there.
   */
  const gain = new Map<string, string[]>()
  const loss = new Map<string, [string, number][]>()
  const added = new Map<string, number>()
  for (const i of items) {
    const [first, ...rest] = kids(i)
    for (const c of rest) union(first, c)
    if (!(i.status === 'moved' && i.reasons.every((r) => COMFORT.has(r)))) union(first, FORCED)
    if (!i.from || (i.from.therapistId === i.session.therapistId && i.from.day === i.session.day)) continue
    const net = new Map<string, number>()
    for (const [s, sign] of [[i.from, -1], [i.session, 1]] as const)
      for (const k of [`${s.therapistId}|${s.day}`, s.therapistId]) net.set(k, (net.get(k) ?? 0) + sign * (s.end - s.start))
    for (const [k, m] of net)
      if (m > 0) (gain.set(k, [...(gain.get(k) ?? []), first]), added.set(k, (added.get(k) ?? 0) + m))
      else if (m < 0) loss.set(k, [...(loss.get(k) ?? []), [first, -m]])
  }
  /** Minutes over the cap of key `k` with every minute added and none taken away; Infinity without data. */
  const excess = (k: string) => {
    const [id, day] = k.split('|')
    const t = data?.therapists.find((x) => x.id === id)
    if (!t) return Infinity
    const x = therapistTotals({ sessions: base }, t)
    return added.get(k)! + (day === undefined ? x.week - x.weekCap : x.days[+day] - x.dayCap)
  }
  for (const [k, gains] of gain) {
    let over = excess(k)
    for (const [c, m] of loss.get(k) ?? []) {
      if (over <= 0) break
      for (const g of gains) union(g, c)
      over -= m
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

/**
 * The changes of a proposal, grouped by child, with the child's waiting before and after and the children
 * linked to them. Pass the week's `data` (its blocks and therapists) so changes that only move load
 * between therapists are linked only where a cap needs it; without it they are linked by therapist.
 */
export function changesByChild(base: Session[], proposal: Proposal, data?: PlannerData): ChildChange[] {
  const { find } = components(base, proposal, data)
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
 * proposal does not. Pass the same `data` as to changesByChild.
 */
export function applyAccepted(base: Session[], proposal: Proposal, accepted: Set<string>, data?: PlannerData): Proposal {
  const { find, root, has } = components(base, proposal, data)
  const on = new Set([FORCED, ...[...accepted].filter(has).map(find)])
  return build(base, proposal, (i) => on.has(root(i))).items
}

/**
 * The proposal without the change sets (children linked as changesByChild links them) that do not lower
 * `cost` when applied alone: with only the changes that always apply (to sessions that broke a rule) and
 * that set, `cost` must be lower than with only the former. A set of merges only (reason `merged`) stays.
 * Repeated until every set left passes. So approving any one child's changes improves the week by
 * itself, and a later run has no reason to undo them (no session goes back and forth between therapists).
 */
export function keepImproving(base: Session[], proposal: Proposal, data: PlannerData, cost: (week: Session[]) => number): Proposal {
  for (;;) {
    const { root } = components(base, proposal, data)
    const weekOf = (on: (i: ProposalItem) => boolean) => placedSessions(build(base, proposal, on).items)
    const floor = cost(weekOf((i) => root(i) === FORCED))
    const roots = [...new Set(proposal.filter(changed).map(root))].filter((r) => r !== FORCED)
    const drop = new Set(roots.filter((r) =>
      !proposal.every((i) => !changed(i) || root(i) !== r || i.reasons.every((x) => x === 'merged')) &&
      cost(weekOf((i) => root(i) === FORCED || root(i) === r)) >= floor - 1e-9))
    if (!drop.size) return proposal
    proposal = build(base, proposal, (i) => !drop.has(root(i))).items
  }
}
