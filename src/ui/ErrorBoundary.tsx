import { Component } from 'react'
import type { ReactNode } from 'react'
import { clearState } from '../state'

/**
 * Last line of defence: a render error would otherwise leave a blank page on every load, because the
 * state that caused it is stored. Offers to clear the stored data and start again from the demo.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  reset = () => {
    clearState()
    location.reload()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page">
      <aside className="uncovered" role="alert">
        <h2 className="uncovered__title">A apărut o eroare și orarul nu poate fi afișat.</h2>
        <p>
          Datele salvate în acest browser pot fi deteriorate, de exemplu după importul unui fișier neobișnuit. Resetarea
          le șterge și încarcă orarul demonstrativ.
        </p>
        <button className="btn" onClick={this.reset}>Resetează datele</button>
      </aside>
      </main>
    )
  }
}
