// The Oscilloscope page's examples, part B (triggers, roll, mask, edges, cursors, drawing). Runs about 3.5 minutes.
//
//   9  roll       Tone burst (5 cycles on, 20 off) at 1 kHz, -20 dBV; Roll, 200 ms record.
//  10  mask       A clean Straight-wire capture saved as the reference; then Class AB against a 2 mV mask.
//  11  dropout    The same burst, Dropout trigger: no edge within 8 ms, hysteresis 20 mV.
//  12  window     1 kHz -6 dBV, Window trigger +-0.5 V, leaving the band.
//  13  pulse      Pulse 500 Hz, 10 % duty, -20 dBV; Pulse width Rising, shorter than 300 us.
//  14  rise       Butterworth LP (2 kHz), square 500 Hz -20 dBV: Top, Base, Amplitude, Rise, Overshoot ...
//  15  cursors    The same edge with both cursor pairs, Track mode, Following style.
//  16  drawing    A 60 kHz tone at 192 kS/s (3.2 samples a period): Lines, sin(x)/x, Dots.
//  17  panels     The Trigger flyout on a Pulse width kind, and the Math dialog.
import { launch, openApp } from './lib.mjs'
import { addScope, toneChannel, offChannel, burstChannel, waveChannel, selectMeasurement, single, runFor, shot, scrollAllTop, CARD, park, strip, legend, status, api, press } from './m-oscilloscope-lib.mjs'
import { openTab, closeFlyout, showAllHistory } from './state.mjs'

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
  const burst = { left: burstChannel(1000, -20, 5, 20), right: offChannel(), snapToBin: false }
  await addScope(p, 'Roll', { mode: 'Roll', recordSeconds: 0.2, preTriggerFraction: 1, generator: burst, chartVoltsPerDivision: 0.05, chartMeasurements: ['pkpk:ch0', 'rms:ch0'] })
  await addScope(p, 'Mask', {
    mode: 'Single', generator: { left: toneChannel(1000, -30), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.02,
    chartMaskOn: true, chartMaskToleranceV: 0.002, chartMaskToleranceS: 0, chartMeasurements: ['pkpk:ch0', 'rms:ch0'],
  })
  await addScope(p, 'Dropout', {
    mode: 'Single', recordSeconds: 0.04, preTriggerFraction: 0.75, triggerKind: 'Dropout', triggerSlope: 'Either', triggerHysteresisV: 0.02, dropoutSeconds: 0.008,
    generator: burst, chartVoltsPerDivision: 0.05, chartMeasurements: ['pkpk:ch0', 'rms:ch0'],
  })
  await addScope(p, 'Window', {
    mode: 'Single', triggerKind: 'Window', triggerSlope: 'Falling', triggerLevelV: 0.5, triggerLevelLowV: -0.5, chartVoltsPerDivision: 0.2, chartMeasurements: ['pkpk:ch0', 'rms:ch0'],
  })
  await addScope(p, 'Pulse', {
    mode: 'Single', recordSeconds: 0.01, triggerKind: 'PulseWidth', triggerSlope: 'Rising', pulseWidthLoSeconds: 0, pulseWidthHiSeconds: 0.0003,
    generator: { left: waveChannel('Pulse', 500, -20, 10), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.05,
    chartMeasurements: ['posWidth:ch0', 'negWidth:ch0', 'posDuty:ch0', 'freq:ch0'],
  })
  const square = { left: waveChannel('Square', 500, -20, 50), right: offChannel(), snapToBin: false }
  await addScope(p, 'Rise', {
    mode: 'Single', recordSeconds: 0.004, preTriggerFraction: 0.1, generator: square, chartVoltsPerDivision: 0.05,
    chartMeasurements: ['top:ch0', 'base:ch0', 'amplitude:ch0', 'rise:ch0', 'fall:ch0', 'overshoot:ch0', 'riseSlew:ch0', 'freq:ch0'],
  })
  await addScope(p, 'Cursors', {
    mode: 'Single', recordSeconds: 0.001, preTriggerFraction: 0.5, generator: square, chartVoltsPerDivision: 0.05, chartMeasurements: ['rise:ch0', 'amplitude:ch0'],
  })
  const high = { mode: 'Single', recordSeconds: 0.0005, generator: { left: toneChannel(60000, -6), right: offChannel(), snapToBin: false }, chartVoltsPerDivision: 0.2, chartMeasurements: ['pkpk:ch0', 'freq:ch0'] }
  await addScope(p, 'Lines', { ...high, chartDrawing: 'Linear' })
  await addScope(p, 'Sinc', { ...high, chartDrawing: 'Sinc' })
  await addScope(p, 'Dots', { ...high, chartDrawing: 'Dots' })
  await openApp(page)

  // 9 roll
  try {
    console.log('9 roll')
    await selectMeasurement(page, 'Roll')
    await runFor(page, 3000)
    await take('oscilloscope-roll')
    await readings()
  } catch (e) { console.log('  FAILED:', e.message) }

  // 10 mask
  try {
    console.log('10 mask')
    await dut('StraightWire')
    await selectMeasurement(page, 'Mask')
    await single(page, 1500)
    await page.getByRole('button', { name: /Save waveform/ }).click()
    await page.waitForTimeout(700)
    await page.locator('dialog[open] input[type="text"]').first().fill('Straight wire, clean')
    await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
    await page.waitForTimeout(1200)
    await openTab(page, 'History')
    await showAllHistory(page)
    await openTab(page, 'History') // close the drawer
    await dut('ClassAbCrossover')
    await single(page, 2500)
    await take('oscilloscope-mask')
    await readings()
    log('  status', JSON.stringify(await status()).slice(0, 200))
    await page.keyboard.press('Alt+5')
    await page.waitForTimeout(800)
    await shot(page, 'oscilloscope-mask-panel', { x: 0, y: 58, width: 1100, height: 760 })
    await closeFlyout(page)
    await dut('StraightWire')
  } catch (e) { console.log('  FAILED:', e.message) }

  // 11 dropout
  try {
    console.log('11 dropout')
    await selectMeasurement(page, 'Dropout')
    await single(page, 2500)
    await take('oscilloscope-dropout')
    await readings()
  } catch (e) { console.log('  FAILED:', e.message) }

  // 12 window
  try {
    console.log('12 window')
    await selectMeasurement(page, 'Window')
    await single(page, 2500)
    await take('oscilloscope-window')
    await readings()
  } catch (e) { console.log('  FAILED:', e.message) }

  // 13 pulse width
  try {
    console.log('13 pulse')
    await selectMeasurement(page, 'Pulse')
    await single(page, 2500)
    await take('oscilloscope-pulse')
    await readings()
    await page.keyboard.press('Alt+3')
    await page.waitForTimeout(800)
    await shot(page, 'oscilloscope-trigger-panel', { x: 0, y: 58, width: 1100, height: 760 })
    await closeFlyout(page)
  } catch (e) { console.log('  FAILED:', e.message) }

  // 14 rise time and 15 cursors
  try {
    console.log('14 rise')
    await dut('ButterworthLowPass')
    await selectMeasurement(page, 'Rise')
    await single(page, 2500)
    await take('oscilloscope-rise')
    await readings()
    console.log('15 cursors')
    await selectMeasurement(page, 'Cursors')
    await single(page, 2500)
    await page.getByRole('button', { name: 'Time cursors', exact: true }).first().click()
    await page.getByRole('button', { name: 'Level cursors', exact: true }).first().click()
    await page.waitForTimeout(500)
    await page.keyboard.press('Alt+8')
    await page.waitForTimeout(800)
    await page.getByRole('radio', { name: 'Track' }).first().click().catch(async () => { await page.getByText('Track', { exact: true }).first().click() })
    await page.waitForTimeout(400)
    await page.getByRole('radio', { name: 'Following' }).first().click().catch(async () => { await page.getByText('Following', { exact: true }).first().click() })
    await page.waitForTimeout(400)
    await shot(page, 'oscilloscope-display-panel', { x: 0, y: 58, width: 1100, height: 760 })
    await closeFlyout(page)
    await take('oscilloscope-cursors', 500)
    await readings()
    await dut('StraightWire')
  } catch (e) { console.log('  FAILED:', e.message) }

  // 16 drawing
  for (const name of ['Lines', 'Sinc', 'Dots']) {
    try {
      console.log('16 drawing', name)
      await selectMeasurement(page, name)
      await single(page, 2500)
      await take('oscilloscope-' + name.toLowerCase())
      await readings()
    } catch (e) { console.log('  FAILED:', e.message) }
  }

  // 17 math dialog
  try {
    console.log('17 math dialog')
    await selectMeasurement(page, 'Window')
    await page.keyboard.press('Alt+7')
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: 'Math 1', exact: true }).first().click()
    await page.waitForTimeout(900)
    await shot(page, 'oscilloscope-math-dialog', { x: 100, y: 0, width: 1400, height: 900 })
    await page.keyboard.press('Escape')
  } catch (e) { console.log('  FAILED:', e.message) }
} finally {
  await dut('StraightWire').catch(() => {})
  await browser.close()
}
