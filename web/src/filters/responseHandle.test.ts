import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { clampFrequency, FILTER_KINDS, maxFrequencyHz, snapSignificant, stepFrequency } from './chain'

const component = (name: string) =>
  readFileSync(resolve(__dirname, `../components/${name}.vue`), 'utf8')

const CHART = component('FilterResponseChart')
const CARD = component('FilterBlockCard')
const DIALOG = component('FilterChainDialog')

/**
 * The corner you can drag along the curve, and the line that says you can.
 *
 * <p>Both live in `.vue` files, so this is a text audit — the idiom every wiring check here uses.
 * The arithmetic it leans on (`snapSignificant`, `clampFrequency`) is tested where it lives; what
 * cannot be tested there is whether the chart asks for it.</p>
 */
describe('dragging a corner along the curve', () => {
  it('snaps to a figure that can be typed back, and stops where the rate does', () => {
    // The same pair the slider applies. A drag that landed on 1437.2 Hz would put a number in the
    // box that nobody could reproduce -- Autoset's own rule, and `snapSignificant`'s reason.
    expect(CHART).toContain('snapSignificant(wanted)')
    expect(CHART).toContain('props.maxFrequencyHz ?? HI_HZ')
    expect(DIALOG).toContain('maxFrequencyHz(props.sampleRateHz)')

    // And the figures those produce, so this test says what the clamp is worth: at 192 kS/s the
    // ceiling is 86.4 kHz, which is what the chart's shaded band is labelled with.
    expect(maxFrequencyHz(192_000)).toBeCloseTo(86_400, 6)
    expect(clampFrequency(200_000, 192_000)).toBeCloseTo(86_400, 6)
    expect(clampFrequency(1, 192_000)).toBe(10)
    expect(snapSignificant(1437.2)).toBe(1440)
  })

  it('is offered only for a kind that has a corner to move', () => {
    // Otherwise the handle sits on a block with no frequency at all -- a level, a delay, a graphic
    // equaliser -- and a drag would write a field nothing reads. `hasFrequency` is the same flag
    // the card reads to decide whether to draw a Frequency slider: two answers to one question is
    // how those come apart.
    expect(DIALOG).toContain('kindSpec(selected.value.kind).hasFrequency')

    const withCorner = FILTER_KINDS.filter((spec) => spec.hasFrequency).map((spec) => spec.kind)
    const without = FILTER_KINDS.filter((spec) => !spec.hasFrequency).map((spec) => spec.kind)
    expect(withCorner).toEqual(['lowpass', 'highpass', 'peaking', 'notch'])
    expect(without).toEqual(['graphiceq', 'response', 'convolution', 'gain', 'delay'])
  })

  it('sits on the selected block’s own curve, not on the chain’s', () => {
    // A handle on the chain would be at a height that block is not responsible for, which on a
    // patch of several blocks is a different number entirely.
    expect(CHART).toContain('valueAt(freqHz, props.solo, props.soloTransfer ?? null)')
  })

  it('emits once per rendering frame, and where the drag ended on release', () => {
    // Every emit rebuilds the patch's responder and redraws three curves; a pointer reports several
    // moves per frame, every one a pipeline the screen never showed. Each move emitted until
    // 2026-12-02.
    const move = CHART.slice(CHART.indexOf('function onCornerMove('))
    const moveBody = move.slice(0, move.indexOf('\n}\n'))
    expect(moveBody).toContain('requestAnimationFrame(emitPendingCorner)')
    expect(moveBody).not.toContain("emit('update:soloFrequencyHz'")

    const up = CHART.slice(CHART.indexOf('function onCornerUp('))
    expect(up.slice(0, up.indexOf('\n}\n'))).toContain('emitPendingCorner()')
  })

  it('is not drawn on the group-delay view, where its own x means nothing to drag by', () => {
    expect(CHART).toMatch(/if \(freqHz === null \|\| !props\.solo \|\| delayView\.value\) return null/)
  })

  it('says so on the selected card, and only there', () => {
    expect(CARD).toContain('drag the dot in the graph too')
    expect(CARD).toContain('v-if="props.selected && spec.hasFrequency"')
  })
})

describe('stepping a corner from the keyboard', () => {
  it('moves a twelfth of an octave per step, onto a figure that can be typed back', () => {
    expect(stepFrequency(1000, 1, 86_400)).toBe(1060)
    expect(stepFrequency(1000, -1, 86_400)).toBe(944)
    // Page Up is twelve steps, an octave.
    expect(stepFrequency(1000, 12, 86_400)).toBe(2000)
    expect(stepFrequency(1000, -12, 86_400)).toBe(500)
  })

  it('always moves, even where a twelfth rounds back onto the figure it started from', () => {
    for (const start of [10, 10.6, 99.9, 1000, 4440, 19_900]) {
      expect(stepFrequency(start, 1, 86_400)).toBeGreaterThan(start)
      expect(stepFrequency(start, -1, 86_400)).toBeLessThanOrEqual(start)
    }
  })

  it('stops at 10 Hz and at the ceiling rather than going past', () => {
    expect(stepFrequency(10, -1, 86_400)).toBe(10)
    expect(stepFrequency(86_400, 1, 86_400)).toBe(86_400)
    expect(stepFrequency(80_000, 12, 86_400)).toBe(86_400)
  })

  it('is what the chart’s handle answers the keys with, as a slider', () => {
    expect(CHART).toContain('role="slider"')
    expect(CHART).toContain('@keydown="onCornerKey"')
    expect(CHART).toContain('stepFrequency(')
  })
})
