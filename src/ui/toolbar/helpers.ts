import type { Day } from '../../model'

/**
 * What the absence button does with the picked days: when every one is already absent it clears them all,
 * otherwise it marks the ones not yet absent (and leaves the absent ones as they are).
 */
export function absenceDays(picked: Day[], absent: (day: Day) => boolean): { clear: boolean; days: Day[] } {
  const free = picked.filter((d) => !absent(d))
  return free.length ? { clear: false, days: free } : { clear: true, days: picked }
}

/** Today as YYYY-MM-DD, for file names. */
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Hands a blob to the browser as a download named `name`. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'> & { target: EventTarget | null }

/**
 * What a key press asks of the history: Ctrl+Z (⌘Z) undoes, Ctrl+Y and Ctrl+Shift+Z redo. Null while typing
 * (in a field, a list or editable text, which keep their own undo) or inside a dialog.
 */
export function historyKey(e: Keys): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null
  const el = e.target as { isContentEditable?: boolean; closest?: (selector: string) => unknown } | null
  if (el?.isContentEditable || el?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog')) return null
  const key = e.key.toLowerCase()
  if (key === 'z') return e.shiftKey ? 'redo' : 'undo'
  return key === 'y' && !e.shiftKey ? 'redo' : null
}
