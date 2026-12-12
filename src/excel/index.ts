import ExcelJS from 'exceljs'
import type { PlannerData, Week } from '../model/types'
import { importAat } from './aat'
import { buildChildTimetablesCsv, personTimetable, writeChildTimetables, writeTimetableSheet, writeWorkbook } from './export'
import type { Person } from './export'
import { importOwn, isOwnExport } from './own'
import { shapeError } from './shape'

export { personTimetable } from './export'
export type { Person, Timetable } from './export'
export { mergeOrar } from './own'

export interface ImportResult {
  data: PlannerData
  week: Week
  /** Romanian messages about anything ambiguous or skipped. */
  warnings: string[]
}

/**
 * Reads our own export (data sheets, lossless) or the original AAT layout ("Demo 10 copii" style).
 * `sheetName` picks the AAT sheet to read; by default "Demo 10 copii", else the first sheet that looks like one.
 */
export async function importXlsx(file: Blob | ArrayBuffer, sheetName?: string): Promise<ImportResult> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(file instanceof ArrayBuffer ? file : await file.arrayBuffer())
  } catch {
    throw new Error('Fișierul nu a putut fi citit. Alegeți un fișier Excel (.xlsx).')
  }
  const result = !sheetName && isOwnExport(wb) ? importOwn(wb) : importAat(wb, sheetName)
  // The readers build typed values, but a crafted file must never reach the app state half-formed.
  const err = shapeError(result.data, result.week)
  if (err) throw new Error(`Fișierul nu a putut fi importat: ${err}`)
  return result
}

/** Writes an "Orar" sheet in the AAT layout plus data sheets for a lossless round trip. */
export async function exportXlsx(data: PlannerData, week: Week): Promise<Blob> {
  const wb = new ExcelJS.Workbook()
  writeWorkbook(wb, data, week)
  return toBlob(wb)
}

/** Writes one sheet per child with that child's sessions; export only, not read back by importXlsx. */
export async function exportChildTimetables(data: PlannerData, week: Week): Promise<Blob> {
  const wb = new ExcelJS.Workbook()
  writeChildTimetables(wb, data, week)
  return toBlob(wb)
}

/** One child's or therapist's timetable, to send to that person alone. */
export async function exportPersonTimetable(data: PlannerData, week: Week, who: Person): Promise<Blob> {
  const wb = new ExcelJS.Workbook()
  writeTimetableSheet(wb, 'Orar', personTimetable(data, week, who))
  return toBlob(wb)
}

async function toBlob(wb: ExcelJS.Workbook): Promise<Blob> {
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** Builds the CSV export for individual timetables. */
export async function exportChildTimetablesCsv(data: PlannerData, week: Week): Promise<string> {
  return buildChildTimetablesCsv(data, week)
}
