// Reader for our own export: the data sheets are the source of truth, the "Orar" sheet is only visual.
import type ExcelJS from 'exceljs'
import type { Block, BlockKind, ChildAbsence, ContractHours, Day, Session, TimeWindow } from '../model/types'
import type { ImportResult } from './index'
import { SHEETS } from './export'
import { AAT_NOTES } from './aat'

// Our own lossless format may hold long notes; the cap only stops a crafted file from freezing the tab.
const MAX_CELL = 5000
import { DAY_KEYS, dayName, norm, parseTime, span, text, toGrid, uniqueId } from './util'
import { DAY_END, DAY_START, STEP } from '../model/constants'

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
      const v = Array.from({ length: 8 }, (_, c) => {
        const full = text(ws.getCell(r, c + 1))
        // Capped so a crafted cell cannot make the parsers below slow.
        if (full.length > MAX_CELL) warnings.push(`${name}, rândul ${r}: celula are peste ${MAX_CELL} de caractere; s-a citit doar începutul.`)
        return full.slice(0, MAX_CELL)
      })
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
  const onGrid = <T extends { day: Day; start: number; end: number }>(x: T, what: string): T => {
    const g = toGrid(x.start, x.end)
    if (!g) return x
    warnings.push(`${dayName(x.day)}, ${what}: ${span(x.start, x.end)} nu se aliniază la pași de 30 de minute; s-a extins la ${span(g.start, g.end)}.`)
    return { ...x, ...g }
  }

  const therapists = rows(SHEETS.therapists).flatMap(({ v: [id, name, contract, specialty, room], warn }) => {
    if (!id) return warn('lipsește ID-ul'), []
    if (contract !== '6' && contract !== '8') return warn(`norma „${contract}” trebuie să fie 6 sau 8`), []
    return [{ id, name, contractHours: +contract as ContractHours, specialty, room }]
  })

  /** An hours cell ("7,5") as minutes in 30-minute steps up to `max` hours; empty or invalid (with a warning) is none. */
  const hoursCell = (value: string, max: number, what: string) => {
    const minutes = Number(value.replace(',', '.')) * 60
    const ok = Number.isInteger(minutes) && minutes > 0 && minutes % STEP === 0 && minutes <= max * 60
    if (value && !ok) warnings.push(`${SHEETS.children}: ${what} „${value}” nu este valid și a fost ignorat.`)
    return value && ok ? minutes : undefined
  }

  const children = rows(SHEETS.children).flatMap(({ v: [id, initials, avail, target, dailyMax, maxBlock], warn }) => {
    if (!id) return warn('lipsește ID-ul'), []
    const availability: TimeWindow[] = []
    for (const part of avail.split(';').map((p) => p.trim()).filter(Boolean)) {
      const m = part.match(/^(\S+)\s+([\d.:]+)\s*-\s*([\d.:]+)$/)
      const w = m && { day: day(m[1]), start: time(m[2]), end: time(m[3]) }
      if (!w || w.day === null || w.start === null || w.end === null) return warn(`disponibilitatea „${part}” nu a fost recunoscută`), []
      availability.push(w as TimeWindow)
    }
    // Files exported before weekly targets, daily maximums or block maximums have no such column: none.
    const weeklyMinutes = hoursCell(target, 50, `numărul de ore pe săptămână al copilului ${initials}`)
    const dailyMaxMinutes = hoursCell(dailyMax, (DAY_END - DAY_START) / 60, `maximul de ore pe zi al copilului ${initials}`)
    const maxBlockMinutes = hoursCell(maxBlock, (DAY_END - DAY_START) / 60, `cel mai lung bloc de terapie al copilului ${initials}`)
    return [{
      id,
      initials,
      availability,
      ...(weeklyMinutes && { weeklyMinutes }),
      ...(dailyMaxMinutes && { dailyMaxMinutes }),
      ...(maxBlockMinutes && { maxBlockMinutes }),
    }]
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
    return [onGrid(b as Block, `blocajul ${therapistId}`)]
  })

  const sessions = (name: string) =>
    rows(name).flatMap(({ v: [id, d, s, e, therapistId, childIds, note, pinned], warn }): Session[] => {
      const x: Session = { id, day: day(d) as Day, start: time(s) as number, end: time(e) as number, therapistId, childIds: ids(childIds) }
      if (!id || !therapistId || x.day === null || x.start === null || x.end === null || x.childIds.length === 0) {
        return warn('ID, zi, oră, terapeut sau copii invalide'), []
      }
      if (note) x.note = note
      if (norm(pinned).toLowerCase() === 'da') x.pinned = true
      return [onGrid(x, `ședința ${id}`)]
    })

  const week = { sessions: sessions(SHEETS.sessions), ...(wb.getWorksheet(SHEETS.unplaced) ? { unplaced: sessions(SHEETS.unplaced) } : {}) }
  // Exports made before child absences existed have no such sheet: that is not a missing sheet.
  const childAbsences = wb.getWorksheet(SHEETS.childAbsences)
    ? rows(SHEETS.childAbsences).flatMap(({ v: [childId, d], warn }): ChildAbsence[] => {
        const a = { childId, day: day(d) }
        return childId && a.day !== null ? [a as ChildAbsence] : (warn('copil sau zi invalidă'), [])
      })
    : undefined
  // Older exports may carry flexible pauses, which no longer exist: pauses are drawn on the grid as blocks.
  const flexible = wb.getWorksheet(SHEETS.pauses) ? rows(SHEETS.pauses).length : 0
  if (flexible) warnings.push(`Foaia „${SHEETS.pauses}” are ${flexible === 1 ? 'o pauză fără oră, care a fost ignorată' : `${flexible} pauze fără oră, care au fost ignorate`}. Dacă este nevoie, desenați pauzele pe orar.`)
  return { data: { therapists, children, compat, groups, blocks, ...(childAbsences && { childAbsences }) }, week, warnings }
}

/**
 * Our own export whose "Orar" sheet was edited: sessions and blocks come from `orar` (the AAT read of
 * that sheet), everything else from the data sheets in `full`. Therapists are matched by name and
 * children by initials; unknown ones are added with the Orar defaults, and pairs seen only in the
 * Orar sheet become compatibilities, each with a warning. Session ids are reused where they still match.
 */
export function mergeOrar(full: ImportResult, orar: ImportResult): ImportResult {
  const warnings = orar.warnings.filter((w) => !AAT_NOTES.includes(w))
  const { therapists, children, compat } = structuredClone(full.data)

  /** Maps each Orar item to an unused data item with the same key, adding unknown ones under a fresh id. */
  const link = <T extends { id: string }>(items: T[], seen: T[], key: (x: T) => string, warn: (x: T) => string) => {
    const ids = new Map<string, string>()
    const taken = new Set(items.map((x) => x.id))
    const used = new Set<string>()
    for (const x of seen) {
      let id = items.find((y) => !used.has(y.id) && key(y) === key(x))?.id
      if (!id) {
        id = uniqueId(x.id, taken, 'x')
        items.push({ ...x, id })
        warnings.push(warn(x))
      }
      used.add(id)
      ids.set(x.id, id)
    }
    return ids
  }
  const tIds = link(therapists, orar.data.therapists, (t) => t.name, (t) =>
    `Terapeutul „${t.name}” din foaia Orar nu apare în foaia Terapeuți; a fost adăugat cu norma de ${t.contractHours} ore.`)
  const cIds = link(children, orar.data.children, (c) => c.initials, (c) =>
    `Copilul „${c.initials}” din foaia Orar nu apare în foaia Copii; a fost adăugat cu disponibilitate luni–vineri, 08:00–18:30.`)

  const tName = new Map(therapists.map((t) => [t.id, t.name]))
  const cName = new Map(children.map((c) => [c.id, c.initials]))
  const sessions: Session[] = orar.week.sessions.map((s) => ({
    ...s,
    therapistId: tIds.get(s.therapistId)!,
    childIds: s.childIds.map((c) => cIds.get(c)!),
  }))
  for (const s of sessions) {
    for (const childId of s.childIds) {
      if (compat.some((p) => p.childId === childId && p.therapistId === s.therapistId)) continue
      compat.push({ childId, therapistId: s.therapistId })
      warnings.push(`Compatibilitatea ${cName.get(childId)} – ${tName.get(s.therapistId)} a fost adăugată din ședințele din foaia Orar; verificați-o.`)
    }
  }

  // Keep the data-sheet id of an unchanged session, else of one with the same therapist and children (a moved one).
  // An unplaced session typed into the sheet is placed now, so it leaves the unplaced list below.
  const pool = [...full.week.sessions, ...(full.week.unplaced ?? [])]
  const reused: (string | undefined)[] = []
  const matched = new Set<Session>()
  for (const key of [
    (s: Session) => JSON.stringify([s.therapistId, s.childIds, s.day, s.start, s.end]),
    (s: Session) => JSON.stringify([s.therapistId, s.childIds]),
  ]) {
    sessions.forEach((s, i) => {
      const j = reused[i] ? -1 : pool.findIndex((p) => key(p) === key(s))
      if (j < 0) return
      const [hit] = pool.splice(j, 1)
      matched.add(hit)
      reused[i] = hit.id
    })
  }
  const taken = new Set([...reused, ...(full.week.unplaced ?? []).map((s) => s.id)].filter((id): id is string => !!id))
  sessions.forEach((s, i) => (s.id = reused[i] ?? uniqueId(s.id, taken, 's')))
  // The Orar sheet cannot carry a pin; a session that kept its data-sheet id keeps that session's pin.
  const pinnedIds = new Set(full.week.sessions.filter((s) => s.pinned).map((s) => s.id))
  sessions.forEach((s) => pinnedIds.has(s.id) && (s.pinned = true))

  // A therapist missing from the Orar sheet keeps the blocks of the data sheet.
  const shown = new Set(tIds.values())
  const blocks = [
    ...full.data.blocks.filter((b) => !shown.has(b.therapistId)),
    ...orar.data.blocks.map((b) => ({ ...b, therapistId: tIds.get(b.therapistId)! })),
  ]

  const unplaced = full.week.unplaced && { unplaced: full.week.unplaced.filter((s) => !matched.has(s)) }
  return { data: { ...full.data, therapists, children, compat, blocks }, week: { ...full.week, sessions, ...unplaced }, warnings }
}
