import { describe, expect, it } from 'vitest'
import { responseAt, sectionsFor } from './biquad'
import {
  chainSections,
  chainSummary,
  clampFrequency,
  clampGain,
  clampQ,
  defaultBlock,
  FILTER_KINDS,
  FILTER_ORDERS,
  FILTER_POSITIONS,
  formatFrequency,
  formatGain,
  formatQ,
  frequencyFromSlider,
  GAIN_RANGE_DB,
  kindFigurePath,
  kindSpec,
  maxFrequencyHz,
  MIN_FREQUENCY_HZ,
  parseFrequency,
  parseNumber,
  qFromSlider,
  Q_RANGE,
  SLIDER_STEPS,
  sliderFromFrequency,
  sliderFromQ,
  snapSignificant,
  type FilterBlockState,
  type FilterKind,
} from './chain'

const RATE = 48000

function state(over: Partial<FilterBlockState> = {}): FilterBlockState {
  return { id: 1, kind: 'lowpass', frequencyHz: 1000, q: 0.707, gainDb: 0, order: 2, bypassed: false, ...over }
}

describe('the frequency slider', () => {
  it('reaches exactly the two ends of what the rate can realise', () => {
    expect(frequencyFromSlider(0, RATE)).toBeCloseTo(MIN_FREQUENCY_HZ, 9)
    expect(frequencyFromSlider(SLIDER_STEPS, RATE)).toBeCloseTo(maxFrequencyHz(RATE), 9)
    // 192 kHz, which is where the ceiling moves and the one reason the mapping takes the rate.
    expect(frequencyFromSlider(SLIDER_STEPS, 192000)).toBeCloseTo(86400, 9)
  })

  it('round-trips every travel it offers', () => {
    for (let t = 0; t <= SLIDER_STEPS; t += 7) {
      expect(sliderFromFrequency(frequencyFromSlider(t, RATE), RATE)).toBe(t)
    }
  })

  it('round-trips a frequency to within half a step, which is 0.4 %', () => {
    // One of a thousand steps across 2160:1 is a ratio of 1.0077, so half a step is 0.39 % — finer
    // than the three significant figures the value is snapped to, which is the point of having a
    // thousand of them.
    for (const freqHz of [10, 20, 50, 100, 440, 1000, 4800, 20000, 21600]) {
      const back = frequencyFromSlider(sliderFromFrequency(freqHz, RATE), RATE)
      expect(back / freqHz).toBeCloseTo(1, 2)
    }
  })

  it('gives every octave the same travel, which is what makes the bass end reachable', () => {
    // The claim this mapping exists for, measured: the whole span is 3.33 decades, so 20-200 Hz
    // is 30 % of the travel, where a linear slider would give it under one per cent.
    const decade = sliderFromFrequency(200, RATE) - sliderFromFrequency(20, RATE)
    expect(decade / SLIDER_STEPS).toBeCloseTo(0.3, 2)
    const linearShare = (200 - 10) / (maxFrequencyHz(RATE) - 10)
    expect(linearShare).toBeLessThan(0.01)

    // Equal ratios are equal distances, anywhere along it.
    const low = sliderFromFrequency(200, RATE) - sliderFromFrequency(100, RATE)
    const high = sliderFromFrequency(8000, RATE) - sliderFromFrequency(4000, RATE)
    expect(Math.abs(low - high)).toBeLessThanOrEqual(1)
  })

  it('clamps rather than running off either end', () => {
    expect(frequencyFromSlider(-50, RATE)).toBeCloseTo(MIN_FREQUENCY_HZ, 9)
    expect(frequencyFromSlider(SLIDER_STEPS + 50, RATE)).toBeCloseTo(maxFrequencyHz(RATE), 9)
    expect(clampFrequency(1, RATE)).toBe(MIN_FREQUENCY_HZ)
    expect(clampFrequency(1e6, RATE)).toBe(maxFrequencyHz(RATE))
    expect(clampFrequency(1000, RATE)).toBe(1000)
  })

  it('never offers a frequency the rate cannot realise, which would be a block doing nothing', () => {
    // `sectionsFor` answers an empty cascade above 0.45 fs, and an empty cascade evaluates as
    // unity — so a slider that could reach past the ceiling would have a silent dead end on it.
    for (const rate of [48000, 96000, 192000]) {
      for (const t of [0, 1, 500, SLIDER_STEPS - 1, SLIDER_STEPS]) {
        const freqHz = frequencyFromSlider(t, rate)
        const sections = sectionsFor({ kind: 'lowpass', frequencyHz: freqHz, q: 0.707, gainDb: 0, order: 2 }, rate)
        expect(sections).toHaveLength(1)
      }
    }
  })
})

describe('the Q slider', () => {
  it('reaches both ends of the range and round-trips', () => {
    expect(qFromSlider(0)).toBeCloseTo(Q_RANGE.min, 9)
    expect(qFromSlider(SLIDER_STEPS)).toBeCloseTo(Q_RANGE.max, 9)
    for (let t = 0; t <= SLIDER_STEPS; t += 13) expect(sliderFromQ(qFromSlider(t))).toBe(t)
  })

  it('puts the useful range in the middle rather than the first tenth', () => {
    // 0.5 to 2 is where almost every setting lives. Linearly that is 7 % of 0.1–20; logarithmically
    // it is a third of the travel, and 0.707 lands near the middle.
    const share = (sliderFromQ(2) - sliderFromQ(0.5)) / SLIDER_STEPS
    expect(share).toBeGreaterThan(0.25)
    expect(sliderFromQ(0.707) / SLIDER_STEPS).toBeGreaterThan(0.3)
    expect(sliderFromQ(0.707) / SLIDER_STEPS).toBeLessThan(0.5)
  })

  it('clamps a typed Q into the range', () => {
    expect(clampQ(0)).toBe(Q_RANGE.min)
    expect(clampQ(1000)).toBe(Q_RANGE.max)
    expect(clampQ(4)).toBe(4)
  })
})

describe('snapSignificant', () => {
  /**
   * The rule the whole editor rests on: a dragged value has to be typable back. These are the
   * figures a log slider actually lands on.
   */
  it('makes a dragged frequency a figure somebody could retype', () => {
    expect(snapSignificant(1437.2183)).toBe(1440)
    expect(snapSignificant(43.7281)).toBeCloseTo(43.7, 9)
    expect(snapSignificant(21597.46)).toBe(21600)
    expect(snapSignificant(10.0043)).toBe(10)
    expect(snapSignificant(0.70710678)).toBeCloseTo(0.707, 9)
  })

  it('leaves zero and the non-finite alone rather than answering NaN', () => {
    expect(snapSignificant(0)).toBe(0)
    expect(snapSignificant(Number.NaN)).toBeNaN()
    expect(snapSignificant(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY)
  })

  it('keeps the sign', () => {
    expect(snapSignificant(-13.4729)).toBeCloseTo(-13.5, 9)
  })

  /**
   * The property, rather than the cases: **every** value the frequency slider can produce must
   * survive being snapped, written into the box and read back out of it. That is three functions
   * agreeing, and it is what "typable back" means — a format that dropped a figure the snap kept
   * would make the box's own value unreachable by the slider.
   */
  it('snaps so that what the box shows reads back as the same frequency', () => {
    for (let t = 0; t <= SLIDER_STEPS; t += 3) {
      const snapped = snapSignificant(frequencyFromSlider(t, RATE))
      const read = parseFrequency(formatFrequency(snapped))
      expect(read).not.toBeNull()
      expect(read as number).toBeCloseTo(snapped, 6)
    }
  })
})

describe('formatting and parsing', () => {
  it('puts the unit on the figure, in the unit the magnitude calls for', () => {
    expect(formatFrequency(20)).toBe('20.0 Hz')
    expect(formatFrequency(437)).toBe('437 Hz')
    expect(formatFrequency(1440)).toBe('1.44 kHz')
    expect(formatFrequency(21600)).toBe('21.6 kHz')
  })

  it('writes a gain with its sign, because a cut and a boost are the same control', () => {
    expect(formatGain(6)).toBe('+6.0 dB')
    expect(formatGain(-6)).toBe('-6.0 dB')
    expect(formatGain(0)).toBe('0.0 dB')
  })

  it('writes a Q with a figure more below 1, where the useful range is', () => {
    expect(formatQ(0.707)).toBe('0.707')
    expect(formatQ(4)).toBe('4.00')
  })

  it('answers an em dash for a non-finite figure rather than NaN on screen', () => {
    expect(formatFrequency(Number.NaN)).toBe('—')
    expect(formatQ(Number.NaN)).toBe('—')
    expect(formatGain(Number.POSITIVE_INFINITY)).toBe('—')
  })

  it('reads back the unit it writes, the bare hertz, and the shorthand', () => {
    expect(parseFrequency('1.44 kHz')).toBeCloseTo(1440, 9)
    expect(parseFrequency('1.44k')).toBeCloseTo(1440, 9)
    expect(parseFrequency('1440')).toBe(1440)
    expect(parseFrequency('437 Hz')).toBe(437)
  })

  /**
   * Null rather than a guess, which is `clampNumberField`'s rule: a box being retyped passes
   * through states that are not numbers — empty, a bare minus, a lone decimal point — and none of
   * them may move the setting. A parser answering 0 for "" would zero the frequency on the first
   * keystroke of an edit.
   */
  it('answers null for anything it cannot read, so an edit in progress moves nothing', () => {
    for (const text of ['', '   ', 'abc', 'kHz', '-', '+']) {
      expect(parseFrequency(text)).toBeNull()
      expect(parseNumber(text)).toBeNull()
    }
  })
})

describe('the kind table', () => {
  it('names every kind once, and each of them reads at least one property', () => {
    const kinds = FILTER_KINDS.map((k) => k.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const spec of FILTER_KINDS) {
      expect(spec.hasQ || spec.hasGain || spec.hasOrder).toBe(true)
      expect(spec.label.length).toBeGreaterThan(0)
      expect(spec.title.length).toBeGreaterThan(0)
    }
  })

  it('gives a low-pass and a high-pass an order and no Q, which is a decision', () => {
    // An order-n Butterworth's section Qs come from the alignment, so a Q control beside the order
    // would either be ignored or would mean the filter is not a Butterworth. Stated as a test so a
    // later "why has this no Q" is answered rather than re-litigated.
    for (const kind of ['lowpass', 'highpass'] as const) {
      expect(kindSpec(kind).hasOrder).toBe(true)
      expect(kindSpec(kind).hasQ).toBe(false)
      expect(kindSpec(kind).hasGain).toBe(false)
    }
    expect(kindSpec('peaking').hasGain).toBe(true)
    expect(kindSpec('notch').hasGain).toBe(false)
    expect(kindSpec('notch').hasQ).toBe(true)
  })

  it('throws on a kind it does not know rather than rendering a card with nothing on it', () => {
    expect(() => kindSpec('bandpass' as FilterKind)).toThrow(/bandpass/)
  })

  it('offers its orders once each and in order', () => {
    expect([...FILTER_ORDERS]).toEqual([...FILTER_ORDERS].sort((a, b) => a - b))
    expect(new Set(FILTER_ORDERS).size).toBe(FILTER_ORDERS.length)
  })

  it('names four positions, each with its own label and a note saying what it does', () => {
    const positions = FILTER_POSITIONS.map((p) => p.position)
    expect(new Set(positions).size).toBe(4)
    expect(new Set(FILTER_POSITIONS.map((p) => p.label)).size).toBe(4)
    for (const spec of FILTER_POSITIONS) expect(spec.note.length).toBeGreaterThan(0)
  })

  it('has a gain range whose floor is a multiple of its step', () => {
    // The `numberField.test.ts` rule, at its source: an input's step grid is anchored on `min`, so
    // a floor that is not a multiple of the step makes the spinner offer absurd values.
    // Math.abs, because -24 % 0.5 is -0 in JavaScript and -0 is not Object.is-equal to 0.
    expect(Math.abs(GAIN_RANGE_DB.min % GAIN_RANGE_DB.step)).toBe(0)
    expect(Math.abs(GAIN_RANGE_DB.max % GAIN_RANGE_DB.step)).toBe(0)
  })
})

describe('defaultBlock', () => {
  it('arrives at settings that show what the kind does rather than at a flat line', () => {
    // A peaking block at 0 dB draws nothing and reads as a block that failed to work.
    const peaking = defaultBlock('peaking', 1, RATE)
    expect(responseAt(sectionsFor(peaking, RATE), peaking.frequencyHz, RATE).magnitudeDb).toBeCloseTo(6, 6)
    const notch = defaultBlock('notch', 2, RATE)
    expect(responseAt(sectionsFor(notch, RATE), notch.frequencyHz, RATE).magnitudeDb).toBeLessThan(-100)
  })

  it('gives every kind a realisable block at every rate', () => {
    for (const rate of [48000, 96000, 192000]) {
      for (const spec of FILTER_KINDS) {
        const b = defaultBlock(spec.kind, 1, rate)
        expect(sectionsFor(b, rate).length).toBeGreaterThan(0)
        expect(b.bypassed).toBe(false)
        expect(b.frequencyHz).toBe(clampFrequency(b.frequencyHz, rate))
        expect(clampQ(b.q)).toBe(b.q)
        expect(clampGain(b.gainDb)).toBe(b.gainDb)
      }
    }
  })

  it('keeps the id it was given, so a card keeps its place as blocks come and go', () => {
    expect(defaultBlock('lowpass', 7, RATE).id).toBe(7)
  })
})

describe('chainSections', () => {
  it('leaves a bypassed block out while keeping it in the chain', () => {
    const blocks = [state({ id: 1 }), state({ id: 2, bypassed: true }), state({ id: 3, order: 4 })]
    // order 2 is one section, order 4 is two; the bypassed order-2 block contributes none.
    expect(chainSections(blocks, RATE)).toHaveLength(3)
  })

  it('answers nothing at all when the whole chain is bypassed', () => {
    expect(chainSections([state(), state({ id: 2 })], RATE, true)).toEqual([])
  })

  it('reads as unity when there is nothing in it, so a bypassed chain is a flat line', () => {
    expect(responseAt(chainSections([], RATE), 1000, RATE).magnitudeDb).toBeCloseTo(0, 12)
    expect(responseAt(chainSections([state()], RATE, true), 1000, RATE).magnitudeDb).toBeCloseTo(0, 12)
  })

  it('multiplies its blocks, so two of one block is twice it in dB', () => {
    const one = chainSections([state({ frequencyHz: 1000 })], RATE)
    const two = chainSections([state({ id: 1, frequencyHz: 1000 }), state({ id: 2, frequencyHz: 1000 })], RATE)
    expect(responseAt(two, 4000, RATE).magnitudeDb).toBeCloseTo(responseAt(one, 4000, RATE).magnitudeDb * 2, 9)
  })
})

describe('chainSummary', () => {
  it('tells an empty chain from one whose blocks are all switched off', () => {
    expect(chainSummary([])).toBe('No filter')
    expect(chainSummary([state({ bypassed: true })])).toBe('All blocks bypassed')
    expect(chainSummary([state()], true)).toBe('Bypassed')
  })

  it('names each live block with its own frequency', () => {
    const summary = chainSummary([
      state({ id: 1, kind: 'highpass', frequencyHz: 20 }),
      state({ id: 2, kind: 'notch', frequencyHz: 50, bypassed: true }),
      state({ id: 3, kind: 'lowpass', frequencyHz: 20000 }),
    ])
    expect(summary).toBe('High-pass 20.0 Hz → Low-pass 20.0 kHz')
  })
})

describe('kindFigurePath', () => {
  /**
   * The figures are computed from `responseAt` rather than drawn, which is `scope/mathFigures.ts`'
   * rule: a figure derived from the thing it depicts cannot come to disagree with it. So what is
   * worth asserting is that each one is the shape its label claims.
   */
  it('draws a low-pass that ends below where it starts, and a high-pass the other way about', () => {
    const y = (kind: FilterKind) => {
      const path = kindFigurePath(kind, 40, 16)
      const points = path.split(/[ML]/).filter((p) => p.trim() !== '').map((p) => p.trim().split(' ').map(Number))
      return { first: points[0][1], last: points[points.length - 1][1] }
    }
    // y grows downwards in SVG, so a fall in level is a rise in y.
    expect(y('lowpass').last).toBeGreaterThan(y('lowpass').first + 4)
    expect(y('highpass').last).toBeLessThan(y('highpass').first - 4)
  })

  it('stays inside the box it is given', () => {
    for (const spec of FILTER_KINDS) {
      for (const [w, h] of [
        [40, 16],
        [28, 20],
      ]) {
        const path = kindFigurePath(spec.kind, w, h)
        expect(path.startsWith('M')).toBe(true)
        const numbers = path
          .split(/[ML]/)
          .filter((p) => p.trim() !== '')
          .map((p) => p.trim().split(' ').map(Number))
        for (const [x, yy] of numbers) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(w)
          expect(yy).toBeGreaterThanOrEqual(0)
          expect(yy).toBeLessThanOrEqual(h)
        }
      }
    }
  })

  it('gives each kind a figure of its own, so the tiles are not four of one picture', () => {
    const paths = FILTER_KINDS.map((k) => kindFigurePath(k.kind))
    expect(new Set(paths).size).toBe(paths.length)
  })
})
