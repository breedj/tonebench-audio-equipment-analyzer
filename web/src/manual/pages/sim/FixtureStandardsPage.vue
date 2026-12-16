<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { impedanceCurves } from '../../sim/curves'
import { FIXTURE, fixtureOpen, fixtureShort } from '../../sim/models'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (chirp, 24 kHz span, 0 dBV, 1/48 octave, 2 averages).
// Short: 0.120 Ω at −0.1° at 20 Hz, 0.120 Ω at 1.6° at 1 kHz, 0.128 Ω at 20.0° at 10 kHz,
// 0.243 Ω at 60.5° at 20 kHz, median 0.131 Ω. Open: tens of megohms at the bottom falling to
// 88 kΩ at 20 kHz with the phase wandering between −40° and −70°, median 86 kΩ — whatever the
// noise floor says, which is what an open is.
const R = FIXTURE.referenceOhms
const shortOhms = FIXTURE.shortOhms
const shortHenry = FIXTURE.shortHenry
const strayFarad = FIXTURE.openStrayFarad
const shortCornerHz = shortOhms / (2 * Math.PI * shortHenry)
const zShort = computed(() => impedanceCurves(fixtureShort(48_000), R, 10, 22_800))
const zOpen = computed(() => impedanceCurves(fixtureOpen(48_000), R, 10, 22_800))

const shortSeries = computed<ManualSeries[]>(() => [
  { name: '|Z| (Ω)', points: zShort.value.magnitudeOhms, color: 'left' },
  { name: 'Phase (°)', points: zShort.value.phaseDeg, color: 'phase', axis: 'y2' },
])
const shortMarkers = computed<ManualMarker[]>(() => [
  { y: shortOhms, label: `${shortOhms} Ω`, color: 'grey' },
  { x: shortCornerHz, label: `45° at ${formatHz(shortCornerHz)}`, color: 'amber' },
])
const openSeries = computed<ManualSeries[]>(() => [{ name: '|Z| (Ω), noise-free', points: zOpen.value.magnitudeOhms, color: 'left' }])
const shortAt = (f: number) => {
  const pts = zShort.value.magnitudeOhms
  let b = 0
  for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i]![0] - f) < Math.abs(pts[b]![0] - f)) b = i
  return `${pts[b]![1].toFixed(3)} Ω at ${zShort.value.phaseDeg[b]![1].toFixed(1)}°`
}
const dividerDb = 20 * Math.log10(shortOhms / (R + shortOhms))
</script>

<template>
  <div>
    <h1>Fixture: short and open</h1>

    <p>
      These are the two calibration standards of the Impedance measurement. Use them to walk through the
      whole calibration flow on the simulator.
    </p>
    <ul>
      <li>
        <strong>Fixture: short (leads)</strong> is the {{ R }} Ω fixture with its leads shorted together.
        It is <strong>{{ shortOhms }} Ω and {{ shortHenry * 1e6 }} µH</strong>. These are the figures a
        real pair of test leads measured on the bench.
      </li>
      <li>
        <strong>Fixture: open</strong> is the same fixture with nothing across it but
        <strong>{{ strayFarad * 1e12 }} pF</strong> of stray capacitance.
      </li>
    </ul>
    <p>
      The flow has three steps. Capture the open. Capture the short. Then measure a load with
      <em>Subtract for the leads</em> set to <em>Measured short</em>.
    </p>
    <p>
      A <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>
      is also an open. Nothing is across the terminals, so it works as the open standard. The explicit
      open exists for a reason. A straight wire's divider ratio is <em>exactly</em> one. And
      <code>Z = R·H/(1−H)</code> of exactly one is a division by zero on a noise-free run. 100 pF puts the
      ratio 0.07° off unity at 20 kHz. That reads as open on every plot and is finite everywhere.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Standard</td><td>A known reference you measure first, so the app can correct later measurements.</td></tr>
        <tr><td>Short</td><td>The fixture terminals joined by the test leads. It shows what the leads add.</td></tr>
        <tr><td>Open</td><td>The fixture terminals with nothing connected. It shows how the two channels disagree.</td></tr>
        <tr><td>Leads</td><td>The cables between the fixture and the DUT. They add a little resistance and inductance.</td></tr>
        <tr><td>Stray capacitance</td><td>Capacitance nobody added on purpose. Here it is 100 pF.</td></tr>
        <tr><td>Phase</td><td>How far the voltage leads or lags the current, in degrees.</td></tr>
        <tr><td>Coherence</td><td>A score from 0 to 1 for how well the measurement can be trusted.</td></tr>
        <tr><td>Bilinear warping</td><td>A small error near the top of the band. It comes from how the simulator turns analog parts into samples.</td></tr>
      </tbody>
    </table>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Short, 20 Hz – 1 kHz', `${shortAt(100)} — the leads’ resistance, flat`],
        ['Short, 10 kHz', `${shortAt(10_000)}: the leads’ inductance beginning to show`],
        ['Short, 20 kHz', `${shortAt(20_000)} (the simulator’s bilinear warping lifts this above the analog 0.14 Ω)`],
        ['Short, 45° point', `${formatHz(shortCornerHz)}, where ωL = R — above the band at a 24 kHz span`],
        ['Short, right channel', `${dividerDb.toFixed(0)} dB below the left: the hardest case the measurement has`],
        ['Open', 'tens of megohms at the bottom of the band, tens of kilohms at the top, phase wandering: whatever the noise floor says, which is what an open is'],
        ['8 Ω fixture with the short subtracted', '7.88 Ω — the simulated loads have no leads, so the subtraction takes off 0.12 Ω that was never there'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('impedance')">Impedance</a>. Use it for the calibration steps,
        and to measure the leads themselves. The fixtures sit on the right input. The left input carries
        the generator, as the reference.
      </li>
    </ul>

    <h2>The short</h2>
    <p>
      In the status bar, set <strong>DUT</strong> to <strong>Fixture: short (leads)</strong>. It is under
      <em>Impedance fixtures — for the impedance screen</em>. Then open the Impedance settings on the icon
      rail (Setup group) and enter the values below.
    </p>
    <SettingsTable
      :rows="[
        ['DUT', 'Fixture: short (leads)'],
        ['Stimulus', 'Chirp sweep'],
        ['Reference resistor (Ω)', `${R}`],
        ['Reference channel', 'Left (generator side)'],
        ['Frequency span', '24000'],
        ['Drive level', '0 dBV — see below'],
        ['Smoothing', '1/48 octave'],
        ['Averages', '2'],
      ]"
    />
    <ManualChart
      :series="shortSeries"
      :markers="shortMarkers"
      :x-min="10"
      :x-max="24000"
      :y-min="0.01"
      :y-max="10"
      y-log
      :y2-min="0"
      :y2-max="90"
      :y2-step="45"
      x-label="Hz"
      y-label="Ω"
      y2-label="Phase (°)"
      :height="240"
      caption="Expected impedance of the shorted leads, measured as a load: 0.120 Ω flat, with the 0.6 µH lifting it and turning the phase upward from about 5 kHz."
    />
    <p>
      A shorted fixture is the worst case the measurement has. The junction sits at the lead impedance
      over the reference resistor. That is {{ dividerDb.toFixed(0) }} dB down on the generator. The one
      shared input range is set by the loud channel. So the drive level is the only lever left.
    </p>
    <p>
      That is why the calibration has its own <strong>Calibration drive level</strong>. It is 0 dBV by
      default, louder than the measurement's. Measured on a real fixture, the same leads gave two results:
    </p>
    <ul>
      <li>At −20 dBV: 0.207 Ω at −22.5°, with coherence 0.80.</li>
      <li>At 0 dBV: a flat 0.127 Ω at +0.8°, with coherence 0.998.</li>
    </ul>
    <p>To see it here:</p>
    <ol>
      <li>Make sure <strong>Noise</strong> is ticked in the status bar.</li>
      <li>Measure this fixture at −20 dBV.</li>
      <li>Measure it again at 0 dBV. Watch the bottom of the band settle.</li>
    </ol>
    <p>
      Raising the drive costs no accuracy. A lead set is linear and presents the same impedance at any
      level. That is why the two levels are separate controls, not one.
    </p>

    <h2>The open</h2>
    <ManualChart
      :series="openSeries"
      :x-min="10"
      :x-max="24000"
      :y-min="10000"
      :y-max="1e9"
      y-log
      x-label="Hz"
      y-label="Ω"
      :height="200"
      caption="What 100 pF across 100 Ω would read with no noise at all: 1/(2πfC), from 160 MΩ at 10 Hz to 28 kΩ at 22 kHz. With the simulator's noise on, the app reads a noisy version of this — tens of megohms at the bottom, 88 kΩ at the top, phase drifting between −40° and −70° — which is the correct picture of nothing."
    />
    <p>
      An open's own impedance has no useful number, and that is fine. You do not capture the open for its
      value. You capture it so the app can divide out what the two channels disagree about with nothing
      connected. That covers a gain mismatch, a phase offset and the leads' capacitance. The app then
      removes it from every later measurement.
    </p>
    <p>
      On the simulator the two channels agree exactly. The captured open is a straight line at unity, and
      applying it changes nothing you can measure.
    </p>

    <h2>The calibration flow, end to end</h2>
    <p>
      Open the <strong>Calibrate</strong> item on the icon rail (Setup group). The Open and Short rows
      show only while <strong>Use the global calibration</strong> is unticked.
    </p>
    <ol>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Fixture: open</strong>. In the
        Calibration section, press <strong>Measure</strong> beside <em>Open</em>. It captures at the
        calibration drive level and then reports <em>captured</em>.
      </li>
      <li>
        Set <strong>DUT</strong> to <strong>Fixture: short (leads)</strong>. Press <strong>Measure</strong>
        beside <em>Short</em>.
      </li>
      <li>
        Set <strong>DUT</strong> to <strong>Fixture: 8 Ω</strong>. Set <em>Subtract for the leads</em> to
        <em>Measured short</em>. Press <strong>Single</strong>. It reads <strong>7.88 Ω</strong>.
      </li>
    </ol>
    <p>That last figure is right and looks wrong. That is the point of doing it once on the simulator.</p>
    <ul>
      <li>The short standard says the leads are 0.12 Ω, so 0.12 Ω is subtracted from the load.</li>
      <li>The simulated loads are ideal and have no leads. The subtraction takes off resistance that was never there.</li>
      <li>On a real fixture, the same step turns 8.12 Ω into 8.00.</li>
    </ul>
    <p>You can check both paths agree:</p>
    <ul>
      <li>Set <em>Subtract for the leads</em> back to <em>Nothing</em>. The 8 Ω fixture reads 8.000 Ω again.</li>
      <li>Or set <em>Fixed value</em> and enter the leads by hand: <em>Resistance (Ω)</em> 0.12 and <em>Inductance (mH)</em> 0.0006. You get the same 7.88 Ω.</li>
    </ul>
  </div>
</template>
