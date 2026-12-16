// The Potentiometer tracking page's Measurements example after the 2026-12-16 redesign: the Stereo pot
// (turns itself), the default run (tone 1 kHz, -20 dBV, Reference At Run, +-1 dB down to -60 dB).
//   DARK=1 node m-tab-pot.mjs takes the dark theme (for looking, not for the manual)
//   node m-tab-pot.mjs  -> out/pot-tab.png (the Fail run), out/pot-tab-pass.png (the same run at +-2 dB; for looking)
import { launch, api, addMeasurement, openApp, selectMeasurement } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { takeTab } from './tab-lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const { browser, page, ids } = await launch({ reset: true, theme: process.env.DARK ? 'dark' : 'light' })
try {
  await addMeasurement(ids.projectId, 'PotTracking', 'Volume pot')
  await api('POST', '/api/device/sim-profile', { dut: 'StereoPotentiometer' })
  await openApp(page)
  await selectMeasurement(page, 'Volume pot')
  await page.mouse.move(800, 870)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await sleep(57000)
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await sleep(2000)
  await page.mouse.move(800, 870)
  await takeTab(page, 'pot-tab' + (process.env.DARK ? '-dark' : ''), '[data-pot-measurements]')

  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  const a = page.locator('label', { hasText: '± (dB)' }).locator('input')
  await a.fill('2')
  await a.press('Tab')
  await closeFlyout(page)
  await page.mouse.move(800, 870)
  await takeTab(page, 'pot-tab-pass' + (process.env.DARK ? '-dark' : ''), '[data-pot-measurements]')
} finally {
  await browser.close()
}
