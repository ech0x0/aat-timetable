import { useRef, useState } from 'react'
import { exportChildTimetables, exportXlsx } from '../../excel'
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
  const { data, hasProposal, generating, exportWeek, onImport, onResetDemo, onToggleAbsent, onGenerate, onApprove, onDiscard } = props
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

  async function exportChildren() {
    setBusy('children')
    try {
      const url = URL.createObjectURL(await exportChildTimetables(data, exportWeek))
      const a = document.createElement('a')
      a.href = url
      a.download = `orare-copii-AAT-${today()}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      alert(`Descărcarea orarelor copiilor nu a reușit: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <header className="toolbar">
      <h1 className="toolbar__title">
        {/* public/ file; BASE_URL keeps it working when the site is served from a subfolder */}
        <img className="toolbar__logo" src={`${import.meta.env.BASE_URL}logo-64.png`} alt="" width={64} height={64} />
        Orar AAT
      </h1>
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
        <button className="btn" aria-busy={busy === 'children'} disabled={!!busy} onClick={exportChildren}>
          {busy === 'children' ? 'Se descarcă…' : 'Descarcă orarele copiilor'}
        </button>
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
