import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * `ManualShot` is screenshots of real controls, and everything that can go wrong with one is
 * silent on the page.
 *
 * <p>A missing file is a build failure (the glob is eager), so that half needs no test. What
 * does: a shot whose <b>two themes disagree about its size</b>, which makes the page jump when
 * the theme is switched; a <b>declared height that is not the picture's</b>, which is the reflow
 * the attribute exists to prevent, arriving by another route; and a <b>capture nothing shows</b>,
 * which ships in the bundle for ever with nothing to say it is dead. The last of those is
 * `displayIcons.test.ts`'s own "no figure nothing asks for" rule, one folder along.</p>
 *
 * <p>This suite runs on `environment: 'node'`, so the component cannot be rendered — the pages
 * are read as text, which is what every audit of a `.vue` here does.</p>
 */

const IMAGES = resolve(__dirname, '../images')
const PAGES = resolve(__dirname, '../pages')

/** The width every capture is cropped to, mirrored from ManualShot.vue's own constant. */
const SHOT_WIDTH = 412

/** A PNG's size is the IHDR chunk, which is always the first one: two big-endian 32-bit fields. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(resolve(IMAGES, file))
  expect(bytes.subarray(1, 4).toString('ascii'), `${file} should be a PNG`).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function pageFiles(): string[] {
  return readdirSync(PAGES, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.vue'))
}

/** Every `<ManualShot shot="..." :height="N">` across the manual, with the page it is on. */
function shotsInPages(): { page: string; shot: string; height: number }[] {
  const found: { page: string; shot: string; height: number }[] = []
  for (const page of pageFiles()) {
    const text = readFileSync(resolve(PAGES, page), 'utf8')
    for (const tag of text.match(/<ManualShot\b[\s\S]*?\/>/g) ?? []) {
      const shot = tag.match(/\bshot="([^"]+)"/)?.[1]
      const height = tag.match(/:height="(\d+)"/)?.[1]
      expect(shot, `a <ManualShot> on ${page} names no shot`).toBeTruthy()
      expect(height, `the ${shot} shot on ${page} declares no height`).toBeTruthy()
      found.push({ page, shot: shot!, height: Number(height) })
    }
  }
  return found
}

describe('the manual’s screenshots', () => {
  it('shows some, so the rest of this suite is not vacuous', () => {
    expect(shotsInPages().length).toBeGreaterThanOrEqual(9)
  })

  it('has both themes of every shot, at the same size', () => {
    for (const { page, shot } of shotsInPages()) {
      const light = pngSize(`${shot}-light.png`)
      const dark = pngSize(`${shot}-dark.png`)
      // Different sizes would move the text under the picture when the theme is switched, on a
      // page where every other figure follows the theme without moving at all.
      expect(dark, `${shot} (${page}) should be the same size in both themes`).toEqual(light)
    }
  })

  it('declares the height the picture really is, at the one width', () => {
    for (const { page, shot, height } of shotsInPages()) {
      const size = pngSize(`${shot}-light.png`)
      expect(size.width, `${shot} (${page}) is cropped to a different width`).toBe(SHOT_WIDTH)
      // The attribute reserves the space before the image loads; a wrong one reserves the wrong
      // space, which is the reflow it was added to prevent.
      expect(size.height, `${shot} (${page}) declares a height it does not have`).toBe(height)
    }
  })

  it('shows every capture that is in the folder', () => {
    const wanted = new Set(shotsInPages().flatMap(({ shot }) => [`${shot}-light.png`, `${shot}-dark.png`]))
    for (const file of readdirSync(IMAGES)) {
      expect(wanted.has(file), `${file} is in the images folder and no page shows it`).toBe(true)
    }
  })
})
