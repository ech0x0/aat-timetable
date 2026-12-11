import ExcelJS from 'exceljs'
import { exportXlsx, importXlsx, mergeOrar } from '../../excel'
import type { ImportResult } from '../../excel'

/** What the import dialog must ask before the workbook can replace the current state. */
export type ImportPlan =
  | { kind: 'ready'; result: ImportResult }
  /**
   * Our own export whose "Orar" sheet no longer matches its data sheets. `orar` takes sessions and
   * blocks from the Orar sheet and everything else from the data sheets.
   */
  | { kind: 'ownEdited'; full: ImportResult; orar: ImportResult }
  /** An AAT-layout workbook with several sheets. */
  | { kind: 'pickSheet'; buf: ArrayBuffer; sheets: string[]; defaultSheet: string }

export const DEFAULT_SHEET = 'Demo 10 copii'

/** What the Orar sheet says, as the AAT reader sees it. */
const orarView = ({ data, week }: ImportResult) => JSON.stringify([data.therapists, data.blocks, week.sessions])

/** Reads the Orar sheet of a workbook buffer, or null if it no longer parses as a timetable. */
const readOrar = (buf: ArrayBuffer) => importXlsx(buf, 'Orar').catch(() => null)

export async function planImport(buf: ArrayBuffer): Promise<ImportPlan> {
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf)
  } catch {
    throw new Error('Fișierul nu a putut fi citit. Alegeți un fișier Excel (.xlsx).')
  }
  const sheets = wb.worksheets.map((w) => w.name)

  if (sheets.includes('Ședințe')) {
    const full = await importXlsx(buf)
    if (!sheets.includes('Orar')) return { kind: 'ready', result: full }
    const orar = await readOrar(buf)
    // Read order and generated ids differ from the data sheets, so compare the Orar sheet with a
    // fresh Orar written from the data sheets rather than with the data itself.
    const fresh = await readOrar(await (await exportXlsx(full.data, full.week)).arrayBuffer())
    const edited = orar && (!fresh || orarView(orar) !== orarView(fresh))
    return edited ? { kind: 'ownEdited', full, orar: mergeOrar(full, orar) } : { kind: 'ready', result: full }
  }
  if (sheets.length > 1) {
    return { kind: 'pickSheet', buf, sheets, defaultSheet: sheets.includes(DEFAULT_SHEET) ? DEFAULT_SHEET : sheets[0] }
  }
  return { kind: 'ready', result: await importXlsx(buf) }
}
