import type { PotTrackingBinJson } from '../api/client'

/**
 * The bins further apart than this along the attenuation axis are drawn as two separate stretches
 * of band rather than one joined across the gap: a pot turned quickly leaves a bin or two empty
 * between readings, which is not a gap worth showing, where a stretch it was never turned through
 * is.
 */
export const POT_BAND_GAP_DB = 3

export interface PotTrackingSeries {
  /** Every bin centre any curve has, ascending -- uPlot's x array. */
  x: number[]
  /** The live curve's mean error at each x, null where it has no bin. */
  live: (number | null)[]
  /** Each stored run's mean error at each x, in the order given. */
  stored: (number | null)[][]
  /** The live bins in runs of neighbours, ascending, for the band. */
  runs: PotTrackingBinJson[][]
}

/** A bin centre as a key: rounded to a micro-dB, so 0.5 dB steps reached by different arithmetic meet. */
const key = (db: number) => Math.round(db * 1e6)

/**
 * The chart's data: one x array that is the union of every curve's bin centres, and each curve's
 * mean error laid on it. A curve with no bin at an x is null there -- the chart joins across those
 * (`spanGaps`), since a curve's own bins are all it has and the union only exists so several curves
 * can share one axis.
 */
export function potTrackingSeries(live: readonly PotTrackingBinJson[], stored: readonly (readonly PotTrackingBinJson[])[]): PotTrackingSeries {
  const xs = new Map<number, number>()
  for (const b of live) xs.set(key(b.attenuationDb), b.attenuationDb)
  for (const bins of stored) for (const b of bins) xs.set(key(b.attenuationDb), b.attenuationDb)
  const x = [...xs.values()].sort((a, b) => a - b)

  const lay = (bins: readonly PotTrackingBinJson[]) => {
    const byKey = new Map(bins.map((b) => [key(b.attenuationDb), b.meanErrorDb]))
    return x.map((v) => byKey.get(key(v)) ?? null)
  }

  const ascending = [...live].sort((a, b) => a.attenuationDb - b.attenuationDb)
  const runs: PotTrackingBinJson[][] = []
  for (const b of ascending) {
    const run = runs.at(-1)
    const last = run?.at(-1)
    if (run && last && b.attenuationDb - last.attenuationDb <= POT_BAND_GAP_DB + 1e-9) run.push(b)
    else runs.push([b])
  }

  return { x, live: lay(live), stored: stored.map(lay), runs }
}
