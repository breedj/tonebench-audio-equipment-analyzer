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
    await closeFlyout(page)
  })
  await step('second-run', async () => {
    await api('PUT', '/api/config/external-gain', { leftDb: -20, rightDb: 0, unit: 'Db' })
    await scrollAllTop(page)
    log('single', await single(page), await strip(page))
    await press(page, 'Nyquist', 'radio')
    await setRestore(true)
    await autofit(page)
    log('NYQ', await chips())
  })
  await step('pin-nyquist', async () => {
    await pinAt(683, 679)
    await page.screenshot({ path: 'out/nyqb-diag-pin-nyquist.png' })
    await shotChart(page, 'nyq-second-pinned-nyquist')
    await page.mouse.click(300, 1090)
  })
  await step('docked', async () => {
    await viewMenu('Docked')
    await pinAt(683, 679)
    await shotChart(page, 'nyq-second-docked-nyquist')
    await page.mouse.click(300, 1090)
    await viewMenu('Floating')
  })
  await step('pin-nichols', async () => {
    await press(page, 'Nichols', 'radio')
    await autofit(page)
    await pinAt(720, 173)
    await page.screenshot({ path: 'out/nyqb-diag-pin-nichols.png' })
    await shotChart(page, 'nyq-second-pinned-nichols')
    await page.mouse.click(300, 1090)
  })
  await step('gain-range', async () => {
    await openRail(page, 'Alt+3')
    await page.getByLabel('Auto', { exact: true }).first().uncheck({ force: true })
    await page.waitForTimeout(400)
    const top = page.locator('label', { hasText: /^\s*Top\s*$/ }).locator('input').first()
    const bottom = page.locator('label', { hasText: /^\s*Bottom\s*$/ }).locator('input').first()
    await top.fill('10')
    await top.press('Tab')
    await bottom.fill('-10')
    await bottom.press('Tab')
    await page.waitForTimeout(600)
    await shotFlyout('nyq-second-gain-range')
    await closeFlyout(page)
    await shotChart(page, 'nyq-second-gain-range-nichols')
    await openRail(page, 'Alt+3')
    await page.getByLabel('Auto', { exact: true }).first().check({ force: true })
    await closeFlyout(page)
  })

  // ---- the Butterworth, with the stopband left out of the frequency window ----
  await step('butter', async () => {
    await setDut('ButterworthLowPass')
    await press(page, 'Bode', 'radio')
    log('butter single', await single(page), await strip(page))
    await openRail(page, 'Alt+3')
    const to = page.locator('label', { hasText: /^\s*To\s*$/ }).locator('input').first()
    await to.fill('8000')
    await to.press('Tab')
    await page.waitForTimeout(500)
    await closeFlyout(page)
    await press(page, 'Nichols', 'radio')
    await autofit(page)
    log('butter NICH 8k', await chips())
    await shotChart(page, 'nyq-butter-8k-nichols')
    await press(page, 'Nyquist', 'radio')
    await autofit(page)
    log('butter NYQ 8k', await chips())
    await shotChart(page, 'nyq-butter-8k-nyquist')
  })
  await step('butter-db', async () => {
    await openRail(page, 'Alt+4')
    const dbRadio = page.getByRole('radio', { name: 'dB', exact: true }).first()
    await dbRadio.click()
    await page.waitForTimeout(600)
    await shotFlyout('nyq-butter-db-display')
    await closeFlyout(page)
    await autofit(page)
    log('butter db', await chips())
    await shotChart(page, 'nyq-butter-db-nyquist')
  })
} finally {
  await api('PUT', '/api/config/external-gain', { leftDb: 0, rightDb: 0, unit: 'Db' }).catch(() => {})
  await browser.close()
}
