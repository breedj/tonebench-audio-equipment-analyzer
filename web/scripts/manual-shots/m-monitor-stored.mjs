// The Monitor page's second example: a stored run drawn under a live one.
//
//   Warming amplifier (tau 60 s), 1 kHz, Interval 5 s, Duration 0.75 min (45 s), defaults otherwise.
//   Run 1 at -20 dBV is saved as "Drive -20 dBV"; run 2 at -10 dBV is live with run 1 ticked in History.
import { launch, api, addMeasurement, openApp, selectMeasurement, shot, scrollAllTop } from './lib.mjs'
import { closeFlyout, openTab } from './state.mjs'

async function waitFinished(page, t0) {
  for (;;) {
    const t = await page.locator('body').innerText()
    if (/Finished/.test(t)) return
    if (Date.now() - t0 > 150000) throw new Error('run did not finish')
    await page.waitForTimeout(1000)
  }
}

const { browser, page, ids } = await launch({ reset: true })
try {
  await addMeasurement(ids.projectId, 'Monitor', 'Drive comparison')
  await api('POST', '/api/device/sim-profile', { dut: 'WarmingAmplifier' })
  await openApp(page)
  await selectMeasurement(page, 'Drive comparison')

  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  const dur = page.locator('label', { hasText: 'Duration (min)' }).locator('input')
  await dur.fill('0.75')
  await dur.press('Tab')
  await closeFlyout(page)

  // Run 1: -20 dBV.
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  let t0 = Date.now()
  await page.waitForTimeout(8000)
  await waitFinished(page, t0)
  await page.waitForTimeout(1000)
  console.log('run 1 took', ((Date.now() - t0) / 1000).toFixed(0), 's')
  const st1 = await api('GET', '/api/monitor/status')
  console.log('run 1: readings', st1.pointCount, 'first level', st1.points[0].left.levelDbv.toFixed(3), 'last', st1.points.at(-1).left.levelDbv.toFixed(3))
  console.log('run 1 THD', st1.points.map((p) => p.left.thdPercent.toFixed(3)).join(' '))

  await page.getByRole('button', { name: 'Save monitor result' }).click()
  await page.waitForTimeout(700)
  const box = page.locator('dialog[open] input[type="text"]').first()
  await box.fill('Drive -20 dBV')
  await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
  await page.waitForTimeout(1200)

  // Run 2: -10 dBV.
  await page.keyboard.press('Alt+1')
  await page.waitForTimeout(700)
  const lvl = page.locator('label', { hasText: /^\s*Level/ }).locator('input').first()
  await lvl.fill('-10')
  await lvl.press('Tab')
  await closeFlyout(page)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  t0 = Date.now()
  await page.waitForTimeout(8000)
  await waitFinished(page, t0)
  await page.waitForTimeout(1000)
  const st2 = await api('GET', '/api/monitor/status')
  console.log('run 2: readings', st2.pointCount, 'first level', st2.points[0].left.levelDbv.toFixed(3), 'last', st2.points.at(-1).left.levelDbv.toFixed(3))
  console.log('run 2 THD', st2.points.map((p) => p.left.thdPercent.toFixed(3)).join(' '))

  // History: tick the stored run, THD on the left axis, left input only.
  await openTab(page, 'History')
  await page.waitForTimeout(600)
  const eyes = page.getByRole('button', { name: /^Show .* on the chart$/ })
  console.log('eyes', await eyes.count())
  while (await eyes.count()) {
    await eyes.first().click()
    await page.waitForTimeout(600)
  }
  await page.getByLabel('Figure on the chart').selectOption({ label: 'THD' })
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(600)
  await page.getByLabel('Right input').uncheck()
  await closeFlyout(page)
  await scrollAllTop(page)
  await page.mouse.move(800, 870)
  await page.waitForTimeout(800)

  const strip = await page.locator('[data-chart-status-strip]').first().boundingBox()
  const plot = await page.locator('[data-monitor-plot]').boundingBox()
  const cardClip = { x: strip.x, y: strip.y, width: strip.width, height: plot.y + plot.height - strip.y + 14 }
  await shot(page, 'monitor-stored-overlay', cardClip)
  await page.screenshot({ path: 'out/mx-stored-full.png' })
  console.log('chips:', (await page.locator('[data-monitor-readouts]').innerText()).replace(/\s+/g, ' '))
  console.log('legend:', (await page.locator('[data-monitor-legend]').innerText()).replace(/\s+/g, ' '))
} finally {
  await browser.close()
}
