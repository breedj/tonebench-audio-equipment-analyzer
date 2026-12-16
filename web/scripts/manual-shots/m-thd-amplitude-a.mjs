// THD vs amplitude, captures A: the Sweep panel, then three DUTs on the generator-voltage ladder
// (solid state, Class AB, SE triode). One launch, one lock. Raw viewport PNGs are saved too, so the
// crops can be redone without running the sweeps again (m-thd-amplitude-crop.mjs).
import { api } from './lib.mjs'
import { start, openSweepPanel, fillField, runSweep, closeFlyout, openTab } from './m-thd-amplitude-lib.mjs'

const HEIGHT = 1300
const { browser, page } = await start({ dut: 'SolidStateClipping', height: HEIGHT })
const raw = (name) => page.screenshot({ path: `out/raw-${name}.png` })
const profile = (dut) => api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None' })
async function tryClick(locator, what) {
  try { await locator.first().click({ timeout: 4000 }) } catch (e) { console.log('could not click', what) }
}

try {
  // 1. The Sweep panel with the two settings changed from the defaults.
  await openSweepPanel(page)
  await fillField(page, 'Steps per octave', 3)
  await fillField(page, 'Averages per point', 1)
  await page.mouse.move(900, 1250)
  await raw('panel')
  await closeFlyout(page)

  // 2. Solid state, the whole ladder 1 mV - 1 V.
  console.log('clip run s', await runSweep(page))
  await page.mouse.move(900, 1280)
  await tryClick(page.getByTitle('Draw Noise.'), 'noise chip')
  await tryClick(page.getByTitle('Draw THD+N.'), 'thdn chip')
  await openTab(page, 'Live sweep')
  await page.waitForTimeout(800)
  await raw('clip-voltage')
  // Pin the point nearest the knee: click the chart at about 0.75 V.
  const plot = await page.locator('.sweep-chart .u-over').first().boundingBox()
  console.log('plot', JSON.stringify(plot))
  if (plot) {
    // x axis 0.001 .. 10 V, log: 0.75 V is 2.875 decades of 4.
    const x = plot.x + plot.width * (Math.log10(0.75 / 0.001) / 4)
    await page.mouse.click(x, plot.y + plot.height * 0.5)
    await page.mouse.move(900, 1280)
    await page.waitForTimeout(900)
  }
  await raw('clip-pinned')
  // Same data on the output-power axis.
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(700)
  try { await page.getByLabel('X axis').selectOption({ label: 'Output power' }) } catch (e) { console.log('x axis select failed') }
  await closeFlyout(page)
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(700)
  await raw('clip-power')
  // And as SINAD.
  await tryClick(page.getByRole('radio', { name: 'SINAD' }), 'sinad radio')
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(700)
  await raw('clip-sinad')
  // Back to the percent unit and the voltage axis.
  await tryClick(page.getByRole('radio', { name: '%' }), 'percent radio')
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  try { await page.getByLabel('X axis').selectOption({ label: 'Output voltage' }) } catch (e) {}
  await closeFlyout(page)

  // 3. Class AB.
  await tryClick(page.getByRole('button', { name: 'Clear', exact: true }), 'clear')
  await profile('ClassAbCrossover')
  console.log('class ab run s', await runSweep(page))
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(800)
  await raw('classab')

  // 4. SE triode.
  await tryClick(page.getByRole('button', { name: 'Clear', exact: true }), 'clear')
  await profile('TriodeSingleEnded')
  console.log('triode run s', await runSweep(page))
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(800)
  await raw('triode')
} finally {
  await browser.close()
}
