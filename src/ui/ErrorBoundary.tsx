import { Component } from 'react'
import type { ReactNode } from 'react'
import { clearState, fetchRemote, initialState, putRemote } from '../state'

/**
 * Last line of defence: a render error would otherwise leave a blank page on every load, because the
 * state that caused it is stored. Offers to clear the stored data and start again from the demo.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // The shared copy on the server would bring the same state back, so it is replaced too; the server keeps older versions.
  reset = async () => {
    clearState()
    const r = await fetchRemote()
    if (typeof r === 'object') await putRemote(r.version, initialState())
    location.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page">
      <aside className="uncovered" role="alert">
        <h2 className="uncovered__title">A apărut o eroare și orarul nu poate fi afișat.</h2>
        <p>
          Datele salvate pot fi deteriorate, de exemplu după importul unui fișier neobișnuit. Resetarea le înlocuiește cu
          orarul demonstrativ, pentru toți cei care folosesc aplicația; versiunile anterioare rămân păstrate pe server.
        </p>
        <button className="btn" onClick={() => void this.reset()}>Resetează datele</button>
      </aside>
      </main>
    )
  }
}
