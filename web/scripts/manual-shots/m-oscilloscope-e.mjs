// The Oscilloscope page's Reading over time example: the AC RMS of a -80 dBV tone on its noise, Trend then Distribution. About 1 minute.
import { launch, openApp, scrollDrawerIntoView } from './lib.mjs'
import { addScope, toneChannel, offChannel, selectMeasurement, runFor, shot, park, status } from './m-oscilloscope-lib.mjs'
import { openTab } from './state.mjs'

const { browser, page, ids } = await launch({ reset: true })
try {
  await addScope(ids.projectId, 'Trend', { accumulation: 'Normal', generator: { left: toneChannel(1000, -80), right: offChannel(), snapToBin: false }, triggerHysteresisV: 0.00005, chartVoltsPerDivision: 0.00005, chartMeasurements: ['acRms:ch0'] })
  await openApp(page)
  await page.waitForTimeout(1500)
  await selectMeasurement(page, 'Trend')
  await page.waitForTimeout(1500)
  await runFor(page, 9000)
  await openTab(page, 'Reading over time')
  await scrollDrawerIntoView(page, 'Reading over time')
  await park(page)
  await shot(page, 'oscilloscope-trend', { x: 246, y: 280, width: 1354, height: 540 })
  console.log((await page.locator('body').innerText()).split('Reading over time').slice(-1)[0].replace(/\s+/g, ' ').slice(0, 500))
  await page.getByRole('radio', { name: 'Distribution' }).first().click().catch(async () => { await page.getByText('Distribution', { exact: true }).first().click() })
  await page.waitForTimeout(800)
  await shot(page, 'oscilloscope-distribution', { x: 246, y: 280, width: 1354, height: 540 })
} finally {
  await browser.close()
}
