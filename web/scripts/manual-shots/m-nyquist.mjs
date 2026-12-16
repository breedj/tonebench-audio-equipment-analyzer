// The Nyquist and Nichols manual pages' example screenshots, from the simulator. Takes about 3 minutes.
//
// None of the simulator's DUTs has a loop gain above 1, so the examples declare an attenuator ahead of the
// LEFT input (Ext. gain, Left -20 dB, Right 0): the app multiplies the left input by 10, so a unity DUT reads
// as a stage with +20 dB of gain. The generator is set by Input voltage at -20 dBV, 24 kHz span, 4 averages.
import { start, openRail, single, autofit, strip, press, closeFlyout, openTab, setDut, api, shotChart, shot, scrollAllTop } from './m-fr-lib.mjs'

const { browser, page } = await start({ dut: 'SecondOrderLowPass', height: 1100 })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/nyq-fail-${name}.png` })
  }
}
async function sel(label, optionLabel) {
  await page.locator('label', { hasText: label }).locator('select').first().selectOption({ label: optionLabel })
  await page.waitForTimeout(250)
}
async function fill(label, value) {
  const box = page.locator('label', { hasText: label }).locator('input').first()
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(250)
}
async function chips() {
  const t = (await page.locator('[data-response-readouts]').innerText()).replace(/\s+/g, ' ')
  const a = (await page.locator('aside').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
  return t + ' || ' + a
}
async function setRestore(on) {
  await openRail(page, 'Alt+4')
  const r = page.getByLabel('Restore removed delay').first()
  if (on) await r.check({ force: true })
  else await r.uncheck({ force: true })
  await closeFlyout(page)
}
/** The rail's fly-out and the chart behind it: the icon rail, the panel and the card. */
async function shotFlyout(name) {
  await page.mouse.move(800, 1090)
  await page.waitForTimeout(500)
  return shot(page, name, { x: 247, y: 118, width: 1321, height: 845 })
}
async function runCase(tag, dut, extDb, { restore = true, nichols = true, settings = null } = {}) {
  await setDut(dut)
  await api('PUT', '/api/config/external-gain', { leftDb: extDb, rightDb: 0, unit: 'Db' })
  await scrollAllTop(page)
  await press(page, 'Bode', 'radio')
  if (settings) await settings()
  log(tag, 'single', await single(page), await strip(page))
  await press(page, 'Nyquist', 'radio')
  await setRestore(restore)
  await autofit(page)
  log(tag, 'NYQ', await chips())
  await shotChart(page, `nyq-${tag}-nyquist`)
  if (nichols) {
    await press(page, 'Nichols', 'radio')
    await autofit(page)
    log(tag, 'NICH', await chips())
    await shotChart(page, `nyq-${tag}-nichols`)
  }
}
try {
  await step('settings', async () => {
    await openRail(page, 'Alt+1')
    await sel('Set generator by', 'Input voltage')
    await fill('Amplitude', -20)
    await sel('Span (Hz)', '24000')
    await fill('Averages', 4)
    await shotFlyout('nyq-generator')
    await closeFlyout(page)
  })

  // ---- a second-order low-pass with 20 dB of gain, delay restored: stable but ringing ----
  await step('second', async () => {
    await runCase('second', 'SecondOrderLowPass', -20)
  })
  await step('second-stability', async () => {
    await press(page, 'Nyquist', 'radio')
    await openRail(page, 'Alt+2')
    await shotFlyout('nyq-second-stability')
    await closeFlyout(page)
  })
  await step('second-removed', async () => {
    await setRestore(false)
    await autofit(page)
    log('second removed NYQ', await chips())
    await shotChart(page, 'nyq-second-removed-nyquist')
    await press(page, 'Nichols', 'radio')
    await autofit(page)
    log('second removed NICH', await chips())
    await shotChart(page, 'nyq-second-removed-nichols')
    await setRestore(true)
  })
  await step('second-view-menu', async () => {
    await press(page, 'Nyquist', 'radio')
    await page.locator('button[aria-haspopup="menu"]', { hasText: 'View' }).first().click()
    await page.waitForTimeout(600)
    await shotFlyout('nyq-view-menu')
    await page.keyboard.press('Escape')
  })

  // ---- a first-order low-pass with 20 dB of gain: a semicircle ----
  await step('first', () => runCase('first', 'FirstOrderLowPass', -20, { nichols: true }))

  // ---- a fifth-order Butterworth with 20 dB of gain: the loop that oscillates ----
  await step('butter', () => runCase('butter', 'ButterworthLowPass', -20))
  await step('butter-db', async () => {
    await press(page, 'Nyquist', 'radio')
    await openRail(page, 'Alt+4')
    await page.getByRole('radiogroup', { name: 'Radius', exact: true }).getByRole('radio', { name: 'dB', exact: true }).click()
    await page.waitForTimeout(600)
    await shotFlyout('nyq-butter-db-display')
    await closeFlyout(page)
    await autofit(page)
    log('butter db', await chips())
    await shotChart(page, 'nyq-butter-db-nyquist')
    await page.getByRole('radiogroup', { name: 'Nyquist radius' }).count()
    await openRail(page, 'Alt+4')
    await page.getByRole('radiogroup', { name: 'Radius', exact: true }).getByRole('radio', { name: 'Linear', exact: true }).click()
    await closeFlyout(page)
  })
  await step('butter-range', async () => {
    await press(page, 'Nichols', 'radio')
    await openRail(page, 'Alt+3')
    await page.getByLabel('Auto', { exact: true }).first().uncheck({ force: true })
    await page.waitForTimeout(500)
    await shotFlyout('nyq-butter-range')
    await closeFlyout(page)
  })
  await step('butter-invert', async () => {
    await press(page, 'Nyquist', 'radio')
    await openRail(page, 'Alt+2')
    await page.getByLabel('Invert loop sign (180°)').check({ force: true })
    await page.waitForTimeout(600)
    log('butter inverted', await chips())
    await closeFlyout(page)
    await autofit(page)
    await shotChart(page, 'nyq-butter-inverted-nyquist')
    await openRail(page, 'Alt+2')
    await page.getByLabel('Invert loop sign (180°)').uncheck({ force: true })
    await closeFlyout(page)
  })

  // ---- the 12 ms DSP processor: what restoring the delay does ----
  await step('dsp', async () => {
    await runCase('dsp', 'DigitalProcessor', 0, { restore: true })
  })
  await step('dsp-wrapped', async () => {
    await page.locator('button[aria-haspopup="menu"]', { hasText: 'View' }).first().click()
    await page.waitForTimeout(500)
    await page.getByRole('radio', { name: 'Wrapped', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
    await autofit(page)
    await shotChart(page, 'nyq-dsp-wrapped-nichols')
  })
  await step('dsp-removed', async () => {
    await setRestore(false)
    await autofit(page)
    log('dsp removed NICH', await chips())
    await shotChart(page, 'nyq-dsp-removed-nichols')
    await press(page, 'Nyquist', 'radio')
    await autofit(page)
    await shotChart(page, 'nyq-dsp-removed-nyquist')
  })

  // ---- the marginally stable amplifier and the oscillating one ----
  await step('marginal', async () => {
    await press(page, 'Nichols', 'radio')
    await runCase('marginal', 'MarginallyStable', 0, { restore: false })
  })
  await step('osc', () => runCase('osc', 'Oscillating', 0, { restore: false }))
} finally {
  await api('PUT', '/api/config/external-gain', { leftDb: 0, rightDb: 0, unit: 'Db' }).catch(() => {})
  await browser.close()
}
