// Reader for our own export: the data sheets are the source of truth, the "Orar" sheet is only visual.
import type ExcelJS from 'exceljs'
import type { Block, BlockKind, ContractHours, Day, Session, TimeWindow } from '../model/types'
import type { ImportResult } from './index'
import { SHEETS } from './export'
import { DAY_KEYS, norm, parseTime, text } from './util'

export const isOwnExport = (wb: ExcelJS.Workbook) => !!(wb.getWorksheet(SHEETS.therapists) && wb.getWorksheet(SHEETS.sessions))

const KINDS: BlockKind[] = ['roșu', 'pauză', 'absent']

export function importOwn(wb: ExcelJS.Workbook): ImportResult {
  const warnings: string[] = []

  /** Non-empty data rows (header skipped), each with a warn() that names the sheet and row. */
  const rows = (name: string) => {
    const ws = wb.getWorksheet(name)
    const out: { v: string[]; warn: (msg: string) => void }[] = []
    if (!ws) {
      warnings.push(`Foaia „${name}” lipsește; a fost considerată goală.`)
      return out
    }
    for (let r = 2; r <= ws.rowCount; r++) {
      const v = Array.from({ length: 8 }, (_, c) => text(ws.getCell(r, c + 1)))
      if (v.some(Boolean)) out.push({ v, warn: (msg) => warnings.push(`${name}, rândul ${r}: ${msg}; rândul a fost ignorat.`) })
    }
    return out
  }
  const day = (s: string): Day | null => {
    const i = DAY_KEYS.indexOf(norm(s).toUpperCase())
    return i >= 0 ? (i as Day) : null
  }
  const time = (s: string) => {
    const m = s.match(/^(\d{1,2})[:.](\d{2})$/)
    return m ? parseTime(m[1], m[2]) : null
  }
  const ids = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)

  const therapists = rows(SHEETS.therapists).flatMap(({ v: [id, name, contract, specialty, room], warn }) => {
    if (!id) return warn('lipsește ID-ul'), []
    if (contract !== '6' && contract !== '8') return warn(`norma „${contract}” trebuie să fie 6 sau 8`), []
    return [{ id, name, contractHours: +contract as ContractHours, specialty, room }]
  })

  const children = rows(SHEETS.children).flatMap(({ v: [id, initials, avail], warn }) => {
    if (!id) return warn('lipsește ID-ul'), []
    const availability: TimeWindow[] = []
    for (const part of avail.split(';').map((p) => p.trim()).filter(Boolean)) {
      const m = part.match(/^(\S+)\s+(\S+)\s*-\s*(\S+)$/)
      const w = m && { day: day(m[1]), start: time(m[2]), end: time(m[3]) }
      if (!w || w.day === null || w.start === null || w.end === null) return warn(`disponibilitatea „${part}” nu a fost recunoscută`), []
      availability.push(w as TimeWindow)
    }
    return [{ id, initials, availability }]
  })

  const compat = rows(SHEETS.compat).flatMap(({ v: [childId, therapistId], warn }) =>
    childId && therapistId ? [{ childId, therapistId }] : (warn('lipsește un ID'), []),
  )

  const groups = { allowed: [] as string[][], forbidden: [] as string[][] }
  for (const { v: [kind, members], warn } of rows(SHEETS.groups)) {
    const list = kind === 'permis' ? groups.allowed : kind === 'interzis' ? groups.forbidden : null
    if (!list) warn(`tipul „${kind}” trebuie să fie „permis” sau „interzis”`)
    else list.push(ids(members))
  }

  const blocks = rows(SHEETS.blocks).flatMap(({ v: [therapistId, d, s, e, kind], warn }): Block[] => {
    const b = { therapistId, day: day(d), start: time(s), end: time(e), kind: kind as BlockKind }
    if (!therapistId || b.day === null || b.start === null || b.end === null || !KINDS.includes(b.kind)) {
      return warn('terapeut, zi, oră sau tip invalid'), []
    }
    return [b as Block]
  })

  const sessions = (name: string) =>
    rows(name).flatMap(({ v: [id, d, s, e, therapistId, childIds, note], warn }): Session[] => {
      const x: Session = { id, day: day(d) as Day, start: time(s) as number, end: time(e) as number, therapistId, childIds: ids(childIds) }
      if (!id || !therapistId || x.day === null || x.start === null || x.end === null || x.childIds.length === 0) {
        return warn('ID, zi, oră, terapeut sau copii invalide'), []
      }
      if (note) x.note = note
      return [x]
    })

  const week = { sessions: sessions(SHEETS.sessions), ...(wb.getWorksheet(SHEETS.unplaced) ? { unplaced: sessions(SHEETS.unplaced) } : {}) }
  return { data: { therapists, children, compat, groups, blocks }, week, warnings }
}
