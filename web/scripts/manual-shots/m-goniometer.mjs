// The FFT screen's Goniometer tab (goniometer page), on stereo noise with a strong centre: the left
// and right channel of a .wav this script writes beside the demo project.
import { writeFileSync } from 'node:fs'
import { launch, shot, api, DEMO_DIR, scrollDrawerIntoView } from './lib.mjs'
import { setupFft, openTab } from './state.mjs'

const RATE = 48000
const FRAMES = RATE * 4
const FILE = `${DEMO_DIR}/stereo-noise.wav`

/**
 * Something like music, so that now, recent and highest are three different outlines: a centre that is
 * struck twice a second, a quieter part panned to the right struck in between, and wide noise under both.
 */
function writeStereoNoise() {
  let seed = 7
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1
  }
  const data = Buffer.alloc(44 + FRAMES * 4)
  data.write('RIFF', 0); data.writeUInt32LE(36 + FRAMES * 4, 4); data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22); data.writeUInt32LE(RATE, 24)
  data.writeUInt32LE(RATE * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34)
  data.write('data', 36); data.writeUInt32LE(FRAMES * 4, 40)
  const part = [0, 0, 0]
  for (let i = 0; i < FRAMES; i++) {
    for (let k = 0; k < 3; k++) part[k] += 0.23 * (random() - part[k])
    const beat = (i / RATE) % 0.5
    const mid = 0.9 * Math.exp(-7 * beat) * part[0]
    const right = 0.6 * Math.exp(-9 * ((beat + 0.25) % 0.5)) * part[1]
    const side = 0.12 * part[2]
    data.writeInt16LE(Math.round(20000 * (mid + 0.35 * right - side)), 44 + 4 * i)
    data.writeInt16LE(Math.round(20000 * (mid + right + side)), 46 + 4 * i)
  }
  writeFileSync(FILE, data)
}

writeStereoNoise()
const { browser, page } = await launch({ reset: true })
try {
  await setupFft(page)
  await page.getByRole('button', { name: /^View/ }).first().click()
  await page.waitForTimeout(400)
  await page.getByRole('switch', { name: /^Goniometer/ }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await openTab(page, 'Goniometer')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(1500)

  const channel = (side) => ({ enabled: true, tones: [], kind: 'Arbitrary', arbitrary: { path: FILE, channel: side, levelDbv: -12 } })
  await api('POST', '/api/generator', { left: channel('Left'), right: channel('Right') })
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Reset highest' }).locator('visible=true').click()
  await scrollDrawerIntoView(page, 'Goniometer')
  await page.mouse.move(800, 20)
  await page.waitForTimeout(4000)

  const tab = await page.getByRole('tab', { name: /Goniometer/ }).first().boundingBox()
  const reset = await page.getByRole('button', { name: 'Reset highest' }).locator('visible=true').boundingBox()
  const figure = await page.locator('svg[aria-label^="Goniometer"]').boundingBox()
  console.log(await page.locator('svg[aria-label^="Goniometer"]').getAttribute('aria-label'), JSON.stringify({ tab, reset, figure }))
  const x = Math.max(0, Math.round(tab.x - 110))
  await shot(page, 'm-goniometer', { x, y: Math.round(tab.y - 12), width: Math.round(reset.x + reset.width + 24 - x), height: Math.round(figure.y + figure.height - tab.y + 24) })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  // Closed any sooner, the simulator is left running and the next script cannot reset the project.
  await page.waitForTimeout(1500)
} finally {
  await browser.close()
}
