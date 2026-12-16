// The Input-referred noise page's Example 5 after the 2026-12-16 redesign of the Measurements tab.
//   node m-tab-input-noise.mjs  -> out/input-noise-tab.png (the defaults run), out/input-noise-tab-floor.png (the floor measured too)
import { launch, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'
import { takeTab } from './tab-lib.mjs'

const { browser, page, ids } = await launch({ reset: true, height: 1300 })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await api('POST', '/api/device/sim-profile', { dut: 'PhonoRiaa' })
  await addMeasurement(ids.projectId, 'InputNoise', 'Input noise')
  await openApp(page)
  await selectMeasurement(page, 'Input noise')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(1200)

  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  async function waitBanner(re, ms = 120000) {
    const t0 = Date.now()
    for (;;) {
      const n = await page.locator('[data-input-noise-waiting]').count()
      if (n && re.test(await page.locator('[data-input-noise-waiting]').innerText())) return
      if (Date.now() - t0 > ms) throw new Error('no banner ' + re)
      await page.waitForTimeout(400)
    }
  }
  async function waitFinished(ms = 180000) {
    const t0 = Date.now()
    for (;;) {
      if (/Finished/.test(await strip())) break
      if (Date.now() - t0 > ms) throw new Error('never finished: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  const press = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(300) }
  await press('Run')
  await waitBanner(/Unplug/)
  await press('Continue')
  await waitFinished()
  await park()
  await takeTab(page, 'input-noise-tab', '[data-input-noise-measurements]')

  await press('Clear')
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await page.locator('label', { hasText: 'Measure the analyzer floor too' }).click()
  await closeFlyout(page)
  await press('Run')
  await waitBanner(/Unplug/)
  await press('Continue')
  await waitBanner(/Short the analyzer/)
  await press('Continue')
  await waitFinished()
  await park()
  await takeTab(page, 'input-noise-tab-floor', '[data-input-noise-measurements]')
} finally {
  await browser.close()
}
