import { describe, expect, it } from 'vitest'
import { burstDecaySlice, impedanceCurves, smoothedMagnitude } from './curves'
import * as m from './models'
import type { Cascade } from './biquad'
import { oscillatorSpectrum } from './oscillator'
import {
  CLIP_RAIL_VOLTS,
  QUANTISER_FULL_SCALE_VOLTS,
  QUANTISER_STEP_VOLTS,
  clipper,
  coreSaturation,
  crossover,
  harmonicsOfSine,
  quantise,
  slewLimit,
  slewOnsetHz,
  thdVsAmplitude,
  triode,
} from './waveshapers'

// Every figure here was measured through the app against the simulator on 2026-09-11 (24 kHz
// span, 1/24-octave smoothing on the response screens; the impedance screen's defaults; the THD
// sweeps' defaults at the level named). A model in models.ts or waveshapers.ts that drifts from
// SimulatedDut.For fails here rather than quietly drawing a picture the simulator no longer makes.

const db = (dut: Cascade, f: number, smoothing = 24) => 20 * Math.log10(smoothedMagnitude(dut, f, smoothing))

describe('linear models against the app', () => {
  it('loudspeaker: +4.59 dB at 230 Hz, −2.67 at 2 kHz, +1.24 at 15 kHz, −15.3 at 22 kHz', () => {
    const d = m.loudspeaker(48000)
    expect(db(d, 230)).toBeCloseTo(4.59, 0)
    expect(db(d, 2000)).toBeCloseTo(-2.67, 0)
    expect(db(d, 15000)).toBeCloseTo(1.24, 0)
    expect(db(d, 22000)).toBeCloseTo(-15.3, 0)
    // Unsmoothed, the reflection comb puts 15 kHz several dB away from the smoothed figure.
    expect(Math.abs(db(d, 15000, 0) - 1.24)).toBeGreaterThan(1)
  })

  it('phono RIAA: +19.25 dB at 20 Hz, −13.94 at 10 kHz, −19.63 at 20 kHz', () => {
    const d = m.phonoRiaa(48000)
    expect(db(d, 20)).toBeCloseTo(19.25, 1)
    expect(db(d, 10000)).toBeCloseTo(-13.94, 1)
    expect(db(d, 20000)).toBeCloseTo(-19.63, 1)
  })

  it('DSP processor: −2.84 dB at 20 kHz, 576 samples of delay at 48 kHz', () => {
    const d = m.digitalProcessor(48000)
    expect(db(d, 20000)).toBeCloseTo(-2.84, 0)
    expect(db(d, 10000)).toBeCloseTo(0, 1)
    // The impulse peaks at the delay.
    const h = d.impulse(700)
    let peak = 0
    for (let i = 1; i < h.length; i++) if (Math.abs(h[i]!) > Math.abs(h[peak]!)) peak = i
    expect(peak).toBeGreaterThanOrEqual(576)
    expect(peak).toBeLessThanOrEqual(578)
  })

  it('bandpass: −0.34 dB at the centre and 57 Hz wide at −3 dB through 1/24-octave smoothing, exact without', () => {
    const d = m.bandpassFilter(48000)
    // The port smooths by sampling the curve rather than the app's bins, so a peak this sharp lands
    // within 0.15 dB of the measured −0.34 rather than on it.
    expect(db(d, 1000)).toBeCloseTo(-0.34, 0)
    expect(db(d, 1000, 0)).toBeCloseTo(0, 2)
    expect(db(d, 500)).toBeCloseTo(-29.5, 0)
    // The half-power points of a Q-20 resonance sit at 1000 × (1 ± 1/40).
    expect(db(d, 975, 0)).toBeCloseTo(-3, 0)
    expect(db(d, 1025, 0)).toBeCloseTo(-3, 0)
    expect(burstDecaySlice(d, 1000, 30).at(-1)![1] - burstDecaySlice(d, 1000, 30)[20 * 8]![1]).toBeCloseTo(-10 * m.BANDPASS_DB_PER_PERIOD, 1)
  })

  it('marginally stable: a +12 dB peak that reads +2.2 dB through 1/24-octave smoothing', () => {
    const d = m.marginallyStable(48000)
    expect(db(d, 1000, 0)).toBeCloseTo(12, 1)
    expect(db(d, 1000)).toBeCloseTo(2.2, 0)
    expect(db(d, 900, 0)).toBeCloseTo(0, 2)
  })
})

describe('impedance fixtures against the app', () => {
  const at = (z: ReturnType<typeof impedanceCurves>, f: number) => {
    let b = 0
    for (let i = 0; i < z.magnitudeOhms.length; i++) if (Math.abs(z.magnitudeOhms[i]![0] - f) < Math.abs(z.magnitudeOhms[b]![0] - f)) b = i
    return { ohms: z.magnitudeOhms[b]![1], deg: z.phaseDeg[b]![1] }
  }

  it('8 Ω reads 8.000 Ω at 0.00° everywhere', () => {
    const z = impedanceCurves(m.fixtureResistive(48000), 100, 10, 22800, 500)
    for (const [, ohms] of z.magnitudeOhms) expect(ohms).toBeCloseTo(8, 6)
    for (const [, deg] of z.phaseDeg) expect(deg).toBeCloseTo(0, 6)
  })

  it('6 Ω + 1 mH: 8.49 Ω at 45° at 955 Hz, and the warped 350 Ω at 20 kHz the app measured', () => {
    const z = impedanceCurves(m.fixtureReactive(48000), 100, 10, 22800, 4000)
    expect(at(z, 955).ohms).toBeCloseTo(8.49, 1)
    expect(at(z, 955).deg).toBeCloseTo(45, 0)
    expect(at(z, 20000).ohms).toBeGreaterThan(340)
    expect(at(z, 20000).ohms).toBeLessThan(365)
  })

  it('47 µF: 0.416 Ω at −44° at 10 kHz, 0.306 Ω at 20 kHz', () => {
    const z = impedanceCurves(m.fixtureCapacitive(48000), 100, 10, 22800, 4000)
    expect(at(z, 10000).ohms).toBeCloseTo(0.416, 2)
    expect(at(z, 10000).deg).toBeCloseTo(-44, 0)
    expect(at(z, 20000).ohms).toBeCloseTo(0.306, 2)
  })

  it('loudspeaker: 60.0 Ω at 0° at 45 Hz, 6.40 Ω at 10 kHz', () => {
    const z = impedanceCurves(m.fixtureLoudspeaker(48000), 100, 10, 22800, 4000)
    expect(at(z, 45).ohms).toBeCloseTo(60, 0)
    expect(Math.abs(at(z, 45).deg)).toBeLessThan(1)
    expect(at(z, 10000).ohms).toBeCloseTo(6.4, 1)
  })

  it('short: 0.120 Ω flat, 0.128 Ω at 20° by 10 kHz', () => {
    const z = impedanceCurves(m.fixtureShort(48000), 100, 10, 22800, 4000)
    expect(at(z, 100).ohms).toBeCloseTo(0.12, 3)
    expect(at(z, 10000).ohms).toBeCloseTo(0.128, 2)
    expect(at(z, 10000).deg).toBeCloseTo(20, 0)
  })
})

describe('nonlinear models against the app', () => {
  it('SE triode: 0.716 % at 1 V rms, and 1 dB per dB below it', () => {
    const at1V = harmonicsOfSine(triode, Math.SQRT2, 1000, 192000)
    // The app's points sit about 2 % under the polynomial (the ADC's soft clip on the peaks).
    expect(at1V.thdPercent).toBeCloseTo(0.716, 1)
    const at100mV = harmonicsOfSine(triode, 0.1 * Math.SQRT2, 1000, 192000)
    expect(at1V.harmonicsPercent[0]! / at100mV.harmonicsPercent[0]!).toBeCloseTo(10, 0)
  })

  it('class AB: a 3.4 % hump near −32 dBV, nothing at 1 V, −1.9 dB of gain in the notch', () => {
    const c = thdVsAmplitude(crossover, 0.001, 1)
    const peak = c.thd.reduce((a, b) => (b[1] > a[1] ? b : a))
    expect(peak[1]).toBeCloseTo(3.44, 0)
    // The sweep's own grid decides where the app's peak lands; the curve's true peak is 0.7 dB higher.
    expect(Math.abs(20 * Math.log10(peak[0]) - -31.8)).toBeLessThan(1)
    expect(c.thd.at(-1)![1]).toBeLessThan(0.002)
    const r = harmonicsOfSine(crossover, 0.001 * Math.SQRT2, 1000, 192000)
    expect(20 * Math.log10(r.fundamentalPeakV / (0.001 * Math.SQRT2))).toBeCloseTo(-1.93, 1)
  })

  it('solid state: nothing at 676 mV, 13 % at 1 V rms', () => {
    expect(harmonicsOfSine(clipper, 0.676 * Math.SQRT2, 1000, 192000).thdPercent).toBeLessThan(0.002)
    expect(harmonicsOfSine(clipper, Math.SQRT2, 1000, 192000).thdPercent).toBeCloseTo(13.4, 0)
  })

  it('output transformer: 4.9 % at 19 Hz and 0 dBV, 0.75 % at 61 Hz, nothing at 1 kHz', () => {
    const thd = (f: number) => harmonicsOfSine(coreSaturation(192000), Math.SQRT2, f, 192000, 8, Infinity, 0.25).thdPercent
    expect(thd(19.04)).toBeCloseTo(4.87, 0)
    expect(thd(60.6)).toBeCloseTo(0.75, 0)
    expect(thd(1000)).toBeLessThan(0.002)
  })

  it('oscillator: sings at 1009 Hz at −9 dBV with odd harmonics only', () => {
    const s = oscillatorSpectrum(48000)
    expect(s.fundamentalHz).toBeCloseTo(1009.3, 0)
    expect(s.lines[0]!.dbv).toBeCloseTo(-9.0, 1)
    expect(s.lines[1]!.dbv).toBeLessThan(-100)
    expect(s.lines[2]!.dbv - s.lines[0]!.dbv).toBeCloseTo(-52.7, 0)
  })
})

describe('the slew limiter and the quantiser against the app', () => {
  // Both figures measured through the real simulator on 2026-11-25, at 48 kS/s with the harmonic
  // stack off, by `SimulatedDutTests.ProbeFigures`. These two shapers are a second implementation
  // of `SimulatedDut.Shape`, so what this pins is that the manual's computed pictures are the
  // filter the app applies.
  const RATE = 48_000

  it('slew limiter: exactly nothing below the onset', () => {
    // 1 V RMS is 1.414 V peak, whose onset is 1407 Hz — so 1 kHz is below it and the clamp never
    // binds. Exactly zero, not nearly: the app reads 0.0000 % there too.
    expect(slewOnsetHz(Math.SQRT2)).toBeCloseTo(1407, -1)

    const r = harmonicsOfSine(slewLimit(RATE), Math.SQRT2, 1000, RATE, 4, 24_000)
    expect(r.thdPercent).toBeLessThan(1e-6)
    expect(20 * Math.log10(r.fundamentalPeakV / Math.SQRT2)).toBeCloseTo(0, 5)
  })

  it('slew limiter: 9.4 % and −1.17 dB at 2 kHz, 1 V RMS', () => {
    // The app reads THD 9.44 %, D3 9.15 %, gain −1.167 dB. A third of an octave above the onset and
    // already most of the way to a triangle.
    const r = harmonicsOfSine(slewLimit(RATE), Math.SQRT2, 2000, RATE, 4, 24_000)
    expect(r.thdPercent).toBeCloseTo(9.4, 0)
    expect(r.harmonicsPercent[1]!).toBeCloseTo(9.2, 0)
    expect(20 * Math.log10(r.fundamentalPeakV / Math.SQRT2)).toBeCloseTo(-1.17, 1)
  })

  it('slew limiter: the level falls 6 dB an octave once it is fully limited', () => {
    // What climbs past the onset is the gain loss rather than the distortion: the output is a
    // triangle of amplitude SR/4f. The app reads −7.02 dB at 4 kHz and this reads −6.88; the THD
    // there is NOT pinned, because at 48 kS/s a 4 kHz triangle is twelve samples a cycle and its
    // exact harmonic content depends on where those samples land — 11.2 % against 13.1 %, the same
    // waveform read two ways. The level does not care, which is why this is the figure to check.
    const gainAt = (f: number) =>
      20 * Math.log10(harmonicsOfSine(slewLimit(RATE), Math.SQRT2, f, RATE, 4, 24_000).fundamentalPeakV / Math.SQRT2)

    expect(gainAt(4000)).toBeCloseTo(-6.9, 0)
    // Doubling the frequency costs about another 6 dB: 1/f, which is the power bandwidth.
    expect(gainAt(8000) - gainAt(4000)).toBeCloseTo(-6, 0)
  })

  it('quantiser: 5.1 %, 0.148 % and 0.0048 % at 1, 10 and 100 mV RMS', () => {
    // The app reads 5.06 / 0.149 / 0.0051 % for the same tone at 1002 Hz. Not at 1000 Hz, where it
    // reads 6.47 / 0.717 / 0.050: at 48 kS/s a 1 kHz tone is exactly 48 samples a period, so an
    // undithered error repeats on the tone's own period and every bit of it lands on its harmonics.
    // This analyses 996.09 Hz — the tone snapped to its own record — which is not locked, and
    // agrees with the app's unlocked figures to about a percent.
    for (const [vrms, expected] of [[0.001, 5.08], [0.01, 0.148], [0.1, 0.0048]] as const) {
      const r = harmonicsOfSine(quantise, vrms * Math.SQRT2, 1000, RATE, 8)
      expect(r.thdPercent / expected).toBeCloseTo(1, 1)
      // Odd only: rounding is symmetric about zero.
      expect(r.harmonicsPercent[0]!).toBeLessThan(1e-9)
    }
  })

  it('quantiser: one step, and silence below half of one', () => {
    expect(QUANTISER_STEP_VOLTS * 1e6).toBeCloseTo(488.28, 1)

    // A quarter of a step never reaches a code.
    for (let i = 0; i < 64; i++) {
      expect(Math.abs(quantise((QUANTISER_STEP_VOLTS / 4) * Math.sin(i)))).toBe(0)
    }

    // And it runs out of codes at the same rail the solid-state model clips at.
    expect(quantise(5)).toBeCloseTo(QUANTISER_FULL_SCALE_VOLTS, 9)
    expect(QUANTISER_FULL_SCALE_VOLTS).toBe(CLIP_RAIL_VOLTS)
  })

  it('quantiser: the error is half a step whatever the level, which is the whole curve', () => {
    // The claim behind the one-dB-per-dB fall: a fixed quantity in volts under a rising signal is a
    // ratio that falls as fast as the signal climbs.
    for (const peak of [0.002, 0.02, 0.2, 0.9]) {
      let worst = 0
      for (let i = 0; i < 4096; i++) {
        const x = peak * Math.sin((2 * Math.PI * 997 * i) / RATE)
        worst = Math.max(worst, Math.abs(quantise(x) - x))
      }
      expect(worst).toBeLessThanOrEqual(QUANTISER_STEP_VOLTS / 2 + 1e-12)
      expect(worst).toBeGreaterThan(QUANTISER_STEP_VOLTS / 4)
    }
  })
})
