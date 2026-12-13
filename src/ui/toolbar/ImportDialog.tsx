import { useEffect, useRef, useState } from 'react'
import { importXlsx } from '../../excel'
import type { ImportResult } from '../../excel'
import { DEFAULT_SHEET } from './importPlan'
import type { ImportPlan } from './importPlan'

interface Props {
  plan: ImportPlan
  onImport: (result: ImportResult) => void
  onClose: () => void
}

/** Confirms the import (it replaces the current data) and asks which sheet or source to use. */
export function ImportDialog({ plan, onImport, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [choice, setChoice] = useState(plan.kind === 'pickSheet' ? plan.defaultSheet : 'full')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => ref.current?.showModal(), [])

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      onImport(
        plan.kind === 'ready' ? plan.result
        : plan.kind === 'ownEdited' ? (choice === 'orar' ? plan.orar : plan.full)
        : await importXlsx(plan.buf, choice),
      )
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} className="import-dialog" aria-labelledby="import-title" onClose={onClose}>
      <h2 id="import-title">Importă Excel</h2>
      {plan.kind === 'ownEdited' && (
        <fieldset>
          <legend>Foaia „Orar” a fost modificată față de datele salvate în fișier.</legend>
          <label>
            <input type="radio" name="source" checked={choice === 'full'} onChange={() => setChoice('full')} />
            Folosește datele complete (terapeuți, copii, compatibilități, grupuri, blocaje, ședințe)
          </label>
          <label>
            <input type="radio" name="source" checked={choice === 'orar'} onChange={() => setChoice('orar')} />
            Folosește foaia Orar pentru ședințe și blocaje (cu modificările din ea); restul datelor se iau din fișier
          </label>
        </fieldset>
      )}
      {plan.kind === 'pickSheet' && (
        <>
        <p className="import-dialog__note">
          Fișierul are {plan.sheets.length} foi și se importă una singură.{' '}
          {plan.defaultSheet === DEFAULT_SHEET
            ? `Am ales „${DEFAULT_SHEET}”, foaia cu orarul demonstrativ AAT; o puteți schimba mai jos.`
            : `Am ales prima foaie, „${plan.defaultSheet}”; o puteți schimba mai jos.`}
        </p>
        <p className="import-dialog__note">
          Formatul AAT nu conține grupurile și disponibilitatea copiilor: compatibilitățile se deduc din ședințe, iar restul se completează în fila Date.
        </p>
        <label>
          Foaia cu orarul{' '}
          <select value={choice} onChange={(e) => setChoice(e.target.value)}>
            {plan.sheets.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        </>
      )}
      <p>Importul înlocuiește datele și săptămâna de bază curente. Propunerea deschisă se închide.</p>
      {error && <p role="alert">{error}</p>}
      <div className="import-dialog__actions">
        <button className="btn" onClick={() => ref.current?.close()}>Anulează</button>
        <button className="btn btn--primary" aria-busy={busy} disabled={busy} onClick={confirm}>
          {busy ? 'Se importă…' : 'Importă'}
        </button>
      </div>
    </dialog>
  )
}
