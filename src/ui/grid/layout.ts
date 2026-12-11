import { DAY_END, DAY_START, STEP } from '../../model'
import type { Block, Day, PlannerData, Session, Week } from '../../model'

export const ROWS = (DAY_END - DAY_START) / STEP // 21 rows: 08:00 to 18:00 starts

export type Cell =
  | { row: number; span: number; kind: 'empty' }
  | { row: number; span: number; kind: 'session'; session: Session }
  | { row: number; span: number; kind: Block['kind'] }

/**
 * Cells of one therapist's day column, top to bottom. Each cell starts at a row and spans
 * whole 30-minute rows; covered rows get no cell (they sit under a rowspan).
 * shortcut: an item that overlaps one above it only shows its remainder; conflicts are M2's to mark.
 */
export function dayColumn(therapistId: string, day: Day, week: Week, data: PlannerData): Cell[] {
  const blocks = data.blocks.filter((b) => b.therapistId === therapistId && b.day === day)
  if (blocks.some((b) => b.kind === 'absent')) return [{ row: 0, span: ROWS, kind: 'absent' }]

  const sessions = week.sessions.filter((s) => s.therapistId === therapistId && s.day === day)
  const cells: Cell[] = []
  let t = DAY_START
  while (t < DAY_END) {
    const row = (t - DAY_START) / STEP
    // Sessions win over blocks so a misplaced session is never hidden.
    const session = sessions.find((s) => s.start <= t && t < s.end)
    const block = session ? undefined : blocks.find((b) => b.start <= t && t < b.end)
    const end = Math.min(session?.end ?? block?.end ?? t + STEP, DAY_END)
    const span = (end - t) / STEP
    if (session) cells.push({ row, span, kind: 'session', session })
    else if (block) cells.push({ row, span, kind: block.kind })
    else cells.push({ row, span: 1, kind: 'empty' })
    t = end
  }
  return cells
}

/** "9.00" style, as written in the sheet. */
export const sheetTime = (m: number) => `${Math.floor(m / 60)}.${String(m % 60).padStart(2, '0')}`

/** Minutes as hours with a decimal comma: 90 -> "1,5". */
export const hours = (m: number) => String(m / 60).replace('.', ',')
