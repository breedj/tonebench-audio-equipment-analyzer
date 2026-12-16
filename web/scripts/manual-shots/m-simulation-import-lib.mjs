// Helpers shared by the "Importing a simulation" manual captures (m-simulation-import*.mjs).
// The simulation files live in C:/Users/Public/Tonebench demo/simulations (copies of the project's own
// docs/ltspice fixtures, renamed so no personal path shows on screen).
import { launch, openApp, selectMeasurement, addMeasurement, api, shot, OUT, scrollDrawerIntoView, scrollAllTop } from './lib.mjs'
import { openTab, closeFlyout } from './state.mjs'

export { shot, OUT, scrollDrawerIntoView, scrollAllTop, openTab, closeFlyout, api }
export const DIR = 'C:\\Users\\Public\\Tonebench demo\\simulations'
export const DEMO = 'C:\\Users\\Public\\Tonebench demo'

export async function start({ kinds = [], height = 1100, width = 1600 } = {}) {
  const bench = await launch({ reset: true, width, height })
  const ids = {}
  for (const [kind, name] of kinds) ids[name] = await addMeasurement(bench.ids.projectId, kind, name)
  await openApp(bench.page)
  return bench
}

export const bodyText = (page) => page.locator('body').innerText()

/** Opens History, presses Import sim…, types the folder, picks the file. Leaves the file browser open when `pick` is false. */
export async function openFileBrowser(page, dir = DIR) {
  await openTab(page, 'History')
  await page.getByRole('button', { name: /Import sim/ }).first().click()
  await page.waitForTimeout(1200)
  const box = page.locator('dialog[open] input[type="text"], [role=dialog] input[type="text"]').first()
  await box.fill(dir)
  await box.press('Enter')
  await page.waitForTimeout(1500)
}

export async function pickFile(page, name) {
  await page.getByText(name, { exact: true }).first().click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.waitForTimeout(2000)
}

/** Waits until the dialog has read the file (the busy note is gone or the Import button is enabled). */
export async function waitInspected(page, heading, maxMs = 180000) {
  const t0 = Date.now()
  for (;;) {
    const ok = await page.locator('h2', { hasText: heading }).first().isVisible().catch(() => false)
    const readInfo = await page.getByText(/Simulator rate|Stored at|Density|Sweep\b/).first().isVisible().catch(() => false)
    const err = await page.locator('p.text-red-700, p.bg-red-50').first().isVisible().catch(() => false)
    if (ok && (readInfo || err)) return
    if (Date.now() - t0 > maxMs) throw new Error('the dialog never finished reading the file')
    await page.waitForTimeout(500)
  }
}

/** The box of the dialog whose heading has this text. */
export async function dialogBox(page, heading) {
  return page.evaluate((h) => {
    const el = [...document.querySelectorAll('h2')].find((e) => e.textContent.includes(h))
    for (let n = el; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.width >= 700 && r.height >= 250) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  }, heading)
}

export async function shotDialog(page, name, heading, pad = 24) {
  const b = await dialogBox(page, heading)
  if (!b) throw new Error('no dialog box for ' + heading)
  const vw = page.viewportSize()
  const x = Math.max(0, b.x - pad)
  const y = Math.max(0, b.y - pad)
  const width = Math.min(vw.width - x, b.width + 2 * pad)
  const height = Math.min(vw.height - y, b.height + 2 * pad)
  return shot(page, name, { x, y, width, height }, { minWidth: 800 })
}

/** The box that holds the chart card (status strip upward through the plot) and the drawer under it. */
export async function chartAndDrawerBox(page) {
  return page.evaluate(() => {
    const strip = document.querySelector('[data-chart-status-strip]')
    for (let n = strip; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.height > 400 && r.width > 900) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  })
}

/** Ticks every stored result's eye in the History tab. */
export async function showAllHistory(page) {
  const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
  while (await eyes.count()) {
    await eyes.first().click()
    await page.waitForTimeout(600)
  }
  await page.waitForTimeout(800)
}
