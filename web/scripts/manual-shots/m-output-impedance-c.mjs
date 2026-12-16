// Output impedance page, the panels at full height. Run: node m-output-impedance-c.mjs
// The Sweep panel (whole), the Range panel (with a phase run on screen so the Phase axis section shows) and the View menu.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { helpers, profile } from './m-output-impedance-lib.mjs'

const FULL = { x: 0, y: 0, width: 1600, height: 900 }
const { browser, page, ids } = await launch({ reset: true })
const { out, park, press, waitBanner, waitFinished } = helpers(page)
try {
  await profile({ outputStage: 'SolidState', load: 'EightOhms' })
  await addMeasurement(ids.projectId, 'OutputImpedance', 'Output impedance')
  await openApp(page)
  await selectMeasurement(page, 'Output impedance')
  await park()
  await page.waitForTimeout(800)

  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(800)
  await shot(page, 'output-impedance-panel-full', FULL)
  await closeFlyout(page)

  // a quick referenced run for the Range panel's Phase axis section
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(600)
  await page.locator('label', { hasText: 'Right channel is reference' }).click()
  const box = page.locator('label', { hasText: 'Steps per octave' }).locator('input').first()
  await box.fill('1')
  await box.press('Tab')
  await closeFlyout(page)
  await press('Run sweep')
  await waitBanner()
  await api('POST', '/api/device/sim-profile', { load: 'FourOhms' })
  await press('Continue')
  await waitFinished()
  const phaseChip = page.getByRole('button', { name: 'Phase', exact: true }).first()
  if ((await phaseChip.getAttribute('aria-pressed')) !== 'true') await phaseChip.click()
  await page.waitForTimeout(500)

  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(800)
  await park()
  await shot(page, 'output-impedance-range', FULL)
  out('range panel:', await page.locator('body').innerText().then((t) => t.slice(0, 900)))
  await closeFlyout(page)

  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(800)
  await shot(page, 'output-impedance-display', FULL)
  await closeFlyout(page)

  await page.getByRole('button', { name: /^View$/ }).first().click()
  await page.waitForTimeout(600)
  await shot(page, 'output-impedance-view-menu', { x: 246, y: 58, width: 1354, height: 500 })
  await page.keyboard.press('Escape')
} finally {
  await profile({ outputStage: 'None', load: 'Open' }).catch(() => {})
  await browser.close()
}
