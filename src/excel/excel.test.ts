/// <reference types="node" />
import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { hm } from '../model/constants'
import { demoData, demoWeek } from '../model/demo'
import type { Block, Compat, PlannerData, Week } from '../model/types'
import { AAT_NOTES } from './aat'
import { exportChildTimetables, exportChildTimetablesCsv, exportPersonTimetable, exportXlsx, importXlsx, mergeOrar, personTimetable } from './index'
import { SHEETS } from './export'
import { shapeError } from './shape'

const docs = () => {
  const buf = readFileSync(new URL('../../docs/Date Demo Hackaton AAT.xlsx', import.meta.url))
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer
}
const sortBlocks = (b: Block[]) => [...b].sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))
const sortCompat = (c: Compat[]) => [...c].sort((x, y) => `${x.therapistId}|${x.childId}`.localeCompare(`${y.therapistId}|${y.childId}`))
const roundTrip = async (data: PlannerData, week: Week) => importXlsx(await (await exportXlsx(data, week)).arrayBuffer())

describe('importXlsx: original AAT layout', () => {
  it('reads "Demo 10 copii" as the demo seed', async () => {
    const { data, week, warnings } = await importXlsx(docs())
    // The sheet writes "14.00-15.30 A.M. (psped)"; the seed drops the note.
    const psped = week.sessions.find((s) => s.note)
    expect(psped).toMatchObject({ id: 's-1-840', note: 'psped' })
    expect(week.sessions.map(({ note: _, ...s }) => s)).toEqual(demoWeek.sessions)
    expect(sortBlocks(data.blocks)).toEqual(sortBlocks(demoData.blocks))
    expect(sortCompat(data.compat)).toEqual(sortCompat(demoData.compat))
    expect(data.therapists).toEqual(demoData.therapists)
    expect(data.children).toEqual(demoData.children)
    // Pauses with no inferable time (A.A. Joi, L. Marți, Ș. Luni/Marți/Vineri) are dropped, each with a warning.
    expect(data).not.toHaveProperty('pauses')
    expect(warnings.filter((w) => w.includes('„pauză” fără oră; a fost ignorată'))).toHaveLength(5)
    expect(warnings.some((w) => w.startsWith('A.A. – Joi: celule roșii fără oră'))).toBe(true)
  })

  it('blocks the free time of the secretariat therapist in "Orar general" (not free time, per the brief)', async () => {
    const { data, week, warnings } = await importXlsx(docs(), 'Orar general')
    const o = data.therapists.find((t) => t.name === 'O.')!
    expect(o.specialty).toMatch(/secretariat/)
    expect(warnings.some((w) => w.startsWith('O.: secretariat'))).toBe(true)
    // The Wednesday group noted in column N, beside the day columns, is reported, not silently dropped.
    expect(warnings).toContainEqual(expect.stringMatching(/^Textul din coloana N, rândurile 79–88 \(„miercuri · 13\.00 - 14\.00 · A\.M\., N\.D\./))
    // Every 30-minute slot of O.'s week is either a session or blocked.
    for (const day of [0, 1, 2, 3, 4] as const)
      for (let m = hm(8); m < hm(18, 30); m += 30) {
        const hit = (x: { day: number; start: number; end: number }) => x.day === day && x.start <= m && m < x.end
        const busy = week.sessions.some((s) => s.therapistId === o.id && hit(s)) || data.blocks.some((b) => b.therapistId === o.id && hit(b))
        expect(busy, `${day} ${m}`).toBe(true)
      }
    // Other therapists keep their free time.
    expect(data.blocks.some((b) => b.therapistId !== o.id && b.day === 0 && b.start === hm(8) && b.end === hm(18, 30))).toBe(false)
  })

  it('rejects a sheet that is not a timetable', async () => {
    await expect(importXlsx(docs(), 'Reguli demo')).rejects.toThrow(/nu are formatul de orar AAT/)
  })
})

describe('exportXlsx', () => {
  it('round-trips weekly hour targets, and reads files without the column as having none', async () => {
    const data = { ...demoData, children: demoData.children.map((c, i) => (i === 0 ? { ...c, weeklyMinutes: 450 } : c)) }
    expect(await roundTrip(data, demoWeek)).toEqual({ data, week: demoWeek, warnings: [] })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(data, demoWeek)).arrayBuffer())
    wb.getWorksheet(SHEETS.children)!.spliceColumns(4, 1)
    expect((await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())).data).toEqual(demoData)
  })

  it('round-trips daily and block maximums and child absences, and reads older files without them', async () => {
    const data: PlannerData = {
      ...demoData,
      children: demoData.children.map((c) => (c.id === 'db' ? { ...c, dailyMaxMinutes: 120, maxBlockMinutes: 60 } : c.id === 'ac' ? { ...c, dailyMaxMinutes: 90, weeklyMinutes: 300 } : c)),
      childAbsences: [{ childId: 'as', day: 2 }, { childId: 'db', day: 4 }],
    }
    expect(await roundTrip(data, demoWeek)).toEqual({ data, week: demoWeek, warnings: [] })
    expect(await roundTrip({ ...demoData, childAbsences: [] }, demoWeek)).toMatchObject({ data: { childAbsences: [] } })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(data, demoWeek)).arrayBuffer())
    wb.getWorksheet(SHEETS.children)!.spliceColumns(5, 2)
    wb.removeWorksheet(wb.getWorksheet(SHEETS.childAbsences)!.id)
    const back = await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())
    expect(back.warnings).toEqual([])
    expect(back.data.children.find((c) => c.id === 'ac')).toEqual({ ...demoData.children.find((c) => c.id === 'ac'), weeklyMinutes: 300 })
    expect(back.data.children.every((c) => !('dailyMaxMinutes' in c) && !('maxBlockMinutes' in c))).toBe(true)
    expect(back.data).not.toHaveProperty('childAbsences')
  })

  it('drops the flexible pauses of an older own export, with a warning', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, demoWeek)).arrayBuffer())
    const ws = wb.addWorksheet(SHEETS.pauses)
    ws.addRow(['ID terapeut', 'Zi', 'Minute'])
    ws.addRow(['l', 'Marți', 30])
    ws.addRow(['s', 'Luni', 30])
    const back = await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())
    expect(back.data).toEqual(demoData)
    expect(back.warnings).toEqual(['Foaia „Pauze” are 2 pauze fără oră, care au fost ignorate. Dacă este nevoie, desenați pauzele pe orar.'])
  })

  it('round-trips the demo state', async () => {
    const back = await roundTrip(demoData, demoWeek)
    expect(back).toEqual({ data: demoData, week: demoWeek, warnings: [] })
  })

  it('round-trips groups, notes, absences, availability and unplaced sessions', async () => {
    const data: PlannerData = {
      ...demoData,
      children: demoData.children.map((c) => (c.id === 'as' ? { ...c, availability: [{ day: 0, start: hm(14), end: hm(18, 30) }] } : c)),
      blocks: [...demoData.blocks, { therapistId: 'l', day: 1, start: hm(8), end: hm(18, 30), kind: 'absent' }],
    }
    const week: Week = {
      sessions: [...demoWeek.sessions, { id: 'g1', day: 2, start: hm(16), end: hm(17), therapistId: 'aa', childIds: ['ac', 'as'], note: 'grup' }],
      unplaced: [demoWeek.sessions[3]],
    }
    expect(await roundTrip(data, week)).toEqual({ data, week, warnings: [] })
    expect(await roundTrip(data, { ...week, unplaced: [] })).toMatchObject({ week: { unplaced: [] } })
  })

  it('round-trips pinned sessions', async () => {
    const week = { sessions: demoWeek.sessions.map((s, i) => (i === 0 ? { ...s, pinned: true as const } : s)) }
    const back = await roundTrip(demoData, week)
    expect(back.week.sessions[0].pinned).toBe(true)
    expect(back.week.sessions.slice(1).every((s) => !('pinned' in s))).toBe(true)
  })

  it('imports an own export without the Fixată column (older file)', async () => {
    const week = { sessions: demoWeek.sessions.map((s, i) => (i === 0 ? { ...s, pinned: true as const } : s)) }
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, week)).arrayBuffer())
    wb.getWorksheet(SHEETS.sessions)!.spliceColumns(8, 1)
    const back = await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())
    expect(back).toEqual({ data: demoData, week: demoWeek, warnings: [] })
  })

  it('widens times off the 30-minute rows instead of breaking the grid', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, demoWeek)).arrayBuffer())
    wb.getWorksheet(SHEETS.sessions)!.getCell(2, 3).value = '9:15'
    const back = await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())
    // A.A. Luni 9:00-10:00 D.B., its start edited to 9:15: back on the 9:00 row.
    expect(back.week.sessions[0]).toMatchObject({ start: hm(9), end: hm(10) })
    expect(back.warnings).toHaveLength(1)
  })

  it('mergeOrar places an unplaced session typed into the Orar sheet, once', async () => {
    const [first, ...rest] = demoWeek.sessions
    const buf = await (await exportXlsx(demoData, { sessions: rest, unplaced: [first] })).arrayBuffer()
    const withIt = await (await exportXlsx(demoData, demoWeek)).arrayBuffer()
    const merged = mergeOrar(await importXlsx(buf), await importXlsx(withIt, 'Orar'))
    expect(merged.week.sessions.filter((s) => s.id === first.id)).toHaveLength(1)
    expect(merged.week.unplaced).toEqual([])
  })

  it('mergeOrar keeps the pin of a session whose id is reused', async () => {
    const week = { sessions: demoWeek.sessions.map((s, i) => (i === 0 ? { ...s, pinned: true as const } : s)) }
    const buf = await (await exportXlsx(demoData, week)).arrayBuffer()
    const merged = mergeOrar(await importXlsx(buf), await importXlsx(buf, 'Orar'))
    expect(merged.week.sessions.find((s) => s.id === week.sessions[0].id)?.pinned).toBe(true)
    expect(merged.week.sessions.filter((s) => s.pinned)).toHaveLength(1)
  })

  it('writes an Orar sheet that re-imports on its own as the AAT layout', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, demoWeek)).arrayBuffer())
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Orar', 'Terapeuți', 'Copii', 'Compatibilități', 'Grupuri', 'Blocaje', 'Ședințe'])
    const { data, week } = await importXlsx(await (await exportXlsx(demoData, demoWeek)).arrayBuffer(), 'Orar')
    expect(week.sessions).toEqual(demoWeek.sessions)
    expect(sortBlocks(data.blocks)).toEqual(sortBlocks(demoData.blocks))
    expect(data.therapists).toEqual(demoData.therapists)
  })

  it('keeps sessions under a red block and a whole-day absence when the Orar sheet is read alone', async () => {
    // A.A. Luni 9-10 is red over the D.B. session; L. is absent on Marți, which has a session and other blocks.
    const data: PlannerData = {
      ...demoData,
      blocks: [
        ...demoData.blocks,
        { therapistId: 'aa', day: 0, start: hm(9), end: hm(10), kind: 'roșu' },
        { therapistId: 'l', day: 1, start: hm(8), end: hm(18, 30), kind: 'absent' },
      ],
    }
    const { data: back, week, warnings } = await importXlsx(await (await exportXlsx(data, demoWeek)).arrayBuffer(), 'Orar')
    expect(week.sessions).toEqual(demoWeek.sessions)
    expect(sortBlocks(back.blocks)).toEqual(sortBlocks(data.blocks))
    expect(warnings.filter((w) => !AAT_NOTES.includes(w))).toEqual([])
  })

  it('exports one timetable sheet for every child', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportChildTimetables(demoData, demoWeek)).arrayBuffer())

    expect(wb.worksheets).toHaveLength(demoData.children.length)

    const firstChild = demoData.children[0]
    const sheet = wb.worksheets.find((item) => item.name.includes(firstChild.initials))
    const matching = demoWeek.sessions.filter((session) => session.childIds.includes(firstChild.id))
    expect(sheet?.rowCount).toBe(matching.length + 2)
  })

  it('exports one therapist or one child alone, sorted by day and time', async () => {
    const t = demoData.therapists[0]
    const mine = demoWeek.sessions.filter((s) => s.therapistId === t.id)
    const table = personTimetable(demoData, demoWeek, { kind: 'therapist', id: t.id })
    expect(table.head).toEqual(['Zi', 'Început', 'Sfârșit', 'Copii', 'Notă'])
    expect(table.title).toBe(`Orar – terapeut ${t.name}${t.room ? ` (${t.room})` : ''}`)
    expect(table.rows).toHaveLength(mine.length)
    const first = [...mine].sort((a, b) => a.day - b.day || a.start - b.start)[0]
    expect(table.rows[0][1]).toBe(`${String(Math.floor(first.start / 60)).padStart(2, '0')}:${String(first.start % 60).padStart(2, '0')}`)

    const child = demoData.children[0]
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportPersonTimetable(demoData, demoWeek, { kind: 'child', id: child.id })).arrayBuffer())
    expect(wb.worksheets).toHaveLength(1)
    expect(wb.worksheets[0].getCell(1, 1).value).toBe(`Orarul lui ${child.initials}`)
    expect(wb.worksheets[0].rowCount).toBe(demoWeek.sessions.filter((s) => s.childIds.includes(child.id)).length + 2)
    // The therapist beside the child's initials is marked as one.
    expect(demoData.therapists.map((x) => `terapeut ${x.name}`)).toContain(wb.worksheets[0].getCell(3, 4).value)
  })

  it('exports child timetables as CSV', async () => {
    const csv = await exportChildTimetablesCsv(demoData, demoWeek)
    expect(csv.startsWith('\uFEFF"Copil"')).toBe(true)
    expect(csv).toContain('"Zi"')
    expect(csv).toContain('"Terapeut"')
    const t = demoData.therapists[0]
    expect(csv).toContain(`"terapeut ${t.name}"`)
    expect(csv).not.toMatch(new RegExp(`,"${t.name.replace(/\./g, '\\.')}",`))
  })

  it('defuses CSV fields a spreadsheet would run as formulas', async () => {
    const data = { ...demoData, children: demoData.children.map((c, i) => (i === 0 ? { ...c, initials: '=HYPERLINK("x")' } : c)) }
    const csv = await exportChildTimetablesCsv(data, demoWeek)
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).not.toMatch(/(^|,)"[=+\-@]/m)
  })
})

describe('import hardening', () => {
  it('cuts a very long cell before parsing it, with a warning', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, demoWeek)).arrayBuffer())
    let cell: ExcelJS.Cell | undefined
    wb.getWorksheet('Orar')!.eachRow((row) => row.eachCell((c) => {
      if (!cell && /^\d{1,2}\.\d{2}-\d{1,2}\.\d{2} \p{Lu}\./u.test(String(c.value))) cell = c
    }))
    // Unclosed parentheses made the note regex quadratic on the full text.
    cell!.value = `${cell!.value} ${'x('.repeat(100_000)}`
    const { warnings } = await importXlsx(new Blob([await wb.xlsx.writeBuffer()]), 'Orar')
    expect(warnings.some((w) => w.includes('peste 500 de caractere'))).toBe(true)
  })

  it('cuts a long crafted availability cell in our own export quickly, with a warning', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await exportXlsx(demoData, demoWeek)).arrayBuffer())
    // Many dashes made the availability regex backtrack quadratically.
    wb.getWorksheet(SHEETS.children)!.getCell(2, 3).value = `a ${'-'.repeat(200_000)}`
    const t = Date.now()
    const { warnings } = await importXlsx(await new Blob([await wb.xlsx.writeBuffer()]).arrayBuffer())
    expect(Date.now() - t).toBeLessThan(2000)
    expect(warnings.some((w) => w.includes('peste 5000 de caractere'))).toBe(true)
  })

  it('reports the first shape problem in Romanian', () => {
    expect(shapeError(demoData, demoWeek)).toBeNull()
    expect(shapeError({ ...demoData, pauses: undefined }, demoWeek)).toBeNull()
    expect(shapeError({ ...demoData, childAbsences: [{ childId: 'as', day: 5 }] }, demoWeek)).toBe('Lista de absențe ale copiilor nu este validă.')
    expect(shapeError({ ...demoData, children: [{ ...demoData.children[0], dailyMaxMinutes: -30 }] }, demoWeek)).toBe('Lista de copii nu este validă.')
    expect(shapeError({ ...demoData, children: [{ ...demoData.children[0], maxBlockMinutes: '90' }] }, demoWeek)).toBe('Lista de copii nu este validă.')
    expect(shapeError({ ...demoData, children: [{ ...demoData.children[0], maxBlockMinutes: 120 }] }, demoWeek)).toBeNull()
    expect(shapeError(demoData, { sessions: [{ ...demoWeek.sessions[0], day: 7 }] })).toBe('Lista de ședințe nu este validă.')
    expect(shapeError(demoData, { sessions: [{ ...demoWeek.sessions[0], start: '9' }] })).toBe('Lista de ședințe nu este validă.')
    expect(shapeError({ ...demoData, therapists: {} }, demoWeek)).toBe('Lista de terapeuți nu este validă.')
    expect(shapeError({ ...demoData, groups: { allowed: [[1]], forbidden: [] } }, demoWeek)).toBe('Grupurile nu sunt valide.')
    expect(shapeError(null, demoWeek)).toBe('Datele lipsesc sau nu au forma așteptată.')
  })
})
