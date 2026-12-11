import { demoData, demoWeek } from '../model'
import { Grid } from './grid'

export default function App() {
  return (
    <main>
      <h1>Orar AAT</h1>
      <Grid data={demoData} week={demoWeek} />
    </main>
  )
}
