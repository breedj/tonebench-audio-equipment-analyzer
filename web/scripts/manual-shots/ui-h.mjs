import { launch, shot, scrollAllTop, openApp, selectMeasurement } from './lib.mjs'
import { setupFft, single, closeFlyout } from './state.mjs'
import { rmSync, mkdirSync } from 'node:fs'

const API = 'http://127.0.0.1:8399'
const put = (p, body) => fetch(API + p, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const post = async (p, body) => (await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).text()

// ---- F7: the unpinned sidebar, floating open over the chart.
await put('/api/config/ui-layout', { sidebarPinned: false })
{
  const { browser, page } = await launch({ width: 1280, height: 800 })
  await setupFft(page)
  await single(page)
  await page.mouse.move(20, 200)
  await page.waitForTimeout(900)
  await shot(page, 'ui-sidebar-rail', { x: 0, y: 0, width: 1280, height: 560 })
  await browser.close()
}
await put('/api/config/ui-layout', { sidebarPinned: true })

// ---- G4: the FFT settings panel open, what a beginner reaches for next.
{
  const { browser, page } = await launch()
  await setupFft(page)
  await single(page)
  await page.keyboard.press('Alt+2')
  await page.waitForTimeout(700)
  await page.mouse.move(900, 860)
  await shot(page, 'ui-fft-panel', { x: 0, y: 56, width: 1030, height: 790 })
  await browser.close()
}

// ---- F9: the measurement bar of two other kinds.
{
  const { browser, page } = await launch()
  await openApp(page)
  await selectMeasurement(page, 'THD vs frequency')
  await page.mouse.move(900, 860)
  await shot(page, 'ui-measurement-bar-sweep', { x: 246, y: 58, width: 1354, height: 56 })
  await selectMeasurement(page, 'Scope 1 kHz')
  await page.mouse.move(900, 860)
  await shot(page, 'ui-measurement-bar-scope', { x: 246, y: 58, width: 1354, height: 56 })
  await browser.close()
}

// ---- F29: the dark theme, the one and only dark picture.
{
  const { browser, page } = await launch({ theme: 'dark' })
  await setupFft(page)
  await single(page)
  await page.mouse.move(900, 860)
  await shot(page, 'ui-dark', { x: 0, y: 0, width: 1600, height: 900 })
  await browser.close()
}

// ---- F4: the welcome page, with a few recent projects, one of them gone from disk.
{
  const dir = 'C:/Users/Public/Tonebench demo'
  mkdirSync(dir, { recursive: true })
  for (const [file, name] of [['Amplifier tests.tbench', 'Amplifier tests'], ['Old preamp.tbench', 'Old preamp']]) {
    rmSync(`${dir}/${file}`, { force: true })
    await post('/api/project/create', { name, notes: null, path: `${dir}/${file}` })
  }
  rmSync(`${dir}/Old preamp.tbench`, { force: true })
  await post('/api/project/open', { path: `${dir}/Bench demo.tbench` })
  await post('/api/project/close', {})
  const { browser, page } = await launch({ width: 1280, height: 800 })
  await page.goto('http://localhost:5173')
  await page.waitForTimeout(4500)
  await shot(page, 'ui-welcome', { x: 0, y: 0, width: 1280, height: 800 })
  await browser.close()
  await post('/api/project/open', { path: `${dir}/Bench demo.tbench` })
}
