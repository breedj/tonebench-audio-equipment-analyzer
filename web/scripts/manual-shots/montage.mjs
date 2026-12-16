// Builds one review sheet from named captures, so several can be checked in one look.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const sharp = require('../../node_modules/sharp')

const names = process.argv.slice(3)
const out = process.argv[2]
const W = 1000
const tiles = []
let y = 0
for (const n of names) {
  const buf = await sharp(`out/${n}.png`).resize({ width: W }).png().toBuffer()
  const m = await sharp(buf).metadata()
  tiles.push({ input: buf, left: 0, top: y })
  y += m.height + 8
}
await sharp({ create: { width: W, height: y, channels: 3, background: '#888' } }).composite(tiles).png().toFile(`out/${out}.png`)
console.log(out, W, y)
