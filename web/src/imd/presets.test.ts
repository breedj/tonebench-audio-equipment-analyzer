import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  dimTones,
  IMD_PRESETS,
  IMD_SWEEP_PRESETS,
  imdPreset,
  imdProductFrequencies,
  imdReach,
  imdSpecFromStimulus,
  pinnedPairFor,
  pinnedPairIsSet,
  presetTones,
  sineEquivalentDbv,
  sineEquivalentOf,
  squareHarmonicCount,
  squarePeakFactor,
  toneLevelsDbv,
} from './presets'

describe('toneLevelsDbv', () => {
  it('splits a 4:1 pair to -1.94 and -13.98 dB below the sine-equivalent level', () => {
    const { lowDbv, highDbv } = toneLevelsDbv(0, 4)
    expect(lowDbv).toBeCloseTo(-1.94, 2)
    expect(highDbv).toBeCloseTo(-13.98, 2)
  })

  it('splits a 1:1 pair to -6.02 dB each', () => {
    const { lowDbv, highDbv } = toneLevelsDbv(24, 1)
    expect(lowDbv).toBeCloseTo(17.98, 2)
    expect(highDbv).toBeCloseTo(17.98, 2)
  })
})

describe('presetTones', () => {
  it('smpte splits the sine-equivalent level 4:1 across 60 Hz and 7 kHz', () => {
    expect(presetTones(imdPreset('Smpte'), -6)).toEqual([
      { freqHz: 60, ampDbv: -7.94 },
      { freqHz: 7000, ampDbv: -19.98 },
    ])
  })

  it('ccif splits it equally across 19 and 20 kHz', () => {
    expect(presetTones(imdPreset('CcifItu'), 0)).toEqual([
      { freqHz: 19000, ampDbv: -6.02 },
      { freqHz: 20000, ampDbv: -6.02 },
    ])
  })

  it('carries the tutorial defaults for every preset', () => {
    expect(IMD_PRESETS.map((p) => [p.value, p.lowHz, p.highHz, p.ratio, p.method, p.defaultMaxOrder])).toEqual([
      ['Custom', 0, 0, 1, 'Smpte', 5],
      ['Smpte', 60, 7000, 4, 'Smpte', 5],
      ['Din', 250, 8000, 4, 'Smpte', 5],
      ['CcifItu', 19000, 20000, 1, 'Ccif', 3],
      ['Ccif18p5', 18500, 19500, 1, 'Ccif', 3],
      ['Dim', 3150, 15000, 4, 'Smpte', 5],
    ])
  })
})

describe('sineEquivalentDbv', () => {
  it('round-trips the two-sine presets', () => {
    const twoSine = IMD_PRESETS.filter((p) => p.value !== 'Custom' && p.stimulus !== 'SquarePlusSine')
    expect(twoSine.length).toBeGreaterThan(2)
    for (const preset of twoSine) {
      expect(sineEquivalentDbv(presetTones(preset, -12))).toBeCloseTo(-12, 1)
    }
  })

  it('is null for anything but two tones', () => {
    expect(sineEquivalentDbv([{ freqHz: 1000, ampDbv: 0 }])).toBeNull()
    expect(sineEquivalentDbv([])).toBeNull()
  })
})

describe('imdSpecFromStimulus', () => {
  const analysis = { method: 'Smpte' as const, maxOrder: 5 }

  it('needs exactly two sine tones', () => {
    expect(imdSpecFromStimulus('Tones', [{ freqHz: 1000, ampDbv: -6 }], analysis)).toEqual({ enabled: false })
    expect(
      imdSpecFromStimulus(
        'Multitone',
        [
          { freqHz: 60, ampDbv: -6 },
          { freqHz: 7000, ampDbv: -18 },
        ],
        analysis,
      ),
    ).toEqual({ enabled: false })
    expect(
      imdSpecFromStimulus(
        'Tones',
        [
          { freqHz: 60, ampDbv: -6 },
          { freqHz: 7000, ampDbv: -18 },
          { freqHz: 1000, ampDbv: -6 },
        ],
        analysis,
      ),
    ).toEqual({ enabled: false })
  })

  it('orders the tones low first whichever way they were typed', () => {
    expect(
      imdSpecFromStimulus(
        'Tones',
        [
          { freqHz: 20000, ampDbv: -6 },
          { freqHz: 19000, ampDbv: -6 },
        ],
        { method: 'Ccif', maxOrder: 3 },
      ),
    ).toEqual({
      enabled: true,
      toneLowHz: 19000,
      toneHighHz: 20000,
      method: 'Ccif',
      maxOrder: 3,
      maxProductFreqHz: null,
    })
  })

  it('refuses a degenerate pair', () => {
    expect(
      imdSpecFromStimulus(
        'Tones',
        [
          { freqHz: 1000, ampDbv: -6 },
          { freqHz: 1000, ampDbv: -6 },
        ],
        analysis,
      ),
    ).toEqual({ enabled: false })
  })
})

describe('the C# table this one mirrors', () => {
  // IMD_PRESETS duplicates Tonebench.Dsp.IntermodulationPresets.Resolve, so the two are pinned to
  // each other here rather than each to the tutorial separately: a preset added on one side only
  // is a stored `ImdPreset` name the other cannot resolve, and the drift is silent.
  const CS = readFileSync(
    resolve(import.meta.dirname, '..', '..', '..', 'src', 'Tonebench.Dsp', 'IntermodulationPresets.cs'),
    'utf8',
  )
  const ORDER_CONSTANTS: Record<string, number> = { SmpteDefaultMaxOrder: 5, CcifDefaultMaxOrder: 3 }

  it('agrees on every preset but Custom, which C# refuses by design', () => {
    const rows = [
      ...CS.matchAll(
        /IntermodulationPreset\.(\w+) => new\(preset, ([\d_.]+), ([\d_.]+), ([\d_.]+), IntermodulationMethod\.(\w+), (\w+)\)/g,
      ),
    ].map((m) => ({
      value: m[1]!,
      lowHz: Number(m[2]!.replace(/_/g, '')),
      highHz: Number(m[3]!.replace(/_/g, '')),
      ratio: Number(m[4]!.replace(/_/g, '')),
      method: m[5]!,
      defaultMaxOrder: ORDER_CONSTANTS[m[6]!],
    }))

    const mine = IMD_PRESETS.filter((p) => p.value !== 'Custom').map((p) => ({
      value: p.value as string,
      lowHz: p.lowHz,
      highHz: p.highHz,
      ratio: p.ratio,
      method: p.method as string,
      defaultMaxOrder: p.defaultMaxOrder,
    }))

    expect(rows.length).toBe(mine.length)
    expect(rows).toEqual(mine)
  })

  it('names Dim in the C# enum, since that is what a stored params_json carries', () => {
    expect(CS).toMatch(/^\s*Dim,$/m)
  })
})

describe('the IMD sweep', () => {
  // The sweep's runner plays the DIM comb itself (Tonebench.Dsp.DimStimulus, pinned to dimComb by
  // dim.fixture.json), so the sweep offers every preset the FFT screen does.
  it('offers every preset, DIM included', () => {
    expect(IMD_SWEEP_PRESETS.map((p) => p.value)).toEqual(IMD_PRESETS.map((p) => p.value))
    expect(IMD_SWEEP_PRESETS.some((p) => p.value === 'Dim')).toBe(true)
  })

  it('caps a DIM level by the comb’s headroom and pins its product limit, as ImdSweepRequest does', () => {
    // The server refuses a DIM end level within 4.81 dB of the ceiling and counts products to
    // 30 kHz; a panel that offered either differently would run into a refusal or measure a narrower band.
    const panel = readFileSync(resolve(import.meta.dirname, '..', 'components', 'ImdSweepConfigPanel.vue'), 'utf8')
    expect(panel).toContain("dimAmplitudeSumFactor(imdPreset('Dim'))")
    expect(panel).toContain('form.maxProductFreqHz = p.maxProductFreqHz')
    expect(imdPreset('Dim').maxProductFreqHz).toBe(30000)
  })

  it('is what the sweep panel lists and restores against, not the full table', () => {
    const panel = readFileSync(resolve(import.meta.dirname, '..', 'components', 'ImdSweepConfigPanel.vue'), 'utf8')
    expect(panel).toContain('v-for="p in IMD_SWEEP_PRESETS"')
    expect(panel).not.toMatch(/\bIMD_PRESETS\b/)
  })
})

describe('squarePeakFactor', () => {
  it('matches a numerical peak search of the partial sum', () => {
    for (const m of [1, 2, 3, 5, 8, 16]) {
      let peak = 0
      for (let i = 0; i <= 20000; i++) {
        const x = (Math.PI * i) / 20000
        let v = 0
        for (let k = 0; k < m; k++) v += Math.sin((2 * k + 1) * x) / (2 * k + 1)
        peak = Math.max(peak, Math.abs(v))
      }
      expect(squarePeakFactor(m)).toBeCloseTo(peak, 6)
    }
  })

  it('carries the two values the DIM stimulus is built from', () => {
    expect(squarePeakFactor(1)).toBeCloseTo(1, 9)
    expect(squarePeakFactor(5)).toBeCloseTo(0.928598, 6)
    expect(squarePeakFactor(8)).toBeCloseTo(0.926993, 6)
  })

  it('always overshoots the ideal square it approximates', () => {
    // A truncated series keeps the Wilbraham-Gibbs overshoot however many terms it has, so the
    // peak never falls to the ideal square's pi/4 -- which is why the level split cannot use pi/4.
    for (const m of [1, 5, 8, 64, 256]) expect(squarePeakFactor(m)).toBeGreaterThan(Math.PI / 4)
  })
})

describe('squareHarmonicCount', () => {
  it('counts the odd harmonics under the corner', () => {
    expect(squareHarmonicCount(3150, 30000)).toBe(5) // 3.15 .. 28.35 kHz
    expect(squareHarmonicCount(3150, 48000)).toBe(8) // .. 47.25 kHz
    expect(squareHarmonicCount(1000, 1000)).toBe(1)
  })

  it('never answers less than the fundamental', () => {
    expect(squareHarmonicCount(3150, 0)).toBe(1)
    expect(squareHarmonicCount(0, 30000)).toBe(1)
  })
})

describe('dimTones', () => {
  const dim = imdPreset('Dim')

  it('splits a 4:1 square-plus-sine at the levels the peak arithmetic gives', () => {
    expect(dimTones(dim, 0)).toEqual([
      { freqHz: 3150, ampDbv: -1.29, phaseRad: -Math.PI / 2 },
      { freqHz: 9450, ampDbv: -10.84, phaseRad: -Math.PI / 2 },
      { freqHz: 15750, ampDbv: -15.27, phaseRad: -Math.PI / 2 },
      { freqHz: 22050, ampDbv: -18.2, phaseRad: -Math.PI / 2 },
      { freqHz: 28350, ampDbv: -20.38, phaseRad: -Math.PI / 2 },
      { freqHz: 15000, ampDbv: -13.98 },
    ])
  })

  it('puts -90 degrees on every square harmonic and nothing on the sine', () => {
    // The load-bearing one. A square is a sum of sines and the generator sums cosines, so at
    // phase 0 these amplitudes make a spike train: same spectrum, 5.69 dB worse crest.
    const tones = dimTones(dim, -6)
    for (const tone of tones.filter((t) => t.freqHz !== dim.highHz)) {
      expect(tone.phaseRad).toBeCloseTo(-Math.PI / 2, 12)
    }
    expect(tones.find((t) => t.freqHz === dim.highHz)!.phaseRad).toBeUndefined()
  })

  it('stops the harmonic series at the square corner', () => {
    const tones = dimTones(dim, 0)
    expect(tones.filter((t) => t.freqHz % dim.lowHz === 0)).toHaveLength(5)
    expect(Math.max(...tones.map((t) => t.freqHz))).toBe(28350)
  })

  it('follows the level', () => {
    const at0 = dimTones(dim, 0)
    const down6 = dimTones(dim, -6)
    at0.forEach((tone, i) => expect(down6[i]!.ampDbv).toBeCloseTo(tone.ampDbv - 6, 1))
  })
})

describe('sineEquivalentOf', () => {
  it('round-trips every preset, the square-plus-sine one included', () => {
    for (const preset of IMD_PRESETS.filter((p) => p.value !== 'Custom')) {
      expect(sineEquivalentOf(preset, presetTones(preset, -12))).toBeCloseTo(-12, 1)
    }
  })

  it('reads a DIM list by its composite peak rather than by summing six amplitudes', () => {
    const dim = imdPreset('Dim')
    const tones = presetTones(dim, 0)
    expect(sineEquivalentOf(dim, tones)).toBeCloseTo(0, 1)
    // Summing all six would read 4.81 dB high; the two-sine formula declines to answer instead.
    expect(sineEquivalentDbv(tones)).toBeNull()
  })
})

describe('imdSpecFromStimulus, Manual', () => {
  const manual = {
    method: 'Smpte' as const,
    maxOrder: 5,
    mode: 'Manual' as const,
    toneLowHz: 3150,
    toneHighHz: 15000,
    maxProductFreqHz: 30000,
  }

  it('measures at its own frequencies whatever the generator is playing', () => {
    for (const kind of ['Square', 'Tones', 'Multitone', 'Off'] as const) {
      expect(imdSpecFromStimulus(kind, [], manual)).toEqual({
        enabled: true,
        toneLowHz: 3150,
        toneHighHz: 15000,
        method: 'Smpte',
        maxOrder: 5,
        maxProductFreqHz: 30000,
      })
    }
  })

  it('takes the six-tone DIM list that Auto clears', () => {
    const tones = presetTones(imdPreset('Dim'), -6)
    expect(imdSpecFromStimulus('Tones', tones, manual).enabled).toBe(true)
    expect(imdSpecFromStimulus('Tones', tones, { method: 'Smpte', maxOrder: 5 })).toEqual({
      enabled: false,
    })
  })

  it('still refuses a pair it cannot measure', () => {
    expect(imdSpecFromStimulus('Square', [], { ...manual, toneHighHz: 0 })).toEqual({ enabled: false })
    expect(
      imdSpecFromStimulus('Square', [], { ...manual, toneLowHz: 15000, toneHighHz: 3150 }),
    ).toEqual({ enabled: false })
  })
})

describe('imdProductFrequencies', () => {
  it('gives the DIM product set', () => {
    expect(imdProductFrequencies(3150, 15000, 'Smpte', 5)).toEqual([
      2400, 5550, 8700, 11850, 18150, 21300, 24450, 27600,
    ])
  })

  it('gives the CCIF products its own preset description quotes', () => {
    expect(imdProductFrequencies(19000, 20000, 'Ccif', 3)).toEqual([1000, 18000, 21000])
  })

  it('agrees with the C# enumeration on the two cases its own tests pin', () => {
    // IntermodulationAnalyzerTests pins EnumerateProductBins in *bins* at (10, 700) order 5 and
    // (1900, 2000) order 4. The arithmetic is the same in hertz, so those exact figures are the
    // ones to mirror -- which is what makes the duplication safe rather than merely parallel.
    expect(imdProductFrequencies(10, 700, 'Smpte', 5)).toEqual([660, 670, 680, 690, 710, 720, 730, 740])
    expect(imdProductFrequencies(1900, 2000, 'Ccif', 4)).toEqual([100, 200, 1800, 2100, 3700, 4100])
  })

  it('drops products that would fall at or below DC', () => {
    expect(imdProductFrequencies(7000, 8000, 'Smpte', 5).every((f) => f > 0)).toBe(true)
  })
})

describe('pinnedPairFor', () => {
  it('seeds Manual from the preset in force, not from two of its six tones', () => {
    // The whole point: DIM's analysis pair is the square's fundamental and the sine, which is two
    // of the six frequencies staged -- picking any other two would measure nothing that exists.
    expect(pinnedPairFor(imdPreset('Dim'), dimTones(imdPreset('Dim'), -6))).toEqual({
      toneLowHz: 3150,
      toneHighHz: 15000,
      maxProductFreqHz: 30000,
    })
  })

  it('carries the preset product limit with the pair, since that is what the pair needs', () => {
    expect(pinnedPairFor(imdPreset('Smpte'), [])?.maxProductFreqHz).toBeNull()
    expect(pinnedPairFor(imdPreset('CcifItu'), [])).toEqual({
      toneLowHz: 19000,
      toneHighHz: 20000,
      maxProductFreqHz: null,
    })
  })

  it('falls back to a two-tone list, ordered low first, which is what Auto was measuring', () => {
    expect(pinnedPairFor(imdPreset('Custom'), [
      { freqHz: 20000, ampDbv: -6 },
      { freqHz: 19000, ampDbv: -6 },
    ])).toEqual({ toneLowHz: 19000, toneHighHz: 20000, maxProductFreqHz: null })
  })

  it('has no honest guess for one tone or for six under Custom', () => {
    expect(pinnedPairFor(imdPreset('Custom'), [{ freqHz: 1000, ampDbv: -6 }])).toBeNull()
    expect(pinnedPairFor(imdPreset('Custom'), dimTones(imdPreset('Dim'), -6))).toBeNull()
    expect(pinnedPairFor(imdPreset('Custom'), [])).toBeNull()
  })
})

describe('pinnedPairIsSet', () => {
  it('is false for the state a reopened Auto measurement comes back in', () => {
    expect(pinnedPairIsSet({ toneLowHz: 0, toneHighHz: 0 })).toBe(false)
    expect(pinnedPairIsSet({ toneLowHz: 3150, toneHighHz: 0 })).toBe(false)
    expect(pinnedPairIsSet({ toneLowHz: 15000, toneHighHz: 3150 })).toBe(false)
    expect(pinnedPairIsSet({ toneLowHz: 3150, toneHighHz: 15000 })).toBe(true)
  })
})

describe('imdReach', () => {
  const dim = { toneLowHz: 3150, toneHighHz: 15000, method: 'Smpte' as const, maxOrder: 5 }

  it('is silent when every product is reached', () => {
    expect(imdReach({ ...dim, maxProductFreqHz: 30000 }, 96000, 20000)).toBeNull()
  })

  it('names the products above Nyquist, which no setting can rescue', () => {
    const note = imdReach({ ...dim, maxProductFreqHz: 30000 }, 48000, 20000)
    expect(note).toContain('24 kHz') // Nyquist itself
    expect(note).toContain('27.6 kHz')
    expect(note).toContain('sample rate')
  })

  it('names the products a band limit leaves out of the sum', () => {
    const note = imdReach(dim, 96000, 20000) // no product limit, so the measurement band
    expect(note).toContain('21.3 kHz')
    expect(note).toContain('left out of the sum')
  })

  it('is why the DIM preset carries a product limit of its own', () => {
    const preset = imdPreset('Dim')
    expect(preset.maxProductFreqHz).toBe(30000)
    expect(imdReach(dim, 96000, 20000)).not.toBeNull()
    expect(imdReach({ ...dim, maxProductFreqHz: preset.maxProductFreqHz }, 96000, 20000)).toBeNull()
  })
})
