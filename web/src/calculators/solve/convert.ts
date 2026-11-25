/**
 * Hub conversion: N units around one canonical quantity, where filling in any <em>one</em> fills in
 * the others.
 *
 * <p>The level converter is the case it was written for — Vrms, mV, dBV, dBu, dBm, dBFS are six
 * spellings of one amplitude — and the same shape serves ratio↔dB↔%, THD %↔dBc,
 * sensitivity↔efficiency, mic sensitivity and AWG↔mm².</p>
 *
 * <p><b>Why a hub and not a web.</b> Six units pairwise is thirty conversions; through a canonical
 * quantity it is twelve functions, and the only thing that can be inconsistent is a unit against the
 * canonical rather than a unit against each of its five neighbours. `convert.test.ts` then audits
 * every unit's own round trip and every pair's agreement in one loop, which is the whole "the mV box
 * and the dBV box disagree" class of fault.</p>
 *
 * <p><b>`ctx` is what keeps dBm, dBu and dBFS honest.</b> dBm means nothing without a reference
 * impedance and dBFS nothing without a full-scale level, and both are <em>fields of the
 * calculator</em> rather than hidden constants: these calculators are standalone, so a reference
 * cannot quietly come from the analyzer's current range.</p>
 *
 * <p><b>The source value passes through untouched.</b> Every other unit is rounded to its own
 * significant figures so the box shows a figure somebody could type back — `generatorLevel.ts`'s
 * rule, and the reason 501.2 mV and −5.9998 dBV survive each other. Rounding the source too would
 * move what the reader just typed out from under them.</p>
 */
import { roundToPrecision } from '../spec'

export interface ConvertUnit<C = Record<string, never>> {
  id: string
  /** As the box's caption writes it — 'dBV', 'mV', 'dB re 1 V/Pa'. */
  label: string
  /** Null where this unit has no canonical form for that value (0 V has no dBV). */
  toCanonical(value: number, ctx: C): number | null
  /** Null where the canonical quantity cannot be written in this unit. */
  fromCanonical(canonical: number, ctx: C): number | null
  /** Significant figures the box shows. Four, unless the unit wants otherwise. */
  precision?: number
}

const DEFAULT_PRECISION = 4

/**
 * Every unit's value, given one of them.
 *
 * <p>An unknown `from`, or a value with no canonical form, gives every unit `null` — absent rather
 * than a guess. The source unit always carries back exactly what went in.</p>
 */
export function convertAll<C>(
  units: readonly ConvertUnit<C>[],
  from: string,
  value: number,
  ctx: C,
): Record<string, number | null> {
  const out: Record<string, number | null> = {}
  for (const unit of units) out[unit.id] = null

  const source = units.find((unit) => unit.id === from)
  if (!source || !Number.isFinite(value)) return out

  const canonical = source.toCanonical(value, ctx)
  if (canonical === null || !Number.isFinite(canonical)) return out

  for (const unit of units) {
    if (unit.id === from) {
      out[unit.id] = value
      continue
    }
    const written = unit.fromCanonical(canonical, ctx)
    out[unit.id] =
      written === null || !Number.isFinite(written)
        ? null
        : roundToPrecision(written, unit.precision ?? DEFAULT_PRECISION)
  }

  return out
}
