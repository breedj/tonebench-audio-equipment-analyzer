import { describe, expect, it } from 'vitest'
import type { PotTrackingBinJson, PotTrackingStatus } from '../api/client'
import { NOT_APPLICABLE } from '../metrics'
import { READOUT_ACCENT_NEUTRAL, readoutAccentPair } from '../readouts/accent'
import { defaultReadoutWidgets } from '../readouts/widgets'
import { potBinAtCursor, potTrackingReadings } from './readings'
import {
  POT_CURSOR_ERROR_ONLY_CAVEAT,
  POT_NO_BIN_AT_CURSOR_CAVEAT,
  POT_NOT_RUNNING_CAVEAT,
  POT_TRACKING_READOUT_CATALOGUE,
  POT_TRACKING_READOUT_LABELS,
  POT_UNDER_FLOOR_WARNING,
  potTrackingReadoutTiles,
} from './readoutTiles'

const tolerance = { toleranceDb: 1, downToDb: -60 }

/** A curve from 0 to −70 dB whose error grows as the cube of the depth, as the simulator's pot does. */
const bins: PotTrackingBinJson[] = Array.from({ length: 141 }, (_, i) => {
  const attenuationDb = -i * 0.5
  const meanErrorDb = (attenuationDb / -50) ** 3
  return { attenuationDb, meanErrorDb, minErrorDb: meanErrorDb - 0.1, maxErrorDb: meanErrorDb + 0.1, count: 3 }
})

function status(over: Partial<PotTrackingStatus> = {}): PotTrackingStatus {
  return {
    running: true,
    phase: 'Sweeping',
    error: null,
    warning: null,
    frequencyHz: 1000,
    sampleRateHz: 48000,
    fftSize: 8192,
    generatorAmpDbv: -20,
    inputRangeDbv: 0,
    referenceMode: 'AtStart',
    reference: null,
    live: {
      elapsedSeconds: 12,
      leftDbv: -50.2,
      rightDbv: -50.9,
      leftAttenuationDb: -30.2,
      rightAttenuationDb: -30.9,
      attenuationDb: -30.55,
      errorDb: 0.7,
      valid: true,
    },
    bins,
    deepestValidDb: -70,
    pointCount: 400,
    validCount: 360,
    invalidCount: 40,
    discardedRecords: 0,
    binWidthDb: 0.5,
    ...over,
  }
}

function byLabel(tiles: ReturnType<typeof potTrackingReadoutTiles>) {
  return Object.fromEntries(tiles.map((t) => [t.label, t]))
}

describe('potTrackingReadoutTiles', () => {
  it('answers every label it offers, in order', () => {
    const tiles = potTrackingReadoutTiles(status(), true, bins, 0.5, tolerance)
    expect(tiles.map((t) => t.label)).toEqual([...POT_TRACKING_READOUT_LABELS])
  })

  it('reads the pot now from the newest record while tracking, with bars on the error and the levels', () => {
    const t = byLabel(potTrackingReadoutTiles(status(), true, bins, 0.5, tolerance))
    expect(t['Error dB']).toMatchObject({ value: '+0.70 dB', bar: { value: 0.7, scale: 'gain', unit: 'dB' } })
    expect(t['Attenuation dB'].value).toBe('−30.6 dB')
    expect(t['Left dBV']).toMatchObject({ value: '−50.20 dBV', bar: { scale: 'level' } })
    expect(t['Right attenuation dB'].value).toBe('−30.9 dB')
  })

  it('marks a record under the floor margin rather than hiding it', () => {
    const live = { ...status().live!, valid: false }
    const t = byLabel(potTrackingReadoutTiles(status({ live }), true, bins, 0.5, tolerance))
    expect(t['Error dB'].warning).toBe(POT_UNDER_FLOOR_WARNING)
  })

  it('reads nothing for "now" once stopped, the last record not being where the pot is', () => {
    const t = byLabel(potTrackingReadoutTiles(status(), false, bins, 0.5, tolerance))
    expect(t['Error dB']).toMatchObject({ value: NOT_APPLICABLE, caveat: POT_NOT_RUNNING_CAVEAT })
    // The curve's figures stay: they are what was measured.
    expect(t['Verdict'].value).toBe('Fail')
  })

  it('quotes the curve exactly as the Measurements tab does', () => {
    const r = potTrackingReadings(bins, tolerance, 0.5)
    const t = byLabel(potTrackingReadoutTiles(status(), true, bins, 0.5, tolerance))
    expect(t['Max error dB'].value).toBe('+1.73 dB')
    expect(r.maxError?.attenuationDb).toBe(-60)
    expect(t['Max error at dB'].value).toBe('−60.0 dB')
    expect(t['Error @ −50 dB'].value).toBe('+1.00 dB')
    expect(t['Followed down to dB'].value).toBe('−70.0 dB')
    expect(t['Verdict'].warning).toBeDefined()
    expect(t['Valid readings'].value).toBe('360 of 400')
  })

  it('judges against the tolerance it is given, so an edit re-judges the tiles', () => {
    const t = byLabel(potTrackingReadoutTiles(status(), true, bins, 2, { toleranceDb: 2, downToDb: -60 }))
    expect(t['Verdict']).toMatchObject({ value: 'Pass' })
    expect(t['Verdict'].warning).toBeUndefined()
  })

  it('says nothing has been measured before anything has', () => {
    const tiles = potTrackingReadoutTiles(null, false, [], 0.5, tolerance)
    expect(tiles.every((t) => t.value === NOT_APPLICABLE)).toBe(true)
  })
})

describe('the potentiometer-tracking Readouts catalogue', () => {
  it('draws a bar only where the reading is a level or an error', () => {
    expect(POT_TRACKING_READOUT_CATALOGUE.barScale('Error dB')).toBe('gain')
    expect(POT_TRACKING_READOUT_CATALOGUE.barScale('Left dBV')).toBe('level')
    expect(POT_TRACKING_READOUT_CATALOGUE.barScale('Verdict')).toBeNull()
    expect(POT_TRACKING_READOUT_CATALOGUE.channels).toBe(false)
  })

  it('opens on the live error as a ±3 dB gauge, and every default names a reading the list offers', () => {
    const widgets = defaultReadoutWidgets('PotTracking')
    expect(widgets[0]).toMatchObject({ metric: 'Error dB', secondary: 'Attenuation dB', bar: { min: -3, max: 3 } })
    for (const w of widgets) {
      expect(POT_TRACKING_READOUT_LABELS as readonly string[]).toContain(w.metric)
      if (w.secondary) expect(POT_TRACKING_READOUT_LABELS as readonly string[]).toContain(w.secondary)
    }
  })

  it('gives every reading a colour of its own, the error the chart’s orange', () => {
    for (const label of POT_TRACKING_READOUT_LABELS) expect(readoutAccentPair(label), label).not.toBe(READOUT_ACCENT_NEUTRAL)
    expect(readoutAccentPair('Error dB')).toBe(readoutAccentPair('Error @ −40 dB'))
    expect(readoutAccentPair('Attenuation dB')).toBe(readoutAccentPair('Max error at dB'))
  })
})

describe('the chart cursor takes the live tiles over (Joost, 2026-12-13)', () => {
  const at = (attenuationDb: number, pinned: boolean) => ({ attenuationDb, pinned })

  it('stopped, a hovered cursor reads the bin under it', () => {
    const t = byLabel(potTrackingReadoutTiles(status({ running: false }), false, bins, 0.5, tolerance, at(-50, false)))
    expect(t['Error dB'].value).toBe('+1.00 dB')
    expect(t['Error dB'].bar?.value).toBeCloseTo(1, 9)
    expect(t['Attenuation dB'].value).toBe('−50.0 dB')
    expect(t['Left dBV'].value).toBe(NOT_APPLICABLE)
    expect(t['Left dBV'].caveat).toBe(POT_CURSOR_ERROR_ONLY_CAVEAT)
  })

  it('running, a hover leaves the newest record on the tiles and a pin takes them', () => {
    const hovered = byLabel(potTrackingReadoutTiles(status(), true, bins, 0.5, tolerance, at(-50, false)))
    expect(hovered['Error dB'].value).toBe('+0.70 dB')
    expect(hovered['Left dBV'].value).toBe('−50.20 dBV')
    const pinned = byLabel(potTrackingReadoutTiles(status(), true, bins, 0.5, tolerance, at(-50, true)))
    expect(pinned['Error dB'].value).toBe('+1.00 dB')
    expect(pinned['Left dBV'].caveat).toBe(POT_CURSOR_ERROR_ONLY_CAVEAT)
  })

  it('a cursor where this curve has no bin says so rather than quoting a neighbour', () => {
    const t = byLabel(potTrackingReadoutTiles(status({ running: false }), false, bins, 0.5, tolerance, at(-80, true)))
    expect(t['Error dB'].value).toBe(NOT_APPLICABLE)
    expect(t['Error dB'].caveat).toBe(POT_NO_BIN_AT_CURSOR_CAVEAT)
    expect(t['Attenuation dB'].value).toBe('−80.0 dB')
  })

  it('leaves the curve tiles alone', () => {
    const without = byLabel(potTrackingReadoutTiles(status({ running: false }), false, bins, 0.5, tolerance))
    const withCursor = byLabel(potTrackingReadoutTiles(status({ running: false }), false, bins, 0.5, tolerance, at(-20, true)))
    for (const label of ['Verdict', 'Max error dB', 'Followed down to dB']) expect(withCursor[label]).toEqual(without[label])
  })
})

describe('potBinAtCursor', () => {
  it('takes the nearest bin within half a bin width, and nothing further', () => {
    expect(potBinAtCursor(bins, -30.2, 0.5)?.attenuationDb).toBe(-30)
    expect(potBinAtCursor(bins, -30.25, 0.5)).not.toBeNull()
    expect(potBinAtCursor(bins, -70.4, 0.5)).toBeNull()
    expect(potBinAtCursor([], -10, 0.5)).toBeNull()
  })
})

describe('the pot chart and App.vue wire the cursor', () => {
  it('the chart emits the hover and the pin, and App.vue passes the cursor to the tiles', async () => {
    const { readFileSync } = await import('node:fs')
    const chart = readFileSync(new URL('../components/PotTrackingChart.vue', import.meta.url), 'utf8')
    const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
    expect(chart).toMatch(/emit\('cursorAt', db\)/)
    expect(chart).toMatch(/emit\('cursorPin'/)
    expect(app).toMatch(/:pinned-db="pinnedPotDb"/)
    expect(app).toMatch(/@cursor-pin="pinnedPotDb = \$event"/)
    expect(app).toMatch(/potTrackingTolerance\.value,\s*potTrackingCursor\.value,/)
  })
})
