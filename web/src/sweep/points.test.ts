import { describe, expect, it } from 'vitest'
import {
  adaptiveFftSize,
  adaptiveSampleRateHz,
  ANALYSIS_TICK_SECONDS,
  estimateAdaptiveDurationSeconds,
  estimateDurationSeconds,
  estimatePointCount,
  fixedSweepAnalysis,
  formatDuration,
  levelLadder,
  maxGeneratorVolt,
  logPerOctave,
  steppedGridHz,
  mergePreviewSeries,
  nearestSweepPoint,
  percentToDb,
  sweepDistortionDb,
  sweepTraceLabel,
  sweepTraceValue,
} from './points'
import type { ThdSweepPoint } from '../api/client'
import {
  broadbandRunSeconds,
  steppedImpedanceSeconds,
  steppedPassSeconds,
  steppedProbeSeconds,
  sweepOverheadSeconds,
  type SteppedRunInput,
} from './estimate'

describe('logPerOctave', () => {
  it('returns stepsPerOctave*octaves + 1 points across a whole number of octaves', () => {
    // 20 -> 80 Hz is exactly 2 octaves, so 5 steps/octave gives 10 steps and 11 endpoints.
    const values = logPerOctave(20, 80, 5)
    expect(values).toHaveLength(11)
    expect(values[0]).toBeCloseTo(20, 9)
    expect(values[values.length - 1]).toBeCloseTo(80, 9)
  })

  it('is ascending with a constant ratio between neighbours', () => {
    const values = logPerOctave(20, 20000, 6)
    const firstRatio = values[1] / values[0]
    for (let i = 2; i < values.length - 1; i++) {
      expect(values[i] / values[i - 1]).toBeCloseTo(firstRatio, 9)
    }
  })

  it('still returns several points for a span narrower than one octave', () => {
    const values = logPerOctave(1000, 1200, 5)
    expect(values.length).toBeGreaterThanOrEqual(3)
    expect(values[values.length - 1]).toBeCloseTo(1200, 9)
  })

  it('returns nothing for a degenerate range', () => {
    expect(logPerOctave(0, 1000, 5)).toEqual([])
    expect(logPerOctave(1000, 100, 5)).toEqual([])
    expect(logPerOctave(20, 20000, 0)).toEqual([])
  })
})

describe('steppedGridHz', () => {
  it('counts a frequency a sub-octave span clamps onto its end once, as the server measures it', () => {
    // logPerOctave(1000, 1200, 3) is 1000, 1200, 1200, 1200: the server's SnapAndDedupe runs two.
    expect(logPerOctave(1000, 1200, 3)).toHaveLength(4)
    expect(steppedGridHz(1000, 1200, 3, 48000)).toEqual([1000, 1200])
  })

  it('drops what the rate cannot play, at 0.98 of Nyquist', () => {
    const grid = steppedGridHz(20, 40000, 1, 48000)
    expect(Math.max(...grid)).toBeLessThanOrEqual(0.98 * 24000)
    expect(grid[0]).toBe(20)
  })

  it('is the plain grid wherever nothing repeats', () => {
    expect(steppedGridHz(20, 20000, 3, 192000)).toEqual(logPerOctave(20, 20000, 3))
  })
})

describe('fixedSweepAnalysis', () => {
  // Mirrors SweepResolution.FixedAnalysisFor: 192 kHz / 131072 wherever the bench has 192 kHz, else
  // the same 1.465 Hz bin at a rate it does have -- the level sweeps used to be refused there.
  it('keeps the preference on a bench that has it, or whose ladder is not known yet', () => {
    expect(fixedSweepAnalysis([48000, 96000, 192000])).toEqual({ sampleRateHz: 192000, fftSize: 131072 })
    expect(fixedSweepAnalysis(undefined)).toEqual({ sampleRateHz: 192000, fftSize: 131072 })
    expect(fixedSweepAnalysis([])).toEqual({ sampleRateHz: 192000, fftSize: 131072 })
  })

  it('takes the highest rate below, else the lowest above, at the same bin width', () => {
    expect(fixedSweepAnalysis([48000, 96000])).toEqual({ sampleRateHz: 96000, fftSize: 65536 })
    expect(fixedSweepAnalysis([48000])).toEqual({ sampleRateHz: 48000, fftSize: 32768 })
    expect(fixedSweepAnalysis([384000])).toEqual({ sampleRateHz: 384000, fftSize: 262144 })
  })
})

describe('maxGeneratorVolt', () => {
  it("is the bench's top output range, and the QA403's 7.9 V where that is not known", () => {
    expect(maxGeneratorVolt([-12, -2, 8])).toBeCloseTo(2.512, 3)
    expect(maxGeneratorVolt(null)).toBe(7.9)
  })
})

describe('levelLadder', () => {
  // Mirrors SweepPoints.LevelLadder: a sub-octave span repeats its end in logPerOctave, and a level
  // sweep has no snap pass to merge them, so the panel counted the end level three times.
  it('removes the repeated end of a span narrower than one octave', () => {
    expect(logPerOctave(1, 1.5, 5).filter((v) => v === 1.5).length).toBeGreaterThan(1)

    const ladder = levelLadder(1, 1.5, 5)
    expect(ladder[0]).toBe(1)
    expect(ladder[ladder.length - 1]).toBe(1.5)
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]).toBeGreaterThan(ladder[i - 1]!)
  })

  it('is the plain grid over a whole number of octaves', () => {
    expect(levelLadder(0.001, 1.024, 5)).toEqual(logPerOctave(0.001, 1.024, 5))
  })
})

describe('estimatePointCount', () => {
  it('drops points above 98% of Nyquist', () => {
    // At 48 kHz the ceiling is 23.52 kHz, so a sweep asked to run to 40 kHz is truncated.
    const truncated = estimatePointCount(1000, 40000, 3, 48000)
    const whole = logPerOctave(1000, 40000, 3).length
    expect(truncated).toBeLessThan(whole)
  })

  it('keeps every point of an audio-band sweep at 192 kHz', () => {
    expect(estimatePointCount(20, 20000, 3, 192000)).toBe(logPerOctave(20, 20000, 3).length)
  })
})

describe('estimateDurationSeconds', () => {
  it('scales with the point count', () => {
    const one = estimateDurationSeconds(1, 65536, 48000, 4)
    const ten = estimateDurationSeconds(10, 65536, 48000, 4)
    expect(ten).toBeCloseTo(one * 10, 9)
  })

  it('is zero for a sweep with no points', () => {
    expect(estimateDurationSeconds(0, 65536, 48000, 4)).toBe(0)
  })
})

describe('formatDuration', () => {
  it('formats seconds, whole minutes and mixed', () => {
    expect(formatDuration(45)).toBe('45 s')
    expect(formatDuration(120)).toBe('2 m')
    expect(formatDuration(150)).toBe('2 m 30 s')
    expect(formatDuration(0)).toBe('—')
  })
})

describe('percentToDb', () => {
  it('maps 100% to 0 dB and 1% to -40 dB', () => {
    expect(percentToDb(100)).toBeCloseTo(0, 9)
    expect(percentToDb(1)).toBeCloseTo(-40, 9)
    expect(percentToDb(0.1)).toBeCloseTo(-60, 9)
  })

  it('stays finite at zero rather than returning -Infinity', () => {
    expect(Number.isFinite(percentToDb(0))).toBe(true)
  })
})

describe('sweepDistortionDb', () => {
  // The bench reading this was written from: a fundamental at +9 dBV with H2 at -51.08 dBV, out of
  // a DUT whose gain there is 14.53 dB. The harmonic is 60.08 dB under the fundamental, and the dB
  // view puts it at -45.55 — which is the same harmonic read against the -5.53 dBV the generator
  // was actually putting in. That identity is the whole point of the compensation.
  it('refers a harmonic to the generator rather than to the DUT output', () => {
    const h2Dbc = -51.08 - 9
    const gainDb = 14.53
    expect(sweepDistortionDb(100 * Math.pow(10, h2Dbc / 20), gainDb)).toBeCloseTo(-45.55, 6)
    expect(sweepDistortionDb(100 * Math.pow(10, h2Dbc / 20), gainDb)).toBeCloseTo(-51.08 - (9 - gainDb), 6)
  })

  it('is plain dBc through a unity-gain DUT', () => {
    expect(sweepDistortionDb(1, 0)).toBeCloseTo(-40, 9)
    expect(sweepDistortionDb(0.1, 0)).toBeCloseTo(-60, 9)
  })

  it('moves every figure by the same gain, whatever its size', () => {
    for (const percent of [100, 1, 0.1, 0.001]) {
      expect(sweepDistortionDb(percent, 20) - percentToDb(percent)).toBeCloseTo(20, 9)
      expect(sweepDistortionDb(percent, -6) - percentToDb(percent)).toBeCloseTo(-6, 9)
    }
  })

  // A sweep stored before gain_db was written reads NaN there (useMeasurements.toSweepPoints), and
  // its Magn trace is already absent. A gap says so; silently plotting the uncompensated dBc would
  // put that trace a whole DUT gain away from every other run on the chart.
  it('is NaN where the point carries no gain', () => {
    expect(sweepDistortionDb(0.1, Number.NaN)).toBeNaN()
    expect(sweepDistortionDb(0.1, Number.POSITIVE_INFINITY)).toBeNaN()
  })
})

describe('nearestSweepPoint', () => {
  const points = [
    { channel: 0, freqHz: 100 },
    { channel: 0, freqHz: 1000 },
    { channel: 0, freqHz: 10000 },
    { channel: 1, freqHz: 500 },
  ]

  it('finds the closest point by frequency on the requested channel', () => {
    expect(nearestSweepPoint(points, 0, 1200)?.freqHz).toBe(1000)
    expect(nearestSweepPoint(points, 0, 50)?.freqHz).toBe(100)
    expect(nearestSweepPoint(points, 0, 50000)?.freqHz).toBe(10000)
  })

  it('only considers the requested channel, even when another channel is closer', () => {
    // 500 Hz is exactly channel 1's point, but only channel 0 was asked for.
    expect(nearestSweepPoint(points, 0, 500)?.freqHz).toBe(100)
  })

  it('returns null for a channel with no points at all', () => {
    expect(nearestSweepPoint(points, 1, 1000)?.freqHz).toBe(500)
    expect(nearestSweepPoint([], 0, 1000)).toBeNull()
  })
})

describe('mergePreviewSeries', () => {
  it('reads both channels straight through when their x grids are identical', () => {
    // The common FFT-preview case: both channels decimated with the same bin count/DisplayLoFreqHz.
    const left = { x: [100, 200, 300], min: [-90, -80, -70], max: [-85, -75, -65] }
    const right = { x: [100, 200, 300], min: [-91, -81, -71], max: [-86, -76, -66] }

    const merged = mergePreviewSeries(left, right)

    expect(merged.x).toEqual([100, 200, 300])
    expect(merged.leftMin).toEqual([-90, -80, -70])
    expect(merged.rightMax).toEqual([-86, -76, -66])
  })

  it('unions mismatched x grids and snaps each channel to its own nearest point', () => {
    // The scope-preview case: each channel triggers off its own zero crossing, so the two windows
    // can differ in both length and alignment. Every union x still gets a value from each channel
    // that has any data at all -- "nearest" never comes up empty, unlike a channel that's absent
    // entirely (see the null test below).
    const left = { x: [0, 0.001], min: [-1, -0.5], max: [1, 0.5] }
    const right = { x: [0.0005, 0.0015], min: [-2, -1], max: [2, 1] }

    const merged = mergePreviewSeries(left, right)

    expect(merged.x).toEqual([0, 0.0005, 0.001, 0.0015])
    // On an exact tie (0.0005 is equidistant from both of left's points), the earlier index wins.
    expect(merged.leftMax).toEqual([1, 1, 0.5, 0.5])
    expect(merged.rightMax).toEqual([2, 2, 2, 1])
  })

  it('reads an absent channel back as null at every x, not zero', () => {
    const left = { x: [100, 200], min: [-90, -80], max: [-85, -75] }

    const merged = mergePreviewSeries(left, null)

    expect(merged.x).toEqual([100, 200])
    expect(merged.rightMin).toEqual([null, null])
    expect(merged.rightMax).toEqual([null, null])
  })

  it('returns an empty series when neither channel has data', () => {
    expect(mergePreviewSeries(null, null)).toEqual({ x: [], leftMin: [], leftMax: [], rightMin: [], rightMax: [] })
  })
})

describe('adaptiveSampleRateHz', () => {
  it('leaves room for five harmonics of the top point by default', () => {
    // A THD sweep measures D2..D5, so the rate has to carry 5x the highest tone. Mirrors
    // SweepResolution.HarmonicHeadroomOrder.
    expect(adaptiveSampleRateHz(20000)).toBe(192000)
    expect(adaptiveSampleRateHz(4000)).toBe(48000)
  })

  it('needs only the tone itself when asked for one harmonic', () => {
    // What a stepped-sine response asks for: it reads no harmonics, so a 20 kHz run fits in 48 kHz
    // rather than 192 kHz -- a quarter of the USB and FFT load. Mirrors
    // SteppedResponseRequest.EffectiveSampleRateHz, and the two must agree or the panel's duration
    // estimate and analysis readout describe a run the server does not perform.
    expect(adaptiveSampleRateHz(20000, 1)).toBe(48000)
    expect(adaptiveSampleRateHz(40000, 1)).toBe(96000)
    expect(adaptiveSampleRateHz(90000, 1)).toBe(192000)
  })

  it('falls back to the highest rate when nothing fits', () => {
    expect(adaptiveSampleRateHz(200000, 1)).toBe(192000)
  })

  /**
   * The bench's own ladder, from `DeviceRanges.sweepSampleRatesHz`. Reported 2026-11-16: a split
   * whose analyzer said 384 kHz still refused to sweep past 0.98 x 96 kHz = 94 080 Hz, because the
   * ladder was the three rates a QA403 captures and nothing could widen it.
   */
  describe('on a bench with its own ladder', () => {
    const SPLIT_384 = [48000, 96000, 192000, 384000]

    it('reaches past 94 kHz where the bench does', () => {
      // 100 kHz needs 0.98 x rate/2 >= 100000, i.e. >= 204082 Hz: nothing in the built-in three.
      expect(adaptiveSampleRateHz(100000, 1)).toBe(192000)
      expect(adaptiveSampleRateHz(100000, 1, SPLIT_384)).toBe(384000)
    })

    it('still picks the lowest rate that covers the band', () => {
      // The whole point of the adaptive rule, and the half a wider ladder could quietly break: a
      // 20 kHz run must not start costing 384 kHz of USB and FFT just because the bench has it.
      expect(adaptiveSampleRateHz(20000, 1, SPLIT_384)).toBe(48000)
      expect(adaptiveSampleRateHz(90000, 1, SPLIT_384)).toBe(192000)
    })

    it('tops out at the bench rather than at the built-in list', () => {
      // 500 kHz fits nothing anywhere -- the fallback is the highest rate this bench has, not the
      // highest the module knows.
      expect(adaptiveSampleRateHz(500000, 1, SPLIT_384)).toBe(384000)
    })

    it('falls back to the built-in ladder when the bench has not reported', () => {
      // Undefined, null and empty are all "nothing connected yet", which every panel can be in
      // while the user types -- and none of them may change the estimate it shows.
      expect(adaptiveSampleRateHz(100000, 1, undefined)).toBe(192000)
      expect(adaptiveSampleRateHz(100000, 1, null)).toBe(192000)
      expect(adaptiveSampleRateHz(100000, 1, [])).toBe(192000)
    })

    it('honours a narrower bench too', () => {
      // A 48 kHz-only card is the other end of the same rule: the fallback is its own top rate.
      expect(adaptiveSampleRateHz(20000, 1, [48000])).toBe(48000)
      expect(adaptiveSampleRateHz(90000, 1, [48000])).toBe(48000)
    })
  })
})

describe('adaptiveFftSize', () => {
  it('clamps to the record-time ceiling the sweeps use, by default', () => {
    // 0.6827 s at every rate, so 1.465 Hz bins at every rate.
    expect(adaptiveFftSize(1, 48000)).toBe(32768)
    expect(adaptiveFftSize(1, 96000)).toBe(65536)
    expect(adaptiveFftSize(1, 192000)).toBe(131072)
  })

  it('reaches the raised ceiling only where the ladder asks for it', () => {
    // The stepped-sine response passes a raised ceiling when its start frequency is below what the
    // standard one can measure. Mirrors SteppedResponseRequest.FftSizeAt — a point the standard
    // ceiling already serves must be sized identically either way, or the low end of a sweep would
    // drag the whole run's record length up with it.
    expect(adaptiveFftSize(2, 48000, 131072)).toBe(131072)
    expect(adaptiveFftSize(1000, 48000, 131072)).toBe(adaptiveFftSize(1000, 48000))
    expect(adaptiveFftSize(1000, 48000, 131072)).toBe(4096)
  })
})

describe('estimateDurationSeconds', () => {
  it('counts the records a stepped-sine point spends before its averages, and a THD point none', () => {
    // A stepped point throws away the record each stimulus change arms; a THD point's first record
    // after the change is its first average.
    const sweep = estimateDurationSeconds(10, 32768, 48000, 1)
    const stepped = estimateDurationSeconds(10, 32768, 48000, 1, 0.5, 0.065, 2)

    const recordSeconds = 32768 / 48000
    expect(stepped - sweep).toBeCloseTo(20 * recordSeconds, 6)
    expect(sweep).toBeCloseTo(10 * (recordSeconds + 0.065 + ANALYSIS_TICK_SECONDS), 9)
  })

  it('agrees with how long the simulator took, 2026-12-04', () => {
    // 20 Hz–20 kHz at 1 per octave, fixed 131072 points at 192 kHz, 1 average, a 365 ms settle
    // (65 ms latency and the 300 ms capture delay), and a noise floor first: took 11 s.
    const fixed =
      estimateDurationSeconds(10, 131072, 192000, 1, 0.5, 0.365) +
      sweepOverheadSeconds({
        measureNoiseFloor: true, noiseFloorRanges: 1, outputReferred: false, probeRecordSeconds: 0,
        averageCount: 1, hopFraction: 0.5, settleSeconds: 0.365,
      })
    expect(Math.abs(fixed - 11)).toBeLessThan(1.5)
    // The same span at 3 per octave, adaptive, 4 averages: one pass took 37.5 s. Counting a record
    // ahead of the averages, as the estimate did, read 44.7.
    const grid = logPerOctave(20, 20000, 3)
    const adaptive =
      estimateAdaptiveDurationSeconds(grid, 192000, 4, 0.5, 0.365) +
      sweepOverheadSeconds({
        measureNoiseFloor: true, noiseFloorRanges: 1, outputReferred: false, probeRecordSeconds: 0,
        averageCount: 4, hopFraction: 0.5, settleSeconds: 0.365,
      })
    expect(Math.abs(adaptive - 37.5)).toBeLessThan(1.5)
  })

  // The four stepped kinds, timed on the simulator through the preview with the same 365 ms settle
  // (StraightWire, noise on, 20 Hz - 20 kHz). Counting two records before the averages, as all four
  // panels did, read the ten-point fixed run 24.6 s against 19.1. What is left is about 5 % low on
  // the adaptive runs at 48 kHz, where the simulator's stimulus latency is one 4096-frame block
  // rather than the QA403's 65 ms.
  describe('agrees with how long the simulator took on the stepped kinds, 2026-12-05', () => {
    const settle = 0.365
    const fixed1: SteppedRunInput = {
      gridHz: steppedGridHz(20, 20000, 1, 192000), adaptive: false, sampleRateHz: 192000, fixedFftSize: 131072,
      averageCount: 1, settleSeconds: settle, startHz: 20, endHz: 20000,
    }
    const rate = adaptiveSampleRateHz(20000, 1)
    const adaptive4: SteppedRunInput = {
      gridHz: steppedGridHz(20, 20000, 3, rate), adaptive: true, sampleRateHz: rate, fixedFftSize: 131072,
      averageCount: 4, settleSeconds: settle, startHz: 20, endHz: 20000,
    }
    const within = (estimate: number, measured: number) =>
      expect(Math.abs(estimate - measured) / measured).toBeLessThan(0.06)

    it('stepped sine: one pass and the range or level probe', () => {
      within(steppedPassSeconds(fixed1) + steppedProbeSeconds(fixed1, false), 19.1)
      within(steppedPassSeconds(fixed1) + steppedProbeSeconds(fixed1, true), 19.0)
      within(steppedPassSeconds(adaptive4) + steppedProbeSeconds(adaptive4, false), 48.1)
      within(steppedPassSeconds(adaptive4) + steppedProbeSeconds(adaptive4, true), 49.1)
    })

    it('crosstalk Both: two passes, one range probe or a level probe per pass', () => {
      within(2 * steppedPassSeconds(fixed1) + steppedProbeSeconds(fixed1, false), 36.3)
      within(2 * steppedPassSeconds(adaptive4) + steppedProbeSeconds(adaptive4, false), 95.4)
      within(2 * steppedPassSeconds(adaptive4) + 2 * steppedProbeSeconds(adaptive4, true), 97.8)
    })

    it('output impedance: two passes and one probe, the load change not counted', () => {
      within(2 * steppedPassSeconds(fixed1) + steppedProbeSeconds(fixed1, false), 18.3 + 17.6)
      within(2 * steppedPassSeconds(adaptive4) + steppedProbeSeconds(adaptive4, false), 48.1 + 47.2)
    })

    it('stepped impedance: n whole records a point, the armed record being the first', () => {
      // 3 per octave, 2 averages, at -30 dBV into the 8 ohm fixture: 31.9 to 32.0 s, measured
      // 2026-12-19 once the throwaway record went. With it, the same run took 41.6 to 42.1 s.
      const run: SteppedRunInput = { ...adaptive4, averageCount: 2 }
      within(steppedImpedanceSeconds(run), 31.9)
    })

    it('a probe capture is capped at 16384 points', () => {
      // The fixed run's 131072 points would make the range probe 1.8 s; it took 0.73.
      expect(steppedProbeSeconds(fixed1, false)).toBeLessThan(0.8)
    })
  })

  // The three broadband kinds, timed the same way (StraightWire, or the 8 ohm resistive fixture for
  // the impedance, noise on). What is left is about 5 % low: the estimators' own work on each
  // record, which grows with the record. The panels' old `(N + 1) x (record + 0.15)` read the first
  // run 4.2 s against 4.8, leaving out the capture delay and the range probe.
  describe('agrees with how long the simulator took on the broadband kinds, 2026-12-05', () => {
    const run = (spanHz: number, multiplier: number, averageCount: number, outputReferred: boolean) => {
      const sampleRateHz = spanHz * 2
      return broadbandRunSeconds({
        sampleRateHz,
        fftSize: Math.round(sampleRateHz / (48000 / 32768)) * multiplier,
        averageCount,
        settleSeconds: 0.365,
        outputReferred,
      })
    }
    const within = (estimate: number, measured: number) =>
      expect(Math.abs(estimate - measured) / measured).toBeLessThan(0.08)

    it('frequency response, chirp and pink noise, at the generator and output-referred', () => {
      within(run(96000, 1, 4, false), 4.77)
      within(run(96000, 1, 4, true), 5.64)
      within(run(24000, 4, 1, false), 6.99)
      within(run(96000, 1, 8, false), 7.83) // the chirp and the pink noise alike
    })

    it('impulse response', () => {
      within(run(96000, 1, 4, false), 4.67)
      within(run(96000, 1, 4, true), 5.65)
    })

    it('impedance, chirp and pink noise', () => {
      within(run(24000, 1, 4, false), 4.69)
      within(run(24000, 1, 10, false), 9.03)
    })
  })

  // A chirp on two clocks starts each record at the chirp's wrap (ChirpRecordAligner), a wait of up
  // to a record, half on average. Measured on a MOTU M4 into a QA403, 2026-12-19, 192 kHz capture,
  // 4 averages of 0.68 s: a pass took 9 s before the alignment and 10 and 11 s after.
  it('counts the wait a two-clock chirp spends starting each record at the wrap', () => {
    const input = {
      sampleRateHz: 192000, fftSize: 131072, averageCount: 4, settleSeconds: 0.365, outputReferred: false,
    }
    const added = broadbandRunSeconds({ ...input, alignedChirp: true }) - broadbandRunSeconds(input)
    expect(added).toBeCloseTo(4 * (131072 / 192000) / 2, 6)
    expect(Math.abs(added - 1.5) / 1.5).toBeLessThan(0.35)
  })
})

describe('sweepTraceLabel', () => {
  it('names the THD family by harmonic, with an n prefix under the normalized method', () => {
    expect(sweepTraceLabel('thd', 'Conventional')).toBe('THD')
    expect(sweepTraceLabel('d2', 'Conventional')).toBe('D2')
    expect(sweepTraceLabel('d6plus', 'FrequencyNormalized')).toBe('nD6+')
    expect(sweepTraceLabel('magnitude', 'FrequencyNormalized')).toBe('Magn')
  })

  it('names the IMD family by order, and never with an n prefix', () => {
    expect(sweepTraceLabel('thd', 'Conventional', 'imd')).toBe('IMD')
    expect(sweepTraceLabel('d2', 'Conventional', 'imd')).toBe('IM2')
    expect(sweepTraceLabel('d5', 'Conventional', 'imd')).toBe('IM5')
    expect(sweepTraceLabel('d6plus', 'Conventional', 'imd')).toBe('IM6+')
    expect(sweepTraceLabel('d3', 'FrequencyNormalized', 'imd')).toBe('IM3')
    expect(sweepTraceLabel('noise', 'Conventional', 'imd')).toBe('Noise')
    expect(sweepTraceLabel('magnitude', 'Conventional', 'imd')).toBe('Magn')
  })

  // Both are integrated over the measurement band rather than referenced to one harmonic, so like
  // Magnitude and Noise they have no normalized counterpart to be renamed into.
  it('leaves the two band figures unprefixed under the normalized method', () => {
    expect(sweepTraceLabel('thdn', 'FrequencyNormalized')).toBe('THD+N')
    expect(sweepTraceLabel('snr', 'FrequencyNormalized')).toBe('SNR')
  })
})

describe('sweepTraceValue for the band figures', () => {
  const point = (over: Partial<ThdSweepPoint> = {}) =>
    ({ thdNPercent: 0.5, snrDb: 95, thdPercent: 0.4, harmonicPercent: [], ...over }) as ThdSweepPoint

  it('plots THD+N as the percentage it is stored as', () => {
    expect(sweepTraceValue(point(), 'thdn', 'Conventional')).toBe(0.5)
    // Not normalized: there is no per-harmonic reference for an integrated figure.
    expect(sweepTraceValue(point(), 'thdn', 'FrequencyNormalized')).toBe(0.5)
  })

  /**
   * The one conversion on this chart. SNR counts upward and the axis counts down from the
   * fundamental, so the trace draws the noise the figure measures: 95 dB SNR is 0.0018 % of the
   * fundamental, which is where it can be read against THD, THD+N and the noise floor. The report
   * table and the CSV print the 95 dB instead -- see sweepMetricRow.
   */
  it('plots SNR as the noise it measures, not as the ratio', () => {
    expect(sweepTraceValue(point({ snrDb: 95 }), 'snr', 'Conventional')).toBeCloseTo(0.001778, 6)
    expect(sweepTraceValue(point({ snrDb: 0 }), 'snr', 'Conventional')).toBeCloseTo(100, 6)
    expect(sweepTraceValue(point({ snrDb: 20 }), 'snr', 'Conventional')).toBeCloseTo(10, 6)
  })

  // An IMD point has neither figure (imd/points.ts fills both with NaN), and the chart draws NaN
  // as a gap rather than as a zero at the bottom of the plot.
  it('is NaN where the point has no SNR', () => {
    expect(sweepTraceValue(point({ snrDb: Number.NaN }), 'snr', 'Conventional')).toBeNaN()
  })
})
