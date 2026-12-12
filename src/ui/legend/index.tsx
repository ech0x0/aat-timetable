// [swatch modifier, label]; the swatch draws the same fill and line as the grid cell it explains.
// "pauză" needs no key: the grid writes the word. An absence is the same red, labelled "Absent".
const ALWAYS: [string, string][] = [
  ['pinned', 'Fixată manual'],
  ['blocked', 'Blocat sau absent'],
]

const PROPOSAL: [string, string][] = [
  ['kept', 'Păstrată'],
  ['moved', 'Mutată'],
  ['ghost', 'Locul vechi'],
  ['uncovered', 'Neacoperită'],
]

/** A one-line key to the grid's colours, right above it. Proposal statuses show only while a proposal is open. */
export function Legend({ hasProposal }: { hasProposal: boolean }) {
  const items = hasProposal ? [...PROPOSAL, ...ALWAYS] : ALWAYS
  return (
    <section className="legend" aria-label="Legendă">
      <ul className="legend__list">
        {items.map(([kind, label]) => (
          <li key={kind} className="legend__item">
            <span className={`legend__swatch legend__swatch--${kind}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}
