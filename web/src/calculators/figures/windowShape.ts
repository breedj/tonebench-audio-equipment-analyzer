/**
 * What a window looks like, and what one bin of it gathers — the second implementation of
 * `Tonebench.Dsp/Window.cs`, for the pictures the FFT settings card draws.
 *
 * <p><b>Why a port rather than a table of paths.</b> The card's figure draws a window's main lobe
 * with a brick wall across it of the same area, and that claim is only true of the window actually
 * chosen: it drew a Hann lobe whatever the dropdown said, so picking Flat Top labelled the picture
 * "Flat Top" and put a 3.77-bin rectangle over a 1.5-bin curve. A shape per window cannot come from
 * a drawing, because the drawing is the thing being checked.</p>
 *
 * <p><b>And the port is checked against the figures it would otherwise duplicate.</b>
 * `WINDOW_ENBW`'s seven numbers are the analyzer's own, pinned on the C# side; here the ENBW is
 * <em>computed from the samples</em> and `windowShape.test.ts` asserts the two agree. So a wrong
 * coefficient fails rather than drawing a plausible curve, which is the standing arrangement for
 * everything this app implements twice — the chirp in three places, the biquads in two.</p>
 *
 * <p>Both figures come from the window's own samples rather than from a closed form per family: the
 * cosine sums have one (ENBW is `(a₀² + ½Σaₖ²)/a₀²`, and the lobe is a sum of Dirichlet kernels)
 * and the two Kaisers have neither, so one numerical route is one implementation instead of two
 * with a join to get wrong.</p>
 */

/** How a window is generated. Exactly `Window.cs`'s own two families, and its own coefficients. */
export type WindowRecipe =
  | { readonly cosine: readonly number[] }
  | { readonly kaiserAlpha: number }

/**
 * The length both figures are computed at.
 *
 * <p>A window's shape and its ENBW are properties of the window rather than of the record, so any
 * length gives the same answer to the precision drawn — 256 puts the computed ENBW within 1e-6 of
 * the analyzer's pinned figures, which `windowShape.test.ts` asserts, and keeps one lobe at a few
 * tens of thousands of multiply-adds.</p>
 */
export const SHAPE_LENGTH = 256

/**
 * Modified Bessel function of the first kind, order zero, by its own power series.
 *
 * <p>`Window.cs`'s, term for term and for its reasons: the Abramowitz & Stegun polynomial everyone
 * reaches for is good to about 2e-7 relative, which is coarse against a window whose point is a
 * −170 dB sidelobe floor. Each term is the one before it times `(x/2)²/k²`.</p>
 */
export function besselI0(x: number): number {
  const halfSquared = (x * x) / 4
  let term = 1
  let sum = 1
  for (let k = 1; k < 256; k += 1) {
    term *= halfSquared / (k * k)
    sum += term
    if (term < sum * 1e-17) break
  }
  return sum
}

/**
 * The window itself, periodic — `2n/N` rather than `2n/(N−1)`, as the analyzer builds it.
 *
 * <p>The alternating sign on the cosine sum is `FillCosineSum`'s: `a₀ − a₁cos + a₂cos2 − …`, which
 * is what puts the peak in the middle rather than at the ends.</p>
 */
export function windowSamples(recipe: WindowRecipe, length = SHAPE_LENGTH): Float64Array {
  const w = new Float64Array(length)

  if ('kaiserAlpha' in recipe) {
    const beta = Math.PI * recipe.kaiserAlpha
    const normalisation = besselI0(beta)
    for (let i = 0; i <= length / 2; i += 1) {
      const r = (2 * i) / length - 1
      // Clamped, as the C# is: r is exactly ±1 at the ends in exact arithmetic and a rounding
      // overshoot would hand Math.sqrt a negative.
      const shape = Math.sqrt(Math.max(0, 1 - r * r))
      const value = besselI0(beta * shape) / normalisation
      w[i] = value
      if (i > 0) w[length - i] = value
    }
    return w
  }

  const coefficients = recipe.cosine
  for (let i = 0; i < length; i += 1) {
    let sum = coefficients[0]
    let sign = -1
    for (let k = 1; k < coefficients.length; k += 1) {
      sum += sign * coefficients[k] * Math.cos((2 * Math.PI * k * i) / length)
      sign = -sign
    }
    w[i] = sum
  }
  return w
}

/**
 * How many bins' worth of noise one bin of this window gathers.
 *
 * <p>`N·Σw² / (Σw)²`, which is the definition rather than a family's closed form, so it is the same
 * line for a Kaiser as for a cosine sum.</p>
 */
export function windowEnbwBins(recipe: WindowRecipe, length = SHAPE_LENGTH): number {
  const w = windowSamples(recipe, length)
  let s1 = 0
  let s2 = 0
  for (const value of w) {
    s1 += value
    s2 += value * value
  }
  return (length * s2) / (s1 * s1)
}

/**
 * The window's response at an offset of `bins` from a tone's own bin, as a power, with the peak at
 * one.
 *
 * <p>The window's transform evaluated at a fractional bin — `Σ w[n]·e^{-j2πbn/N}` — so it is the
 * shape a tone really is spread into, and the one the equal-area rectangle is drawn across. Taken
 * as a power because that is what an ENBW is an integral of: the rectangle and the curve are then
 * areas of the same quantity, which is the whole claim the picture makes.</p>
 */
export function windowLobePower(recipe: WindowRecipe, bins: number, length = SHAPE_LENGTH): number {
  const w = windowSamples(recipe, length)

  let peak = 0
  for (const value of w) peak += value

  let real = 0
  let imaginary = 0
  const step = (-2 * Math.PI * bins) / length
  for (let n = 0; n < length; n += 1) {
    const angle = step * n
    real += w[n] * Math.cos(angle)
    imaginary += w[n] * Math.sin(angle)
  }

  const magnitude = Math.hypot(real, imaginary) / Math.abs(peak)
  return magnitude * magnitude
}

/**
 * The window's own shape, as a path across a box — the thumbnail each choice carries.
 *
 * <p>Time domain and not the lobe: all seven lobes are much the same at thumbnail size, where the
 * shapes are what the names mean. A rectangle is a block, a Hann is a bell, a Flat Top dips below
 * zero at its shoulders and is unmistakable.</p>
 *
 * <p>Scaled to the window's own extremes rather than to [0, 1], so Flat Top's negative shoulders
 * are drawn rather than clipped flat along the floor.</p>
 */
export function windowShapePath(
  recipe: WindowRecipe,
  box: { left: number; right: number; top: number; bottom: number },
  points = 48,
): string {
  const w = windowSamples(recipe, SHAPE_LENGTH)
  let lowest = Infinity
  let highest = -Infinity
  for (const value of w) {
    lowest = Math.min(lowest, value)
    highest = Math.max(highest, value)
  }
  const span = highest - lowest || 1

  const steps: string[] = []
  for (let index = 0; index < points; index += 1) {
    const fraction = index / (points - 1)
    const x = box.left + fraction * (box.right - box.left)
    const sample = w[Math.min(SHAPE_LENGTH - 1, Math.round(fraction * (SHAPE_LENGTH - 1)))]
    const y = box.bottom - ((sample - lowest) / span) * (box.bottom - box.top)
    steps.push(`${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
  }
  return steps.join(' ')
}
