// The Oscilloscope page's own import example: a push-pull EL84 amplifier's transient run (LTspice, 45 004 points).
// The file is a copy of docs/ltspice/EL84 PP/1. _EL84 PP lfb.raw in C:/Users/Public/Tonebench demo/simulations.
import { start, openFileBrowser, pickFile, waitInspected, bodyText, dialogBox, shot, OUT, scrollDrawerIntoView, openTab } from './m-simulation-import-lib.mjs'
import { selectMeasurement } from './lib.mjs'

const { browser, page } = await start()
try {
  await selectMeasurement(page, 'Scope 1 kHz')
  await page.getByRole('button', { name: 'Single', exact: true }).click()
  await page.waitForTimeout(5000)
  await openFileBrowser(page)
  await pickFile(page, 'EL84 push-pull amplifier - transient.raw')
  await waitInspected(page, 'Import simulated waveform')
  console.log((await bodyText(page)).split('Import simulated waveform')[1]?.slice(0, 1200))
  const b = await dialogBox(page, 'Import simulated waveform')
  const vw = page.viewportSize()
  const width = 1120
  const x = Math.max(0, Math.min(vw.width - width, b.x + b.width / 2 - width / 2))
  const y = Math.max(0, b.y - 24)
  await shot(page, 'oscilloscope-import-dialog', { x, y, width, height: Math.min(vw.height - y, b.height + 48) })
  await page.getByRole('button', { name: /^Import$/ }).click()
  await page.waitForTimeout(9000)
  await openTab(page, 'History')
  const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
  while (await eyes.count()) {
    await eyes.first().click()
    await page.waitForTimeout(600)
  }
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Autofit', exact: true }).first().click()
  await page.waitForTimeout(1200)
  await scrollDrawerIntoView(page, 'History')
  await page.mouse.move(800, 1090)
  await page.waitForTimeout(600)
  await shot(page, 'oscilloscope-import-result', { x: 250, y: 110, width: 1340, height: 900 })
} finally {
  await browser.close()
}
