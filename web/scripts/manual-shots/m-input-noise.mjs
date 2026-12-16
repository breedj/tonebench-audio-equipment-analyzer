// The Input-referred noise page's examples, all on the simulator's Phono stage (RIAA) DUT.
//
//   A  defaults: Gain 20 Hz - 20 kHz, 3 per octave, -46 dBV (5 mV), both inputs; Noise 65536 points x 32
//      averages, band 20 Hz - 20 kHz, nominal input 5 mV. Hum off, Noise on. (~1 minute)
//   B  Hum on (50 Hz and two harmonics): Gain 30 Hz - 3 kHz, 2 per octave; Noise 16 averages, band 40 Hz - 2.5 kHz; once with
//      Exclude mains hum off, once on.
//   C  Hum off again, same shortened settings, Measure the analyzer floor too: two pauses.
//
// WITH_A=1 takes run A and the panel/History shots too (about 4 minutes in all); without it only B and C
// are taken (about 2 minutes). Runs about 4 minutes of its own at most. The simulator cannot be shorted, so each Continue is pressed at once.
import { launch, shot, addMeasurement, openApp, selectMeasurement, api, scrollDrawerIntoView } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

const CARD = { x: 246, y: 58, width: 1354, height: 762 }
const PANEL = { x: 0, y: 58, width: 1600, height: 430 }

const { browser, page, ids } = await launch({ reset: true })
const out = (label, text) => console.log(label, String(text).replace(/\s+/g, ' ').trim())
try {
  await api('POST', '/api/device/sim-profile', { dut: 'PhonoRiaa' })
  await addMeasurement(ids.projectId, 'InputNoise', 'Input noise')
  await openApp(page)
  await selectMeasurement(page, 'Input noise')
  await page.mouse.move(800, 885)
  await page.waitForTimeout(1200)

  const strip = () => page.locator('[data-chart-status-strip]').first().innerText()
  async function waitBanner(re, ms = 120000) {
    const t0 = Date.now()
    for (;;) {
      const n = await page.locator('[data-input-noise-waiting]').count()
      if (n && re.test(await page.locator('[data-input-noise-waiting]').innerText())) return
      if (Date.now() - t0 > ms) throw new Error('no banner ' + re)
      await page.waitForTimeout(400)
    }
  }
  async function waitFinished(ms = 120000) {
    const t0 = Date.now()
    for (;;) {
      if (/Finished/.test(await strip())) break
      if (Date.now() - t0 > ms) throw new Error('never finished: ' + (await strip()))
      await page.waitForTimeout(500)
    }
    await page.waitForTimeout(1500)
  }
  const press = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const park = async () => { await page.mouse.move(800, 885); await page.waitForTimeout(300) }

  const WITH_A = process.env.WITH_A === '1'
  // ---- settings panels, before any run ----
  if (WITH_A) {
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await shot(page, 'input-noise-gain-panel', PANEL)
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(700)
  await shot(page, 'input-noise-noise-panel', PANEL)
  await closeFlyout(page)

  // ---- A: the defaults ----
  await press('Run')
  await waitBanner(/Unplug/)
  await page.waitForTimeout(600)
  await park()
  await shot(page, 'input-noise-pause', CARD)
  out('A banner:', await page.locator('[data-input-noise-waiting]').innerText())
  await press('Continue')
  await waitFinished()
  await park()
  await shot(page, 'input-noise-result', CARD)
  out('A chips:', await page.locator('[data-input-noise-readouts]').innerText())
  const stA = await api('GET', '/api/input-noise/status')
  out('A status:', JSON.stringify({ ...stA, curves: undefined }))
  const L = stA.curves.left
  const R = stA.curves.right
  const cols = stA.curves.columnHz
  const at = (arr, f) => { let bi = 0; cols.forEach((c, i) => { if (Math.abs(Math.log(c / f)) < Math.abs(Math.log(cols[bi] / f))) bi = i }); return `${cols[bi].toFixed(0)}Hz:${arr[bi]?.toFixed(1)}` }
  for (const f of [20, 50, 100, 1000, 5000, 15000]) out(`A @${f}:`, `Lin ${at(L.inputDbv, f)} Lout ${at(L.outputDbv, f)} Rin ${at(R.inputDbv, f)} Rout ${at(R.outputDbv, f)}`)
  out('A L readings:', JSON.stringify(L.readings))
  out('A R readings:', JSON.stringify(R.readings))

  // Output density, nV
  await press('Output')
  await park()
  await shot(page, 'input-noise-output', CARD)
  await press('Input')
  // Input density, dBV
  await page.getByRole('button', { name: 'dBV/√Hz', exact: true }).first().click()
  await park()
  await shot(page, 'input-noise-dbv', CARD)
  await page.getByRole('button', { name: 'nV/√Hz', exact: true }).first().click()
  await park()

  // Measurements tab
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await park()
  await shot(page, 'input-noise-measurements', CARD)
  out('A table:', await page.locator('[data-input-noise-measurements]').innerText())

  // Save, and the History row
  await page.getByRole('button', { name: /Save noise result/ }).click()
  await page.waitForTimeout(700)
  await page.locator('dialog[open] input[type="text"]').first().fill('Phono stage, defaults')
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1200)
  await openTab(page, 'History')
  await scrollDrawerIntoView(page, 'History')
  await park()
  await shot(page, 'input-noise-history', CARD)
  out('A history:', await page.locator('body').innerText().then((t) => t.slice(t.indexOf('History'), t.indexOf('History') + 400)))
  await openTab(page, 'History') // close the drawer
  await page.waitForTimeout(500)

  }
  // ---- B: mains hum ----
  await api('POST', '/api/device/sim-profile', { humEnabled: true })
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(600)
  const setBox = async (label, value) => {
    const box = page.locator('label', { hasText: label }).locator('input').first()
    await box.fill(value)
    await box.press('Tab')
  }
  await setBox('Start (Hz)', '30')
  await setBox('End (Hz)', '3000')
  await setBox('Steps per octave', '2')
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await setBox(/^\s*Averages\s*$/, '16')
  await setBox('Band from (Hz)', '40')
  await setBox('Band to (Hz)', '2500')
  await closeFlyout(page)
  await page.keyboard.press('Alt+3')
  await page.waitForTimeout(600)
  try {
    const to = page.locator('label', { hasText: /^\s*To\s*$/ }).locator('input').first()
    await to.fill('5000')
    await to.press('Tab')
    const from = page.locator('label', { hasText: /^\s*From\s*$/ }).locator('input').first()
    await from.fill('20')
    await from.press('Tab')
  } catch (e) { console.log('range box failed', e.message) }
  await closeFlyout(page)

  if (WITH_A) await press('Clear')
  await page.waitForTimeout(500)
  await press('Run')
  await waitBanner(/Unplug/)
  await press('Continue')
  await waitFinished()
  await park()
  await shot(page, 'input-noise-hum', CARD)
  out('B chips:', await page.locator('[data-input-noise-readouts]').innerText())
  const stB = await api('GET', '/api/input-noise/status')
  out('B warning:', stB.warning)
  out('B gain freqs:', stB.curves.left.gainFreqHz.map((f) => f.toFixed(1)).join(' '))
  out('B L readings:', JSON.stringify(stB.curves.left.readings))
  const colsB = stB.curves.columnHz
  out('B cols L out:', colsB.map((f, i) => `${f.toFixed(0)}:${stB.curves.left.outputDbv[i]?.toFixed(1)}`).join(' '))
  out('B cols L in:', colsB.map((f, i) => `${f.toFixed(0)}:${stB.curves.left.inputDbv[i]?.toFixed(1)}`).join(' '))

  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await page.locator('label', { hasText: 'Exclude mains hum' }).click()
  await page.waitForTimeout(300)
  await closeFlyout(page)
  await press('Run')
  await waitBanner(/Unplug/)
  await press('Continue')
  await waitFinished()
  await park()
  await shot(page, 'input-noise-hum-excluded', CARD)
  out('B2 chips:', await page.locator('[data-input-noise-readouts]').innerText())
  const stB2 = await api('GET', '/api/input-noise/status')
  out('B2 mains:', stB2.mainsFrequencyHz)
  out('B2 L readings:', JSON.stringify(stB2.curves.left.readings))
  out('B2 cols L in:', colsB.map((f, i) => `${f.toFixed(0)}:${stB2.curves.left.inputDbv[i]?.toFixed(1)}`).join(' '))

  // ---- C: the analyzer floor ----
  await api('POST', '/api/device/sim-profile', { humEnabled: false })
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await page.locator('label', { hasText: 'Exclude mains hum' }).click()
  await page.locator('label', { hasText: 'Measure the analyzer floor too' }).click()
  await page.waitForTimeout(400)
  await shot(page, 'input-noise-floor-panel', PANEL)
  await closeFlyout(page)
  await press('Run')
  await waitBanner(/Unplug/)
  await press('Continue')
  await waitBanner(/Short the analyzer/)
  await page.waitForTimeout(600)
  await park()
  await shot(page, 'input-noise-floor-pause', CARD)
  out('C banner:', await page.locator('[data-input-noise-waiting]').innerText())
  await press('Continue')
  await waitFinished()
  await park()
  await shot(page, 'input-noise-floor', CARD)
  out('C chips:', await page.locator('[data-input-noise-readouts]').innerText())
  const stC = await api('GET', '/api/input-noise/status')
  out('C warning:', stC.warning)
  out('C floorMeasured:', stC.floorMeasured)
  out('C L readings:', JSON.stringify(stC.curves.left.readings))
  out('C R readings:', JSON.stringify(stC.curves.right.readings))
  out('C floor L:', stC.curves.columnHz.map((f, i) => `${f.toFixed(0)}:${stC.curves.left.floorDbv[i]?.toFixed(1)}/${stC.curves.left.outputDbv[i]?.toFixed(1)}`).slice(0, 12).join(' '))
} finally {
  await api('POST', '/api/device/sim-profile', { humEnabled: false }).catch(() => {})
  await browser.close()
}
