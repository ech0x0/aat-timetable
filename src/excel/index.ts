import type { PlannerData, Week } from '../model/types'

export interface ImportResult {
  data: PlannerData
  week: Week
  warnings: string[]
}

/** Reads the original AAT layout ("Demo 10 copii" style) or our own export. */
export async function importXlsx(_file: File | ArrayBuffer): Promise<ImportResult> {
  // TODO(milestone 4): implement
  throw new Error('importXlsx: not implemented')
}

/** Writes an "Orar" sheet in the AAT layout plus data sheets for a lossless round trip. */
export async function exportXlsx(_data: PlannerData, _week: Week): Promise<Blob> {
  // TODO(milestone 4): implement
  throw new Error('exportXlsx: not implemented')
}
