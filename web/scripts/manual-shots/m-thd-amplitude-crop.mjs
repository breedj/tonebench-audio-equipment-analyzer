// Crops the raw viewport captures of m-thd-amplitude-a/b/c.mjs into the manual's pictures. No bench needed.
// Usage: node m-thd-amplitude-crop.mjs  -> writes ../../src/manual/images/thd-amp-*.png and prints the sizes.
import { createRequire } from 'node:module'
import { existsSync, statSync } from 'node:fs'
const require = createRequire(import.meta.url)
const sharp = require('../../node_modules/sharp')
const here = (p) => new URL(p, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const OUT = here('./out')
const IMAGES = here('../../src/manual/images')

// name, raw file, region [left, top, width, height]
const JOBS = [
  ['thd-amp-panel', 'raw-panel', [0, 56, 1030, 830]],
  ['thd-amp-clip', 'raw-clip-pinned', [246, 126, 1354, 1034]],
  ['thd-amp-sinad', 'raw-clip-sinad', [246, 126, 1354, 1034]],
  ['thd-amp-classab', 'raw-classab', [246, 196, 1354, 964]],
  ['thd-amp-triode', 'raw-triode', [246, 126, 1354, 1034]],
  ['thd-amp-drawer', 'raw-drawer-live', [246, 838, 1354, 295]],
  ['thd-amp-readouts', 'raw-drawer-readouts', [246, 692, 1354, 516]],
  ['thd-amp-output-power', 'raw-power-run-w', [246, 124, 1354, 1060]],
  ['thd-amp-stop', 'raw-stop-run', [246, 124, 1354, 1060]],
  ['thd-amp-from', 'raw-from-run', [246, 222, 1354, 962]],
]
const only = process.argv.slice(2)
for (const [name, raw, region] of JOBS) {
  if (only.length && !only.includes(name)) continue
  const file = `${OUT}/${raw}.png`
  if (!existsSync(file)) { console.log('missing', raw); continue }
  const r = region ?? JSON.parse(process.env[`REGION_${name.replace(/-/g, '_')}`] ?? 'null')
  if (!r) { console.log('no region for', name); continue }
  const [left, top, width, height] = r
  const dest = `${IMAGES}/${name}.png`
  await sharp(file).extract({ left, top, width, height }).png({ palette: true, colours: 192, compressionLevel: 9 }).toFile(dest)
  console.log(name, `${width}x${height}`, `${(statSync(dest).size / 1024).toFixed(0)} kB`)
}
