import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import { sweepReadoutChips } from './readoutChips'
import { formatDistortion, sweepMetricColumnColors, sweepMetricColumns, sweepMetricRow } from './readings'
import { parseSweepAxisDrafts, sweepAxisDraftsOf } from './setAxis'

function point(overrides: Partial<ThdSweepPoint> = {}): ThdSweepPoint {
  return {
    freqHz: 1000,
    channel: 0,
    fundamentalDbv: -20,
    gainDb: -0.3,
    powerWatt: 0.00125,
    thdPercent: 0.4,
    thdNPercent: 0.5,
    snrDb: 90,
    harmonicPercent: [0.3, 0.1, 0.02, 0.001],
    d6PlusPercent: 0.005,
    noisePercent: 0.001,
    generatorDbv: -20,
    previewFft: null,
    previewScope: null,
    normalizedThdPercent: 0.52,
    normalizedHarmonicPercent: [0.5, 0.12, null, null],
    normalizedD6PlusPercent: null,
    ...overrides,
  }
}

describe('sweepReadoutChips', () => {
  it('reads THD, THD+N and SINAD at the point, untagged for a mono sweep', () => {
    const chips = sweepReadoutChips(point(), null, 'Conventional', 'thd', 'percent', 'frequency')
    expect(chips.map((c) => c.label)).toEqual(['THD', 'THD+N', 'SINAD'])
    expect(chips.every((c) => c.channel === null)).toBe(true)
    expect(chips[0].value).toBe('0.40%')
    expect(chips[1].value).toBe('0.50%')
    // -20·log10(0.005) = 46.02 dB
    expect(chips[2].value).toBe('46.0 dB')
    expect(chips[0].at).toBe('@ 1.00 kHz')
  })

  it('writes each figure as the readings table writes the same cell', () => {
    const p = point()
    for (const unit of ['percent', 'db'] as const) {
      const row = sweepMetricRow(p, 'Conventional', 'frequency', unit, 8, 'thd')
      const columns = sweepMetricColumns('Conventional', 'thd', 'frequency')
      const chips = sweepReadoutChips(p, null, 'Conventional', 'thd', unit, 'frequency')
      expect(chips[0].value).toBe(row[columns.indexOf('THD')])
      expect(chips[1].value).toBe(row[columns.indexOf('THD+N')])
    }
  })

  it('tags the channel only when both are read', () => {
    const chips = sweepReadoutChips(point(), point({ channel: 1, thdPercent: 0.2 }), 'Conventional', 'thd', 'percent', 'frequency')
    expect(chips.map((c) => `${c.channel} ${c.label}`)).toEqual(['L THD', 'L THD+N', 'L SINAD', 'R THD', 'R THD+N', 'R SINAD'])
  })

  it('offers IMD alone on the IMD screen, an IMD point carrying no THD+N', () => {
    const chips = sweepReadoutChips(point(), null, 'Conventional', 'imd', 'percent', 'outputVolt')
    expect(chips.map((c) => c.label)).toEqual(['IMD'])
  })

  it('names a frequency-normalized run nTHD and reads its own figure', () => {
    const chips = sweepReadoutChips(point(), null, 'FrequencyNormalized', 'thd', 'percent', 'frequency')
    expect(chips[0].label).toBe('nTHD')
    expect(chips[0].value).toBe(formatDistortion(0.52, 'percent', -0.3))
  })

  it('is empty with nothing selected', () => {
    expect(sweepReadoutChips(null, null, 'Conventional', 'thd', 'percent', 'frequency')).toEqual([])
  })
})

describe('the sweep Set axis', () => {
  it('reads a percent window and a frequency window, all or nothing', () => {
    expect(parseSweepAxisDrafts({ top: '10', bottom: '0.0001', from: '20', to: '20k' }, true, true)).toEqual({
      ok: true,
      window: { xMin: 20, xMax: 20000, yMin: 0.0001, yMax: 10 },
    })
    expect(parseSweepAxisDrafts({ top: '10', bottom: '0', from: '20', to: '20k' }, true, true).ok).toBe(false)
    expect(parseSweepAxisDrafts({ top: '1', bottom: '10', from: '20', to: '20k' }, true, true).ok).toBe(false)
    expect(parseSweepAxisDrafts({ top: '10', bottom: '1', from: '0', to: '20k' }, true, true).ok).toBe(false)
  })

  it('takes a signed dB window, and a level axis with no k suffix', () => {
    expect(parseSweepAxisDrafts({ top: '−20', bottom: '-140', from: '0.001', to: '10' }, false, false)).toEqual({
      ok: true,
      window: { xMin: 0.001, xMax: 10, yMin: -140, yMax: -20 },
    })
  })

  it('writes a window back rounded to what anybody would type, and reads it back unchanged', () => {
    const drafts = sweepAxisDraftsOf({ xMin: 19.8731, xMax: 20015.6, yMin: 0.000123456, yMax: 7.77777 }, true)
    expect(drafts).toEqual({ top: '7.78', bottom: '0.000123', from: '19.9', to: '20000' })
    const parsed = parseSweepAxisDrafts(drafts, true, true)
    expect(parsed.ok && parsed.window.yMin).toBe(0.000123)
    expect(sweepAxisDraftsOf({ xMin: 1, xMax: 10, yMin: -120.04, yMax: -19.96 }, false).top).toBe('-20')
  })
})

describe('the sweep chart card', () => {
  const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')
  const chart = read('../components/ThdSweepChart.vue')
  const panel = read('../components/SweepDisplayPanel.vue')
  const app = read('../App.vue')

  it('has a shortcut for every switch on the rail\'s Display panel, emitted rather than held', () => {
    const models = [...panel.matchAll(/defineModel<boolean>\('(\w+)'/g)].map((m) => m[1])
    expect(models.length).toBeGreaterThan(10)
    for (const model of models) expect(chart, model).toContain(`'update:${model}': [on: boolean]`)
    expect(chart).toContain("'update:unit': [unit: SweepUnit]")
    // A shortcut, not a copy: the card keeps no ref of its own for any of them.
    for (const model of models) expect(chart).not.toMatch(new RegExp(`const ${model} = (ref|defineModel)`))
  })

  it('is bound with v-model on the screen, so a chip and the rail write the same ref', () => {
    const start = app.indexOf('<ThdSweepChart', app.indexOf('<IconRailLayout :items="sweepRailItemList">'))
    const tag = app.slice(start, app.indexOf('/>', start))
    expect(tag).toContain('\n                  chrome\n')
    for (const name of ['unit', 'show-thd', 'show-left', 'show-right', 'thick-lines', 'show-data-points', 'autofit-on-done']) {
      expect(tag, name).toContain(`v-model:${name}=`)
    }
    expect(tag).not.toMatch(/\s:show-thd=/)
  })

  it('draws the old header and legend only without chrome, the report\'s render', () => {
    expect(chart).toContain('<div v-if="hasData && !props.chrome"')
    expect(chart).toContain('<template v-if="props.chrome">')
  })
})

describe('the readings table header colours', () => {
  it('gives each trace column its line colour, one entry per column, and none to the rest', () => {
    for (const family of ['thd', 'imd'] as const) {
      for (const highest of [5, 9]) {
        const columns = sweepMetricColumns('Conventional', family, 'frequency', highest)
        const colors = sweepMetricColumnColors('Conventional', family, 'frequency', highest)
        expect(colors.length).toBe(columns.length)
      }
    }
    const columns = sweepMetricColumns('FrequencyNormalized', 'thd', 'frequency')
    const colors = sweepMetricColumnColors('FrequencyNormalized', 'thd', 'frequency')
    const byLabel = Object.fromEntries(columns.map((label, i) => [label, colors[i]]))
    expect(byLabel).toMatchObject({ nTHD: 'thd', nD2: 'd2', nD3: 'd3', 'nD6+': 'd6plus', 'THD+N': 'thdn', SNR: 'snr', SINAD: 'sinad', 'Noise floor': 'noise', Magnitude: 'magnitude', Frequency: null, Generator: null, Power: null })
    const imd = sweepMetricColumns('Conventional', 'imd', 'outputVolt', 8)
    const imdColors = sweepMetricColumnColors('Conventional', 'imd', 'outputVolt', 8)
    expect(imdColors[imd.indexOf('IM7')]).toBe('d6plus')
    expect(imdColors[imd.indexOf('Pair RMS')]).toBeNull()
  })
})
