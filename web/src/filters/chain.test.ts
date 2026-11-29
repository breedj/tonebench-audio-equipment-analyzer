import { describe, expect, it } from 'vitest'
import { responseAt, sectionsFor } from './biquad'
import { MAX_DELAY_SECONDS } from './delay'
import { blockResponder, blockTransfer, TERMINAL, wiresForCascade, type FilterWire } from './graph'
import {
  blockLabel,
  chainSummary,
  clampDbWindow,
  clampDelay,
  clampFrequency,
  clampGain,
  clampQ,
  defaultBlock,
  delayFromSlider,
  FILTER_KINDS,
  FILTER_ORDERS,
  ALL_FILTER_GROUPS,
  FILTER_POSITIONS,
  GENERATOR_FILTER_GROUPS,
  positionsInGroups,
  formatDelay,
  formatFrequency,
  formatGain,
  formatQ,
  frequencyFromSlider,
  GAIN_RANGE_DB,
  kindFigurePath,
  kindSpec,
  maxFrequencyHz,
  MIN_FREQUENCY_HZ,
  minDelaySeconds,
  parseDelay,
  parseFrequency,
  parseNumber,
  Q_RANGE,
  qFromSlider,
  RESPONSE_DB_DEFAULT,
  RESPONSE_DB_WINDOW,
  SLIDER_STEPS,
  sliderFromDelay,
  sliderFromFrequency,
  sliderFromQ,
  snapSignificant,
  type FilterBlockState,
  type FilterKind,
} from './chain'

const RATE = 48000

function state(over: Partial<FilterBlockState> = {}): FilterBlockState {
  return { id: 1, kind: 'lowpass', frequencyHz: 1000, q: 0.707, gainDb: 0, order: 2, bypassed: false, x: 0, y: 0, ...over }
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
  it('names every kind once, and says which card body each takes', () => {
    const kinds = FILTER_KINDS.map((k) => k.kind)
    expect(new Set(kinds).size).toBe(kinds.length)
    for (const spec of FILTER_KINDS) {
      expect(['biquad', 'equaliser', 'response', 'convolution']).toContain(spec.controls)
      expect(spec.label.length).toBeGreaterThan(0)
      expect(spec.title.length).toBeGreaterThan(0)

      // The flags are the BIQUAD card's own controls, so every kind taking that body must set at
      // least one -- a card with none would be a block with no settings at all -- and no kind
      // taking another body may set any, since those carry their settings in a block of their own.
      // Named one by one rather than as a count, so a flag added here has to be decided for every
      // kind rather than defaulting into whichever branch came first.
      const anySlider =
        spec.hasFrequency ||
        spec.hasQ ||
        spec.hasGain ||
        spec.hasOrder ||
        spec.hasDelay ||
        spec.hasInvert
      expect(anySlider).toBe(spec.controls === 'biquad')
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

  it('names six positions, each with its own label and a note saying what it does', () => {
    // Three groups of two: the stimulus before the DAC, the insert between the two converters, and
    // the capture before the FFT -- see ALL_FILTER_GROUPS.
    const positions = FILTER_POSITIONS.map((p) => p.position)
    expect(new Set(positions).size).toBe(6)
    expect(new Set(FILTER_POSITIONS.map((p) => p.label)).size).toBe(6)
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
        expect(b.bypassed).toBe(false)
        expect(b.frequencyHz).toBe(clampFrequency(b.frequencyHz, rate))
        expect(clampQ(b.q)).toBe(b.q)
        expect(clampGain(b.gainDb)).toBe(b.gainDb)

        // Through the stage seam rather than through `sectionsFor`, because a delay has no
        // sections at any length -- the same reason the C# audit asks Biquad.Sections OR
        // FilterStage.For. A default block that realises nothing is a block somebody drops on the
        // canvas and that silently does nothing, which is what this exists to catch.
        if (spec.controls === 'biquad') {
          const transfer = blockTransfer(b, rate)
          const unity = [20, 200, 2000].every((f) => {
            const { re, im } = transfer(f)
            return Math.abs(re - 1) < 1e-12 && Math.abs(im) < 1e-12
          })
          expect(unity).toBe(false)
        }
      }
    }
  })

  it('carries settings only for the kind that reads them', () => {
    // A block never holds a shape it is not, which is what keeps a stored block the size of itself
    // -- and what makes an endpoint that refuses an empty equaliser refuse it for an equaliser.
    const lowpass = defaultBlock('lowpass', 1, RATE)
    expect(lowpass.equaliser).toBeUndefined()
    expect(lowpass.response).toBeUndefined()

    const eq = defaultBlock('graphiceq', 2, RATE)
    expect(eq.equaliser?.gainsDb).toHaveLength(10)
    expect(eq.response).toBeUndefined()
    // Flat, which is where a graphic equaliser starts -- and unlike a peaking block, its own ten
    // sliders are the evidence that it is there.
    expect(eq.equaliser?.gainsDb.every((g) => g === 0)).toBe(true)

    const fir = defaultBlock('response', 3, RATE)
    expect(fir.equaliser).toBeUndefined()
    expect(fir.response?.points.length).toBeGreaterThan(1)
    // And this one DOES arrive doing something, for the reason the peaking block does.
    const curve = blockResponder(fir, RATE)
    expect(curve(500).magnitudeDb).toBeCloseTo(0, 0)
    expect(curve(12000).magnitudeDb).toBeLessThan(-8)
  })

  it('keeps the id it was given, so a card keeps its place as blocks come and go', () => {
    expect(defaultBlock('lowpass', 7, RATE).id).toBe(7)
  })
})

describe('chainSummary', () => {
  it('tells an empty patch from one whose blocks are all switched off', () => {
    expect(chainSummary([])).toBe('No filter')
    const off = [state({ bypassed: true })]
    expect(chainSummary(off, false, wiresForCascade(off))).toBe('All blocks bypassed')
    expect(chainSummary([state()], true)).toBe('Bypassed')
  })

  it('says so when the blocks are there and nothing reaches the output', () => {
    // Its own line rather than "no filter": the blocks are there, and what they are not is wired.
    expect(chainSummary([state()], false, [])).toBe('Nothing wired to the output')
  })

  it('counts a patch it cannot write as a chain of arrows', () => {
    const blocks = [state({ id: 1 }), state({ id: 2 })]
    const split: FilterWire[] = [
      { from: TERMINAL, to: 1 },
      { from: TERMINAL, to: 2 },
      { from: 1, to: TERMINAL },
      { from: 2, to: TERMINAL },
    ]
    expect(chainSummary(blocks, false, split)).toBe('2 blocks, 4 wires')
  })

  it('names each live block with its own frequency, in wiring order', () => {
    const blocks = [
      state({ id: 1, kind: 'highpass', frequencyHz: 20 }),
      state({ id: 2, kind: 'notch', frequencyHz: 50, bypassed: true }),
      state({ id: 3, kind: 'lowpass', frequencyHz: 20000 }),
    ]
    const summary = chainSummary(blocks, false, wiresForCascade(blocks))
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

describe('clampDbWindow', () => {
  it('leaves an ordinary pair alone', () => {
    expect(clampDbWindow(30, -50, 'top')).toEqual({ top: 30, bottom: -50 })
    expect(clampDbWindow(30, -50, 'bottom')).toEqual({ top: 30, bottom: -50 })
  })

  it('pushes the OTHER box, never the one being typed in', () => {
    // Set Top below Bottom and the only legal answer is to move Bottom down. Refusing the Top
    // instead would make a window the pair does not already allow impossible to type.
    expect(clampDbWindow(-40, -50, 'top')).toEqual({ top: -40, bottom: -50 })
    expect(clampDbWindow(-45, -50, 'top')).toEqual({ top: -45, bottom: -55 })
    expect(clampDbWindow(30, 25, 'bottom')).toEqual({ top: 35, bottom: 25 })
  })

  it('keeps the two at least a minimum span apart, so an axis cannot be typed into a line', () => {
    const { top, bottom } = clampDbWindow(0, 0, 'top')
    expect(top - bottom).toBe(RESPONSE_DB_WINDOW.minSpan)
  })

  it('holds both inside the allowed range, and still leaves a legal window at either end', () => {
    const low = clampDbWindow(RESPONSE_DB_WINDOW.min, RESPONSE_DB_WINDOW.min, 'top')
    expect(low.bottom).toBeGreaterThanOrEqual(RESPONSE_DB_WINDOW.min)
    expect(low.top - low.bottom).toBeGreaterThanOrEqual(RESPONSE_DB_WINDOW.minSpan)

    const high = clampDbWindow(RESPONSE_DB_WINDOW.max, RESPONSE_DB_WINDOW.max, 'bottom')
    expect(high.top).toBeLessThanOrEqual(RESPONSE_DB_WINDOW.max)
    expect(high.top - high.bottom).toBeGreaterThanOrEqual(RESPONSE_DB_WINDOW.minSpan)
  })

  it('falls back rather than placing a bound at NaN', () => {
    // The backstop. What keeps an EMPTIED box from committing a bound is the caller, which parses
    // with `parseNumber` and leaves the window alone on null — `Number('')` is zero, not NaN, so
    // this guard never sees that case and a dialog that used `Number` took the window to 0 dB.
    expect(clampDbWindow(Number.NaN, -50, 'top')).toEqual({
      top: RESPONSE_DB_DEFAULT.top,
      bottom: -50,
    })
    expect(clampDbWindow(30, Number.NaN, 'bottom')).toEqual({
      top: 30,
      bottom: RESPONSE_DB_DEFAULT.bottom,
    })
  })

  it('is not what stops an emptied box: that is parseNumber, which answers null', () => {
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('   ')).toBeNull()
    expect(Number('')).toBe(0)
  })

  it('opens on a window the default pair already satisfies', () => {
    expect(clampDbWindow(RESPONSE_DB_DEFAULT.top, RESPONSE_DB_DEFAULT.bottom, 'top')).toEqual({
      top: RESPONSE_DB_DEFAULT.top,
      bottom: RESPONSE_DB_DEFAULT.bottom,
    })
  })
})

describe('the delay control', () => {
  const RATE = 48000

  it('starts one sample above nothing, which is the shortest delay a rate can place', () => {
    // The mirror of `maxFrequencyHz`: there a ceiling the bilinear transform imposes, here a floor
    // the ring imposes. One sample rather than half, because at half a sample the realised delay is
    // double what was asked for -- a bottom stop that means something else is a slider that lies.
    expect(minDelaySeconds(48000)).toBeCloseTo(1 / 48000, 12)
    expect(minDelaySeconds(192000)).toBeCloseTo(1 / 192000, 12)
    expect(minDelaySeconds(0)).toBeGreaterThan(0)
  })

  it('maps the slider logarithmically, and the round trip lands back on itself', () => {
    for (const travel of [0, 1, 250, 500, 750, SLIDER_STEPS]) {
      // Through the clamp, which is what the card does with a drag -- and is why the bottom stop
      // needs it: the slider's value is snapped to three significant figures, so 1/48000 comes
      // back as 20.8 us against a floor of 20.8333, a hair below. The frequency slider has the
      // same property and the same answer.
      const seconds = clampDelay(delayFromSlider(travel, RATE), RATE)
      expect(seconds).toBeGreaterThanOrEqual(minDelaySeconds(RATE))
      expect(seconds).toBeLessThanOrEqual(MAX_DELAY_SECONDS)
      // Within a stop or two, which is all a slider snapped to three significant figures promises.
      expect(Math.abs(sliderFromDelay(seconds, RATE) - travel)).toBeLessThanOrEqual(2)
    }

    // Logarithmic rather than linear: the middle of the travel is the geometric mean of the ends,
    // not the arithmetic one -- which is what puts the microseconds somewhere reachable.
    const middle = delayFromSlider(SLIDER_STEPS / 2, RATE)
    const geometric = Math.sqrt(minDelaySeconds(RATE) * MAX_DELAY_SECONDS)
    expect(middle / geometric).toBeCloseTo(1, 1)
  })

  it('clamps a typed delay into what the rate can realise', () => {
    expect(clampDelay(1, RATE)).toBeCloseTo(MAX_DELAY_SECONDS, 12)
    expect(clampDelay(1e-9, RATE)).toBeCloseTo(minDelaySeconds(RATE), 12)
    expect(clampDelay(Number.NaN, RATE)).toBeCloseTo(minDelaySeconds(RATE), 12)
    // The floor follows the rate, so the same figure is legal at 192 kS/s and not at 48.
    expect(clampDelay(1e-5, 192000)).toBeCloseTo(1e-5, 12)
    expect(clampDelay(1e-5, 48000)).toBeCloseTo(1 / 48000, 12)
  })

  it('reads back exactly what it writes, which is what makes a dragged value typable', () => {
    // Autoset's own rule, one control along: a figure the box shows has to parse to the value it
    // was written from, or a drag lands somewhere nobody can reach again.
    for (const seconds of [2.5e-5, 1e-4, 5.21e-4, 1e-3, 2.5e-3, 0.0375, 0.1]) {
      const parsed = parseDelay(formatDelay(seconds))
      expect(parsed).not.toBeNull()
      expect(parsed as number).toBeCloseTo(seconds, 7)
    }
  })

  it('shows microseconds below a millisecond and milliseconds above it', () => {
    expect(formatDelay(2.5e-4)).toBe('250.0 µs')
    expect(formatDelay(1.5e-3)).toBe('1.50 ms')
    expect(formatDelay(Number.NaN)).toBe('—')
  })

  it('reads a bare number as microseconds, and a unit where one is given', () => {
    expect(parseDelay('250')).toBeCloseTo(2.5e-4, 12)
    expect(parseDelay('250 µs')).toBeCloseTo(2.5e-4, 12)
    expect(parseDelay('250us')).toBeCloseTo(2.5e-4, 12)
    expect(parseDelay('1.5 ms')).toBeCloseTo(1.5e-3, 12)
    expect(parseDelay('1.5m')).toBeCloseTo(1.5e-3, 12)
    expect(parseDelay('0.01 s')).toBeCloseTo(0.01, 12)
    // Null rather than a guess for anything it cannot read, so a box being retyped never moves the
    // setting -- the `clampNumberField` rule.
    expect(parseDelay('')).toBeNull()
    expect(parseDelay('   ')).toBeNull()
    expect(parseDelay('ms')).toBeNull()
  })
})

describe('the two kinds that are not a shape', () => {
  const RATE = 48000

  it('gives a level a figure to show and a delay a time', () => {
    const level = defaultBlock('gain', 1, RATE)
    expect(level.gainDb).toBe(-6)

    const delay = defaultBlock('delay', 2, RATE)
    expect(delay.delaySeconds).toBeCloseTo(0.001, 12)
  })

  it('carries settings only for the kind that reads them, these two included', () => {
    // The rule the shapes already follow: a block never holds settings for a shape it is not.
    const lowpass = defaultBlock('lowpass', 1, RATE)
    expect(lowpass.delaySeconds).toBeUndefined()
    expect(lowpass.invert).toBeUndefined()
    expect(defaultBlock('gain', 2, RATE).delaySeconds).toBeUndefined()
    expect(defaultBlock('delay', 3, RATE).invert).toBeUndefined()
  })

  it('names a level by its polarity as well as its figure', () => {
    // "-6.0 dB" and "-6.0 dB inverted" are two different blocks, and on a summary line the second
    // is what a reader is hunting for when a branch has cancelled.
    const level = defaultBlock('gain', 1, RATE)
    expect(blockLabel(level)).toBe('Level -6.0 dB')
    expect(blockLabel({ ...level, invert: true })).toBe('Level -6.0 dB inverted')
    expect(blockLabel(defaultBlock('delay', 2, RATE))).toBe('Delay 1.00 ms')
  })

  it('draws a delay in time rather than as the flat line its magnitude is', () => {
    // Every other tile is its own magnitude curve, which is what makes the shape the label -- and a
    // delay's magnitude says nothing at all. So its figure is hand-drawn, and what this checks is
    // that it is drawn, that it has the several strokes a single curve never has, and that it stays
    // inside its own box.
    const path = kindFigurePath('delay', 40, 16)
    expect(path.length).toBeGreaterThan(0)
    expect((path.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(4)

    const points = [...path.matchAll(/(-?[0-9]+(?:\.[0-9]+)?) (-?[0-9]+(?:\.[0-9]+)?)/g)]
    expect(points.length).toBeGreaterThan(4)
    for (const [, x, y] of points) {
      expect(Number(x)).toBeGreaterThanOrEqual(0)
      expect(Number(x)).toBeLessThanOrEqual(40)
      expect(Number(y)).toBeGreaterThanOrEqual(0)
      expect(Number(y)).toBeLessThanOrEqual(16)
    }

    // And it scales with the box it is asked for, like every other figure here.
    expect(kindFigurePath('delay', 80, 32)).not.toBe(path)
  })

  it('draws a level as the flat line it is, off centre', () => {
    // The one tile among nine whose curve does not bend, which is exactly what makes it readable.
    const path = kindFigurePath('gain', 40, 16)
    const ys = [...path.matchAll(/[ML]-?[0-9]+(?:\.[0-9]+)? (-?[0-9]+(?:\.[0-9]+)?)/g)].map((m) =>
      Number(m[1]),
    )
    expect(ys.length).toBeGreaterThan(4)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.2)
    // Above the middle, so it reads as "more" rather than as a trace sitting on the axis.
    expect(ys[0]).toBeLessThan(16 / 2 - 1)
  })
})

describe('the ends a screen has', () => {
  it('names both by default and the generator alone for the oscilloscope', () => {
    expect([...ALL_FILTER_GROUPS]).toEqual(['generator', 'passthrough', 'analysis'])
    expect([...GENERATOR_FILTER_GROUPS]).toEqual(['generator'])
  })

  it('gives the positions of the groups it is asked for, in strip order', () => {
    expect(positionsInGroups(ALL_FILTER_GROUPS).map((s) => s.position)).toEqual(
      FILTER_POSITIONS.map((s) => s.position),
    )
    expect(positionsInGroups(GENERATOR_FILTER_GROUPS).map((s) => s.position)).toEqual([
      'generatorLeft',
      'generatorRight',
    ])
    // Nothing offered is nothing shown, rather than everything: a screen that named no end would
    // otherwise quietly get both.
    expect(positionsInGroups([])).toEqual([])
  })
})
