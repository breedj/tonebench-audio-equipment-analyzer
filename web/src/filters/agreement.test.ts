import { describe, expect, it } from 'vitest'
import fixture from './agreement.fixture.json'
import { MAGNITUDE_FLOOR_DB, type FilterKind } from './biquad'
import { rememberKernel } from './convolution'
import {
  blockResponder,
  patchResponder,
  TERMINAL,
  wiresForCascade,
  type FilterWire,
  type PatchNode,
} from './graph'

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
  /** Read by the graphic equaliser and null for every other kind. */
  equaliser: { gainsDb: number[]; startHz: number; bandsPerOctave: number } | null
  /** Read by the FIR and null for every other kind. */
  response: { points: { freqHz: number; gainDb: number }[]; taps: number } | null
  /**
   * Read by the loaded impulse response and null for every other kind.
   *
   * <p>The one fixture entry carrying coefficients rather than settings: its taps come from a file
   * on the bench, so there is no design for this side to repeat — what is pinned is that both
   * sides turn one set of taps into the same complex response.</p>
   */
  convolution: {
    path: string
    channel: 'Left' | 'Right' | 'Mix'
    maxTaps: number
    normalise: boolean
    taps: number[]
  } | null
  /** Read by the level and false for every other kind. */
  invert: boolean
  /** Read by the delay and zero for every other kind. Seconds. */
  delaySeconds: number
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
    ...(block.equaliser ? { equaliser: block.equaliser } : {}),
    ...(block.response ? { response: block.response } : {}),
    ...(block.convolution
      ? {
          convolution: {
            path: block.convolution.path,
            channel: block.convolution.channel,
            maxTaps: block.convolution.maxTaps,
            normalise: block.convolution.normalise,
          },
        }
      : {}),
    // Unconditional, because both are scalars on the block like q and order rather than shapes --
    // and because the C# record serialises them for every block, so this mirrors what a stored
    // chain really carries.
    invert: block.invert,
    delaySeconds: block.delaySeconds,
  }
}

/**
 * Puts the fixture's taps where the editor reads them from.
 *
 * <p>`blockTransfer` answers a convolution block from the kernel cache, because its taps come from
 * a file rather than from the block — so a fixture case has to seed that cache before it can be
 * evaluated. <b>Which is the honest test rather than a workaround</b>: it exercises the path the
 * app uses, and a client that read the taps from somewhere else would fail here.</p>
 *
 * <p>Seeded per rate, because the cache is keyed by rate: one set of taps at two rates is two
 * entries and two different filters, which is exactly what a loaded kernel is.</p>
 */
function seedKernels(testCase: FixtureCase): void {
  for (const block of testCase.blocks) {
    if (!block.convolution) continue
    const spec = {
      path: block.convolution.path,
      channel: block.convolution.channel,
      maxTaps: block.convolution.maxTaps,
      normalise: block.convolution.normalise,
    }
    rememberKernel(spec, testCase.sampleRateHz, {
      path: spec.path,
      taps: block.convolution.taps,
      sampleRateHz: testCase.sampleRateHz,
      sourceRateHz: testCase.sampleRateHz,
      sourceFrames: block.convolution.taps.length,
      truncated: false,
      fadedTaps: 0,
      normalisationDb: 0,
      peakTapIndex: 0,
    })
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
    expect(kinds).toEqual(
      new Set([
        'lowpass',
        'highpass',
        'peaking',
        'notch',
        'graphiceq',
        'response',
        'convolution',
        'gain',
        'delay',
      ]),
    )
    // The delay is a second implementation of the interpolating kernel, and its three branches are
    // what a copy could get wrong one at a time: a whole number of samples (no kernel at all), a
    // fraction, and a delay too short to centre a kernel in. One case covers the last two by being
    // evaluated at both rates, which is what makes the two rates worth having here.
    const delayCases = cases.filter((c) => c.blocks.some((b) => b.delaySeconds > 0))
    expect(delayCases.length).toBeGreaterThanOrEqual(6)
    expect(delayCases.some((c) => c.edges !== null)).toBe(true)
    // An inverter's whole effect is a phase of 180 degrees, so a client that read Invert as a
    // negative level would agree about every magnitude in the fixture and fail only on the phase.
    expect(cases.some((c) => c.blocks.some((b) => b.invert))).toBe(true)
    // The FIR is a whole second design the browser has to reproduce, so it is covered at more than
    // one kernel length and in a patch that sums as well as in a chain.
    const firCases = cases.filter((c) => c.blocks.some((b) => b.response))
    expect(new Set(firCases.map((c) => c.blocks.find((b) => b.response)!.response!.taps)).size)
      .toBeGreaterThanOrEqual(3)
    expect(firCases.some((c) => c.edges !== null)).toBe(true)
    expect(firCases.some((c) => c.blocks.length > 1)).toBe(true)
    // The loaded impulse response is the one kind whose taps the fixture carries rather than
    // describes, so what has to be covered is that there ARE taps and that one appears beside
    // another block -- where its transfer is a factor of a product rather than the whole answer.
    // An ASYMMETRIC kernel is the load-bearing part: a symmetric one has linear phase, so the
    // shortcut the designed FIR is evaluated with would give the right answer here too and the
    // case would pass against a client that used it.
    const irCases = cases.filter((c) => c.blocks.some((b) => b.convolution))
    expect(irCases.length).toBeGreaterThanOrEqual(2)
    for (const c of irCases) {
      const taps = c.blocks.find((b) => b.convolution)!.convolution!.taps
      expect(taps.length).toBeGreaterThan(8)
      const symmetric = taps.every(
        (v, i) => Math.abs(v - taps[taps.length - 1 - i]) < 1e-12,
      )
      expect(symmetric).toBe(false)
    }
    expect(irCases.some((c) => c.blocks.length > 1)).toBe(true)
    // And the equaliser at both spacings, which is where its derived Q and band table live.
    const eqCases = cases.filter((c) => c.blocks.some((b) => b.equaliser))
    expect(new Set(eqCases.map((c) => c.blocks.find((b) => b.equaliser)!.equaliser!.bandsPerOctave)))
      .toEqual(new Set([1, 3]))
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
      seedKernels(testCase)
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
    // The cases above would pass with a design that was wrong about one kind and right about the
    // whole -- which cannot happen, but costs one loop to rule out, and a single block on its own
    // is what the teal curve beside the patch is.
    //
    // Through `blockResponder` rather than through `sectionsFor`: a FIR has no sections at all, so
    // a comparison against those would be comparing the patch's real answer with a flat line, and
    // would pass only because a FIR's passband happens to be near 0 dB.
    for (const testCase of cases) {
      if (testCase.chainBypassed) continue
      for (const block of testCase.blocks) {
        // Through `toBlock` rather than a hand-written copy, which is the thing that went wrong
        // here: this test built its own block and the delay fields were added to one mapping and
        // not the other, so one side evaluated a delay and the other unity -- caught only by a
        // hundred-thousandth of a decibel of the kernel's droop, and it would have passed outright
        // for a delay of a whole number of samples. One mapping cannot disagree with itself.
        seedKernels(testCase)
        const alone = toBlock({ ...block, bypassed: false }, 1)
        const onItsOwn = blockResponder(alone, testCase.sampleRateHz)
        const asAPatchOfOne = patchResponder(
          [alone],
          wiresForCascade([alone]),
          testCase.sampleRateHz,
        ).responseAt

        for (const freq of [21.5, 464, 4640]) {
          expect(asAPatchOfOne(freq).magnitudeDb).toBeCloseTo(onItsOwn(freq).magnitudeDb, 9)
        }
      }
    }
  })
})
