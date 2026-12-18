import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { nextTick } from 'vue'
import { useChartDisplay } from './useChartDisplay'

/**
 * The FFT data / Min/max linkage. The band is the *minimum* of each decimated column and the line
 * above it is the maximum — one capture — so hiding the trace has to take the band with it, or
 * "hide the FFT" leaves most of the FFT on screen. Everything here is the module singleton, hence
 * the reset in beforeEach.
 */
describe('useChartDisplay: FFT data and the min/max band', () => {
  const display = useChartDisplay()

  beforeEach(async () => {
    // Through applyLoaded rather than by assignment, so each test starts from the same place the
    // app does when a measurement is selected — and so the previous test's remembered band value
    // is discarded the way loading a type discards it.
    display.applyLoaded(null)
    await nextTick()
  })

  it('defaults to the trace shown and the band with it', () => {
    expect(display.showFftTrace.value).toBe(true)
    expect(display.showMinMax.value).toBe(true)
  })

  it('clears the band when the trace is hidden, and gives it back when it returns', async () => {
    display.showFftTrace.value = false
    await nextTick()
    expect(display.showMinMax.value).toBe(false)

    display.showFftTrace.value = true
    await nextTick()
    expect(display.showMinMax.value).toBe(true)
  })

  it('gives back the band as it was, not as it is checked', async () => {
    display.showMinMax.value = false
    display.showFftTrace.value = false
    await nextTick()
    expect(display.showMinMax.value).toBe(false)

    display.showFftTrace.value = true
    await nextTick()
    expect(display.showMinMax.value).toBe(false)
  })

  it('leaves a band ticked back on while the trace was hidden alone', async () => {
    display.showFftTrace.value = false
    await nextTick()
    display.showMinMax.value = true
    await nextTick()

    // The newer choice is the user's, so restoring the remembered `true`/`false` over it would undo
    // something they just did.
    display.showFftTrace.value = true
    await nextTick()
    expect(display.showMinMax.value).toBe(true)
  })

  it('does not rewrite a loaded measurement’s band', async () => {
    // A type saved before the linkage existed can hold this pair; loading is not an edit, so the
    // watcher must stay out of it (the `restoring` guard) and the stored band must survive.
    display.applyLoaded({ chartShowFftTrace: false, chartShowMinMax: true })
    await nextTick()
    expect(display.showFftTrace.value).toBe(false)
    expect(display.showMinMax.value).toBe(true)
  })
})

/**
 * The Ripple tab's three settings. Each has to reach the restore (here), the save (App.vue's
 * buildStagedConfig, audited below as text) and the dirty watcher, or it is a silent default.
 */
describe('useChartDisplay: the Ripple tab settings', () => {
  const display = useChartDisplay()

  it('reads a measurement that stores none as the defaults: hidden, the rail on the right, 10:1', async () => {
    display.showRipple.value = true
    display.rippleSupplyChannel.value = 0
    display.rippleDivider.value = 3
    display.applyLoaded(null)
    await nextTick()
    expect(display.showRipple.value).toBe(false)
    expect(display.rippleSupplyChannel.value).toBe(1)
    expect(display.rippleDivider.value).toBe(10)
  })

  it('restores what a measurement stored, and clamps a ratio no probe has', async () => {
    display.applyLoaded({ chartShowRipple: true, chartRippleSupplyChannel: 0, chartRippleDivider: 20 } as never)
    await nextTick()
    expect(display.showRipple.value).toBe(true)
    expect(display.rippleSupplyChannel.value).toBe(0)
    expect(display.rippleDivider.value).toBe(20)

    display.applyLoaded({ chartRippleDivider: 1e6, chartRippleSupplyChannel: 7 } as never)
    await nextTick()
    expect(display.rippleDivider.value).toBe(1000)
    expect(display.rippleSupplyChannel.value).toBe(1)
  })
})

describe('the Ripple tab settings reach the save and the dirty watcher', () => {
  const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')

  it('are written by App.vue into the staged config', () => {
    const app = read('../App.vue')
    for (const field of ['chartShowRipple: chartShowRipple.value', 'chartRippleSupplyChannel: chartRippleSupplyChannel.value', 'chartRippleDivider: chartRippleDivider.value']) {
      expect(app, field).toContain(field)
    }
  })

  it('are watched for dirtiness, so an edit offers a Save', () => {
    const source = read('./useChartDisplay.ts')
    const watched = source.slice(source.indexOf('showSpectrogram, showOscilloscope'), source.indexOf(']', source.indexOf('showSpectrogram, showOscilloscope')))
    for (const name of ['showRipple', 'rippleSupplyChannel', 'rippleDivider']) expect(watched, name).toContain(name)
  })
})

/** The Dynamic range tab's two settings, held to the same three places as the Ripple tab's. */
describe('useChartDisplay: the Dynamic range tab settings', () => {
  const display = useChartDisplay()
  const read = (relative: string) => readFileSync(resolve(__dirname, relative), 'utf8').replace(/\r\n/g, '\n')

  it('reads a measurement that stores none as hidden, with no full scale', async () => {
    display.showDynamicRange.value = true
    display.dynamicRangeFullScaleDbv.value = 6
    display.applyLoaded(null)
    await nextTick()
    expect(display.showDynamicRange.value).toBe(false)
    expect(display.dynamicRangeFullScaleDbv.value).toBeNull()
  })

  it('restores what a measurement stored', async () => {
    display.applyLoaded({ chartShowDynamicRange: true, chartDynamicRangeFullScaleDbv: 6.02 } as never)
    await nextTick()
    expect(display.showDynamicRange.value).toBe(true)
    expect(display.dynamicRangeFullScaleDbv.value).toBe(6.02)
  })

  it('are written into the staged config and watched for dirtiness', () => {
    const app = read('../App.vue')
    for (const field of ['chartShowDynamicRange: chartShowDynamicRange.value', 'chartDynamicRangeFullScaleDbv: chartDynamicRangeFullScaleDbv.value'])
      expect(app, field).toContain(field)
    const source = read('./useChartDisplay.ts')
    const watched = source.slice(source.indexOf('showSpectrogram, showOscilloscope'), source.indexOf(']', source.indexOf('showSpectrogram, showOscilloscope')))
    for (const name of ['showDynamicRange', 'dynamicRangeFullScaleDbv']) expect(watched, name).toContain(name)
  })

  it('draft the full-scale box, the tab re-rendering on every frame', () => {
    const panel = read('../components/DynamicRangePanel.vue')
    expect(panel).toContain(`:value="drafts.show('fullScale'`)
    expect(panel).toContain(`@input="drafts.type('fullScale', $event)"`)
  })
})
