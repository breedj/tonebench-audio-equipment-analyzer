// Frequency response page, set E: an imported AC sweep drawn over a measured curve (Gain view).
import { start, openRail, selectBy, fillBy, single, autofit, shotChart, closeFlyout, openTab, scrollDrawerIntoView, scrollAllTop, shot } from './m-fr-lib.mjs'
import { showAllHistory } from './state.mjs'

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
    await openRail(page, 'Alt+4')
    await page.getByRole('button', { name: 'Gain (dB)', exact: true }).click()
    await closeFlyout(page)
    log('single:', await single(page))
  })
  await step('import', async () => {
    await openTab(page, 'History')
    await scrollDrawerIntoView(page, 'History')
    await page.getByRole('button', { name: /Import sim/ }).click()
    await page.waitForTimeout(1200)
    await page.getByRole('button', { name: 'amplifier-ac.raw' }).dblclick()
    await page.waitForTimeout(2500)
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await page.waitForTimeout(3500)
    await showAllHistory(page)
    await scrollAllTop(page)
    await autofit(page)
    await page.evaluate(() => document.activeElement?.blur())
    await shotChart(page, 'fr-import-overlay')
    await scrollDrawerIntoView(page, 'History')
    await page.waitForTimeout(500)
    const tab = page.getByRole('tab', { name: /History/ }).first()
    const b = await tab.boundingBox()
    await shot(page, 'fr-import-history', { x: 246, y: Math.max(0, b.y - 14), width: 1354, height: Math.min(300, 1024 - (b.y - 14)) })
    await page.screenshot({ path: 'out/fr-e-full.png' })
  })
} finally {
  await browser.close()
}
