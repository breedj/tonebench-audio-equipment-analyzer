// Screenshots for the impulse-response manual page (m-impulse.mjs). READ README.md FIRST.
// One run puts the simulator through five DUTs and takes every picture the page uses, plus the numbers it quotes.
import { launch, openApp, selectMeasurement, shot, api, OUT, API, cardBox, scrollAllTop, scrollDrawerIntoView } from './lib.mjs'
import { openTab } from './state.mjs'
import { writeFileSync, appendFileSync } from 'node:fs'

const LOG = `${OUT}/m-impulse-b.log`
writeFileSync(LOG, '')
async function wholeCard(page) {
  return page.evaluate(() => {
    const el = [...document.querySelectorAll('span')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Finished')
    for (let n = el; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.width >= 900 && r.height >= 380) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  })
}

/** Parks the pointer at a card-local point and returns the cursor readout text the chart prints, if any. */
async function readout(page, dx, dy) {
  const c = await wholeCard(page)
  await page.mouse.move(c.x + dx, c.y + dy); await page.waitForTimeout(300)
  await page.mouse.move(c.x + dx + 1, c.y + dy + 1); await page.waitForTimeout(1200)
  return page.evaluate(() => {
    const el = [...document.querySelectorAll('p')].find((e) => /→/.test(e.textContent) && /Hz/.test(e.textContent))
    return el ? el.textContent.trim() : null
  })
}
const log = (...a) => { const s = a.join(' '); console.log(s); appendFileSync(LOG, s + '\n') }

async function waitDone(page, ms = 150000) {
  const t0 = Date.now()
  await page.waitForTimeout(900)
  while (Date.now() - t0 < ms) {
    if (await page.getByRole('button', { name: 'Single', exact: true }).isEnabled()) return
    await page.waitForTimeout(300)
  }
  throw new Error('run did not finish')
}
async function waitAnalysed(page) {
  await page.waitForTimeout(600)
  for (let i = 0; i < 100; i++) {
    const t = await page.locator('body').innerText()
    if (!/Analysing/.test(t)) break
    await page.waitForTimeout(300)
  }
  await page.waitForTimeout(1200)
}
const base = {
  frequencySpanHz: 24000, resolutionMultiplier: 2, levelMode: 'GeneratorVoltage', levelValue: -10, levelUnit: 'Dbv',
  smoothingDenominator: 24, averageCount: 2, referenceMode: 'None', referenceCalibrationId: null,
  gatePreMs: 1, gatePostMs: 20, gateWindow: 'Hann', extractHarmonics: true, maxHarmonicOrder: 5,
  chirpStartHz: 2, stimulus: 'Chirp', noiseCutoffHz: 5, loadOhms: 8, correctClockDrift: true, generatorAmpDbv: null,
}
async function add(projectId, name, over) {
  const body = { kind: 'ImpulseResponse', name, notes: null, paramsJson: over === null ? null : JSON.stringify({ ...base, ...over }) }
  const r = await fetch(API + `/api/projects/${projectId}/measurement-types`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error(await r.text())
}
const dut = (d) => api('POST', '/api/device/sim-profile', {
  noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut: d, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None' })
const view = (page, label) => page.locator('select[aria-label="View"]').selectOption({ label })
const autofit = async (page) => { await page.getByRole('button', { name: /Autofit/ }).first().click(); await page.waitForTimeout(1200) }
const single = async (page) => { await page.getByRole('button', { name: 'Single', exact: true }).click(); await waitDone(page) }

/** The chart card (status strip, toolbar, legend, plot). */
async function cardShot(page, name) {
  await scrollAllTop(page)
  await page.mouse.move(800, 1240)
  await page.waitForTimeout(300)
  const c = await wholeCard(page)
  await shot(page, name, { x: c.x, y: c.y, width: c.width, height: c.height })
}
/** The chart card with the pointer parked inside the plot, for a cursor readout. */
async function cardShot2(page, name, px, py) {
  await scrollAllTop(page)
  await page.mouse.move(px, py)
  await page.waitForTimeout(500)
  const c = await wholeCard(page)
  await shot(page, name, { x: c.x, y: c.y, width: c.width, height: c.height })
}
/** The open drawer tab, from its tab strip down. */
async function drawerShot(page, name, tab, height = 520) {
  await openTab(page, tab)
  await page.mouse.move(800, 1240)
  await scrollDrawerIntoView(page, tab)
  const rt = await page.getByRole('tab', { name: new RegExp('^' + tab) }).first().boundingBox()
  await shot(page, name, { x: 246, y: Math.max(0, rt.y - 24), width: 1354, height })
}
async function step(name, fn) {
  try { await fn() } catch (e) { log('STEP FAILED', name, e.message); try { await page0.screenshot({ path: `${OUT}/x-fail-${name}.png` }) } catch {} }
}

const { browser, page, ids } = await launch({ reset: true, height: 1250 })
const page0 = page
try {
  await add(ids.projectId, 'Bandpass', { resolutionMultiplier: 4 })
  await dut('BandpassFilter')
  await openApp(page)
  await selectMeasurement(page, 'Bandpass')
  await single(page)
  await page.waitForTimeout(1500)
  await view(page, 'Burst decay')
  await waitAnalysed(page)
  await page.getByRole('button', { name: 'Sonogram', exact: true }).first().click()
  await page.waitForTimeout(1800)
  for (const dy of [140, 200, 300, 400, 500, 600, 700, 800]) log('bandpass burst ridge', dy, await readout(page, 683, dy))
  for (const dx of [650, 670, 683, 700, 720]) log('bandpass burst across', dx, await readout(page, dx, 400))
} finally {
  await browser.close()
}
