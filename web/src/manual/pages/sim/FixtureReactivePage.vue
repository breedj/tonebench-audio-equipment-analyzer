<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { impedanceCurves } from '../../sim/curves'
import { FIXTURE, fixtureReactive } from '../../sim/models'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (chirp, 24 kHz span, −20 dBV, 1/48 octave, 2 averages):
// 6.00 Ω at 1.2° at 20 Hz, 8.49 Ω at 45.1° at 955 Hz, 73.8 Ω at 85.3° at 10 kHz, 350 Ω at 88.8°
// at 20 kHz; median 89 Ω, coherence 1.000. The model agrees to 0.1 % and 0.2° — including the
// 350 Ω, which is the un-prewarped bilinear mapping's tan(πf/fs) growth of the inductance at
// 48 kHz, not the analog 126 Ω.
const R = FIXTURE.referenceOhms
const rs = FIXTURE.reactiveOhms
const L = FIXTURE.reactiveHenry
const cornerHz = rs / (2 * Math.PI * L)
const z = computed(() => impedanceCurves(fixtureReactive(48_000), R, 10, 22_800))

const series = computed<ManualSeries[]>(() => [
  { name: '|Z| (Ω)', points: z.value.magnitudeOhms, color: 'left' },
  { name: 'Phase (°)', points: z.value.phaseDeg, color: 'phase', axis: 'y2' },
])
const markers = computed<ManualMarker[]>(() => [
  { x: cornerHz, label: `45° at ${formatHz(cornerHz)}`, color: 'amber' },
  { y: rs, label: `${rs} Ω`, color: 'grey' },
])
/** The analog RL, for comparison: the simulator's discrete fixture departs from it towards Nyquist. */
const analogAt = (f: number) => {
  const w = 2 * Math.PI * f
  return { ohms: Math.hypot(rs, w * L), deg: (Math.atan2(w * L, rs) * 180) / Math.PI }
}
/** What the simulator's fixture actually presents at a 48 kHz rate, read off the curve. */
const zAt = (f: number) => {
  const pts = z.value.magnitudeOhms
  let b = 0
  for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i]![0] - f) < Math.abs(pts[b]![0] - f)) b = i
  return { ohms: pts[b]![1], deg: z.value.phaseDeg[b]![1] }
}
const row = (f: number, label: string) =>
  [label, `${zAt(f).ohms.toFixed(zAt(f).ohms < 100 ? 2 : 0)} Ω at ${zAt(f).deg.toFixed(1)}° (analog RL: ${analogAt(f).ohms.toFixed(analogAt(f).ohms < 100 ? 2 : 0)} Ω at ${analogAt(f).deg.toFixed(1)}°)`] as const
</script>

<template>
  <div>
    <h1>Fixture: 6 Ω + 1 mH</h1>

    <p>
      This is the same {{ R }} Ω simulated fixture as
      <button type="button" class="manual-link" @click="showPage('sim-fixture-8-ohm')">Fixture: 8 Ω</button>,
      with a <strong>{{ rs }} Ω resistor in series with {{ L * 1000 }} mH</strong> across it. It is the
      simplest load with a phase angle. Use it to check that the
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      measurement recovers <em>reactance</em> and not only magnitude. Reactance is the part of
      impedance that a coil or capacitor adds.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Impedance (Z)</td><td>How hard a part resists an alternating current, in ohms (Ω).</td></tr>
        <tr><td>Phase</td><td>How far the voltage runs ahead of the current. A coil pushes it towards +90°.</td></tr>
        <tr><td>Reactance</td><td>The part of impedance a coil adds. It rises with frequency.</td></tr>
        <tr><td>Corner</td><td>The frequency where reactance equals resistance. Here the phase is 45°.</td></tr>
        <tr>
          <td>Coherence</td>
          <td>A score from 0 to 1 that shows how well the two channels agree. 1.000 is perfect.</td>
        </tr>
        <tr>
          <td>Complex plane</td>
          <td>A plot with resistance across and reactance up. The app names this view <strong>Complex plane</strong>.</td>
        </tr>
      </tbody>
    </table>

    <h2>What the fixture does</h2>
    <p>
      The impedance is <code>Z = R + jωL</code>. It is {{ rs }} Ω at DC. It reaches 45° where the
      reactance equals the resistance, at <strong>{{ formatHz(cornerHz) }}</strong>. Above that it
      climbs at 6 dB per octave towards 90°.
    </p>
    <p>
      On a log-log |Z| plot that is a straight line above the corner. On the phase axis it is a
      steady climb. The two must agree. A rising magnitude with a <em>flat</em> phase is the classic
      sign of two channels taken from different records. A passive coil cannot do one without the
      other, so this fixture catches that fault.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        row(20, '20 Hz'),
        row(100, '100 Hz'),
        row(cornerHz, formatHz(cornerHz)),
        row(1000, '1 kHz'),
        row(5000, '5 kHz'),
        row(10_000, '10 kHz'),
        row(20_000, '20 kHz'),
        ['Median |Z|', 'about 89 Ω over the band — the median of a curve that spends most of its decades on the rising part'],
        ['Coherence', '1.000 across the band'],
      ]"
    />

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — the only measurement a fixture is for. On every other screen the left input carries the
        generator untouched, so selecting the fixture there measures nothing.
      </li>
    </ul>

    <h2>Impedance</h2>
    <p>
      Pick <strong>Fixture: 6 Ω + 1 mH</strong> from the <strong>DUT</strong> list in the status bar.
      The simulated fixture sits on the <strong>right</strong> input. The left input taps the
      generator side. The settings below are the ones the figures on this page were read with. They
      are not the screen's defaults, which are Pink noise at 6 dBV, 10 averages and 1/3 octave
      smoothing.
    </p>
    <SettingsTable
      :rows="[
        ['Stimulus', 'Chirp sweep'],
        ['Reference resistor (Ω)', `${R}`],
        ['Reference channel', 'Left (generator side)'],
        ['Frequency span', '24000'],
        ['Chirp start (Hz)', '10'],
        ['Drive level', '−20 dBV'],
        ['Smoothing', '1/48 octave'],
        ['Averages', '2'],
        ['Calibration', 'Open and Short both not captured'],
      ]"
    />
    <ManualChart
      :series="series"
      :markers="markers"
      :x-min="10"
      :x-max="24000"
      :y-min="1"
      :y-max="1000"
      y-log
      :y2-min="0"
      :y2-max="90"
      :y2-step="45"
      x-label="Hz"
      y-label="Ω"
      y2-label="Phase (°)"
      :height="260"
      caption="Expected impedance at a 24 kHz span: 6 Ω flat at the bottom, a corner at 955 Hz, then a 6 dB per octave climb that steepens towards the top of the band — 357 Ω at 20 kHz — with the phase rising from 0° through 45° at the corner towards 90°."
    />

    <h2>Why the curve bends upward above 5 kHz</h2>
    <p>
      <strong>This bend belongs to the simulator, not to the measurement.</strong> An analog 1 mH
      is 126 Ω at 20 kHz. The simulated fixture reads 357 Ω there, and the app measures exactly
      that.
    </p>
    <p>
      The simulator turns its analog circuits into digital ones with a bilinear transform. It does
      not prewarp the transform (correct the frequency scale in advance).
      So a reactance grows by <code>tan(πf/fs)/(πf/fs)</code>. That is invisible below a few
      kilohertz at 48 kHz. At 20 kHz it is a factor of 2.85. The measurement reports the discrete
      circuit it was given, correctly.
    </p>
    <p>
      To test the warping, run the same fixture at a <strong>96 kHz span</strong> (192 kHz). The
      20 kHz reading then falls to within 4 % of the analog value. That is why the table above puts
      the analog figures beside the simulated ones.
    </p>

    <h2>Where this fixture works the measurement hardest</h2>
    <p>
      Above about 12 kHz here, the load is larger than the {{ R }} Ω reference. The junction then
      carries most of the generator's voltage, and the two channels draw close together. The divider
      inversion <code>Z = R·H/(1−H)</code> divides by a small number, so any error in H is
      multiplied. H is the ratio of the two channels.
    </p>
    <p>
      The impedance page's advice on <em>choosing the resistor</em> exists for this reason. The
      measurement is most accurate where the load and the reference are about equal. On the
      simulator it still reads true at 20 kHz, because H has no error. On a real fixture, the
      analyzer's input impedance and the leads' capacitance start to show here. The Advanced item's
      <em>Analyzer input impedance</em> field is for that case.
    </p>

    <h2>The complex plane view</h2>
    <p>
      The <strong>Complex plane</strong> view draws this fixture as a vertical line (resistance across, reactance up). It starts at
      {{ rs }} Ω on the real axis and heads straight up. A pure series RL has a constant real part.
      Compare the
      <button type="button" class="manual-link" @click="showPage('sim-fixture-capacitor')">47 µF fixture</button>,
      whose line heads straight down. Compare also the
      <button type="button" class="manual-link" @click="showPage('sim-fixture-loudspeaker')">loudspeaker fixture</button>,
      which draws a circle.
    </p>
  </div>
</template>
