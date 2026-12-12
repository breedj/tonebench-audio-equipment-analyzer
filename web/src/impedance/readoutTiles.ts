import type { ImpedanceTrace } from '../composables/useImpedance'
import { NOT_APPLICABLE, type MetricTile, type ReadoutBarScale } from '../metrics'
import { formatHz } from '../response/format'
import type { ReadoutCatalogue } from '../readouts/widgets'
import { componentLabel, componentReading, equivalentAt, impedanceReadings } from './readings'
import { formatOhms, formatReactiveComponent } from './equivalent'
import type { DutType } from './component'

/**
 * The impedance screen's Readouts (Joost, 2026-12-12): the chart card's Min, Median and Peak |Z|,
 * the curve at a frequency, and the component fit the Readings tab makes, as large tiles.
 *
 * <p><b>Every figure is one the screen already shows</b>, taken through the same function:
 * `impedanceReadings` for the chips, `equivalentAt` for the Readings tab's Equivalent circuit,
 * `componentReading` for its Component block — so a tile cannot quote a number the tab beside it
 * disagrees with. An impedance is the measurement's, not one input's, so there is no channel
 * choice.</p>
 *
 * <p>The "@ cursor" tiles read the frequency under the pointer while it is over the chart, and the
 * Readings tab's own <b>At frequency</b> otherwise — that box is this screen's pinned frequency
 * already, so it is the fallback rather than a second pin.</p>
 */
export const IMPEDANCE_READOUT_LABELS = [
  'Min |Z| Ω',
  'Min at Hz',
  'Median |Z| Ω',
  'Peak |Z| Ω',
  'Peak at Hz',
  'Cursor Hz',
  '|Z| @ cursor Ω',
  'Phase @ cursor °',
  'R @ cursor Ω',
  'X @ cursor Ω',
  'L or C @ cursor',
  'Coherence @ cursor',
  'fs Hz',
  'Re Ω',
  'Zmax Ω',
  'Qms',
  'Qes',
  'Qts',
  'Capacitance',
  'ESR Ω',
  'Inductance',
  'DCR Ω',
  'SRF Hz',
  'Inductor Q',
] as const

export type ImpedanceReadoutLabel = (typeof IMPEDANCE_READOUT_LABELS)[number]

/**
 * The component tiles: which Device under test fills each, and the Readings tab's row it is. SRF is
 * a row of both the capacitor and the inductor fit, so it names both.
 */
const COMPONENT_TILES: Partial<Record<ImpedanceReadoutLabel, { duts: readonly DutType[]; row: string }>> = {
  'fs Hz': { duts: ['Loudspeaker'], row: 'fs' },
  'Re Ω': { duts: ['Loudspeaker'], row: 'Re' },
  'Zmax Ω': { duts: ['Loudspeaker'], row: 'Zmax' },
  Qms: { duts: ['Loudspeaker'], row: 'Qms' },
  Qes: { duts: ['Loudspeaker'], row: 'Qes' },
  Qts: { duts: ['Loudspeaker'], row: 'Qts' },
  Capacitance: { duts: ['Capacitor'], row: 'C' },
  'ESR Ω': { duts: ['Capacitor'], row: 'ESR' },
  Inductance: { duts: ['Inductor'], row: 'L' },
  'DCR Ω': { duts: ['Inductor'], row: 'DCR' },
  'SRF Hz': { duts: ['Capacitor', 'Inductor'], row: 'SRF' },
  'Inductor Q': { duts: ['Inductor'], row: 'Q' },
}

export const IMPEDANCE_NOT_MEASURED_CAVEAT = 'nothing measured yet'

/** The caveat on a component tile whose Device under test is not the one set on the Readings tab. */
export function wrongDutCaveat(duts: readonly DutType[]): string {
  return `set Device under test to ${duts.map(componentLabel).join(' or ')} on the Readings tab`
}

export function impedanceReadoutTiles(
  trace: ImpedanceTrace | null,
  referenceOhms: number,
  generatorAmpDbv: number | null,
  cursorHz: number | null,
  dutType: DutType,
): MetricTile[] {
  const tiles = new Map<string, MetricTile>()
  const put = (tile: MetricTile) => tiles.set(tile.label, tile)

  if (trace && trace.freqHz.length > 0) {
    const r = impedanceReadings(trace, referenceOhms, generatorAmpDbv)
    if (r) {
      put({ label: 'Min |Z| Ω', value: formatOhms(r.min.ohms) })
      put({ label: 'Min at Hz', value: formatHz(r.min.freqHz) })
      put({ label: 'Median |Z| Ω', value: formatOhms(r.medianOhms) })
      put({ label: 'Peak |Z| Ω', value: formatOhms(r.peak.ohms) })
      put({ label: 'Peak at Hz', value: formatHz(r.peak.freqHz) })
    }

    const at = cursorHz !== null && Number.isFinite(cursorHz) ? equivalentAt(trace, cursorHz) : null
    if (at) {
      put({ label: 'Cursor Hz', value: formatHz(at.freqHz) })
      put({ label: '|Z| @ cursor Ω', value: formatOhms(at.ohms) })
      put({ label: 'Phase @ cursor °', value: Number.isFinite(at.phaseDeg) ? `${at.phaseDeg.toFixed(1)} °` : '—' })
      put({ label: 'R @ cursor Ω', value: formatOhms(at.equivalent.resistanceOhms) })
      put({ label: 'X @ cursor Ω', value: formatOhms(at.equivalent.reactanceOhms) })
      put({ label: 'L or C @ cursor', value: formatReactiveComponent(at.equivalent) })
      put({ label: 'Coherence @ cursor', value: Number.isFinite(at.coherence) ? at.coherence.toFixed(4) : '—' })
    }

    const fit = componentReading(trace, dutType)
    for (const [label, spec] of Object.entries(COMPONENT_TILES) as [ImpedanceReadoutLabel, { duts: readonly DutType[]; row: string }][]) {
      if (!spec.duts.includes(dutType)) {
        put({ label, value: NOT_APPLICABLE, caveat: wrongDutCaveat(spec.duts) })
        continue
      }
      const row = fit?.rows.find((r) => r.label === spec.row)
      if (!row) {
        // A fit the sweep cannot support has no rows and a note saying why: the tile says the same.
        put({ label, value: NOT_APPLICABLE, caveat: fit?.notes[0] ?? 'no fit on this curve' })
        continue
      }
      put({ label, value: row.value, ...(row.flagged ? { warning: 'below what this fixture can resolve — see the Readings tab' } : {}) })
    }
  }

  // Before anything is measured every tile says so, rather than showing a blank grid.
  for (const label of IMPEDANCE_READOUT_LABELS) if (!tiles.has(label)) put({ label, value: NOT_APPLICABLE, caveat: IMPEDANCE_NOT_MEASURED_CAVEAT })
  return IMPEDANCE_READOUT_LABELS.map((label) => tiles.get(label)!)
}

/** What the impedance screen's Readouts tab offers: this list, no bars (an ohm has no level axis) and no input choice. */
export const IMPEDANCE_READOUT_CATALOGUE: ReadoutCatalogue = {
  labels: IMPEDANCE_READOUT_LABELS,
  barScale: (): ReadoutBarScale | null => null,
  channels: false,
}
