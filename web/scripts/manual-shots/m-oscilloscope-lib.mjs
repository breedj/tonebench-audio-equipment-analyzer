// Helpers for the Oscilloscope page's examples (m-oscilloscope-*.mjs).
//
// A scope measurement is set up by writing its stored settings (params_json) through the API before the
// page is opened: the screen restores them on selection, which is quicker and steadier than driving every
// panel. The panels themselves are driven only where a picture of them is wanted.
//
// The stored generator is the shape the CLIENT writes (GeneratorChannelRequest): tones are {freqHz, ampDbv},
// and each kind keeps its settings in its own block (wave, burst, ...).
import { api, shot, selectMeasurement as selectRaw, scrollAllTop } from './lib.mjs'

/** Stops any run (selection is refused while one is going), closes the results drawer, opens the measurement. */
export async function selectMeasurement(page, name) {
  await api('POST', '/api/oscilloscope/cancel').catch(() => {})
  await page.waitForTimeout(600)
  const close = page.getByRole('button', { name: 'Close results' })
  if (await close.isVisible().catch(() => false)) { await close.click(); await page.waitForTimeout(500) }
  await selectRaw(page, name)
  const title = (await page.locator('h1, [data-measurement-name]').first().innerText().catch(() => '')).trim()
  console.log('  opened:', name)
}

export { scrollAllTop }

export const offChannel = () => ({ enabled: false, kind: 'Tones', tones: [] })
export const toneChannel = (freqHz, ampDbv) => ({ enabled: true, kind: 'Tones', tones: [{ freqHz, ampDbv }] })
export const waveChannel = (kind, freqHz, levelDbv, dutyPercent = 50) => ({ enabled: true, kind, tones: [], wave: { freqHz, levelDbv, dutyPercent } })
export const burstChannel = (freqHz, levelDbv, cyclesOn, cyclesOff) => ({ enabled: true, kind: 'ToneBurst', tones: [], burst: { freqHz, levelDbv, cyclesOn, cyclesOff } })

/** The time window a record of `rec` seconds with pre-trigger fraction `pre` lands on. */
export const windowOf = (rec, pre) => ({ chartTimeFromS: -pre * rec, chartTimeToS: (1 - pre) * rec })

/** The settings a new scope measurement starts on, plus whatever the example changes. */
export function scopeParams(over = {}) {
  const base = {
    sampleRateHz: 192000,
    recordSeconds: 0.02,
    preTriggerFraction: 0.25,
    mode: 'Auto',
    triggerKind: 'Edge',
    triggerSource: 'ChannelA',
    triggerSlope: 'Rising',
    triggerLevelV: 0,
    triggerHysteresisV: 0,
    holdoffSeconds: 0,
    processLeft: true,
    processRight: false,
    generator: { left: toneChannel(1000, -6), right: offChannel(), snapToBin: false },
  }
  const out = { ...base, ...over }
  // The window follows the record unless the example sets it.
  if (over.chartTimeFromS === undefined) Object.assign(out, windowOf(out.recordSeconds, out.preTriggerFraction))
  return out
}

/** Adds a scope measurement to the demo project with these settings; returns its id. */
export async function addScope(projectId, name, over) {
  return (await api('POST', `/api/projects/${projectId}/measurement-types`, { kind: 'Oscilloscope', name, notes: null, paramsJson: JSON.stringify(scopeParams(over)) })).id
}

export const press = (page, name) => page.getByRole('button', { name, exact: true }).first().click()
export const park = async (page) => { await page.mouse.move(800, 885); await page.waitForTimeout(400) }

/** The chart card (status strip, toolbar, legend, plot, zoom bar) plus the drawer's tab strip below it. */
export const CARD = { x: 246, y: 116, width: 1354, height: 700 }

export async function status() {
  return api('GET', '/api/oscilloscope/status')
}

/** Presses Single and waits until the run has stopped holding a record. */
export async function single(page, wait = 1500) {
  await press(page, 'Single')
  const t0 = Date.now()
  for (;;) {
    const s = await status()
    const running = s.phase === 'WaitingForTrigger' || s.phase === 'Measuring'
    if (!running && s.hasRecord) break
    if (Date.now() - t0 > 12000) { await page.getByRole('button', { name: 'Stop', exact: true }).first().click({ timeout: 2000 }).catch(() => {}); throw new Error('single never finished ' + s.phase) }
    await page.waitForTimeout(300)
  }
  await page.waitForTimeout(wait)
}

/** Presses Run, lets it go for `ms`, and presses Stop. */
export async function runFor(page, ms) {
  await press(page, 'Run')
  await page.waitForTimeout(ms)
  await press(page, 'Stop')
  await page.waitForTimeout(1200)
}

export async function strip(page) {
  return (await page.locator('[data-chart-status-strip]').first().innerText()).replace(/\s+/g, ' ').trim()
}

export async function legend(page) {
  return (await page.locator('[data-scope-legend]').first().innerText()).replace(/\s+/g, ' ').trim()
}

export { shot, api }
