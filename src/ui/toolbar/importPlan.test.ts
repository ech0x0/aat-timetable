/// <reference types="node" />
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { exportXlsx } from '../../excel'
import { demoData, demoWeek, hm } from '../../model'
import { setBlocked, toggleAbsent } from '../../state'
import { planImport } from './importPlan'

const toBuf = (b: Buffer | Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer

describe('planImport', () => {
  it('asks for the sheet of a multi-sheet AAT workbook, defaulting to "Demo 10 copii"', async () => {
    const plan = await planImport(toBuf(readFileSync(new URL('../../../docs/Date Demo Hackaton AAT.xlsx', import.meta.url))))
    expect(plan).toMatchObject({ kind: 'pickSheet', defaultSheet: 'Demo 10 copii' })
  })

  it('takes our own export as is, and offers a choice once its Orar sheet was edited', async () => {
    // Adjacent single-slot blocks and an absence must not look like an edit.
    const adjacent = setBlocked(setBlocked(demoData, 'aa', 0, hm(9), hm(9, 30), true), 'aa', 0, hm(9, 30), hm(10), true)
    expect(adjacent.blocks.length).toBe(demoData.blocks.length + 2)
    const data = toggleAbsent(adjacent, 'l', 1)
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

  it('takes sessions and blocks from an edited Orar sheet and everything else from the data sheets', async () => {
    const data = {
      ...setBlocked(demoData, 'aa', 0, hm(9), hm(9, 30), true),
      children: demoData.children.map((c) => (c.id === 'as' ? { ...c, availability: [{ day: 0 as const, start: hm(14), end: hm(18, 30) }] } : c)),
    }
    const week = { sessions: demoWeek.sessions, unplaced: [demoWeek.sessions[3]] }
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(data, week)).arrayBuffer())
    // Move A.A.'s Luni D.B. session (under the red 9.00 slot) to 10-11 and add a child the data sheets do not know.
    let edited = 0
    wb.getWorksheet('Orar')!.eachRow((row) =>
      row.eachCell((cell) => {
        if (typeof cell.value !== 'string' || !cell.value.split('\n').includes('9.00-10.00 D.B.')) return
        cell.value = cell.value.replace('9.00-10.00 D.B.', '10.00-11.00 D.B.\n11.00-12.00 X.Y.')
        edited++
      }),
    )
    expect(edited).toBe(1)

    const plan = await planImport(toBuf(new Uint8Array(await wb.xlsx.writeBuffer())))
    if (plan.kind !== 'ownEdited') throw new Error(plan.kind)
    const { data: got, week: gotWeek, warnings } = plan.orar
    const byId = <T extends { id: string }>(s: T[]) => [...s].sort((a, b) => a.id.localeCompare(b.id))
    expect(byId(gotWeek.sessions)).toEqual(
      byId([
        ...demoWeek.sessions.map((s) => (s.id === 'aa-0-540' ? { ...s, start: hm(10), end: hm(11) } : s)),
        { id: 'aa-0-660', day: 0 as const, start: hm(11), end: hm(12), therapistId: 'aa', childIds: ['xy'] },
      ]),
    )
    expect(gotWeek.unplaced).toEqual(week.unplaced)
    expect(got.therapists).toEqual(data.therapists)
    expect(got.children).toEqual([...data.children, { id: 'xy', initials: 'X.Y.', availability: [0, 1, 2, 3, 4].map((day) => ({ day, start: hm(8), end: hm(18, 30) })) }])
    expect(got.compat).toEqual([...data.compat, { childId: 'xy', therapistId: 'aa' }])
    expect(got.groups).toEqual(data.groups)
    expect(new Set(got.blocks.map((b) => JSON.stringify(b)))).toEqual(new Set(data.blocks.map((b) => JSON.stringify(b))))
    expect(warnings).toHaveLength(2)
  })
})
