import { demoData, demoWeek } from '../model/demo'
import type { PlannerData, Proposal, Week } from '../model/types'

export interface AppState {
  data: PlannerData
  week: Week
  proposal: Proposal | null
}

const KEY = 'aat-orar-v1'

export const initialState = (): AppState => ({ data: demoData, week: demoWeek, proposal: null })

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as AppState) : initialState()
  } catch {
    return initialState()
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(KEY, JSON.stringify(state))
}
