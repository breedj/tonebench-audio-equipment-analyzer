// Shared helpers for the manual's screenshot captures. READ README.md FIRST.
//
// Drives the installed Microsoft Edge through playwright-core (no browser is downloaded), against
// the Vite dev server on :5173, which proxies to the simulator backend on :8399. Captures are the
// light theme, cropped from a 1600x900 (or 1280x800) viewport, and compressed to a palette PNG.
//
// ONE SCRIPT AT A TIME. `launch()` takes a lock file and waits if another script holds it, then puts the
// simulator backend and the demo project back in a known state; closing the browser releases the lock. So
// several people (or agents) can write capture scripts without stepping on each other's bench.
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync, unlinkSync, writeSync } from 'node:fs'
const require = createRequire(import.meta.url)
const sharp = require('../../node_modules/sharp')

const here = (name) => new URL(name, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

export const BASE = 'http://localhost:5173'
// SHOTS_HOST=localhost where a sandbox allows that name and not the literal address.
export const API = `http://${process.env.SHOTS_HOST ?? '127.0.0.1'}:8399`
export const OUT = here('./out')
export const DEMO_DIR = 'C:/Users/Public/Tonebench demo'
export const DEMO_PROJECT = `${DEMO_DIR}/Bench demo.tbench`
mkdirSync(OUT, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---- the lock ---------------------------------------------------------------------------------
const LOCK = here('./.lock')
let held = false
async function acquire() {
  for (;;) {
    try {
      const fd = openSync(LOCK, 'wx')
      writeSync(fd, String(process.pid))
      closeSync(fd)
      held = true
      return
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      // A script that died without releasing: its process is gone.
      try {
        const pid = Number(readFileSync(LOCK, 'utf8'))
        let alive = true
        try { process.kill(pid, 0) } catch (k) { alive = k.code === 'EPERM' }
        if (!alive) unlinkSync(LOCK)
      } catch {}
      await sleep(2000)
    }
  }
}
function release() {
  if (!held) return
  held = false
  try {
    rmSync(LOCK, { force: true })
  } catch {}
}
process.on('exit', release)
process.on('SIGINT', () => process.exit(130))

// ---- the bench --------------------------------------------------------------------------------
export async function api(method, path, body) {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}

/**
 * Puts the simulator and the app's stored layout back where every capture starts: Straight wire, noise on,
 * hum off, harmonic stack on, no crosstalk, no output stage, open load, no external source, external gain 0,
 * no microphones, no pinned panels, sidebar pinned, autosave on; and a fresh "Bench demo" project holding four empty
 * measurements (FFT 1 kHz loopback, THD vs frequency, Frequency response, Scope 1 kHz).
 * Returns the ids of those measurements by name.
 */
export async function resetBench() {
  await api('POST', '/api/device/sim-profile', {
    noiseEnabled: true, humEnabled: false, harmonicsEnabled: true, dut: 'StraightWire', crosstalkEnabled: false,
    outputStage: 'None', load: 'Open', externalSource: 'None',
  })
  await api('PUT', '/api/config/external-gain', { leftDb: 0, rightDb: 0, unit: 'Db' })
  await api('PUT', '/api/config/rail-pins', { kinds: {} })
  await api('PUT', '/api/config/ui-layout', { sidebarPinned: true })
  try { await api('POST', '/api/device/ranging', { mode: 'Auto' }) } catch {}
  // No microphone correction and an empty library: a capture never inherits a microphone.
  await api('PUT', '/api/microphones/inputs', { enabled: false, left: null, right: null }).catch(() => {})
  for (const m of (await api('GET', '/api/microphones').catch(() => null))?.entries ?? []) {
    await api('DELETE', `/api/microphones?name=${encodeURIComponent(m.name)}`).catch(() => {})
  }
  await api('POST', '/api/project/close').catch(() => {})
  for (const r of await api('GET', '/api/projects/recent').catch(() => [])) await api('POST', '/api/projects/recent/remove', { path: r.path }).catch(() => {})
  mkdirSync(DEMO_DIR, { recursive: true })
  // The server releases the file a moment after the project closes: retry rather than fail on EPERM.
  for (const ext of ['', '-wal', '-shm']) {
    for (let i = 0; ; i++) {
      try { rmSync(DEMO_PROJECT + ext, { force: true }); break } catch (e) { if (i >= 20) throw e; await sleep(500) }
    }
  }
  const project = await api('POST', '/api/project/create', { name: 'Bench demo', notes: null, path: DEMO_PROJECT })
  const ids = {}
  for (const [kind, name] of [['FFTSpectrum', 'FFT 1 kHz loopback'], ['ThdVsFrequency', 'THD vs frequency'], ['FrequencyResponse', 'Frequency response'], ['Oscilloscope', 'Scope 1 kHz']]) {
    ids[name] = (await api('POST', `/api/projects/${project.project.id}/measurement-types`, { kind, name, notes: null, paramsJson: null })).id
  }
  ids.projectId = project.project.id
  return ids
}

/**
 * Adds a measurement of any kind to the demo project before the page is opened, and returns its id.
 * `kind` is the server's kind string (see web/src/measurements/kinds.ts: 'ThdVsAmplitude', 'Impedance', ...).
 */
export async function addMeasurement(projectId, kind, name) {
  return (await api('POST', `/api/projects/${projectId}/measurement-types`, { kind, name, notes: null, paramsJson: null })).id
}

export async function launch({ width = 1600, height = 900, theme = 'light', scale = 1, reset = false } = {}) {
  await acquire()
  let ids = {}
  try {
    if (reset) ids = await resetBench()
    const browser = await chromium.launch({
      executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      headless: true,
      args: ['--lang=en-US'],
    })
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: scale,
      colorScheme: theme,
      locale: 'en-GB',
      timezoneId: 'Europe/Amsterdam',
    })
    // The app's own theme setting, so Auto never decides.
    await context.addInitScript((t) => {
      localStorage.setItem('tonebench.themeMode', t === 'dark' ? 'Dark' : 'Light')
    }, theme)
    const page = await context.newPage()
    page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
    const close = browser.close.bind(browser)
    browser.close = async () => {
      try {
        await close()
      } finally {
        release()
      }
    }
    return { browser, context, page, ids }
  } catch (e) {
    release()
    throw e
  }
}

/** Saves a crop of the page as a palette PNG. `clip` is in CSS pixels. Returns the file's size. */
export async function shot(page, name, clip, { minWidth = 1024 } = {}) {
  const raw = await page.screenshot({ clip, type: 'png' })
  const img = sharp(raw)
  const meta = await img.metadata()
  if (meta.width < minWidth) {
    throw new Error(`${name}: crop is ${meta.width}px wide, under ${minWidth}. Take a wider region.`)
  }
  const file = `${OUT}/${name}.png`
  await img.png({ palette: true, colours: 192, compressionLevel: 9 }).toFile(file)
  console.log(`${name}.png  ${meta.width}x${meta.height}  ${(statSync(file).size / 1024).toFixed(0)} kB`)
  return { width: meta.width, height: meta.height }
}

/** Opens the app on the demo project, past the splash. */
export async function openApp(page) {
  await page.goto(BASE)
  await page.waitForSelector('text=Bench demo', { timeout: 20000 })
  await page.waitForTimeout(3600) // the splash
  await page.mouse.move(900, 450)
  await page.waitForTimeout(400)
}

export async function selectMeasurement(page, name) {
  await page.getByRole('button', { name, exact: true }).first().click({ force: true })
  await page.waitForTimeout(1800)
}

/** Scrolls every scrolling ancestor of the element with this text back to the top. */
export async function scrollTopOf(page, text) {
  await page.evaluate((t) => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === t)
    for (let n = el; n; n = n.parentElement) if (n.scrollTop) n.scrollTop = 0
  }, text)
  await page.waitForTimeout(300)
}

/** The box of the nearest ancestor of the element with this text that is at least `minWidth` wide. */
export async function cardBox(page, text, minWidth = 900) {
  return page.evaluate(
    ({ t, minWidth }) => {
      const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === t)
      for (let n = el; n; n = n.parentElement) {
        const r = n.getBoundingClientRect()
        if (r.width >= minWidth) return { x: r.x, y: r.y, width: r.width, height: r.height }
      }
      return null
    },
    { t: text, minWidth },
  )
}

/** Scrolls every scrolled element on the page back to its top. */
export async function scrollAllTop(page) {
  await page.evaluate(() => document.querySelectorAll('*').forEach((e) => { if (e.scrollTop) e.scrollTop = 0 }))
  await page.waitForTimeout(300)
}

/** Scrolls the scrolling ancestors of the tab with this name to the bottom, so the open drawer is in view. */
export async function scrollDrawerIntoView(page, tabName) {
  await page.evaluate((n) => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim().startsWith(n))
    for (let e = tab; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = e.scrollHeight
  }, tabName)
  await page.waitForTimeout(500)
}
