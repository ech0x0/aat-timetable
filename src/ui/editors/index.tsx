import { Fragment, useEffect, useId, useRef, useState } from 'react'
import { CAPS, DAY_NAMES, DAYS, DEFAULT_MAX_BLOCK } from '../../model'
import type { ContractHours, PlannerData, Week } from '../../model'
import { hours } from '../grid/layout'
import {
  addChild,
  addTherapist,
  count,
  formatGroup,
  formatIntervals,
  isCompat,
  overDailyMax,
  parseBlockHours,
  parseGroup,
  parseDailyHours,
  parseIntervals,
  parseName,
  parseWeeklyHours,
  removeChild,
  removeTherapist,
  renameChild,
  sessionsOf,
  setAvailability,
  setChildMinutes,
  setGroups,
  toggleCompat,
  updateTherapist,
} from './edits'
import type { GroupKind, Parsed } from './edits'

export { pruneWeek } from './edits'

interface Props {
  data: PlannerData
  /** The base week, read only to say how many sessions a removal affects. */
  week: Week
  onChange: (data: PlannerData) => void
}

/**
 * Constraint editors: therapists, children with their availability, the compatibility matrix and
 * groups. Controlled: every valid edit calls onChange with the whole new PlannerData.
 */
export function Editors(props: Props) {
  return (
    <div className="ed">
      <Therapists {...props} />
      <Children {...props} />
      <Compatibility {...props} />
      <Groups {...props} />
    </div>
  )
}

// ---------- Therapists ----------

function Therapists({ data, week, onChange }: Props) {
  const [added, setAdded] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const head = useId()
  const addId = useId()

  const add = () => {
    const r = addTherapist(data)
    setAdded(r.id)
    onChange(r.data)
  }

  return (
    <section className="ed-section" aria-labelledby={head}>
      <h2 id={head}>Terapeuți ({data.therapists.length})</h2>
      {data.therapists.length === 0 ? (
        <p className="ed-hint">Niciun terapeut încă. Adăugați primul terapeut ca să puteți construi orarul.</p>
      ) : (
        <div className="ed-scroll">
          <table className="ed-table">
            <thead>
              <tr>
                <th scope="col" className="ed-col-name">Nume</th>
                <th scope="col" className="ed-col-contract">Contract</th>
                <th scope="col" className="ed-col-caps">Limite</th>
                <th scope="col" className="ed-col-text">Specialitate</th>
                <th scope="col" className="ed-col-room">Sală</th>
                <th scope="col" className="ed-col-action"><span className="sr-only">Acțiuni</span></th>
              </tr>
            </thead>
            <tbody>
              {data.therapists.map((t) => {
                const caps = CAPS[t.contractHours]
                const n = sessionsOf(week, { therapistId: t.id }).length
                const one = n === 1
                return (
                  <Fragment key={t.id}>
                    <tr>
                      <td className="ed-name">
                        <Cell
                          value={t.name}
                          label={`Nume, ${t.name}`}
                          autoSelect={added === t.id}
                          parse={(text) => parseName(text, data.therapists.filter((o) => o.id !== t.id).map((o) => o.name), 'therapist')}
                          onCommit={(name) => onChange(updateTherapist(data, t.id, { name }))}
                        />
                      </td>
                      <td>
                        <select
                          className="ed-cell"
                          aria-label={`Contract, ${t.name}`}
                          value={t.contractHours}
                          onChange={(e) => onChange(updateTherapist(data, t.id, { contractHours: Number(e.target.value) as ContractHours }))}
                        >
                          <option value={6}>6 h</option>
                          <option value={8}>8 h</option>
                        </select>
                      </td>
                      <td className="ed-note">
                        max {hours(caps.dayMinutes)} h/zi, {hours(caps.weekMinutes)} h/săpt.
                      </td>
                      <td>
                        <Cell
                          value={t.specialty}
                          label={`Specialitate, ${t.name}`}
                          placeholder="necompletat"
                          parse={trimmed}
                          onCommit={(specialty) => onChange(updateTherapist(data, t.id, { specialty }))}
                        />
                      </td>
                      <td>
                        <Cell
                          value={t.room}
                          label={`Sală, ${t.name}`}
                          placeholder="necompletat"
                          parse={trimmed}
                          onCommit={(room) => onChange(updateTherapist(data, t.id, { room }))}
                        />
                      </td>
                      <td>
                        <RemoveButton id={`ed-del-t-${t.id}`} label={`Șterge terapeutul ${t.name}`} onClick={() => setConfirming(t.id)} />
                      </td>
                    </tr>
                    {confirming === t.id && (
                      <Confirm
                        cols={6}
                        action="Șterge terapeutul"
                        message={
                          `Ștergeți terapeutul ${t.name}? ` +
                          (n === 0
                            ? 'Nu are ședințe în orar.'
                            : `Are ${count(n, 'ședință', 'ședințe')} în orar, care ${one ? 'trece' : 'trec'} la Neplasate și ${one ? 'va fi reprogramată' : 'vor fi reprogramate'} la următoarea generare.`) +
                          ' Se șterg și compatibilitățile și blocajele lui.'
                        }
                        onConfirm={() => {
                          setConfirming(null)
                          onChange(removeTherapist(data, t.id))
                          document.getElementById(addId)?.focus()
                        }}
                        onCancel={() => {
                          setConfirming(null)
                          document.getElementById(`ed-del-t-${t.id}`)?.focus()
                        }}
                      />
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <button id={addId} type="button" className="btn ed-add" onClick={add}>
        Adaugă terapeut
      </button>
    </section>
  )
}

// ---------- Children and availability ----------

function Children({ data, week, onChange }: Props) {
  const [added, setAdded] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const head = useId()
  const hint = useId()
  const addId = useId()

  const add = () => {
    const r = addChild(data)
    setAdded(r.id)
    onChange(r.data)
  }

  return (
    <section className="ed-section" aria-labelledby={head}>
      <h2 id={head}>Copii și disponibilitate ({data.children.length})</h2>
      <p className="ed-hint" id={hint}>
        Scrieți intervalele ca în orar, de exemplu 8.00-12.00, sau pe scurt, 8-12, din 30 în 30 de minute. Mai multe
        intervale se despart prin virgulă: 8-12, 4-6. O oră de la 1 la 6 înseamnă după-amiaza (4-6 este 16.00-18.00).
        O celulă goală înseamnă că, în ziua aceea, copilul nu vine. La „Ore/săpt.” scrieți câte ore de terapie trebuie
        să aibă copilul în săptămână (de exemplu 10 sau 7,5); orarul care rămâne sub țintă primește un avertisment. La
        „Max./zi” scrieți câte ore de terapie poate avea copilul cel mult într-o zi (de exemplu 2); generatorul nu
        depășește această limită. La „Max. bloc” scrieți, în ore, cel mai lung șir de terapii una după alta, fără
        pauză, pe care îl poate face copilul (de exemplu 1,5 sau 2); o celulă goală înseamnă {hours(DEFAULT_MAX_BLOCK)} ore.
        Generatorul nu creează niciodată un bloc mai lung.
      </p>
      {data.children.length > 0 && (
        <div className="ed-scroll">
          <table className="ed-table">
            <thead>
              <tr>
                <th scope="col" className="ed-col-initials">Copil</th>
                {DAYS.map((d) => (
                  <th key={d} scope="col" className="ed-day">{DAY_NAMES[d]}</th>
                ))}
                <th scope="col" className="ed-col-hours">Ore/săpt.</th>
                <th scope="col" className="ed-col-hours">Max./zi</th>
                <th scope="col" className="ed-col-hours">Max. bloc</th>
                <th scope="col" className="ed-col-action"><span className="sr-only">Acțiuni</span></th>
              </tr>
            </thead>
            <tbody>
              {data.children.map((c) => {
                const list = sessionsOf(week, { childId: c.id })
                const solo = list.filter((s) => s.childIds.length === 1).length
                const group = list.length - solo
                const tooLong = overDailyMax(week, c)
                return (
                  <Fragment key={c.id}>
                    <tr>
                      <th scope="row" className="ed-rowhead">
                        <Cell
                          value={c.initials}
                          label={`Inițiale, ${c.initials}`}
                          autoSelect={added === c.id}
                          parse={(text) => parseName(text, data.children.filter((o) => o.id !== c.id).map((o) => o.initials), 'child')}
                          onCommit={(initials) => onChange(renameChild(data, c.id, initials))}
                        />
                      </th>
                      {DAYS.map((d) => (
                        <td key={d}>
                          <Cell
                            value={formatIntervals(c.availability.filter((w) => w.day === d))}
                            label={`${c.initials}, ${DAY_NAMES[d]}`}
                            placeholder="nu vine"
                            describedBy={hint}
                            parse={(text) => parseIntervals(text, d)}
                            onCommit={(windows) => onChange(setAvailability(data, c.id, d, windows))}
                          />
                        </td>
                      ))}
                      <td>
                        <Cell
                          value={c.weeklyMinutes ? hours(c.weeklyMinutes) : ''}
                          label={`${c.initials}, ținta de ore pe săptămână`}
                          placeholder="fără țintă"
                          describedBy={hint}
                          parse={parseWeeklyHours}
                          onCommit={(minutes) => onChange(setChildMinutes(data, c.id, 'weeklyMinutes', minutes))}
                        />
                      </td>
                      <td>
                        <Cell
                          value={c.dailyMaxMinutes ? hours(c.dailyMaxMinutes) : ''}
                          label={`${c.initials}, maximul de ore pe zi`}
                          placeholder="fără limită"
                          describedBy={hint}
                          parse={parseDailyHours}
                          onCommit={(minutes) => onChange(setChildMinutes(data, c.id, 'dailyMaxMinutes', minutes))}
                        />
                      </td>
                      <td>
                        <Cell
                          value={c.maxBlockMinutes ? hours(c.maxBlockMinutes) : ''}
                          label={`${c.initials}, cel mai lung bloc de terapie`}
                          placeholder={`${hours(DEFAULT_MAX_BLOCK)} h (implicit)`}
                          describedBy={hint}
                          parse={parseBlockHours}
                          onCommit={(minutes) => onChange(setChildMinutes(data, c.id, 'maxBlockMinutes', minutes))}
                        />
                      </td>
                      <td>
                        <RemoveButton id={`ed-del-c-${c.id}`} label={`Șterge copilul ${c.initials}`} onClick={() => setConfirming(c.id)} />
                      </td>
                    </tr>
                    {tooLong.length > 0 && (
                      <tr className="ed-warning">
                        <td colSpan={10}>
                          <ul>
                            {tooLong.map((m) => (
                              <li key={m}>{m}</li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                    {confirming === c.id && (
                      <Confirm
                        cols={10}
                        action="Șterge copilul"
                        message={[
                          `Ștergeți copilul ${c.initials}?`,
                          list.length === 0 && 'Nu apare în nicio ședință din orar.',
                          solo > 0 && `${solo === 1 ? 'Se șterge' : 'Se șterg'} ${count(solo, 'ședință', 'ședințe')} din orar.`,
                          group > 0 && `Este scos din ${count(group, 'ședință', 'ședințe')} de grup.`,
                          'Dispare și din compatibilități și din grupuri.',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onConfirm={() => {
                          setConfirming(null)
                          onChange(removeChild(data, c.id))
                          document.getElementById(addId)?.focus()
                        }}
                        onCancel={() => {
                          setConfirming(null)
                          document.getElementById(`ed-del-c-${c.id}`)?.focus()
                        }}
                      />
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <button id={addId} type="button" className="btn ed-add" onClick={add}>
        Adaugă copil
      </button>
    </section>
  )
}

// ---------- Compatibility matrix ----------

function Compatibility({ data, onChange }: Props) {
  const head = useId()
  const ready = data.therapists.length > 0 && data.children.length > 0
  return (
    <section className="ed-section" aria-labelledby={head}>
      <h2 id={head}>Compatibilități</h2>
      <p className="ed-hint">
        {ready
          ? 'Bifați terapeuții cu care poate lucra fiecare copil. Un copil fără nicio bifă nu poate fi programat.'
          : 'Adăugați cel puțin un terapeut și un copil ca să puteți bifa compatibilitățile.'}
      </p>
      {ready && (
        <div className="ed-scroll">
          <table className="ed-table ed-matrix">
            <thead>
              <tr>
                <th scope="col" className="ed-col-initials">Copil</th>
                {data.therapists.map((t) => (
                  <th key={t.id} scope="col" className="ed-therapist">{t.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.children.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="ed-rowhead">{c.initials}</th>
                  {data.therapists.map((t) => (
                    <td key={t.id}>
                      <label className="ed-check">
                        <input type="checkbox" checked={isCompat(data, c.id, t.id)} onChange={() => onChange(toggleCompat(data, c.id, t.id))} />
                        <span className="sr-only">{c.initials} poate lucra cu {t.name}</span>
                      </label>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ---------- Groups ----------

function Groups(props: Props) {
  const head = useId()
  return (
    <section className="ed-section" aria-labelledby={head}>
      <h2 id={head}>Grupuri</h2>
      <p className="ed-hint">
        Scrieți inițialele legate cu +, de exemplu A.C. + A.S. Pe ultimul rând, scrieți un grup nou și apăsați Enter.
      </p>
      <div className="ed-pair">
        <GroupList
          {...props}
          kind="allowed"
          title="Grupuri permise"
          hint="Copii care pot face terapie împreună, cu un terapeut compatibil cu toți. Generatorul le folosește doar când nu găsește alt loc."
        />
        <GroupList
          {...props}
          kind="forbidden"
          title="Grupuri interzise"
          hint="Copii care nu au voie să fie împreună în aceeași ședință."
        />
      </div>
    </section>
  )
}

function GroupList({ data, onChange, kind, title, hint }: Props & { kind: GroupKind; title: string; hint: string }) {
  const groups = data.groups[kind]
  const head = useId()
  const hintId = useId()
  const newId = useId()
  const set = (next: string[][]) => onChange(setGroups(data, kind, next))
  const parse = (text: string) => parseGroup(text, data.children)

  return (
    <div className="ed-sub" role="group" aria-labelledby={head}>
      <h3 id={head}>
        {title} ({groups.length})
      </h3>
      <p className="ed-hint" id={hintId}>{hint}</p>
      <table className="ed-table ed-groups">
        <thead>
          <tr>
            <th scope="col" className="ed-col-group">Copii</th>
            <th scope="col" className="ed-col-action"><span className="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g, i) => (
            <tr key={i}>
              <td>
                <Cell
                  value={formatGroup(g, data.children)}
                  label={`${title}, rândul ${i + 1}`}
                  describedBy={hintId}
                  parse={parse}
                  onCommit={(ids) => set(groups.map((x, j) => (j === i ? ids : x)))}
                />
              </td>
              <td>
                <RemoveButton
                  label={`Șterge grupul ${formatGroup(g, data.children)}`}
                  onClick={() => {
                    set(groups.filter((_, j) => j !== i))
                    document.getElementById(newId)?.focus()
                  }}
                />
              </td>
            </tr>
          ))}
          <tr className="ed-new">
            <td>
              <Cell id={newId} value="" label={`${title}, grup nou`} describedBy={hintId} placeholder="grup nou, de ex. A.C. + A.S." parse={parse} onCommit={(ids) => set([...groups, ids])} />
            </td>
            <td>
              <button type="button" className="ed-del" onClick={() => document.getElementById(newId)?.focus()}>
                Adaugă
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

// ---------- Shared pieces ----------

const trimmed = (text: string): Parsed<string> => ({ ok: true, value: text.trim() })

interface CellProps<T> {
  value: string
  label: string
  parse: (text: string) => Parsed<T>
  onCommit: (value: T) => void
  id?: string
  placeholder?: string
  describedBy?: string
  autoSelect?: boolean
}

/**
 * A sheet cell you type into. The draft is committed on Enter or when focus leaves, and only if
 * it parses; otherwise the cell keeps the draft and shows why. Escape restores the saved value.
 */
function Cell<T>({ value, label, parse, onCommit, id, placeholder, describedBy, autoSelect }: CellProps<T>) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const errorId = useId()
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (autoSelect) ref.current?.select()
  }, [autoSelect])

  const commit = () => {
    if (draft === null) return
    if (draft === value) return reset()
    const r = parse(draft)
    if (!r.ok) return setError(r.error)
    reset()
    onCommit(r.value)
  }
  const reset = () => {
    setDraft(null)
    setError(null)
  }

  return (
    <>
      <input
        ref={ref}
        id={id}
        className="ed-cell"
        value={draft ?? value}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={[error && errorId, describedBy].filter(Boolean).join(' ') || undefined}
        placeholder={placeholder}
        autoFocus={autoSelect}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape' && draft !== null) {
            e.stopPropagation()
            reset()
          }
        }}
      />
      {error && (
        <span id={errorId} className="ed-error" role="alert">
          {error}
        </span>
      )}
    </>
  )
}

function RemoveButton({ id, label, onClick }: { id?: string; label: string; onClick: () => void }) {
  return (
    <button id={id} type="button" className="ed-del" aria-label={label} onClick={onClick}>
      Șterge
    </button>
  )
}

interface ConfirmProps {
  cols: number
  message: string
  action: string
  onConfirm: () => void
  onCancel: () => void
}

/** Inline confirmation under a row, for removals that touch the week. Focus starts on Anulează. */
function Confirm({ cols, message, action, onConfirm, onCancel }: ConfirmProps) {
  const id = useId()
  return (
    <tr className="ed-confirm">
      <td colSpan={cols}>
        <div
          role="group"
          aria-labelledby={id}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              onCancel()
            }
          }}
        >
          <p id={id}>{message}</p>
          <div className="ed-confirm__actions">
            <button type="button" className="btn btn--danger" onClick={onConfirm}>
              {action}
            </button>
            <button type="button" className="btn" autoFocus onClick={onCancel}>
              Anulează
            </button>
          </div>
        </div>
      </td>
    </tr>
  )
}
