import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { convertAll, type ConvertUnit } from './convert'
import { AMPLITUDE_UNITS, LEVEL_UNITS, RATIO_UNITS, SINE_CREST, THD_UNITS, type LevelContext } from '../levels'
import { MIC_SENSITIVITY_UNITS } from '../workshop'

/**
 * Every hub-conversion set in the feature, with a context and a spread of values to drive it over.
 *
 * <p>The audits below are generic over this list, so a set added to it is checked for nothing more
 * than being added — and the text audit at the end is what stops a set being added and <em>not</em>
 * put here, which is the only way one goes unchecked.</p>
 */
interface CheckedSet<C> {
  name: string
  units: readonly ConvertUnit<C>[]
  ctx: C
  /** Values in the set's own canonical quantity, spanning the range a bench works over. */
  canonicalSamples: readonly number[]
}

const LEVEL_CTX: LevelContext = { refOhms: 600, fullScaleDbv: 18 }

const CHECKED: CheckedSet<never>[] = [
  {
    name: 'LEVEL_UNITS',
    units: LEVEL_UNITS,
    ctx: LEVEL_CTX,
    // 10 µV to 100 V — the analyzer's own noise floor up to a speaker tap.
    canonicalSamples: [1e-5, 1e-4, 1e-3, 0.01, 0.1, 0.775, 1, 7.07, 100],
  },
  {
    name: 'AMPLITUDE_UNITS',
    units: AMPLITUDE_UNITS,
    ctx: { crest: SINE_CREST },
    canonicalSamples: [1e-4, 1e-3, 0.01, 0.1, 1, 7.07, 100],
  },
  {
    name: 'RATIO_UNITS',
    units: RATIO_UNITS,
    ctx: { factor: 20 },
    // A ratio runs from a part in ten thousand to ten thousand times, both ways.
    canonicalSamples: [1e-4, 0.01, 0.5, 1, 2, 100, 1e4],
  },
  {
    name: 'THD_UNITS',
    units: THD_UNITS,
    ctx: {},
    // 0.00001 % on a clean loopback up to 50 % on something badly clipped.
    canonicalSamples: [1e-7, 1e-6, 1e-4, 1e-3, 0.01, 0.1, 0.5],
  },
  {
    name: 'MIC_SENSITIVITY_UNITS',
    units: MIC_SENSITIVITY_UNITS,
    ctx: {},
    // Volts per pascal: a measurement microphone is 0.012, a ribbon a tenth of that.
    canonicalSamples: [1e-4, 1e-3, 0.012, 0.05, 1],
  },
] as unknown as CheckedSet<never>[]

describe.each(CHECKED)('$name', ({ units, ctx, canonicalSamples }) => {
  it('round-trips every unit through the canonical quantity', () => {
    for (const unit of units) {
      for (const canonical of canonicalSamples) {
        const written = unit.fromCanonical(canonical, ctx)
        if (written === null) continue
        const back = unit.toCanonical(written, ctx)
        expect(back, `${unit.id} at ${canonical}`).not.toBeNull()
        // Relative, because the quantity spans seven decades: an absolute tolerance that passes at
        // 100 V would pass anything at 10 µV.
        expect(back! / canonical, `${unit.id} at ${canonical}`).toBeCloseTo(1, 6)
      }
    }
  })

  /**
   * The audit that matters: converting from any unit must give the same answer as converting from
   * any other. That is the whole "the mV box and the dBV box disagree" class of fault, and no
   * per-pair test is written for it.
   */
  it('agrees with itself whichever unit it is driven from', () => {
    for (const canonical of canonicalSamples) {
      const byUnit = units
        .map((unit) => ({ unit, value: unit.fromCanonical(canonical, ctx) }))
        .filter((entry): entry is { unit: ConvertUnit<never>; value: number } => entry.value !== null)

      expect(byUnit.length).toBeGreaterThan(1)
      const reference = convertAll(units, byUnit[0].unit.id, byUnit[0].value, ctx)

      for (const { unit, value } of byUnit.slice(1)) {
        const from = convertAll(units, unit.id, value, ctx)
        for (const other of units) {
          const a = reference[other.id]
          const b = from[other.id]
          const where = `${canonical} via ${unit.id} -> ${other.id}`
          if (a === null || b === null) {
            // Either both units can write it or neither does — one of them answering is a unit
            // whose domain disagrees with its neighbours'.
            expect(a === null && b === null, where).toBe(true)
            continue
          }
          // Four significant figures is what the boxes show, so agreement is to about that.
          expect(Math.abs(b - a) <= Math.max(1e-9, Math.abs(a) * 1e-3), `${where}: ${a} vs ${b}`).toBe(true)
        }
      }
    }
  })

  it('hands the source value straight back, unrounded', () => {
    for (const unit of units) {
      const typed = 0.123456789
      const canonical = unit.toCanonical(typed, ctx)
      if (canonical === null) continue
      expect(convertAll(units, unit.id, typed, ctx)[unit.id], unit.id).toBe(typed)
    }
  })

  it('rounds every other unit to a figure somebody could type back', () => {
    for (const unit of units) {
      const out = convertAll(units, unit.id, 1, ctx)
      for (const other of units) {
        if (other.id === unit.id) continue
        const value = out[other.id]
        if (value === null) continue
        expect(value, `${unit.id} -> ${other.id}`).toBe(Number(value.toPrecision(other.precision ?? 4)))
      }
    }
  })
})

describe('convertAll', () => {
  it('answers nothing at all for a unit it does not know', () => {
    const out = convertAll(LEVEL_UNITS, 'furlongs', 1, LEVEL_CTX)
    expect(Object.values(out).every((value) => value === null)).toBe(true)
    // Every unit is still named, so the form has a row for each rather than a hole.
    expect(Object.keys(out).sort()).toEqual(LEVEL_UNITS.map((u) => u.id).sort())
  })

  it('answers nothing for a blank box', () => {
    const out = convertAll(LEVEL_UNITS, 'vrms', Number.NaN, LEVEL_CTX)
    expect(Object.values(out).every((value) => value === null)).toBe(true)
  })

  it('answers nothing where the source value has no canonical form', () => {
    // Zero volts is minus infinity on every decibel scale, so there is nothing to convert.
    const out = convertAll(LEVEL_UNITS, 'vrms', 0, LEVEL_CTX)
    expect(out.dbv).toBeNull()
    expect(out.dbu).toBeNull()
  })
})

/**
 * The audit that keeps `CHECKED` honest. A unit set exported and not listed above is a set nothing
 * round-trips, and the only sign of it would be a box that quietly disagrees with the box beside it.
 */
describe('the list of checked sets', () => {
  it('names every unit set the feature exports', () => {
    const root = resolve(import.meta.dirname, '..')
    const exported: string[] = []
    for (const file of readdirSync(root)) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue
      const source = readFileSync(resolve(root, file), 'utf8')
      for (const match of source.matchAll(/export const ([A-Z][A-Z0-9_]*_UNITS)\b/g)) {
        exported.push(match[1])
      }
    }

    expect(exported.length).toBeGreaterThan(0)
    expect(exported.sort()).toEqual(CHECKED.map((entry) => entry.name).sort())
  })
})
