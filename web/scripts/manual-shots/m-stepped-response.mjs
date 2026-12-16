// The stepped sine response page's examples, from the simulator. Run: node m-stepped-response.mjs
// Four runs, each of 10 to 30 points: a tube amplifier (generator voltage, then DUT output voltage through an
// output stage), a left output that is switched off (the tone check), and the phono stage against the RIAA target.
import { launch, openApp, selectMeasurement, addMeasurement, api, shot, OUT, scrollDrawerIntoView, scrollAllTop } from './lib.mjs'
import { openTab, closeFlyout } from './state.mjs'

const launched = await launch({ reset: true })
const { browser, context, ids } = launched
let page = launched.page
const log = (...a) => console.log(...a)

async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    log(`STEP FAILED ${name}:`, e.message.split('\n')[0])
    await page.screenshot({ path: `${OUT}/m-stepped-fail-${name}.png` }).catch(() => {})
  }
}

async function profile(p) {
  await api('POST', '/api/device/sim-profile', { noiseEnabled: true, harmonicsEnabled: true, outputStage: 'None', load: 'Open', ...p })
  await page.waitForTimeout(500)
}

async function runAndWait() {
  // A fresh start: Clear drops the pin and the curves of the run before.
  const clear = page.getByRole('button', { name: 'Clear', exact: true })
  if (await clear.isEnabled().catch(() => false)) await clear.click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Run sweep' }).click()
  await page.waitForTimeout(2500)
  const t0 = Date.now()
  while (Date.now() - t0 < 120000) {
    if (await page.getByRole('button', { name: 'Run sweep' }).isEnabled().catch(() => false)) break
    await page.waitForTimeout(400)
  }
  log('run took', ((Date.now() - t0) / 1000).toFixed(1), 's')
  await page.waitForTimeout(1200)
}

async function autofit() {
  await page.getByRole('button', { name: /^Autofit$/ }).first().click()
  await page.waitForTimeout(900)
}

async function readTab(name, chars = 1500) {
  await openTab(page, name)
  await scrollDrawerIntoView(page, name)
  const t = await page.locator('body').innerText()
  const i = t.indexOf('Corners are measured')
  log(`--- ${name} tab text ---`)
  log(t.slice(i < 0 ? 0 : i, (i < 0 ? 0 : i) + chars).replace(/\n+/g, ' | '))
}

async function setPanel({ steps, level, mode, startHz, endHz }) {
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  if (steps !== undefined) await page.getByLabel('Steps per octave').fill(String(steps))
  if (startHz !== undefined) await page.getByLabel('Start (Hz)').fill(String(startHz))
  if (endHz !== undefined) await page.getByLabel('End (Hz)').fill(String(endHz))
  if (mode) await page.getByLabel('Level mode').selectOption({ label: mode })
  if (level !== undefined) await page.getByLabel('Level', { exact: true }).fill(String(level))
  await page.getByLabel('Steps per octave').press('Tab')
  await page.waitForTimeout(500)
}

async function viewMenu(fn) {
  await page.getByRole('button', { name: /^View$/ }).first().click()
  await page.waitForTimeout(400)
  await fn(page.locator('[data-response-view-menu]'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
}

try {
  await addMeasurement(ids.projectId, 'SteppedResponse', 'Stepped sine')
  await profile({ dut: 'TubeAmplifier' })
  await openApp(page)
  await selectMeasurement(page, 'Stepped sine')

  // ---- 1. Tube amplifier, generator voltage -20 dBV, 3 steps per octave -----------------------------
  await step('panel', async () => {
    await setPanel({ steps: 3, level: -20 })
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-panel', { x: 0, y: 0, width: 1600, height: 900 })
    await closeFlyout(page)
  })
  await runAndWait()
  await step('tube-chart', async () => {
    await autofit()
    await viewMenu(async (menu) => {
      await menu.getByText('Show data points', { exact: true }).click()
    })
    await page.getByRole('button', { name: 'Phase', exact: true }).first().click()
    await page.waitForTimeout(700)
    await autofit()
    await scrollAllTop(page)
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-tube-bode', { x: 246, y: 112, width: 1354, height: 650 })
  })
  await step('tube-live', async () => {
    await viewMenu(async (menu) => {
      await menu.getByRole('radio', { name: 'Docked' }).click()
    })
    await page.getByRole('button', { name: 'Phase', exact: true }).first().click()
    await openTab(page, 'Live sweep')
    await page.mouse.click(900, 420)
    await page.waitForTimeout(700)
    await scrollDrawerIntoView(page, 'Live sweep')
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-live-sweep', { x: 246, y: 112, width: 1354, height: 700 })
  })
  await step('tube-meas', async () => {
    await readTab('Measurements')
  })
  await step('undock', async () => {
    await scrollAllTop(page)
    await viewMenu(async (menu) => {
      await menu.getByRole('radio', { name: 'Floating' }).click()
    })
  })

  // ---- 2. A straight wire behind the tube amplifier's output stage into 4 ohm, set by DUT output voltage ----
  await step('output-mode', async () => {
    await profile({ dut: 'StraightWire', outputStage: 'TubeAmp', load: 'FourOhms' })
    await scrollAllTop(page)
    await setPanel({ steps: 2, level: 0, mode: 'DUT output voltage' })
    await closeFlyout(page)
    await runAndWait()
    await autofit()
    await scrollAllTop(page)
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-output-mode', { x: 246, y: 112, width: 1354, height: 650 })
    await readTab('Measurements', 700)
  })

  // ---- 3. The left output is off: the DUT's output carries nothing -------------------------------------
  await step('no-tone', async () => {
    await profile({ dut: 'StraightWire' })
    await scrollAllTop(page)
    await setPanel({ steps: 1, level: -20, mode: 'Generator voltage' })
    await page.locator('label', { hasText: /^\s*Left\s*$/ }).first().click()
    await page.waitForTimeout(400)
    await closeFlyout(page)
    await runAndWait()
    await autofit()
    await scrollAllTop(page)
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-no-tone', { x: 246, y: 112, width: 1354, height: 700 })
  })

  // ---- 4. Phono stage against the RIAA target (a fresh page: the renderer crashed here once) ---------------
  await step('riaa-setup', async () => {
    await page.close()
    page = await context.newPage()
    page.on('pageerror', (e) => log('PAGE ERROR', e.message))
    await profile({ dut: 'PhonoRiaa' })
    await openApp(page)
    await selectMeasurement(page, 'Stepped sine')
    await setPanel({ steps: 2, level: -20 })
    const leftLabel = page.locator('label', { hasText: /^\s*Left\s*$/ }).first()
    const checked = await leftLabel.locator('input').isChecked()
    log('left generator on after reopening:', checked)
    if (!checked) await leftLabel.click()
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/m-stepped-riaa-panel-before.png` })
  })
  await step('riaa', async () => {
    await closeFlyout(page)
    await runAndWait()
    await autofit()
    await page.keyboard.press('Alt+4')
    await page.waitForTimeout(700)
    await page.getByLabel('Target', { exact: true }).selectOption({ label: 'RIAA playback' })
    await page.waitForTimeout(800)
    await closeFlyout(page)
    await autofit()
    await scrollAllTop(page)
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-riaa-deviation', { x: 246, y: 112, width: 1354, height: 650 })
    await readTab('Measurements', 600)
    await scrollAllTop(page)
    await page.mouse.move(1100, 880)
    await page.screenshot({ path: `${OUT}/m-stepped-riaa-after.png` })
  })
} finally {
  await profile({ dut: 'StraightWire' }).catch(() => {})
  await browser.close()
}
