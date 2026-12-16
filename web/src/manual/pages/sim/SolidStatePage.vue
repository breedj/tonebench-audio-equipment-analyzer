<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { CLIP_K3, CLIP_KNEE_FRACTION, CLIP_RAIL_VOLTS, clipper, harmonicsOfSine, thdVsAmplitude } from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11, THD vs amplitude at 1 kHz, 1 mV – 1 V: 0.0001 % at
// 256 mV, 0.0009 % at 676 mV, 2.47 % at 754 mV, 8.26 % at 869 mV, 13.4 % at 1 V; gain 0.00 dB to
// 676 mV, −0.17 at 754 mV, −0.85 at 869 mV, −1.74 at 1 V; D2 zero throughout.
const curves = computed(() => thdVsAmplitude(clipper, 0.001, 1))
const railDbv = 20 * Math.log10(CLIP_RAIL_VOLTS / Math.SQRT2)
const kneeVrms = (CLIP_RAIL_VOLTS * CLIP_KNEE_FRACTION) / Math.SQRT2
const at1V = computed(() => harmonicsOfSine(clipper, Math.SQRT2, 1000, 192_000))
const at500mV = computed(() => harmonicsOfSine(clipper, 0.5 * Math.SQRT2, 1000, 192_000))

const thdSeries = computed<ManualSeries[]>(() => [
  { name: 'THD', points: curves.value.thd, color: 'gain' },
  { name: 'D3', points: curves.value.d3, color: 'right' },
])
const thdMarkers: ManualMarker[] = [
  { x: kneeVrms, label: `knee ${(kneeVrms * 1000).toFixed(0)} mV`, color: 'amber' },
  { x: CLIP_RAIL_VOLTS / Math.SQRT2, label: `rail ${railDbv.toFixed(0)} dBV`, color: 'left' },
]

const transferSeries = computed<ManualSeries[]>(() => {
  const points: [number, number][] = []
  for (let i = 0; i <= 300; i++) {
    const x = -1.5 + (3 * i) / 300
    points.push([x, clipper(x)])
  }
  return [
    { name: 'Output (V)', points, color: 'left' },
    { name: 'Unity', points: [[-1.5, -1.5], [1.5, 1.5]], color: 'grey', dashed: true },
  ]
})
</script>

<template>
  <div>
    <h1>Solid state (clips at −3 dBV)</h1>

    <p>
      This is a simulated solid-state amplifier. It is flat and nearly distortionless, with a cubic term
      of k₃ = {{ CLIP_K3 }}. That is about −100 dBc at 1 V peak. It stays that way until it meets its
      supply rail at <strong>±{{ CLIP_RAIL_VOLTS }} V peak</strong>. There it clips, with a short soft
      knee that starts at {{ CLIP_KNEE_FRACTION * 100 }} % of the rail.
    </p>
    <p>
      One volt peak is <strong>{{ railDbv.toFixed(0) }} dBV</strong> for a sine. That is where the name
      comes from. The default 1 mV – 1 V amplitude sweep meets it exactly at its top.
    </p>
    <p>
      This is the classic THD-versus-power plot: a floor, and then a wall. Below the knee you see the
      residual cubic and the analyzer's own noise. Above it you see the rail. The transition takes a
      tenth of a decibel of drive.
    </p>
    <p>
      Use it for the top end of the amplitude sweep. It is the counterpart of the
      <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>, which has
      no wall and no floor, only a slope.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. Here it is an amplifier the simulator makes up.</td></tr>
        <tr><td>Rail</td><td>The supply voltage. The output cannot go past it. Here it is ±1 V.</td></tr>
        <tr><td>Clipping</td><td>The tops of the waveform are cut flat because the output has hit the rail.</td></tr>
        <tr><td>Knee</td><td>The point where gain starts to fall before the hard limit.</td></tr>
        <tr><td>Odd harmonics</td><td>Harmonics at 3, 5, 7 … times the fundamental. A symmetric rail makes only these.</td></tr>
        <tr><td>THD</td><td>Total harmonic distortion. The harmonics added together, as a percentage of the fundamental.</td></tr>
        <tr><td>dBc</td><td>A level in decibels against the fundamental.</td></tr>
        <tr><td>Compression</td><td>The gain falls at high level. The output grows by less than the input.</td></tr>
        <tr><td>Noise floor</td><td>The faint hiss of the simulated analyzer. Distortion below it cannot be measured.</td></tr>
        <tr><td>tanh</td><td>A smooth S-shaped curve that bends over into a flat limit.</td></tr>
      </tbody>
    </table>

    <h2>Choose this DUT</h2>
    <ol>
      <li>Select the simulator as the analyzer. The simulator controls then appear in the status bar.</li>
      <li>Open the <strong>DUT</strong> list in the status bar.</li>
      <li>Pick <strong>Solid state (clips at −3 dBV)</strong> from the group <em>Distorting — for THD and IMD</em>.</li>
    </ol>
    <p>
      This model switches the simulator's fixed harmonic stack off, whatever the Harmonics box says. So
      you measure the model's own distortion.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['THD below the knee', `${at500mV.thdPercent.toFixed(5)} % at 500 mV rms. That is the cubic, at k₃A²/4.`],
        ['THD at 1 V rms', `${at1V.thdPercent.toFixed(1)} % (D3 ${at1V.harmonicsPercent[1]!.toFixed(1)} %, D5 ${at1V.harmonicsPercent[3]!.toFixed(1)} %). The app reads 13.4 %.`],
        ['Where it turns', `${(kneeVrms * 1000).toFixed(0)} mV rms. The last point is clean, and the next one reads 2–3 %.`],
        ['Gain', `0.00 dB to the knee, then −1.7 dB at 1 V rms as the peaks flatten`],
        ['Harmonics', 'Odd only, because the rail is symmetric. D3, D5 and D7 all rise together past the knee.'],
        ['Frequency', 'The same at every frequency. The curve has no memory.'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li><a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — the one it is for: floor, then wall.</li>
      <li><a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — nothing at −6 dBV. Step the amplitude to −3 dBV and the odd harmonics arrive all at once. The Oscilloscope tab shows the flat tops.</li>
      <li><a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — flat at whatever the level gives: 0.0001 % at −6 dBV, 13 % at 0 dBV. It is the same at every frequency.</li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — flat
        at 0 dB at any level under the rail. Drive the chirp at 0 dBV and its peaks clip. That reads
        as a gain of −1.7 dB, with a coherence that sags. <em>Set generator by Output voltage</em>
        settles the drive just under the rail. That is where its probe finds 0 dBV out.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable. Use an impedance fixture DUT for that screen.</li>
    </ul>

    <h2>THD vs amplitude</h2>
    <p>
      Open a THD vs amplitude measurement. Set the Sweep item as below. Set the Display item as below.
      Then press <strong>Run sweep</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Frequency (Hz)', '1000'],
        ['Start / End (V)', '0.001 / 1'],
        ['Steps per octave', '5'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
        ['Measure noise floor first', 'On'],
        ['Display', 'Units %, with THD and D3 ticked. In the Voltage item, X axis is Output voltage.'],
      ]"
    />
    <ManualChart
      :series="thdSeries"
      :markers="thdMarkers"
      :x-min="0.0008"
      :x-max="1.25"
      :y-min="0.00001"
      :y-max="100"
      y-log
      x-label="V"
      y-label="%"
      :height="260"
      caption="Expected THD against level: a floor rising gently as A² (the cubic) until the knee at 686 mV rms, then a wall to 14 % at 1 V. The app's points sit on it to within a percent of THD at the top."
    />
    <p>Two things to know about the floor.</p>
    <ul>
      <li>
        <strong>The model's floor and the measured floor differ.</strong> The model's own floor is the
        cubic. It rises 2 dB per dB: 0.00001 % at 100 mV and 0.0009 % at 676 mV. But below about 30 mV the
        <em>measured</em> floor is the simulated noise instead. It reads 0.02 % at 1 mV and falls 1 dB per
        dB as the tone rises out of it.
      </li>
      <li>
        <strong>Use the noise floor trace.</strong> The <strong>Measure noise floor first</strong> pass
        draws that noise as its own trace. On this model you cannot tell the two apart otherwise.
      </li>
    </ul>
    <p>
      The wall really is a wall. Between the sweep's 676 mV and 754 mV points, THD goes from 0.0009 % to
      2.5 %. The gain readout drops from 0.00 to −0.17 dB.
    </p>
    <p>
      The first sign of clipping on a level meter is always a fraction of a decibel of compression. It
      comes well after the spectrum has filled with odd harmonics.
    </p>

    <h2>The transfer curve</h2>
    <ManualChart
      :series="transferSeries"
      :x-log="false"
      :x-min="-1.5"
      :x-max="1.5"
      :y-min="-1.2"
      :y-max="1.2"
      x-label="input (V)"
      y-label="output (V)"
      :height="220"
      caption="Output against input: a straight line to ±0.97 V, then a tanh into the ±1 V rail. The cubic below the knee is invisible at this scale, as it should be at −100 dBc."
    />
    <p>
      Open the FFT screen and switch the Oscilloscope tab on in the <strong>View ▾</strong> menu of the
      results drawer. Set the amplitude to −4 dBV and then to −2 dBV.
    </p>
    <ul>
      <li>At −4 dBV (0.89 V peak) the sine is perfect.</li>
      <li>At −2 dBV (1.12 V peak) its tops are flat at ±1 V. The spectrum has a full comb of odd harmonics, with D3 at about −20 dBc.</li>
    </ul>
    <p>
      The <em>Level</em> tile reads only 1.5 dB below what you asked for. That is the compression figure
      above. It is the reason you find clipping on a spectrum analyzer and not on a voltmeter.
    </p>
  </div>
</template>
