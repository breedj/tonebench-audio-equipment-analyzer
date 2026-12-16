// Impedance page, set A: the 8 ohm resistor, the calibration standards, the short floor, two setup mistakes.
// The bench has a global fixture calibration stored; it is switched OFF for this measurement and never touched.
// Run: node m-impedance-a.mjs   (about 3 minutes)
import { start, setDut, openRail, closeFlyout, selectBy, fillBy, single, waitDone, autofit, strip, shotChart, press, bodyText, openTab, scrollDrawerIntoView, scrollAllTop, shot, OUT } from './m-impedance-lib.mjs'

const { browser, page } = await start({ dut: 'ImpedanceResistive' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `${OUT}/imp-a-fail-${name}.png` })
  }
}
const chips = async () => (await page.locator('[data-chart-status-strip]').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').slice(0, 400)
try {
  await step('no-global', async () => {
    await openRail(page, 'Alt+3')
    await page.getByLabel('Use the global calibration').uncheck({ force: true })
    await page.waitForTimeout(500)
    await page.getByLabel('Subtract for the leads').selectOption({ label: 'Nothing' })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/imp-a-calibrate-own.png` })
    await closeFlyout(page)
  })

  // ---- 1. the resistor, no calibration at all
  await step('resistor', async () => {
    log('single took', await single(page), 's')
    log('strip:', await strip(page))
    await press(page, 'Coherence')
    await autofit(page)
    log('chips:', await chips())
    await shotChart(page, 'impedance-resistor')
  })

  // ---- 2. a standard captured in the wrong state
  await step('wrong-open', async () => {
    await setDut('ImpedanceShort')
    await openRail(page, 'Alt+3')
    await page.getByRole('button', { name: 'Measure', exact: true }).first().click()
    await closeFlyout(page)
    log('wrong open took', await waitDone(page), 's')
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${OUT}/imp-a-wrong-open-full.png` })
    log('strip:', await strip(page))
    log('body:', (await bodyText(page)).slice(0, 600))
  })

  // ---- 3. the two standards, taken properly
  await step('open', async () => {
    await setDut('ImpedanceOpen')
    await openRail(page, 'Alt+3')
    await page.getByRole('button', { name: 'Measure', exact: true }).first().click()
    await closeFlyout(page)
    log('open took', await waitDone(page), 's')
    log('strip:', await strip(page))
    await page.screenshot({ path: `${OUT}/imp-a-open-full.png` })
  })
  await step('short', async () => {
    await setDut('ImpedanceShort')
    await openRail(page, 'Alt+3')
    await page.getByRole('button', { name: 'Measure', exact: true }).nth(1).click()
    await closeFlyout(page)
    log('short took', await waitDone(page), 's')
    log('strip:', await strip(page))
    await page.screenshot({ path: `${OUT}/imp-a-short-full.png` })
    await openRail(page, 'Alt+3')
    await page.getByLabel('Subtract for the leads').selectOption({ label: 'Measured short' })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/imp-a-calibrate-done.png` })
    await closeFlyout(page)
  })

  // ---- 4. the resistor again, corrected, with the short standard drawn as the floor
  await step('corrected', async () => {
    await setDut('ImpedanceResistive')
    log('single took', await single(page), 's')
    log('strip:', await strip(page))
    await openRail(page, 'Alt+5')
    await page.getByLabel('Scale').first().selectOption({ label: 'Logarithmic' })
    await closeFlyout(page)
    await press(page, 'Short cal.')
    await autofit(page)
    log('chips:', await chips())
    await shotChart(page, 'impedance-short-floor')
    await openTab(page, 'Readings')
    await scrollDrawerIntoView(page, 'Readings')
    await page.screenshot({ path: `${OUT}/imp-a-readings.png` })
    const t = await bodyText(page)
    log('READINGS:', t.slice(t.indexOf('Device under test'), t.indexOf('Device under test') + 700))
  })

  // ---- 5. the reference channel the wrong way round
  await step('swapped', async () => {
    await scrollAllTop(page)
    await openRail(page, 'Alt+2')
    await page.getByLabel('Reference channel').selectOption({ label: 'Right (generator side)' })
    await closeFlyout(page)
    await page.getByRole('button', { name: 'Single', exact: true }).click()
    log('swapped took', await waitDone(page), 's')
    await openRail(page, 'Alt+5')
    await page.getByLabel('Scale').first().selectOption({ label: 'Linear' })
    await closeFlyout(page)
    await autofit(page)
    log('strip:', await strip(page))
    log('chips:', await chips())
    await page.screenshot({ path: `${OUT}/imp-a-swapped-full.png` })
    await shotChart(page, 'impedance-swapped')
    await openRail(page, 'Alt+2')
    await page.getByLabel('Reference channel').selectOption({ label: 'Left (generator side)' })
    await closeFlyout(page)
  })
} finally {
  await setDut('StraightWire').catch(() => {})
  await browser.close()
}
