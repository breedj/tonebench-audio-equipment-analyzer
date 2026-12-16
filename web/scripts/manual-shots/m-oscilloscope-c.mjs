// The Oscilloscope page's examples, part C. Runs about 2.5 minutes.
//
//  18  trend      Reading over time: the AC RMS of a -80 dBV tone on its noise, Trend then Distribution.
//  19  xy         First order LP (2 kHz), 2 kHz -6 dBV on both outputs, X-Y (Single).
//  20  envelope   The low tone with Records = Envelope.
//  21  colourmap  The low tone with Keep 128 and the Jet colour map.
//  22  stimulus   Square 1 kHz, Source = Stimulus.
import { launch, openApp, scrollDrawerIntoView } from './lib.mjs'
import { addScope, toneChannel, offChannel, waveChannel, selectMeasurement, single, runFor, shot, scrollAllTop, CARD, park, strip, legend, status, api, press } from './m-oscilloscope-lib.mjs'
import { openTab } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
const log = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
const dut = (name) => api('POST', '/api/device/sim-profile', { dut: name })
const take = async (name, wait = 0) => {
  await scrollAllTop(page)
  await park(page)
  if (wait) await page.waitForTimeout(wait)
  await shot(page, name, CARD)
  log('  strip:', await strip(page))
  log('  readings:', await legend(page))
}

try {
  const p = ids.projectId
  const low = { accumulation: 'Normal', generator: { left: toneChannel(1000, -80), right: offChannel(), snapToBin: false }, triggerHysteresisV: 0.00005, chartVoltsPerDivision: 0.00005, chartMeasurements: ['acRms:ch0'] }
  await addScope(p, 'Trend', low)
  for (const lvl of [10, 14, 18]) await addScope(p, 'Triode ' + lvl, { generator: { left: toneChannel(1000, lvl), right: offChannel(), snapToBin: false }, reject: { lfReject: true, lfHz: 100, hfReject: false, hfHz: 20000 }, chartVoltsPerDivision: lvl >= 14 ? 2 : 1, chartMeasurements: ['max:ch0', 'min:ch0', 'pkpk:ch0'], accumulation: 'Normal' })
  await addScope(p, 'Haze', { ...low, triggerHysteresisV: 0, chartPersistence: 'Long', chartIntensityMode: 'Single' })
  const both = { left: toneChannel(2000, -6), right: toneChannel(2000, -6), snapToBin: false }
  await addScope(p, 'XY', { accumulation: 'Normal', generator: both, processRight: true, chartView: 'XY', chartVoltsPerDivision: 0.2, chartMeasurements: ['phase', 'skew', 'correlation', 'amplitudeRatio'] })
  await addScope(p, 'Envelope', { ...low, accumulation: 'Envelope', averageCount: 64, chartMeasurements: ['pkpk:ch0'] })
  await addScope(p, 'Colour map', { ...low, triggerHysteresisV: 0, chartPersistence: 'Long', chartIntensityMode: 'Multi', chartIntensityPalette: 'Jet' })
  await addScope(p, 'Stimulus', { mode: 'Normal', triggerSource: 'Stimulus', generator: { left: waveChannel('Square', 1000, -20, 50), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.05, chartMeasurements: ['top:ch0', 'base:ch0', 'freq:ch0'] })
  await openApp(page)

  try {
    console.log('18 trend')
    await selectMeasurement(page, 'Trend')
    await runFor(page, 9000)
    await openTab(page, 'Reading over time')
    await scrollDrawerIntoView(page, 'Reading over time')
    await park(page)
    await shot(page, 'oscilloscope-trend', { x: 246, y: 280, width: 1354, height: 540 })
    await page.getByRole('radio', { name: 'Distribution' }).first().click().catch(async () => { await page.getByText('Distribution', { exact: true }).first().click() })
    await page.waitForTimeout(800)
    await shot(page, 'oscilloscope-distribution', { x: 246, y: 280, width: 1354, height: 540 })
  } catch (e) { console.log('  FAILED:', e.message) }

  try {
    console.log('19 xy')
    await dut('FirstOrderLowPass')
    await selectMeasurement(page, 'XY')
    await single(page, 2500)
    await take('oscilloscope-xy')
    await openTab(page, 'Selected measurements')
    await scrollDrawerIntoView(page, 'Selected measurements')
    await page.waitForTimeout(500)
    log('  table:', await page.locator('[data-measurement]').first().locator('xpath=ancestor::table').innerText().catch(() => ''))
    await dut('StraightWire')
  } catch (e) { console.log('  FAILED:', e.message) }

  for (const lvl of [10, 14, 18]) {
    try {
      console.log('triode', lvl)
      await dut('TriodeSingleEnded')
      await selectMeasurement(page, 'Triode ' + lvl)
      await single(page, 2000)
      await take('oscilloscope-triode-' + lvl)
      await dut('StraightWire')
    } catch (e) { console.log('  FAILED:', e.message) }
  }
  try {
    console.log('haze')
    await selectMeasurement(page, 'Haze')
    await runFor(page, 8000)
    await take('oscilloscope-haze')
  } catch (e) { console.log('  FAILED:', e.message) }

  try {
    console.log('20 envelope')
    await selectMeasurement(page, 'Envelope')
    await runFor(page, 5000)
    await take('oscilloscope-envelope')
  } catch (e) { console.log('  FAILED:', e.message) }

  try {
    console.log('21 colour map')
    await selectMeasurement(page, 'Colour map')
    await runFor(page, 8000)
    await take('oscilloscope-colourmap')
  } catch (e) { console.log('  FAILED:', e.message) }

  try {
    console.log('22 stimulus')
    await selectMeasurement(page, 'Stimulus')
    await runFor(page, 3000)
    await take('oscilloscope-stimulus')
  } catch (e) { console.log('  FAILED:', e.message) }
} finally {
  await dut('StraightWire').catch(() => {})
  await browser.close()
}
