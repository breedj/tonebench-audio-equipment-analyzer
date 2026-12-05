import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { chirpEndHz } from './stimulusCeiling'

describe('where a sweep ends', () => {
  it('runs to 0.98 of Nyquist on one rate', () => {
    expect(chirpEndHz(192_000, 0)).toBeCloseTo(94_080, 9)
    expect(chirpEndHz(48_000, null)).toBeCloseTo(23_520, 9)
  })

  it('stops at 0.8 of a slower generator\'s Nyquist', () => {
    expect(chirpEndHz(192_000, 48_000)).toBeCloseTo(19_200, 9)
    expect(chirpEndHz(96_000, 44_100)).toBeCloseTo(17_640, 9)
  })

  it('is untouched by a generator at or above the capture rate', () => {
    expect(chirpEndHz(48_000, 48_000)).toBeCloseTo(23_520, 9)
    expect(chirpEndHz(48_000, 192_000)).toBeCloseTo(23_520, 9)
  })

  // A rule the panels do not read is a rule a split bench still meets as a 400.
  it.each(['FrequencyResponseConfigPanel', 'ImpulseResponseConfigPanel', 'ImpedanceConfigPanel'])(
    '%s takes its decade rule through it, with the pinned generator rate',
    (panel) => {
      const source = readFileSync(fileURLToPath(new URL(`../components/${panel}.vue`, import.meta.url)), 'utf8')
      expect(source).toMatch(/(chirpEndHz|sweepEndHz)\(.*props\.generatorRateOverrideHz\)/)
    },
  )
})
