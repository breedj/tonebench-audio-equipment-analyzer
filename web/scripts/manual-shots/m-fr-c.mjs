// Frequency response page, set C: the tube amplifier against the Peak reference (with Autofit after the switch),
// then importing an LTspice .ac sweep (the push-pull amplifier fixture, copied to the public demo folder).
import { start, openRail, selectBy, fillBy, single, autofit, shotChart, press, closeFlyout, openTab, scrollDrawerIntoView, scrollAllTop, shot } from './m-fr-lib.mjs'

const FILE = 'C:/Users/Public/Tonebench demo/amplifier-ac.raw'
const { browser, page } = await start({ dut: 'TubeAmplifier' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/fr-fail-${name}.png` })
  }
}
try {
  await step('tube', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '96000')
    await selectBy(page, 'Smoothing', '1/12')
    await fillBy(page, 'Averages', 4)
    await closeFlyout(page)
    log('single tube:', await single(page))
    await autofit(page)
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    const sel = page.locator('select').filter({ has: page.locator('option', { hasText: 'Passband median' }) }).first()
    await sel.selectOption({ label: 'Peak' })
    await page.waitForTimeout(1200)
    await scrollAllTop(page)
    await autofit(page)
    await page.evaluate(() => document.activeElement?.blur())
    await shotChart(page, 'fr-tube-peak')
    await sel.selectOption({ label: 'Passband median' })
    await page.waitForTimeout(800)
    await autofit(page)
    await page.evaluate(() => document.activeElement?.blur())
    await shotChart(page, 'fr-tube-passband')
  })

  await step('open-history', async () => {
    await scrollAllTop(page)
    await openTab(page, 'History')
    await scrollDrawerIntoView(page, 'History')
    await page.waitForTimeout(500)
    await page.screenshot({ path: 'out/fr-c-history.png' })
  })
  await step('import-click', async () => {
    await page.getByRole('button', { name: /Import sim/ }).click()
    await page.waitForTimeout(1200)
    await page.screenshot({ path: 'out/fr-c-browser.png' })
    const path = page.locator('dialog[open] input[type="text"]').first()
    await path.fill(FILE)
    await path.press('Enter')
    await page.waitForTimeout(2500)
    await page.screenshot({ path: 'out/fr-c-dialog.png' })
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('Import simulated response')
    log('DIALOG:', txt.slice(i, i + 1500))
  })
  await step('import-do', async () => {
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForTimeout(3000)
    await page.screenshot({ path: 'out/fr-c-after-import.png' })
  })
} finally {
  await browser.close()
}
