import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import { NOT_APPLICABLE } from '../metrics'
import { DEFAULT_RESPONSE_READOUT_WIDGETS, defaultReadoutWidgets, normaliseWidgets, READOUT_GRID_COLUMNS } from '../readouts/widgets'
import { formatBandwidth, formatCorner, formatDb, formatDelay, formatHz } from './format'
import { delayReadings } from './measurements'
import {
  NO_CURSOR_CAVEAT,
  NO_DELAY_CAVEAT,
  NOT_MEASURED_CAVEAT,
  RESPONSE_BAR_SCALES,
  RESPONSE_READOUT_CATALOGUE,
  RESPONSE_READOUT_LABELS,
  responseReadoutTiles,
} from './readoutTiles'

const freqHz = [20, 100, 1000, 10000, 20000]
const trace: ResponseTrace = {
  kind: 'Gain',
  startFreqHz: 20,
  endFreqHz: 20000,
  freqHz,
  magnitudeMinDb: [-3.2, -0.2, 0, -0.4, -3.1],
  magnitudeMaxDb: [-3, -0.1, 0.05, -0.3, -3],
  phaseDeg: [40, 8, 0, -12, -45],
  coherence: [0.98, 0.999, 1, 0.999, 0.97],
  groupDelayS: [2e-3, 1e-4, 5e-6, 4e-6, 3e-6],
  phaseDelayS: [1e-3, 5e-5, 2e-6, 3e-6, 6e-6],
  oneDb: { dropDb: 1, symmetric: true, lowerHz: 45, upperHz: 14000, bandwidthHz: 13955, lowerClamped: false, upperClamped: false },
  threeDb: { dropDb: 3, symmetric: false, lowerHz: 20, upperHz: 20000, bandwidthHz: 19980, lowerClamped: true, upperClamped: true },
  peakDb: 0.05,
  peakFreqHz: 1000,
  referenceDb: 0,
  referenceMode: 'Passband',
  referenceFellBackToPeak: false,
} as unknown as ResponseTrace

const band = { lowHz: 500, highHz: 2000 }
const byLabel = (tiles: ReturnType<typeof responseReadoutTiles>) => new Map(tiles.map((t) => [t.label, t]))

describe('responseReadoutTiles', () => {
  it('answers every reading once, in the list’s own order', () => {
    const tiles = responseReadoutTiles(trace, delayReadings(trace, band), trace, null)
    expect(tiles.map((t) => t.label)).toEqual([...RESPONSE_READOUT_LABELS])
  })

  // The tiles and the Measurements tab read one curve through one set of formatters.
  it('reads what the Measurements tab reads, through its own formatters', () => {
    const delays = delayReadings(trace, band)
    const tiles = byLabel(responseReadoutTiles(trace, delays, trace, null))
    expect(tiles.get('Peak dB')?.value).toBe(formatDb(trace.peakDb))
    expect(tiles.get('Peak at Hz')?.value).toBe(formatHz(trace.peakFreqHz))
    expect(tiles.get('Reference dB')?.value).toBe(formatDb(0))
    expect(tiles.get('−3 dB low Hz')?.value).toBe(formatCorner(20, true, 'lower'))
    expect(tiles.get('±1 dB high Hz')?.value).toBe(formatCorner(14000, false, 'upper'))
    expect(tiles.get('−3 dB width')?.value).toBe(formatBandwidth(trace.threeDb))
    expect(tiles.get('Group delay @ ref')?.value).toBe(formatDelay(delays.groupDelayAtReferenceS))
    expect(tiles.get('Group delay max')).toMatchObject({ value: formatDelay(2e-3), qualifier: '@ 20.00 Hz' })
  })

  it('reads the curve at the column nearest the cursor, in log f', () => {
    const tiles = byLabel(responseReadoutTiles(trace, delayReadings(trace, band), trace, { freqHz: 9000 }))
    expect(tiles.get('Cursor Hz')?.value).toBe(formatHz(10000))
    expect(tiles.get('Level @ cursor dB')?.value).toBe(formatDb(-0.3))
    expect(tiles.get('Phase @ cursor °')?.value).toBe('-12.0 °')
    expect(tiles.get('Coherence @ cursor')?.value).toBe('0.9990')
    expect(tiles.get('Group delay @ cursor')?.value).toBe(formatDelay(4e-6))
  })

  it('says why a tile has no figure: no cursor, no delay curves, nothing measured', () => {
    expect(byLabel(responseReadoutTiles(trace, null, null, null)).get('Level @ cursor dB')).toMatchObject({ value: NOT_APPLICABLE, caveat: NO_CURSOR_CAVEAT })
    const noDelay = { ...trace, groupDelayS: null, phaseDelayS: null }
    expect(byLabel(responseReadoutTiles(noDelay, delayReadings(noDelay, band), noDelay, null)).get('Group delay @ ref')?.caveat).toBe(NO_DELAY_CAVEAT)
    for (const t of responseReadoutTiles(null, null, null, null)) expect(t).toMatchObject({ value: NOT_APPLICABLE, caveat: NOT_MEASURED_CAVEAT })
  })

  it('draws a bar on exactly the readings its table gives one', () => {
    const tiles = responseReadoutTiles(trace, delayReadings(trace, band), trace, { freqHz: 1000 })
    for (const t of tiles) expect(t.bar?.scale ?? null, t.label).toBe(RESPONSE_BAR_SCALES[t.label as keyof typeof RESPONSE_BAR_SCALES])
  })
})

describe('the frequency response’s Readouts tab', () => {
  it('offers no input choice, a response reading being the measurement’s', () => {
    expect(RESPONSE_READOUT_CATALOGUE.channels).toBe(false)
  })

  it('opens on the cursor level and the peak with bars, then the −3 dB corners, for both kinds', () => {
    expect(defaultReadoutWidgets('FrequencyResponse')).toEqual(DEFAULT_RESPONSE_READOUT_WIDGETS)
    expect(defaultReadoutWidgets('SteppedResponse')).toEqual(DEFAULT_RESPONSE_READOUT_WIDGETS)
    expect(DEFAULT_RESPONSE_READOUT_WIDGETS.reduce((n, w) => n + w.cols, 0)).toBe(READOUT_GRID_COLUMNS)
    expect(normaliseWidgets(DEFAULT_RESPONSE_READOUT_WIDGETS, RESPONSE_READOUT_LABELS)).toEqual(DEFAULT_RESPONSE_READOUT_WIDGETS)
  })
})
