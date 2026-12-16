// The Monitor page's Example 2 after the 2026-12-16 redesign of the Measurements tab: the Warming amplifier
// watched for one minute (Duration 1 min, the other settings at their defaults).
//   node m-tab-monitor.mjs  -> out/monitor-tab.png
import { launch, api, addMeasurement, openApp, selectMeasurement } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { takeTab } from './tab-lib.mjs'

const { browser, page, ids } = await launch({ reset: true, height: 1250 })
try {
  await addMeasurement(ids.projectId, 'Monitor', 'Short monitor')
  await api('POST', '/api/device/sim-profile', { dut: 'WarmingAmplifier' })
  await openApp(page)
  await selectMeasurement(page, 'Short monitor')
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  const dur = page.locator('label', { hasText: 'Duration (min)' }).locator('input')
  await dur.fill('1')
  await dur.press('Tab')
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const t0 = Date.now()
  await page.waitForTimeout(8000)
  for (;;) {
    if (/Finished/.test(await page.locator('body').innerText())) break
    if (Date.now() - t0 > 150000) throw new Error('run did not finish')
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(1500)
  await page.mouse.move(800, 870)
  await takeTab(page, 'monitor-tab', '[data-monitor-measurements]')
} finally {
  await browser.close()
}
