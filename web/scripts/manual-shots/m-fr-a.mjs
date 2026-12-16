// Frequency response page, set A: the simulator's Butterworth low-pass (bode, measurements, readouts, poles and zeros,
// transfer function) and the tube amplifier's bandwidth reference. Takes about 3 minutes.
import { checkbox, textbox, start, openRail, selectBy, fillBy, single, autofit, strip, shotChart, press, closeFlyout, openTab, scrollDrawerIntoView, setDut, shot, scrollAllTop } from './m-fr-lib.mjs'

const { browser, page } = await start({ dut: 'ButterworthLowPass' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/fr-fail-${name}.png` })
  }
}

/** Fills the two boxes of the Range panel section whose title starts with `title` (the panel must be open). */
async function rangeBoxes(title, a, b) {
  const ok = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim().startsWith(t))
    for (let n = el; n; n = n.parentElement) {
      const ins = n.querySelectorAll('input[type=text],input[type=number]')
      if (ins.length >= 2) {
        ins[0].setAttribute('data-fr-a', '1')
        ins[1].setAttribute('data-fr-b', '1')
        return true
      }
    }
    return false
  }, title)
  if (!ok) throw new Error('no range section ' + title)
  // Frequency boxes are From, To; level boxes are Top, Bottom. Set the larger one first when it is Top.
  const A = page.locator('[data-fr-a]'), B = page.locator('[data-fr-b]')
  for (const [loc, v] of title.startsWith('Frequency') ? [[A, a], [B, b]] : [[A, a], [B, b]]) {
    await loc.fill(String(v))
    await loc.press('Tab')
    await page.waitForTimeout(250)
  }
  await page.evaluate(() => document.querySelectorAll('[data-fr-a],[data-fr-b]').forEach((e) => { e.removeAttribute('data-fr-a'); e.removeAttribute('data-fr-b') }))
}

/** Crops from the drawer's tab strip down to the bottom of the viewport. */
async function shotDrawer(name, tabName, height = 640) {
  const tab = page.getByRole('tab', { name: new RegExp(tabName) }).first()
  const b = await tab.boundingBox()
  return shot(page, name, { x: 246, y: Math.max(0, b.y - 14), width: 1354, height: Math.min(height, 1024 - (b.y - 14)) })
}

try {
  // ---- Butterworth: 24 kHz span, 1/24 octave, 8 averages, 0 dBV out, right channel is reference ----
  await step('settings', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '24000')
    await fillBy(page, 'Averages', 8)
    await page.screenshot({ path: 'out/fr-a-settings.png' })
    await closeFlyout(page)
  })
  await step('display', async () => {
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'Gain (dB)', exact: true }).click()
    await selectBy(page, 'Delay', 'Group delay')
    await closeFlyout(page)
  })
  await step('run1', async () => {
    log('single 1:', await single(page))
    log('strip:', await strip(page))
    await press(page, 'Phase')
    await press(page, 'Coherence')
    await autofit(page)
  })
  await step('range', async () => {
    await openRail(page, 'Alt+3')
    await page.screenshot({ path: 'out/fr-a-range.png' })
    await rangeBoxes('Frequency range', 10, 20000)
    await rangeBoxes('Gain range', 5, -80)
    const t = await page.evaluate(() => [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim().startsWith('Delay range'))?.textContent.trim())
    log('delay section title:', t)
    if (t && /ms/.test(t)) await rangeBoxes('Delay range', 0.5, -0.1)
    else await rangeBoxes('Delay range', 500, -100)
    await page.screenshot({ path: 'out/fr-a-range2.png' })
    await closeFlyout(page)
  })
  await step('shot-bode', async () => {
    await shotChart(page, 'fr-butterworth-bode')
  })
  await step('measurements', async () => {
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await page.waitForTimeout(800)
    await shotDrawer('fr-butterworth-measurements', 'Measurements', 560)
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    log('MEAS:', txt.slice(txt.indexOf('Corners are measured'), txt.indexOf('Corners are measured') + 900))
  })
  await step('readouts', async () => {
    await openTab(page, 'Readouts')
    await scrollDrawerIntoView(page, 'Readouts')
    await page.waitForTimeout(800)
    await shotDrawer('fr-butterworth-readouts', 'Readouts', 560)
  })

  // ---- Poles and zeros: first the whole plotted band, then 100 Hz - 5 kHz ----
  await step('pz', async () => {
    await scrollAllTop(page)
    await press(page, 'P/Z', 'radio')
    await openRail(page, 'Alt+4')
    const restore = checkbox(page, 'Restore removed delay')
    if (!(await restore.isChecked())) await restore.check({ force: true })
    await closeFlyout(page)
    await openTab(page, 'Poles & zeros')
    await page.waitForTimeout(600)
    await checkbox(page, 'Choose order automatically').uncheck({ force: true })
    await page.waitForTimeout(300)
    await textbox(page, 'Poles').fill('5')
    await textbox(page, 'Zeros').fill('0')
    await textbox(page, 'Zeros').press('Tab')
    await page.waitForTimeout(900)
    await scrollDrawerIntoView(page, 'Poles & zeros')
    await page.waitForTimeout(700)
    await shotDrawer('fr-butterworth-poles-wide', 'Poles & zeros', 660)
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('ORDER')
    log('PZ wide:', txt.slice(i, i + 700))
  })
  await step('pz-narrow', async () => {
    await scrollAllTop(page)
    await openRail(page, 'Alt+3')
    await rangeBoxes('Frequency range', 100, 5000)
    await closeFlyout(page)
    await openTab(page, 'Poles & zeros')
    await scrollDrawerIntoView(page, 'Poles & zeros')
    await page.waitForTimeout(900)
    await shotDrawer('fr-butterworth-poles', 'Poles & zeros', 660)
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('ORDER')
    log('PZ narrow:', txt.slice(i, i + 900))
  })
  await step('formula', async () => {
    await openTab(page, 'Transfer function')
    await scrollDrawerIntoView(page, 'Transfer function')
    await page.waitForTimeout(800)
    await shotDrawer('fr-butterworth-formula', 'Transfer function', 420)
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('H(s) =')
    log('FORMULA:', txt.slice(i, i + 500))
  })

  // ---- Tube amplifier: 96 kHz span, 1/12 octave, 4 averages ----
  await step('tube', async () => {
    await setDut('TubeAmplifier')
    await scrollAllTop(page)
    await press(page, 'Bode', 'radio')
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '96000')
    await selectBy(page, 'Smoothing', '1/12')
    await fillBy(page, 'Averages', 4)
    await closeFlyout(page)
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'FR (dBV)', exact: true }).click()
    await selectBy(page, 'Delay', 'None')
    await closeFlyout(page)
    log('single tube:', await single(page))
    await press(page, 'Phase')
    await press(page, 'Coherence')
    await autofit(page)
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await scrollAllTop(page)
    await shotChart(page, 'fr-tube-passband')
    await scrollDrawerIntoView(page, 'Measurements')
    await shotDrawer('fr-tube-measurements-median', 'Measurements', 560)
  })
  await step('tube-peak', async () => {
    await scrollDrawerIntoView(page, 'Measurements')
    const sel = page.locator('select').filter({ has: page.locator('option', { hasText: 'Passband median' }) }).first()
    await sel.selectOption({ label: 'Peak' })
    await page.waitForTimeout(1200)
    await scrollAllTop(page)
    await shotChart(page, 'fr-tube-peak')
    await scrollDrawerIntoView(page, 'Measurements')
    await shotDrawer('fr-tube-measurements-peak', 'Measurements', 560)
    await sel.selectOption({ label: 'Passband median' })
  })
} finally {
  await browser.close()
}
