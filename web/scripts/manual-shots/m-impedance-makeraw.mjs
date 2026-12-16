// Writes the AC file the impedance page's import example opens: the exact small-signal solution of
//   V1 in 0 AC 1 / Re in a 6.4 / Rm a 0 53.6 / Lm a 0 75.83m / Cm a 0 164.96u / .ac dec 100 1 1Meg
// in the layout LTspice writes (UTF-16 header, complex double, V(in) and I(V1)). It is NOT a run of
// LTspice: it is the closed-form answer of that netlist, which is what LTspice computes for a linear
// circuit. The current is negative, as a source's current into its own + terminal is.
// Run: node m-impedance-makeraw.mjs
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT_DIR = 'C:/Users/Public/Tonebench demo'
mkdirSync(OUT_DIR, { recursive: true })

const re = 6.4
const rm = 53.6
const lm = 75.83e-3
const cm = 164.96e-6

const points = []
for (let k = 0; k <= 600; k++) points.push(10 ** (k / 100))

function z(f) {
  const w = 2 * Math.PI * f
  // Y of the parallel branch, then Z = Re + 1/Y.
  const yr = 1 / rm
  const yi = w * cm - 1 / (w * lm)
  const d = yr * yr + yi * yi
  return { r: re + yr / d, i: -yi / d }
}

const lines = [
  'Title: * Modelled driver',
  'Date: Tue Dec 15 12:00:00 2026',
  'Plotname: AC Analysis',
  'Flags: complex double forward log nocompression',
  'No. Variables: 3',
  `No. Points:          ${points.length}`,
  'Offset:    0.0000000000000000e+00',
  'Variables:',
  '\t0\tfrequency\tfrequency',
  '\t1\tV(in)\tvoltage',
  '\t2\tI(V1)\tdevice_current',
  'Binary:\n',
]
const header = Buffer.from(lines.join('\n'), 'utf16le')
const body = Buffer.alloc(points.length * 3 * 16)
let at = 0
for (const f of points) {
  const zz = z(f)
  // I = -V/Z with V = 1: -(conj Z)/|Z|^2
  const m2 = zz.r * zz.r + zz.i * zz.i
  const row = [f, 0, 1, 0, -zz.r / m2, zz.i / m2]
  for (const v of row) {
    body.writeDoubleLE(v, at)
    at += 8
  }
}
writeFileSync(`${OUT_DIR}/Modelled driver.raw`, Buffer.concat([header, body]))
console.log('wrote', points.length, 'points')
