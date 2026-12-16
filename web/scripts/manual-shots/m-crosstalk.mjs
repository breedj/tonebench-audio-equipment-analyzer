// The Crosstalk page's examples in one run (about 4 minutes). Straight wire on the simulator.
//   1  the Sweep panel (3 steps per octave)
//   2  Crosstalk ticked, Both, 20 Hz - 20 kHz, adaptive (48 kHz): two curves + Measurements tab; saved as a result
//   3  Left -> right only, Adaptive resolution off (192 kHz): the first result dashed behind it
//   4  Crosstalk off, Noise on: every point is a floor point (amber line, <= marks)
//   5  Crosstalk off, Noise off: digital silence, every point reads -200 dB
// Run: node m-crosstalk.mjs
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollAllTop, scrollDrawerIntoView, OUT } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 842 }
const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
async function step(name, fn) {
  try { await fn() } catch (e) {
    out(`STEP FAILED ${name}:`, e.message.split('\n')[0])
    await page.screenshot({ path: `${OUT}/m-crosstalk-fail-${name}.png` }).catch(() => {})
  }
}
try {
  await api('POST', '/api/device/sim-profile', { crosstalkEnabled: true })
  await addMeasurement(ids.projectId, 'Crosstalk', 'Crosstalk')
  await openApp(page)
  await selectMeasurement(page, 'Crosstalk')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(1000)

  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  async function runAndWait(ms = 200000) {
    await page.getByRole('button', { name: 'Run sweep' }).click()
    await page.waitForTimeout(2500)
    const t0 = Date.now()
    for (;;) {
      if (await page.getByRole('button', { name: 'Run sweep' }).isEnabled().catch(() => false)) break
      if (Date.now() - t0 > ms) throw new Error('run too long: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    out('run took', ((Date.now() - t0) / 1000).toFixed(1) + ' s')
    await page.waitForTimeout(1500)
  }
  const autofit = async () => {
    await page.getByRole('button', { name: /^Autofit$/ }).first().click()
    await page.waitForTimeout(900)
  }
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }
  async function openSweep() {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(800)
  }
  const directionSelect = () => page.locator('select').filter({ has: page.locator('option', { hasText: 'Left → right' }) }).first()
  async function dump(tag) {
    out(`${tag} strip:`, await strip())
    out(`${tag} chips:`, await page.locator('[data-crosstalk-readouts]').innerText())
    out(`${tag} measurements:`, await page.locator('[data-crosstalk-block]').evaluateAll((els) => els.map((e) => e.innerText).join(' || ')))
    const st = await fetch('http://127.0.0.1:8399/api/crosstalk/status').then((r) => r.json())
    for (const t of st.traces ?? []) out(`${tag} ${t.kind}:`, t.freqHz.map((x, i) => `${x.toFixed(1)}:${t.magnitudeMaxDb[i].toFixed(1)}`).join(' '))
    out(`${tag} status:`, JSON.stringify({ ...st, traces: undefined }))
    const body = await page.locator('body').innerText()
    const m = body.match(/((?:In the [^\n]*|The points? at[^\n]*))/)
    out(`${tag} amber:`, m ? m[0] : '(none found)')
  }

  // ---- 1. the panel ----
  await step('panel', async () => {
    await openSweep()
    await page.getByLabel('Steps per octave').fill('3')
    await page.getByLabel('Steps per octave').press('Tab')
    await page.waitForTimeout(500)
    await park()
    await shot(page, 'crosstalk-panel', { x: 0, y: 0, width: 1600, height: 900 })
    await closeFlyout(page)
  })

  // ---- 2. Both, adaptive ----
  await step('both', async () => {
    await runAndWait()
    await autofit()
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await park()
    await dump('A')
    await scrollAllTop(page)
    await park()
    await shot(page, 'crosstalk-both', CARD)
    await page.getByRole('button', { name: /Save crosstalk result/ }).click()
    await page.waitForTimeout(800)
    await page.locator('dialog[open] input[type="text"]').first().fill('Both, 48 kHz')
    await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
    await page.waitForTimeout(1500)
  })

  // ---- 3. Left to right, Adaptive resolution off ----
  await step('overlay', async () => {
    await openSweep()
    await directionSelect().selectOption({ label: 'Left → right' })
    await page.getByText('Adaptive resolution', { exact: true }).click()
    await page.waitForTimeout(500)
    out('B panel foot:', await page.locator('text=/Analysis:/').first().innerText())
    await page.screenshot({ path: `${OUT}/m-crosstalk-b-panel.png` })
    await closeFlyout(page)
    await runAndWait()
    await autofit()
    await openTab(page, 'History')
    const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
    if (await eyes.count()) { await eyes.first().click(); await page.waitForTimeout(900) }
    await scrollDrawerIntoView(page, 'History')
    await park()
    await dump('B')
    await scrollAllTop(page)
    await park()
    await shot(page, 'crosstalk-overlay', CARD)
  })

  // ---- 4. Crosstalk off, Noise on; adaptive back on ----
  await step('floor', async () => {
    await api('POST', '/api/device/sim-profile', { crosstalkEnabled: false })
    await openSweep()
    await page.getByText('Adaptive resolution', { exact: true }).click()
    await page.waitForTimeout(400)
    await closeFlyout(page)
    // hide the stored result so only this run is drawn
    await openTab(page, 'History')
    const eyes = page.getByRole('button', { name: /^Hide .* on the chart$/ })
    while (await eyes.count()) { await eyes.first().click(); await page.waitForTimeout(500) }
    await runAndWait()
    await autofit()
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await park()
    await dump('C')
    await scrollAllTop(page)
    await park()
    await shot(page, 'crosstalk-floor', CARD)
  })

  // ---- 5. Noise off too ----
  await step('silence', async () => {
    await api('POST', '/api/device/sim-profile', { noiseEnabled: false })
    await page.waitForTimeout(500)
    await runAndWait()
    await autofit()
    await openTab(page, 'Measurements')
    await scrollDrawerIntoView(page, 'Measurements')
    await park()
    await dump('D')
    await scrollAllTop(page)
    await park()
    await shot(page, 'crosstalk-silence', CARD)
  })
} finally {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, crosstalkEnabled: false }).catch(() => {})
  await browser.close()
}
