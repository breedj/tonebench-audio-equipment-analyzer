import { describe, expect, it } from 'vitest'
import { DEFAULT_SELECTED_METRICS } from './useMetricSelection'
import { AVAILABLE_METRIC_LABELS, channelTiles, GEN_METRIC_LABEL } from '../metrics'
import type { MetersFrame } from '../streaming/protocol'

/**
 * The default readout strip. What makes this worth a test is not the list itself but one invariant
 * underneath it: the tile that carries a `warning` has to be a tile the strip actually shows.
 *
 * <p>Reported from a bench on 2026-12-05 — a tone below the 200 Hz fundamental search floor was
 * measured against a harmonic instead, so THD read 5 % on a healthy analyzer. The floor is fixed
 * server-side now, but `fundamentalDisplacementTitle` is still the app's one signal for "the line
 * every harmonic figure was measured against is not the tone you asked for", and it was attached
 * to Freq Hz while the strip showed Gen, THD % and Pk dBV. A warning on a tile nobody has on
 * screen is not a warning.</p>
 */
describe('DEFAULT_SELECTED_METRICS', () => {
  it('names only labels the picker offers', () => {
    const offered = new Set<string>([GEN_METRIC_LABEL, ...AVAILABLE_METRIC_LABELS])
    for (const label of DEFAULT_SELECTED_METRICS) expect(offered).toContain(label)
  })

  const meters: MetersFrame = {
    header: { msgType: 3, channel: 0, flags: 0, seq: 1, x0: 0, dx: 1.46, nPoints: 0 },
    // The analysis locked onto 298.8 Hz, which is H2 — the bench's own reading at a 149.41 Hz tone.
    fundamentalFreqHz: 298.8,
    binSizeHz: 1.46,
    thdPercent: 5.02105,
    thdNPercent: 5.1,
    snrDb: 60.7,
    fundamentalDbv: -46,
    noiseFloorDbv: -106.7,
    peakDbv: 0.06,
    totalRmsDbv: 0.06,
    harmonics: [],
    otherPeaks: [],
    averagesTaken: 0,
    held: false,
  }

  const displaced = { kind: 'Tones' as const, toneCount: 1, fundamentalHz: 149.41 }

  it('shows every tile that can carry a displaced-fundamental warning', () => {
    const warned = channelTiles(meters, [], 8, null, false, null, 0, null, displaced)
      .filter((t) => t.warning)
      .map((t) => t.label)

    // The warning fires at all — without this the next assertion passes vacuously.
    expect(warned).not.toHaveLength(0)

    for (const label of warned) expect(DEFAULT_SELECTED_METRICS).toContain(label)
  })

  it('leaves the tiles alone when the analysis found the tone that is playing', () => {
    const onTone = { ...displaced, fundamentalHz: 298.8 }
    const tiles = channelTiles(meters, [], 8, null, false, null, 0, null, onTone)

    expect(tiles.filter((t) => t.warning)).toHaveLength(0)
  })
})
