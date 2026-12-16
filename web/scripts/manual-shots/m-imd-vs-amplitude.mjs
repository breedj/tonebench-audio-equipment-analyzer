// Screenshots for the IMD-vs-amplitude manual page. Usage: node m-imd-vs-amplitude.mjs <stages>
// Each stage is one sweep on the simulator (the sweeps are slow, so a run does two or three stages):
//   a  SE triode, SMPTE, page defaults (5 steps/octave, 4 averages)
//        -> imd-triode-smpte, imd-triode-db, imd-triode-live
//   b  Compressor, SMPTE, 3 steps/octave, 2 averages             -> imd-compressor-db
//   c  SE triode, CCIF 19 + 20 kHz, 3 steps/octave, 2 averages    -> imd-ccif-live
//   d  Solid-state clipping, stop at 1 %, 3 steps, 2 averages     -> imd-stop
//   e  Class AB crossover, SMPTE, 3 steps, 2 averages             -> imd-classab
//   f  SE triode, DIM, 3 steps, 2 averages                        -> imd-dim-live
import { launch, shot, openApp, selectMeasurement, addMeasurement, api, OUT, scrollDrawerIntoView } from './lib.mjs'
import { openTab, closeFlyout } from './state.mjs'

const stages = (process.argv[2] ?? 'a').split('')

const PROFILE = { noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, crosstalkEnabled: false, outputStage: 'None', load: 'Open', externalSource: 'None' }
const DUT = { a: 'TriodeSingleEnded', b: 'Compressor', c: 'TriodeSingleEnded', d: 'SolidStateClipping', e: 'ClassAbCrossover', f: 'TriodeSingleEnded' }
const PRESET = {
  a: 'SMPTE 60 Hz + 7 kHz (4:1)', b: 'SMPTE 60 Hz + 7 kHz (4:1)', c: 'CCIF/ITU-R 19 kHz + 20 kHz (1:1)',
  d: 'SMPTE 60 Hz + 7 kHz (4:1)', e: 'SMPTE 60 Hz + 7 kHz (4:1)', f: 'DIM 3.15 kHz square + 15 kHz (4:1)',
}

async function waitSweepDone(page, ms = 200000) {
  await page.waitForTimeout(3000)
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (!(await page.getByRole('button', { name: 'Cancel' }).isVisible().catch(() => false))) return
    await page.waitForTimeout(500)
  }
  throw new Error('sweep did not finish')
}

async function selectOption(page, optionText, label) {
  await page.locator('select').filter({ has: page.locator('option', { hasText: optionText }) }).first().selectOption({ label })
  await page.waitForTimeout(300)
}

function slope(xs, ys) {
  const n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let num = 0, den = 0
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2 }
  return num / den
}

async function dumpPoints(tag) {
  const s = await api('GET', '/api/imd-sweep/status')
  const rows = s.points.filter((p) => p.channel === 0)
  console.log(`[${tag}] points ${rows.length} stop: ${s.stopReason} withoutReading ${s.pointsWithoutReading}`)
  for (const [i, p] of rows.entries()) {
    if (i % 4 !== 0 && i !== rows.length - 1) continue
    console.log(JSON.stringify({
      gen: +Math.pow(10, p.generatorSineEquivalentDbv / 20).toFixed(4),
      outV: +Math.pow(10, p.sineEquivalentDbv / 20).toFixed(4),
      gainDb: +p.gainDb.toFixed(2),
      imd: +p.imdPercent.toFixed(5),
      orders: p.orderPercent.slice(0, 5).map((v) => +v.toFixed(5)),
      noise: +p.noisePercent.toFixed(5),
      lowDbv: +p.toneLowDbv.toFixed(2),
      highDbv: +p.toneHighDbv.toFixed(2),
      rmsDbv: +p.combinedRmsDbv.toFixed(2),
      suspect: p.suspect,
    }))
  }
  // Log-log slope of the total and of IM2 / IM3 over the points above 20 mV generator level.
  const up = rows.filter((p) => Math.pow(10, p.generatorSineEquivalentDbv / 20) > 0.02 && p.imdPercent > 0)
  if (up.length > 3) {
    const xs = up.map((p) => p.generatorSineEquivalentDbv)
    console.log(`[${tag}] slope dB/dB above 20 mV: IMD ${slope(xs, up.map((p) => 20 * Math.log10(p.imdPercent))).toFixed(2)}`
      + ` IM2 ${slope(xs, up.map((p) => 20 * Math.log10(p.orderPercent[0] ?? 1e-9))).toFixed(2)}`
      + ` IM3 ${slope(xs, up.map((p) => 20 * Math.log10(p.orderPercent[1] ?? 1e-9))).toFixed(2)}`)
  }
  return s
}

const CHART = { x: 246, y: 58, width: 1354, height: 706 }

async function pin(page, volt) {
  const over = await page.locator('.u-over').first().boundingBox()
  const t = (Math.log10(volt) - Math.log10(0.001)) / (Math.log10(10) - Math.log10(0.001))
  await page.mouse.click(over.x + over.width * t, over.y + over.height * 0.5)
  await page.waitForTimeout(700)
  await page.mouse.move(800, 880)
}

/** The Live sweep tab open under a taller window, cropped from the tab strip down. */
async function liveShot(page, name, height = 640) {
  await page.setViewportSize({ width: 1600, height: 1500 })
  await page.waitForTimeout(800)
  await openTab(page, 'Live sweep')
  await page.mouse.move(800, 1480)
  await scrollDrawerIntoView(page, 'Live sweep')
  const tab = await page.getByRole('tab', { name: /^Live sweep/ }).first().boundingBox()
  await shot(page, name, { x: 246, y: tab.y - 24, width: 1354, height })
  // Close it again and put the window back.
  await page.getByRole('tab', { name: /^Live sweep/ }).first().click()
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.waitForTimeout(800)
}

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'ImdVsAmplitude', 'IMD sweep')
  await api('POST', '/api/device/sim-profile', { ...PROFILE, dut: DUT[stages[0]] })
  await openApp(page)
  await selectMeasurement(page, 'IMD sweep')

  for (const stage of stages) {
    await api('POST', '/api/device/sim-profile', { ...PROFILE, dut: DUT[stage] })
    await page.keyboard.press('Alt+1')
    await page.waitForTimeout(700)
    await selectOption(page, 'SMPTE 60 Hz', PRESET[stage])
    if (stage !== 'a') {
      await page.getByLabel('Steps per octave').fill('3')
      await page.getByLabel('Averages per point').fill('2')
    }
    // The stop threshold is on for stage d only; it stays checked across stages otherwise.
    await page.getByLabel('Stop when IMD exceeds').first().setChecked(stage === 'd')
    await page.waitForTimeout(300)
    await page.mouse.move(900, 880)
    await page.screenshot({ path: `${OUT}/x-imd-panel-${stage}.png` })
    await closeFlyout(page)

    await page.getByRole('button', { name: 'Run sweep' }).click()
    await waitSweepDone(page)
    await page.waitForTimeout(1500)
    await dumpPoints(stage)
    await page.mouse.move(800, 880)
    await page.screenshot({ path: `${OUT}/x-imd-done-${stage}.png` })

    if (stage === 'a') {
      // Noise on, so the floor shows where the figures stop meaning the DUT.
      await page.getByRole('button', { name: 'Noise', exact: true }).first().click()
      await page.waitForTimeout(600)
      await page.mouse.move(800, 880)
      await shot(page, 'imd-triode-smpte', CHART)
      await page.getByRole('button', { name: 'Noise', exact: true }).first().click()
      await page.waitForTimeout(300)
      // dB with Magn.
      await page.locator('button', { hasText: /^dB$/ }).first().click()
      await page.keyboard.press('Alt+4')
      await page.waitForTimeout(700)
      await page.locator('label', { hasText: 'Magnitude' }).locator('input').check()
      await closeFlyout(page)
      await page.mouse.move(800, 880)
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${OUT}/x-imd-db-a.png` })
      await shot(page, 'imd-triode-db', CHART)
      // Back to percent, Magnitude off, then the live tab with a pinned point.
      await page.locator('button', { hasText: /^%$/ }).first().click()
      await page.waitForTimeout(400)
      await pin(page, 0.3)
      await liveShot(page, 'imd-triode-live')
    }
    if (stage === 'b') {
      await page.locator('button', { hasText: /^dB$/ }).first().click()
      await page.getByRole('button', { name: 'Magn', exact: true }).first().click()
      await page.waitForTimeout(600)
      await page.mouse.move(800, 880)
      await page.waitForTimeout(500)
      await shot(page, 'imd-compressor-db', CHART)
      await page.locator('button', { hasText: /^%$/ }).first().click()
      await page.waitForTimeout(400)
    }
    if (stage === 'c') {
      await shot(page, 'imd-ccif-chart', CHART)
      await pin(page, 0.3)
      await liveShot(page, 'imd-ccif-live')
    }
    if (stage === 'd') await shot(page, 'imd-stop', CHART)
    if (stage === 'e') await shot(page, 'imd-classab', CHART)
    if (stage === 'f') {
      await shot(page, 'imd-dim-chart', CHART)
      await pin(page, 0.3)
      await liveShot(page, 'imd-dim-live')
    }
  }
} finally {
  await browser.close()
}
