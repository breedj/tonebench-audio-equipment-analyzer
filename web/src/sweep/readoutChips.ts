import type { ThdMethodName, ThdSweepPoint } from '../api/client'
import { sinadDb, sweepTraceLabel, sweepTraceValue, type SweepTraceFamily } from './points'
import { formatDistortion, type SweepUnit } from './readings'
import { formatSweepX, sweepXValue, type SweepXAxis } from './xAxis'
import type { SweepTraceColorKey } from './traceColors'
import { formatGainDeviation } from './linearity'

/**
 * The sweep chart toolbar's readout chips (HANDOVER.md §3.5: "THD / THD+N / SINAD" on the toolbar):
 * the headline figures at the selected point — the point being measured while a sweep runs, the one
 * under the cursor or pinned once it has finished, exactly what the Live sweep table reads.
 *
 * <p>Pure, so it is testable. The figures go through the readings table's own formatters, so a chip
 * and the table's cell for the same point and unit are the same string. THD+N and SINAD exist on the
 * THD family only, an IMD point carrying no THD+N. A channel tag is added only when both channels
 * have a point, a mono sweep's chips otherwise reading "L THD" with nothing to contrast.</p>
 */
export interface SweepReadoutChip {
  key: string
  /** THD, nTHD, IMD, THD+N or SINAD — the trace's own name. */
  label: string
  /** 'L' or 'R' when both channels are read, else null. */
  channel: 'L' | 'R' | null
  value: string
  /** Where on the x axis the point sits, "@ 1.91 V". */
  at: string
  /** Which trace colour the label is drawn in. */
  color: SweepTraceColorKey
}

export function sweepReadoutChips(
  left: ThdSweepPoint | null,
  right: ThdSweepPoint | null,
  method: ThdMethodName,
  family: SweepTraceFamily,
  unit: SweepUnit,
  xAxis: SweepXAxis,
  /** The point's gain deviation (sweep/linearity.ts), which needs its run's reference -- read on the linearity axis only. */
  gainDeviationDb?: (point: ThdSweepPoint) => number,
): SweepReadoutChip[] {
  const both = left !== null && right !== null
  const chips: SweepReadoutChip[] = []
  for (const [point, tag] of [
    [left, 'L'],
    [right, 'R'],
  ] as const) {
    if (!point) continue
    const channel = both ? tag : null
    const at = `@ ${formatSweepX(sweepXValue(point, xAxis), xAxis)}`
    chips.push({
      key: `${tag}-thd`,
      label: sweepTraceLabel('thd', method, family),
      channel,
      value: formatDistortion(sweepTraceValue(point, 'thd', method), unit, point.gainDb),
      at,
      color: 'thd',
    })
    if (family === 'imd') continue
    chips.push({
      key: `${tag}-thdn`,
      label: 'THD+N',
      channel,
      value: formatDistortion(point.thdNPercent, unit, point.gainDb),
      at,
      color: 'thdn',
    })
    // On the linearity axis the figure being read is the gain's, so it leads.
    if (unit === 'linearity' && gainDeviationDb) {
      // After THD and before THD+N, both already pushed for this channel.
      chips.splice(chips.length - 1, 0, {
        key: `${tag}-linearity`,
        label: 'Gain dev.',
        channel,
        value: formatGainDeviation(gainDeviationDb(point)),
        at,
        color: 'linearity',
      })
    }
    const sinad = sinadDb(point.thdNPercent)
    chips.push({
      key: `${tag}-sinad`,
      label: 'SINAD',
      channel,
      value: Number.isFinite(sinad) ? `${sinad.toFixed(1)} dB` : '—',
      at,
      color: 'sinad',
    })
  }
  return chips
}
