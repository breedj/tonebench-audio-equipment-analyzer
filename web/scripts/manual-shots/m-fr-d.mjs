// Frequency response page, set D: importing an LTspice .ac sweep next to a measured tube amplifier curve.
import { start, openRail, selectBy, fillBy, single, autofit, shotChart, closeFlyout, openTab, scrollDrawerIntoView, scrollAllTop, shot } from './m-fr-lib.mjs'

const FILE = 'amplifier-ac.raw'
const { browser, page } = await start({ dut: 'TubeAmplifier' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try { await fn() } catch (e) { console.log('STEP FAILED', name, String(e.message).slice(0, 300)); await page.screenshot({ path: `out/fr-fail-${name}.png` }) }
}
try {
  await step('measure', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '96000')
    await selectBy(page, 'Smoothing', '1/12')
    await fillBy(page, 'Averages', 4)
    await closeFlyout(page)
    log('single:', await single(page))
    await autofit(page)
  })
  await step('import', async () => {
    await openTab(page, 'History')
    await scrollDrawerIntoView(page, 'History')
    await page.getByRole('button', { name: /Import sim/ }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: FILE }).dblclick()
    await page.waitForTimeout(3000)
    await page.screenshot({ path: 'out/fr-d-dialog.png', fullPage: false })
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('Import simulated response')
    log('DIALOG:', txt.slice(i, i + 1800))
  })
  await step('do-import', async () => {
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForTimeout(3500)
    await page.screenshot({ path: 'out/fr-d-after.png' })
    const txt = (await page.locator('body').innerText()).replace(/\s+/g, ' ')
    const i = txt.indexOf('From')
    log('HISTORY:', txt.slice(i, i + 600))
  })
} finally {
  await browser.close()
}
