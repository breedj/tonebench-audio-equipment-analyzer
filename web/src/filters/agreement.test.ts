import { describe, expect, it } from 'vitest'
import fixture from './agreement.fixture.json'
import { MAGNITUDE_FLOOR_DB, responseAt, sectionsFor, type FilterBlock, type FilterKind } from './biquad'
import { patchResponder, TERMINAL, wiresForCascade, type FilterWire, type PatchNode } from './graph'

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
 * <p><b>Every case goes through the patch responder, cascades included</b>, and that is on purpose:
 * it is the one path the canvas uses, and a stored chain with no wiring is converted to a line
 * before it is drawn. So the cascade cases assert the <em>conversion</em> as well as the arithmetic
 * — a line of nodes has to come to exactly what the C# cascade of the same blocks does, which is
 * the whole compatibility claim for a measurement stored before the canvas existed.</p>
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
  /** Null for a cascade in block order; present — empty included — for a wired patch. */
  edges: { from: number; to: number }[] | null
  points: { freqHz: number; magnitudeDb: number; phaseDeg: number }[]
}

const cases = fixture.cases as FixtureCase[]

function toBlock(block: FixtureBlock, id: number): PatchNode {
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

/**
 * The fixture's wires, which name their ends by index, in the ids this test gave the blocks.
 *
 * <p>Index plus one, because a node id of 0 would be indistinguishable from nothing in the editor's
 * own bookkeeping and ids there start at 1. The same mapping `useFilterChains` makes in the other
 * direction when a patch is sent.</p>
 */
function toWire(edge: { from: number; to: number }): FilterWire {
  return {
    from: edge.from < 0 ? TERMINAL : edge.from + 1,
    to: edge.to < 0 ? TERMINAL : edge.to + 1,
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

    // And the wired half. A sum, a dry path, an orphan and a patch with nothing wired are the
    // four an implementation that read the block list rather than the wires would fail; a line
    // wired against its list order is here to pin the opposite, that a non-trivial topological
    // order changes nothing, since a cascade's response is a product.
    const wired = cases.filter((c) => c.edges !== null)
    expect(wired.length).toBeGreaterThanOrEqual(8)
    expect(wired.some((c) => c.edges!.filter((e) => e.to < 0).length > 1)).toBe(true)
    expect(wired.some((c) => c.edges!.some((e) => e.from < 0 && e.to < 0))).toBe(true)
    expect(wired.some((c) => c.edges!.length === 0)).toBe(true)
  })

  it.each(cases.map((c) => [`${c.name} at ${c.sampleRateHz} S/s`, c] as const))(
    'draws %s exactly as the analyzer applies it',
    (_name, testCase) => {
      const blocks = testCase.blocks.map((block, i) => toBlock(block, i + 1))
      const wires = testCase.edges === null ? wiresForCascade(blocks) : testCase.edges.map(toWire)
      const respond = patchResponder(
        blocks,
        wires,
        testCase.sampleRateHz,
        testCase.chainBypassed,
      ).responseAt

      for (const point of testCase.points) {
        const got = respond(point.freqHz)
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

  it('agrees block by block as well as patch by patch', () => {
    // The cases above would pass with a `sectionsFor` that was wrong about one kind and right about
    // the whole -- which cannot happen, but costs one loop to rule out, and a single block on its
    // own is what the teal curve beside the patch is.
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
        const alone = toBlock({ ...block, bypassed: false }, 1)
        const sections = sectionsFor(single, testCase.sampleRateHz)
        const asAPatchOfOne = patchResponder(
          [alone],
          wiresForCascade([alone]),
          testCase.sampleRateHz,
        ).responseAt

        for (const freq of [21.5, 464, 4640]) {
          const alone2 = responseAt(sections, freq, testCase.sampleRateHz)
          expect(asAPatchOfOne(freq).magnitudeDb).toBeCloseTo(alone2.magnitudeDb, 9)
        }
      }
    }
  })
})
