import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatFftSize } from '../metrics'
import {
  alignmentCalculator,
  awgToMm2,
  BAND_COLOURS,
  bitDepthCalculator,
  cableCalculator,
  fftSettingsCalculator,
  micHeadroomCalculator,
  micSensitivityCalculator,
  nyquistCalculator,
  ONE_PASCAL_DB_SPL,
  resistorColourCalculator,
  USABLE_FRACTION_OF_NYQUIST,
  WINDOW_ENBW,
  TEMPCO_COLOURS,
  TOLERANCE_COLOURS,
} from './workshop'

describe('FFT settings', () => {
  const fft = (sampleRateHz: number, fftSize: number, windowIndex = 1, averages = 1) =>
    fftSettingsCalculator.evaluate({ sampleRateHz, fftSize, windowIndex, averages })

  it('divides the rate by the size to get a bin', () => {
    expect(fft(192000, 65536).binWidthHz).toBeCloseTo(2.9297, 4)
    expect(fft(192000, 65536).recordS).toBeCloseTo(0.34133, 5)
    expect(fft(48000, 8192).binWidthHz).toBeCloseTo(5.8594, 4)
  })

  /**
   * The ENBW is a property of the window and not of the length: a Hann window gathers 1.5 bins'
   * worth of noise whatever the record is, which is what a density figure is divided by.
   */
  it('scales the noise bandwidth by the window’s own factor', () => {
    expect(fft(192000, 65536, 0).enbwBins).toBeCloseTo(1, 9)
    expect(fft(192000, 65536, 1).enbwBins).toBeCloseTo(1.5, 9)
    expect(fft(192000, 65536, 1).enbwHz).toBeCloseTo(4.3945, 4)
  })

  /**
   * This app's own convention: a Kaiser's name carries alpha and beta is pi times it, so "Kaiser 7"
   * is 2.68 bins rather than the 1.36 that reading the name as beta would give. The figures are the
   * ones `WindowTests.Kaiser_HasTheEnbwOfTheAlphaTimesPiConvention` pins in the DSP, to six places,
   * so the two sides cannot drift.
   */
  it('uses this app’s own Kaiser convention, where the name is alpha', () => {
    const kaiser5 = WINDOW_ENBW.find((entry) => entry.label === 'Kaiser 5')!
    const kaiser7 = WINDOW_ENBW.find((entry) => entry.label === 'Kaiser 7')!
    expect(kaiser5.enbw).toBeCloseTo(2.283048, 6)
    expect(kaiser7.enbw).toBeCloseTo(2.684814, 6)
  })

  /**
   * The cosine-sum windows, computed from `Window.cs`'s own coefficients rather than copied from a
   * reference table: for a periodic cosine-sum window ENBW is `(a0^2 + 0.5*sum(ak^2)) / a0^2`,
   * independent of length. A coefficient mistyped on either side fails here.
   */
  it('agrees with the DSP’s own window coefficients', () => {
    const enbwOf = (a: number[]) =>
      (a[0] * a[0] + 0.5 * a.slice(1).reduce((sum, x) => sum + x * x, 0)) / (a[0] * a[0])
    const coefficients: Record<string, number[]> = {
      Rectangular: [1],
      Hann: [0.5, 0.5],
      Hamming: [0.54, 0.46],
      'Blackman-Harris': [0.35875, 0.48829, 0.14128, 0.01168],
      'Flat Top': [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368],
    }
    for (const [label, a] of Object.entries(coefficients)) {
      const entry = WINDOW_ENBW.find((w) => w.label === label)
      expect(entry, `${label} is missing from the list`).toBeDefined()
      expect(entry!.enbw, label).toBeCloseTo(enbwOf(a), 6)
    }
  })

  /**
   * The audit that matters most here, and the one the list got wrong: a calculator offering a
   * window the analyzer has not got is offering a setting it cannot be put into. It listed a plain
   * Blackman, which `WindowType` has never named. Read out of the FFT screen's own dropdown, so the
   * two cannot drift — and in its order, since that order is deliberate (ascending ENBW).
   */
  it('offers exactly the windows the analyzer does, in the same order', () => {
    const panel = readFileSync(
      resolve(import.meta.dirname, '..', 'components', 'SpectrumConfigPanel.vue'),
      'utf8',
    )
    const table = panel.slice(panel.indexOf('const WINDOWS'), panel.indexOf('const AVERAGING_MODES'))
    const labels = [...table.matchAll(/label: '([^']+)'/g)].map((match) => match[1])

    expect(labels.length, 'the panel’s window list could not be read').toBeGreaterThan(5)
    expect(WINDOW_ENBW.map((entry) => entry.label)).toEqual(labels)
  })

  /** Likewise the sizes: the nine the FFT screen offers, labelled by the app's own formatter. */
  it('offers exactly the FFT sizes the analyzer does', () => {
    const panel = readFileSync(
      resolve(import.meta.dirname, '..', 'components', 'SpectrumConfigPanel.vue'),
      'utf8',
    )
    const sizes = /const FFT_SIZES = \[([^\]]+)\]/.exec(panel)![1].split(',').map((n) => Number(n.trim()))
    const offered = fftSettingsCalculator.fields.find((field) => field.id === 'fftSize')!.options!
    expect(offered.map((option) => option.value)).toEqual(sizes)
    expect(offered.map((option) => option.label)).toEqual(sizes.map(formatFftSize))
  })

  it('counts the averages into what the measurement costs in time', () => {
    expect(fft(192000, 65536, 1, 8).totalS).toBeCloseTo(2.7307, 4)
  })

  it('says how many bins fall in the audio band, which is what resolution means here', () => {
    expect(fft(192000, 65536).binsBelow20k).toBe(6826)
  })
})

describe('Nyquist and the usable band', () => {
  /**
   * 0.94 of Nyquist is measured on a QA403, not a rule of thumb: the ADC's own decimation filter
   * moves with the rate, so the usable band is a fraction rather than a fixed frequency.
   */
  it('stops at 94 per cent of Nyquist, which is measured rather than assumed', () => {
    expect(USABLE_FRACTION_OF_NYQUIST).toBeCloseTo(0.94, 6)
    expect(nyquistCalculator.evaluate({ sampleRateHz: 192000, fftSize: 65536 }).usableHz).toBeCloseTo(90240, 1)
    expect(nyquistCalculator.evaluate({ sampleRateHz: 384000, fftSize: 65536 }).usableHz).toBeCloseTo(180480, 1)
  })

  it('counts the bins a real spectrum has, which is half the size plus DC', () => {
    expect(nyquistCalculator.evaluate({ sampleRateHz: 192000, fftSize: 65536 }).bins).toBe(32769)
  })
})

describe('bit depth', () => {
  it('gives 6.02 dB a bit plus the sine’s own 1.76', () => {
    expect(bitDepthCalculator.evaluate({ bits: 16, fullScaleDbv: 18 }).dynamicRangeDb).toBeCloseTo(98.09, 2)
    expect(bitDepthCalculator.evaluate({ bits: 24, fullScaleDbv: 18 }).dynamicRangeDb).toBeCloseTo(146.26, 2)
  })

  it('puts the quantisation floor at a level you could go looking for', () => {
    const outputs = bitDepthCalculator.evaluate({ bits: 24, fullScaleDbv: 18 })
    expect(outputs.floorDbv).toBeCloseTo(-128.26, 2)
    expect(outputs.steps).toBe(16777216)
  })

  it('says a real converter falls well short of the arithmetic', () => {
    expect(bitDepthCalculator.note!({ bits: 24, fullScaleDbv: 18 })).toContain('120 dB')
  })
})

describe('the alignment level', () => {
  it('puts −18 dBFS at 0 dBV when full scale is 18 dBV', () => {
    const outputs = alignmentCalculator.evaluate({ fullScaleDbv: 18, alignmentDbfs: -18 })
    expect(outputs.alignmentDbv).toBeCloseTo(0, 9)
    expect(outputs.alignmentVrms).toBeCloseTo(1, 9)
    expect(outputs.alignmentDbu).toBeCloseTo(2.214, 3)
  })

  /** The headroom is just the alignment read as a positive number, and is the half people forget. */
  it('leaves exactly the alignment’s own decibels of headroom', () => {
    expect(alignmentCalculator.evaluate({ fullScaleDbv: 18, alignmentDbfs: -20 }).headroomDb).toBeCloseTo(20, 9)
    expect(alignmentCalculator.evaluate({ fullScaleDbv: 6, alignmentDbfs: -20 }).headroomDb).toBeCloseTo(20, 9)
  })

  it('refuses an alignment above full scale', () => {
    expect(alignmentCalculator.refusal!({ fullScaleDbv: 18, alignmentDbfs: 3 })).toContain('at or below')
  })
})

describe('microphone sensitivity', () => {
  it('puts 12 mV/Pa at about −38 dB, which is a measurement microphone', () => {
    const outputs = micSensitivityCalculator.evaluate({
      sensitivityValue: 12,
      unitIndex: 0,
      splDb: ONE_PASCAL_DB_SPL,
    })
    expect(outputs.dbvPerPa).toBeCloseTo(-38.42, 2)
    expect(outputs.outputVrms).toBeCloseTo(0.012, 6)
  })

  it('reads a decibel figure back as millivolts', () => {
    const outputs = micSensitivityCalculator.evaluate({
      sensitivityValue: -38,
      unitIndex: 1,
      splDb: ONE_PASCAL_DB_SPL,
    })
    expect(outputs.mvPerPa).toBeCloseTo(12.59, 2)
  })

  it('follows the level, because the microphone is linear', () => {
    const at114 = micSensitivityCalculator.evaluate({ sensitivityValue: 12, unitIndex: 0, splDb: 114 })
    // Twenty decibels above one pascal is ten times the output.
    expect(at114.outputVrms).toBeCloseTo(0.12, 6)
  })
})

describe('microphone headroom', () => {
  /**
   * The figure a datasheet's "max SPL" does not answer, because it is a property of the pair: a
   * sensitive microphone into a modest preamp clips earlier than an insensitive one.
   */
  it('clips earlier with a more sensitive microphone', () => {
    const sensitive = micHeadroomCalculator.evaluate({
      sensitivityMvPerPa: 50,
      maxInputDbv: 18,
      gainDb: 0,
    })
    const quiet = micHeadroomCalculator.evaluate({
      sensitivityMvPerPa: 5,
      maxInputDbv: 18,
      gainDb: 0,
    })
    expect(sensitive.maxSplDb! as number).toBeLessThan(quiet.maxSplDb! as number)
    // Ten times the sensitivity is twenty decibels less headroom.
    expect((quiet.maxSplDb as number) - (sensitive.maxSplDb as number)).toBeCloseTo(20, 6)
  })

  it('works a measurement microphone’s own ceiling out', () => {
    const outputs = micHeadroomCalculator.evaluate({
      sensitivityMvPerPa: 12,
      maxInputDbv: 18,
      gainDb: 0,
    })
    expect(outputs.maxSplDb).toBeCloseTo(150.42, 2)
    expect(outputs.outputAt94Dbv).toBeCloseTo(-38.42, 2)
  })

  it('loses a decibel of headroom for every decibel of gain ahead of it', () => {
    const bare = micHeadroomCalculator.evaluate({ sensitivityMvPerPa: 12, maxInputDbv: 18, gainDb: 0 })
    const amplified = micHeadroomCalculator.evaluate({ sensitivityMvPerPa: 12, maxInputDbv: 18, gainDb: 20 })
    expect((bare.maxSplDb as number) - (amplified.maxSplDb as number)).toBeCloseTo(20, 6)
    expect(micHeadroomCalculator.note!({ sensitivityMvPerPa: 12, maxInputDbv: 18, gainDb: 20 })).toContain('eats this headroom')
  })
})

describe('cable resistance', () => {
  /** AWG is defined geometrically, so the formula is the standard and a table would only mistype it. */
  it('agrees with every wire chart on the common gauges', () => {
    expect(awgToMm2(12)).toBeCloseTo(3.309, 3)
    expect(awgToMm2(16)).toBeCloseTo(1.309, 3)
    expect(awgToMm2(18)).toBeCloseTo(0.823, 3)
    // Three gauges is a factor of two in area, which is the rule of thumb the definition produces.
    expect(awgToMm2(13) / awgToMm2(16)).toBeCloseTo(2, 1)
  })

  it('counts both conductors, there and back', () => {
    const outputs = cableCalculator.evaluate({ awg: 16, lengthM: 5, loadOhms: 8, materialIndex: 0 })
    expect(outputs.ohmsPerMetre).toBeCloseTo(0.01317, 5)
    expect(outputs.loopOhms).toBeCloseTo(0.1317, 4)
  })

  it('caps the damping factor whatever the amplifier does', () => {
    const outputs = cableCalculator.evaluate({ awg: 16, lengthM: 5, loadOhms: 8, materialIndex: 0 })
    expect(outputs.dampingLimit).toBeCloseTo(60.7, 1)
    expect(outputs.lossDb).toBeCloseTo(-0.1419, 4)
  })

  it('makes aluminium worse than copper, by its own resistivity', () => {
    const copper = cableCalculator.evaluate({ awg: 16, lengthM: 5, loadOhms: 8, materialIndex: 0 })
    const aluminium = cableCalculator.evaluate({ awg: 16, lengthM: 5, loadOhms: 8, materialIndex: 1 })
    expect((aluminium.loopOhms as number) / (copper.loopOhms as number)).toBeCloseTo(1.636, 3)
  })
})

describe('the resistor colour code', () => {
  const read = (band1: number, band2: number, multiplier: number, tolerance: number) =>
    resistorColourCalculator.evaluate({ band1, band2, multiplier, tolerance })

  it('reads brown-black-red as 1 k', () => {
    // Brown 1, black 0, red multiplier 2.
    expect(read(1, 0, 2, 5).ohms).toBeCloseTo(1000, 9)
  })

  it('reads yellow-violet-orange as 47 k', () => {
    expect(read(4, 7, 3, 5).ohms).toBeCloseTo(47000, 9)
  })

  it('reads a gold multiplier as a tenth, for the small values', () => {
    // Brown-black-gold is 1 ohm; the gold band is a divider rather than a tolerance here.
    expect(read(1, 0, 10, 5).ohms).toBeCloseTo(1, 9)
  })

  it('gives the spread the tolerance band allows', () => {
    const outputs = read(1, 0, 2, 5)
    expect(outputs.tolerancePercent).toBeCloseTo(5, 9)
    expect(outputs.lowOhms).toBeCloseTo(950, 6)
    expect(outputs.highOhms).toBeCloseTo(1050, 6)
  })

  it('names the ten digit colours in the order that makes a band its own digit', () => {
    expect(BAND_COLOURS[0]).toBe('Black')
    expect(BAND_COLOURS[9]).toBe('White')
    expect(BAND_COLOURS).toHaveLength(10)
  })

  // 2026-12-21: three, five and six bands, IEC 60062.
  const tolerance = (label: string) => TOLERANCE_COLOURS.findIndex((entry) => entry.label === label)

  it('reads a three-band part as two digits and a multiplier, at ±20 %', () => {
    const outputs = resistorColourCalculator.evaluate({ bands: 3, band1: 4, band2: 7, multiplier: 2, tolerance: 0 })
    expect(outputs.ohms).toBeCloseTo(4700, 9)
    expect(outputs.tolerancePercent).toBe(20)
    expect(outputs.lowOhms).toBeCloseTo(3760, 6)
    expect(outputs.tempcoPpm).toBeNull()
  })

  it('reads a five-band part as three digits: brown-black-black-brown is 1 k', () => {
    const outputs = resistorColourCalculator.evaluate({
      bands: 5, band1: 1, band2: 0, band3: 0, multiplier: 1, tolerance: tolerance('Brown'),
    })
    expect(outputs.ohms).toBeCloseTo(1000, 9)
    expect(outputs.tolerancePercent).toBe(1)
    // Orange-white-violet-black is 397 ohm.
    expect(resistorColourCalculator.evaluate({ bands: 5, band1: 3, band2: 9, band3: 7, multiplier: 0, tolerance: 0 }).ohms)
      .toBeCloseTo(397, 9)
  })

  it('adds a temperature coefficient on six bands, and none on four', () => {
    const red = TEMPCO_COLOURS.findIndex((entry) => entry.label === 'Red')
    const six = resistorColourCalculator.evaluate({
      bands: 6, band1: 2, band2: 4, band3: 9, multiplier: 2, tolerance: tolerance('Grey'), tempco: red,
    })
    expect(six.ohms).toBeCloseTo(24900, 9)
    expect(six.tolerancePercent).toBe(0.01)
    expect(six.tempcoPpm).toBe(50)
    expect(resistorColourCalculator.evaluate({ bands: 4, band1: 1, band2: 0, multiplier: 2, tolerance: 5, tempco: red }).tempcoPpm)
      .toBeNull()
  })

  it('shows the third digit, the tolerance and the tempco only where the band count uses them', () => {
    const shown = (bands: number) =>
      resistorColourCalculator.fields
        .filter((field) => field.shownWhen?.({ bands }) ?? true)
        .map((field) => field.id)
    expect(shown(3)).toEqual(['bands', 'band1', 'band2', 'multiplier'])
    expect(shown(4)).toEqual(['bands', 'band1', 'band2', 'multiplier', 'tolerance'])
    expect(shown(5)).toEqual(['bands', 'band1', 'band2', 'band3', 'multiplier', 'tolerance'])
    expect(shown(6)).toEqual(['bands', 'band1', 'band2', 'band3', 'multiplier', 'tolerance', 'tempco'])
  })

  it('keeps the first seven tolerance colours where they were', () => {
    expect(TOLERANCE_COLOURS.slice(0, 7).map((entry) => entry.label)).toEqual([
      'Brown', 'Red', 'Green', 'Blue', 'Violet', 'Gold', 'Silver',
    ])
  })
})
