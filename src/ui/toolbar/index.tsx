import { useEffect, useRef, useState } from 'react'
import { exportChildTimetables, exportChildTimetablesCsv, exportPersonTimetable, exportXlsx, personTimetable } from '../../excel'
import type { ShowToast } from '../toast'
import type { ImportResult, Person, Timetable } from '../../excel'
import { DAY_NAMES, DAYS } from '../../model'
import type { Day, PlannerData, Week } from '../../model'
import type { DemoName, View, Who } from '../../state'
import { ImportDialog } from './ImportDialog'
import { absenceDays, historyKey, saveBlob, today } from './helpers'
import { planImport } from './importPlan'
import type { ImportPlan } from './importPlan'

interface Props {
  data: PlannerData
  hasProposal: boolean
  /** The week on screen; exports write it. */
  view: View
  /** The week whose absence "Anulează absența" would clear (see absentIn), or null: the button marks one. */
  absentWeek: (who: Who, day: Day) => View | null
  /** True while a proposal is being generated: the button says so and shimmers. */
  generating: boolean
  /** The week the export writes: the open proposal if there is one, else the base week. */
  exportWeek: Week
  /** The data the export writes. */
  exportData: PlannerData
  onImport: (result: ImportResult) => void
  onResetDemo: (which: DemoName) => void
  /** Marks or clears an absence of a therapist or a child. */
  onToggleAbsent: (who: Who, day: Day) => void
  /** Marks or clears several days at once, as one action with one toast; without it each day goes to onToggleAbsent. */
  onToggleAbsentDays?: (who: Who, days: Day[]) => void
  onGenerate: () => void
  /** Optimizează: a proposal that may improve the whole week. Without it the button is not shown. */
  onOptimize?: () => void
  /** Echilibrează: a proposal that evens out the therapists' hours. Without it the button is not shown. */
  onBalance?: () => void
  /** "Păstrează terapeutul copilului", shown beside Optimizează (which it applies to) when onKeepTherapist is given. */
  keepTherapist?: boolean
  onKeepTherapist?: (on: boolean) => void
  onApprove: () => void
  onDiscard: () => void
  /** Confirmations and errors, as toasts. */
  onNotify: ShowToast
  /** What Anulează would take back and Refă would put back (for their titles), or null: the button is disabled. */
  undoLabel: string | null
  redoLabel: string | null
  onUndo: () => void
  onRedo: () => void
}

// [which, button label, full name for the tooltip]
const DEMOS: [DemoName, string, string][] = [
  ['mic', 'Demo mic', 'Demo mic (3 terapeuți, 10 copii)'],
  ['mare', 'Demo mare', 'Demo mare (6 terapeuți, 20 copii)'],
]

const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;')

/** The absence picker's value: a therapist id, or "child:<id>" for a child. */
const CHILD = 'child:'

/**
 * Top bar: Excel import/export and loading one of the two demos; mark a therapist or a child absent on a day, then generate,
 * approve or discard the proposal.
 */
export function Toolbar(props: Props) {
  const { data, hasProposal, view, absentWeek, generating, exportWeek, exportData, onImport, onResetDemo, onToggleAbsent, onToggleAbsentDays, onGenerate, onOptimize, onBalance, keepTherapist, onKeepTherapist, onApprove, onDiscard, onNotify, undoLabel, redoLabel, onUndo, onRedo } = props
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // Which export disclosure is open inside the menu: all children's formats, or one person's timetable.
  const [openSub, setOpenSub] = useState<'children' | 'person' | null>(null)

  // Above phone width the "Fișier" popover drops down under its button; phones show it as a bottom sheet (CSS).
  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const place = (e: Event) => {
      const open = (e as ToggleEvent).newState === 'open'
      triggerRef.current?.setAttribute('aria-expanded', String(open))
      if (!open) setOpenSub(null) // the menu always opens folded
      if (!open || matchMedia('(max-width: 40rem)').matches) return menu.style.removeProperty('inset')
      const r = triggerRef.current!.getBoundingClientRect()
      menu.style.inset = `${r.bottom + 4}px auto auto ${r.left}px`
    }
    menu.addEventListener('toggle', place)
    return () => menu.removeEventListener('toggle', place)
  }, [])
  // Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z anywhere on the page, except while typing (see historyKey).
  const history = useRef({ onUndo, onRedo, undoLabel, redoLabel })
  useEffect(() => {
    history.current = { onUndo, onRedo, undoLabel, redoLabel }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const what = historyKey(e)
      if (!what || e.defaultPrevented) return
      e.preventDefault()
      const h = history.current
      if (what === 'undo' && h.undoLabel) h.onUndo()
      else if (what === 'redo' && h.redoLabel) h.onRedo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  const [picked, setPicked] = useState(data.therapists[0]?.id ?? '')
  // After an import or reset the picked therapist or child may be gone.
  const pickedWho: Who | null = picked.startsWith(CHILD)
    ? data.children.some((c) => CHILD + c.id === picked) ? { childId: picked.slice(CHILD.length) } : null
    : data.therapists.some((t) => t.id === picked) ? { therapistId: picked } : null
  const who: Who | null = pickedWho ?? (data.therapists[0] ? { therapistId: data.therapists[0].id } : null)
  const whoValue = !who ? '' : 'childId' in who ? CHILD + who.childId : who.therapistId
  // One person's timetable, to send to them alone; the value is "child:<id>" or "therapist:<id>".
  const [pickedPerson, setPerson] = useState('')
  const people = [
    ...data.children.map((c) => ({ value: `child:${c.id}`, label: c.initials })),
    ...data.therapists.map((t) => ({ value: `therapist:${t.id}`, label: t.name })),
  ]
  const person = people.find((p) => p.value === pickedPerson) ?? people[0]
  const personOf = (): Person => {
    const at = person.value.indexOf(':')
    return { kind: person.value.slice(0, at) as Person['kind'], id: person.value.slice(at + 1) }
  }
  const [pickedDays, setPickedDays] = useState<Day[]>([0])
  const absentFrom = (d: Day) => (who ? absentWeek(who, d) : null)
  const absence = absenceDays(pickedDays, (d) => absentFrom(d) !== null)
  const pickDay = (d: Day, on: boolean) =>
    setPickedDays((list) => (on ? [...list, d].sort((a, b) => a - b) : list.filter((x) => x !== d)))
  function toggleAbsence() {
    if (!who) return
    if (onToggleAbsentDays) onToggleAbsentDays(who, absence.days)
    else absence.days.forEach((d) => onToggleAbsent(who, d))
  }
  function resetDemo(which: DemoName) {
    // A demo replaces everything; the toast can undo it, but only until the next action.
    if (!window.confirm('Datele demonstrative vor înlocui terapeuții, copiii, regulile și orarul actual. Continuați?')) return
    onResetDemo(which)
  }
  const fileRef = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [busy, setBusy] = useState<'import' | 'export' | 'children' | 'person' | null>(null)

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

  // Every export writes the week on screen: the open proposal if there is one, else that week.
  async function download(kind: 'export' | 'children' | 'person', make: () => Promise<Blob>, fileName: string, ext: string, what: string) {
    setBusy(kind)
    try {
      const name = `${fileName}-${today()}.${ext}`
      saveBlob(await make(), name)
      onNotify({ text: `Am descărcat ${name}.` })
    } catch (e) {
      onNotify({ tone: 'error', text: `${what} nu a reușit: ${e instanceof Error ? e.message : String(e)}` })
    } finally {
      setBusy(null)
    }
  }
  const weekLabel = hasProposal ? 'propunerea' : view === 'current' ? 'săptămâna curentă' : 'săptămâna obișnuită'

  // PDF: a print-ready page in a new window; the browser's print dialog saves it as PDF, named after the title.
  function printTimetables(title: string, tables: Timetable[]) {
    const sections = tables.map((t) => {
      const cells = (row: string[], tag: string) => row.map((v) => `<${tag}>${escapeHtml(v)}</${tag}>`).join('')
      const rows = t.rows.map((r) => `<tr>${cells(r, 'td')}</tr>`).join('')
      const empty = `<tr><td colspan="${t.head.length}">Nu există ședințe în această săptămână.</td></tr>`
      return `<section>${tables.length > 1 ? `<h2>${escapeHtml(t.title)}</h2>` : ''}<table><thead><tr>${cells(t.head, 'th')}</tr></thead><tbody>${rows || empty}</tbody></table></section>`
    }).join('')
    const w = window.open('', '_blank')
    if (!w) return onNotify({ tone: 'error', text: 'Fereastra de imprimare a fost blocată. Permiteți ferestrele pop-up pentru acest site.' })
    w.document.write(`<!doctype html><html lang="ro"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:A4;margin:12mm}body{font-family:Calibri,Arial,sans-serif;color:#000;margin:0}section{break-after:page}section:last-child{break-after:auto}h1{font-size:18pt}h2{font-size:14pt}table{border-collapse:collapse;width:100%;font-size:10pt}th,td{border:1px solid #777;padding:6px;text-align:left}th{background:#eee}@media print{button{display:none}}</style></head><body><h1>${escapeHtml(title)}</h1>${sections}<button onclick="window.print()">Imprimă / Salvează ca PDF</button></body></html>`)
    w.document.close()
    w.focus()
    onNotify({ text: 'Orarul s-a deschis într-o fereastră nouă: alegeți „Salvează ca PDF” în dialogul de imprimare.' })
  }
  const printChildren = () =>
    printTimetables('Orarele copiilor', data.children.map((c) => personTimetable(data, exportWeek, { kind: 'child', id: c.id })))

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
          onClick={() => download('export', () => exportXlsx(exportData, exportWeek), 'orar-AAT', 'xlsx', 'Exportul')}
        >
          {busy === 'export' ? 'Se exportă…' : `Exportă Excel (${weekLabel})`}
        </button>
        {view === 'current' && (
          <p className="toolbar__note">
            Absențele săptămânii curente se scriu în fișier ca blocaje. Dacă îl importați din nou, ele devin blocaje în săptămâna obișnuită.
          </p>
        )}
        {/* A disclosure, not a second popover: the formats open in place, inside the menu or the phone sheet. */}
        <button
          className="btn toolbar__sub"
          aria-expanded={openSub === 'children'}
          aria-controls="export-children-formats"
          aria-busy={busy === 'children'}
          disabled={!!busy}
          onClick={() => setOpenSub((o) => (o === 'children' ? null : 'children'))}
        >
          {busy === 'children' ? 'Se exportă…' : `Exportă orarele copiilor (${weekLabel})`}
        </button>
        <div
          className="export-formats"
          id="export-children-formats"
          role="group"
          aria-label="Formatul orarelor copiilor"
          hidden={openSub !== 'children'}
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
        <button
          className="btn toolbar__sub"
          aria-expanded={openSub === 'person'}
          aria-controls="export-person"
          aria-busy={busy === 'person'}
          disabled={!!busy || !person}
          onClick={() => setOpenSub((o) => (o === 'person' ? null : 'person'))}
        >
          {busy === 'person' ? 'Se exportă…' : `Exportă un orar individual (${weekLabel})`}
        </button>
        <div className="export-formats" id="export-person" role="group" aria-label="Orar individual" hidden={openSub !== 'person' || !person}>
          {person && (
            <>
              <label className="export-formats__person">
                <span className="export-formats__hint">Pentru</span>
                <select value={person.value} onChange={(e) => setPerson(e.target.value)}>
                  <optgroup label="Copii">
                    {data.children.map((c) => <option key={c.id} value={`child:${c.id}`}>{c.initials}</option>)}
                  </optgroup>
                  <optgroup label="Terapeuți">
                    {data.therapists.map((t) => <option key={t.id} value={`therapist:${t.id}`}>{t.name}</option>)}
                  </optgroup>
                </select>
              </label>
              <button
                className="btn"
                onClick={() => download('person', () => exportPersonTimetable(data, exportWeek, personOf()), `orar-${person.label}`, 'xlsx', 'Exportul orarului')}
              >
                Excel <span className="export-formats__hint">un fișier de trimis</span>
              </button>
              <button
                className="btn"
                onClick={() => {
                  const table = personTimetable(data, exportWeek, personOf())
                  printTimetables(table.title, [table])
                }}
              >
                PDF <span className="export-formats__hint">o pagină de imprimat</span>
              </button>
            </>
          )}
        </div>
      </div>
      <div className="toolbar__group" role="group" aria-labelledby="menu-demo">
        <span className="toolbar__more-label" id="menu-demo">Date demonstrative</span>
        {DEMOS.map(([which, , full]) => (
          <button key={which} className="btn" disabled={!!busy} onClick={() => resetDemo(which)}>
            {full}
          </button>
        ))}
      </div>
      </div>
      <div className="toolbar__group toolbar__history" role="group" aria-label="Istoric">
        <button
          className="btn"
          disabled={!undoLabel}
          title={undoLabel ? `Anulează: ${undoLabel} (Ctrl+Z)` : 'Nu este nimic de anulat'}
          aria-keyshortcuts="Control+Z"
          onClick={onUndo}
        >
          Anulează
        </button>
        <button
          className="btn"
          disabled={!redoLabel}
          title={redoLabel ? `Refă: ${redoLabel} (Ctrl+Y)` : 'Nu este nimic de refăcut'}
          aria-keyshortcuts="Control+Y Control+Shift+Z"
          onClick={onRedo}
        >
          Refă
        </button>
      </div>
      <div className="toolbar__group" role="group" aria-labelledby="absence-label">
        <span className="toolbar__label" id="absence-label">Absență</span>
        <label>
          <span className="sr-only">Terapeut sau copil</span>
          <select value={whoValue} onChange={(e) => setPicked(e.target.value)}>
            <optgroup label="Terapeuți">
              {data.therapists.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </optgroup>
            <optgroup label="Copii">
              {data.children.map((c) => (
                <option key={c.id} value={CHILD + c.id}>{c.initials}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <fieldset className="toolbar__days">
          <legend className="sr-only">Zile</legend>
          {DAYS.map((d) => (
            <label key={d} className={`toolbar__day${absentFrom(d) ? ' toolbar__day--absent' : ''}`} title={absentFrom(d) ? `${DAY_NAMES[d]}: absent` : DAY_NAMES[d]}>
              <input type="checkbox" checked={pickedDays.includes(d)} onChange={(e) => pickDay(d, e.target.checked)} />
              <span aria-hidden="true">{DAY_NAMES[d].slice(0, 2)}</span>
              <span className="sr-only">{DAY_NAMES[d]}{absentFrom(d) ? ', absent' : ''}</span>
            </label>
          ))}
        </fieldset>
        <button
          className="btn"
          disabled={!who || !pickedDays.length}
          title={
            absence.clear && absence.days.some((d) => absentFrom(d) === 'usual')
              ? 'Absența e în săptămâna obișnuită; se anulează din ambele săptămâni'
              : 'Doar pentru săptămâna curentă; săptămâna obișnuită rămâne neschimbată'
          }
          onClick={toggleAbsence}
        >
          {absence.clear ? 'Anulează absența' : 'Marchează absent'}
        </button>
      </div>
      <div className="toolbar__group toolbar__group--end">
        {hasProposal ? (
          <>
            <button className="btn" onClick={onDiscard}>Renunță</button>
            <button className="btn btn--primary" onClick={onApprove}>Aprobă</button>
          </>
        ) : (
          <>
            {onBalance && (
              <button
                className="btn btn--danger"
                disabled={generating}
                title="Împarte orele terapeuților mai echilibrat și rezolvă avertismentele: aceeași parte din normă pentru fiecare, zile apropiate ca durată, fără așteptări lungi pentru copii. Poate muta ședințe oricât de mult, în altă zi sau la alt terapeut compatibil; regulile obligatorii rămân."
                onClick={onBalance}
              >
                Echilibrează
              </button>
            )}
            {onOptimize && (
              <button
                className="btn"
                disabled={generating}
                title="Poate muta ședințe oriunde în săptămână, ca să scurteze așteptarea copiilor și să echilibreze orele terapeuților"
                onClick={onOptimize}
              >
                Optimizează
              </button>
            )}
            {onOptimize && onKeepTherapist && (
              <label
                className="toolbar__check"
                title="Bifat, Optimizează nu dă nicio ședință altui terapeut: fiecare copil rămâne cu terapeutul său. Debifat, poate trece ședințe la alt terapeut compatibil, ca să echilibreze orele. Generează mută la alt terapeut doar ședințele care nu mai încap."
              >
                <input type="checkbox" checked={keepTherapist ?? true} onChange={(e) => onKeepTherapist(e.target.checked)} />
                Păstrează terapeutul copilului
              </label>
            )}
            {/* Not `disabled` while busy: that would turn it flat gray and hide the shimmer; the click is ignored instead. */}
            <button
              className="btn btn--primary"
              aria-busy={generating}
              title="Mută doar ședințele care nu mai încap; restul săptămânii rămâne neschimbat"
              onClick={onGenerate}
            >
              {generating ? 'Se generează…' : 'Generează'}
            </button>
          </>
        )}
      </div>
      {plan && <ImportDialog plan={plan} onImport={onImport} onClose={() => setPlan(null)} />}
    </header>
  )
}
