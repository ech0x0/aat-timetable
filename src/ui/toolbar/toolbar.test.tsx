import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoData, demoWeek } from '../../model'
import { Toolbar } from '.'

const render = (keepTherapist: boolean) => renderToStaticMarkup(
  <Toolbar
    data={demoData} hasProposal={false} view="usual" absentWeek={() => null} generating={false}
    exportWeek={demoWeek} exportData={demoData} onImport={() => {}} onResetDemo={() => {}} onToggleAbsent={() => {}}
    onTogglePause={() => {}} onGenerate={() => {}} onOptimize={() => {}} onApprove={() => {}} onDiscard={() => {}} onNotify={() => {}}
    keepTherapist={keepTherapist} onKeepTherapist={() => {}}
  />,
)

describe('Păstrează terapeutul copilului', () => {
  it('shows the checkbox beside Optimizează, ticked or not as saved, with a title that explains it', () => {
    const on = render(true)
    expect(on).toMatch(/Optimizează<\/button><label class="toolbar__check" title="Bifat, Optimizează nu dă nicio ședință altui terapeut[^"]*"><input type="checkbox" checked=""\/>Păstrează terapeutul copilului/)
    expect(render(false)).toMatch(/<input type="checkbox"\/>Păstrează terapeutul copilului/)
  })
})
