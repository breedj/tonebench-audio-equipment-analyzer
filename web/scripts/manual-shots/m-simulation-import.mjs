// "Importing a simulation" page: every example in one session, on one fresh bench.
// The files are copies of the project's own docs/ltspice fixtures, in C:/Users/Public/Tonebench demo/simulations.
// Run: node m-simulation-import.mjs [fft|thdf|thda|scope]...   (no argument: all four)
import { start, openFileBrowser, pickFile, waitInspected, shotDialog, bodyText, openTab, showAllHistory, shot, OUT, scrollDrawerIntoView, api } from './m-simulation-import-lib.mjs'
import { selectMeasurement } from './lib.mjs'

const want = process.argv.slice(2)
const run = (s) => want.length === 0 || want.includes(s)
const { browser, page } = await start({ kinds: [['ThdVsAmplitude', 'THD vs amplitude']] })
const log = (...a) => console.log(...a)
const responses = []
page.on('response', async (r) => {
  if (r.url().includes('/api/simulations/') && r.request().method() === 'POST') {
    try {
      responses.push({ url: r.url(), status: r.status(), body: (await r.text()).slice(0, 600) })
    } catch {}
  }
})

async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    console.log('STEP FAILED', name, String(e.message).slice(0, 500))
    await page.screenshot({ path: `${OUT}/simimp-fail-${name}.png` }).catch(() => {})
  }
}

/** A wide crop around the open dialog: the dialog is 768 px, and every picture has to be 1024 or more. */
async function shotWide(name, heading) {
  const b = await page.evaluate((h) => {
    const el = [...document.querySelectorAll('h2')].find((e) => e.textContent.includes(h))
    for (let n = el; n; n = n.parentElement) {
      const r = n.getBoundingClientRect()
      if (r.width >= 700 && r.height >= 250) return { x: r.x, y: r.y, width: r.width, height: r.height }
    }
    return null
  }, heading)
  if (!b) throw new Error('no dialog ' + heading)
  const vw = page.viewportSize()
  const width = 1120
  const x = Math.max(0, Math.min(vw.width - width, b.x + b.width / 2 - width / 2))
  const y = Math.max(0, b.y - 24)
  const height = Math.min(vw.height - y, b.height + 48)
  return shot(page, name, { x, y, width, height })
}

async function shotChartAndDrawer(name) {
  await page.mouse.move(800, 1090)
  await page.waitForTimeout(600)
  return shot(page, name, { x: 250, y: 110, width: 1340, height: 900 })
}

async function importOn({ measurement, file, heading, before }) {
  await selectMeasurement(page, measurement)
  await openFileBrowser(page)
  await pickFile(page, file)
  await waitInspected(page, heading)
  if (before) await before()
}

async function tickAndFit() {
  await openTab(page, 'History')
  await showAllHistory(page)
  await page.getByRole('button', { name: 'Autofit', exact: true }).first().click()
  await page.waitForTimeout(1000)
  await scrollDrawerIntoView(page, 'History')
}

try {
  if (run('fft')) {
    await step('fft', async () => {
      await selectMeasurement(page, 'FFT 1 kHz loopback')
      await openFileBrowser(page)
      await page.waitForTimeout(500)
      const vw = page.viewportSize()
      await shot(page, 'simulation-import-browser', { x: (vw.width - 1120) / 2, y: 270, width: 1120, height: 540 })
      await pickFile(page, 'EL84 amplifier - transient.raw')
      await waitInspected(page, 'Import simulation')
      await shotWide('simulation-import-fft-dialog', 'Import simulation')
      await page.getByRole('button', { name: /^Import$/ }).click()
      await page.waitForTimeout(7000)
      log('FFT import responses:', JSON.stringify(responses.slice(-2)))
      for (const r of responses.slice(-1)) {
        const ids = r.body.match(/\d+/g)
        if (ids) {
          const d = await api('GET', `/api/measurements/${ids[0]}`)
          log('RESULT-KEYS', Object.keys(d).join(','))
          log('METRICS', JSON.stringify(d.metrics ?? d.metricRows ?? null).slice(0, 3000))
        }
      }
      await tickAndFit()
      await shotChartAndDrawer('simulation-import-fft-result')
      await page.getByRole('button', { name: /more actions|⋯|Actions/i }).first().click()
      await page.waitForTimeout(600)
      await page.getByText('Re-analyse…').first().click()
      await page.waitForTimeout(1500)
      await shotWide('simulation-import-reanalyse', 'Re-analyse simulation')
      await page.getByRole('button', { name: 'Cancel', exact: true }).click()
      await page.waitForTimeout(500)
    })
  }

  if (run('thdf')) {
    await step('thdf', async () => {
      await importOn({ measurement: 'THD vs frequency', file: 'EL84 amplifier - tone steps.raw', heading: 'Import simulation' })
      log((await bodyText(page)).split('Import simulation')[1]?.slice(0, 900))
      await shotWide('simulation-import-thdf-dialog', 'Import simulation')
      await page.getByRole('button', { name: /^Import$/ }).click()
      for (let i = 0; i < 90; i++) {
        if ((await bodyText(page)).includes('Imported.')) break
        await page.waitForTimeout(4000)
      }
      const t = await bodyText(page)
      const i = t.indexOf('Imported.')
      log('AFTER thdf:', i >= 0 ? t.slice(i, i + 900) : t.slice(0, 600))
      await page.screenshot({ path: `${OUT}/simimp-thdf-after.png` })
      await shotWide('simulation-import-thdf-note', 'Import simulation').catch((e) => log('note shot', e.message))
      await page.getByRole('button', { name: /^(Close|Cancel)$/ }).first().click()
      await page.waitForTimeout(800)
      await tickAndFit()
      await shotChartAndDrawer('simulation-import-thdf-result')
    })
  }

  if (run('thda')) {
    await step('thda', async () => {
      await selectMeasurement(page, 'THD vs amplitude')
      await page.keyboard.press('Alt+1')
      await page.waitForTimeout(700)
      const load = page.locator('label').filter({ hasText: /^\s*Load/ }).locator('input').first()
      await load.fill('8')
      await load.press('Tab')
      await page.waitForTimeout(400)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(600)
      await openFileBrowser(page)
      await pickFile(page, 'EL84 amplifier - level steps.raw')
      await waitInspected(page, 'Import simulation')
      const pick = async (label, text) => page.locator('label').filter({ hasText: new RegExp('^\\s*' + label) }).locator('select').first().selectOption({ label: text })
      await pick('Left channel', 'V(out) (V)')
      await pick('Drive node', 'V(in) (V)')
      await page.waitForTimeout(800)
      log((await bodyText(page)).split('Import simulation')[1]?.slice(0, 500))
      await shotWide('simulation-import-thda-dialog', 'Import simulation')
      await page.getByRole('button', { name: /^Import$/ }).click()
      for (let i = 0; i < 90; i++) {
        const t = await bodyText(page)
        if (t.includes('Imported.') || !(await page.getByRole('button', { name: /^Import$/ }).isVisible().catch(() => false))) break
        await page.waitForTimeout(4000)
      }
      await page.waitForTimeout(3000)
      log('AFTER thda:', (await bodyText(page)).slice(0, 300))
      await page.screenshot({ path: OUT + '/simimp-thda-after.png' })
      const close = page.getByRole('button', { name: /^(Close|Cancel)$/ }).first()
      if (await close.isVisible().catch(() => false)) await close.click()
      await page.waitForTimeout(800)
      await tickAndFit()
      await shotChartAndDrawer('simulation-import-thda-result')
    })
  }

  if (run('scope')) {
    await step('scope', async () => {
      await selectMeasurement(page, 'Scope 1 kHz')
      await page.getByRole('button', { name: 'Single', exact: true }).click()
      await page.waitForTimeout(5000)
      await openFileBrowser(page)
      await pickFile(page, 'EL84 amplifier - transient.raw')
      await waitInspected(page, 'Import simulated waveform')
      const set = async (label, v) => {
        const b = page.locator('label').filter({ hasText: new RegExp('^\\s*' + label) }).locator('input').first()
        await b.fill(v)
        await b.press('Tab')
      }
      await set('Start', '10')
      await set('Stop', '16')
      await page.waitForTimeout(600)
      log((await bodyText(page)).split('Import simulated waveform')[1]?.slice(0, 900))
      await shotWide('simulation-import-scope-dialog', 'Import simulated waveform')
      await page.getByRole('button', { name: /^Import$/ }).click()
      await page.waitForTimeout(9000)
      await tickAndFit().catch(() => {})
      await shotChartAndDrawer('simulation-import-scope-result')
    })
  }
} finally {
  await browser.close()
}
