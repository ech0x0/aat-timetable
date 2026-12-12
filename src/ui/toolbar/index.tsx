import { useEffect, useRef, useState } from 'react'
import { childSessions, exportChildTimetables, exportChildTimetablesCsv, exportXlsx } from '../../excel'
import type { ShowToast } from '../toast'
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
  /** True while a proposal is being generated: the button says so and shimmers. */
  generating: boolean
  /** The week the export writes: the open proposal if there is one, else the base week. */
  exportWeek: Week
  onImport: (result: ImportResult) => void
  onResetDemo: (which: DemoName) => void
  onToggleAbsent: (therapistId: string, day: Day) => void
  onGenerate: () => void
  onApprove: () => void
  onDiscard: () => void
  /** Confirmations and errors, as toasts. */
  onNotify: ShowToast
}

// [which, button label, full name for the tooltip]
const DEMOS: [DemoName, string, string][] = [
  ['mic', 'Demo mic', 'Demo mic (3 terapeuți, 10 copii)'],
  ['mare', 'Demo mare', 'Demo mare (6 terapeuți, 20 copii)'],
]

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;')

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Top bar: Excel import/export and loading one of the two demos; mark a therapist absent on a day, then generate,
 * approve or discard the proposal.
 */
export function Toolbar(props: Props) {
  const { data, hasProposal, generating, exportWeek, onImport, onResetDemo, onToggleAbsent, onGenerate, onApprove, onDiscard, onNotify } = props
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // The child timetable formats, listed inside the menu under "Exportă orarele copiilor".
  const [formatsOpen, setFormatsOpen] = useState(false)

  // Above phone width the "Fișier" popover drops down under its button; phones show it as a bottom sheet (CSS).
  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const place = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open'
      triggerRef.current?.setAttribute('aria-expanded', String(open))
      if (!open) setFormatsOpen(false) // the menu always opens folded
      if (!open || matchMedia('(max-width: 40rem)').matches) return menu.style.removeProperty('inset')
      const r = triggerRef.current!.getBoundingClientRect()
      menu.style.inset = `${r.bottom + 4}px auto auto ${r.left}px`
    }
    menu.addEventListener('toggle', place)
    return () => menu.removeEventListener('toggle', place)
  }, [])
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
      onNotify({ tone: 'error', text: `Fișierul nu a putut fi citit: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(null)
    }
  }

  // Both exports write the open proposal if there is one, else the base week.
  async function download(kind: 'export' | 'children', make: () => Promise<Blob>, fileName: string, ext: string, what: string) {
    setBusy(kind)
    try {
      const url = URL.createObjectURL(await make())
      const a = document.createElement('a')
      a.href = url
      a.download = `${fileName}-${today()}.${ext}`
      a.click()
      URL.revokeObjectURL(url)
      onNotify({ text: `Am descărcat ${a.download}.` })
    } catch (e) {
      onNotify({ tone: 'error', text: `${what} nu a reușit: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(null)
    }
  }
  const weekLabel = hasProposal ? 'propunerea' : 'săptămâna de bază'

  // PDF: a print-ready page in a new window; the browser's print dialog saves it as PDF.
  function printChildren() {
    const therapists = new Map(data.therapists.map((t) => [t.id, t]))
    const sections = data.children.map((child) => {
      const rows = childSessions(exportWeek, child.id).map((s) => {
        const t = therapists.get(s.therapistId)
        return `<tr><td>${DAY_NAMES[s.day]}</td><td>${formatTime(s.start)}–${formatTime(s.end)}</td><td>${escapeHtml(t?.name ?? s.therapistId)}</td><td>${escapeHtml(t?.room ?? '')}</td><td>${escapeHtml(s.note ?? '')}</td></tr>`
      }).join('')
      return `<section><h2>${escapeHtml(child.initials)}</h2><table><thead><tr><th>Zi</th><th>Interval</th><th>Terapeut</th><th>Sală</th><th>Notă</th></tr></thead><tbody>${rows || '<tr><td colspan="5">Nu există ședințe în această săptămână.</td></tr>'}</tbody></table></section>`
    }).join('')
    const w = window.open('', '_blank')
    if (!w) return onNotify({ tone: 'error', text: 'Fereastra de imprimare a fost blocată. Permiteți ferestrele pop-up pentru acest site.' })
    w.document.write(`<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>Orarele copiilor</title><style>@page{size:A4;margin:12mm}body{font-family:Calibri,Arial,sans-serif;color:#000;margin:0}section{break-after:page}section:last-child{break-after:auto}h1{font-size:18pt}h2{font-size:14pt}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #777;padding:6px;text-align:left}th{background:#eee}@media print{button{display:none}}</style></head><body><h1>Orarele copiilor</h1>${sections}<button onclick="window.print()">Imprimă / Salvează ca PDF</button></body></html>`)
    w.document.close()
    w.focus()
    onNotify({ text: 'Orarele s-au deschis într-o fereastră nouă: alegeți „Salvează ca PDF” în dialogul de imprimare.' })
  }

  return (
    <header className="toolbar">
      <h1 className="toolbar__title">
        {/* public/ file; BASE_URL keeps it working when the site is served from a subfolder */}
        <img className="toolbar__logo" src={`${import.meta.env.BASE_URL}logo-64.png`} alt="" width={64} height={64} />
        Orar AAT
      </h1>
      {/* Phones fold the file and demo groups into this menu; wider screens show them inline (CSS). */}
      <button ref={triggerRef} className="btn toolbar__menu" popoverTarget="toolbar-more" aria-haspopup="true" aria-expanded="false">
        Fișier
      </button>
      <div
        ref={menuRef}
        className="toolbar__more"
        id="toolbar-more"
        popover="auto"
        onClick={(e) => (e.target as Element).closest('button:not([aria-controls])') && e.currentTarget.hidePopover?.()}
      >
      <h2 className="toolbar__more-title">Fișier</h2>
      <div className="toolbar__group" role="group" aria-labelledby="menu-excel">
        <span className="toolbar__more-label" id="menu-excel">Excel</span>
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
        <button
          className="btn"
          aria-busy={busy === 'export'}
          disabled={!!busy}
          onClick={() => download('export', () => exportXlsx(data, exportWeek), 'orar-AAT', 'xlsx', 'Exportul')}
        >
          {busy === 'export' ? 'Se exportă…' : `Exportă Excel (${weekLabel})`}
        </button>
        {/* A disclosure, not a second popover: the formats open in place, inside the menu or the phone sheet. */}
        <button
          className="btn toolbar__sub"
          aria-expanded={formatsOpen}
          aria-controls="export-children-formats"
          aria-busy={busy === 'children'}
          disabled={!!busy}
          onClick={() => setFormatsOpen((o) => !o)}
        >
          {busy === 'children' ? 'Se exportă…' : `Exportă orarele copiilor (${weekLabel})`}
        </button>
        <div
          className="export-formats"
          id="export-children-formats"
          role="group"
          aria-label="Formatul orarelor copiilor"
          hidden={!formatsOpen}
        >
          <button
            className="btn"
            onClick={() => download('children', () => exportChildTimetables(data, exportWeek), 'orare-copii-AAT', 'xlsx', 'Exportul orarelor copiilor')}
          >
            Excel <span className="export-formats__hint">o foaie pentru fiecare copil</span>
          </button>
          <button className="btn" onClick={printChildren}>
            PDF <span className="export-formats__hint">o pagină pentru fiecare copil, de imprimat</span>
          </button>
          <button
            className="btn"
            onClick={() =>
              download(
                'children',
                async () => new Blob([await exportChildTimetablesCsv(data, exportWeek)], { type: 'text/csv;charset=utf-8' }),
                'orare-copii-AAT',
                'csv',
                'Exportul orarelor copiilor',
              )
            }
          >
            CSV <span className="export-formats__hint">un tabel cu toți copiii</span>
          </button>
        </div>
      </div>
      <div className="toolbar__group" role="group" aria-labelledby="menu-demo">
        <span className="toolbar__more-label" id="menu-demo">Date demonstrative</span>
        {/* No confirm: loading a demo can be undone from its toast. */}
        {DEMOS.map(([which, , full]) => (
          <button key={which} className="btn" disabled={!!busy} onClick={() => onResetDemo(which)}>
            {full}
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
          // Not `disabled` while busy: that would turn it flat gray and hide the shimmer; the click is ignored instead.
          <button className="btn btn--primary" aria-busy={generating} onClick={onGenerate}>
            {generating ? 'Se generează…' : 'Generează'}
          </button>
        )}
      </div>
      {plan && <ImportDialog plan={plan} onImport={onImport} onClose={() => setPlan(null)} />}
    </header>
  )
}
