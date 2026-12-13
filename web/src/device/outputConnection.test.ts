import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BALANCED_GAIN_DB, generatorLevelRangesDbv, outputConnectionLabel } from './outputConnection'
import { generatorCeilingProblem } from '../measurements/levelMode'
import { genericSettingsRows } from '../report/builders/generic'

const QA403 = [-12, -2, 8, 18]

describe('the generator level ladder', () => {
  it('is the device ladder single-ended', () => {
    expect(generatorLevelRangesDbv(QA403, false)).toEqual(QA403)
  })

  it('is 6.02 dB higher balanced, so +24 dBV is playable and +24.1 is not', () => {
    const balanced = generatorLevelRangesDbv(QA403, true)!
    expect(Math.max(...balanced)).toBeCloseTo(24.0206, 4)
    expect(generatorCeilingProblem(20, QA403)).not.toBeNull()
    expect(generatorCeilingProblem(20, balanced)).toBeNull()
    expect(generatorCeilingProblem(24, balanced)).toBeNull()
    expect(generatorCeilingProblem(24.1, balanced)).not.toBeNull()
  })

  it('passes an unknown ladder through as unknown', () => {
    expect(generatorLevelRangesDbv(null, true)).toBeNull()
    expect(generatorLevelRangesDbv(undefined, true)).toBeUndefined()
  })

  it('is 20·log10(2)', () => {
    expect(BALANCED_GAIN_DB).toBeCloseTo(6.0206, 4)
  })
})

describe('the status bar chip', () => {
  it('says which connection is in force', () => {
    expect(outputConnectionLabel(true).chip).toBe('bal')
    expect(outputConnectionLabel(false).chip).toBe('unbal')
    expect(outputConnectionLabel(false).title).toContain('6.02 dB')
  })

  it('is drawn only where the analyzer can be balanced, and hands every panel the shifted ladder', () => {
    const bar = readFileSync(new URL('../components/DeviceStatusBar.vue', import.meta.url), 'utf8')
    expect(bar).toContain('v-if="status?.supportsBalancedOutput"')
    const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
    // The raw ladder is a single-ended ceiling; a panel bound to it would refuse +24 dBV balanced.
    expect(app).not.toContain(':output-ranges-dbv="ranges?.outputRangesDbv"')
    expect(app).toContain(':output-ranges-dbv="generatorLevelRanges"')
  })
})

describe('a report', () => {
  it('names the connection a result was taken through, and says nothing where none was stored', () => {
    expect(genericSettingsRows(JSON.stringify({ outputBalanced: true }))).toEqual([
      { label: 'Output connection', value: 'Balanced (levels between OUT+ and OUT−)' },
    ])
    expect(genericSettingsRows(JSON.stringify({ outputBalanced: false }))[0].value).toBe('Unbalanced (levels on OUT+)')
    expect(genericSettingsRows(JSON.stringify({ outputBalanced: null }))).toEqual([])
  })
})
