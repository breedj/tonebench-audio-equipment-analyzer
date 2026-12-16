// The Oscilloscope page's examples, part A. Runs about 3 minutes.
//
//   1  tone         Straight wire, 1 kHz -6 dBV, defaults. A run of 3 s: the screen, then the Selected measurements table.
//   2  untriggered  The same tone with the trigger level at 1.5 V (above the 0.71 V peak): Auto draws an Untriggered record.
//   3  triode       SE triode at +6 dBV: one half-wave clips before the other.
//   4  classab      Class AB at -30 dBV, 20 mV/div, then the Residual at 2 mV/div.
//   5  xy           First order LP (2 kHz), 2 kHz -6 dBV on both outputs, X-Y with persistence.
//   6  math         The same bench in Y-T with Math 1 = L - R.
//   7  average      Straight wire, a 1 kHz tone at -80 dBV on 50 uV/div: Normal, then Average x64.
//   8  persistence  The same low tone with Keep 128 (channel colour) and a trigger with no hysteresis.
import { launch, openApp } from './lib.mjs'
import { addScope, toneChannel, offChannel, selectMeasurement, single, runFor, shot, scrollAllTop, CARD, park, strip, legend, status, api, windowOf } from './m-oscilloscope-lib.mjs'
import { openTab } from './state.mjs'
import { scrollDrawerIntoView } from './lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
const log = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
const dut = (name) => api('POST', '/api/device/sim-profile', { dut: name })
const readings = async () => log('  readings:', await legend(page))
const take = async (name, wait = 0) => {
  await scrollAllTop(page)
  await park(page)
  if (wait) await page.waitForTimeout(wait)
  await shot(page, name, CARD)
  log('  strip:', await strip(page))
}

try {
  const p = ids.projectId
  const MEAS = ['pkpk:ch0', 'rms:ch0', 'freq:ch0', 'period:ch0']
  await addScope(p, 'Tone', { chartVoltsPerDivision: 0.2, chartMeasurements: MEAS })
  await addScope(p, 'Untriggered', { triggerLevelV: 1.5, chartVoltsPerDivision: 0.2, chartMeasurements: MEAS })
  await addScope(p, 'Triode', { generator: { left: toneChannel(1000, 6), right: offChannel(), snapToBin: false }, reject: { lfReject: true, lfHz: 100, hfReject: false, hfHz: 20000 }, chartVoltsPerDivision: 1, chartMeasurements: ['max:ch0', 'min:ch0', 'pkpk:ch0'] })
  await addScope(p, 'Class AB', { generator: { left: toneChannel(1000, -30), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.02, chartShowResidual: true, reject: { lfReject: true, lfHz: 100, hfReject: false, hfHz: 20000 }, chartMeasurements: ['pkpk:ch0', 'rms:ch0'] })
  await addScope(p, 'Class AB 2 mV', { generator: { left: toneChannel(1000, -30), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.002, chartShowResidual: true, reject: { lfReject: true, lfHz: 100, hfReject: false, hfHz: 20000 }, chartMeasurements: ['pkpk:ch0', 'rms:ch0'] })
  const both = { left: toneChannel(2000, -6), right: toneChannel(2000, -6), snapToBin: false }
  await addScope(p, 'XY', {
    generator: both, processRight: true, chartView: 'XY', chartVoltsPerDivision: 0.2, chartPersistence: 'Medium',
    chartMeasurements: ['phase', 'skew', 'correlation', 'amplitudeRatio'],
  })
  await addScope(p, 'Math', {
    generator: both, processRight: true, chartVoltsPerDivision: 0.2, chartMathOperation: 'AMinusB', chartMathSourceA: 'ch0', chartMathSourceB: 'ch1',
    chartMeasurements: ['pkpk:ch0', 'pkpk:ch1', 'pkpk:math1'],
  })
  const low = { generator: { left: toneChannel(1000, -80), right: offChannel(), snapToBin: false }, triggerHysteresisV: 0.00005, chartVoltsPerDivision: 0.00005, chartMeasurements: ['pkpk:ch0', 'acRms:ch0', 'freq:ch0'] }
  await addScope(p, 'Normal', low)
  await addScope(p, 'Average', { ...low, accumulation: 'Average', averageCount: 64 })
  await addScope(p, 'Haze', { ...low, triggerHysteresisV: 0, chartPersistence: 'Long', chartIntensityMode: 'Single' })
  await openApp(page)

  // 1 tone
  try {
  console.log('1 tone')
  await selectMeasurement(page, 'Tone')
  await single(page, 1500)
  await take('oscilloscope-screen')
  await runFor(page, 3000)
  await readings()
  await openTab(page, 'Selected measurements')
  await scrollDrawerIntoView(page, 'Selected measurements')
  await park(page)
  await shot(page, 'oscilloscope-table', { x: 246, y: 400, width: 1354, height: 420 })
  log('  table:', await page.locator('[data-measurement]').first().locator('xpath=ancestor::table').innerText().catch(() => ''))
  await openTab(page, 'Selected measurements') // close the drawer
  await page.waitForTimeout(500)

  // 2 untriggered
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('2 untriggered')
  await selectMeasurement(page, 'Untriggered')
  await runFor(page, 2500)
  await take('oscilloscope-untriggered')
  await readings()

  // 3 triode
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('3 triode')
  await dut('TriodeSingleEnded')
  await selectMeasurement(page, 'Triode')
  await single(page, 2000)
  await take('oscilloscope-triode')
  await readings()

  // 4 class AB
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('4 class AB')
  await dut('ClassAbCrossover')
  await selectMeasurement(page, 'Class AB')
  await single(page, 2000)
  await take('oscilloscope-classab')
  await readings()
  await selectMeasurement(page, 'Class AB 2 mV')
  await single(page, 2000)
  await take('oscilloscope-residual')
  await readings()

  // 5 XY and 6 math
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('5 xy')
  await dut('FirstOrderLowPass')
  await selectMeasurement(page, 'XY')
  await runFor(page, 2500)
  await take('oscilloscope-xy')
  await readings()
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('6 math')
  await selectMeasurement(page, 'Math')
  await single(page, 2500)
  await take('oscilloscope-math')
  await readings()

  // 7 average
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('7 average')
  await dut('StraightWire')
  await selectMeasurement(page, 'Normal')
  await single(page, 2500)
  await take('oscilloscope-normal')
  await readings()
  await selectMeasurement(page, 'Average')
  await runFor(page, 6000)
  await take('oscilloscope-average')
  await readings()
  log('  status', JSON.stringify(await status()).slice(0, 300))

  // 8 persistence
  } catch (e) { console.log("  FAILED:", e.message) }
  try {
  console.log('8 persistence')
  await selectMeasurement(page, 'Haze')
  await runFor(page, 6000)
  await take('oscilloscope-haze')
  await readings()
  } catch (e) { console.log("  FAILED:", e.message) }
} finally {
  await dut('StraightWire').catch(() => {})
  await browser.close()
}
