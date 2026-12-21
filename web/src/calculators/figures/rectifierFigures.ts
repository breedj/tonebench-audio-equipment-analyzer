/**
 * What the rectifier figure writes beside its circuit (2026-12-21).
 *
 * <p>The circuit itself is three fixed pieces chosen in the template — a rectifier, a filter and
 * the load — so this module only decides which pieces and what figures go on them, taken from the
 * calculator's own outputs so the drawing cannot quote a different number from the boxes under it.</p>
 */
import { formatCalcValue } from '../spec'
import { figureOutput } from './figureBox'
import type { FigureProps } from './figureBox'

export interface RectifierFigure {
  /** 0 half wave, 1 full wave with centre tap, 2 bridge. */
  rectifier: number
  /** 0 resistive, 1 capacitor input, 2 choke input. */
  filter: number
  /** The guide has no figures for this pairing, so the filter and load are left undrawn. */
  missing: boolean
  secondary: string
  dc: string
  current: string
}

function volts(value: number | null): string {
  return value === null ? '' : `${formatCalcValue(value, 'fixed1')} V`
}

/**
 * Every figure comes from the outputs, which carry the secondary, the DC voltage and the DC current
 * whichever end was typed — the typed end is echoed back through them unchanged.
 */
export function rectifierFigure(props: FigureProps): RectifierFigure {
  const rectifier = props.values.rectifierIndex ?? 2
  const filter = props.values.filterIndex ?? 1
  const current = figureOutput(props.outputs, 'dcA')
  return {
    rectifier,
    filter,
    missing: rectifier === 0 && filter === 2,
    secondary: volts(figureOutput(props.outputs, 'secondaryV')),
    dc: volts(figureOutput(props.outputs, 'dcAvgV')),
    current: current === null ? '' : `${formatCalcValue(current, 'fixed1')} mA`,
  }
}
