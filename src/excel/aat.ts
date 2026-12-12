// Reader for the original AAT layout ("Demo 10 copii" style): therapist blocks under a green
// =SUM totals row, the name/contract/room in column A, and a (hours, session) column pair per day.
import type ExcelJS from 'exceljs'
import { DAY_END, DAY_START, DAYS, PAUSE_MINUTES, STEP } from '../model/constants'
import type { Block, Child, Compat, ContractHours, Day, Pause, Session, Therapist } from '../model/types'
import type { ImportResult } from './index'
import { DAY_KEYS, FILL, dayName, fillOf, isRed, norm, parseTime, slug, span, text, toGrid, uniqueId } from './util'

export const AAT_SHEET = 'Demo 10 copii'

/** General notes on what the AAT layout cannot carry; they do not apply when data sheets fill the gaps. */
export const AAT_NOTES = [
  'Compatibilitățile au fost deduse din perechile copil–terapeut din orar; verificați-le.',
  'Disponibilitatea copiilor nu apare în orar; s-a presupus luni–vineri, 08:00–18:30.',
  'Grupurile permise și interzise nu apar în orar; adăugați-le din editor.',
]

const SESSION_LINE = /^(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})\s*(.*)$/
const BLOCK_LABEL = /^\d{1,2}[.:]\d{2}\s*-\s*\d{1,2}[.:]\d{2}\s*(blocaj|absent)$/i
const RANGE =/(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})/
// One or more children: "A.C.", "D.P.V.", "A.C. + A.S.".
const INITIALS = /^((?:\p{Lu}\.)+(?:\s*[+,/&]\s*(?:\p{Lu}\.)+)*)(.*)$/u
// Longer cell text is cut before parsing, so a crafted cell cannot make the regexes slow.
export const MAX_CELL = 500
// A pause only counts when the sessions around it leave a gap that looks like one break.
const MAX_PAUSE = 60

interface Header {
  row: number
  /** Session column per day; the hours column is the one before it. */
  cols: number[]
}

function findHeader(ws: ExcelJS.Worksheet): Header | null {
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
    const row = ws.getRow(r)
    const cols = DAY_KEYS.map((key) => {
      let col = -1
      row.eachCell((cell, c) => {
        if (col < 0 && norm(text(cell)).toUpperCase() === key) col = c
      })
      return col
    })
    if (cols.every((c) => c > 1)) return { row: r, cols }
  }
  return null
}

const isTotalsRow = (ws: ExcelJS.Worksheet, r: number) => {
  const a = ws.getCell(r, 1)
  return /SUM\(/i.test(String(a.formula ?? '')) || fillOf(a) === FILL.totals
}

export function importAat(wb: ExcelJS.Workbook, sheetName?: string): ImportResult {
  const names = sheetName ? [sheetName] : [AAT_SHEET, ...wb.worksheets.map((w) => w.name)]
  let ws: ExcelJS.Worksheet | undefined
  let header: Header | null = null
  for (const n of names) {
    const w = wb.getWorksheet(n)
    header = w ? findHeader(w) : null
    if (header) {
      ws = w
      break
    }
  }
  if (!ws || !header) {
    throw new Error(
      sheetName
        ? `Foaia „${sheetName}” nu are formatul de orar AAT (lipsește rândul cu zilele LUNI–VINERI).`
        : 'Fișierul nu conține un orar recunoscut (format AAT sau export Orar AAT).',
    )
  }

  const warnings: string[] = []
  const therapists: Therapist[] = []
  const sessions: Session[] = []
  const blocks: Block[] = []
  const flexible: Pause[] = []
  const childByInitials = new Map<string, Child>()
  const groupKeys = new Map<string, string[]>()
  const therapistIds = new Set<string>()
  const childIds = new Set<string>()
  const sessionIds = new Set<string>()

  const totals: number[] = []
  for (let r = header.row + 1; r <= ws.rowCount; r++) if (isTotalsRow(ws, r)) totals.push(r)
  if (totals.length === 0) warnings.push('Nu s-a găsit niciun rând verde de totaluri; niciun terapeut nu a fost citit.')

  totals.forEach((top, i) => {
    // The hours-column formula "=SUM(B3:B11)" names the block's last row; the next block bounds it too.
    const sumEnd = String(ws.getCell(top, header.cols[0] - 1).formula ?? '').match(/:\s*\$?[A-Z]+\$?(\d+)/)
    const last = Math.min(sumEnd ? +sumEnd[1] : Infinity, totals[i + 1] ? totals[i + 1] - 1 : ws.rowCount)
    const rows: number[] = []
    for (let r = top + 1; r <= last; r++) rows.push(r)

    const t = readTherapist(ws, rows, i, warnings)
    t.id = uniqueId(slug(t.name), therapistIds, `t${i + 1}`)
    therapists.push(t)
    const where = (day: Day) => `${t.name} – ${dayName(day)}`
    const secretariat = /secretariat/i.test(t.specialty)

    DAYS.forEach((day, d) => {
      const col = header.cols[d]
      const here: { row: number; s: Session }[] = []
      const pauses: number[] = []
      const red: { row: number; explicit: boolean }[] = []
      const linesOf = (r: number) => text(ws.getCell(r, col)).slice(0, MAX_CELL).split('\n').map((l) => l.trim()).filter(Boolean)
      // Our export labels each block ("9.00-10.00 Blocaj", "8.00-18.30 Absent"), so sessions written in
      // red cells of such a day are real sessions under a block. In an original sheet without labels, a
      // session written in red was cancelled and only blocks its interval.
      const labelled = rows.some((r) => isRed(fillOf(ws.getCell(r, col))) && linesOf(r).some((l) => BLOCK_LABEL.test(l)))

      for (const r of rows) {
        const isRedCell = isRed(fillOf(ws.getCell(r, col)))
        let explicit = false
        const lines = linesOf(r)
        if (text(ws.getCell(r, col)).length > MAX_CELL) {
          warnings.push(`${where(day)}: celula are peste ${MAX_CELL} de caractere; s-a citit doar începutul.`)
        }
        for (const line of lines) {
          const m = line.match(SESSION_LINE)
          const start = m && parseTime(m[1], m[2])
          const end = m && parseTime(m[3], m[4])
          if (!m || start === null || end === null || end <= start) {
            if (isRedCell) continue
            if (/^pauz/i.test(line)) pauses.push(r)
            else warnings.push(`${where(day)}: textul „${line}” nu a fost recunoscut și a fost ignorat.`)
            continue
          }
          const rest = m[5].trim()
          if (/^pauz/i.test(rest)) {
            blocks.push({ therapistId: t.id, day, start, end, kind: 'pauză' })
            continue
          }
          const absent = /absent/i.test(rest)
          if (isRedCell && (!labelled || !rest || absent || /^blocaj$/i.test(rest))) {
            blocks.push({ therapistId: t.id, day, start, end, kind: absent ? 'absent' : 'roșu' })
            explicit = true
            if (rest && !absent && !/^blocaj$/i.test(rest)) {
              warnings.push(`${where(day)}: „${line}” este într-o celulă roșie; intervalul rămâne blocat și ședința nu a fost importată.`)
            }
            continue
          }
          const who = rest.replace(/\([^)]*\)/g, ' ').trim().match(INITIALS)
          if (!who) {
            // E.g. "8.00-9.00 Admin voluntari": not therapy, and secretariat time is not free time.
            blocks.push({ therapistId: t.id, day, start, end, kind: 'roșu' })
            warnings.push(`${where(day)}: „${line}” nu conține inițialele unui copil; intervalul a fost importat ca blocaj.`)
            continue
          }
          const initials = who[1].split(/\s*[+,/&]\s*/)
          const leftover = who[2].trim()
          const note = [...rest.matchAll(/\(([^)]*)\)/g)].map((p) => p[1].trim()).concat(leftover).filter(Boolean).join(' ')
          if (leftover) warnings.push(`${where(day)}: „${line}” are text neclar după inițiale („${leftover}”); a fost păstrat ca notă.`)
          const grid = toGrid(start, end)
          if (grid) warnings.push(`${where(day)}: „${line}” nu se aliniază la pași de 30 de minute; s-a extins la ${span(grid.start, grid.end)}.`)
          const hours = ws.getCell(r, col - 1).value
          if (lines.length === 1 && typeof hours === 'number' && Math.round(hours * 60) !== end - start) {
            warnings.push(`${where(day)}: „${line}” are ${hours} ore în coloana de ore, diferit de intervalul scris; s-a folosit intervalul.`)
          }
          const ids = initials.map((ini) => {
            let c = childByInitials.get(ini)
            if (!c) {
              c = { id: uniqueId(slug(ini), childIds, 'copil'), initials: ini, availability: [] }
              childByInitials.set(ini, c)
            }
            return c.id
          })
          if (ids.length > 1) groupKeys.set([...ids].sort().join('|'), ids)
          const s: Session = {
            id: uniqueId(`${t.id}-${day}-${start}`, sessionIds, ''),
            day,
            ...(grid ?? { start, end }),
            therapistId: t.id,
            childIds: ids,
          }
          if (note) s.note = note
          sessions.push(s)
          here.push({ row: r, s })
        }
        if (isRedCell) red.push({ row: r, explicit })
      }

      const before = (row: number) => here.filter((h) => h.row < row).at(-1)?.s
      const after = (row: number) => here.find((h) => h.row > row)?.s

      // The shift window written in the totals row ("10.00-16.00", "până la 17.00") blocks the rest of the day.
      const win = readWindow(text(ws.getCell(top, col)))
      if (win === 'bad') warnings.push(`${where(day)}: intervalul „${text(ws.getCell(top, col))}” din rândul verde nu a fost recunoscut.`)
      else if (win) {
        if (win.from > DAY_START) blocks.push({ therapistId: t.id, day, start: DAY_START, end: win.from, kind: 'roșu' })
        if (win.to < DAY_END) blocks.push({ therapistId: t.id, day, start: win.to, end: DAY_END, kind: 'roșu' })
      }

      // Red cells without a time: the window covers them; otherwise infer from the neighbouring sessions.
      for (const run of runs(red)) {
        if (win || run.some((x) => x.explicit)) continue
        const start = before(run[0].row)?.end ?? DAY_START
        const end = after(run.at(-1)!.row)?.start ?? DAY_END
        if (start < end) {
          blocks.push({ therapistId: t.id, day, start, end, kind: 'roșu' })
          warnings.push(`${where(day)}: celule roșii fără oră; s-a dedus blocajul ${span(start, end)}.`)
        } else {
          warnings.push(`${where(day)}: celule roșii fără oră care nu pot fi deduse; au fost ignorate.`)
        }
      }

      for (const row of pauses) {
        const prev = before(row)
        const next = after(row)
        const gap = prev && next ? next.start - prev.end : 0
        if (prev && next && gap > 0 && gap <= MAX_PAUSE) {
          blocks.push({ therapistId: t.id, day, start: prev.end, end: next.start, kind: 'pauză' })
        } else if (!flexible.some((p) => p.therapistId === t.id && p.day === day)) {
          // No time to infer: the generator picks one, like a pause added by hand.
          flexible.push({ therapistId: t.id, day, minutes: PAUSE_MINUTES })
          warnings.push(`${where(day)}: „pauză” fără oră; a devenit o pauză de ${PAUSE_MINUTES} de minute căreia Generează îi alege ora, între 11:00 și 15:00.`)
        }
      }

      // The brief: secretariat time is not free time. Block what the sessions leave; the coordinator unblocks
      // the slots where they may cover for someone.
      if (secretariat) {
        const busy = [...here.map((h) => h.s), ...blocks.filter((b) => b.therapistId === t.id && b.day === day)]
        let from: number | null = null
        for (let m = DAY_START; m <= DAY_END; m += STEP) {
          const free = m < DAY_END && !busy.some((b) => b.start < m + STEP && m < b.end)
          if (free && from === null) from = m
          if (!free && from !== null) {
            blocks.push({ therapistId: t.id, day, start: from, end: m, kind: 'roșu' })
            from = null
          }
        }
      }
    })
    if (secretariat) warnings.push(`${t.name}: secretariat; timpul fără ședințe a fost marcat blocat, fiindcă nu este timp liber. Deblocați intervalele în care poate face înlocuiri.`)
  })

  // Notes written beside the day columns (e.g. a group listed in column N of "Orar general") are not read:
  // say so, per column, so the coordinator can add them by hand.
  const lastCol = Math.max(...header.cols)
  const aside = new Map<number, { rows: number[]; texts: string[] }>()
  for (let r = header.row + 1; r <= ws.rowCount; r++)
    ws.getRow(r).eachCell((cell, c) => {
      const v = text(cell).slice(0, MAX_CELL).trim()
      if (c <= lastCol || !v) return
      const a = aside.get(c) ?? { rows: [], texts: [] }
      a.rows.push(r)
      a.texts.push(v)
      aside.set(c, a)
    })
  for (const [c, a] of aside) {
    const where = a.rows.length > 1 ? `rândurile ${a.rows[0]}–${a.rows.at(-1)}` : `rândul ${a.rows[0]}`
    warnings.push(`Textul din coloana ${ws.getColumn(c).letter}, ${where} („${a.texts.join(' · ').slice(0, 200)}”), este în afara coloanelor zilelor și nu a fost citit; dacă descrie ședințe, adăugați-le din orar.`)
  }

  const children = [...childByInitials.values()].sort((a, b) => a.initials.localeCompare(b.initials, 'ro'))
  for (const c of children) c.availability = DAYS.map((day) => ({ day, start: DAY_START, end: DAY_END }))
  const pairs = new Set(sessions.flatMap((s) => s.childIds.map((c) => `${s.therapistId}|${c}`)))
  const compat: Compat[] = therapists.flatMap((t) =>
    children.filter((c) => pairs.has(`${t.id}|${c.id}`)).map((c) => ({ childId: c.id, therapistId: t.id })),
  )

  warnings.push(...AAT_NOTES)

  return {
    // A red time off the 30-minute rows is widened onto them, like the sessions.
    data: { therapists, children, compat, groups: { allowed: [...groupKeys.values()], forbidden: [] }, blocks: blocks.map((b) => ({ ...b, ...toGrid(b.start, b.end) })), pauses: flexible },
    week: { sessions },
    warnings,
  }
}

function readTherapist(ws: ExcelJS.Worksheet, rows: number[], i: number, warnings: string[]): Therapist {
  const t: Therapist = { id: '', name: '', contractHours: 8, specialty: '', room: '' }
  let contract = false
  for (const r of rows) {
    const full = text(ws.getCell(r, 1))
    if (!full) continue
    if (full.length > MAX_CELL) warnings.push(`Rândul ${r}, coloana cu numele: celula are peste ${MAX_CELL} de caractere; s-a citit doar începutul.`)
    const v = full.slice(0, MAX_CELL)
    if (/^sala\b/i.test(v)) {
      t.room = v.replace(/[()]/g, '').replace(/\s+/g, ' ').trim().replace(/^sala$/i, '')
      continue
    }
    const m = v.match(/^(.*?)\s*\((\d+)\)\s*$/)
    const [name, ...spec] = (m ? m[1] : v).split(/\s+[–—-]\s+/)
    t.name = name.trim()
    t.specialty = spec.join(' – ').trim()
    if (m && (m[2] === '6' || m[2] === '8')) {
      t.contractHours = +m[2] as ContractHours
      contract = true
    }
  }
  if (!t.name) {
    t.name = `Terapeut ${i + 1}`
    warnings.push(`Blocul ${i + 1} nu are numele terapeutului; s-a folosit „${t.name}”.`)
  }
  if (!contract) warnings.push(`${t.name}: norma (6 sau 8) lipsește din coloana cu numele; s-a presupus 8 ore.`)
  return t
}

function readWindow(v: string): { from: number; to: number } | null | 'bad' {
  if (!v) return null
  const m = v.match(RANGE)
  const from = m && parseTime(m[1], m[2])
  const to = m && parseTime(m[3], m[4])
  if (from !== null && to !== null && from !== undefined && to !== undefined) return { from, to }
  const until = norm(v).match(/pana\s+la\s+(\d{1,2})(?:[.:](\d{2}))?/i)
  const end = until && parseTime(until[1], until[2] ?? '0')
  if (end !== null && end !== undefined) return { from: DAY_START, to: end }
  const since = norm(v).match(/de\s+la\s+(\d{1,2})(?:[.:](\d{2}))?/i)
  const start = since && parseTime(since[1], since[2] ?? '0')
  if (start !== null && start !== undefined) return { from: start, to: DAY_END }
  return 'bad'
}

/** Groups items by consecutive rows. */
function runs<T extends { row: number }>(items: T[]): T[][] {
  const out: T[][] = []
  for (const it of items) {
    const cur = out.at(-1)
    if (cur && cur.at(-1)!.row === it.row - 1) cur.push(it)
    else out.push([it])
  }
  return out
}
