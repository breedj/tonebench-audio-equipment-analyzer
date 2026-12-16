// Helpers shared by the Impedance manual captures (m-impedance-*.mjs).
import { launch, api, openApp, selectMeasurement, addMeasurement, cardBox, scrollTopOf, shot, scrollAllTop, scrollDrawerIntoView, OUT } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

export const NAME = 'Impedance'

/** The simulator on this DUT, with noise on and everything else at its default. */
export async function setDut(dut, sim = {}) {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None', ...sim })
}

/** Launches on a fresh bench with an Impedance measurement added, opens the app on it. */
export async function start({ dut = 'ImpedanceResistive', height = 1100 } = {}) {
  const bench = await launch({ reset: true, width: 1600, height })
  await addMeasurement(bench.ids.projectId, 'Impedance', NAME)
  await setDut(dut)
  await openApp(bench.page)
  await selectMeasurement(bench.page, NAME)
  return bench
}

export async function openRail(page, key) {
  await page.keyboard.press(key)
  await page.waitForTimeout(800)
}

function labelRe(label) {
  return new RegExp('^\\s*' + label.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c))
}

export async function selectBy(page, label, optionLabel) {
  await page.locator('label').filter({ hasText: labelRe(label) }).locator('select').first().selectOption({ label: optionLabel })
  await page.waitForTimeout(250)
}

export async function fillBy(page, label, value) {
  const box = page.locator('label').filter({ hasText: labelRe(label) }).locator('input').first()
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(250)
}

/** The text of the status strip, on one line. */
export async function strip(page) {
  return (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' ')
}

/** Waits until a run has started and then ended: the Stop button goes live, then dead again. */
export async function waitDone(page, maxMs = 180000) {
  const t0 = Date.now()
  const stop = page.getByRole('button', { name: 'Stop', exact: true }).first()
  for (let i = 0; i < 30 && !(await stop.isEnabled().catch(() => false)); i++) await page.waitForTimeout(200)
  for (;;) {
    if (!(await stop.isEnabled().catch(() => false))) break
    if (Date.now() - t0 > maxMs) throw new Error('run did not finish: ' + (await strip(page)))
    await page.waitForTimeout(400)
  }
  await page.waitForTimeout(1500)
  return (Date.now() - t0) / 1000
}

/** Presses Single and waits for the end of the run. */
export async function single(page, maxMs = 180000) {
  await page.getByRole('button', { name: 'Single', exact: true }).click()
  return waitDone(page, maxMs)
}

export async function autofit(page) {
  await page.getByRole('button', { name: 'Autofit', exact: true }).first().click()
  await page.waitForTimeout(1000)
}

/** The chart card's box: from the status strip down through the plot. */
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

export async function bodyText(page) {
  return (await page.locator('body').innerText()).replace(/\s+/g, ' ')
}

export { launch, api, openApp, selectMeasurement, addMeasurement, cardBox, scrollTopOf, shot, scrollAllTop, scrollDrawerIntoView, closeFlyout, openTab, OUT }
