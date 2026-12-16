<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { impedanceCurves } from '../../sim/curves'
import { FIXTURE, fixtureLoudspeaker } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (chirp, 24 kHz span, −20 dBV, 1/48 octave, 2 averages):
// 23.4 Ω at +52.2° at 20 Hz, 59.92 Ω at −2.3° at 45.4 Hz (the peak, at the nearest bin),
// 23.3 Ω at −51.1° at 100 Hz, 6.49 Ω at −8.6° at 1 kHz, 6.40 Ω at −0.7° at 10 kHz; median
// 6.40 Ω, coherence 1.000. The model agrees to 0.1 % and 0.5°.
const R = FIXTURE.referenceOhms
const re = FIXTURE.speakerReOhms
const peak = FIXTURE.speakerPeakOhms
const f0 = FIXTURE.speakerResonanceHz
const q = FIXTURE.speakerQ
const z = computed(() => impedanceCurves(fixtureLoudspeaker(48_000), R, 10, 22_800, 800))

const series = computed<ManualSeries[]>(() => [
  { name: '|Z| (Ω)', points: z.value.magnitudeOhms, color: 'left' },
  { name: 'Phase (°)', points: z.value.phaseDeg, color: 'phase', axis: 'y2' },
])
const markers: ManualMarker[] = [
  { x: f0, label: `fs ${f0} Hz`, color: 'amber' },
  { y: peak, label: `${peak} Ω`, color: 'grey' },
  { y: re, label: `Re ${re} Ω`, color: 'grey' },
]
const zAt = (f: number) => {
  const pts = z.value.magnitudeOhms
  let b = 0
  for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i]![0] - f) < Math.abs(pts[b]![0] - f)) b = i
  return { ohms: pts[b]![1], deg: z.value.phaseDeg[b]![1] }
}
const row = (f: number, label: string) => [label, `${zAt(f).ohms.toFixed(2)} Ω at ${zAt(f).deg.toFixed(1)}°`] as const
// The −3 dB (√2) points of the motional peak: f0 (1 ± 1/2Q).
const halfPowerLow = f0 * (1 - 1 / (2 * q))
const halfPowerHigh = f0 * (1 + 1 / (2 * q))
</script>

<template>
  <div>
    <h1>Fixture: loudspeaker</h1>

    <p>
      This fixture is the {{ R }} Ω reference resistor with a loudspeaker driver across it. The driver
      has <strong>{{ re }} Ω</strong> of voice-coil resistance. In series with it is a motional
      resonance at <strong>{{ f0 }} Hz</strong>. The resonance lifts the impedance to <strong>{{ peak }} Ω</strong>
      at its peak, with a Q of {{ q }}.
    </p>
    <p>
      This is the shape an impedance sweep is normally run to see. It is still exactly predictable. The
      voice coil in series with a parallel RLC makes the divider one second-order section. So the peak is
      <code>Re + Rres</code> at resonance. At DC it is <code>Re</code>. Nothing else in the path combs it.
    </p>
    <div class="manual-note">
      <p>
        The model is deliberately <em>without</em> the voice coil's own inductance. A real driver's |Z| rises
        again above a few kilohertz as <code>Re + jωLe</code>. Adding that here would make the impedance
        a ratio of cubics. That would cost the one property that makes this fixture checkable: the peak
        is a number you can write down. So above resonance this driver settles onto {{ re }} Ω and stays
        there. No real driver does. The
        <button type="button" class="manual-link" @click="showPage('sim-fixture-rl')">6 Ω + 1 mH fixture</button>
        is the rising part on its own.
      </p>
    </div>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Fixture</td><td>A simulated divider that stands in for a real test fixture. It is not a DUT.</td></tr>
        <tr><td>Re</td><td>The DC resistance of the voice coil.</td></tr>
        <tr><td>fs</td><td>Resonance frequency of the driver. It is where |Z| peaks.</td></tr>
        <tr><td>Q</td><td>How sharp the resonance is. A higher Q means a narrower, taller peak.</td></tr>
        <tr><td>Half-power points</td><td>The two frequencies either side of fs where |Z| has fallen by √2 from the peak.</td></tr>
        <tr><td>Phase</td><td>How far the voltage leads or lags the current. Positive is inductive. Negative is capacitive.</td></tr>
        <tr><td>Coherence</td><td>A score from 0 to 1 for how well the measurement can be trusted. 1.000 is perfect.</td></tr>
      </tbody>
    </table>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        row(20, '20 Hz'),
        row(halfPowerLow, `${halfPowerLow.toFixed(0)} Hz (lower half-power point)`),
        [`${f0} Hz`, `${peak}.00 Ω at 0.0° — the peak, exactly Re + Rres; the app reads 59.92 Ω at the nearest bin, 45.4 Hz`],
        row(halfPowerHigh, `${halfPowerHigh.toFixed(0)} Hz (upper half-power point)`),
        row(100, '100 Hz'),
        row(1000, '1 kHz'),
        row(10_000, '10 kHz'),
        ['Median |Z|', `${re}.40 Ω — the voice coil, since most of the band is far above resonance`],
        ['Phase', `+52° below resonance (inductive), 0° at fs, −52° just above (capacitive), back to 0° by a few kilohertz`],
        ['Coherence', '1.000 across the band'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('impedance')">Impedance</a>. This is the only measurement a
        fixture is for. The fixture sits on the right input. The left input carries the generator
        untouched, as the reference.
      </li>
      <li>
        For the same driver's <em>acoustic</em> side (its response and decay), use the
        <button type="button" class="manual-link" @click="showPage('sim-loudspeaker')">Loudspeaker</button>
        DUT model instead. The two are unrelated circuits that share a name.
      </li>
    </ul>

    <h2>How to run it</h2>
    <ol>
      <li>Open an <strong>Impedance</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Fixture: loudspeaker</strong>. It is under
        <em>Impedance fixtures — for the impedance screen</em>.
      </li>
      <li>
        Open the <strong>Stimulus</strong>, <strong>Fixture</strong> and <strong>Calibrate</strong> items
        on the icon rail (Setup group). Enter the settings in the table below.
      </li>
      <li>Open the <strong>Range</strong> item (View group). Set the frequency axis to 10 Hz – 24 kHz.</li>
      <li>Press <strong>Single</strong> in the measurement bar.</li>
      <li>Press <strong>Autofit</strong> on the chart toolbar to fit the ohms axis.</li>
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
        ['Display', 'Frequency range 10 Hz – 24 kHz, Autofit on the ohms axis'],
      ]"
    />
    <ManualChart
      :series="series"
      :markers="markers"
      :x-min="10"
      :x-max="24000"
      :y-min="1"
      :y-max="100"
      y-log
      :y2-min="-90"
      :y2-max="90"
      :y2-step="45"
      x-label="Hz"
      y-label="Ω"
      y2-label="Phase (°)"
      :height="280"
      caption="Expected impedance: the classic driver curve — 6.4 Ω of voice coil, a 60 Ω peak at 45 Hz with the phase swinging from +52° to −52° through it, and (unlike a real driver) a flat 6.4 Ω all the way to the top of the band."
    />

    <h2>How to read the phase</h2>
    <p>The phase is the part of this curve worth understanding.</p>
    <ul>
      <li>Below resonance, the motional impedance is inductive (the cone is mass-controlled). The phase is positive.</li>
      <li>At {{ f0 }} Hz, the phase passes through zero. The impedance is real and at its maximum.</li>
      <li>Above resonance, compliance takes over and the phase goes negative.</li>
      <li>Further up, the voice-coil resistance wins and the phase returns to zero.</li>
    </ul>
    <p>
      The zero crossing <em>at the peak</em> is the definition of fs. The two half-power points either
      side are {{ halfPowerLow.toFixed(0) }} and {{ halfPowerHigh.toFixed(0) }} Hz. Divide fs by their
      spacing to get the Q: {{ q }}.
    </p>

    <h2>Three things to try</h2>
    <ul>
      <li>
        <strong>Complex plane view.</strong> A series resistance plus a parallel resonance draws a
        <em>circle</em> in the impedance plane. The circle sits on the real axis between {{ re }} and
        {{ peak }} Ω. In the <strong>Display</strong> item, set <strong>Chart</strong> to
        <strong>Complex plane (R vs X)</strong>. The chirp draws the circle at once. The stepped sine
        draws it point by point, and the points crowd where the phase changes slowest.
      </li>
      <li>
        <strong>Drive level.</strong> This is the fixture that argues for measuring gently. A real
        driver's compliance depends on excursion, so its fs and Q drift with drive. The simulated driver
        is linear. It reads the same at −40 dBV as at 0. On a real driver, the difference between the two
        runs is the nonlinearity. On the simulator, the difference is exactly nothing.
      </li>
      <li>
        <strong>Stepped sine at 12 steps per octave</strong>, 20 – 200 Hz. Five points per octave put
        only two or three points on a Q-{{ q }} peak. They can miss its top by an ohm. Twelve draw it
        properly, in about the same time as the whole default sweep, because the range is narrow. The
        chirp's 1.46 Hz bins had the peak all along. That is the chirp's argument.
      </li>
    </ul>
  </div>
</template>
