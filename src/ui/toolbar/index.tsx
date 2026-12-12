import { useRef, useState } from 'react'
import { exportChildTimetables, exportChildTimetablesCsv, exportXlsx } from '../../excel'
import type { ImportResult } from '../../excel'
import { DAY_NAMES, DAYS, formatTime } from '../../model'
import type { Day, PlannerData, Week } from '../../model'
import { isAbsent } from '../../state'
import type { DemoName } from '../../state'
import { ImportDialog } from './ImportDialog'
import { planImport } from './importPlan'
import type { ImportPlan } from './importPlan'

interface Props {
  data: PlannerData
  hasProposal: boolean
  /** The week the export writes: the open proposal if there is one, else the base week. */
  exportWeek: Week
  onImport: (result: ImportResult) => void
  onResetDemo: (which: DemoName) => void
  onToggleAbsent: (therapistId: string, day: Day) => void
  onGenerate: () => void
  onApprove: () => void
  onDiscard: () => void
}

// [which, button label, full name for the tooltip and the confirmation]
const DEMOS: [DemoName, string, string][] = [
  ['mic', 'Demo mic', 'Demo mic (3 terapeuți, 10 copii)'],
  ['mare', 'Demo mare', 'Demo mare (6 terapeuți, 20 copii)'],
]

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Top bar: Excel import/export and loading one of the two demos; mark a therapist absent on a day, then generate,
 * approve or discard the proposal.
 */
export function Toolbar(props: Props) {
  const { data, hasProposal, exportWeek, onImport, onResetDemo, onToggleAbsent, onGenerate, onApprove, onDiscard } = props
  const [picked, setTherapistId] = useState(data.therapists[0]?.id ?? '')
  // After an import or reset the picked therapist may be gone.
  const therapistId = data.therapists.some((t) => t.id === picked) ? picked : (data.therapists[0]?.id ?? '')
  const [day, setDay] = useState<Day>(0)
  const absent = isAbsent(data, therapistId, day)
  const fileRef = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [busy, setBusy] = useState<'import' | 'export' | 'children' | null>(null)

  async function readFile(file: File | undefined) {
    if (!file) return
    setBusy('import')
    try {
      setPlan(await planImport(await file.arrayBuffer()))
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function exportFile() {
    setBusy('export')
    try {
      const url = URL.createObjectURL(await exportXlsx(data, exportWeek))
      const a = document.createElement('a')
      a.href = url
      a.download = `orar-AAT-${today()}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      alert(`Exportul nu a reușit: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  async function exportChildren(format: 'excel' | 'pdf' | 'csv') {
    setBusy('children')
    try {
      if (format === 'pdf') {
        const therapists = new Map(data.therapists.map((t) => [t.id, t]))
        const sections = data.children.map((child) => {
          const rows = weekRows(exportWeek, child.id).map((session) => {
            const therapist = therapists.get(session.therapistId)
            return `<tr><td>${DAY_NAMES[session.day]}</td><td>${formatTime(session.start)}–${formatTime(session.end)}</td><td>${escapeHtml(therapist?.name ?? session.therapistId)}</td><td>${escapeHtml(therapist?.room ?? '')}</td><td>${escapeHtml(session.note ?? '')}</td></tr>`
          }).join('')
          return `<section><h2>${escapeHtml(child.initials)}</h2><table><thead><tr><th>Zi</th><th>Interval</th><th>Terapeut</th><th>Sală</th><th>Notă</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Nu există ședințe în această săptămână.</td></tr>'}</tbody></table></section>`
        }).join('')
        const printWindow = window.open('', '_blank')
        if (!printWindow) throw new Error('Fereastra de imprimare a fost blocată. Permiteți ferestrele pop-up.')
        printWindow.document.write(`<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>Orarele copiilor</title><style>@page{size:A4;margin:12mm}body{font-family:Calibri,Arial,sans-serif;color:#000;margin:0}section{break-after:page}section:last-child{break-after:auto}h1{font-size:18pt}h2{font-size:14pt}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #777;padding:6px;text-align:left}th{background:#eee}@media print{button{display:none}}</style></head><body><h1>Orarele copiilor</h1>${sections}<button onclick="window.print()">Imprimă / Salvează ca PDF</button></body></html>`)
        printWindow.document.close()
        printWindow.focus()
      } else if (format === 'csv') {
        const csv = await exportChildTimetablesCsv(data, exportWeek)
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
        downloadUrl(url, `orare-copii-AAT-${today()}.csv`)
      } else {
        const url = URL.createObjectURL(await exportChildTimetables(data, exportWeek))
        downloadUrl(url, `orare-copii-AAT-${today()}.xlsx`)
      }
    } catch (e) {
      alert(`Descărcarea orarelor copiilor nu a reușit: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  function downloadUrl(url: string, filename: string) {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  function weekRows(week: Week, childId: string) {
    return week.sessions
      .filter((session) => session.childIds.includes(childId))
      .sort((a, b) => a.day - b.day || a.start - b.start || a.end - b.end)
  }

  const escapeHtml = (value: string) => value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

  return (
    <header className="toolbar">
      <h1>Orar AAT</h1>
      {/* Phones fold the file and demo groups into this menu; wider screens show them inline (CSS). */}
      <button className="btn toolbar__menu" popoverTarget="toolbar-more">Fișier</button>
      <div
        className="toolbar__more"
        id="toolbar-more"
        popover="auto"
        onClick={(e) => (e.target as Element).closest('button') && e.currentTarget.hidePopover?.()}
      >
      <h2 className="toolbar__more-title">Fișier</h2>
      <div className="toolbar__group">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(e) => {
            void readFile(e.target.files?.[0])
            e.target.value = '' // so picking the same file again still fires
          }}
        />
        <button className="btn" aria-busy={busy === 'import'} disabled={!!busy} onClick={() => fileRef.current?.click()}>
          {busy === 'import' ? 'Se citește…' : 'Importă Excel'}
        </button>
        <button className="btn" aria-busy={busy === 'export'} disabled={!!busy} onClick={exportFile}>
          {busy === 'export' ? 'Se exportă…' : hasProposal ? 'Exportă Excel (propunerea)' : 'Exportă Excel (săptămâna de bază)'}
        </button>
        <button className="btn" popoverTarget="export-children-formats" aria-busy={busy === 'children'} disabled={!!busy}>
          {busy === 'children' ? 'Se descarcă…' : 'Descarcă orarele copiilor'}
        </button>
        <div className="export-formats" id="export-children-formats" popover="auto">
          <h2>Alegeți formatul</h2>
          <button className="btn" disabled={!!busy} onClick={() => void exportChildren('excel')}>Excel (.xlsx)</button>
          <button className="btn" disabled={!!busy} onClick={() => void exportChildren('pdf')}>PDF pentru imprimare</button>
          <button className="btn" disabled={!!busy} onClick={() => void exportChildren('csv')}>CSV (.csv)</button>
        </div>
      </div>
      <div className="toolbar__group">
        {DEMOS.map(([which, label, full]) => (
          <button
            key={which}
            className="btn"
            title={full}
            disabled={!!busy}
            onClick={() => confirm(`Încărcați „${full}”? Datele și săptămâna curente se pierd.`) && onResetDemo(which)}
          >
            {label}
          </button>
        ))}
      </div>
      </div>
      <div className="toolbar__group" role="group" aria-labelledby="absence-label">
        <span className="toolbar__label" id="absence-label">Absență</span>
        <label>
          <span className="sr-only">Terapeut</span>
          <select value={therapistId} onChange={(e) => setTherapistId(e.target.value)}>
            {data.therapists.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Zi</span>
          <select value={day} onChange={(e) => setDay(Number(e.target.value) as Day)}>
            {DAYS.map((d) => (
              <option key={d} value={d}>{DAY_NAMES[d]}</option>
            ))}
          </select>
        </label>
        <button className="btn" disabled={!therapistId} onClick={() => onToggleAbsent(therapistId, day)}>
          {absent ? 'Anulează absența' : 'Marchează absent'}
        </button>
      </div>
      <div className="toolbar__group toolbar__group--end">
        {hasProposal ? (
          <>
            <button className="btn" onClick={onDiscard}>Renunță</button>
            <button className="btn btn--primary" onClick={onApprove}>Aprobă</button>
          </>
        ) : (
          <button className="btn btn--primary" onClick={onGenerate}>Generează</button>
        )}
      </div>
      {plan && <ImportDialog plan={plan} onImport={onImport} onClose={() => setPlan(null)} />}
    </header>
  )
}
