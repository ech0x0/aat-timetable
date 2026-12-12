import type ExcelJS from 'exceljs'
import { DAY_NAMES, STEP, formatTime } from '../model/constants'

/** Fills used by the original workbook (see DESIGN.md). */
export const FILL = {
  dayHead: 'FF9BBB59',
  hours: 'FFFFF2CC',
  totals: 'FF13F192',
  name: 'FFE06666',
  nameAlt: 'FFEA9999',
  block: 'FFFF0000',
} as const

/** Strips diacritics: "Ș." -> "S.", "MARȚI" -> "MARTI". */
export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '')

/** Stable id from a name or initials: "A.A." -> "aa", "Ș." -> "s". */
export const slug = (s: string) => norm(s).replace(/[^A-Za-z0-9]/g, '').toLowerCase()

export function uniqueId(base: string, taken: Set<string>, fallback: string): string {
  let id = base || fallback
  for (let n = 2; taken.has(id); n++) id = `${base || fallback}-${n}`
  taken.add(id)
  return id
}

export const DAY_KEYS = DAY_NAMES.map((d) => norm(d).toUpperCase())

/** AAT cell style time: 540 -> "9.00", 1050 -> "17.30". */
export const aatTime = (m: number) => `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}`

export const dayName = (d: number) => DAY_NAMES[d] ?? String(d)
export const span = (start: number, end: number) => `${formatTime(start)}–${formatTime(end)}`

export function text(cell: ExcelJS.Cell): string {
  try {
    return String(cell.text ?? '').trim()
  } catch {
    return '' // exceljs throws on formula cells saved without a cached result
  }
}

export function fillOf(cell: ExcelJS.Cell): string | undefined {
  const f = cell.fill
  return f?.type === 'pattern' ? f.fgColor?.argb?.toUpperCase() : undefined
}

export function setFill(cell: ExcelJS.Cell, argb: string) {
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } }
}

/** Pure-ish red (FF0000, CC0000...), not the pink of the name column. */
export function isRed(argb: string | undefined): boolean {
  if (!argb || argb.length < 6) return false
  const rgb = argb.slice(-6)
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16))
  return r >= 0xc0 && g <= 0x40 && b <= 0x40
}

/** "9.00" / "09:00" -> minutes, or null. */
export function parseTime(h: string, m: string): number | null {
  const hh = +h
  const mm = +m
  return hh < 24 && mm < 60 ? hh * 60 + mm : null
}

/**
 * The interval widened to the 30-minute rows the timetable is drawn on, or null when it is already on them:
 * a time such as 9:15 would push every later row of the day out of the grid.
 */
export const toGrid = (start: number, end: number) =>
  start % STEP || end % STEP ? { start: Math.floor(start / STEP) * STEP, end: Math.ceil(end / STEP) * STEP } : null
