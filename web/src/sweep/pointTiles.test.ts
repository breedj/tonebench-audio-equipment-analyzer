import { describe, expect, it } from 'vitest'
import type { ThdSweepPoint } from '../api/client'
import type { MetersFrame } from '../streaming/protocol'
import { AVAILABLE_METRIC_LABELS, NOT_APPLICABLE, channelTiles } from '../metrics'
import { DEFAULT_IMD_SWEEP_READOUT_WIDGETS, DEFAULT_THD_SWEEP_READOUT_WIDGETS } from '../readouts/widgets'
import { NOT_STORED_CAVEAT, sweepPointTiles } from './pointTiles'

const point: ThdSweepPoint = {
  freqHz: 1000,
  channel: 0,
  fundamentalDbv: -6,
  gainDb: 0.5,
  powerWatt: 0.03,
  thdPercent: 0.01,
  thdNPercent: 0.02,
  snrDb: 95,
  harmonicPercent: [],
  noisePercent: 0.0018,
  generatorDbv: -6.5,
  previewFft: null,
  previewScope: null,
  normalizedThdPercent: null,
  normalizedHarmonicPercent: null,
} as unknown as ThdSweepPoint

/** The live record a point with these figures came from, as the meters frame carries it. */
const meters = {
  header: { msgType: 3, channel: 0, flags: 0, seq: 1, x0: 1000, dx: 1, nPoints: 0 },
  fundamentalFreqHz: 1000,
  binSizeHz: 1,
  thdPercent: 0.01,
  thdNPercent: 0.02,
  snrDb: 95,
  fundamentalDbv: -6,
  noiseFloorDbv: -6 - 95,
  peakDbv: -3,
  totalRmsDbv: -6,
  harmonics: [],
  otherPeaks: [],
  averagesTaken: 1,
  held: false,
} as unknown as MetersFrame

const byLabel = (tiles: ReturnType<typeof sweepPointTiles>) => new Map((tiles ?? []).map((t) => [t.label, t]))

describe('sweepPointTiles', () => {
  it('is null for no point, so the panel falls back to the live record', () => {
    expect(sweepPointTiles(null, 'thd')).toBeNull()
  })

  it('answers every reading exactly once, a figure or n/a with its reason, never silence', () => {
    for (const family of ['thd', 'imd'] as const) {
      const tiles = sweepPointTiles(point, family)!
      expect(tiles.map((t) => t.label).sort()).toEqual([...AVAILABLE_METRIC_LABELS].sort())
      for (const t of tiles) if (t.value === NOT_APPLICABLE) expect(t.caveat, t.label).toBeTruthy()
    }
  })

  // The point's figures and the live tiles of the record it came from are one arithmetic.
  it('reads what the live tile reads for the same record, wherever the point holds the figure', () => {
    const live = new Map(channelTiles(meters, [], 8).map((t) => [t.label, t]))
    const stored = byLabel(sweepPointTiles(point, 'thd'))
    for (const label of ['Freq Hz', 'Note', 'THD %', 'THD dB', 'THD dBV', 'THD+N %', 'THD+N dB', 'THD+N dBV', 'SINAD dB', 'N+D dBV', 'N-D dBV', 'SNR dB', 'SNR dBr']) {
      expect(stored.get(label)?.value, label).toBe(live.get(label)?.value)
      expect(stored.get(label)?.bar, label).toEqual(live.get(label)?.bar)
    }
  })

  it('gives the level from the tone, and says so on the tile', () => {
    expect(byLabel(sweepPointTiles(point, 'thd')).get('RMS dBV')).toMatchObject({ value: '-6.00 dBV', qualifier: 'the fundamental' })
    const imd = { ...point, imd: { toneLowDbv: -8, toneHighDbv: -20, combinedRmsDbv: -7.7, orderPercent: [] } } as ThdSweepPoint
    expect(byLabel(sweepPointTiles(imd, 'imd')).get('RMS dBV')).toMatchObject({ value: '-7.70 dBV', qualifier: 'the tone pair' })
  })

  it('reads an IMD point’s figure from the THD slot it is carried in, and its noise figures n/a', () => {
    const tiles = byLabel(sweepPointTiles(point, 'imd'))
    expect(tiles.get('IMD %')?.value).toBe('0.01000 %')
    expect(tiles.get('THD+N %')).toMatchObject({ value: NOT_APPLICABLE })
    expect(tiles.get('THD+N %')?.caveat).toMatch(/two-tone pair/)
  })

  it('says n/a, and why, for a reading a point does not store', () => {
    expect(byLabel(sweepPointTiles(point, 'thd')).get('Pk dBV')).toMatchObject({ value: NOT_APPLICABLE, caveat: NOT_STORED_CAVEAT })
  })

  it('carries a flagged point’s reasons on its distortion figures', () => {
    const flagged = byLabel(sweepPointTiles({ ...point, suspect: 1 } as ThdSweepPoint, 'thd'))
    expect(flagged.get('THD %')?.warning).toMatch(/^Retaken and still not trustworthy/)
  })

  // A default tile reading n/a every time the sweep stops would be a tile of nothing.
  it('has a figure for every default sweep tile', () => {
    const thd = byLabel(sweepPointTiles(point, 'thd'))
    for (const w of DEFAULT_THD_SWEEP_READOUT_WIDGETS) expect(thd.get(w.metric)?.value, w.metric).not.toBe(NOT_APPLICABLE)
    const imdPoint = { ...point, imd: { toneLowDbv: -8, toneHighDbv: -20, combinedRmsDbv: -7.7, orderPercent: [] } } as ThdSweepPoint
    const imd = byLabel(sweepPointTiles(imdPoint, 'imd'))
    for (const w of DEFAULT_IMD_SWEEP_READOUT_WIDGETS) expect(imd.get(w.metric)?.value, w.metric).not.toBe(NOT_APPLICABLE)
  })
})
