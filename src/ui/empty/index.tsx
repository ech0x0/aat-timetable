import type { PlannerData, Week } from '../../model'

/**
 * Shown in place of an empty timetable: no therapists, or a week with no sessions.
 * Renders nothing when there is something to show.
 */
export function EmptyState({ data, week }: { data: PlannerData; week: Week }) {
  const noTherapists = data.therapists.length === 0
  if (!noTherapists && week.sessions.length + (week.unplaced?.length ?? 0) > 0) return null
  return (
    <section className="empty" aria-labelledby="empty-title">
      <h2 id="empty-title">{noTherapists ? 'Nu există terapeuți.' : 'Săptămâna nu are nicio ședință.'}</h2>
      <p>
        Încărcați un orar cu <strong>Importă Excel</strong> din bara de sus, sau completați terapeuții, copiii și
        compatibilitățile în fila <strong>Date</strong>. Pentru o încercare rapidă, alegeți unul dintre demo-uri.
      </p>
    </section>
  )
}
