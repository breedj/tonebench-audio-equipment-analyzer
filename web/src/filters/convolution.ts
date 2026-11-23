/**
 * A loaded impulse response, client side: the spec a block carries, the taps fetched for it, and
 * the response those taps come to.
 *
 * <p><b>The one block kind whose coefficients the editor cannot work out for itself.</b> Every
 * other kind is arithmetic — a cookbook section, a band of them, a kernel designed from points —
 * so the editor designs it twice and the agreement fixture pins the two. This one is a `.wav` on
 * the analyzer's machine, which the browser cannot read.</p>
 *
 * <p><b>So the taps are fetched and then evaluated here, exactly as if they had been designed
 * here.</b> That keeps the rule the fixture states — the client's curve <i>is</i> the server's,
 * rather than an interpolation of a response it was handed — and it is affordable for the reason
 * the other kinds' live redraw is not in question: this kind has no slider. Its four settings are
 * a file, a channel, a tap limit and a switch, every one of them a commit rather than a drag, so a
 * fetch and a re-evaluation happen when one is changed and never while anything is moving.</p>
 */
import { ref } from 'vue'
import type { ConvolutionSpec } from './biquad'

/** Mirrors `ConvolutionSettings`. */
export const MIN_MAX_TAPS = 16
export const MAX_MAX_TAPS = 8192
export const DEFAULT_MAX_TAPS = 2048

/** Inside the bounds, with an unstated limit read as the default rather than as zero. */
export function resolveMaxTaps(maxTaps: number): number {
  return Math.min(Math.max(Math.round(maxTaps) || DEFAULT_MAX_TAPS, MIN_MAX_TAPS), MAX_MAX_TAPS)
}

/** What the server said about the file it read — every figure the card shows. */
export interface LoadedKernel {
  path: string
  taps: number[]
  sampleRateHz: number
  sourceRateHz: number
  sourceFrames: number
  truncated: boolean
  fadedTaps: number
  normalisationDb: number
  peakTapIndex: number
}

/**
 * What identifies one load, so a cache can be keyed on it.
 *
 * <p>The rate is in it because the kernel is resampled: the same file at 48 and 192 kS/s are two
 * different kernels, and a curve drawn from the wrong one is a filter the analyzer is not running.
 * `normalise` is in it because it scales the taps.</p>
 */
export function kernelKey(spec: ConvolutionSpec, sampleRateHz: number): string {
  return [
    spec.path,
    spec.channel,
    resolveMaxTaps(spec.maxTaps),
    spec.normalise ? 1 : 0,
    sampleRateHz,
  ].join('|')
}

/**
 * Kernels already fetched, by `kernelKey`.
 *
 * <p>Module level, so switching measurement and back does not refetch, and <b>bounded</b>, because
 * each entry is up to 8192 doubles: a session that tries a folder of cabinet responses would
 * otherwise keep every one of them. A failure is cached too — as the message — or a chain holding
 * a file that has gone would ask for it again on every redraw.</p>
 */
const CACHE_LIMIT = 12
const cache = new Map<string, LoadedKernel | string>()

/** What is in hand for this spec: the kernel, a message where loading failed, or undefined. */
export function cachedKernel(
  spec: ConvolutionSpec | undefined,
  sampleRateHz: number,
): LoadedKernel | string | undefined {
  if (!spec?.path) return undefined
  return cache.get(kernelKey(spec, sampleRateHz))
}

/** For tests, and for a bench that wants a file re-read. */
export function clearKernelCache(): void {
  cache.clear()
  kernelVersion.value++
}

/**
 * Bumped whenever a kernel lands, so a curve computed from the cache redraws.
 *
 * <p><b>The cache is a plain Map and has to be</b> — it is read inside `blockTransfer`, which is
 * called per frequency per redraw and must not register a reactive dependency per tap. So the
 * reactivity is one counter the curve reads instead: a fetch that lands is the only thing that
 * changes what the cache answers, and every reader of this kind's response needs to hear about
 * exactly that.</p>
 */
export const kernelVersion = ref(0)

/** Puts a kernel or a failure in the cache, evicting the oldest entry past the limit. */
export function rememberKernel(
  spec: ConvolutionSpec,
  sampleRateHz: number,
  result: LoadedKernel | string,
): void {
  const key = kernelKey(spec, sampleRateHz)
  cache.delete(key)
  cache.set(key, result)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next()
    if (oldest.done) break
    cache.delete(oldest.value)
  }

  kernelVersion.value++
}

/**
 * The kernel's transfer function at a frequency: the plain sum, over every tap.
 *
 * <p><b>Not the symmetric shortcut `fir.ts` uses</b>, and that is the whole difference between the
 * two convolved kinds: a designed linear-phase kernel is symmetric, so half of it answers for all
 * of it, while a <i>measured</i> response has whatever phase was measured. Assuming symmetry here
 * would report a filter with linear phase that the analyzer does not have.</p>
 */
export function kernelTransferAt(
  taps: readonly number[],
  freqHz: number,
  sampleRateHz: number,
): { re: number; im: number } {
  const w = (2 * Math.PI * freqHz) / sampleRateHz
  let re = 0
  let im = 0
  for (let n = 0; n < taps.length; n++) {
    const angle = w * n
    re += taps[n] * Math.cos(angle)
    im -= taps[n] * Math.sin(angle)
  }

  return { re, im }
}

/** How long the kernel is, in milliseconds at the rate it was loaded for. */
export function kernelLengthMs(kernel: LoadedKernel): number {
  return kernel.sampleRateHz > 0 ? (kernel.taps.length / kernel.sampleRateHz) * 1000 : 0
}

/**
 * How long the largest tap sits into the kernel, in milliseconds.
 *
 * <p>Worth showing because a measured response usually begins with whatever delay the measurement
 * had in it, and that silence spends taps from the limit — see the loader, which deliberately does
 * not trim it. A response whose peak sits well into the kernel is one to trim in an editor.</p>
 */
export function kernelOnsetMs(kernel: LoadedKernel): number {
  return kernel.sampleRateHz > 0 ? (kernel.peakTapIndex / kernel.sampleRateHz) * 1000 : 0
}

/** `cabinet.wav` from a path of any shape, for a card that is 280 px wide. */
export function kernelFileName(path: string | undefined): string | null {
  if (!path) return null
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  const name = cut >= 0 ? path.slice(cut + 1) : path
  return name.length > 0 ? name : null
}
