// Helpers shared by the Frequency response manual captures (m-fr-*.mjs).
import { launch, api, openApp, selectMeasurement, cardBox, scrollTopOf, shot, scrollAllTop, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

export const NAME = 'Frequency response'

/** Launches on a fresh bench with the simulator on this DUT, opens the demo project's Frequency response. */
export async function start({ dut, height = 1100, sim = {} }) {
  const bench = await launch({ reset: true, width: 1600, height })
  await setDut(dut, sim)
  await openApp(bench.page)
  await selectMeasurement(bench.page, NAME)
  return bench
}

export async function setDut(dut, sim = {}) {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None', ...sim })
}

export async function openRail(page, key) {
  await page.keyboard.press(key)
  await page.waitForTimeout(800)
}

const lab = (page, label) => page.locator('label').filter({ hasText: new RegExp('^\\s*' + label.replace(/[()]/g, '\\$&')) }).first()
export async function selectBy(page, label, optionLabel) {
  await lab(page, label).locator('select').first().selectOption({ label: optionLabel })
  await page.waitForTimeout(250)
}
export async function fillBy(page, label, value) {
  const box = lab(page, label).locator('input').first()
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(250)
}

export const checkbox = (page, label) => page.locator('label').filter({ hasText: label }).locator('input[type=checkbox]').first()
export const textbox = (page, label) => lab(page, label).locator('input').first()

/** Presses Single and waits for the bar to be idle again. Returns the seconds it took. */
export async function single(page, maxMs = 150000) {
  const t0 = Date.now()
  await page.getByRole('button', { name: 'Single', exact: true }).click()
  await page.waitForTimeout(2500)
  for (;;) {
    const t = await page.locator('[data-chart-status-strip]').first().innerText()
    if (/Finished|Stopped/.test(t)) break
    if (Date.now() - t0 > maxMs) throw new Error('single did not finish: ' + t)
    await page.waitForTimeout(400)
  }
  await page.waitForTimeout(1500)
  return (Date.now() - t0) / 1000
}

export async function autofit(page) {
  await page.getByRole('button', { name: 'Autofit', exact: true }).first().click()
  await page.waitForTimeout(1000)
}

/** The text of the status strip, on one line. */
export async function strip(page) {
  return (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' ')
}

/** The chart card's box: from the status strip up through the plot. */
export async function chartBox(page) {
  return page.evaluate(() => {
    const strip = document.querySelector('[data-chart-status-strip]')
    for (let n = strip; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.height > 400 && r.width > 900) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  })
}

/** Takes the chart card, with a margin. */
export async function shotChart(page, name, extraBottom = 0) {
  await page.mouse.move(800, 1090)
  await scrollAllTop(page)
  await page.waitForTimeout(400)
  const b = await chartBox(page)
  if (!b) throw new Error('no chart card')
  return shot(page, name, { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 + extraBottom })
}

/** Presses a chip or radio on the chart by its accessible name. */
export async function press(page, name, role = 'button') {
  await page.getByRole(role, { name, exact: true }).first().click()
  await page.waitForTimeout(500)
}

/** The Measurements tab's text, on one line. */
export async function tabText(page) {
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ')
}

export { launch, api, openApp, selectMeasurement, cardBox, scrollTopOf, shot, scrollAllTop, closeFlyout, openTab, scrollDrawerIntoView }
