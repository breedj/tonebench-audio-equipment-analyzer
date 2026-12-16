import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * `ManualShot` is screenshots of the real app, and everything that can go wrong with one is silent
 * on the page.
 *
 * <p>A missing file is a build failure (the glob is eager), so that half needs no test. What does:
 * a <b>declared size that is not the picture's</b>, which is the reflow the attributes exist to
 * prevent, arriving by another route; a <b>capture narrower than 1024 px</b>, which would be
 * soft in the larger view every manual figure opens in; a <b>capture nothing shows</b>, which ships
 * in the bundle for ever with nothing to say it is dead; and a <b>stray dark capture</b>, because
 * the screenshots are the light theme only and the one dark example is the user-interface page's
 * own.</p>
 *
 * <p>This suite runs on `environment: 'node'`, so the component cannot be rendered — the pages are
 * read as text, which is what every audit of a `.vue` here does.</p>
 */

const IMAGES = resolve(__dirname, '../images')
const PAGES = resolve(__dirname, '../pages')

/** The nine filter-card captures from before the 1024 px rule: 412 px wide, and no `width` on the tag. */
const LEGACY_WIDTH = 412
const LEGACY = new Set([
  'filter-convolution',
  'filter-delay',
  'filter-gain',
  'filter-graphiceq',
  'filter-highpass',
  'filter-lowpass',
  'filter-notch',
  'filter-peaking',
  'filter-response',
])

/** The one dark-theme picture in the manual: the user-interface page's example of the dark theme. */
const DARK_EXAMPLE = 'ui-dark.png'

/** The narrowest a new capture may be. */
const MIN_WIDTH = 1024

/** A PNG's size is the IHDR chunk, which is always the first one: two big-endian 32-bit fields. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(resolve(IMAGES, file))
  expect(bytes.subarray(1, 4).toString('ascii'), `${file} should be a PNG`).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

function pageFiles(): string[] {
  return readdirSync(PAGES, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.vue'))
}

interface Shot {
  page: string
  shot: string
  height: number
  width: number | null
  alt: string | null
}

/** Every `<ManualShot shot="..." ...>` across the manual, with the page it is on. */
function shotsInPages(): Shot[] {
  const found: Shot[] = []
  for (const page of pageFiles()) {
    const text = readFileSync(resolve(PAGES, page), 'utf8')
    for (const tag of text.match(/<ManualShot\b[\s\S]*?\/>/g) ?? []) {
      const shot = tag.match(/\bshot="([^"]+)"/)?.[1]
      const height = tag.match(/:height="(\d+)"/)?.[1]
      const width = tag.match(/:width="(\d+)"/)?.[1]
      const alt = tag.match(/\balt="([^"]+)"/)?.[1]
      expect(shot, `a <ManualShot> on ${page} names no shot`).toBeTruthy()
      expect(height, `the ${shot} shot on ${page} declares no height`).toBeTruthy()
      found.push({ page, shot: shot!, height: Number(height), width: width ? Number(width) : null, alt: alt ?? null })
    }
  }
  return found
}

describe('the manual’s screenshots', () => {
  it('shows some, so the rest of this suite is not vacuous', () => {
    expect(shotsInPages().length).toBeGreaterThanOrEqual(9)
  })

  it('has one light capture per shot and no dark twin, but for the one dark example', () => {
    for (const file of readdirSync(IMAGES)) {
      if (file === DARK_EXAMPLE) continue
      expect(file, `${file}: captures are the light theme only, with no -light or -dark suffix`).not.toMatch(/-(light|dark)\.png$/)
    }
  })

  it('shows the dark example on the user-interface page and nowhere else', () => {
    const using = shotsInPages().filter((s) => `${s.shot}.png` === DARK_EXAMPLE)
    expect(using.length).toBeGreaterThan(0)
    for (const { page } of using) expect(page, 'the dark picture belongs to the user-interface page').toBe('UserInterfacePage.vue')
  })

  it('declares the size the picture really is', () => {
    for (const { page, shot, height, width } of shotsInPages()) {
      const size = pngSize(`${shot}.png`)
      // The attributes reserve the space before the image loads; wrong ones reserve the wrong
      // space, which is the reflow they were added to prevent.
      expect(size.height, `${shot} (${page}) declares a height it does not have`).toBe(height)
      expect(size.width, `${shot} (${page}) declares a width it does not have`).toBe(width ?? LEGACY_WIDTH)
    }
  })

  it('is at least 1024 px wide, but for the nine filter cards that came first', () => {
    for (const { page, shot, width } of shotsInPages()) {
      if (LEGACY.has(shot)) {
        expect(width, `${shot} (${page}) is a legacy shot and carries no width`).toBeNull()
        continue
      }
      expect(width, `${shot} (${page}) must declare its width`).not.toBeNull()
      expect(width!, `${shot} (${page}) is narrower than ${MIN_WIDTH} px`).toBeGreaterThanOrEqual(MIN_WIDTH)
    }
  })

  it('gives every shot alt text a reader can use', () => {
    for (const { page, shot, alt } of shotsInPages()) {
      expect(alt, `${shot} (${page}) has no alt text`).toBeTruthy()
      expect(alt!.length, `${shot} (${page}) has alt text too short to describe a picture`).toBeGreaterThan(30)
    }
  })

  it('shows every capture that is in the folder', () => {
    const wanted = new Set(shotsInPages().map(({ shot }) => `${shot}.png`))
    for (const file of readdirSync(IMAGES)) {
      expect(wanted.has(file), `${file} is in the images folder and no page shows it`).toBe(true)
    }
  })
})
