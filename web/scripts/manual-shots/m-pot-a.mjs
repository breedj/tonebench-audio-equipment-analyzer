// The Potentiometer tracking page, part A: the Stereo pot (turns itself) simulator DUT.
//
//   Defaults: tone 1 kHz, -20 dBV on both outputs, Normal speed, Reference At Run, floor margin 30 dB,
//   bin width 0.5 dB, tolerance +-1 dB down to -60 dB. One full cycle of the simulated shaft takes 56 s.
//   Run 1: the default run. Then the same run re-judged under other tolerances, the Measurements and
//   Readouts tabs, a pinned cursor. Run 2: Reference None, drawn over run 1 (saved to History).
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollDrawerIntoView, scrollAllTop } from './lib.mjs'
import { closeFlyout, openTab, showAllHistory } from './state.mjs'

const T0 = { t: 0 }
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
  for (const at of [0, -10, -20, -30, -40, -50, -60, -70, -80]) {
    const b = nearest(at)
    console.log(label, `at ${at}: bin ${b.attenuationDb} mean ${b.meanErrorDb.toFixed(3)} min ${b.minErrorDb.toFixed(3)} max ${b.maxErrorDb.toFixed(3)} n ${b.count}`)
  }
  return s
}

async function runOne(page, { midrunAt = 20000, midrun, stopAt = 57000 }) {
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const t0 = Date.now()
  await page.mouse.move(800, 870)
  await sleep(midrunAt)
  if (midrun) await midrun()
  await sleep(Math.max(0, stopAt - (Date.now() - t0)))
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await sleep(2000)
  await page.mouse.move(800, 870)
}

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'PotTracking', 'Volume pot')
  await api('POST', '/api/device/sim-profile', { dut: 'StereoPotentiometer' })
  await openApp(page)
  await selectMeasurement(page, 'Volume pot')
  await page.mouse.move(800, 870)

  // The settings panel, with a stored reference captured (the simulator is at full volume at once).
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: /Capture reference/ }).click()
  try { await page.locator('[data-pot-stored-reference]').waitFor({ timeout: 25000 }) } catch (e) { await page.screenshot({ path: 'out/pot-a-capfail.png' }); console.log('BODY', (await page.locator('body').innerText()).replace(/\s+/g,' ').slice(0,1500)); throw e }
  await page.waitForTimeout(600)
  console.log('stored text:', await page.locator('[data-pot-stored-reference]').innerText())
  await shot(page, 'pot-tracking-panel', { x: 246, y: 112, width: 1354, height: 718 })
  await page.locator('[aria-label="Reference"]').getByText('At Run', { exact: true }).click()
  await closeFlyout(page)

  // Run 1.
  await runOne(page, {
    midrunAt: 21000,
    midrun: async () => {
      console.log('MID chips:', await chips(page))
      console.log('MID strip:', (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' '))
      await shot(page, 'pot-midrun', await cardClip(page))
    },
  })
  console.log('END chips:', await chips(page))
  console.log('END strip:', (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' '))
  await shot(page, 'pot-default-run', await cardClip(page))
  await statusReport('RUN1')

  // The same run, judged under other tolerances: nothing is measured again.
  for (const [tol, down, name] of [['2', '-60', 'pot-tol2'], ['5', '-90', 'pot-tol5-90']]) {
    await page.keyboard.press('Alt+2')
    await page.waitForTimeout(600)
    const a = page.locator('label', { hasText: '± (dB)' }).locator('input')
    await a.fill(tol)
    await a.press('Tab')
    const b = page.locator('label', { hasText: 'Down to (dB)' }).locator('input')
    await b.fill(down)
    await b.press('Tab')
    await page.waitForTimeout(400)
    await closeFlyout(page)
    await page.mouse.move(800, 870)
    await page.waitForTimeout(500)
    console.log(`TOL ${tol} to ${down}:`, await chips(page))
    await shot(page, name, await cardClip(page))
  }
  // Back to the defaults.
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  const a = page.locator('label', { hasText: '± (dB)' }).locator('input')
  await a.fill('1')
  await a.press('Tab')
  const b = page.locator('label', { hasText: 'Down to (dB)' }).locator('input')
  await b.fill('-60')
  await b.press('Tab')
  await closeFlyout(page)
  await page.mouse.move(800, 870)

  // The Measurements tab.
  await openTab(page, 'Measurements')
  await scrollDrawerIntoView(page, 'Measurements')
  await page.mouse.move(800, 870)
  console.log('MEASUREMENTS:', (await page.locator('[data-pot-measurements]').innerText()).replace(/\s+/g, ' '))
  const mt = await page.getByRole('tab', { name: /Measurements/ }).first().boundingBox()
  console.log('tab', JSON.stringify(mt))
  await shot(page, 'pot-measurements', { x: 327, y: Math.max(112, mt.y - 14), width: 1242, height: Math.min(830, 840 - Math.max(112, mt.y - 14)) })
  await page.screenshot({ path: 'out/pot-a-measurements-full.png' })

  // The Readouts tab with a pinned cursor at -50 dB.
  await openTab(page, 'Readouts')
  await scrollAllTop(page)
  const over = await page.locator('.u-over').first().boundingBox()
  console.log('over', JSON.stringify(over))
  await page.mouse.click(over.x + over.width * (50 / 90), over.y + over.height * 0.5)
  await page.waitForTimeout(700)
  await page.mouse.move(800, 870)
  await page.screenshot({ path: 'out/pot-a-pinned-top.png' })
  await shot(page, 'pot-pinned-card', await cardClip(page))
  await scrollDrawerIntoView(page, 'Readouts')
  await page.mouse.move(800, 870)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'out/pot-a-readouts-full.png' })
  const rt = await page.getByRole('tab', { name: /Readouts/ }).first().boundingBox()
  console.log('rtab', JSON.stringify(rt))
  await shot(page, 'pot-readouts-pinned', { x: 327, y: Math.max(112, rt.y - 14), width: 1242, height: Math.min(830, 840 - Math.max(112, rt.y - 14)) })
  await scrollAllTop(page)
  // Release the pin.
  await page.mouse.click(over.x + over.width * (50 / 90), over.y + over.height * 0.5)
  await page.waitForTimeout(400)

  // Save run 1 to History.
  await page.getByRole('button', { name: /Save tracking result/ }).click()
  await page.waitForTimeout(700)
  const box = page.locator('dialog[open] input[type="text"]').first()
  await box.fill('At Run reference')
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1200)
  await openTab(page, 'History')
  await showAllHistory(page)
  await scrollDrawerIntoView(page, 'History')
  await page.mouse.move(800, 870)
  await page.screenshot({ path: 'out/pot-a-history-full.png' })
  await scrollAllTop(page)

  // Run 2: Reference None, drawn over the stored run 1.
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(800)
  await page.locator('[aria-label="Reference"]').getByText('None', { exact: true }).click()
  await closeFlyout(page)
  await openTab(page, 'Readouts')
  await runOne(page, {
    midrunAt: 21000,
    midrun: async () => {
      console.log('MID2 chips:', await chips(page))
      await scrollDrawerIntoView(page, 'Readouts')
      await page.mouse.move(800, 870)
      await page.screenshot({ path: 'out/pot-a-readouts-live-full.png' })
      const rt2 = await page.getByRole('tab', { name: /Readouts/ }).first().boundingBox()
      await shot(page, 'pot-readouts-live', { x: 327, y: Math.max(112, rt2.y - 14), width: 1242, height: Math.min(830, 840 - Math.max(112, rt2.y - 14)) })
      await scrollAllTop(page)
    },
  })
  await openTab(page, 'History') // closes nothing: just leaves a tab open
  await scrollAllTop(page)
  await page.mouse.move(800, 870)
  console.log('END2 chips:', await chips(page))
  await shot(page, 'pot-none-overlay', await cardClip(page))
  await statusReport('RUN2')
} finally {
  await browser.close()
}
