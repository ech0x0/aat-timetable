import { useEffect, useRef, useState } from 'react'
import { exportChildTimetables, exportXlsx } from '../../excel'
import type { ShowToast } from '../toast'
import type { ImportResult } from '../../excel'
import { DAY_NAMES, DAYS } from '../../model'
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

  // Above phone width the "Fișier" popover drops down under its button; phones show it as a bottom sheet (CSS).
  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const place = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open'
      triggerRef.current?.setAttribute('aria-expanded', String(open))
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
  async function download(kind: 'export' | 'children', make: typeof exportXlsx, fileName: string, what: string) {
    setBusy(kind)
    try {
      const url = URL.createObjectURL(await make(data, exportWeek))
      const a = document.createElement('a')
      a.href = url
      a.download = `${fileName}-${today()}.xlsx`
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
        onClick={(e) => (e.target as Element).closest('button') && e.currentTarget.hidePopover?.()}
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
          onClick={() => download('export', exportXlsx, 'orar-AAT', 'Exportul')}
        >
          {busy === 'export' ? 'Se exportă…' : `Exportă Excel (${weekLabel})`}
        </button>
        <button
          className="btn"
          aria-busy={busy === 'children'}
          disabled={!!busy}
          title={`O foaie pentru fiecare copil (${weekLabel})`}
          onClick={() => download('children', exportChildTimetables, 'orare-copii-AAT', 'Exportul orarelor copiilor')}
        >
          {busy === 'children' ? 'Se exportă…' : 'Exportă orarele copiilor'}
        </button>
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
