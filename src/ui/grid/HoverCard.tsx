import { useLayoutEffect, useRef, useState } from 'react'
import type { ReasonCode } from '../../model'
import { MOVED_REASONS, REASONS, REASON_TAGS } from '../reasons'

export interface CardInfo {
  /** The session as written in the cell: "9.00-10.00 D.B.". */
  title: string
  day: string
  /** Proposal status of the cell, or 'pinned' for a session placed by hand; none for others in the base week. */
  status?: 'kept' | 'moved' | 'ghost' | 'uncovered' | 'pinned'
  rows: [string, string][]
  reasons?: ReasonCode[]
}

const STATUS_LABEL: Record<NonNullable<CardInfo['status']>, string> = {
  kept: 'Păstrată',
  moved: 'Mutată',
  ghost: 'Locul vechi',
  uncovered: 'Neplasată',
  pinned: 'Fixată manual',
}

const GAP = 6 // px between the cell and the card
const EDGE = 8 // px kept free along the window's edges

/**
 * Details of the session cell under the pointer: who, where, how long, where it moved from or to,
 * and why it could not be placed. It sits under the cell, or above it when there is no room below.
 * Pointer only: the same facts are in the cell's text and the uncovered panel for everyone else.
 */
export function HoverCard({ info, rect }: { info: CardInfo; rect: DOMRect }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    // The visible area, without the page's scrollbars.
    const { clientWidth: vw, clientHeight: vh } = document.documentElement
    const below = rect.bottom + GAP
    const top = below + height <= vh - EDGE ? below : Math.max(EDGE, rect.top - GAP - height)
    const left = Math.min(Math.max(EDGE, rect.left), vw - width - EDGE)
    setPos({ left, top })
  }, [info, rect])

  return (
    <div
      ref={ref}
      className="hovercard"
      role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0, visibility: 'hidden' }}
    >
      <div className="hovercard__head">
        <span className="hovercard__title">{info.title}</span>
        {info.status && (
          <span className={`hovercard__status hovercard__status--${info.status}`}>{STATUS_LABEL[info.status]}</span>
        )}
      </div>
      <p className="hovercard__day">{info.day}</p>
      <dl className="hovercard__rows">
        {info.rows.map(([k, v]) => (
          <div key={k} className="hovercard__row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {info.reasons && info.reasons.length > 0 && (
        <ul className="hovercard__reasons">
          {info.reasons.map((r) => (
            <li key={r}>
              <span className="chip">{REASON_TAGS[r]}</span> {(info.status === 'moved' && MOVED_REASONS[r]) || REASONS[r]}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
