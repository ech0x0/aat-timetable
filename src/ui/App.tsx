import { demoData, demoWeek } from '../model'

export default function App() {
  return (
    <main>
      <h1>Orar AAT</h1>
      <p>
        Aplicația este în lucru. Săptămâna demo: {demoData.therapists.length} terapeuți,{' '}
        {demoData.children.length} copii, {demoWeek.sessions.length} ședințe.
      </p>
    </main>
  )
}
