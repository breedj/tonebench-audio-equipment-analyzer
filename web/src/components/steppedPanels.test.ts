import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Text audits of the four stepped panels -- nothing in a `.vue` is testable here, and each of these
 * is a rule the panel has to share with the server or with the other three panels, where a copy
 * that quietly does something else is exactly how a panel comes to accept a run the server
 * refuses, or to count points the run does not measure.
 */
const panel = (name: string): string => readFileSync(resolve(__dirname, `${name}.vue`), 'utf8')

const STEPPED = ['SteppedResponseConfigPanel', 'CrosstalkConfigPanel', 'OutputImpedanceConfigPanel', 'ImpedanceConfigPanel']

describe('the stepped panels', () => {
  it.each(STEPPED)('%s counts its grid through the de-duplicated helper', (name) => {
    const text = panel(name)
    expect(text).toMatch(/steppedGrid(Hz|Of)\(form\.startFreqHz, form\.endFreqHz, form\.stepsPerOctave,/)
    // A bare logPerOctave counts a sub-octave span's clamped end several times over.
    expect(text).not.toMatch(/logPerOctave\(form\.startFreqHz/)
  })

  it.each(['SteppedResponseConfigPanel', 'CrosstalkConfigPanel', 'OutputImpedanceConfigPanel'])(
    '%s refuses a generator level above the bench, as the server does',
    (name) => {
      const text = panel(name)
      expect(text).toContain('levelAboveCeiling(form.level, props.outputRangesDbv)')
      expect(text).toContain('outputRangesDbv?: readonly number[] | null')
    },
  )

  it('App.vue hands each of the three its bench ranges', () => {
    const app = readFileSync(resolve(__dirname, '../App.vue'), 'utf8')
    for (const ref of ['steppedResponseConfigPanel', 'crosstalkConfigPanel', 'outputImpedanceConfigPanel']) {
      const start = app.indexOf(`ref="${ref}"`)
      expect(start).toBeGreaterThan(0)
      const tag = app.slice(start, app.indexOf('/>', start))
      expect(tag).toContain(':output-ranges-dbv="ranges?.outputRangesDbv"')
    }
  })

  it('the stepped impedance estimate, floor and record sizes follow Adaptive resolution', () => {
    // Off changed only the rate until 2026-12-05: everything else went on describing an adaptive run.
    const text = panel('ImpedanceConfigPanel')
    for (const name of ['steppedMinFreqHz', 'steppedFftRange', 'steppedDurationLabel']) {
      const start = text.indexOf(`const ${name} = computed(`)
      expect(start, name).toBeGreaterThan(0)
      const ends = ['\n)\n', '\n})\n'].map((e) => text.indexOf(e, start)).filter((i) => i > 0)
      const body = text.slice(start, Math.min(...ends))
      expect(body, name).toContain('form.adaptiveResolution')
      expect(body, name).toContain('steppedFixedAnalysis.value.fftSize')
    }
  })
})
