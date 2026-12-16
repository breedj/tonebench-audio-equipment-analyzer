// Impedance page, set B: the loudspeaker (smoothing 1/3 octave against None, Thiele-Small block, complex plane),
// the 6 ohm + 1 mH fixture and the 47 uF capacitor. The global calibration is switched OFF for the measurement.
// Run: node m-impedance-b.mjs   (about 3 minutes)
import { start, setDut, openRail, closeFlyout, selectBy, single, autofit, strip, shotChart, press, bodyText, openTab, scrollDrawerIntoView, scrollAllTop, shot, OUT } from './m-impedance-lib.mjs'

const { browser, page } = await start({ dut: 'ImpedanceLoudspeaker' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `${OUT}/imp-b-fail-${name}.png` })
  }
}
const chips = async () => (await page.locator('[data-chart-status-strip]').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').slice(0, 400)
async function setDutType(label) {
  await page.locator('label', { hasText: 'Device under test' }).locator('select').first().selectOption({ label })
  await page.waitForTimeout(700)
}
async function readingsText(from, len = 1600) {
  const t = await bodyText(page)
  const i = t.indexOf(from)
  return t.slice(i, i + len)
}
async function savePass(name) {
  await page.getByRole('button', { name: /Save impedance result/ }).click()
  await page.waitForTimeout(700)
  const box = page.locator('dialog[open] input[type="text"]').first()
  await box.fill(name)
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1000)
}
try {
  await step('setup', async () => {
    await openRail(page, 'Alt+3')
    await page.getByLabel('Use the global calibration').uncheck({ force: true })
    await page.waitForTimeout(500)
    await page.getByLabel('Subtract for the leads').selectOption({ label: 'Nothing' })
    await closeFlyout(page)
  })

  await step('smoothed', async () => {
    log('single took', await single(page), 's')
    log('strip:', await strip(page))
    await autofit(page)
    log('chips (1/3 octave):', await chips())
    await savePass('1/3 octave smoothing')
  })

  await step('none', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Smoothing', 'None')
    await closeFlyout(page)
    log('single took', await single(page), 's')
    log('strip:', await strip(page))
    await autofit(page)
    log('chips (none):', await chips())
  })

  await step('readings', async () => {
    await openTab(page, 'Readings')
    await setDutType('Loudspeaker')
    await openTab(page, 'History')
    const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
    while (await eyes.count()) {
      await eyes.first().click()
      await page.waitForTimeout(500)
    }
    await autofit(page)
    await page.waitForTimeout(600)
    await shotChart(page, 'impedance-speaker-smoothing')
    await openTab(page, 'Readings')
    await scrollDrawerIntoView(page, 'Readings')
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/imp-b-readings-full.png` })
    log('READINGS:', await readingsText('Device under test', 2200))
  })

  await step('plane', async () => {
    await scrollAllTop(page)
    await press(page, 'Complex plane', 'radio').catch(async () => press(page, 'Complex plane'))
    await page.waitForTimeout(800)
    await autofit(page)
    await page.mouse.move(800, 1090)
    await page.screenshot({ path: `${OUT}/imp-b-plane-full.png` })
    await shotChart(page, 'impedance-plane-speaker')
    await press(page, '|Z| + phase', 'radio').catch(async () => press(page, '|Z| + phase'))
  })

  await step('reactive', async () => {
    await setDut('ImpedanceReactive')
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Smoothing', '1/12')
    await closeFlyout(page)
    log('single took', await single(page), 's')
    await setDutType('Inductor')
    await press(page, 'Complex plane', 'radio').catch(async () => press(page, 'Complex plane'))
    await autofit(page)
    await page.mouse.move(800, 1090)
    await shotChart(page, 'impedance-plane-coil')
    log('chips (6 ohm + 1 mH):', await chips())
    await openTab(page, 'Readings')
    await scrollDrawerIntoView(page, 'Readings')
    await page.screenshot({ path: `${OUT}/imp-b-coil-readings.png` })
    log('COIL READINGS:', await readingsText('Device under test', 2200))
    await scrollAllTop(page)
    await press(page, '|Z| + phase', 'radio').catch(async () => press(page, '|Z| + phase'))
  })

  await step('capacitor', async () => {
    await setDut('ImpedanceCapacitive')
    log('single took', await single(page), 's')
    await setDutType('Capacitor')
    await autofit(page)
    log('chips (47 uF):', await chips())
    await shotChart(page, 'impedance-capacitor')
    await openTab(page, 'Readings')
    await scrollDrawerIntoView(page, 'Readings')
    await page.screenshot({ path: `${OUT}/imp-b-cap-readings.png` })
    log('CAP READINGS:', await readingsText('Device under test', 2200))
  })
} finally {
  await setDut('StraightWire').catch(() => {})
  await browser.close()
}
