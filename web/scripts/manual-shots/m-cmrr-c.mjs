// The CMRR page's balanced-output example: output set to balanced (OUT+ and OUT-), 2 steps per octave, defaults otherwise.
// Takes the Sweep panel with its balanced note, the finished chart, and the Measurements tab with its footer. About 1 minute.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const TALL = { x: 0, y: 58, width: 1600, height: 640 }

const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await api('PUT', '/api/config/output-connection', { balanced: true })
  await addMeasurement(ids.projectId, 'Cmrr', 'CMRR')
  await openApp(page)
  await selectMeasurement(page, 'CMRR')
  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(600)
  const box = page.locator('label', { hasText: 'Steps per octave' }).locator('input').first()
  await box.fill('2'); await box.press('Tab')
  await page.waitForTimeout(400)
  await shot(page, 'cmrr-balanced-panel', TALL)
  await closeFlyout(page)
  await park()
  await page.getByRole('button', { name: 'Run sweep', exact: true }).click()
  for (;;) { if (await page.locator('[data-cmrr-waiting]').count()) break; await page.waitForTimeout(400) }
  await api('POST', '/api/device/sim-profile', { dut: 'BalancedInputCommonMode' })
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  for (;;) { if (/Finished/.test(await strip())) break; await page.waitForTimeout(500) }
  await page.waitForTimeout(1500)
  await park()
  await shot(page, 'cmrr-balanced', CARD)
  out('chips:', await page.locator('[data-cmrr-readouts]').innerText())
  const st = await api('GET', '/api/cmrr/status')
  out('drive:', `${st.commonModeDriveDbv} balanced=${st.outputBalanced} ranges ${st.differentialInputRangeDbv}/${st.commonModeInputRangeDbv}`)
  out('strip:', await strip())
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  const panel = await page.locator('[data-cmrr-measurements]').boundingBox()
  await shot(page, 'cmrr-balanced-table', { x: 246, y: tab.y - 12, width: 1354, height: panel.y + panel.height - tab.y + 40 })
  out('table:', await page.locator('[data-cmrr-measurements]').innerText())
} finally {
  await api('PUT', '/api/config/output-connection', { balanced: false }).catch(() => {})
  await api('POST', '/api/device/sim-profile', { dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
