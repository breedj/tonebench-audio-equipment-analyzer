// Crops the no-tone run's full-page capture (out/wf2-p3-full.png, taken by m-wow-flutter-b.mjs) to the chart card.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const sharp = require('../../node_modules/sharp')
await sharp('out/wf2-p3-full.png').extract({ left: 246, top: 58, width: 1354, height: 762 }).png({ palette: true, colours: 192, compressionLevel: 9 }).toFile('out/wf2-no-tone.png')
console.log('wf2-no-tone.png 1354x762')
