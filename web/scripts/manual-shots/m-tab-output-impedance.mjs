// The Output impedance page's Measurements examples after the 2026-12-16 redesign: the Solid state output stage
// (0.03 ohm + 1.5 uH), load 8 ohm then 4 ohm, magnitude only; then the same with Right channel is reference.
//   node m-tab-output-impedance.mjs  -> out/output-impedance-tab.png, out/output-impedance-referenced-tab.png,
//                                       out/output-impedance-limit-tab.png (an ideal source: every point a limit)
import { launch, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { helpers, profile } from './m-output-impedance-lib.mjs'
import { takeTab } from './tab-lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
const { park, press, waitBanner, waitFinished } = helpers(page)
try {
  await profile({ outputStage: 'SolidState', load: 'EightOhms' })
  await addMeasurement(ids.projectId, 'OutputImpedance', 'Output impedance')
  await openApp(page)
  await selectMeasurement(page, 'Output impedance')
  await park()
  await page.waitForTimeout(800)

  if (!process.env.LIMIT_ONLY) {
    await press('Run sweep')
    await waitBanner()
    await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
    await press('Continue')
    await waitFinished()
    await park()
    await takeTab(page, 'output-impedance-tab', '[data-output-impedance-measurements]')
    await page.getByRole('tab', { name: /Measurements/ }).first().click()
    await page.waitForTimeout(500)

    await api('POST', '/api/device/sim-profile', { load: 'EightOhms' })
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(700)
    await page.locator('label', { hasText: 'Right channel is reference' }).click()
    await page.waitForTimeout(300)
    await closeFlyout(page)
    await press('Run sweep')
    await waitBanner()
    await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
    await press('Continue')
    await waitFinished()
    await park()
    await takeTab(page, 'output-impedance-referenced-tab', '[data-output-impedance-measurements]')
    await page.getByRole('tab', { name: /Measurements/ }).first().click()
    await page.waitForTimeout(500)

  }

  // An ideal source (no output stage): the two passes agree to the digit, so every point is a limit.
  // (With LIMIT_ONLY=1 the reference box was never ticked, so there is nothing to untick.)
  await profile({ outputStage: 'None', load: 'EightOhms' })
  if (!process.env.LIMIT_ONLY) {
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(700)
    await page.locator('label', { hasText: 'Right channel is reference' }).click()
    await page.waitForTimeout(300)
    await closeFlyout(page)
  }
  await press('Run sweep')
  await waitBanner()
  await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
  await press('Continue')
  await waitFinished()
  await park()
  await takeTab(page, 'output-impedance-limit-tab', '[data-output-impedance-measurements]')
} finally {
  await profile({ outputStage: 'None', load: 'Open' }).catch(() => {})
  await browser.close()
}
