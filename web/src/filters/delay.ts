/**
 * A pure delay, for the editor's live response curve.
 *
 * <p><b>A second implementation of <code>DelayStage</code>, and only safe because the agreement
 * fixture pins it.</b> The same arrangement <code>biquad.ts</code> and <code>fir.ts</code> are in,
 * and for the same reason: the curve has to redraw on every slider step, which a round trip per
 * step cannot do. <code>FilterAgreementFixtureTests</code> writes
 * <code>agreement.fixture.json</code> from the C# and <code>agreement.test.ts</code> asserts these
 * answers against it, at both rates and across all three of the branches below — which is what
 * makes writing the realisation twice honest rather than merely duplicated.</p>
 *
 * <p><b>This evaluates what the stage really applies, not the ideal <code>e^{-jωτ}</code></b>, and
 * that is the whole reason it is this long. A delay of a whole number of samples is exact; one
 * carrying a fraction goes through a 32-tap windowed-sinc kernel, which droops a little near
 * Nyquist; and one shorter than the kernel's own half-length is <em>rounded</em> to whole samples,
 * because a centred interpolator has nowhere to sit below that. Drawing the ideal instead would
 * make the chart disagree with the filter in exactly the two places a reader is most likely to
 * look — at the top of the band and at the very short end.</p>
 */

/** How many samples either side the kernel reaches. `FractionalDelay.Taps`. */
export const DELAY_TAPS = 16

/** Below this, in samples, a fraction is not worth interpolating for. `FractionalDelay.NegligibleShift`. */
export const NEGLIGIBLE_FRACTION = 0.001

/** The longest delay the analyzer will realise. `DelayStage.MaxDelaySeconds`. */
export const MAX_DELAY_SECONDS = 0.1

/** sinc(x)·sinc(x/Taps) — a sinc tapered to nothing at the kernel's own ends. */
function lanczos(x: number): number {
  const a = Math.abs(x)
  if (a >= DELAY_TAPS) return 0
  if (a < 1e-12) return 1

  const pix = Math.PI * x
  return (DELAY_TAPS * Math.sin(pix) * Math.sin(pix / DELAY_TAPS)) / (pix * pix)
}

/**
 * The interpolating kernel for a fractional part, whose own delay is `DELAY_TAPS - 1 + fraction`
 * samples. `FractionalDelay.Kernel`.
 *
 * <p>Normalised, which is what holds a constant stretch of signal at its own level — the weights
 * sum to 1 only in the limit. A fraction at either end of its range answers the single tap
 * <code>[1]</code>, the same rule a position landing exactly on a sample follows.</p>
 */
export function delayKernel(fraction: number): number[] {
  if (
    !Number.isFinite(fraction) ||
    Math.abs(fraction) < NEGLIGIBLE_FRACTION ||
    Math.abs(1 - fraction) < NEGLIGIBLE_FRACTION
  ) {
    return [1]
  }

  const kernel: number[] = []
  const centre = DELAY_TAPS - 1 + fraction
  let sum = 0
  for (let k = 0; k < DELAY_TAPS * 2; k++) {
    const w = lanczos(k - centre)
    kernel.push(w)
    sum += w
  }

  if (sum === 0) return [1]
  return kernel.map((w) => w / sum)
}

/**
 * What a delay of this length comes to: the ring's whole samples, the kernel, and the delay the
 * two together really apply. `DelayStage.Resolve`.
 */
export function resolveDelay(
  delaySeconds: number,
  sampleRateHz: number,
): { ringSamples: number; kernel: number[]; realisedSeconds: number } {
  if (!Number.isFinite(delaySeconds) || delaySeconds <= 0 || !(sampleRateHz > 0)) {
    return { ringSamples: 0, kernel: [1], realisedSeconds: 0 }
  }

  const samples = Math.min(delaySeconds, MAX_DELAY_SECONDS) * sampleRateHz

  // Below the kernel's own half-length there is nowhere to centre it, so the delay is whole
  // samples. Rounded rather than floored: half a sample either way beats always being early.
  if (samples < DELAY_TAPS) {
    const rounded = Math.round(samples)
    return { ringSamples: rounded, kernel: [1], realisedSeconds: rounded / sampleRateHz }
  }

  const whole = Math.floor(samples)
  const fraction = samples - whole
  const kernel = delayKernel(fraction)

  // The kernel answers a single tap at either end of its range, and at the TOP end that tap is one
  // sample later than `whole` -- so the two have to move together or 20.9999 samples would be
  // realised as 20.
  if (kernel.length === 1) {
    const rounded = Math.round(samples)
    return { ringSamples: rounded, kernel, realisedSeconds: rounded / sampleRateHz }
  }

  return {
    ringSamples: whole - DELAY_TAPS + 1,
    kernel,
    realisedSeconds: (whole + fraction) / sampleRateHz,
  }
}

/** The delay this length really comes to at this rate — what the card prints beside the slider. */
export function realisedDelaySeconds(delaySeconds: number, sampleRateHz: number): number {
  return resolveDelay(delaySeconds, sampleRateHz).realisedSeconds
}

/**
 * The realised response at one frequency: the ring's own `e^{-jωr}` times the kernel's 32-term sum.
 *
 * <p>`DelayStage.TransferAt`. Closed form rather than an evaluation of a kernel as long as the
 * delay, which is what lets the chart draw a 100 ms delay at 32 terms a column instead of
 * nineteen thousand.</p>
 */
export function delayTransferAt(
  delaySeconds: number,
  freqHz: number,
  sampleRateHz: number,
): { re: number; im: number } {
  const { ringSamples, kernel } = resolveDelay(delaySeconds, sampleRateHz)
  const w = (2 * Math.PI * freqHz) / sampleRateHz

  let kr = 0
  let ki = 0
  for (let k = 0; k < kernel.length; k++) {
    const angle = w * k
    kr += kernel[k] * Math.cos(angle)
    ki -= kernel[k] * Math.sin(angle)
  }

  const rr = Math.cos(w * ringSamples)
  const ri = -Math.sin(w * ringSamples)
  return { re: rr * kr - ri * ki, im: rr * ki + ri * kr }
}
