// The ten panel pictures that show the L and R buttons, each in the state its page describes. Written
// when those buttons replaced the Left and Right checkboxes (2026-12-22). The names are the manual's
// own, so out/ can be copied into src/manual/images/ as it is. Give names as arguments to take only
// some; `monitor` and `wow` each hold a run (2.5 minutes and half a minute).
import { launch, shot, addMeasurement, openApp, selectMeasurement, api } from './lib.mjs'
import { closeFlyout } from './state.mjs'

const FILE = 'C:/Users/Public/fm-3150Hz-4Hz-0.1pct-48k.wav'
const TALL = { x: 0, y: 58, width: 1600, height: 640 }

async function fill(page, label, value) {
  const box = page.locator('label', { hasText: label }).locator('input').locator('visible=true').first()
  await box.fill(String(value))
  await box.press('Tab')
  await page.waitForTimeout(400)
}
async function rail(page, key) {
  await page.keyboard.press(`Alt+${key}`)
  await page.waitForTimeout(700)
}
async function waitFinished(page, ms) {
  const t0 = Date.now()
  while (!/Finished/.test(await page.locator('[data-chart-status-strip]').first().innerText())) {
    if (Date.now() - t0 > ms) throw new Error('never finished')
    await page.waitForTimeout(1000)
  }
  await page.waitForTimeout(1500)
}

const JOBS = {
  thd: ['ThdVsAmplitude', 'THD vs amplitude', { dut: 'SolidStateClipping', height: 1300 }, async (page) => {
    await rail(page, 1)
    await fill(page, 'Steps per octave', 3)
    await fill(page, 'Averages per point', 1)
    await page.mouse.move(900, 1250)
    await shot(page, 'thd-amp-panel', { x: 0, y: 56, width: 1030, height: 880 })
  }],
  cmrr: ['Cmrr', 'CMRR', {}, async (page) => {
    await rail(page, 1)
    await shot(page, 'cmrr-sweep-panel', TALL)
  }],
  balanced: ['Cmrr', 'CMRR', { balanced: true }, async (page) => {
    await rail(page, 1)
    await fill(page, 'Steps per octave', 2)
    await shot(page, 'cmrr-balanced-panel', TALL)
  }],
  noise: ['InputNoise', 'Input noise', { dut: 'PhonoRiaa' }, async (page) => {
    await rail(page, 1)
    await shot(page, 'input-noise-gain-panel', { x: 0, y: 58, width: 1600, height: 430 })
  }],
  stepped: ['SteppedResponse', 'Stepped sine', { dut: 'TubeAmplifier' }, async (page) => {
    await rail(page, 1)
    await fill(page, 'Steps per octave', 3)
    await page.mouse.move(1100, 880)
    await shot(page, 'stepped-response-panel', { x: 0, y: 0, width: 1600, height: 900 })
  }],
  wow: ['WowFlutter', 'Wow and flutter', { externalSource: 'TapeTransport' }, async (page) => {
    const panel = { x: 0, y: 58, width: 1600, height: 800 }
    await rail(page, 1)
    await shot(page, 'wow-flutter-tone-record', panel)
    await page.getByRole('button', { name: 'Play file', exact: true }).click()
    await page.waitForTimeout(500)
    await page.getByRole('button', { name: 'Choose…', exact: true }).click()
    await page.waitForTimeout(800)
    const path = page.locator('dialog[open] input[type="text"]').first()
    await path.fill(FILE)
    await path.press('Enter')
    await page.waitForTimeout(800)
    await shot(page, 'wow-flutter-tone-playfile', panel)
    await page.getByRole('button', { name: 'Record', exact: true }).click()
    await closeFlyout(page)
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await page.waitForTimeout(5000)
    await waitFinished(page, 150000)
    await rail(page, 3)
    await page.getByRole('button', { name: 'Spectrum', exact: true }).first().click()
    await page.waitForTimeout(600)
    await shot(page, 'wow-flutter-display-panel', { ...panel, height: 560 })
  }],
  monitor: ['Monitor', 'Warm-up monitor', { dut: 'WarmingAmplifier' }, async (page) => {
    const card = { x: 246, y: 112, width: 1354, height: 718 }
    await rail(page, 1)
    await fill(page, 'Duration (min)', 2.5)
    await shot(page, 'monitor-settings', card)
    await closeFlyout(page)
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await page.waitForTimeout(5000)
    await waitFinished(page, 240000)
    await rail(page, 2)
    const box = page.getByLabel('Settle tolerance, Level')
    await box.fill('0.5')
    await box.press('Tab')
    await page.waitForTimeout(500)
    await shot(page, 'monitor-figures-tol', card)
  }],
}

const wanted = process.argv.slice(2)
for (const [key, [kind, name, { balanced = false, height = 900, ...profile }, take]] of Object.entries(JOBS)) {
  if (wanted.length && !wanted.includes(key)) continue
  const { browser, page, ids } = await launch({ reset: true, height })
  try {
    await api('PUT', '/api/config/output-connection', { balanced })
    await api('POST', '/api/device/sim-profile', profile)
    await addMeasurement(ids.projectId, kind, name)
    await openApp(page)
    await selectMeasurement(page, name)
    await page.mouse.move(800, 885)
    await page.waitForTimeout(1000)
    await take(page)
    console.log('done', key)
  } finally {
    if (balanced) await api('PUT', '/api/config/output-connection', { balanced: false })
    await browser.close()
  }
}
