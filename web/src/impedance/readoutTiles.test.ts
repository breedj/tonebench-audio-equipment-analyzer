import { describe, expect, it } from 'vitest'
import type { ImpedanceTrace } from '../composables/useImpedance'
import { NOT_APPLICABLE } from '../metrics'
import { readoutAccentPair, READOUT_ACCENT_NEUTRAL } from '../readouts/accent'
import { defaultReadoutWidgets } from '../readouts/widgets'
import { IMPEDANCE_NOT_MEASURED_CAVEAT, IMPEDANCE_READOUT_CATALOGUE, IMPEDANCE_READOUT_LABELS, impedanceReadoutTiles } from './readoutTiles'
import { componentReading, equivalentAt, impedanceReadings } from './readings'
import { formatOhms } from './equivalent'

/** A loudspeaker-shaped |Z|: 6 Ω flat with one resonance to ~30 Ω at 50 Hz, over 10 Hz–20 kHz. */
function speaker(): ImpedanceTrace {
  const freqHz: number[] = []
  const db: number[] = []
  const phaseDeg: number[] = []
  for (let i = 0; i < 400; i++) {
    const f = 10 * 2000 ** (i / 399)
    const x = f / 50 - 50 / f
    const ohms = 6 + 24 / (1 + 4 * 4 * x * x)
    freqHz.push(f)
    db.push(20 * Math.log10(ohms))
    phaseDeg.push((-Math.atan(4 * x) * 180) / Math.PI / 2)
  }
  const peak = db.indexOf(Math.max(...db))
  return {
    kind: 'Impedance',
    startFreqHz: 10,
    endFreqHz: 20000,
    freqHz,
    magnitudeMinDbOhms: db,
    magnitudeMaxDbOhms: db,
    phaseDeg,
    coherence: freqHz.map(() => 0.999),
    peakDbOhms: db[peak]!,
    peakFreqHz: freqHz[peak]!,
  }
}

const tile = (tiles: ReturnType<typeof impedanceReadoutTiles>, label: string) => tiles.find((t) => t.label === label)!

describe('impedanceReadoutTiles', () => {
  it('answers every label, in order, and says nothing was measured before there is a curve', () => {
    const tiles = impedanceReadoutTiles(null, 100, null, null, 'None')
    expect(tiles.map((t) => t.label)).toEqual([...IMPEDANCE_READOUT_LABELS])
    expect(tiles.every((t) => t.value === NOT_APPLICABLE && t.caveat === IMPEDANCE_NOT_MEASURED_CAVEAT)).toBe(true)
  })

  // A tile may not quote a number the chart card's chips or the Readings tab disagree with.
  it('quotes the chips’ and the Readings tab’s own figures, through the same functions', () => {
    const trace = speaker()
    const tiles = impedanceReadoutTiles(trace, 100, -10, 1000, 'Loudspeaker')
    const r = impedanceReadings(trace, 100, -10)!
    expect(tile(tiles, 'Min |Z| Ω').value).toBe(formatOhms(r.min.ohms))
    expect(tile(tiles, 'Peak |Z| Ω').value).toBe(formatOhms(r.peak.ohms))
    expect(tile(tiles, 'Median |Z| Ω').value).toBe(formatOhms(r.medianOhms))
    const at = equivalentAt(trace, 1000)!
    expect(tile(tiles, '|Z| @ cursor Ω').value).toBe(formatOhms(at.ohms))
    expect(tile(tiles, 'R @ cursor Ω').value).toBe(formatOhms(at.equivalent.resistanceOhms))
    const fit = componentReading(trace, 'Loudspeaker')!
    expect(tile(tiles, 'fs Hz').value).toBe(fit.rows.find((row) => row.label === 'fs')!.value)
    expect(tile(tiles, 'Qts').value).toBe(fit.rows.find((row) => row.label === 'Qts')!.value)
  })

  it('reads the cursor tiles at the frequency it is given', () => {
    const trace = speaker()
    const at50 = impedanceReadoutTiles(trace, 100, null, 50, 'None')
    const at5k = impedanceReadoutTiles(trace, 100, null, 5000, 'None')
    expect(tile(at50, '|Z| @ cursor Ω').value).not.toBe(tile(at5k, '|Z| @ cursor Ω').value)
    expect(tile(at5k, 'Cursor Hz').value).toMatch(/kHz/)
  })

  it('says which Device under test a component tile needs, rather than a figure for the wrong part', () => {
    const tiles = impedanceReadoutTiles(speaker(), 100, null, 1000, 'None')
    expect(tile(tiles, 'fs Hz').caveat).toMatch(/Loudspeaker/)
    expect(tile(tiles, 'Capacitance').caveat).toMatch(/Capacitor/)
    expect(tile(tiles, 'SRF Hz').caveat).toMatch(/Capacitor or Inductor/)
  })

  it('offers no bars and no input choice', () => {
    expect(IMPEDANCE_READOUT_CATALOGUE.channels).toBe(false)
    expect(IMPEDANCE_READOUT_LABELS.every((label) => IMPEDANCE_READOUT_CATALOGUE.barScale(label) === null)).toBe(true)
  })

  it('opens on tiles from its own list, and gives every reading a colour of its own', () => {
    for (const w of defaultReadoutWidgets('Impedance')) {
      expect(IMPEDANCE_READOUT_LABELS).toContain(w.metric)
      if (w.secondary) expect(IMPEDANCE_READOUT_LABELS).toContain(w.secondary)
    }
    for (const label of IMPEDANCE_READOUT_LABELS) expect(readoutAccentPair(label), label).not.toBe(READOUT_ACCENT_NEUTRAL)
  })
})
