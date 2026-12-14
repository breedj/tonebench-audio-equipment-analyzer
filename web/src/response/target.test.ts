import { describe, expect, it } from 'vitest'
import type { ResponseTrace } from '../composables/useFrequencyResponse'
import {
  DEFAULT_RESPONSE_TARGET,
  channelMatchDb,
  deviationReadings,
  deviationTrace,
  normalisationHz,
  targetActive,
  targetCurveOnto,
  targetGainDb,
  targetLabel,
  targetReadingRows,
  targetSettingsFromStored,
  type ResponseTargetSettings,
} from './target'

const riaa: ResponseTargetSettings = { ...DEFAULT_RESPONSE_TARGET, name: 'RiaaPlayback' }

function bandwidth() {
  return { dropDb: 1, symmetric: true, lowerHz: 0, upperHz: 0, bandwidthHz: 0, lowerClamped: false, upperClamped: false }
}

/** A trace on a log grid whose level is `levelDb(f)`, min and max equal unless `ripple` widens them. */
function traceOf(levelDb: (f: number) => number, opts: { fromHz?: number; toHz?: number; ripple?: number; kind?: ResponseTrace['kind'] } = {}): ResponseTrace {
  const from = opts.fromHz ?? 10
  const to = opts.toHz ?? 40000
  const n = 400
  const freqHz: number[] = []
  for (let i = 0; i < n; i++) freqHz.push(from * Math.pow(to / from, i / (n - 1)))
  const ripple = opts.ripple ?? 0
  return {
    kind: opts.kind ?? 'Gain',
    startFreqHz: from,
    endFreqHz: to,
    freqHz,
    magnitudeMinDb: freqHz.map((f) => levelDb(f) - ripple),
    magnitudeMaxDb: freqHz.map((f) => levelDb(f) + ripple),
    phaseDeg: freqHz.map(() => 0),
    coherence: freqHz.map(() => 1),
    groupDelayS: null,
    phaseDelayS: null,
    oneDb: bandwidth(),
    threeDb: { ...bandwidth(), dropDb: 3, symmetric: false },
    peakDb: 0,
    peakFreqHz: 1000,
    referenceDb: null,
    referenceMode: null,
    referenceFellBackToPeak: false,
  }
}

/**
 * A decimated chirp trace as the server makes one: each column spans the frequencies between its
 * neighbours, so its min and max are the curve's extremes across that span, widened by `ripple`.
 */
function columnsOf(levelDb: (f: number) => number, ripple = 0): ResponseTrace {
  const n = 600
  const freqHz: number[] = []
  for (let i = 0; i < n; i++) freqHz.push(10 * Math.pow(4000, i / (n - 1)))
  const edges = freqHz.map((f, i) => [i > 0 ? (freqHz[i - 1] + f) / 2 : f, i < n - 1 ? (f + freqHz[i + 1]) / 2 : f])
  const trace = traceOf(levelDb)
  trace.freqHz = freqHz
  trace.magnitudeMaxDb = edges.map(([lo, hi]) => Math.max(levelDb(lo), levelDb(hi)) + ripple)
  trace.magnitudeMinDb = edges.map(([lo, hi]) => Math.min(levelDb(lo), levelDb(hi)) - ripple)
  return trace
}

describe('the target curves', () => {
  // The published RIAA playback table (re 1 kHz). Every phono reference quotes these four figures.
  it.each([
    [20, 19.274],
    [50, 16.946],
    [100, 13.088],
    [1000, 0],
    [10000, -13.734],
    [20000, -19.62],
  ])('RIAA playback reads %d Hz at %f dB', (freqHz, expectedDb) => {
    expect(targetGainDb(riaa, freqHz)).toBeCloseTo(expectedDb, 2)
  })

  it('reads exactly 0 dB at 1 kHz for every target', () => {
    for (const name of ['RiaaPlayback', 'RiaaPlaybackIec', 'RiaaRecord', 'Deemphasis50', 'Deemphasis75', 'Custom'] as const) {
      expect(targetGainDb({ ...DEFAULT_RESPONSE_TARGET, name }, 1000)).toBeCloseTo(0, 12)
    }
  })

  it('makes the record curve the exact negation of playback', () => {
    for (const f of [20, 63, 500, 2000, 15000]) {
      expect(targetGainDb({ ...riaa, name: 'RiaaRecord' }, f)).toBeCloseTo(-targetGainDb(riaa, f)!, 12)
      expect(targetGainDb({ ...riaa, invert: true }, f)).toBeCloseTo(-targetGainDb(riaa, f)!, 12)
    }
  })

  it('adds the IEC amendment as a 7950 µs high-pass, 3 dB down at 20 Hz', () => {
    const iec = { ...riaa, name: 'RiaaPlaybackIec' as const }
    // −3.01 dB at 1/(2π·7950 µs) = 20.02 Hz. The high-pass is −0.0017 dB at 1 kHz, so the
    // renormalisation there lifts everything above the corner by that much.
    expect(targetGainDb(riaa, 20)! - targetGainDb(iec, 20)!).toBeCloseTo(3.0, 1)
    expect(targetGainDb(riaa, 10000)! - targetGainDb(iec, 10000)!).toBeCloseTo(-0.0017, 4)
  })

  it('places a 75 µs de-emphasis 3 dB down at its own corner, re 1 kHz', () => {
    const corner = 1 / (2 * Math.PI * 75e-6)
    const deemph = { ...DEFAULT_RESPONSE_TARGET, name: 'Deemphasis75' as const }
    const at1k = -10 * Math.log10(1 + (2 * Math.PI * 1000 * 75e-6) ** 2)
    expect(targetGainDb(deemph, corner)).toBeCloseTo(-3.0103 - at1k, 3)
  })

  it('builds the custom target from the boxes, leaving a 0 out', () => {
    const custom = { ...DEFAULT_RESPONSE_TARGET, name: 'Custom' as const }
    // The defaults are RIAA's own three time constants.
    expect(targetGainDb(custom, 20)).toBeCloseTo(targetGainDb(riaa, 20)!, 9)
    const onePole = { ...custom, customZeroUs: 0, customPole2Us: 0, customPoleUs: 75 }
    expect(targetGainDb(onePole, 5000)).toBeCloseTo(targetGainDb({ ...custom, name: 'Deemphasis75' }, 5000)!, 9)
    expect(targetActive({ ...custom, customPoleUs: 0, customZeroUs: 0, customPole2Us: 0 })).toBe(false)
  })

  it('has no curve at all under None', () => {
    expect(targetGainDb(DEFAULT_RESPONSE_TARGET, 1000)).toBeNull()
    expect(targetActive(DEFAULT_RESPONSE_TARGET)).toBe(false)
  })
})

describe('the deviation', () => {
  it('reads 0.000 dB everywhere for a curve that is the target, whatever its level', () => {
    const measured = traceOf((f) => 34.5 + targetGainDb(riaa, f)!)
    const deviated = deviationTrace(measured, riaa)
    // Meeting at 1 kHz interpolates between two of the 400 columns: ~1e-5 dB, which is the precision.
    for (const v of deviated.magnitudeMaxDb) expect(v).toBeCloseTo(0, 4)
    const r = deviationReadings(measured, riaa)!
    expect(r.worstDb).toBeCloseTo(0, 4)
    expect(r.pass).toBe(true)
  })

  it('is measured from the normalisation frequency, which the curve meets the target at', () => {
    // A curve 0.3 dB high above 5 kHz: normalised at 1 kHz it reads +0.3 up there and 0 below.
    const measured = traceOf((f) => targetGainDb(riaa, f)! + (f > 5000 ? 0.3 : 0))
    const r = deviationReadings(measured, riaa)!
    expect(r.maxDevDb).toBeCloseTo(0.3, 4)
    expect(r.spots.find((s) => s.freqHz === 100)!.devDb).toBeCloseTo(0, 4)
    // Normalised at 10 kHz instead, the same curve reads 0.3 low below 5 kHz.
    const at10k = deviationReadings(measured, { ...riaa, normHz: 10000 })!
    expect(at10k.minDevDb).toBeCloseTo(-0.3, 4)
  })

  it('judges the min and the max of each column, so a ripple inside one is not hidden', () => {
    const measured = columnsOf((f) => targetGainDb(riaa, f)!, 0.4)
    const r = deviationReadings(measured, { ...riaa, tolDb: 0.5 })!
    expect(r.maxDevDb).toBeCloseTo(0.4, 3)
    expect(r.minDevDb).toBeCloseTo(-0.4, 3)
    expect(r.pass).toBe(true)
    expect(deviationReadings(measured, { ...riaa, tolDb: 0.3 })!.pass).toBe(false)
  })

  it('does not read the target’s own slope across a decimated column as a deviation', () => {
    // A chirp column spans several bins, so a curve that IS the target has, in each column, a min
    // and a max that differ by however much the target falls across that column — 0.05 dB at 7 kHz
    // on a 192 kHz chirp. Read against the target at the centre, that spread was a comb of vertical
    // lines under the deviation and the worst deviation of a perfect phono stage.
    const measured = columnsOf((f) => 12 + targetGainDb(riaa, f)!)
    const n = measured.freqHz.length
    const spread = Math.max(...measured.magnitudeMaxDb.map((v, i) => v - measured.magnitudeMinDb[i]))
    expect(spread).toBeGreaterThan(0.02)

    const deviated = deviationTrace(measured, riaa)
    for (let i = 1; i < n - 1; i++) {
      expect(Math.abs(deviated.magnitudeMaxDb[i])).toBeLessThan(1e-3)
      expect(Math.abs(deviated.magnitudeMinDb[i])).toBeLessThan(1e-3)
    }
    expect(Math.abs(deviationReadings(measured, riaa)!.worstDb)).toBeLessThan(1e-3)
  })

  it('still reads a stepped tone at its own frequency, a point having no column to span', () => {
    // Five points an octave, min equal to max: the target is read at each tone and nowhere else.
    const measured = traceOf((f) => targetGainDb(riaa, f)! + (f > 8000 ? 0.2 : 0))
    const coarse = { ...measured, freqHz: [100, 1000, 10000] }
    coarse.magnitudeMaxDb = coarse.freqHz.map((f) => targetGainDb(riaa, f)! + (f > 8000 ? 0.2 : 0))
    coarse.magnitudeMinDb = [...coarse.magnitudeMaxDb]
    const deviated = deviationTrace(coarse, riaa)
    expect(deviated.magnitudeMaxDb[2]).toBeCloseTo(0.2, 6)
    expect(deviated.magnitudeMinDb[2]).toBeCloseTo(0.2, 6)
    expect(deviated.magnitudeMaxDb[0]).toBeCloseTo(0, 6)
  })

  it('reads the band’s own edges between columns, so a coarse sweep is judged to 20 kHz', () => {
    // Columns at 10 kHz and 24 kHz only around the top edge: the curve falls 1 dB per kHz above 18 kHz.
    const measured = traceOf((f) => targetGainDb(riaa, f)! - Math.max(0, (f - 18000) / 1000))
    const coarse = { ...measured, freqHz: [100, 1000, 10000, 24000] }
    coarse.magnitudeMaxDb = coarse.freqHz.map((f) => targetGainDb(riaa, f)! - Math.max(0, (f - 18000) / 1000))
    coarse.magnitudeMinDb = [...coarse.magnitudeMaxDb]
    const r = deviationReadings(coarse, riaa)!
    expect(r.toHz).toBe(20000)
    expect(r.minDevHz).toBe(20000)
    // Interpolated in log f between −0 at 10 kHz and −6 at 24 kHz.
    expect(r.minDevDb).toBeCloseTo(-6 * Math.log10(2) / Math.log10(2.4), 2)
  })

  it('judges only inside the tolerance band', () => {
    const measured = traceOf((f) => targetGainDb(riaa, f)! + (f < 15 ? -5 : 0))
    const r = deviationReadings(measured, riaa)!
    expect(r.pass).toBe(true)
    expect(r.fromHz).toBeGreaterThanOrEqual(20)
    expect(r.toHz).toBeLessThanOrEqual(20000)
  })

  it('clamps the normalisation frequency into the measured band rather than drawing nothing', () => {
    const measured = traceOf((f) => targetGainDb(riaa, f)!, { fromHz: 2000, toHz: 20000 })
    expect(normalisationHz(measured, riaa)).toBeCloseTo(2000, 6)
    expect(deviationReadings(measured, riaa)!.worstDb).toBeCloseTo(0, 4)
  })

  it('leaves the phase, coherence and columns of the trace as they were', () => {
    const measured = traceOf((f) => targetGainDb(riaa, f)!)
    measured.phaseDeg = measured.freqHz.map((f) => -f / 100)
    const deviated = deviationTrace(measured, riaa)
    expect(deviated.phaseDeg).toBe(measured.phaseDeg)
    expect(deviated.freqHz).toBe(measured.freqHz)
    expect(deviated.coherence).toBe(measured.coherence)
  })

  it('gives no readings with no target', () => {
    expect(deviationReadings(traceOf(() => 0), DEFAULT_RESPONSE_TARGET)).toBeNull()
    expect(deviationReadings(null, riaa)).toBeNull()
  })

  it('draws the overlay target on the measured curve’s own level', () => {
    const measured = traceOf((f) => 40 + targetGainDb(riaa, f)!)
    const onto = targetCurveOnto(measured, riaa, [20, 1000, 20000])
    expect(onto[0]).toBeCloseTo(40 + 19.274, 2)
    expect(onto[1]).toBeCloseTo(40, 4)
    expect(onto[2]).toBeCloseTo(40 - 19.62, 2)
  })

  it('reads the channel matching as the largest difference of the two deviations', () => {
    const left = traceOf((f) => targetGainDb(riaa, f)!, { kind: 'Left' })
    const right = traceOf((f) => targetGainDb(riaa, f)! + (f > 10000 ? -0.25 : 0), { kind: 'Right' })
    const match = channelMatchDb(left, right, riaa)!
    expect(match.db).toBeCloseTo(0.25, 4)
    expect(match.freqHz).toBeGreaterThan(10000)
  })
})

describe('the stored settings', () => {
  it('restores the defaults from nothing', () => {
    expect(targetSettingsFromStored(undefined)).toEqual(DEFAULT_RESPONSE_TARGET)
    expect(targetSettingsFromStored('RIAA')).toEqual(DEFAULT_RESPONSE_TARGET)
  })

  it('round-trips every field', () => {
    const stored: ResponseTargetSettings = {
      name: 'Custom',
      customPoleUs: 3180,
      customZeroUs: 50,
      customPole2Us: 0,
      invert: true,
      mode: 'Overlay',
      normHz: 400,
      tolDb: 1,
      tolFromHz: 30,
      tolToHz: 15000,
      topDb: 3,
      bottomDb: -1,
    }
    expect(targetSettingsFromStored(JSON.parse(JSON.stringify(stored)))).toEqual(stored)
  })

  it('refuses a name it does not know and a window with no height, field by field', () => {
    const s = targetSettingsFromStored({ name: 'Mystery', tolDb: -1, topDb: -3, bottomDb: 2, normHz: 0 })
    expect(s.name).toBe('None')
    expect(s.tolDb).toBe(DEFAULT_RESPONSE_TARGET.tolDb)
    expect(s.normHz).toBe(DEFAULT_RESPONSE_TARGET.normHz)
    expect([s.topDb, s.bottomDb]).toEqual([DEFAULT_RESPONSE_TARGET.topDb, DEFAULT_RESPONSE_TARGET.bottomDb])
  })

  it('names the target in force', () => {
    expect(targetLabel(riaa)).toBe('RIAA playback')
    expect(targetLabel({ ...riaa, invert: true })).toBe('RIAA playback, inverted')
    expect(targetLabel({ ...riaa, name: 'Custom', customZeroUs: 0 })).toBe('Custom (3180 / – / 75 µs)')
  })
})

describe('the reading rows', () => {
  it('prints the verdict, the worst figure and the spots in one wording', () => {
    const measured = traceOf((f) => targetGainDb(riaa, f)! + (f > 15000 ? -0.8 : 0))
    const rows = targetReadingRows(deviationReadings(measured, riaa), riaa, { db: 0.123, freqHz: 12000 })
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.value]))
    expect(byLabel['Target']).toBe('RIAA playback')
    expect(byLabel['Verdict']).toBe('Fail (±0.50 dB)')
    expect(byLabel['Worst deviation']).toMatch(/^−0\.80 dB at 1\d\.\d+ kHz$/)
    expect(byLabel['At 100 Hz']).toBe('0.00 dB')
    expect(byLabel['Left − right']).toBe('+0.12 dB at 12 kHz')
  })

  it('prints nothing with no target', () => {
    expect(targetReadingRows(null, riaa)).toEqual([])
    expect(targetReadingRows(deviationReadings(traceOf(() => 0), riaa), DEFAULT_RESPONSE_TARGET)).toEqual([])
  })
})
