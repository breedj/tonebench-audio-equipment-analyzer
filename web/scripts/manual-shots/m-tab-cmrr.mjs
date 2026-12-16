// The CMRR page's Example 5 after the 2026-12-16 redesign of the Measurements tab, plus the two states
// the redesign is about: a run with the cable not moved (the red banner) and one with a floor-limited low end.
//   node m-tab-cmrr.mjs  -> out/cmrr-tab-valid.png, out/cmrr-tab-invalid.png, out/cmrr-tab-floor.png
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await api('PUT', '/api/config/output-connection', { balanced: false })
  await addMeasurement(ids.projectId, 'Cmrr', 'CMRR')
  await openApp(page)
  await selectMeasurement(page, 'CMRR')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(800)

  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }
  async function waitBanner(ms = 180000) {
    const t0 = Date.now()
    for (;;) {
      if (await page.locator('[data-cmrr-waiting]').count()) return
      if (Date.now() - t0 > ms) throw new Error('no banner: ' + (await strip()))
      await page.waitForTimeout(400)
    }
  }
  async function waitFinished(ms = 240000) {
    const t0 = Date.now()
    for (;;) {
      if (/Finished/.test(await strip())) break
      if (Date.now() - t0 > ms) throw new Error('never finished: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  const setBox = async (label, value) => {
    const box = page.locator('label', { hasText: label }).locator('input').first()
    await box.fill(String(value))
    await box.press('Tab')
  }
  async function configure(steps, cm) {
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(600)
    await setBox('Steps per octave', steps)
    await setBox(/^\s*Common-mode level\s*$/, cm)
    await closeFlyout(page)
  }
  async function run(recable) {
    await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
    await waitBanner()
    if (recable) await api('POST', '/api/device/sim-profile', { dut: 'BalancedInputCommonMode' })
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await waitFinished()
    await park()
  }
  async function takeTab(name) {
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await page.mouse.move(800, 20)
    await page.waitForTimeout(500)
    const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
    const panel = await page.locator('[data-cmrr-measurements]').boundingBox()
    out(name, await page.locator('[data-cmrr-measurements]').innerText())
    const x = Math.max(0, panel.x - 20)
    const y0 = Math.max(0, tab.y - 12)
    await shot(page, name, { x, y: y0, width: Math.min(1600 - x, 1354), height: Math.min(900 - y0, panel.y + panel.height - tab.y + 30) })
  }
  const clear = async () => {
    await page.getByRole('button', { name: 'Clear', exact: true }).first().click().catch(() => {})
    await page.waitForTimeout(600)
  }

  // Valid run at the panel's own defaults (the numbers the page's Examples 4 and 5 quote).
  await run(true)
  await takeTab('cmrr-tab-valid')
  await clear()
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' })

  // Cable not moved: the invalid run.
  await run(false)
  await takeTab('cmrr-tab-invalid')
  await clear()
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' })

  // Common mode lowered so the residue reaches the floor: bounds.
  await configure(2, -80)
  await run(true)
  await takeTab('cmrr-tab-floor')
} finally {
  await browser.close()
}
