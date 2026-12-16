// Screenshots for the impulse-response manual page (m-impulse.mjs). READ README.md FIRST.
// One run puts the simulator through five DUTs and takes every picture the page uses, plus the numbers it quotes.
import { launch, openApp, selectMeasurement, shot, api, OUT, API, cardBox, scrollAllTop, scrollDrawerIntoView } from './lib.mjs'
import { openTab } from './state.mjs'
import { writeFileSync, appendFileSync } from 'node:fs'

const LOG = `${OUT}/m-impulse.log`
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
  const pid = ids.projectId
  await add(pid, 'Loudspeaker', {})
  await add(pid, 'Triode harmonics', { levelValue: -6 })
  await add(pid, 'Bandpass', { resolutionMultiplier: 4 })
  await add(pid, 'Marginally stable', { resolutionMultiplier: 4 })
  await add(pid, 'Butterworth', {})
  await add(pid, 'New defaults', null)

  // ------------------------------------------------------------------ the three Setup panels on a new measurement
  await dut('Loudspeaker') // a DUT with a response: the simulator's straight-wire hint would sit across the top of the panel pictures
  await openApp(page)
  await selectMeasurement(page, 'New defaults')
  await step('panel-stimulus', async () => {
    await page.keyboard.press('Alt+1'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-stimulus', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await page.keyboard.press('Alt+2'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-gate', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await page.keyboard.press('Alt+3'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-reference', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  })

  // ------------------------------------------------------------------ loudspeaker
  await dut('Loudspeaker')
  await selectMeasurement(page, 'Loudspeaker')
  await step('speaker', async () => {
    await single(page)
    await page.waitForTimeout(1500)
    const st = await api('GET', '/api/impulse-response/status')
    log('speaker status keys', Object.keys(st).join(','))
    try { if (st.traces) {
      const t = st.traces.find((x) => x.kind === 'Left') ?? st.traces[0]
      const out = []
      for (const f of [100, 200, 500, 1000, 2000, 4000, 8000]) { let bi = 0; for (let i = 0; i < t.freqHz.length; i++) if (Math.abs(t.freqHz[i] - f) < Math.abs(t.freqHz[bi] - f)) bi = i; out.push(f + ':' + t.magnitudeMaxDb[bi].toFixed(3)) }
      log('gated magnitude @ gate 20 ms:', out.join(' '))
    } } catch (e) { log('trace read failed', e.message) }
    log('speaker status', JSON.stringify({ gatePre: st.gatePreMs, gatePost: st.gatePostMs, res: st.gateResolutionHz, lat: st.latencySamples, sr: st.sampleRateHz }))
    try {
      const im = st.impulses.find((x) => x.kind === 'Left') ?? st.impulses[0]
      log('impulse keys', Object.keys(im).join(','))
      let pk = 0, pkT = 0, refl = 0, reflT = 0
      for (let i = 0; i < im.timeS.length; i++) {
        const t = im.timeS[i] * 1000
        const hi = im.maxVolts[i], lo = im.minVolts[i]
        if (Math.abs(t) < 0.5) { if (hi > pk) { pk = hi; pkT = t } }
        if (t > 2.5 && t < 3.6) { if (Math.abs(lo) > Math.abs(refl)) { refl = lo; reflT = t } if (Math.abs(hi) > Math.abs(refl)) { refl = hi; reflT = t } }
      }
      log('speaker direct', pk.toFixed(4), 'at', pkT.toFixed(3), 'ms; reflection', refl.toFixed(4), 'at', reflT.toFixed(3), 'ms; ratio dB', (20 * Math.log10(Math.abs(refl) / pk)).toFixed(2), 'peakVolts', im.peakVolts)
    } catch (e) { log('impulse read failed', e.message) }
    await cardShot(page, 'impulse-speaker-volts')
    await drawerShot(page, 'impulse-measurement-tab', 'Measurement', 330)
    await openTab(page, 'Measurement') // close again
    await scrollAllTop(page)
    await page.getByRole('button', { name: /Normalised \(dB re peak\)/ }).first().click()
    await page.waitForTimeout(1200)
    await cardShot(page, 'impulse-speaker-normalised')
    await page.getByRole('button', { name: /Normalised \(dB re peak\)/ }).first().click()
    await page.waitForTimeout(600)
    // The gated response at the long gate, then saved so it can be laid under the short-gate run.
    await view(page, 'Gated response')
    await page.waitForTimeout(1800)
    await autofit(page)
    await cardShot(page, 'impulse-speaker-gated-20')
    await page.keyboard.press('Alt+6'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-display-gated', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await view(page, 'Impulse response')
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: /Save impulse result/ }).click()
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/x-save-dialog.png` })
    const box = page.locator('dialog[open] input[type="text"]').first()
    await box.fill('Gate 20 ms')
    await page.locator('dialog[open]').getByRole('button', { name: /^Save$/ }).click()
    await page.waitForTimeout(1500)
  })
  await step('speaker-short-gate', async () => {
    await page.keyboard.press('Alt+2'); await page.waitForTimeout(800)
    const after = page.locator('label', { hasText: 'After (ms)' }).locator('input')
    await after.fill('2.5'); await after.press('Tab')
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await single(page)
    await page.waitForTimeout(1500)
    const st = await api('GET', '/api/impulse-response/status')
    log('short gate', JSON.stringify({ gatePre: st.gatePreMs, gatePost: st.gatePostMs, res: st.gateResolutionHz }))
    log('status top keys', Object.keys(st).join(','))
    try { if (st.traces) {
      const t = st.traces.find((x) => x.kind === 'Left') ?? st.traces[0]
      const out = []
      for (const f of [100, 200, 500, 1000, 2000, 4000, 8000]) { let bi = 0; for (let i = 0; i < t.freqHz.length; i++) if (Math.abs(t.freqHz[i] - f) < Math.abs(t.freqHz[bi] - f)) bi = i; out.push(f + ':' + t.magnitudeMaxDb[bi].toFixed(3)) }
      log('gated magnitude @ gate 2.5 ms:', out.join(' '))
    } } catch (e) { log('trace read failed', e.message) }
    await cardShot(page, 'impulse-speaker-volts-short')
    await view(page, 'Gated response')
    await page.waitForTimeout(1800)
    await autofit(page)
    await cardShot(page, 'impulse-speaker-gated-2p5')
    await drawerShot(page, 'impulse-history-tab', 'History', 330)
    // tick the stored run's eye
    await page.getByRole('button', { name: /^Actions for/ }).first().click().catch((e) => log('menu', e.message))
    await page.waitForTimeout(600)
    await page.screenshot({ path: `${OUT}/x-history-menu-full.png` })
    const rt2 = await page.getByRole('tab', { name: /^History/ }).first().boundingBox()
    await shot(page, 'impulse-history-menu', { x: 246, y: 880, width: 1354, height: 290 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(400)
    const eye = page.getByRole('button', { name: /^Show .* on the chart$/ }).first()
    if (await eye.count()) { await eye.click(); await page.waitForTimeout(1500) }
    await openTab(page, 'History')
    await cardShot(page, 'impulse-speaker-gated-compare')
  })

  // ------------------------------------------------------------------ triode harmonics
  await dut('TriodeSingleEnded')
  await selectMeasurement(page, 'Triode harmonics')
  await step('triode', async () => {
    await single(page)
    await view(page, 'Harmonics')
    await page.waitForTimeout(1800)
    await autofit(page)
    await cardShot(page, 'impulse-triode-harmonics')
    try {
      const st2 = await api('GET', '/api/impulse-response/status')
      for (const h of st2.harmonics) {
        const ys = []
        for (let i = 0; i < h.fundamentalHz.length; i++) if (h.fundamentalHz[i] > 100 && h.fundamentalHz[i] < 5000) ys.push(h.levelDbc[i])
        ys.sort((a, b) => a - b)
        log('harmonic H' + h.order, 'median dBc over 100-5000 Hz', ys.length ? ys[ys.length >> 1].toFixed(2) : 'n/a', 'ends at', h.upperValidHz)
      }
    } catch (e) { log('harmonics read failed', e.message) }
    await page.keyboard.press('Alt+6'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-display-harmonics', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  })

  // ------------------------------------------------------------------ band-pass: decay surfaces and energy decay
  await dut('BandpassFilter')
  await selectMeasurement(page, 'Bandpass')
  await step('bandpass', async () => {
    await single(page)
    await page.waitForTimeout(1500)
    await view(page, 'Cumulative spectral decay')
    await waitAnalysed(page)
    await cardShot(page, 'impulse-bandpass-csd')
    await page.keyboard.press('Alt+4'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-decay', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    // the cursor readout on the surface (the 3D chart shows it once the pointer has rested)
    {
      const c = await wholeCard(page)
      await page.mouse.move(c.x + 560, c.y + 470); await page.waitForTimeout(400)
      await page.mouse.move(c.x + 562, c.y + 472); await page.waitForTimeout(2200)
      await shot(page, 'impulse-bandpass-csd-hover', { x: c.x, y: c.y, width: c.width, height: c.height })
    }
    await page.getByRole('button', { name: /3D view/ }).first().click()
    await page.waitForTimeout(700)
    await shot(page, 'impulse-3d-popover', { x: 246, y: 120, width: 1354, height: 560 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await page.keyboard.press('Alt+6'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-display-csd', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await page.keyboard.press('Alt+5'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-range-csd', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    // the flat views
    await page.getByRole('button', { name: 'Waterfall (f)', exact: true }).first().click().catch(() => {})
    await page.getByRole('button', { name: 'Sonogram', exact: true }).first().click()
    await page.waitForTimeout(1800)
    {
      const c = await wholeCard(page)
      await page.mouse.move(c.x + 680, c.y + 400); await page.waitForTimeout(300)
      await page.mouse.move(c.x + 682, c.y + 402); await page.waitForTimeout(900)
      await shot(page, 'impulse-bandpass-csd-sonogram', { x: c.x, y: c.y, width: c.width, height: c.height })
      for (const [dx, dy] of [[620, 140], [620, 900]]) log('bandpass csd sono readout', dx, dy, await readout(page, dx, dy))
    }
    await page.getByRole('button', { name: 'Waterfall (f)', exact: true }).first().click()
    await page.waitForTimeout(1500)
    await view(page, 'Burst decay')
    await waitAnalysed(page)
    await cardShot(page, 'impulse-bandpass-burst')
    await page.getByRole('button', { name: 'Waterfall (p)', exact: true }).first().click()
    await page.waitForTimeout(1800)
    await cardShot(page, 'impulse-bandpass-burst-p')
    await page.getByRole('button', { name: 'Sonogram', exact: true }).first().click()
    await page.waitForTimeout(1800)
    await cardShot(page, 'impulse-bandpass-burst-sono')
    for (const [dx, dy] of [[620, 140], [620, 300], [620, 500], [620, 700], [620, 900]]) log('bandpass burst sono readout', dx, dy, await readout(page, dx, dy))
    await page.getByRole('button', { name: 'Waterfall (f)', exact: true }).first().click()
    await page.waitForTimeout(1200)
    await view(page, 'Energy decay (RT60)')
    await page.waitForTimeout(2500)
    await cardShot(page, 'impulse-bandpass-energy')
    await drawerShot(page, 'impulse-acoustics-bandpass', 'Acoustics', 760)
    const en = await api('GET', '/api/impulse-response/energy-decay')
    const b = en.broadband
    log('bandpass energy broadband', JSON.stringify({ t30: b.t30 && b.t30.timeS, t20: b.t20 && b.t20.timeS, edt: b.edt && b.edt.timeS, c50: b.c50Db, c80: b.c80Db, d50: b.d50Percent, ct: b.centreTimeS, range: b.decayRangeDb }))
    for (const o of en.octaves) log('octave', o.centreHz, 't30', o.t30 && o.t30.timeS, 'lim', o.filterLimitS, 'range', o.decayRangeDb)
  })

  // ------------------------------------------------------------------ marginally stable: burst decay
  await dut('MarginallyStable')
  await selectMeasurement(page, 'Marginally stable')
  await step('marginal', async () => {
    await single(page)
    await view(page, 'Burst decay')
    await waitAnalysed(page)
    await cardShot(page, 'impulse-marginal-burst')
    await page.getByRole('button', { name: 'Sonogram', exact: true }).first().click()
    await page.waitForTimeout(1800)
    await cardShot(page, 'impulse-marginal-burst-sono')
    for (const [dx, dy] of [[620, 140], [620, 300], [620, 500], [620, 700], [620, 900]]) log('marginal burst sono readout', dx, dy, await readout(page, dx, dy))
    await page.getByRole('button', { name: 'Waterfall (p)', exact: true }).first().click()
    await page.waitForTimeout(1800)
    await cardShot(page, 'impulse-marginal-burst-p')
    await page.getByRole('button', { name: 'Waterfall (f)', exact: true }).first().click()
    await page.waitForTimeout(1200)
    await view(page, 'Cumulative spectral decay')
    await waitAnalysed(page)
    await cardShot(page, 'impulse-marginal-csd')
  })

  // ------------------------------------------------------------------ Butterworth: step response
  await dut('ButterworthLowPass')
  await selectMeasurement(page, 'Butterworth')
  await step('butterworth', async () => {
    await single(page)
    await page.waitForTimeout(1500)
    await view(page, 'Step response')
    await page.waitForTimeout(2500)
    await autofit(page)
    await cardShot(page, 'impulse-butter-step')
    await page.keyboard.press('Alt+6'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-display-step', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await page.keyboard.press('Alt+5'); await page.waitForTimeout(900)
    await shot(page, 'impulse-panel-range-step', { x: 0, y: 58, width: 1300, height: 820 })
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    await drawerShot(page, 'impulse-acoustics-butter', 'Acoustics', 520)
    const sr = await api('GET', '/api/impulse-response/step')
    log('butter step', JSON.stringify({ settled: sr.settledLevel, rise: sr.riseTimeS, over: sr.overshootPercent, settle: sr.settlingTimeS, win: sr.readingWindowS }))
  })
} finally {
  await browser.close()
}
