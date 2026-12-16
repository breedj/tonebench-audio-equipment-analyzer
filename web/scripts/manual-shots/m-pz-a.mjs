// Pole-zero and |H(s)| manual pages, set A: the simulator's Butterworth low-pass.
// Takes about 3 minutes once it has the bench.
import { start, openRail, selectBy, fillBy, single, strip, shotChart, shotDrawer, drawerText, press, surface, setWindow, setCheck, viewMenuRadio, closeFlyout, openTab, scrollAllTop } from './m-pz-lib.mjs'

const { browser, page } = await start({ dut: 'ButterworthLowPass' })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/pz-fail-${name}.png` })
  }
}
try {
  await step('run', async () => {
    await openRail(page, 'Alt+1')
    await selectBy(page, 'Span (Hz)', '24000')
    await fillBy(page, 'Averages', 4)
    await closeFlyout(page)
    log('single:', await single(page))
    log('strip:', await strip(page))
    await setWindow(page, 100, 5000)
    await press(page, 'P/Z', 'radio')
    await openTab(page, 'Poles & zeros')
  })
  // ---- the delay still out ----
  await step('delay-out', async () => {
    log('DELAY OUT:', (await drawerText(page, 'Poles & zeros')).slice(0, 1500))
    await shotChart(page, 'pz-butter-delay-out')
    await shotDrawer(page, 'pz-butter-delay-out-panel', 'Poles & zeros')
  })
  // ---- the delay restored, automatic order, then 5 poles 0 zeros ----
  await step('restored', async () => {
    await scrollAllTop(page)
    await openRail(page, 'Alt+4')
    await setCheck(page, 'Restore removed delay', true)
    await closeFlyout(page)
    await page.waitForTimeout(800)
    log('RESTORED AUTO:', (await drawerText(page, 'Poles & zeros')).slice(0, 1500))
    await shotChart(page, 'pz-butter-auto')
    await shotDrawer(page, 'pz-butter-auto-panel', 'Poles & zeros')
    await scrollAllTop(page)
    await setCheck(page, 'Choose order automatically', false)
    await page.getByLabel('Poles', { exact: true }).fill('5')
    await page.getByLabel('Zeros', { exact: true }).fill('0')
    await page.getByLabel('Zeros', { exact: true }).press('Tab')
    await page.waitForTimeout(1200)
    log('RESTORED 5/0:', (await drawerText(page, 'Poles & zeros')).slice(0, 1800))
    await shotChart(page, 'pz-butter-restored')
    await shotDrawer(page, 'pz-butter-restored-panel', 'Poles & zeros')
  })
  await step('log', async () => {
    await scrollAllTop(page)
    await viewMenuRadio(page, 's-plane radius', 'Log')
    await shotChart(page, 'pz-butter-log')
    await viewMenuRadio(page, 's-plane radius', 'Linear')
  })
  await step('formula', async () => {
    await openTab(page, 'Transfer function')
    await page.waitForTimeout(600)
    log('FORMULA:', (await drawerText(page, 'Transfer function')).slice(0, 2000))
    await shotDrawer(page, 'sp-butter-formula', 'Transfer function')
  })
  // ---- |H(s)| ----
  await step('map', async () => {
    await scrollAllTop(page)
    await press(page, '|H(s)|', 'radio')
    await surface(page, 'Map')
    await page.waitForTimeout(800)
    await shotChart(page, 'sp-butter-map')
  })
  await step('relief', async () => {
    await surface(page, 'Relief')
    await page.waitForTimeout(800)
    await shotChart(page, 'sp-butter-relief')
  })
  await step('slice', async () => {
    await surface(page, 'Slice')
    await page.getByRole('button', { name: 'ζ + add', exact: true }).click()
    await page.keyboard.type('0.309')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    await shotChart(page, 'sp-butter-slice')
  })
} finally {
  await browser.close()
}
