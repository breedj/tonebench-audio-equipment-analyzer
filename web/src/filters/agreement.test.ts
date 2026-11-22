import { describe, expect, it } from 'vitest'
import fixture from './agreement.fixture.json'
import { MAGNITUDE_FLOOR_DB, responseAt, sectionsFor, type FilterBlock, type FilterKind } from './biquad'
import { chainSections, type FilterBlockState } from './chain'

/**
 * The other half of the agreement test.
 *
 * <p><b>`biquad.ts` is a second implementation of `Tonebench.Dsp`'s own arithmetic, and this is
 * what makes that honest.</b> The curve beside the sliders has to redraw on every step, which a
 * round trip per step cannot do, so the design lives twice — the same trade the chirp formula makes
 * three times over, and `manual/sim/filters.ts` once. In every one of those cases the duplication
 * is only safe because something pins the copies together: here the fixture is written by
 * `Tonebench.Dsp.Tests.FilterAgreementFixtureTests` from the C# that is actually applied, and this
 * asserts the browser's answers against it.</p>
 *
 * <p><b>The failure this prevents is silent.</b> A preview that has drifted a little from the
 * filter looks exactly like a preview that is right, and a reader believes it — which is worse than
 * showing no curve at all. So the tolerance is 1e-9 dB rather than something forgiving: these are
 * the same formulas evaluated in the same order, and anything beyond double rounding is a real
 * difference.</p>
 *
 * <p>If this fails, run the .NET tests first: the C# side rewrites the fixture when its own
 * arithmetic has changed, and the diff says what moved.</p>
 */

interface FixtureBlock {
  kind: string
  frequencyHz: number
  q: number
  gainDb: number
  order: number
  bypassed: boolean
}

interface FixtureCase {
  name: string
  sampleRateHz: number
  chainBypassed: boolean
  blocks: FixtureBlock[]
  points: { freqHz: number; magnitudeDb: number; phaseDeg: number }[]
}

const cases = fixture.cases as FixtureCase[]

function toBlock(block: FixtureBlock, id: number): FilterBlockState {
  return {
    id,
    kind: block.kind as FilterKind,
    frequencyHz: block.frequencyHz,
    q: block.q,
    gainDb: block.gainDb,
    order: block.order,
    bypassed: block.bypassed,
  }
}

describe('the filter agreement fixture', () => {
  it('covers every kind, both rates, and the cases the two sides could disagree about', () => {
    // The fixture is generated, so what is worth asserting here is that it has not been quietly
    // emptied or narrowed — a passing agreement test over two trivial cases says nothing.
    expect(cases.length).toBeGreaterThanOrEqual(20)
    expect(new Set(cases.map((c) => c.sampleRateHz))).toEqual(new Set([48000, 192000]))
    const kinds = new Set(cases.flatMap((c) => c.blocks.map((b) => b.kind)))
    expect(kinds).toEqual(new Set(['lowpass', 'highpass', 'peaking', 'notch']))
    const orders = new Set(cases.flatMap((c) => c.blocks.map((b) => b.order)))
    // Both sides of the Butterworth ladder's own fault line: cosine and sine agree at even orders.
    expect([...orders].some((o) => o % 2 === 1)).toBe(true)
    expect([...orders].some((o) => o % 2 === 0)).toBe(true)
    expect(cases.some((c) => c.chainBypassed)).toBe(true)
    expect(cases.some((c) => c.blocks.some((b) => b.bypassed))).toBe(true)
    expect(cases.some((c) => c.blocks.length === 0)).toBe(true)
  })

  it.each(cases.map((c) => [`${c.name} at ${c.sampleRateHz} S/s`, c] as const))(
    'draws %s exactly as the analyzer applies it',
    (_name, testCase) => {
      const blocks = testCase.blocks.map(toBlock)
      const sections = chainSections(blocks, testCase.sampleRateHz, testCase.chainBypassed)
      for (const point of testCase.points) {
        const got = responseAt(sections, point.freqHz, testCase.sampleRateHz)
        expect(got.magnitudeDb).toBeCloseTo(point.magnitudeDb, 9)
        // Phase is meaningless where there is no signal left to have one; the fixture avoids a
        // notch's own centre for that reason, and this is the backstop for anything else that
        // reaches the floor.
        if (point.magnitudeDb > MAGNITUDE_FLOOR_DB + 1) {
          expect(got.phaseDeg).toBeCloseTo(point.phaseDeg, 9)
        }
      }
    },
  )

  it('agrees block by block as well as chain by chain', () => {
    // The chain cases above would pass with a `sectionsFor` that was wrong about one kind and right
    // about the product -- which cannot happen, but costs one loop to rule out, and this is the
    // function the editor calls to draw a single block on its own.
    for (const testCase of cases) {
      if (testCase.chainBypassed) continue
      for (const block of testCase.blocks) {
        const single: FilterBlock = {
          kind: block.kind as FilterKind,
          frequencyHz: block.frequencyHz,
          q: block.q,
          gainDb: block.gainDb,
          order: block.order,
        }
        const fromBlock = sectionsFor(single, testCase.sampleRateHz)
        const fromChain = chainSections([toBlock({ ...block, bypassed: false }, 1)], testCase.sampleRateHz)
        expect(fromBlock).toEqual(fromChain)
      }
    }
  })
})
