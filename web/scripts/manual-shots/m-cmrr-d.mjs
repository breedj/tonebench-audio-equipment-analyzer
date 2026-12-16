// The CMRR page's defaults run again, for the CMRR view and the drawer tabs cropped from the tab strip down.
// Differential pass on Straight wire, Continue after switching the DUT to "Balanced input, common mode". About 2 minutes.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await addMeasurement(ids.projectId, 'Cmrr', 'CMRR')
  await openApp(page)
  await selectMeasurement(page, 'CMRR')
  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }
  await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
  for (;;) { if (await page.locator('[data-cmrr-waiting]').count()) break; await page.waitForTimeout(400) }
  await api('POST', '/api/device/sim-profile', { dut: 'BalancedInputCommonMode' })
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  for (;;) { if (/Finished/.test(await strip())) break; await page.waitForTimeout(500) }
  await page.waitForTimeout(1500)
  await park()
  await shot(page, 'cmrr-result', CARD)
  out('chips:', await page.locator('[data-cmrr-readouts]').innerText())
  const st = await api('GET', '/api/cmrr/status')
  out('cmrr:', st.curves.left.differentialGainDb.map((d, i) => `${st.curves.freqHz[i].toFixed(1)}:${(d - st.curves.left.commonModeGainDb[i]).toFixed(2)}`).join(' '))

  async function crop(name, panelSel, extra) {
    await page.mouse.move(800, 20)
    await page.waitForTimeout(500)
    const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
    const panel = await page.locator(panelSel).first().boundingBox()
    await shot(page, name, { x: 246, y: tab.y - 12, width: 1354, height: Math.min(panel.y + panel.height - tab.y + extra, 900 - tab.y + 12) })
  }
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await crop('cmrr-measurements', '[data-cmrr-measurements]', 40)

  await page.getByRole('button', { name: /Save CMRR result/ }).click()
  await page.waitForTimeout(700)
  await page.locator('dialog[open] input[type="text"]').first().fill('Simulator CMRR, defaults')
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1200)
  await openTab(page, 'History')
  await scrollDrawerIntoView(page, 'History')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  const tab = await page.getByRole('tab', { name: /History/ }).first().boundingBox()
  await shot(page, 'cmrr-history', { x: 246, y: tab.y - 12, width: 1354, height: Math.min(200, 900 - tab.y + 12) })
} finally {
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
