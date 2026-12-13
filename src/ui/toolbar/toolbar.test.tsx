import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { demoData, demoWeek } from '../../model'
import { Toolbar } from '.'

const render = (keepTherapist: boolean, undoLabel: string | null = null) => renderToStaticMarkup(
  <Toolbar
    data={demoData} hasProposal={false} view="usual" absentWeek={() => null} generating={false}
    exportWeek={demoWeek} exportData={demoData} onImport={() => {}} onResetDemo={() => {}} onToggleAbsent={() => {}}
    onGenerate={() => {}} onOptimize={() => {}} onApprove={() => {}} onDiscard={() => {}} onNotify={() => {}}
    keepTherapist={keepTherapist} onKeepTherapist={() => {}}
    undoLabel={undoLabel} redoLabel={null} onUndo={() => {}} onRedo={() => {}}
  />,
)

describe('absence picker', () => {
  it('lists children in their own group, and has no pause button', () => {
    const html = render(true)
    expect(html).toContain('<optgroup label="Copii"><option value="child:ac">A.C.</option>')
    expect(html).not.toMatch(/Adaugă pauză|Scoate pauza/)
  })
})

describe('Păstrează terapeutul copilului', () => {
  it('shows the checkbox beside Optimizează, ticked or not as saved, with a title that explains it', () => {
    const on = render(true)
    expect(on).toMatch(/Optimizează<\/button><label class="toolbar__check" title="Bifat, Optimizează nu dă nicio ședință altui terapeut[^"]*"><input type="checkbox" checked=""\/>Păstrează terapeutul copilului/)
    expect(render(false)).toMatch(/<input type="checkbox"\/>Păstrează terapeutul copilului/)
  })
})

describe('Anulează and Refă', () => {
  it('name the step in their title, and are disabled when there is nothing to undo or redo', () => {
    const html = render(true, 'absența lui L. marți')
    expect(html).toContain('title="Anulează: absența lui L. marți (Ctrl+Z)"')
    expect(html).toMatch(/<button class="btn" disabled="" title="Nu este nimic de refăcut"[^>]*>Refă<\/button>/)
  })
})

describe('Echilibrează', () => {
  const html = (hasProposal: boolean) => renderToStaticMarkup(
    <Toolbar
      data={demoData} hasProposal={hasProposal} view="usual" absentWeek={() => null} generating={false}
      exportWeek={demoWeek} exportData={demoData} onImport={() => {}} onResetDemo={() => {}} onToggleAbsent={() => {}}
      onGenerate={() => {}} onOptimize={() => {}} onBalance={() => {}} onApprove={() => {}} onDiscard={() => {}} onNotify={() => {}}
      keepTherapist onKeepTherapist={() => {}} undoLabel={null} redoLabel={null} onUndo={() => {}} onRedo={() => {}}
    />,
  )

  it('sits beside Optimizează and explains itself; with a proposal open, Păstrează terapeutul copilului is hidden', () => {
    expect(html(false)).toMatch(/title="Împarte orele terapeuților mai echilibrat și rezolvă avertismentele: [^"]*">Echilibrează<\/button><button[^>]*>Optimizează/)
    expect(html(true)).not.toMatch(/Echilibrează|Păstrează terapeutul copilului/)
  })
})
