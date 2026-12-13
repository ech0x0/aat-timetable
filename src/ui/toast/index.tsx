import { useCallback, useEffect, useRef, useState } from 'react'

export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: number
  text: string
  /** `error` stays longer and is announced at once; `ok` is a quiet confirmation. */
  tone?: 'ok' | 'error'
  actions?: ToastAction[]
}

export type ShowToast = (toast: Omit<Toast, 'id'>) => void

const MAX = 3

/** A toast's kind is its text before the first colon ("Absență marcată în săptămâna curentă: …"), or none. */
const kindOf = (t: Pick<Toast, 'text'>) => (t.text.includes(':') ? t.text.slice(0, t.text.indexOf(':')) : null)

/**
 * The list with `toast` added at the bottom: it replaces older toasts of its kind (their "Anulează" no longer
 * works once a newer action changed the week), and the oldest goes past three.
 */
export function addToast(list: Toast[], toast: Toast): Toast[] {
  const kind = kindOf(toast)
  return [...list.filter((t) => kind === null || kindOf(t) !== kind), toast].slice(-MAX)
}

/** Toast list state: `show` adds one (see addToast), `dismiss` removes one. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(1)
  const show: ShowToast = useCallback((t) => {
    const id = next.current++
    setToasts((list) => addToast(list, { ...t, id }))
  }, [])
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  return { toasts, show, dismiss }
}

/**
 * Short messages at the bottom of the window after an action: what happened, plus "Anulează" or a
 * next step. Each closes by itself after a few seconds, but not while the pointer or focus is on it.
 */
export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div className="toasts" role="region" aria-label="Notificări">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  )
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const life = toast.tone === 'error' ? 10000 : 6000

  // Leave with a short fade, then go.
  const close = useCallback(() => setLeaving(true), [])
  useEffect(() => {
    if (!leaving) return
    const t = window.setTimeout(onDismiss, 180)
    return () => window.clearTimeout(t)
  }, [leaving, onDismiss])
  useEffect(() => {
    if (paused || leaving) return
    const t = window.setTimeout(close, life)
    return () => window.clearTimeout(t)
  }, [paused, leaving, life, close])

  return (
    <div
      className={`toast${toast.tone === 'error' ? ' toast--error' : ''}${leaving ? ' toast--leaving' : ''}`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast__icon" aria-hidden="true">{toast.tone === 'error' ? '!' : '✓'}</span>
      <p className="toast__text">{toast.text}</p>
      {toast.actions?.map((a) => (
        <button
          key={a.label}
          className="toast__action"
          onClick={() => {
            a.run()
            close()
          }}
        >
          {a.label}
        </button>
      ))}
      <button className="toast__close" aria-label="Închide notificarea" onClick={close}>
        ×
      </button>
    </div>
  )
}
