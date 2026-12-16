// THD vs amplitude, captures D: the results drawer opened (Live sweep with a pinned point, Readouts), and the
// output-power run drawn on the Output power axis. Raw captures only; m-thd-amplitude-crop.mjs crops them.
import { writeFileSync } from 'node:fs'
import { api } from './lib.mjs'
import { scrollDrawerIntoView } from './lib.mjs'
import { start, openSweepPanel, fillField, runSweep, closeFlyout } from './m-thd-amplitude-lib.mjs'

const HEIGHT = 1300
const { browser, page } = await start({ dut: 'SolidStateClipping', height: HEIGHT })
const raw = (name) => page.screenshot({ path: `out/raw-${name}.png` })
async function tryClick(locator, what) {
  try { await locator.first().click({ timeout: 4000 }) } catch (e) { console.log('could not click', what) }
}

try {
  await openSweepPanel(page)
  await fillField(page, 'Steps per octave', 3)
  await fillField(page, 'Averages per point', 1)
  await closeFlyout(page)

  // 1. The generator ladder, a pinned point, and the drawer opened (the column scrolls to it).
  console.log('clip run s', await runSweep(page))
  await page.mouse.move(900, 1280)
  const plot = await page.locator('.sweep-chart .u-over').first().boundingBox()
  await page.mouse.click(plot.x + plot.width * (Math.log10(0.75 / 0.001) / 4), plot.y + plot.height * 0.5)
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(700)
  await tryClick(page.getByRole('tab', { name: /^Live sweep/ }), 'live tab')
  await page.waitForTimeout(800)
  const open = await page.getByRole('button', { name: 'Close results' }).isVisible().catch(() => false)
  if (!open) await tryClick(page.getByRole('tab', { name: /^Live sweep/ }), 'live tab again')
  await scrollDrawerIntoView(page, 'Live sweep')
  await page.mouse.move(900, 1280)
  await raw('drawer-live')
  const tab = await page.getByRole('tab', { name: /^Live sweep/ }).first().boundingBox()
  console.log('tab', JSON.stringify(tab))
  await tryClick(page.getByRole('tab', { name: /^Readouts/ }), 'readouts tab')
  await scrollDrawerIntoView(page, 'Readouts')
  await page.mouse.move(900, 1280)
  await raw('drawer-readouts')

  // 2. DUT output power 5 mW - 200 mW, drawn against output power.
  await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0 }))
  await tryClick(page.getByRole('button', { name: 'Clear', exact: true }), 'clear')
  await openSweepPanel(page)
  await page.getByLabel('Level mode').selectOption({ label: 'DUT output power' })
  await page.waitForTimeout(400)
  await page.locator('label:has-text("Unit") select').first().selectOption({ label: 'mW' })
  await fillField(page, 'Start power', 5)
  await fillField(page, 'End power', 200)
  await closeFlyout(page)
  console.log('power run s', await runSweep(page, 240000))
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(700)
  try { await page.getByLabel('X axis').selectOption({ label: 'Output power' }) } catch (e) { console.log('x axis select failed') }
  await closeFlyout(page)
  await tryClick(page.getByRole('button', { name: /^Autofit$/ }), 'autofit')
  await page.mouse.move(900, 1280)
  await page.waitForTimeout(900)
  await raw('power-run-w')
  writeFileSync('out/data-power.json', JSON.stringify(await api('GET', '/api/sweep/status')))
} finally {
  await browser.close()
}
