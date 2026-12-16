// The Wow & flutter page's second set: tall panel shots, the calibration file, and a run with no tone.
//
//   Part 1: panels (Tone with Record, Play tone, Play file; Range; Display), external source Tape 3150.
//   Part 2: external source None, Source Play file with the 60 s FM calibration tone (3150 Hz, +-0.1 % at 4 Hz),
//           30 s, left input: Spectrum view and the Measurements tab.
//   Part 3: external source None, Source Record: nothing arrives. 10 s.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const PANEL = { x: 0, y: 58, width: 1600, height: 800 }
const FILE = 'C:/Users/Public/fm-3150Hz-4Hz-0.1pct-48k.wav'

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

  // ---- part 1: the panels ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await shot(page, 'wf2-tone-record', PANEL)
  await page.getByRole('button', { name: 'Play tone', exact: true }).click()
  await page.waitForTimeout(500)
  await shot(page, 'wf2-tone-playtone', PANEL)
  await page.getByRole('button', { name: 'Play file', exact: true }).click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Choose…', exact: true }).click()
  await page.waitForTimeout(800)
  await page.locator('dialog[open] input[type="text"]').first().fill(FILE)
  await page.locator('dialog[open] input[type="text"]').first().press('Enter')
  await page.waitForTimeout(800)
  await shot(page, 'wf2-tone-playfile', PANEL)
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(700)
  await shot(page, 'wf2-range-panel', PANEL)
  await closeFlyout(page)

  // ---- part 2: the calibration file ----
  await api('POST', '/api/device/sim-profile', { externalSource: 'None' })
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Spectrum', exact: true }).last().click()
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(10000)
  await waitFinished(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(600)
  out('P2 chips', await chips(page))
  out('P2 strip', await page.locator('[data-chart-status-strip]').first().innerText())
  await shot(page, 'wf2-file-spectrum', CARD)
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(500)
  out('P2 MEAS', await page.locator('[data-wow-flutter-measurements]').innerText())
  await page.screenshot({ path: 'out/wf2-p2-full.png' })
  await page.getByRole('button', { name: /Close results/ }).click().catch(() => {})

  // ---- part 3: nothing arrives ----
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Record', exact: true }).click()
  const dur = page.locator('label', { hasText: 'Duration (s)' }).locator('input')
  await dur.fill('10')
  await dur.press('Tab')
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(6000)
  await waitFinished(page)
  await page.mouse.move(800, 885)
  await page.waitForTimeout(600)
  out('P3 chips', await chips(page))
  out('P3 strip', await page.locator('[data-chart-status-strip]').first().innerText())
  out('P3 body', (await page.locator('body').innerText()).slice(0, 1500))
  await page.screenshot({ path: 'out/wf2-p3-full.png' })
} finally {
  await browser.close()
}
