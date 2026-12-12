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
} as const

export const HEAD = {
  therapists: ['ID', 'Nume', 'Normă (ore/zi)', 'Specialitate', 'Sală'],
  children: ['ID', 'Inițiale', 'Disponibilitate'],
  compat: ['ID copil', 'ID terapeut'],
  groups: ['Tip', 'Copii (ID)'],
  blocks: ['ID terapeut', 'Zi', 'Început', 'Sfârșit', 'Tip'],
  sessions: ['ID', 'Zi', 'Început', 'Sfârșit', 'ID terapeut', 'Copii (ID)', 'Notă'],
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
  const sessionRow = (s: Session) => [s.id, dayName(s.day), formatTime(s.start), formatTime(s.end), s.therapistId, s.childIds.join(', '), s.note ?? '']

  table(SHEETS.therapists, HEAD.therapists, data.therapists.map((t) => [t.id, t.name, t.contractHours, t.specialty, t.room]))
  table(
    SHEETS.children,
    HEAD.children,
    data.children.map((c) => [c.id, c.initials, c.availability.map((w) => `${dayName(w.day)} ${formatTime(w.start)}-${formatTime(w.end)}`).join('; ')]),
  )
  table(SHEETS.compat, HEAD.compat, data.compat.map((p) => [p.childId, p.therapistId]))
  table(SHEETS.groups, HEAD.groups, [
    ...data.groups.allowed.map((g) => ['permis', g.join(', ')]),
    ...data.groups.forbidden.map((g) => ['interzis', g.join(', ')]),
  ])
  table(SHEETS.blocks, HEAD.blocks, data.blocks.map((b) => [b.therapistId, dayName(b.day), formatTime(b.start), formatTime(b.end), b.kind]))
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
    ws.getCell(top, 1).value = { formula: `SUM(B${top}:K${top})` }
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

export function buildChildTimetablesCsv(data: PlannerData, week: Week): string {
  const therapists = new Map(data.therapists.map((t) => [t.id, t]))
  const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
  const rows: (string | number)[][] = [['Copil', 'Zi', 'Început', 'Sfârșit', 'Terapeut', 'Sală', 'Notă']]

  data.children.forEach((child) => {
    week.sessions
      .filter((session) => session.childIds.includes(child.id))
      .sort((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)
      .forEach((session) => {
        const therapist = therapists.get(session.therapistId)
        rows.push([
          child.initials,
          DAY_NAMES[session.day],
          formatTime(session.start),
          formatTime(session.end),
          therapist?.name ?? session.therapistId,
          therapist?.room ?? '',
          session.note ?? '',
        ])
      })
  })

  return `\uFEFF${rows.map((row) => row.map(escape).join(',')).join('\r\n')}`
}

export function writeChildTimetables(wb: ExcelJS.Workbook, data: PlannerData, week: Week) {
  const therapists = new Map(data.therapists.map((t) => [t.id, t]))

  data.children.forEach((child, index) => {
    const baseName = `${child.initials} – ${child.id}`
    let name = baseName.replace(/[\\/*?:\[\]]/g, ' ').trim().slice(0, 31) || `Copil ${index + 1}`
    if (wb.getWorksheet(name)) {
      name = `${name.slice(0, 28)} ${index + 1}`
    }

    const ws = wb.addWorksheet(name)
    ws.addRow([`Orarul lui ${child.initials}`]).font = { bold: true }
    ws.addRow(['Zi', 'Început', 'Sfârșit', 'Terapeut', 'Sală', 'Notă'])

    week.sessions
      .filter((session) => session.childIds.includes(child.id))
      .sort((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)
      .forEach((session) => {
        const therapist = therapists.get(session.therapistId)
        ws.addRow([
          DAY_NAMES[session.day],
          formatTime(session.start),
          formatTime(session.end),
          therapist?.name ?? session.therapistId,
          therapist?.room ?? '',
          session.note ?? '',
        ])
      })

    ws.columns.forEach((column) => {
      column.width = 18
    })
    ws.getColumn(1).width = 14
    ws.getColumn(6).width = 24
  })
}
