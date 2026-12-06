// Pure, Vue-free resampling for overlaying a stored trace onto the live chart's frequency grid.
// uPlot draws one x array per plot (see SpectrumChart.vue), so a stored trace —
// its own FFT size, sample rate, possibly its own zoom state — has to be re-expressed on
// whichever x axis is currently on screen before it can share a series with the live data.

export interface Trace {
  freqHz: ArrayLike<number>
  value: ArrayLike<number>
}

/**
 * Resamples `source` onto `targetFreqHz` by linear interpolation in log-frequency — the natural
 * choice since the chart's x axis is itself log-frequency, so this is what draws as a straight
 * line between two known points on screen. `source.freqHz` must be sorted ascending (true of
 * both the live chart's decimated columns and a stored trace's bins).
 *
 * Points outside source's range clamp to the nearest edge value (flat extrapolation) rather than
 * projecting a slope, which would invent detail the trace never measured.
 */
export function resample(source: Trace, targetFreqHz: ArrayLike<number>): Float64Array {
  const n = source.freqHz.length
  const result = new Float64Array(targetFreqHz.length)
  if (n === 0) return result

  if (n === 1) {
    result.fill(source.value[0])
    return result
  }

  const logFreq = new Float64Array(n)
  for (let i = 0; i < n; i++) logFreq[i] = Math.log(Math.max(source.freqHz[i], Number.EPSILON))

  for (let t = 0; t < targetFreqHz.length; t++) {
    const targetLog = Math.log(Math.max(targetFreqHz[t], Number.EPSILON))

    if (targetLog <= logFreq[0]) {
      result[t] = source.value[0]
      continue
    }
    if (targetLog >= logFreq[n - 1]) {
      result[t] = source.value[n - 1]
      continue
    }

    // Binary search for the bracketing pair.
    let lo = 0
    let hi = n - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (logFreq[mid] <= targetLog) lo = mid
      else hi = mid
    }

    const span = logFreq[hi] - logFreq[lo]
    const frac = span > 0 ? (targetLog - logFreq[lo]) / span : 0
    result[t] = source.value[lo] + frac * (source.value[hi] - source.value[lo])
  }

  return result
}

/**
 * Re-expresses a stored *spectrum* on the chart's columns the way the live trace is drawn: each
 * target column takes the **maximum** of the source points that fall inside it, and only a column
 * holding no source point is interpolated (log-frequency, as `resample`).
 *
 * <p>`resample` alone is wrong for a spectrum, and that is how it was found: a harmonic is one bin
 * wide, and once a live capture supplies the grid that bin usually sits between two columns, so
 * interpolation reads the noise either side of it. An LTspice import's H2 at −20 dBV drew at
 * −85 dBV beside a live capture and correctly on its own, where its own columns were the grid. A
 * column is "a stretch of frequency", so its edges are the geometric midpoints to its neighbours —
 * the same max-per-column rule the server decimates the live trace by.</p>
 *
 * <p>Outside the source's own range the answer is `null`, a gap, never the edge value held flat:
 * a stored trace that stops at 35 kHz drew a straight line on to the end of a 100 kHz axis, a
 * level it never measured.</p>
 */
export function resampleColumnMax(source: Trace, targetFreqHz: ArrayLike<number>): (number | null)[] {
  const m = targetFreqHz.length
  const n = source.freqHz.length
  const result = new Array<number | null>(m).fill(null)
  if (m === 0 || n === 0) return result

  const srcLo = source.freqHz[0]
  const srcHi = source.freqHz[n - 1]

  // Column t spans geometric midpoint to geometric midpoint. The two end columns are given the
  // same half-width on their outer side as on their inner one, so a source reaching far past the
  // axis does not pile every point beyond it into the first or last column.
  const pos = (k: number) => Math.max(targetFreqHz[k], Number.EPSILON)
  const upperEdge = new Float64Array(m)
  for (let k = 0; k < m - 1; k++) upperEdge[k] = Math.sqrt(pos(k) * pos(k + 1))
  const lowerEdge = m > 1 ? pos(0) * Math.sqrt(pos(0) / pos(1)) : 0
  upperEdge[m - 1] = m > 1 ? pos(m - 1) * Math.sqrt(pos(m - 1) / pos(m - 2)) : Number.POSITIVE_INFINITY

  // Pass 1: fold every source point into the column it falls in. Both axes are ascending, so one walk.
  const hit = new Uint8Array(m)
  let t = 0
  for (let i = 0; i < n; i++) {
    const f = source.freqHz[i]
    if (f < lowerEdge) continue
    while (t < m - 1 && f > upperEdge[t]) t++
    if (f > upperEdge[m - 1]) break
    const v = source.value[i]
    if (!hit[t] || v > (result[t] as number)) result[t] = v
    hit[t] = 1
  }

  // Pass 2: a column with no source point of its own is interpolated, but only inside the source's range.
  const interpolated = resample(source, targetFreqHz)
  for (let k = 0; k < m; k++) {
    if (hit[k]) continue
    const f = targetFreqHz[k]
    result[k] = f >= srcLo && f <= srcHi ? interpolated[k] : null
  }

  return result
}
