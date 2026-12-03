/**
 * One impedance curve as a locus in the complex plane: resistance across, reactance up.
 *
 * Its own module because `ImpedancePlaneChart` now draws several of these at once — the live
 * measurement and every history item ticked on — and the chart's fit, its nearest-point readout and
 * its painter all have to read exactly the same points. Nothing in a `.vue` is testable under the
 * node environment vitest runs in, and this is the arithmetic that decides where every curve on
 * that plot sits.
 */

import type { ImpedanceTrace } from '../composables/useImpedance'
import { dbOhmsToOhms } from './equivalent'

export interface PlanePoint {
  freqHz: number
  resistanceOhms: number
  reactanceOhms: number
}

/**
 * The locus of one trace, over the frequency window the Bode view is showing.
 *
 * <p><b>The column midpoint rather than the max</b>, which is the one judgement here: a stored
 * column carries a min and a max over the bins it covers, and the max carries the aggregation bias
 * of a maximum. On a Bode plot that is a level offset and reads as a slightly loud curve; on a
 * closed locus it is a *lumpy outline*, because the bias is applied radially and a resonance circle
 * grows a ragged edge rather than a radius.</p>
 *
 * <p><b>The window is applied here rather than by clipping the drawn path</b>, so the fit, the
 * hover search and the painter all agree about which points exist — and so the plane view shows
 * exactly the stretch the Bode view does, the two being read one after the other.</p>
 *
 * <p>A null trace is an empty locus rather than an error: "this measurement has no impedance curve"
 * is the ordinary state of a chart nobody has run yet, and of a history item that stored only a
 * calibration standard.</p>
 */
export function impedanceLocus(
  trace: ImpedanceTrace | null | undefined,
  fromHz: number,
  toHz: number,
): PlanePoint[] {
  if (!trace) return []

  const out: PlanePoint[] = []
  for (let i = 0; i < trace.freqHz.length; i++) {
    const freqHz = trace.freqHz[i]
    if (freqHz < fromHz || freqHz > toHz) continue

    const ohms =
      0.5 * (dbOhmsToOhms(trace.magnitudeMinDbOhms[i]) + dbOhmsToOhms(trace.magnitudeMaxDbOhms[i]))
    const radians = (trace.phaseDeg[i] * Math.PI) / 180

    out.push({
      freqHz,
      resistanceOhms: ohms * Math.cos(radians),
      reactanceOhms: ohms * Math.sin(radians),
    })
  }

  return out
}
