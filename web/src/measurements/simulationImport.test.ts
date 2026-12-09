import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  closeSimulationImport,
  openSimulationImport,
  simulationImportOpen,
} from './simulationImport'

/**
 * The store itself is three lines; what it is worth testing for is that it is *shared*. The bug it
 * replaces was a per-mount `@import-simulation` handler, forgotten on five of the seven screens
 * that mount a `MeasurementChecklist` — so the button rendered, the tooltip was right and the click
 * did nothing. Anything reading this module sees the same flag, whichever screen opened it.
 */
describe('simulationImport', () => {
  beforeEach(() => closeSimulationImport())

  it('is closed until something opens it', () => {
    expect(simulationImportOpen.value).toBe(false)
  })

  it('is one flag, whoever opens and whoever closes it', () => {
    openSimulationImport()
    expect(simulationImportOpen.value).toBe(true)

    // Opening twice is not a toggle: two screens' checklists are mounted at once in a stacked
    // layout, and a second press must not close the dialog the first one opened.
    openSimulationImport()
    expect(simulationImportOpen.value).toBe(true)

    closeSimulationImport()
    expect(simulationImportOpen.value).toBe(false)
  })
})

/**
 * The oscilloscope's import, read as text because nothing in a `.vue` is testable here. Three
 * places have to agree or the button does the wrong thing: the checklist has to offer it on the
 * scope screen, App.vue has to open the scope's dialog and NOT the spectrum one (the spectrum one is
 * the `else`, so a scope kind falling through would import a spectrum the screen cannot draw), and
 * History details must not offer Re-analyse, which would open the spectrum's re-analysis on a
 * waveform.
 */
describe('the oscilloscope import is wired end to end', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('offers the Import button on an oscilloscope measurement', () => {
    // Both lists that carry the button: the checklist on the unported screens, the FFT drawer's table.
    for (const file of ['../components/MeasurementChecklist.vue', '../components/HistoryTable.vue']) {
      const list = read(file)
      const canImport = list.slice(list.indexOf('const canImport'), list.indexOf('const importsWhat'))
      expect(canImport, file).toContain('isOscilloscopeKind(currentKind.value)')
    }
  })

  it('opens the scope dialog on that kind, and the spectrum dialog not', () => {
    const app = read('../App.vue')
    expect(app).toMatch(/<ScopeSimulationImportDialog\s+:open="simulationImportOpen && isOscilloscopeKind\(currentType\?\.kind\)"/)
    const spectrum = app.slice(app.indexOf('<SimulationImportDialog'), app.indexOf(':measurement-type-id', app.indexOf('<SimulationImportDialog')))
    expect(spectrum).toContain('!isOscilloscopeKind(currentType?.kind)')
  })

  it('hands the dialog the trigger the screen shows', () => {
    const app = read('../App.vue')
    const dialog = app.slice(app.indexOf('<ScopeSimulationImportDialog'), app.indexOf('/>', app.indexOf('<ScopeSimulationImportDialog')))
    for (const ref of ['scopeTriggerKind', 'scopeTriggerSource', 'scopeTriggerLevelV', 'scopeTriggerHysteresisV'])
      expect(dialog).toContain(ref)
  })

  it('offers no Re-analyse on an imported waveform', () => {
    const history = read('../components/MeasurementHistoryPanel.vue')
    const line = history.split('\n').find((l) => l.startsWith('const canReanalyze')) ?? ''
    expect(line).toContain('!isOscilloscopeKind(currentKind.value)')
    const table = read('../components/HistoryTable.vue')
    const tableLine = table.split('\n').find((l) => l.startsWith('const canReanalyseKind')) ?? ''
    expect(tableLine).toContain('!isOscilloscopeKind(currentKind.value)')
  })
})
