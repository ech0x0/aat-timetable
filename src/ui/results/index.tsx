import { useEffect, useRef, useState } from 'react'
import type { Proposal, ProposalStatus } from '../../model'
import { moves, placedSessions } from '../../model'

/** Which proposal status the grid brings forward (the others are dimmed), or none. */
export type StatusFocus = ProposalStatus | null

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A number that counts up to `value` (from 0 on first show, then from the last value).
 * Screen readers get the final value only; the moving digits are hidden from them.
 */
export function NumberTicker({ value, duration = 700 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0))
  const from = useRef(shown)

  useEffect(() => {
    if (reducedMotion() || typeof requestAnimationFrame !== 'function') {
      setShown(value)
      from.current = value
      return
    }
    const start = performance.now()
    const begin = from.current
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - (1 - t) ** 3 // ease-out cubic
      const n = Math.round(begin + (value - begin) * eased)
      setShown(n)
      from.current = n
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </>
  )
}

// [status, label, what the grid shows when this tile is picked]
const TILES: [ProposalStatus, string, string][] = [
  ['kept', 'Păstrate', 'ședințele rămase la locul lor'],
  ['moved', 'Mutate', 'ședințele mutate și locul lor vechi'],
  ['uncovered', 'Neacoperite', 'ședințele care nu au putut fi plasate'],
]

interface Props {
  proposal: Proposal
  focus: StatusFocus
  onFocus: (focus: StatusFocus) => void
}

/**
 * The proposal at a glance: three counters (kept, moved, uncovered). Picking one brings those
 * sessions forward in the grid and dims the rest; picking it again shows everything.
 */
export function ResultsBar({ proposal, focus, onFocus }: Props) {
  // Sessions, not items: the generator can join several items into one session (see moves).
  const placed = placedSessions(proposal).length
  const moved = moves(proposal).size
  const count = (status: ProposalStatus) =>
    status === 'moved' ? moved : status === 'kept' ? placed - moved : proposal.filter((i) => i.status === status).length
  return (
    <section className="results" aria-labelledby="results-title">
      <h2 className="results__title" id="results-title">Rezultatul generării</h2>
      <div className="results__tiles" role="group" aria-label="Evidențiază în orar">
        {TILES.map(([status, label, shows]) => {
          const n = count(status)
          return (
            <button
              key={status}
              className={`results__tile results__tile--${status}${n ? '' : ' results__tile--zero'}`}
              aria-pressed={focus === status}
              title={focus === status ? 'Arată toate ședințele' : `Evidențiază ${shows}`}
              onClick={() => onFocus(focus === status ? null : status)}
            >
              <span className="results__count">
                <NumberTicker value={n} />
              </span>
              <span className="results__label">{label}</span>
            </button>
          )
        })}
      </div>
      <p className="results__hint">
        {focus ? 'Apăsați din nou pe număr pentru a vedea toate ședințele.' : 'Apăsați pe un număr pentru a evidenția acele ședințe în orar.'}
      </p>
    </section>
  )
}
