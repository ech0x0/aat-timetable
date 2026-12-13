// Writer: an "Orar" sheet in the AAT visual layout (30-minute rows, 08:00-18:00 starts) plus plain
// data sheets that importOwn() reads back without loss.
import type ExcelJS from 'exceljs'
import { DAY_END, DAY_START, DAY_NAMES, DAYS, STEP, formatTime } from '../model/constants'
import type { PlannerData, Session, Week } from '../model/types'
import { FILL, aatTime, dayName, setFill } from './util'

export const SHEETS = {
  orar: 'Orar',
  therapists: 'Terapeuți',
  children: 'Copii',
  compat: 'Compatibilități',
  groups: 'Grupuri',
  blocks: 'Blocaje',
  sessions: 'Ședințe',
  unplaced: 'Neplasate',
  childAbsences: 'Absențe copii',
  /** Flexible pauses, written by older versions; read only to warn that they are dropped. */
  pauses: 'Pauze',
} as const

export const HEAD = {
  therapists: ['ID', 'Nume', 'Normă (ore/zi)', 'Specialitate', 'Sală'],
  children: ['ID', 'Inițiale', 'Disponibilitate', 'Ore/săpt.', 'Max./zi', 'Max. bloc'],
  compat: ['ID copil', 'ID terapeut'],
  groups: ['Tip', 'Copii (ID)'],
  blocks: ['ID terapeut', 'Zi', 'Început', 'Sfârșit', 'Tip'],
  childAbsences: ['ID copil', 'Zi'],
  sessions: ['ID', 'Zi', 'Început', 'Sfârșit', 'ID terapeut', 'Copii (ID)', 'Notă', 'Fixată'],
  childTimetable: ['Zi', 'Început', 'Sfârșit', 'Terapeut', 'Sală', 'Notă'],
  therapistTimetable: ['Zi', 'Început', 'Sfârșit', 'Copii', 'Notă'],
}

const ROWS = (DAY_END - DAY_START) / STEP // 21 rows: 08:00 ... 18:00 starts
const rowOf = (m: number) => Math.min(ROWS - 1, Math.max(0, Math.floor((m - DAY_START) / STEP)))
const letter = (c: number) => String.fromCharCode(64 + c)

export function writeWorkbook(wb: ExcelJS.Workbook, data: PlannerData, week: Week) {
  writeOrar(wb, data, week)
  const table = (name: string, head: string[], rows: (string | number)[][]) => {
    const ws = wb.addWorksheet(name)
    ws.addRow(head).font = { bold: true }
    for (const r of rows) ws.addRow(r)
    ws.columns.forEach((c) => (c.width = 16))
  }
  const sessionRow = (s: Session) => [s.id, dayName(s.day), formatTime(s.start), formatTime(s.end), s.therapistId, s.childIds.join(', '), s.note ?? '', s.pinned ? 'da' : '']

  table(SHEETS.therapists, HEAD.therapists, data.therapists.map((t) => [t.id, t.name, t.contractHours, t.specialty, t.room]))
  table(
    SHEETS.children,
    HEAD.children,
    data.children.map((c) => [
      c.id,
      c.initials,
      c.availability.map((w) => `${dayName(w.day)} ${formatTime(w.start)}-${formatTime(w.end)}`).join('; '),
      c.weeklyMinutes ? c.weeklyMinutes / 60 : '',
      c.dailyMaxMinutes ? c.dailyMaxMinutes / 60 : '',
      c.maxBlockMinutes ? c.maxBlockMinutes / 60 : '',
    ]),
  )
  table(SHEETS.compat, HEAD.compat, data.compat.map((p) => [p.childId, p.therapistId]))
  table(SHEETS.groups, HEAD.groups, [
    ...data.groups.allowed.map((g) => ['permis', g.join(', ')]),
    ...data.groups.forbidden.map((g) => ['interzis', g.join(', ')]),
  ])
  table(SHEETS.blocks, HEAD.blocks, data.blocks.map((b) => [b.therapistId, dayName(b.day), formatTime(b.start), formatTime(b.end), b.kind]))
  // Written only when the data has the field, so `[]` and a missing field both round-trip.
  if (data.childAbsences) table(SHEETS.childAbsences, HEAD.childAbsences, data.childAbsences.map((a) => [a.childId, dayName(a.day)]))
  table(SHEETS.sessions, HEAD.sessions, week.sessions.map(sessionRow))
  // Written only when the week has the field, so `unplaced: []` and a missing field both round-trip.
  if (week.unplaced) table(SHEETS.unplaced, HEAD.sessions, week.unplaced.map(sessionRow))
}

function writeOrar(wb: ExcelJS.Workbook, data: PlannerData, week: Week) {
  const ws = wb.addWorksheet(SHEETS.orar)
  ws.getColumn(1).width = 20
  DAYS.forEach((d) => {
    ws.getColumn(2 + 2 * d).width = 6
    ws.getColumn(3 + 2 * d).width = 24
    setFill(ws.getCell(1, 2 + 2 * d), FILL.hours)
    const head = ws.getCell(1, 3 + 2 * d)
    head.value = DAY_NAMES[d].toUpperCase()
    head.font = { bold: true }
    setFill(head, FILL.dayHead)
  })
  const initials = new Map(data.children.map((c) => [c.id, c.initials]))

  data.therapists.forEach((t, i) => {
    const top = 2 + i * (ROWS + 1)
    const first = top + 1
    const last = top + ROWS
    const at = (m: number) => first + rowOf(m)

    // Green totals row: per-day hours and the week total, as in the original.
    for (let c = 1; c <= 11; c++) setFill(ws.getCell(top, c), FILL.totals)
    DAYS.forEach((d) => {
      const col = letter(2 + 2 * d)
      ws.getCell(top, 2 + 2 * d).value = { formula: `SUM(${col}${first}:${col}${last})` }
    })
    for (let r = first; r <= last; r++) {
      setFill(ws.getCell(r, 1), i % 2 ? FILL.nameAlt : FILL.name)
      DAYS.forEach((d) => setFill(ws.getCell(r, 2 + 2 * d), FILL.hours))
    }
    const spec = t.specialty ? ` – ${t.specialty}` : ''
    ws.getCell(first + Math.floor(ROWS / 2), 1).value = `${t.name}${spec} (${t.contractHours})`
    if (t.room) ws.getCell(last, 1).value = t.room

    const append = (cell: ExcelJS.Cell, line: string) => {
      cell.value = cell.value ? `${cell.value}\n${line}` : line
    }
    // Blocks carry their time and kind in the first cell so the sheet alone re-imports as explicit
    // blocks, and sessions written under them stay sessions.
    for (const b of data.blocks.filter((b) => b.therapistId === t.id)) {
      const col = 3 + 2 * b.day
      const label = `${aatTime(b.start)}-${aatTime(b.end)}`
      if (b.kind === 'pauză') {
        const cell = ws.getCell(at(b.start), col)
        append(cell, `${label} pauză`)
        cell.font = { italic: true, color: { argb: 'FF404040' } }
        continue
      }
      for (let r = at(b.start); r <= at(b.end - 1); r++) setFill(ws.getCell(r, col), FILL.block)
      append(ws.getCell(at(b.start), col), `${label} ${b.kind === 'absent' ? 'Absent' : 'Blocaj'}`)
    }
    for (const s of week.sessions.filter((s) => s.therapistId === t.id)) {
      const who = s.childIds.map((id) => initials.get(id) ?? id).join(' + ')
      append(ws.getCell(at(s.start), 3 + 2 * s.day), `${aatTime(s.start)}-${aatTime(s.end)} ${who}${s.note ? ` (${s.note})` : ''}`)
      const hours = ws.getCell(at(s.start), 2 + 2 * s.day)
      hours.value = (typeof hours.value === 'number' ? hours.value : 0) + (s.end - s.start) / 60
    }
  })
}

export type Person = { kind: 'child' | 'therapist'; id: string }

/** Therapists and children both go by initials, so a therapist named beside a child is marked as one. */
export const therapistLabel = (name: string) => `terapeut ${name}`
export interface Timetable { title: string; head: string[]; rows: string[][] }

/**
 * One child's or therapist's week as a table, one row per session in day and time order. Therapists are
 * written as "terapeut A.A." (see therapistLabel); only the data sheets of our own format keep raw names.
 */
export function personTimetable(data: PlannerData, week: Week, who: Person): Timetable {
  const sessions = week.sessions
    .filter((s) => (who.kind === 'child' ? s.childIds.includes(who.id) : s.therapistId === who.id))
    .sort((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)
  const time = (s: Session) => [dayName(s.day), formatTime(s.start), formatTime(s.end)]
  if (who.kind === 'child') {
    const therapists = new Map(data.therapists.map((t) => [t.id, t]))
    const child = data.children.find((c) => c.id === who.id)
    return {
      title: `Orarul lui ${child?.initials ?? who.id}`,
      head: HEAD.childTimetable,
      rows: sessions.map((s) => {
        const t = therapists.get(s.therapistId)
        return [...time(s), therapistLabel(t?.name ?? s.therapistId), t?.room ?? '', s.note ?? '']
      }),
    }
  }
  const initials = new Map(data.children.map((c) => [c.id, c.initials]))
  const t = data.therapists.find((t) => t.id === who.id)
  return {
    title: `Orar – ${therapistLabel(t?.name ?? who.id)}${t?.room ? ` (${t.room})` : ''}`,
    head: HEAD.therapistTimetable,
    rows: sessions.map((s) => [...time(s), s.childIds.map((id) => initials.get(id) ?? id).join(' + '), s.note ?? '']),
  }
}

/** All children's timetables as one CSV, one row per session; the BOM makes Excel read the diacritics. */
export function buildChildTimetablesCsv(data: PlannerData, week: Week): string {
  // A leading = + - @ (or tab/CR) would make a spreadsheet run the field as a formula.
  const escape = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
  const rows = [['Copil', ...HEAD.childTimetable]]
  data.children.forEach((child) => {
    personTimetable(data, week, { kind: 'child', id: child.id }).rows.forEach((r) => rows.push([child.initials, ...r]))
  })
  return `\uFEFF${rows.map((row) => row.map(escape).join(',')).join('\r\n')}`
}

/** A sheet with the table's title, header and rows. */
export function writeTimetableSheet(wb: ExcelJS.Workbook, name: string, table: Timetable) {
  const ws = wb.addWorksheet(name)
  ws.addRow([table.title]).font = { bold: true }
  ws.addRow(table.head).font = { bold: true }
  table.rows.forEach((r) => ws.addRow(r))
  table.head.forEach((_, c) => (ws.getColumn(c + 1).width = c === table.head.length - 1 ? 24 : 16))
}

/** One sheet per child: that child's sessions in the week, in day and time order. */
export function writeChildTimetables(wb: ExcelJS.Workbook, data: PlannerData, week: Week) {
  data.children.forEach((child, i) => {
    // Excel sheet names: max 31 chars, none of \ / * ? : [ ]; ids are unique, so only truncation can clash.
    const base = `${child.initials} – ${child.id}`.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31) || `Copil ${i + 1}`
    const name = wb.getWorksheet(base) ? `${base.slice(0, 26)} ${i + 1}` : base
    writeTimetableSheet(wb, name, personTimetable(data, week, { kind: 'child', id: child.id }))
  })
}
