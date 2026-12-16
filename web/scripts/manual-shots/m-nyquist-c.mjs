// Nyquist / Nichols manual pages, second set: the cursor readout, a hand-set gain range, and the Butterworth
// with a frequency window that leaves out the stopband. Same bench as m-nyquist.mjs (Ext. gain Left -20 dB).
import { start, openRail, single, autofit, strip, press, closeFlyout, setDut, api, shotChart, shot, scrollAllTop, chartBox } from './m-fr-lib.mjs'

const { browser, page } = await start({ dut: 'SecondOrderLowPass', height: 1100 })
const log = (...a) => console.log(...a)
async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 300))
    await page.screenshot({ path: `out/nyqb-fail-${name}.png` })
  }
}
async function sel(label, optionLabel) {
  await page.locator('label', { hasText: label }).locator('select').first().selectOption({ label: optionLabel })
  await page.waitForTimeout(250)
}
async function fill(label, value) {
  const box = page.locator('label', { hasText: label }).locator('input').first()
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(250)
}
async function chips() {
  const t = (await page.locator('[data-response-readouts]').innerText()).replace(/\s+/g, ' ')
  const a = (await page.locator('aside').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
  return t + ' || ' + a
}
async function setRestore(on) {
  await openRail(page, 'Alt+4')
  const r = page.getByLabel('Restore removed delay').first()
  if (on) await r.check({ force: true })
  else await r.uncheck({ force: true })
  await closeFlyout(page)
}
async function shotFlyout(name) {
  await page.mouse.move(800, 1090)
  await page.waitForTimeout(500)
  return shot(page, name, { x: 247, y: 118, width: 1321, height: 845 })
}
async function viewMenu(radioName) {
  await page.locator('button[aria-haspopup="menu"]', { hasText: 'View' }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('radio', { name: radioName, exact: true }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}
/** Hovers a point given in the coordinates of a shotChart picture, and clicks to pin the readout. */
async function pinAt(cx, cy) {
  const b = await chartBox(page)
  const x = b.x - 2 + cx
  const y = b.y - 2 + cy
  await page.mouse.move(x - 30, y - 20)
  await page.mouse.move(x, y, { steps: 6 })
  await page.waitForTimeout(500)
  await page.mouse.click(x, y)
  await page.waitForTimeout(700)
}
async function unpin() {
  await page.keyboard.press('Escape')
  await page.mouse.move(800, 1090)
  await page.waitForTimeout(400)
}
try {
  await step('settings', async () => {
    await openRail(page, 'Alt+1')
    await sel('Set generator by', 'Input voltage')
    await fill('Amplitude', -20)
    await sel('Span (Hz)', '24000')
    await fill('Averages', 4)
    await page.waitForTimeout(500)
    await page.screenshot({ path: 'out/nyqc-diag-settings.png' })
    await closeFlyout(page)
  })
  await step('butter', async () => {
    await api('PUT', '/api/config/external-gain', { leftDb: -20, rightDb: 0, unit: 'Db' })
    await setDut('ButterworthLowPass')
    await scrollAllTop(page)
    log('butter single', await single(page), await strip(page))
    await press(page, 'Nichols', 'radio')
    await setRestore(true)
    await openRail(page, 'Alt+3')
    const to = page.getByLabel('Frequency axis to', { exact: true }).first()
    await to.fill('8000')
    await to.press('Tab')
    await page.waitForTimeout(600)
    await page.screenshot({ path: 'out/nyqc-diag-range.png' })
    await closeFlyout(page)
    await page.waitForTimeout(800)
    log('butter NICH 8k', await chips())
    await shotChart(page, 'nyq-butter-8k-nichols')
    await press(page, 'Nyquist', 'radio')
    await page.waitForTimeout(800)
    await shotChart(page, 'nyq-butter-8k-nyquist')
  })
} finally {
  await api('PUT', '/api/config/external-gain', { leftDb: 0, rightDb: 0, unit: 'Db' }).catch(() => {})
  await browser.close()
}
