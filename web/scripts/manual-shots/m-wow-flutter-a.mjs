// The Wow & flutter page's examples, all on the simulator.
//
//   Part 1: Source "Tape 3150" (status bar), Source Record, 30 s, left input: the Speed view (weighted),
//           the Speed view unweighted, the Spectrum view with Rotation markers 33 1/3, the Measurements tab,
//           the Tone panel.
//   Part 2: the same run with Right input also read (both inputs).
//   Part 3: external source None, Source Play tone at -10 dBV on Straight wire: the analyzer measuring itself.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const PANEL = { x: 0, y: 58, width: 1600, height: 560 }

async function waitFinished(page, ms = 150000) {
  const t0 = Date.now()
  for (;;) {
    const strip = await page.locator('[data-chart-status-strip]').first().innerText()
    if (/Finished/.test(strip)) break
    if (/Failed/.test(strip)) throw new Error('failed: ' + strip)
    if (Date.now() - t0 > ms) throw new Error('never finished: ' + strip)
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(1500)
}
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
const chips = (page) => page.locator('[data-wow-flutter-readouts]').innerText()

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'WowFlutter', 'Wow and flutter')
  await api('POST', '/api/device/sim-profile', { externalSource: 'TapeTransport' })
  await openApp(page)
  await selectMeasurement(page, 'Wow and flutter')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(600)

  // ---- the Tone panel ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await shot(page, 'wf-tone-panel', PANEL)
  await page.getByRole('button', { name: 'Play file', exact: true }).click()
  await page.waitForTimeout(500)
  await shot(page, 'wf-tone-panel-file', PANEL)
  await page.getByRole('button', { name: 'Play tone', exact: true }).click()
  await page.waitForTimeout(500)
  await shot(page, 'wf-tone-panel-tone', PANEL)
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  await page.waitForTimeout(300)
  await closeFlyout(page)

  // ---- part 1 ----
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(15000)
  await page.mouse.move(800, 885)
  await shot(page, 'wf-running', CARD)
  await waitFinished(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(500)
  out('P1 chips', await chips(page))
  out('P1 strip', await page.locator('[data-chart-status-strip]').first().innerText())
  await shot(page, 'wf-speed-weighted', CARD)

  // Unweighted
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  await page.getByLabel('Weighted', { exact: true }).uncheck()
  await closeFlyout(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(600)
  await shot(page, 'wf-speed-unweighted', CARD)
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  await page.getByLabel('Weighted', { exact: true }).check()

  // Spectrum with markers
  await page.getByRole('button', { name: 'Spectrum', exact: true }).first().click()
  await page.waitForTimeout(600)
  await shot(page, 'wf-display-panel', PANEL)
  await page.locator('label', { hasText: 'Rotation markers' }).locator('select').selectOption({ label: '33⅓ rpm' })
  await closeFlyout(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(800)
  await shot(page, 'wf-spectrum-markers', CARD)

  // Measurements tab
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  const tab = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  const panel = await page.locator('[data-wow-flutter-measurements]').boundingBox()
  out('MEAS', await page.locator('[data-wow-flutter-measurements]').innerText())
  const x = Math.max(0, panel.x - 20)
  const y0 = Math.max(0, tab.y - 12)
  await shot(page, 'wf-measurements-tab', { x, y: y0, width: Math.min(1600 - x, 1240), height: Math.min(900 - y0, panel.y + panel.height - tab.y + 30) })
  await page.screenshot({ path: 'out/wf-meas-full.png' })

  // ---- part 3: the analyzer measuring itself ----
  await page.getByRole('button', { name: /Close results/ }).click().catch(() => {})
  await api('POST', '/api/device/sim-profile', { externalSource: 'None' })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: 'Play tone', exact: true }).click()
  await page.waitForTimeout(400)
  await shot(page, 'wf-loopback-panel', PANEL)
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(8000)
  await waitFinished(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(500)
  out('P3 chips', await chips(page))
  out('P3 strip', await page.locator('[data-chart-status-strip]').first().innerText())
  await shot(page, 'wf-loopback-spectrum', CARD)
  await openTab(page, 'Measurements')
  out('P3 MEAS', await page.locator('[data-wow-flutter-measurements]').innerText())
  await page.screenshot({ path: 'out/wf-p3-full.png' })
} finally {
  await browser.close()
}
