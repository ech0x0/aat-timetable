/// <reference types="node" />
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { exportXlsx } from '../../excel'
import { demoData, demoWeek, hm } from '../../model'
import { toggleAbsent, toggleSlot } from '../../state'
import { planImport } from './importPlan'

const toBuf = (b: Buffer | Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer

describe('planImport', () => {
  it('asks for the sheet of a multi-sheet AAT workbook, defaulting to "Demo 10 copii"', async () => {
    const plan = await planImport(toBuf(readFileSync(new URL('../../../docs/Date Demo Hackaton AAT.xlsx', import.meta.url))))
    expect(plan).toMatchObject({ kind: 'pickSheet', defaultSheet: 'Demo 10 copii' })
  })

  it('takes our own export as is, and offers a choice once its Orar sheet was edited', async () => {
    // Adjacent single-slot blocks and an absence must not look like an edit.
    const data = toggleAbsent(toggleSlot(toggleSlot(demoData, 'aa', 0, hm(9)), 'aa', 0, hm(9, 30)), 'l', 1)
    const buf = await (await exportXlsx(data, demoWeek)).arrayBuffer()
    expect(await planImport(buf)).toMatchObject({ kind: 'ready', result: { data, week: demoWeek } })

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf)
    let edited = false
    wb.getWorksheet('Orar')!.eachRow((row) =>
      row.eachCell((cell) => {
        if (!edited && typeof cell.value === 'string' && /^\d{1,2}\.\d{2}-/.test(cell.value)) {
          cell.value = cell.value.replace(/^\d{1,2}\.\d{2}/, (t) => (t === '8.00' ? '8.30' : '8.00'))
          edited = true
        }
      }),
    )
    expect(edited).toBe(true)
    const plan = await planImport(toBuf(new Uint8Array(await wb.xlsx.writeBuffer())))
    expect(plan.kind).toBe('ownEdited')
  })
})
