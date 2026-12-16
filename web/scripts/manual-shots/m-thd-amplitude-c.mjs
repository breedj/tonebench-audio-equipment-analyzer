// THD vs amplitude, captures C: the results drawer (Live sweep, Readouts) on the solid-state run, and the
// numbers of the three DUT runs from the sweep status, so the page quotes only what was measured.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { start, openSweepPanel, fillField, runSweep, closeFlyout } from './m-thd-amplitude-lib.mjs'

const HEIGHT = 1800
const { browser, page } = await start({ dut: 'SolidStateClipping', height: HEIGHT })
const raw = (name) => page.screenshot({ path: `out/raw-${name}.png` })
const profile = (dut) => api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None' })
async function tryClick(locator, what) {
  try { await locator.first().click({ timeout: 4000 }) } catch (e) { console.log('could not click', what) }
}
const dump = async (name) => writeFileSync(`out/data-${name}.json`, JSON.stringify(await api('GET', '/api/sweep/status')))

try {
  await openSweepPanel(page)
  await fillField(page, 'Steps per octave', 3)
  await fillField(page, 'Averages per point', 1)
  await closeFlyout(page)

  console.log('clip run s', await runSweep(page))
  await dump('clip')
  await page.mouse.move(900, 1750)
  const plot = await page.locator('.sweep-chart .u-over').first().boundingBox()
  const x = plot.x + plot.width * (Math.log10(0.75 / 0.001) / 4)
  await page.mouse.click(x, plot.y + plot.height * 0.5)
  await page.mouse.move(900, 1750)
  await page.waitForTimeout(900)
  await tryClick(page.getByRole('tab', { name: /^Live sweep/ }), 'live tab')
  await page.waitForTimeout(900)
  const open = await page.getByRole('button', { name: 'Close results' }).isVisible().catch(() => false)
  if (!open) await tryClick(page.getByRole('tab', { name: /^Live sweep/ }), 'live tab again')
  await page.waitForTimeout(900)
  await page.mouse.move(900, 1750)
  await raw('drawer-live')
  await tryClick(page.getByRole('tab', { name: /^Readouts/ }), 'readouts tab')
  await page.waitForTimeout(900)
  await page.mouse.move(900, 1750)
  await raw('drawer-readouts')

  await tryClick(page.getByRole('button', { name: 'Clear', exact: true }), 'clear')
  await profile('ClassAbCrossover')
  console.log('class ab run s', await runSweep(page))
  await dump('classab')

  await tryClick(page.getByRole('button', { name: 'Clear', exact: true }), 'clear')
  await profile('TriodeSingleEnded')
  console.log('triode run s', await runSweep(page))
  await dump('triode')
} finally {
  await browser.close()
}
