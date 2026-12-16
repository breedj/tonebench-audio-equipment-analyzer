<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { impedanceCurves } from '../../sim/curves'
import { FIXTURE, fixtureCapacitive } from '../../sim/models'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (chirp, 24 kHz span, −20 dBV, 1/48 octave, 2 averages):
// 165 Ω at −89.9° at 20 Hz, 30.6 Ω at −89.1° at 100 Hz, 3.39 Ω at −85.0° at 1 kHz, 0.416 Ω at
// −44.1° at 10 kHz, 0.306 Ω at −10.8° at 20 kHz; median 0.38 Ω, coherence 1.000. The model
// agrees to 1 % and 0.5°.
const R = FIXTURE.referenceOhms
const C = FIXTURE.capacitiveFarad
const esr = FIXTURE.capacitiveEsrOhms
const esrCornerHz = 1 / (2 * Math.PI * esr * C)
const crossHz = 1 / (2 * Math.PI * R * C)
const z = computed(() => impedanceCurves(fixtureCapacitive(48_000), R, 10, 22_800))

const series = computed<ManualSeries[]>(() => [
  { name: '|Z| (Ω)', points: z.value.magnitudeOhms, color: 'left' },
  { name: 'Phase (°)', points: z.value.phaseDeg, color: 'phase', axis: 'y2' },
])
const markers = computed<ManualMarker[]>(() => [
  { x: crossHz, label: `|Z| = R at ${formatHz(crossHz)}`, color: 'amber' },
  { x: esrCornerHz, label: `ESR corner ${formatHz(esrCornerHz)}`, color: 'amber' },
  { y: esr, label: `ESR ${esr} Ω`, color: 'grey' },
])
const zAt = (f: number) => {
  const pts = z.value.magnitudeOhms
  let b = 0
  for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i]![0] - f) < Math.abs(pts[b]![0] - f)) b = i
  return { ohms: pts[b]![1], deg: z.value.phaseDeg[b]![1] }
}
const analogAt = (f: number) => {
  const xc = 1 / (2 * Math.PI * f * C)
  return { ohms: Math.hypot(esr, xc), deg: (-Math.atan2(xc, esr) * 180) / Math.PI }
}
const row = (f: number, label: string) =>
  [label, `${zAt(f).ohms.toFixed(zAt(f).ohms < 10 ? 3 : 1)} Ω at ${zAt(f).deg.toFixed(1)}° (analog: ${analogAt(f).ohms.toFixed(analogAt(f).ohms < 10 ? 3 : 1)} Ω at ${analogAt(f).deg.toFixed(1)}°)`] as const
</script>

<template>
  <div>
    <h1>Fixture: 47 µF</h1>

    <p>
      This fixture is a {{ R }} Ω reference resistor. Across it sit a
      <strong>{{ C * 1e6 }} µF capacitor</strong> and <strong>{{ esr }} Ω of ESR</strong>. Use it to check that the Impedance
      measurement gets the <em>sign</em> of the phase right.
    </p>
    <p>
      Its impedance (|Z|) falls 6 dB per octave. It is {{ zAt(20).ohms.toFixed(0) }} Ω at 20 Hz and under
      half an ohm at 10 kHz. The phase heads for −90°. It stops short of −90° where the ESR takes over.
    </p>
    <p>
      It is the mirror of the
      <button type="button" class="manual-link" @click="showPage('sim-fixture-rl')">6 Ω + 1 mH fixture</button>.
      On a log-magnitude plot, a capacitor and an inductor draw the same 6 dB per octave slope in
      opposite directions. Only the phase tells you which is which.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Fixture</td><td>A simulated divider that stands in for a real test fixture. It is not a DUT.</td></tr>
        <tr><td>|Z|</td><td>Impedance magnitude. It is the opposition to current, in ohms (Ω).</td></tr>
        <tr><td>ESR</td><td>Equivalent series resistance. It is the small resistance hidden inside every real capacitor.</td></tr>
        <tr><td>Reactance</td><td>The opposition a capacitor offers to a changing signal. It falls as frequency rises.</td></tr>
        <tr><td>Phase</td><td>How far the voltage lags or leads the current. A pure capacitor reads −90°.</td></tr>
        <tr><td>Octave</td><td>A doubling of frequency.</td></tr>
        <tr><td>Coherence</td><td>A score from 0 to 1 for how well the measurement can be trusted. 1.000 is perfect.</td></tr>
        <tr><td>Bilinear mapping</td><td>The way the simulator turns an analog circuit into samples. "Not prewarped" means the match drifts near the top of the band.</td></tr>
      </tbody>
    </table>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        row(20, '20 Hz'),
        row(crossHz, `${formatHz(crossHz)} (|Z| = ${R} Ω)`),
        row(100, '100 Hz'),
        row(1000, '1 kHz'),
        row(esrCornerHz, `${formatHz(esrCornerHz)} (ESR corner, −45°)`),
        row(20_000, '20 kHz'),
        ['Median |Z|', 'about 0.38 Ω. Most of the band is below the ESR corner.'],
        ['Coherence', '1.000 across the band'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('impedance')">Impedance</a>. This is the only measurement a
        fixture is for. The fixture sits on the right input, which is the load junction. The left input
        carries the generator untouched, as the reference.
      </li>
    </ul>

    <h2>How to run it</h2>
    <ol>
      <li>Open an <strong>Impedance</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Fixture: 47 µF</strong>. It is under
        <em>Impedance fixtures — for the impedance screen</em>.
      </li>
      <li>
        Open the <strong>Stimulus</strong>, <strong>Fixture</strong> and <strong>Calibrate</strong> items
        on the icon rail (Setup group). Enter the settings in the table below.
      </li>
      <li>Press <strong>Single</strong> in the measurement bar.</li>
    </ol>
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
      :y-min="0.1"
      :y-max="1000"
      y-log
      :y2-min="-90"
      :y2-max="0"
      :y2-step="45"
      x-label="Hz"
      y-label="Ω"
      y2-label="Phase (°)"
      :height="260"
      caption="Expected impedance: a 6 dB per octave fall at −90° until the ESR corner near 11 kHz, where |Z| flattens onto 0.3 Ω and the phase swings back towards 0°."
    />

    <h2>How to read it</h2>
    <p>The curve has two regions. Each one teaches something.</p>
    <ul>
      <li>
        <strong>Below the ESR corner</strong>, the fixture is very nearly a pure capacitor. The phase
        reads −89.9° at 20 Hz. The missing tenth of a degree is the {{ esr }} Ω of ESR against 170 Ω of
        reactance. The phase drifts to −85° by 1 kHz as the reactance falls towards the ESR.
      </li>
      <li>
        <strong>Above the corner</strong>, the ESR dominates. |Z| settles onto {{ esr }} Ω. The phase
        climbs back towards 0°.
      </li>
    </ul>
    <p>
      This is how you read the ESR of a real capacitor. It is the floor the curve flattens onto. The
      phase confirms that the floor is resistance, and not the bottom of the measurement's range.
    </p>
    <div class="manual-note">
      <p>
        The simulator's curve departs a little from the analog one at the top of the band. The cause is
        the same as on the RL fixture's page. The bilinear mapping is not prewarped, so the capacitance
        seems to grow towards Nyquist at a 48 kHz rate.
      </p>
    </div>

    <h2>Try a lower drive level</h2>
    <p>
      The bottom of the band is where this load makes the measurement work. At 20 Hz the junction
      carries most of the drive and the two channels are close. At the chirp's 10 Hz start, |Z| is
      340 Ω against {{ R }}.
    </p>
    <ol>
      <li>Make sure <strong>Noise</strong> is ticked in the status bar.</li>
      <li>Lower <strong>Drive level</strong> to −40 dBV and press <strong>Single</strong>.</li>
      <li>Watch the bottom of the band. The coherence dips first there, and the phase starts to wander off −90°.</li>
    </ol>
    <p>
      On a real electrolytic, the same corner is where leakage and dielectric absorption would show. The
      simulated capacitor has neither.
    </p>
  </div>
</template>
