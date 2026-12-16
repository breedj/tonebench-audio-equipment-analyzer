// The Potentiometer tracking page, part B: what the level and the floor margin do (Stereo pot simulator DUT).
//
//   Run 3: tone level -50 dBV, tolerance +-3 dB down to -60 dB: the trace stops early -> Not reached.
//   Run 4: tone level -20 dBV, Floor margin 12 dB: the trace reaches the end stop, with more scatter.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot } from './lib.mjs'
import { closeFlyout } from './state.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function cardClip(page) {
  const strip = await page.locator('[data-chart-status-strip]').first().boundingBox()
  const over = await page.locator('.u-over').first().boundingBox()
  return { x: strip.x, y: strip.y, width: strip.width, height: Math.min(over.y + over.height + 96, 800) - strip.y }
}
const chips = async (page) => (await page.locator('[data-pot-readouts]').innerText()).replace(/\s+/g, ' ')

async function statusReport(label) {
  const s = await api('GET', '/api/pot-tracking/status')
  const nearest = (at) => s.bins.reduce((b, x) => (Math.abs(x.attenuationDb - at) < Math.abs(b.attenuationDb - at) ? x : b))
  console.log(label, 'tone', s.frequencyHz, 'level', s.generatorAmpDbv, 'range', s.inputRangeDbv, 'records', s.pointCount, 'valid', s.validCount, 'under floor', s.invalidCount, 'discarded', s.discardedRecords, 'deepest', s.deepestValidDb)
  console.log(label, 'reference', JSON.stringify(s.reference))
  console.log(label, 'warning', s.warning)
  for (const at of [0, -10, -20, -30, -40, -50, -60, -70, -80, -90]) {
    const b = nearest(at)
    console.log(label, `at ${at}: bin ${b.attenuationDb} mean ${b.meanErrorDb.toFixed(3)} min ${b.minErrorDb.toFixed(3)} max ${b.maxErrorDb.toFixed(3)} n ${b.count}`)
  }
}

async function runOne(page, stopAt = 57000) {
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const t0 = Date.now()
  await page.mouse.move(800, 870)
  await sleep(stopAt)
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await sleep(2000)
  await page.mouse.move(800, 870)
}

async function setBox(page, labelText, value) {
  const box = page.locator('label', { hasText: labelText }).locator('input').first()
  await box.fill(String(value))
  await box.press('Tab')
}

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'PotTracking', 'Volume pot')
  await api('POST', '/api/device/sim-profile', { dut: 'StereoPotentiometer' })
  await openApp(page)
  await selectMeasurement(page, 'Volume pot')

  // Run 3.
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await setBox(page, "Level", -50)
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await setBox(page, '± (dB)', 3)
  await closeFlyout(page)
  await runOne(page)
  console.log('RUN3 chips:', await chips(page))
  await shot(page, 'pot-quiet-tone', await cardClip(page))
  await statusReport('RUN3')

  // Run 4.
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  await setBox(page, "Level", -20)
  await setBox(page, 'Floor margin', 12)
  await closeFlyout(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await setBox(page, '± (dB)', 1)
  await closeFlyout(page)
  await runOne(page)
  console.log('RUN4 chips:', await chips(page))
  await shot(page, 'pot-floor-margin-12', await cardClip(page))
  await statusReport('RUN4')
} finally {
  await browser.close()
}
