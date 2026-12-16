// Exploration for the pot tracking page: the screen's panels, nothing run.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot } from './lib.mjs'
import { closeFlyout } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'PotTracking', 'Volume pot')
  await api('POST', '/api/device/sim-profile', { dut: 'StereoPotentiometer' })
  await openApp(page)
  await selectMeasurement(page, 'Volume pot')
  await page.mouse.move(800, 870)
  await page.screenshot({ path: 'out/pot-x-0.png' })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'out/pot-x-1.png' })
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'out/pot-x-2.png' })
  await closeFlyout(page)
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'out/pot-x-3.png' })
  await closeFlyout(page)
  await page.keyboard.press('Alt+4')
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'out/pot-x-4.png' })
  await closeFlyout(page)
} finally {
  await browser.close()
}
