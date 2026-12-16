// Cuts the impedance page's wide pictures out of the full-page screenshots the capture scripts left in out/.
// Run: node m-impedance-crop.mjs
import { createRequire } from 'node:module'
import { statSync } from 'node:fs'
const require = createRequire(import.meta.url)
const sharp = require('../../node_modules/sharp')
const here = (name) => new URL(name, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const OUT = here('./out')

const jobs = [
  ['imp-a-swapped-full', 'impedance-swapped', { left: 246, top: 122, width: 1354, height: 855 }],
  ['imp-a-wrong-open-full', 'impedance-wrong-open', { left: 246, top: 122, width: 1354, height: 330 }],
  ['imp-a-calibrate-done', 'impedance-calibrate-panel', { left: 246, top: 118, width: 1354, height: 892 }],
  ['imp-b-readings-full', 'impedance-speaker-readings', { left: 246, top: 118, width: 1354, height: 892 }],
  ['imp-c-dialog-full', 'impedance-import-dialog', { left: 250, top: 0, width: 1100, height: 690 }],
]
for (const [src, name, region] of jobs) {
  const file = `${OUT}/${name}.png`
  await sharp(`${OUT}/${src}.png`).extract(region).png({ palette: true, colours: 192, compressionLevel: 9 }).toFile(file)
  const meta = await sharp(file).metadata()
  console.log(`${name}.png  ${meta.width}x${meta.height}  ${(statSync(file).size / 1024).toFixed(0)} kB`)
}
