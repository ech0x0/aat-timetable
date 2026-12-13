// Shape check for data that comes from outside the app (an imported workbook or localStorage).
import { DAYS } from '../model/constants'
import type { Day } from '../model/types'

type Obj = Record<string, unknown>

const obj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown) => typeof x === 'string'
const strs = (x: unknown) => Array.isArray(x) && x.every(str)
const list = (x: unknown, ok: (y: Obj) => boolean) => Array.isArray(x) && x.every((y) => obj(y) && ok(y))
const minutes = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 24 * 60
const interval = (w: Obj) => DAYS.includes(w.day as Day) && minutes(w.start) && minutes(w.end)

export const isSession = (x: unknown) =>
  obj(x) && interval(x) && str(x.id) && str(x.therapistId) && strs(x.childIds) && (x.note === undefined || str(x.note)) &&
  (x.pinned === undefined || x.pinned === true)

/** Romanian description of the first shape problem in `data`/`week`, or null when both are well formed. */
export function shapeError(data: unknown, week: unknown): string | null {
  if (!obj(data) || !obj(week)) return 'Datele lipsesc sau nu au forma așteptată.'
  const therapist = (t: Obj) =>
    str(t.id) && str(t.name) && (t.contractHours === 6 || t.contractHours === 8) && str(t.specialty) && str(t.room)
  if (!list(data.therapists, therapist)) return 'Lista de terapeuți nu este validă.'
  const target = (m: unknown) => m === undefined || (Number.isInteger(m) && (m as number) > 0 && (m as number) <= 7 * 24 * 60)
  const child = (c: Obj) => str(c.id) && str(c.initials) && list(c.availability, interval) && target(c.weeklyMinutes) && target(c.dailyMaxMinutes)
  if (!list(data.children, child)) return 'Lista de copii nu este validă.'
  if (!list(data.compat, (p) => str(p.childId) && str(p.therapistId))) return 'Lista de compatibilități nu este validă.'
  const g = data.groups
  if (!obj(g) || !Array.isArray(g.allowed) || !g.allowed.every(strs) || !Array.isArray(g.forbidden) || !g.forbidden.every(strs)) {
    return 'Grupurile nu sunt valide.'
  }
  const block = (b: Obj) => str(b.therapistId) && interval(b) && ['roșu', 'pauză', 'absent'].includes(b.kind as string)
  if (!list(data.blocks, block)) return 'Lista de blocaje nu este validă.'
  const pause = (p: Obj) =>
    str(p.therapistId) && DAYS.includes(p.day as Day) && Number.isInteger(p.minutes) && (p.minutes as number) > 0 && (p.minutes as number) <= 24 * 60
  if (data.pauses !== undefined && !list(data.pauses, pause)) return 'Lista de pauze nu este validă.'
  const absence = (a: Obj) => str(a.childId) && DAYS.includes(a.day as Day)
  if (data.childAbsences !== undefined && !list(data.childAbsences, absence)) return 'Lista de absențe ale copiilor nu este validă.'
  if (!Array.isArray(week.sessions) || !week.sessions.every(isSession)) return 'Lista de ședințe nu este validă.'
  if (week.unplaced !== undefined && !(Array.isArray(week.unplaced) && week.unplaced.every(isSession))) {
    return 'Lista de ședințe neplasate nu este validă.'
  }
  return null
}
