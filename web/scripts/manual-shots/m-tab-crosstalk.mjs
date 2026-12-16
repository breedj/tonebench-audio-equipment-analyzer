// The Crosstalk page's Example 2 after the 2026-12-16 redesign of the Measurements tab: Straight wire, the
// simulator's coupling off so every point reads the floor, Both directions, 3 steps per octave (the defaults).
//   node m-tab-crosstalk.mjs  -> out/crosstalk-tab.png (all floor), out/crosstalk-tab-measured.png (coupling on; for looking)
import { launch, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { takeTab } from './tab-lib.mjs'

const { browser, page, ids } = await launch({ reset: true })
try {
  await api('POST', '/api/device/sim-profile', { crosstalkEnabled: false })
  await addMeasurement(ids.projectId, 'Crosstalk', 'Crosstalk')
  await openApp(page)
  await selectMeasurement(page, 'Crosstalk')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(1000)

  async function runAndWait(ms = 240000) {
    await page.getByRole('button', { name: 'Run sweep' }).click()
    await page.waitForTimeout(2500)
    const t0 = Date.now()
    for (;;) {
      if (await page.getByRole('button', { name: 'Run sweep' }).isEnabled().catch(() => false)) break
      if (Date.now() - t0 > ms) throw new Error('run too long')
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  async function both() {
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(800)
    const sel = page.locator('select').filter({ has: page.locator('option', { hasText: 'Left → right' }) }).first()
    const opts = await sel.locator('option').allInnerTexts()
    console.log('direction options', opts.join(' | '))
    await sel.selectOption({ label: opts.find((o) => /both/i.test(o)) })
    await page.keyboard.press('Escape')
    await page.waitForTimeout(500)
  }
  await both()
  await runAndWait()
  await page.mouse.move(800, 885)
  await takeTab(page, 'crosstalk-tab', '[data-crosstalk-measurements]')
  await page.getByRole('tab', { name: /Measurements/ }).first().click()
  await page.waitForTimeout(400)

  await api('POST', '/api/device/sim-profile', { crosstalkEnabled: true })
  await runAndWait()
  await page.mouse.move(800, 885)
  await takeTab(page, 'crosstalk-tab-measured', '[data-crosstalk-measurements]')
} finally {
  await api('POST', '/api/device/sim-profile', { crosstalkEnabled: false }).catch(() => {})
  await browser.close()
}
