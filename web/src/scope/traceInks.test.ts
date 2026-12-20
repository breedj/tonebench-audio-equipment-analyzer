import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LINE_ROLES, chosenLineColor } from '../charts/lineStyles'
import { referenceInk } from './references'
import { scopeInks, storedCaptureInk, storedCaptureSwatch } from './traceInks'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the oscilloscope inks', () => {
  // Written out rather than imported: what is pinned is that a bench which never opens the Chart
  // lines page draws the scope exactly as before.
  it('are the constants the chart drew with, in both themes', () => {
    for (const dark of [false, true]) {
      const inks = scopeInks(dark, {}, {})
      expect(inks.channel).toEqual(['#3b82f6', '#f97316'])
      expect(inks.residual).toEqual(['#93c5fd', '#fdba74'])
      expect(inks.residualDash).toEqual([[4, 3], [4, 3]])
      expect(inks.math).toEqual(['#a855f7', '#ec4899'])
      expect(inks.mathDash).toEqual([undefined, [7, 4]])
      expect(inks.reference).toEqual(['#0d9488', '#65a30d'])
      expect(inks.mask).toBe('#ea580c')
    }
    expect(scopeInks(false, {}, {}).xy).toBe('#0f766e')
    expect(scopeInks(true, {}, {}).xy).toBe('#2dd4bf')
  })

  it('never dash a captured trace, a stored one or the mask', () => {
    // Joost, 2026-11-21: a dash beats against the sample grid and shimmers as the window moves.
    for (const role of ['scope.left', 'scope.right', 'scope.ref.left', 'scope.ref.right', 'scope.mask', 'scope.xy']) {
      expect(LINE_ROLES[role].colourOnly).toBe(true)
      expect(LINE_ROLES[role].dash).toBe('solid')
    }
    const inks = scopeInks(false, { 'scope.left': { dash: 'dotted' } }, { 'scope.right': { dash: 'dashed' } })
    expect(inks.channel).toEqual(['#3b82f6', '#f97316'])
  })

  it('take a colour from the measurement, then the bench, then the built-in', () => {
    const bench = { 'scope.left': { light: '#111111', dark: '#222222' }, 'scope.math.2': { dash: 'solid' as const } }
    expect(scopeInks(false, bench, {}).channel[0]).toBe('#111111')
    expect(scopeInks(true, bench, {}).channel[0]).toBe('#222222')
    expect(scopeInks(true, bench, { 'scope.left': { color: '#333333' } }).channel[0]).toBe('#333333')
    expect(scopeInks(false, bench, {}).mathDash[1]).toBeUndefined()
  })
})

describe('a stored capture', () => {
  const inks = scopeInks(false, {}, {})
  const overlays = [7, 8, 9].map((id) => ({ id, visible: id !== 8, scopeRecord: {}, detail: { kind: 'Oscilloscope' } }))

  it('keeps its own colour on both channels, else its channel’s lifted by run', () => {
    expect(storedCaptureInk(5, 0, 2, inks, {})).toBe(referenceInk(0, 2))
    expect(storedCaptureInk(5, 1, 2, inks, {})).toBe(referenceInk(1, 2))
    const own = { 'result:5:run': { color: '#abcdef' } }
    expect(storedCaptureInk(5, 0, 2, inks, own)).toBe('#abcdef')
    expect(storedCaptureInk(5, 1, 3, inks, own)).toBe('#abcdef')
  })

  it('is numbered the way the chart numbers it, and has no swatch while hidden', () => {
    expect(storedCaptureSwatch(overlays, 7, true, inks, {})).toBe(referenceInk(0, 1))
    expect(storedCaptureSwatch(overlays, 9, true, inks, {})).toBe(referenceInk(0, 2))
    expect(storedCaptureSwatch(overlays, 7, false, inks, {})).toBe(referenceInk(0, 0))
    expect(storedCaptureSwatch(overlays, 8, true, inks, {})).toBeNull()
  })
})

describe('the eye view', () => {
  it('keeps its own shade until somebody chooses a colour', () => {
    expect(chosenLineColor('scope.left', false, {}, {})).toBeNull()
    expect(chosenLineColor('scope.left', true, { 'scope.left': { dark: '#123456' } }, {})).toBe('#123456')
    expect(chosenLineColor('scope.left', false, { 'scope.left': { dark: '#123456' } }, {})).toBeNull()
    expect(chosenLineColor('scope.left', false, {}, { 'scope.left': { color: '#654321' } })).toBe('#654321')
  })
})

describe('every scope component', () => {
  // A colour written out in one of them is a trace on screen in one colour and its name on a chip
  // or in a dialog in another -- the card's math inks were, until 2026-12-20.
  it('reads its trace inks rather than spelling them', () => {
    for (const file of [
      '../components/OscilloscopeScreenChart.vue',
      '../components/ScopeChartChrome.vue',
      '../components/ScopeOverviewStrip.vue',
      '../components/ScopeMathDialog.vue',
      '../components/ScopeMathFigure.vue',
      '../components/ScopeMeasurementPickerDialog.vue',
    ]) {
      const text = read(file)
      for (const ink of ['#3b82f6', '#f97316', '#a855f7', '#ec4899', '#7c3aed', '#db2777', '#93c5fd', '#fdba74', '#ea580c'])
        expect(text, `${file} spells ${ink}`).not.toContain(ink)
    }
  })
})
