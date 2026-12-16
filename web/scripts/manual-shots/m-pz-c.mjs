// Pole-zero and |H(s)| manual pages, set C: the simulator's band-pass (Q 20 at 1 kHz).
import { start, openRail, selectBy, fillBy, single, strip, shotChart, shotDrawer, drawerText, press, surface, setWindow, setCheck, closeFlyout, openTab, scrollAllTop } from './m-pz-lib.mjs'

const { browser, page } = await start({ dut: 'BandpassFilter' })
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
  await step('setup', async () => {
    await openRail(page, 'Alt+1')
    const opts = await page.locator('label').filter({ hasText: /^\s*Smoothing/ }).locator('option').allInnerTexts()
    log('smoothing options:', opts.join(' | '))
    const modes = await page.locator('label').filter({ hasText: /^\s*Set generator by/ }).locator('option').allInnerTexts()
    log('generator modes:', modes.join(' | '))
    await selectBy(page, 'Set generator by', modes.find((m) => /Generator/i.test(m)))
    await selectBy(page, 'Span (Hz)', '24000')
    await fillBy(page, 'Averages', 4)
    await page.screenshot({ path: 'out/pz-c-gen.png' })
    await closeFlyout(page)
  })
  await step('run', async () => {
    log('single bandpass:', await single(page))
    log('strip:', await strip(page))
    await setWindow(page, 700, 1400)
    await press(page, 'P/Z', 'radio')
    await openRail(page, 'Alt+4')
    await setCheck(page, 'Restore removed delay', true)
    await closeFlyout(page)
    await openTab(page, 'Poles & zeros')
    await page.waitForTimeout(1200)
    log('BANDPASS AUTO:', (await drawerText(page, 'Poles & zeros')).slice(0, 1800))
  })
  await step('orders', async () => {
    await setCheck(page, 'Choose order automatically', false)
    await page.getByLabel('Poles', { exact: true }).fill('2')
    await page.getByLabel('Zeros', { exact: true }).fill('1')
    await page.getByLabel('Zeros', { exact: true }).press('Tab')
    await page.waitForTimeout(1200)
    log('BANDPASS 2/1:', (await drawerText(page, 'Poles & zeros')).slice(0, 1800))
    await shotChart(page, 'pz-bandpass')
    await shotDrawer(page, 'pz-bandpass-panel', 'Poles & zeros')
  })
  await step('surface', async () => {
    await scrollAllTop(page)
    await press(page, '|H(s)|', 'radio')
    await surface(page, 'Relief')
    await shotChart(page, 'sp-bandpass-relief')
    await surface(page, 'Slice')
    await page.getByRole('button', { name: 'ζ + add', exact: true }).click()
    await page.keyboard.type('0.025')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    await shotChart(page, 'sp-bandpass-slice')
    await surface(page, 'Map')
    await shotChart(page, 'sp-bandpass-map')
  })
} finally {
  await browser.close()
}
