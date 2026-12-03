import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { impedanceLocus } from './locus'
import { impedanceTestTrace } from './testTrace'

describe('impedanceLocus', () => {
  // R = |Z| cos(phi), X = |Z| sin(phi): a purely resistive column sits on the X = 0 line, an
  // inductive one above it and a capacitive one below. The sign is the whole content of the view --
  // "above the line is inductive, below is capacitive" is printed beside the plot.
  it('puts resistance across and reactance up, with the sign of the phase', () => {
    const trace = impedanceTestTrace([100, 200, 300], [8, 10, 10], [0, 90, -90])
    const locus = impedanceLocus(trace, 0, 1e6)

    expect(locus).toHaveLength(3)
    expect(locus[0].resistanceOhms).toBeCloseTo(8, 9)
    expect(locus[0].reactanceOhms).toBeCloseTo(0, 9)
    expect(locus[1].reactanceOhms).toBeCloseTo(10, 9)
    expect(locus[2].reactanceOhms).toBeCloseTo(-10, 9)
  })

  // The midpoint of the column's min and max, not the max. The max carries the aggregation bias of
  // a maximum over several bins, and on a closed locus that is applied radially: a resonance circle
  // grows a ragged edge rather than a radius.
  it('reads the column midpoint rather than its maximum', () => {
    const trace = impedanceTestTrace([100], [8], [0])
    // A column spanning 6 to 10 ohms, which a stepped sweep's equal min/max never produces.
    trace.magnitudeMinDbOhms = [20 * Math.log10(6)]
    trace.magnitudeMaxDbOhms = [20 * Math.log10(10)]

    expect(impedanceLocus(trace, 0, 1e6)[0].resistanceOhms).toBeCloseTo(8, 9)
  })

  // The same stretch the Bode view is showing, so the two read one after the other agree about what
  // was measured. Inclusive at both ends.
  it('keeps only the columns inside the frequency window', () => {
    const trace = impedanceTestTrace([10, 100, 1000, 10000], [8, 8, 8, 8])

    expect(impedanceLocus(trace, 100, 1000).map((p) => p.freqHz)).toEqual([100, 1000])
    expect(impedanceLocus(trace, 0, 1e6)).toHaveLength(4)
    expect(impedanceLocus(trace, 2e4, 3e4)).toEqual([])
  })

  // "No curve" is the ordinary state of a chart nobody has run yet, and of a history item that
  // stored only a calibration standard -- not an error.
  it('answers an empty locus for no trace at all', () => {
    expect(impedanceLocus(null, 0, 1e6)).toEqual([])
    expect(impedanceLocus(undefined, 0, 1e6)).toEqual([])
  })
})

/**
 * The wiring audit, which is the half a unit test cannot reach — and the half that was the bug.
 *
 * <p>`ImpedancePlaneChart` had no `overlays` prop at all, while the Bode view next door had always
 * taken one. So a history item ticked on drew on the Bode chart and vanished the moment the Chart
 * dropdown was set to the complex plane: an empty pair of ±1 Ω axes under "No impedance measured
 * yet. Press Run." Reported 2026-12-03 with a Jamo 504 curve selected. The report had it too, its
 * locus chapter passing no overlays where its Bode chapter passed them.</p>
 *
 * <p>A text audit because nothing in a `.vue` is mountable under this suite's node environment —
 * the same way `supportedSpans.test.ts` audits the span dropdowns — and it checks **both ends**:
 * the chart declaring the prop, and each caller handing it the list. Either one alone leaves the
 * curves off the plot.</p>
 */
describe('both impedance charts are given the stored curves', () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

  it('the plane chart declares an overlays prop and draws from it', () => {
    const chart = read('../components/ImpedancePlaneChart.vue')

    expect(chart).toMatch(/\boverlays: OverlayEntry\[\]/)
    expect(chart, 'the plot has to fit every curve on it, not just the live one').toMatch(
      /impedanceOverlays\(props\.overlays\)/,
    )
  })

  it('App.vue hands both charts the same list', () => {
    const app = read('../App.vue')

    // The binding appears once per chart on the impedance screen: the Bode view and the plane view.
    const bindings = app.match(/:overlays="visibleImpedanceOverlays"/g) ?? []
    expect(bindings.length).toBeGreaterThanOrEqual(2)

    // And specifically on the plane chart's own element, so a count that happened to be right for
    // another reason cannot pass this.
    const element = app.match(/<ImpedancePlaneChart[\s\S]*?\/>/)?.[0] ?? ''
    expect(element).not.toBe('')
    expect(element).toMatch(/:overlays="visibleImpedanceOverlays"/)
  })

  it('the report draws the locus chapter with them too', () => {
    const render = read('../report/render.ts')
    const call = render.match(/ImpedancePlaneChart,[\s\S]*?\n {8}\)/)?.[0] ?? ''

    expect(call).not.toBe('')
    expect(call, 'a report of a measurement with history ticked drew its locus without them').toMatch(
      /overlays: overlayEntries/,
    )
  })
})
