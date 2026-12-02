/**
 * The linear-phase FIR: the same design `Tonebench.Dsp`'s `FirDesign` does, and the same response
 * its `FirStage` answers.
 *
 * <p><b>A third implementation, pinned by the same fixture as the second.</b> `biquad.ts` already
 * duplicates the section design because the editor's curve has to redraw on every slider step and
 * a round trip per step cannot do that; a FIR block is the same requirement with more arithmetic
 * behind it. `FilterAgreementFixtureTests` writes the C# answers and `agreement.test.ts` asserts
 * these against them, which is the only thing that makes either copy honest — a preview that has
 * drifted from the filter is worse than no preview, because a reader believes it.</p>
 *
 * <p><b>No FFT here, and none needed.</b> The design inverts a <em>real, symmetric</em> spectrum,
 * which is a cosine sum: `g[n] = (1/L)(M[0] + 2 Σ M[k] cos(2πkn/L) + M[L/2] cos(πn))`. And only the
 * `taps` values around index 0 are wanted, which by that sum's own symmetry is half of them. At the
 * default length that is some thirty thousand multiply-adds — a fraction of a millisecond, and the
 * reason a breakpoint can be dragged with the curve following.</p>
 */

/** One point of a wanted response. Mirrors `ResponsePoint`. */
export interface ResponsePoint {
  freqHz: number
  gainDb: number
}

/** A wanted response and the kernel length to build from it. Mirrors `ResponseFilterSettings`. */
export interface ResponseSpec {
  points: ResponsePoint[]
  taps: number
}

/** The shortest and longest kernels offered. Mirrors `FirDesign`. */
export const MIN_TAPS = 15
export const MAX_TAPS = 4095
export const DEFAULT_TAPS = 255

/** Odd, and inside the bounds — an even-length symmetric kernel delays by half a sample. */
export function resolveTaps(taps: number): number {
  const clamped = Math.min(Math.max(Math.round(taps) || DEFAULT_TAPS, MIN_TAPS), MAX_TAPS)
  return clamped % 2 === 0 ? clamped + 1 : clamped
}

/**
 * The wanted level at a frequency: linear in dB against log frequency, holding the nearest point
 * outside the span.
 *
 * <p>Holding rather than extrapolating, because a specification says nothing about what it does not
 * mention and a slope continued to DC is a claim nobody made.</p>
 */
export function gainDbAt(points: readonly ResponsePoint[], freqHz: number): number {
  if (points.length === 0) return 0
  if (points.length === 1 || freqHz <= points[0].freqHz) return points[0].gainDb
  if (freqHz >= points[points.length - 1].freqHz) return points[points.length - 1].gainDb

  for (let i = 1; i < points.length; i++) {
    if (freqHz > points[i].freqHz) continue
    const low = points[i - 1]
    const high = points[i]
    if (!(low.freqHz > 0) || !(high.freqHz > low.freqHz)) return high.gainDb
    const t = Math.log(freqHz / low.freqHz) / Math.log(high.freqHz / low.freqHz)
    return low.gainDb + t * (high.gainDb - low.gainDb)
  }

  return points[points.length - 1].gainDb
}

function transformSize(wanted: number): number {
  let size = 64
  while (size < wanted) size *= 2
  return size
}

/**
 * The kernel: symmetric, so it delays every frequency by `(taps − 1) / 2` samples and by nothing
 * else.
 *
 * <p>Frequency sampling on a grid twice the kernel's length, then the middle `taps` of the
 * zero-phase impulse response, then a <b>symmetric</b> Hann. Symmetric rather than the periodic
 * window the analysis path uses: a periodic window of odd length is not symmetric, and a kernel
 * that is not symmetric is not linear phase.</p>
 */
export function designLinearPhase(
  points: readonly ResponsePoint[],
  taps: number,
  sampleRateHz: number,
): Float64Array {
  const n = resolveTaps(taps)
  const centre = (n - 1) / 2
  const kernel = new Float64Array(n)

  if (points.length === 0 || !(sampleRateHz > 0)) {
    kernel[centre] = 1
    return kernel
  }

  const grid = transformSize(2 * n)
  const half = grid / 2
  const binHz = sampleRateHz / grid

  // The wanted magnitude, one value per bin up to Nyquist. DC takes the lowest point's level: a log
  // interpolation has nothing to say at zero, and holding the nearest point is what this does
  // everywhere else outside the span.
  const magnitude = new Float64Array(half + 1)
  for (let k = 0; k <= half; k++) {
    const freqHz = k === 0 ? points[0].freqHz : k * binHz
    magnitude[k] = Math.pow(10, gainDbAt(points, freqHz) / 20)
  }

  // Only the half of the impulse response at and after index 0 is computed: the spectrum is real,
  // so what comes out is symmetric about 0 and the other half is the mirror of this one.
  const impulse = new Float64Array(centre + 1)
  for (let i = 0; i <= centre; i++) {
    let sum = magnitude[0]
    for (let k = 1; k < half; k++) sum += 2 * magnitude[k] * Math.cos((2 * Math.PI * k * i) / grid)
    sum += magnitude[half] * Math.cos(Math.PI * i)
    impulse[i] = sum / grid
  }

  for (let m = 0; m < n; m++) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * m) / (n - 1)))
    kernel[m] = impulse[Math.abs(m - centre)] * hann
  }

  return kernel
}

/**
 * A symmetric kernel's response at one frequency, as a complex number.
 *
 * <p>`H(f) = e^{-jωc} · (h[c] + 2 Σ h[c+d] cos(ωd))`, which is exact for a symmetric kernel and
 * half the arithmetic of the general sum — the bracket being real is the whole of what "linear
 * phase" means. The chart asks for this at a few hundred columns on every slider step, so the half
 * is worth having.</p>
 */
export function symmetricTransferAt(
  kernel: Float64Array,
  freqHz: number,
  sampleRateHz: number,
): { re: number; im: number } {
  const n = kernel.length
  if (n === 0) return { re: 1, im: 0 }

  const centre = (n - 1) / 2
  const w = (2 * Math.PI * freqHz) / sampleRateHz

  let real = kernel[centre]
  for (let d = 1; d <= centre; d++) real += 2 * kernel[centre + d] * Math.cos(w * d)

  const phase = -w * centre
  return { re: real * Math.cos(phase), im: real * Math.sin(phase) }
}

/**
 * Kernels already designed, per spec object and rate.
 *
 * <p><b>Keyed on the spec's identity, which is safe because the store never mutates one</b>: every
 * edit to a drawn response emits a new `ResponseSpec` (`FilterResponseBody`'s `{ ...props.response,
 * points }`), and a block whose response did not change keeps the very object it had. So a new
 * object is the only way a response can change, and a stale kernel is unreachable — the entry for
 * the old object simply stops being asked for, and the `WeakMap` lets it go with it.</p>
 *
 * <p><b>What it buys.</b> A design is up to 4095 taps, each a cosine sum over a 4096-bin grid, and
 * the dialog builds four responders per redraw — the patch's and the selected block's, each as a
 * curve and as a transfer — on every slider step of <i>any</i> block. Until 2026-12-02 every one of
 * them redesigned every response block in the patch, so a drag on a low-pass's corner beside a long
 * response block redesigned that block's kernel four times a step for nothing.</p>
 */
const kernelCache = new WeakMap<ResponseSpec, Map<number, Float64Array>>()

/**
 * The kernel this block comes to, or null where it is not a response filter.
 *
 * <p>The array is shared between every caller asking for the same spec at the same rate, so it must
 * be read and never written — which is all `symmetricTransferAt` does.</p>
 */
export function kernelFor(
  spec: ResponseSpec | undefined,
  sampleRateHz: number,
): Float64Array | null {
  if (!spec || spec.points.length === 0) return null

  let byRate = kernelCache.get(spec)
  if (!byRate) {
    byRate = new Map()
    kernelCache.set(spec, byRate)
  }

  let kernel = byRate.get(sampleRateHz)
  if (!kernel) {
    kernel = designLinearPhase(spec.points, spec.taps, sampleRateHz)
    byRate.set(sampleRateHz, kernel)
  }
  return kernel
}

/** How long this kernel is in milliseconds, and how much of that is its own delay. */
export function kernelDelayMs(taps: number, sampleRateHz: number): number {
  return ((resolveTaps(taps) - 1) / 2 / sampleRateHz) * 1000
}
