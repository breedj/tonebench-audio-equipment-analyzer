// Helpers for the pole-zero and |H(s)| manual captures (m-pz-*.mjs). A copy of what the frequency-response
// captures need, so another script's edits cannot change these.
import { launch, api, openApp, selectMeasurement, shot, scrollAllTop, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

export const NAME = 'Frequency response'

export async function setDut(dut, sim = {}) {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None', ...sim })
}

/** Launches on a fresh bench with the simulator on this DUT and opens the demo project's Frequency response. */
export async function start({ dut, height = 1100 }) {
  const bench = await launch({ reset: true, width: 1600, height })
  await setDut(dut)
  await openApp(bench.page)
  await selectMeasurement(bench.page, NAME)
  return bench
}

export async function openRail(page, key) {
  await page.keyboard.press(key)
  await page.waitForTimeout(800)
}

const field = (page, label, tag) =>
  page.locator('label').filter({ hasText: new RegExp('^\\s*' + label.replace(/[()]/g, '\\$&') + '\\s*') }).locator(tag).first()
export async function selectBy(page, label, optionLabel) {
  await field(page, label, 'select').selectOption({ label: optionLabel })
  await page.waitForTimeout(250)
}
export async function fillBy(page, label, value) {
  const box = field(page, label, 'input')
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(250)
}

/** Presses Single and waits for the status strip to say it is done. Returns the seconds it took. */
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

export async function shotChart(page, name, extraBottom = 0) {
  await page.mouse.move(800, 1090)
  await scrollAllTop(page)
  await page.waitForTimeout(400)
  const b = await chartBox(page)
  if (!b) throw new Error('no chart card')
  return shot(page, name, { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 + extraBottom })
}

export async function press(page, name, role = 'button') {
  await page.getByRole(role, { name, exact: true }).first().click()
  await page.waitForTimeout(500)
}

export { launch, api, openApp, selectMeasurement, shot, scrollAllTop, closeFlyout, openTab, scrollDrawerIntoView }

/** The results drawer's box: the ancestor of the tab with this name that is wide and tall. */
export async function drawerBox(page, tabName) {
  return page.evaluate((n) => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim().startsWith(n))
    for (let e = tab; e; e = e.parentElement) {
      const r = e.getBoundingClientRect()
      if (r.width > 1100 && r.height > 250) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  }, tabName)
}

/** Takes the open drawer tab, scrolled into view. */
export async function shotDrawer(page, name, tabName) {
  await page.mouse.move(800, 1090)
  await scrollDrawerIntoView(page, tabName)
  await page.waitForTimeout(500)
  const b = await drawerBox(page, tabName)
  if (!b) throw new Error('no drawer')
  return shot(page, name, { x: b.x - 2, y: Math.max(0, b.y - 2), width: b.width + 4, height: Math.min(1100 - Math.max(0, b.y - 2), b.height + 4) })
}

export async function setCheck(page, label, on) {
  const box = page.getByLabel(label, { exact: false }).first()
  if ((await box.isChecked()) !== on) await box.setChecked(on, { force: true })
  await page.waitForTimeout(400)
}

/** The drawer's text, on one line. */
export async function drawerText(page, tabName) {
  return page.evaluate((n) => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim().startsWith(n))
    for (let e = tab; e; e = e.parentElement) {
      const r = e.getBoundingClientRect()
      if (r.width > 1100 && r.height > 250) return e.innerText.replace(/\s+/g, ' ')
    }
    return ''
  }, tabName)
}

/** Presses one of the |H(s)| chart's Surface buttons (Map, Relief, Slice). */
export async function surface(page, name) {
  await page.locator('[aria-label="Surface"]:visible').first().locator('button', { hasText: new RegExp('^\\s*' + name + '\\b') }).first().click()
  await page.waitForTimeout(800)
}

/** Sets the frequency window in the Range item's From and To boxes. */
export async function setWindow(page, from, to) {
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(800)
  for (const [label, value] of [['From', from], ['To', to]]) {
    const box = page.locator('label').filter({ hasText: new RegExp('^\\s*' + label + '\\s*') }).locator('input').first()
    await box.fill(String(value))
    await box.press('Tab')
    await page.waitForTimeout(300)
  }
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

/** Opens the View menu on the chart toolbar and presses one of its radios. */
export async function viewMenuRadio(page, groupLabel, radioName) {
  await page.getByRole('button', { name: /^View/ }).first().click()
  await page.waitForTimeout(400)
  await page.getByRole('radiogroup', { name: groupLabel }).getByRole('radio', { name: radioName, exact: true }).click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}
