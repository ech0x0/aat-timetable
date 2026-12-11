import { useState } from 'react'
import { DAY_NAMES, DAYS } from '../../model'
import type { Day, PlannerData } from '../../model'
import { isAbsent } from '../../state'

interface Props {
  data: PlannerData
  hasProposal: boolean
  onToggleAbsent: (therapistId: string, day: Day) => void
  onGenerate: () => void
  onApprove: () => void
  onDiscard: () => void
}

/** Top bar: mark a therapist absent on a day, then generate, approve or discard the proposal. */
export function Toolbar({ data, hasProposal, onToggleAbsent, onGenerate, onApprove, onDiscard }: Props) {
  const [therapistId, setTherapistId] = useState(data.therapists[0]?.id ?? '')
  const [day, setDay] = useState<Day>(0)
  const absent = isAbsent(data, therapistId, day)

  return (
    <header className="toolbar">
      <h1>Orar AAT</h1>
      <div className="toolbar__group">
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
    </header>
  )
}
