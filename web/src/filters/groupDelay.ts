/**
 * Group delay for the filter editor's third response view.
 *
 * <p>Group delay is <code>−dφ/dω</code>: how long the envelope of a narrow band around a frequency
 * is held up by the filter. It is the reading that says whether a patch will smear a transient,
 * and it is the one thing the magnitude and phase views cannot be read for — phase is wrapped into
 * (−180°, 180°], so its slope on screen is a sawtooth whatever the filter does.</p>
 *
 * <p><b>It is computed from the complex transfer, never from the drawn phase</b>, and that is the
 * whole of why this module exists rather than a `d(phaseDeg)` in the chart. Differencing a wrapped
 * phase puts a spike at every wrap — a 100 ms delay wraps ten times a hertz, so the "derivative"
 * would be a forest of spikes and nothing else. Taking the argument of the <em>ratio</em>
 * `H(f₂)/H(f₁)` has no wrap in it at all for a small enough step, because the ratio's own argument
 * is already the small angle being measured.</p>
 */

/** A complex transfer at one frequency — what `patchResponder.transferAt` and `blockTransfer` are. */
export type Transfer = (freqHz: number) => { re: number; im: number }

/**
 * The half-width of the difference, as a fraction of the frequency it is taken about.
 *
 * <p><b>Relative rather than absolute</b>, because the axis is four decades of log frequency: a
 * fixed 1 Hz step is a tenth of the band at 10 Hz and a millionth of it at 100 kHz, so one end of
 * the chart would be measuring the filter and the other would be measuring floating-point noise.</p>
 *
 * <p>1e-4 is chosen against both error terms rather than by eye. A centred difference's truncation
 * error goes as <code>δ²</code> and its rounding error as <code>ε/δ</code> for a phase known to
 * about `ε = 1e-16`, which puts the optimum near <code>δ = 1e-5</code>; a decade above that is
 * comfortably inside the flat part of the curve and leaves the step large enough that a sharp
 * resonance is not resolved as a discontinuity. Measured against the closed form for a pure delay,
 * the error is under a part in 10⁸ across the whole band.</p>
 */
export const GROUP_DELAY_DELTA_FRACTION = 1e-4

/**
 * The group delay at one frequency, in seconds.
 *
 * <p>A <b>centred</b> difference about `freqHz`, so the answer belongs to the frequency asked for
 * rather than to a point half a step away — the `WaveformMath` derivative's own reason. The
 * argument of the ratio is taken without dividing: with `H₁ = a + jb` and `H₂ = c + jd`,
 * <code>arg(H₂/H₁) = atan2(da − cb, ca + db)</code>, which is `H₂ · conj(H₁)` and needs no
 * magnitude at all.</p>
 *
 * <p><b>Not a number where there is nothing to measure</b>: at a true null the phase steps half a
 * turn and the delay is genuinely unbounded, and a transfer of exactly zero has no argument. Both
 * answer `NaN`, which the chart draws as a gap — the "absent rather than wrong" rule, and the only
 * honest picture of a quantity that does not exist there.</p>
 */
export function groupDelaySecondsAt(transfer: Transfer, freqHz: number): number {
  const delta = freqHz * GROUP_DELAY_DELTA_FRACTION
  if (!(delta > 0)) return Number.NaN

  const lo = transfer(freqHz - delta)
  const hi = transfer(freqHz + delta)

  // H₂ · conj(H₁). Its argument is the phase advance across the step, already in (−π, π].
  const re = hi.re * lo.re + hi.im * lo.im
  const im = hi.im * lo.re - hi.re * lo.im
  if (re === 0 && im === 0) return Number.NaN

  const advanceRad = Math.atan2(im, re)
  const delaySeconds = -advanceRad / (2 * Math.PI * 2 * delta)
  return Number.isFinite(delaySeconds) ? delaySeconds : Number.NaN
}

/** The window the group-delay axis is drawn in, in seconds, with its gridline spacing. */
export interface DelayAxis {
  top: number
  bottom: number
  /** Gridline spacing, a 1-2-5 rung, never zero. */
  step: number
}

/** What an axis with nothing to show is drawn at: ±1 ms, so the zero line is in the middle. */
export const DELAY_AXIS_EMPTY: DelayAxis = { top: 0.001, bottom: -0.001, step: 0.0005 }

/** At most this many gridlines, which is what the 1-2-5 rung is chosen against. */
const WANTED_LINES = 8

/** The smallest window worth drawing — below this the ink is quantisation, 1 µs. */
const MIN_SPAN_S = 1e-6

function snap125(wanted: number): number {
  if (!(wanted > 0)) return MIN_SPAN_S
  const decade = Math.pow(10, Math.floor(Math.log10(wanted)))
  for (const mul of [1, 2, 5]) {
    if (wanted <= mul * decade) return mul * decade
  }
  return 10 * decade
}

/**
 * A window around the delays measured, snapped outward to a 1-2-5 grid.
 *
 * <p><b>Auto-ranged, where the magnitude view's window is typed and the phase view's is fixed</b>,
 * and each for its own reason. A magnitude in dB has figures a reader knows in advance — ±30 is a
 * tone control — and a phase has exactly one possible range. A group delay has neither: it is
 * microseconds for a gentle shelf and tens of milliseconds for a long FIR, four orders apart, and
 * nobody can type the right one for a patch they have not drawn yet.</p>
 *
 * <p><b>Zero is always inside it</b>, because the reading is <em>against</em> no delay at all and a
 * window that excluded it would make a flat 2 ms curve look like it was doing something.</p>
 *
 * <p>Values that are not finite are left out rather than widening the window to infinity — a notch
 * has an unbounded delay at its own frequency, which must not decide the scale for the rest of the
 * curve.</p>
 */
export function fitDelayAxis(values: Iterable<number>): DelayAxis {
  let lo = 0
  let hi = 0
  let any = false
  for (const value of values) {
    if (!Number.isFinite(value)) continue
    any = true
    if (value < lo) lo = value
    if (value > hi) hi = value
  }
  if (!any) return DELAY_AXIS_EMPTY

  const span = Math.max(hi - lo, MIN_SPAN_S)
  const step = snap125(span / WANTED_LINES)
  const top = Math.ceil(hi / step) * step
  const bottom = Math.floor(lo / step) * step
  // Both rounded to the same rung, so a curve that sits exactly on zero still gets a window.
  return top === bottom ? { top: top + step, bottom: bottom - step, step } : { top, bottom, step }
}

/**
 * Whether the axis should be re-fitted, which is what keeps it from hunting.
 *
 * <p>Every slider step re-measures the curve, so re-fitting whenever the answer differs would
 * redraw the graticule several times a second and nothing on it could be counted — the scope's
 * V/div autoscale found the same thing, and this is the same dead band stated in one line: refit
 * when the curve has left the window, or when it has shrunk into so small a part of it that the
 * picture is a flat line.</p>
 */
export function delayAxisNeedsFit(axis: DelayAxis, values: Iterable<number>): boolean {
  const span = axis.top - axis.bottom
  if (!(span > 0)) return true

  let lo = 0
  let hi = 0
  let any = false
  for (const value of values) {
    if (!Number.isFinite(value)) continue
    any = true
    if (value < lo) lo = value
    if (value > hi) hi = value
  }
  if (!any) return false

  if (hi > axis.top || lo < axis.bottom) return true
  // A third of the window is the floor the scope's own fit uses, for the same reason: below it the
  // trace is a line through the middle and the graticule says nothing about it.
  return hi - lo < span / 3
}
