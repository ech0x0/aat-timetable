import { ErrorBoundary } from './ErrorBoundary'
import { Planner } from './proposal'

export default function App() {
  return (
    <ErrorBoundary>
      <Planner />
    </ErrorBoundary>
  )
}
