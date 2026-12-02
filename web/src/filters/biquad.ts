/**
 * Biquad design and evaluation, for the filter editor's live response curve.
 *
 * <p><b>This is a second implementation, and that is deliberate — but it is only safe with a test
 * pinning it.</b> The authority for what is actually <em>applied</em> is
 * <code>Tonebench.Dsp</code>'s own biquad, and the editor's curve has to redraw on every slider
 * step, which a round trip per step cannot do (the decay-surface sliders redraw at about 27 frames
 * a second and debounce only the <em>save</em>). So the design lives twice, exactly as the chirp
 * formula lives three times for the same kind of reason — <code>Tonebench.Device</code> cannot see
 * <code>Tonebench.Dsp</code> — and exactly as <code>manual/sim/filters.ts</code> duplicates
 * <code>FilterPrototype</code>'s scipy table. In both of those cases an agreement test is what
 * makes the duplication honest: <code>ChirpFormulaAgreementTests</code> pins all three chirps
 * sample for sample, and it is not optional.
 *
 * <p><b>That test exists in both directions.</b>
 * <code>FilterAgreementFixtureTests.TheClientsFilterCurveIsPinnedToThisAssemblysArithmetic</code>
 * <em>writes</em> <code>agreement.fixture.json</code> from the Dsp assembly and fails if what is
 * on disk no longer matches it; <code>agreement.test.ts</code> asserts this file's own answers
 * against that fixture to 1e-9 dB. A preview that has drifted from the filter is worse than no
 * preview, because a reader believes it — so if either side of that pair is ever removed, this
 * duplication stops being safe. The tests beside this file assert against <em>closed forms</em> as
 * well, which is the half a fixture cannot give: a fixture pins two implementations to each other
 * and says nothing about whether either is right.</p>
 *
 * <p>The formulas are the Audio EQ Cookbook's, which is what the deleted
 * <code>Tonebench.Dsp/WaveformFilters.cs</code> used and what the simulator's own internal
 * <code>Biquad</code> uses. Recovered from
 * <code>git show 8d71ed73^:src/Tonebench.Dsp/WaveformFilters.cs</code>, whose Butterworth cascade
 * and warning about identical sections were the part worth keeping — and whose cosine Q ladder was
 * not; see `butterworthQs`.</p>
 */

/** What a filter block can be. */
export type FilterKind =
  | 'lowpass'
  | 'highpass'
  | 'peaking'
  | 'notch'
  | 'graphiceq'
  | 'response'
  | 'convolution'
  | 'gain'
  | 'delay'

/**
 * A loaded impulse response. Mirrors `ConvolutionSettings`.
 *
 * <p>The taps are deliberately not here: they are a property of the file and the rate rather than
 * of the block, so they are fetched and cached by `convolution.ts` instead of being carried in a
 * spec that gets stored.</p>
 */
export interface ConvolutionSpec {
  path: string
  channel: 'Left' | 'Right' | 'Mix'
  maxTaps: number
  normalise: boolean
}

/**
 * A graphic equaliser's bands. Mirrors `GraphicEqSettings`.
 *
 * <p>The count of `gainsDb` is the band count, and the Q is derived from the spacing rather than
 * stored — a graphic equaliser's bands are meant to meet, and a stored Q would be a second way to
 * say the same thing.</p>
 */
export interface GraphicEqSpec {
  gainsDb: number[]
  startHz: number
  bandsPerOctave: number
}

/** The ten-band set's lowest centre, five octaves below 1 kHz. */
export const EQ_DEFAULT_START_HZ = 31.25

/** The widest cut or boost a band is offered. */
export const EQ_MAX_GAIN_DB = 18

/** The centre of band `index`, counted from 0. */
export function eqCentreHz(eq: GraphicEqSpec, index: number): number {
  const start = eq.startHz > 0 ? eq.startHz : EQ_DEFAULT_START_HZ
  const per = eq.bandsPerOctave === 3 ? 3 : 1
  return start * Math.pow(2, index / per)
}

/** The Q that makes bands of this spacing meet at their −3 dB points. */
export function eqQ(eq: GraphicEqSpec): number {
  const per = eq.bandsPerOctave === 3 ? 3 : 1
  const ratio = Math.pow(2, 1 / per)
  return Math.sqrt(ratio) / (ratio - 1)
}

/**
 * One second-order section, normalised so a0 is 1.
 *
 * <p>Direct form: <code>H(z) = (b0 + b1 z⁻¹ + b2 z⁻²) / (1 + a1 z⁻¹ + a2 z⁻²)</code>. A one-pole
 * section carries <code>b2 = a2 = 0</code> rather than being its own type, so a cascade is one
 * array whatever orders are in it.</p>
 */
export interface BiquadSection {
  b0: number
  b1: number
  b2: number
  a1: number
  a2: number
}

/** The properties a block carries. Which of them a given kind reads is in `chain.ts`'s table. */
export interface FilterBlock {
  kind: FilterKind
  frequencyHz: number
  /** Read by `peaking` and `notch`. A low-pass or high-pass takes its Qs from the Butterworth alignment. */
  q: number
  /** Read by `peaking` and `gain`. */
  gainDb: number
  /** Read by `lowpass` and `highpass`. */
  order: number
  /**
   * A polarity flip, read by `gain` and nothing else.
   *
   * <p>Its own field rather than a negative `gainDb`, because a level in decibels cannot carry a
   * sign — and it is what turns the patch's summing junction into a difference, which is the one
   * operation a patch could not express without it.</p>
   */
  invert?: boolean
  /** Read by `delay` and nothing else — see `delay.ts`, which realises it. Seconds. */
  delaySeconds?: number
  /** Read by `graphiceq` and nothing else. */
  equaliser?: GraphicEqSpec
  /** Read by `response` and nothing else — see `fir.ts`, which designs its kernel. */
  response?: { points: { freqHz: number; gainDb: number }[]; taps: number }
  /** Read by `convolution` and nothing else — see `convolution.ts`, which fetches its kernel. */
  convolution?: ConvolutionSpec
}

/**
 * The highest frequency a section can be designed at, as a fraction of the sample rate.
 *
 * <p>0.45, which is the same clamp the simulator's own `Biquad.Prepare` applies — so the editor
 * and the DUT models agree about where a corner stops being realisable. Above it the bilinear
 * transform's warping is severe enough that the sampled filter is not the one asked for, and at
 * Nyquist itself the cookbook's <code>sin(w0)</code> is zero and the section degenerates.</p>
 */
export const MAX_FREQUENCY_FRACTION = 0.45

/** The highest corner frequency this rate can realise. The frequency slider's own ceiling. */
export function maxFrequencyHz(sampleRateHz: number): number {
  return sampleRateHz * MAX_FREQUENCY_FRACTION
}

/**
 * The pole Qs of a Butterworth alignment of the given order.
 *
 * <p><code>1 / (2 sin((2k+1)π / 2n))</code> for each conjugate pair, and nothing for the odd
 * order's real pole, which has no Q. <b>A cascade of n/2 identical 0.707 sections is a different
 * filter</b> — twice the corner attenuation and a rounded knee — which is the warning the deleted
 * C# carried and the reason this is computed rather than assumed.</p>
 *
 * <p><b>It is sine, and the deleted C# said cosine.</b> `WaveformFilters.Sections` is recorded as
 * having used <code>1/(2 cos((2k+1)π/2n))</code>, and for an <em>even</em> order that is the same
 * set of numbers — cosine walks the same angles in the opposite order, so the product is identical
 * and nothing downstream can tell. They part company on an <b>odd</b> order: at order 3 sine gives
 * the pair Q = 1 that a third-order Butterworth actually has, where cosine gives 0.577, and the
 * cascade then reads <b>−7.8 dB at its own corner instead of −3</b>. The closed form is what
 * settles it: a Butterworth of any order is 1/√2 at its corner, so the pair Qs times the odd
 * order's one-pole must come to 0.7071 — which sine satisfies at every order offered here and
 * cosine satisfies only at the even ones. `butterworthQs` is pinned to that product by its own
 * test, so the C# side cannot be written with the other form without failing.</p>
 */
export function butterworthQs(order: number): number[] {
  const qs: number[] = []
  const pairs = Math.floor(order / 2)
  for (let k = 0; k < pairs; k++) qs.push(1 / (2 * Math.sin(((2 * k + 1) * Math.PI) / (2 * order))))
  return qs
}

function lowPassPair(cosW: number, alpha: number): BiquadSection {
  const a0 = 1 + alpha
  return {
    b0: (1 - cosW) / 2 / a0,
    b1: (1 - cosW) / a0,
    b2: (1 - cosW) / 2 / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  }
}

function highPassPair(cosW: number, alpha: number): BiquadSection {
  const a0 = 1 + alpha
  return {
    b0: (1 + cosW) / 2 / a0,
    b1: -(1 + cosW) / a0,
    b2: (1 + cosW) / 2 / a0,
    a1: (-2 * cosW) / a0,
    a2: (1 - alpha) / a0,
  }
}

/**
 * The odd order's single real pole, by the bilinear transform with `k = tan(w0/2)`.
 *
 * <p>The cookbook has no first-order forms, so this is the one place the arithmetic is not its:
 * a one-pole low-pass is <code>k/(1+k) · (1 + z⁻¹) / (1 + (k−1)/(1+k) z⁻¹)</code>. Needed because
 * orders 1 and 3 are offered, and a reader who picks order 1 wants 6 dB an octave rather than the
 * nearest even answer.</p>
 */
function onePole(w0: number, highPass: boolean): BiquadSection {
  const k = Math.tan(w0 / 2)
  const d = 1 + k
  return highPass
    ? { b0: 1 / d, b1: -1 / d, b2: 0, a1: (k - 1) / d, a2: 0 }
    : { b0: k / d, b1: k / d, b2: 0, a1: (k - 1) / d, a2: 0 }
}

/**
 * The sections one block comes to at this rate.
 *
 * <p><b>An unrealisable frequency answers an empty cascade, which evaluates as unity</b> — so a
 * caller must not offer a frequency this rate cannot reach, or the block will silently do nothing.
 * `maxFrequencyHz` is what the frequency slider is bounded by for exactly that reason; this is the
 * backstop, not the rule.</p>
 */
export function sectionsFor(block: FilterBlock, sampleRateHz: number): BiquadSection[] {
  // The two kinds that carry no corner of their own come FIRST, before the guard below: both leave
  // `frequencyHz` at zero, which that guard reads as unrealisable — so an equaliser asked for here
  // would have come back silently flat.
  // Both convolved kinds, named together as `Biquad.Sections` names them: neither has sections at
  // any length, and nor does a delay line -- the caller builds a stage instead. `convolution` used
  // to reach the tail below and come back empty only because its frequency is zero, which the
  // `w0 > 0` guard reads as unrealisable -- right by accident rather than by saying so.
  if (block.kind === 'response' || block.kind === 'convolution' || block.kind === 'delay') return []

  // A level, and a polarity flip, as one section with only a b0: exact at every frequency and one
  // multiply. Here rather than below the frequency guard because a gain block has no corner -- it
  // leaves `frequencyHz` at zero, which that guard reads as unrealisable, so asking for one there
  // would have come back silently unity. The same trap `graphiceq` is above the guard for.
  if (block.kind === 'gain') {
    const linear = Math.pow(10, block.gainDb / 20) * (block.invert ? -1 : 1)
    if (!Number.isFinite(linear)) return []
    // Unity and not inverting is exactly nothing, so it is no section at all -- the rule a 0 dB
    // equaliser band already follows.
    return linear === 1 ? [] : [{ b0: linear, b1: 0, b2: 0, a1: 0, a2: 0 }]
  }

  if (block.kind === 'graphiceq') {
    const eq = block.equaliser
    if (!eq || eq.gainsDb.length === 0) return []

    const q = eqQ(eq)
    const sections: BiquadSection[] = []
    for (let i = 0; i < eq.gainsDb.length; i++) {
      // A band at 0 dB is exactly unity, so leaving it out is not an approximation — it is what
      // makes a flat equaliser cost nothing.
      if (eq.gainsDb[i] === 0) continue
      sections.push(
        ...sectionsFor(
          { kind: 'peaking', frequencyHz: eqCentreHz(eq, i), q, gainDb: eq.gainsDb[i], order: 2 },
          sampleRateHz,
        ),
      )
    }
    return sections
  }

  const w0 = (2 * Math.PI * block.frequencyHz) / sampleRateHz
  if (!(w0 > 0) || w0 >= Math.PI) return []
  const cosW = Math.cos(w0)
  const sinW = Math.sin(w0)

  if (block.kind === 'peaking') {
    // A is the square root of the linear gain, because a peaking section's numerator and
    // denominator each carry it once — which is what makes the response reach exactly `gainDb` at
    // `frequencyHz` whatever Q is.
    const a = Math.pow(10, block.gainDb / 40)
    const alpha = sinW / (2 * block.q)
    const a0 = 1 + alpha / a
    return [
      {
        b0: (1 + alpha * a) / a0,
        b1: (-2 * cosW) / a0,
        b2: (1 - alpha * a) / a0,
        a1: (-2 * cosW) / a0,
        a2: (1 - alpha / a) / a0,
      },
    ]
  }

  if (block.kind === 'notch') {
    const alpha = sinW / (2 * block.q)
    const a0 = 1 + alpha
    return [
      {
        b0: 1 / a0,
        b1: (-2 * cosW) / a0,
        b2: 1 / a0,
        a1: (-2 * cosW) / a0,
        a2: (1 - alpha) / a0,
      },
    ]
  }

  // Exhaustive by construction: with every other kind returned above, what is left here is
  // 'lowpass' | 'highpass', and this assignment is a COMPILE ERROR the day the union grows. The
  // C# side throws for the same reason (Biquad.Sections' default arm, and
  // EveryFilterKind_IsRealisable_AndNoneFallsThroughToALowPass) -- a kind with no arm used to be
  // designed as a fourth-order LOW-PASS on both sides, which is a filter of plausible order rather
  // than an error, and because both implementations had the same tail the agreement fixture would
  // have agreed about being wrong.
  const remaining: 'lowpass' | 'highpass' = block.kind
  const highPass = remaining === 'highpass'
  const sections = butterworthQs(block.order).map((q) => {
    const alpha = sinW / (2 * q)
    return highPass ? highPassPair(cosW, alpha) : lowPassPair(cosW, alpha)
  })
  if (block.order % 2 === 1) sections.push(onePole(w0, highPass))
  return sections
}

/** The floor a magnitude is reported at, so a deep stopband is a number rather than −Infinity. */
export const MAGNITUDE_FLOOR_DB = -240

export interface FilterResponsePoint {
  magnitudeDb: number
  /**
   * Wrapped into (−180°, 180°], which is `Math.atan2`'s own range and the same convention
   * `GroupDelay.WholeTurnsDeg` brings a stored phase into — so the editor's phase view and the
   * Bode screens agree about where ±180° sits.
   */
  phaseDeg: number
}

/**
 * The cascade's response at one frequency: the product of each section's own `H(e^jw)`.
 *
 * <p>Evaluated from the coefficients rather than from the design parameters, so it answers for
 * whatever is in the array — which is what lets one function serve the whole chain, one block
 * alone, and (later) a cascade read back from the analyzer.</p>
 */
export function responseAt(
  sections: readonly BiquadSection[],
  freqHz: number,
  sampleRateHz: number,
): FilterResponsePoint {
  const { re, im } = transferAt(sections, freqHz, sampleRateHz)
  return responsePointOf(re, im)
}

/**
 * A complex transfer in dB and degrees, floored at {@link MAGNITUDE_FLOOR_DB} so a notch is a
 * number rather than −∞ — the one conversion every curve in the editor goes through, so a cascade,
 * a patch and a single block cannot come to floor or wrap differently. It was written out three
 * times until 2026-12-02.
 */
export function responsePointOf(re: number, im: number): FilterResponsePoint {
  const magnitude = Math.hypot(re, im)
  return {
    magnitudeDb: magnitude > 0 ? Math.max(20 * Math.log10(magnitude), MAGNITUDE_FLOOR_DB) : MAGNITUDE_FLOOR_DB,
    phaseDeg: phaseDegOf(re, im),
  }
}

/**
 * The phase of a transfer, in the interval `FilterResponsePoint.phaseDeg` promises — (−180°, 180°],
 * closed at the top.
 *
 * <p><b>Which is not quite what `Math.atan2` gives</b>, and an inverting level is the first block
 * here to reach the difference exactly. `atan2`'s range is the <em>closed</em> [−180°, 180°], and
 * which end a phase of half a turn lands on is decided by the <b>sign of a zero</b>: a negative
 * real part with <code>im = -0</code> answers −180° and the same transfer with <code>im = +0</code>
 * answers +180°. Every other kind reaches half a turn only approximately, where the imaginary part
 * has a real sign; a level that inverts has an imaginary part of <em>exactly</em> zero at every
 * frequency, and whether it is signed depends on the order of two multiplications.</p>
 *
 * <p>It cost the agreement fixture, which is how it was found: the two sides disagreed by a whole
 * turn about a block whose entire effect is that turn. `Biquad.PhaseDegOf` is the same
 * normalisation in C#, so neither side can produce the one value the documented interval
 * excludes.</p>
 */
export function phaseDegOf(re: number, im: number): number {
  const deg = (Math.atan2(im, re) * 180) / Math.PI
  return deg <= -180 ? 180 : deg
}

/**
 * The same answer as a complex number: `H(e^jw)`, the product of every section's own.
 *
 * <p>The more fundamental of the two, and `responseAt` is the reader-facing wrapper over it.
 * <b>A patch needs this one and cannot use the other</b>: propagating a response through a patch
 * means <em>adding</em> transfers where wires meet, and dB and degrees cannot be added — nor could
 * a floored magnitude be un-floored afterwards, so a notch deep enough to reach the floor on one
 * branch would come back as a real level on the branch beside it.</p>
 */
export function transferAt(
  sections: readonly BiquadSection[],
  freqHz: number,
  sampleRateHz: number,
): { re: number; im: number } {
  const w = (2 * Math.PI * freqHz) / sampleRateHz
  const cos1 = Math.cos(w)
  const sin1 = Math.sin(w)
  const cos2 = Math.cos(2 * w)
  const sin2 = Math.sin(2 * w)

  let re = 1
  let im = 0
  for (const s of sections) {
    // z⁻¹ = e^-jw, so the imaginary parts carry the minus sign.
    const nr = s.b0 + s.b1 * cos1 + s.b2 * cos2
    const ni = -(s.b1 * sin1 + s.b2 * sin2)
    const dr = 1 + s.a1 * cos1 + s.a2 * cos2
    const di = -(s.a1 * sin1 + s.a2 * sin2)
    const dd = Math.max(dr * dr + di * di, 1e-300)
    const hr = (nr * dr + ni * di) / dd
    const hi = (ni * dr - nr * di) / dd
    const pr = re * hr - im * hi
    const pi = re * hi + im * hr
    re = pr
    im = pi
  }

  return { re, im }
}
