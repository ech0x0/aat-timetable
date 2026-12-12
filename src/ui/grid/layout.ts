import { DAY_END, DAY_NAMES, DAY_START, STEP, placedSessions } from '../../model'
import type { Block, Day, PlannerData, Proposal, ProposalItem, ReasonCode, Session, Week } from '../../model'
import { CODE_ORDER, isHard, validate } from '../../engine/validate'
import { therapistTotals } from '../../engine/totals'
import { pauseSlot } from '../../engine/pauses'

export const ROWS = (DAY_END - DAY_START) / STEP // 21 rows: 08:00 to 18:00 starts

export type Cell =
  | { row: number; span: number; kind: 'empty' }
  | { row: number; span: number; kind: 'session'; session: Session; from?: Session }
  /** Proposal: the old slot of a moved session (`to` is where it went) or of an uncovered one. */
  | { row: number; span: number; kind: 'ghost'; session: Session; to: Session }
  | { row: number; span: number; kind: 'uncovered'; session: Session; reasons: ReasonCode[] }
  /** `cont`: a later row of a block split for editing (splitRed), so its label shows once. */
  | { row: number; span: number; kind: Block['kind']; cont?: boolean }

/** The week the grid shows: the proposal's placed sessions when there is one, else the base week. */
export const shownWeek = (week: Week, proposal?: Proposal | null): Week =>
  proposal ? { sessions: placedSessions(proposal) } : week

const CAPS: ReasonCode[] = ['dailyCap', 'weeklyCap']

/**
 * For each pinned session in `week` that breaks a hard rule, those rules in display order. A cap
 * counts against a pinned session when the day or week is over the limit with it and within it
 * without it (validate() puts cap violations on the last session, whoever caused them).
 */
export function pinnedProblems(week: Week, data: PlannerData): Map<string, ReasonCode[]> {
  const pinned = week.sessions.filter((s) => s.pinned)
  const codes = new Map<string, Set<ReasonCode>>(pinned.map((s) => [s.id, new Set()]))
  for (const v of validate(week, data)) if (isHard(v.code) && !CAPS.includes(v.code)) codes.get(v.sessionId)?.add(v.code)
  for (const s of pinned) {
    const t = data.therapists.find((x) => x.id === s.therapistId)
    if (!t) continue
    const own = week.sessions.filter((o) => o.therapistId === t.id)
    const withIt = therapistTotals({ sessions: own }, t)
    const without = therapistTotals({ sessions: own.filter((o) => o !== s) }, t)
    if (withIt.dayOver[s.day] && !without.dayOver[s.day]) codes.get(s.id)!.add('dailyCap')
    if (withIt.weekOver && !without.weekOver) codes.get(s.id)!.add('weeklyCap')
  }
  return new Map([...codes].filter(([, set]) => set.size).map(([id, set]) => [id, CODE_ORDER.filter((c) => set.has(c))]))
}

type Marker = { kind: 'ghost' | 'uncovered'; at: Session; item: ProposalItem }

/**
 * Cells of one therapist's day column, top to bottom. Each cell starts at a row and spans
 * whole 30-minute rows; covered rows get no cell (they sit under a rowspan).
 * With a proposal, kept and moved sessions sit at their slots, and the old slot of a moved or
 * uncovered session gets a marker cell. Absence is one whole-day cell unless markers sit on it.
 * shortcut: overlapping sessions only show the remainder of the later one; conflicts are M2's to mark.
 */
export function dayColumn(
  therapistId: string,
  day: Day,
  week: Week,
  data: PlannerData,
  proposal?: Proposal | null,
): Cell[] {
  const here = (s: { therapistId: string; day: Day }) => s.therapistId === therapistId && s.day === day
  const items = proposal?.filter((i) => here(i.session)) ?? []
  const sessions = proposal ? placedSessions(items) : week.sessions.filter(here)
  // A flexible pause shows where it currently fits, as a pause block.
  const flexible = pauseSlot(therapistId, day, sessions, data)
  const blocks = [...data.blocks.filter(here), ...(flexible ? [{ therapistId, day, ...flexible, kind: 'pauză' as const }] : [])]
  const markers: Marker[] = (proposal ?? []).flatMap((item): Marker[] => {
    if (item.status === 'moved' && item.from && here(item.from)) return [{ kind: 'ghost', at: item.from, item }]
    if (item.status === 'uncovered' && here(item.session)) return [{ kind: 'uncovered', at: item.session, item }]
    return []
  })
  if (!markers.length && blocks.some((b) => b.kind === 'absent')) return [{ row: 0, span: ROWS, kind: 'absent' }]

  // A merged session has one item per joined part: show the origin of a part that really moved, not one already inside it.
  const inside = (f: Session, s: Session) => f.therapistId === s.therapistId && f.day === s.day && f.start >= s.start && f.end <= s.end
  // By id: a stored proposal holds equal copies of a merged session, not one shared object.
  const fromOf = new Map<string, Session>()
  for (const i of items)
    if (i.status === 'moved' && i.from && !(fromOf.has(i.session.id) && inside(i.from, i.session))) fromOf.set(i.session.id, i.from)
  // An item stops where a higher-priority one starts, so nothing above it is hidden.
  const cut = (end: number, t: number, over: { start: number }[]) =>
    Math.min(end, DAY_END, ...over.map((o) => o.start).filter((s) => s > t))
  const cells: Cell[] = []
  let t = DAY_START
  while (t < DAY_END) {
    const row = (t - DAY_START) / STEP
    // Priority: sessions, then proposal markers (old slots), then blocks, so nothing placed is hidden.
    const covers = (x: { start: number; end: number }) => x.start <= t && t < x.end
    const session = sessions.find(covers)
    const marker = session ? undefined : markers.find((m) => covers(m.at))
    const block = session || marker ? undefined : blocks.find(covers)
    let end = t + STEP
    if (session) {
      end = cut(session.end, t, [])
      const from = fromOf.get(session.id)
      cells.push({ row, span: (end - t) / STEP, kind: 'session', session, ...(from && { from }) })
    } else if (marker) {
      end = cut(marker.at.end, t, sessions)
      const span = (end - t) / STEP
      cells.push(
        marker.kind === 'ghost'
          ? { row, span, kind: 'ghost', session: marker.at, to: marker.item.session }
          : { row, span, kind: 'uncovered', session: marker.at, reasons: marker.item.reasons },
      )
    } else if (block) {
      end = cut(block.end, t, [...sessions, ...markers.map((m) => m.at)])
      cells.push({ row, span: (end - t) / STEP, kind: block.kind })
    } else cells.push({ row, span: 1, kind: 'empty' })
    t = end
  }
  return cells
}

/** Editing: every red or pause row becomes its own cell, so a selection can start and end on any of them. */
export const splitRed = (cells: Cell[]): Cell[] =>
  cells.flatMap((c) =>
    c.kind === 'roșu' || c.kind === 'pauză' ? Array.from({ length: c.span }, (_, i) => ({ ...c, row: c.row + i, span: 1, ...(i > 0 && { cont: true }) })) : [c],
  )

const isFree = (c: Cell | undefined) => c?.kind === 'empty' || c?.kind === 'roșu' || c?.kind === 'pauză'

/** The run of consecutive free (empty, red or pause) rows around `row`, or null when `row` is not free. `cells` come from splitRed. */
export function freeRun(cells: Cell[], row: number): { first: number; last: number } | null {
  const at = new Map(cells.map((c) => [c.row, c]))
  if (!isFree(at.get(row))) return null
  let first = row
  let last = row
  while (isFree(at.get(first - 1))) first--
  while (isFree(at.get(last + 1))) last++
  return { first, last }
}

/** Rows from the anchor to the pointer's row, kept inside the free run. */
export const extendSelection = (run: { first: number; last: number }, anchor: number, row: number) => {
  const r = Math.min(run.last, Math.max(run.first, row))
  return { from: Math.min(anchor, r), to: Math.max(anchor, r) }
}

/** "Ma 13.30": short day name and sheet time, for a moved session's origin or destination. */
export const slotLabel = (s: Session) => `${DAY_NAMES[s.day].slice(0, 2)} ${sheetTime(s.start)}`

/** "9.00" style, as written in the sheet. */
export const sheetTime = (m: number) => `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}`

/** Minutes as hours with a decimal comma: 90 -> "1,5". */
export const hours = (m: number) => String(m / 60).replace('.', ',')
