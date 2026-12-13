import { DAY_END, DAY_NAMES, DAY_START, DAYS, STEP, unpinned } from '../../model'
import type { Child, Day, PlannerData, Session, Therapist, TimeWindow, Week } from '../../model'
import { hours, sheetTime } from '../grid/layout'

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }
const fail = (error: string): Parsed<never> => ({ ok: false, error })

/** Initials and names compare without dots, spaces or case: "a.s." is the same child as "A.S.". */
const norm = (s: string) => s.replace(/[.\s]/g, '').toUpperCase()

// ---------- Text cells ----------

/** "8", "8.30" or "8:30". The day runs 08:00-18:30, so an hour from 1 to 6 can only mean the afternoon: "4" is 16:00. */
function parseTime(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2})(?:[.:](\d{2}))?$/)
  if (!m || +m[1] > 23 || +(m[2] ?? 0) > 59) return null
  const h = +m[1] >= 1 && +m[1] <= 6 ? +m[1] + 12 : +m[1]
  return h * 60 + +(m[2] ?? 0)
}

/**
 * One day's availability as written in a cell: "8.00-12.00, 14.00-18.30", or short, "8-12, 4-6" (see parseTime).
 * Empty means the child does not come that day.
 */
export function parseIntervals(text: string, day: Day): Parsed<TimeWindow[]> {
  const out: TimeWindow[] = []
  for (const part of text.split(/[,;]/).map((p) => p.trim()).filter(Boolean)) {
    const ends = part.split(/\s*[-–]\s*/)
    const [start, end] = ends.map(parseTime)
    if (ends.length !== 2 || start === null || end === null)
      return fail(`„${part}” nu este un interval. Scrieți, de exemplu, 8-12 sau 8.00-12.00.`)
    if (start % STEP || end % STEP) return fail('Orele merg din 30 în 30 de minute, de exemplu 8.00 sau 8.30.')
    if (end <= start) return fail(`În „${part}”, ora de sfârșit trebuie să fie după cea de început.`)
    if (start < DAY_START || end > DAY_END)
      return fail(`Programul este între ${sheetTime(DAY_START)} și ${sheetTime(DAY_END)}.`)
    out.push({ day, start, end })
  }
  out.sort((a, b) => a.start - b.start)
  if (out.some((w, i) => i > 0 && w.start < out[i - 1].end)) return fail('Două intervale se suprapun.')
  return { ok: true, value: out }
}

/** Hours as written in a cell, "10" or "7,5", as minutes; empty means none. In half hours, at most `max`. */
const parseHours = (max: number, error: string) => (text: string): Parsed<number | undefined> => {
  const value = text.trim().replace(',', '.')
  if (!value) return { ok: true, value: undefined }
  const h = Number(value)
  if (!Number.isFinite(h) || h <= 0 || h > max || (h * 60) % STEP) return fail(error)
  return { ok: true, value: h * 60 }
}

/** A child's weekly target, at most 50 hours. */
export const parseWeeklyHours = parseHours(50, 'Scrieți orele pe săptămână din jumătate în jumătate de oră, de exemplu 10 sau 7,5.')

/** A child's daily maximum, at most the whole day. */
export const parseDailyHours = parseHours(
  (DAY_END - DAY_START) / 60,
  `Scrieți orele pe zi din jumătate în jumătate de oră, cel mult ${hours(DAY_END - DAY_START)} ore, de exemplu 2 sau 1,5.`,
)

/** A child's longest block of back-to-back therapy, at most the whole day. */
export const parseBlockHours = parseHours(
  (DAY_END - DAY_START) / 60,
  `Scrieți durata blocului din jumătate în jumătate de oră, cel mult ${hours(DAY_END - DAY_START)} ore, de exemplu 1,5 sau 2.`,
)

/** Sets or, with undefined, clears a child's weekly target, daily maximum or longest block. */
export const setChildMinutes = (
  data: PlannerData,
  childId: string,
  key: 'weeklyMinutes' | 'dailyMaxMinutes' | 'maxBlockMinutes',
  minutes: number | undefined,
): PlannerData => ({
  ...data,
  children: data.children.map((c) => {
    if (c.id !== childId) return c
    const { [key]: _, ...rest } = c
    return minutes ? { ...rest, [key]: minutes } : rest
  }),
})

export const formatIntervals = (windows: TimeWindow[]) =>
  windows.map((w) => `${sheetTime(w.start)}-${sheetTime(w.end)}`).join(', ')

/** A group as written in a cell, "A.C. + A.S."; at least two distinct, known children. */
export function parseGroup(text: string, children: Child[]): Parsed<string[]> {
  const ids: string[] = []
  for (const token of text.split(/[\s,;+]+/).filter(Boolean)) {
    const child = children.find((c) => norm(c.initials) === norm(token))
    if (!child) return fail(`Nu există niciun copil cu inițialele „${token}”.`)
    if (!ids.includes(child.id)) ids.push(child.id)
  }
  if (ids.length < 2) return fail('Un grup are cel puțin doi copii, de exemplu A.C. + A.S.')
  return { ok: true, value: ids }
}

export const formatGroup = (ids: string[], children: Child[]) =>
  ids.map((id) => children.find((c) => c.id === id)?.initials ?? id).join(' + ')

/** A therapist name or a child's initials: required and unique among `taken`. */
export function parseName(text: string, taken: string[], kind: 'therapist' | 'child'): Parsed<string> {
  const value = text.trim()
  if (!value) return fail(kind === 'therapist' ? 'Scrieți numele terapeutului.' : 'Scrieți inițialele copilului.')
  if (taken.some((t) => norm(t) === norm(value)))
    return fail(kind === 'therapist' ? `Există deja terapeutul „${value}”.` : `Există deja un copil cu inițialele „${value}”.`)
  return { ok: true, value }
}

// ---------- Data edits ----------

function nextFree(make: (n: number) => string, taken: string[], from: number): string {
  let n = from
  while (taken.some((t) => norm(t) === norm(make(n)))) n++
  return make(n)
}

export function addTherapist(data: PlannerData): { data: PlannerData; id: string } {
  const n = data.therapists.length + 1
  const id = nextFree((i) => `t${i}`, data.therapists.map((t) => t.id), n)
  const name = nextFree((i) => `Terapeut ${i}`, data.therapists.map((t) => t.name), n)
  const therapist: Therapist = { id, name, contractHours: 8, specialty: '', room: '' }
  return { data: { ...data, therapists: [...data.therapists, therapist] }, id }
}

export const updateTherapist = (data: PlannerData, id: string, patch: Partial<Omit<Therapist, 'id'>>): PlannerData => ({
  ...data,
  therapists: data.therapists.map((t) => (t.id === id ? { ...t, ...patch } : t)),
})

/** Drops the therapist with its compatibilities, blocks and pauses. Its sessions are pruneWeek's job. */
export const removeTherapist = (data: PlannerData, id: string): PlannerData => ({
  ...data,
  therapists: data.therapists.filter((t) => t.id !== id),
  compat: data.compat.filter((c) => c.therapistId !== id),
  blocks: data.blocks.filter((b) => b.therapistId !== id),
})

/** A new child, available Monday to Friday for the whole day. */
export function addChild(data: PlannerData): { data: PlannerData; id: string } {
  const n = data.children.length + 1
  const id = nextFree((i) => `c${i}`, data.children.map((c) => c.id), n)
  const initials = nextFree((i) => `Copil ${i}`, data.children.map((c) => c.initials), n)
  const child: Child = { id, initials, availability: DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END })) }
  return { data: { ...data, children: [...data.children, child] }, id }
}

export const renameChild = (data: PlannerData, id: string, initials: string): PlannerData => ({
  ...data,
  children: data.children.map((c) => (c.id === id ? { ...c, initials } : c)),
})

/** Drops the child with its compatibilities and absences; groups lose the child and vanish below two members. */
export function removeChild(data: PlannerData, id: string): PlannerData {
  const prune = (groups: string[][]) => groups.map((g) => g.filter((c) => c !== id)).filter((g) => g.length >= 2)
  return {
    ...data,
    children: data.children.filter((c) => c.id !== id),
    compat: data.compat.filter((c) => c.childId !== id),
    groups: { allowed: prune(data.groups.allowed), forbidden: prune(data.groups.forbidden) },
    ...(data.childAbsences && { childAbsences: data.childAbsences.filter((a) => a.childId !== id) }),
  }
}

/** Replaces one day of a child's availability. */
export const setAvailability = (data: PlannerData, childId: string, day: Day, windows: TimeWindow[]): PlannerData => ({
  ...data,
  children: data.children.map((c) =>
    c.id === childId
      ? { ...c, availability: [...c.availability.filter((w) => w.day !== day), ...windows].sort((a, b) => a.day - b.day || a.start - b.start) }
      : c,
  ),
})

export const isCompat = (data: PlannerData, childId: string, therapistId: string) =>
  data.compat.some((c) => c.childId === childId && c.therapistId === therapistId)

export const toggleCompat = (data: PlannerData, childId: string, therapistId: string): PlannerData => ({
  ...data,
  compat: isCompat(data, childId, therapistId)
    ? data.compat.filter((c) => !(c.childId === childId && c.therapistId === therapistId))
    : [...data.compat, { childId, therapistId }],
})

export type GroupKind = 'allowed' | 'forbidden'

export const setGroups = (data: PlannerData, kind: GroupKind, groups: string[][]): PlannerData => ({
  ...data,
  groups: { ...data.groups, [kind]: groups },
})

// ---------- Effect on the week ----------

/** Base-week and unplaced sessions that involve a therapist or a child. */
export const sessionsOf = (week: Week, by: { therapistId: string } | { childId: string }): Session[] =>
  [...week.sessions, ...(week.unplaced ?? [])].filter((s) =>
    'therapistId' in by ? s.therapistId === by.therapistId : s.childIds.includes(by.childId),
  )

/**
 * One sentence per session of the child longer than the child's daily maximum: such a session can
 * never be placed. Empty when the child has no maximum or every session fits it.
 */
export function overDailyMax(week: Week, child: Child): string[] {
  const max = child.dailyMaxMinutes
  if (!max) return []
  return sessionsOf(week, { childId: child.id })
    .filter((s) => s.end - s.start > max)
    .sort((a, b) => a.day - b.day || a.start - b.start)
    .map(
      (s) =>
        `Ședința de ${DAY_NAMES[s.day].toLowerCase()} ${sheetTime(s.start)}-${sheetTime(s.end)} (${hours(s.end - s.start)} h) ` +
        `depășește maximul zilnic de ${hours(max)} h al copilului; scurtați-o sau împărțiți-o.`,
    )
}

/**
 * Brings a week in line with edited data: removed children leave their sessions (a session left
 * with no child is dropped), and sessions of a removed therapist move to `unplaced` (unpinned), so the
 * next generate() re-places them. Sessions that need no change keep their identity. Idempotent, so it
 * can run on every data change.
 */
export function pruneWeek(week: Week, data: PlannerData): Week {
  const children = new Set(data.children.map((c) => c.id))
  const therapists = new Set(data.therapists.map((t) => t.id))
  const fix = (list: Session[]) =>
    list
      .map((s) => (s.childIds.every((c) => children.has(c)) ? s : { ...s, childIds: s.childIds.filter((c) => children.has(c)) }))
      .filter((s) => s.childIds.length > 0)
  const sessions = fix(week.sessions)
  return {
    sessions: sessions.filter((s) => therapists.has(s.therapistId)),
    // A pin needs a slot to keep; an unplaced session has none.
    unplaced: [...fix(week.unplaced ?? []), ...sessions.filter((s) => !therapists.has(s.therapistId)).map(unpinned)],
  }
}

/** "1 ședință", "5 ședințe", "20 de ședințe": Romanian counts take "de" from 20 up. */
export function count(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`
  const r = n % 100
  return `${n}${r >= 20 || (r === 0 && n > 0) ? ' de' : ''} ${many}`
}
