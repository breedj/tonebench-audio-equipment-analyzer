<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { bandwidth, groupDelayCurve, impulseCurve, magnitudeCurve } from '../../sim/curves'
import { butterworthLowPass, chebyshevLowPass, FILTER_CORNER_HZ } from '../../sim/filters'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-21 (24 kHz span, 1/24-octave smoothing, right channel as
// reference, output-voltage mode at 0 dBV): −0.07 dB at 100 Hz, −0.91 at 500 Hz, −0.27 at 1 kHz,
// −0.80 at 1.5 kHz, −0.94 at 2 kHz, −18.2 at 2.5 kHz, −46.0 at 4 kHz, −81.8 at 8 kHz; reference
// level −0.60 dB; ±1 dB "< 4 Hz – 2.02 kHz", −3 dB "< 4 Hz – 2.08 kHz"; group delay 368 µs at
// 100 Hz, 391 at 1 kHz, 1005 at the corner; generator settled at +0.60 dBV; DUT delay 18.6 samples.
const dut = chebyshevLowPass(48_000)
const bw = bandwidth(dut, 4, 22_800, 200, 2000, 24)

const passbandSeries = computed<ManualSeries[]>(() => [
  { name: 'Chebyshev (dB)', points: magnitudeCurve(dut, 20, 3000, 600), color: 'gain' },
  { name: 'Butterworth (dB)', points: magnitudeCurve(butterworthLowPass(48_000), 20, 3000, 600), color: 'grey', dashed: true },
])
const passbandMarkers: ManualMarker[] = [
  { y: 0, color: 'grey', dashed: true },
  { y: -1, label: '−1 dB ripple floor', color: 'amber' },
  { x: FILTER_CORNER_HZ, label: 'corner', color: 'left' },
]

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: magnitudeCurve(dut, 4, 22_800, 400, 24), color: 'gain' },
  { name: 'Group delay (µs)', points: groupDelayCurve(dut, 4, 22_800), color: 'phase', axis: 'y2' },
])
const frMarkers = computed<ManualMarker[]>(() => [
  { y: bw.referenceDb - 3, color: 'left' },
  { x: bw.threeDbHighHz!, label: `−3 dB ${formatHz(bw.threeDbHighHz!)}`, color: 'left' },
])

const impulseSeries = computed<ManualSeries[]>(() => [
  { name: 'Chebyshev', points: impulseCurve(dut, 0.2, 4), color: 'left' },
  { name: 'Butterworth', points: impulseCurve(butterworthLowPass(48_000), 0.2, 4), color: 'grey', dashed: true },
])
</script>

<template>
  <div>
    <h1>Chebyshev LP (2 kHz)</h1>

    <p>
      This model is a fifth-order Chebyshev (type I) low-pass. Its corner is at <strong>{{ FILTER_CORNER_HZ / 1000 }} kHz</strong>. It has <strong>1 dB</strong> of passband ripple. The trade is the classic one. You let the passband ripple between 0 and −1 dB. In
      return the transition just above the corner is about twice as steep as the
      <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth's</button>.
      The model reads −18 dB at 2.5 kHz against −10, and −46 dB at 4 kHz against −31.
    </p>
    <p>Two conventions follow from the ripple.</p>
    <ul>
      <li>The <em>corner</em> is the ripple edge, where the response is −1 dB. It is not the −3 dB point.</li>
      <li>
        The order is odd, so the ripple runs <em>down</em> from 0 dB at DC. The passband never rises
        above unity. The filter stays inside the rule that every DUT here is unity gain.
      </li>
    </ul>

    <ManualChart
      :series="passbandSeries"
      :markers="passbandMarkers"
      :x-min="20"
      :x-max="3000"
      :y-min="-6"
      :y-max="0.5"
      x-label="Hz"
      y-label="Gain (dB)"
      :height="240"
      caption="The passband, magnified: five ripple extrema between 0 and −1 dB — troughs at 618 Hz, 1.62 kHz and the 2 kHz corner, crests at DC, 1.18 kHz and 1.90 kHz — against the Butterworth's smooth droop."
    />

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is the model you pick in the status bar.</td></tr>
        <tr><td>Low-pass</td><td>A filter that passes low frequencies and cuts high ones.</td></tr>
        <tr><td>Ripple</td><td>Small, regular ups and downs in the passband. Here they stay between 0 and −1 dB.</td></tr>
        <tr><td>Corner</td><td>On this filter, the ripple edge where the response is −1 dB.</td></tr>
        <tr><td>Passband median</td><td>The middle gain over the reference band. Here it lands inside the ripple.</td></tr>
        <tr><td>Reference level</td><td>The passband median. The bandwidth corners are measured down from it.</td></tr>
        <tr><td>Group delay</td><td>How long each frequency is held up inside the filter, in microseconds (µs).</td></tr>
        <tr><td>DUT delay</td><td>The bulk delay the frequency-response screen recovers, in samples.</td></tr>
        <tr><td>Level probe</td><td>The first step of an output-voltage run. It sets the generator so the DUT output reaches the level you asked for.</td></tr>
        <tr><td>Ring</td><td>The impulse response keeps oscillating after the main pulse.</td></tr>
        <tr><td>Smoothing</td><td>Averages the curve over a fraction of an octave. Here 1/24 octave.</td></tr>
      </tbody>
    </table>

    <h2>Pick the model</h2>
    <ol>
      <li>In the status bar, set the analyzer to <strong>Simulator</strong>.</li>
      <li>Open the <strong>DUT</strong> list. Choose <strong>Chebyshev LP (2 kHz)</strong>. Find it in the group <em>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</em>.</li>
      <li>Leave <strong>Noise</strong> ticked. Leave <strong>Hum</strong> unticked.</li>
    </ol>
    <p>
      <strong>Harmonics</strong> starts ticked. It shows only on screens that read distortion.
      Untick it for a clean 0.000 % THD.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Gain', '−0.07 dB at 100 Hz, −0.91 at 500 Hz, −0.27 at 1 kHz, −0.80 at 1.5 kHz, −0.94 at 2 kHz, −18.2 at 2.5 kHz, −46.0 at 4 kHz, −82 at 8 kHz'],
        ['Reference level', '−0.60 dB. The passband median over 200 Hz – 2 kHz lands in the ripple, so every corner is measured from there.'],
        ['−3 dB corners', `< start, ${formatHz(bw.threeDbHighHz!)} (3 dB below −0.60 dB)`],
        ['±1 dB corners', `< start, ${formatHz(bw.oneDbHighHz!)}`],
        ['Generator level', '+0.60 dBV in output-voltage mode. The level probe drives the DUT so the reference band reads 0 dBV.'],
        ['Group delay', '368 µs at 100 Hz, 391 µs at 1 kHz, peaking at 1005 µs at the corner. That is 2.7 times its LF value.'],
        ['DUT delay', '18.6 samples at 48 kHz (388 µs of bulk delay)'],
        ['Impulse', 'A pulse followed by a visible ring at about 2 kHz. The ring takes a couple of milliseconds to die.'],
        ['THD, Harmonics unticked', '0.000 %'],
        ['THD, Harmonics ticked (the default)', 'The generator’s 0.51 %, bent by the ripple. It then drops steeply as each harmonic crosses 2 kHz.'],
      ]"
    />

    <h2>Measurements</h2>
    <ul>
      <li><button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>: the ripple at 1/24-octave smoothing, the steep skirt, and a group-delay peak at the corner.</li>
      <li><button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>: the ripple point by point. Put a few points between 500 Hz and 2 kHz to catch the extrema.</li>
      <li><button type="button" class="manual-link" @click="showPage('impulse-response')">Impulse response</button>: the ring the ripple costs, side by side with the Butterworth's clean pulse.</li>
      <li><button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>: with Harmonics ticked, D2 and D3 each dip and rise with the ripple. Then they fall off the edge.</li>
      <li><button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>: not applicable.</li>
    </ul>

    <h2>Frequency response</h2>
    <p>Run the chirp measurement with these settings.</p>
    <SettingsTable
      :rows="[
        ['Set generator by', 'Output voltage, 0 dBV'],
        ['Frequency span (Hz)', '24000'],
        ['Chirp start (Hz)', '2'],
        ['Resolution (Hz)', '0.37'],
        ['Right channel is reference', 'On'],
        ['Smoothing', '1/24 octave'],
        ['Averages', '1'],
        ['Bandwidth reference', 'Passband median, 200 – 2000 Hz'],
      ]"
    />
    <ManualChart
      :series="frSeries"
      :markers="frMarkers"
      :x-min="4"
      :x-max="24000"
      :y-min="-100"
      :y-max="5"
      :y2-min="0"
      :y2-max="1200"
      :y2-step="300"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Group delay (µs)"
      :height="280"
      caption="Expected Bode plot and group delay: the ripple is invisible at this scale, the skirt is twice the Butterworth's, and the delay spikes to a millisecond at the corner."
    />
    <p>
      The <strong>reference level</strong> reads −0.60 dB, not 0. The passband-median reference
      takes the median over 200 Hz – 2 kHz. On a filter whose passband ripples, that median sits
      inside the ripple.
    </p>
    <p>
      Two things follow. The corners are measured from −0.60 dB. So the −3 dB corner reads
      2.08 kHz here. That is a shade above the 2 kHz where the response crosses −3 dB absolute.
      Also, the level probe drives the generator to +0.60 dBV. The reference band then reads the 0 dBV you asked for.
    </p>
    <p>
      Neither is an error. Both are what a reference band that is not flat does. The Measurements
      tab of the results drawer quotes the level it used.
    </p>

    <h2>Impulse response</h2>
    <ManualChart
      :series="impulseSeries"
      :x-log="false"
      :x-min="-0.2"
      :x-max="4"
      :y-min="-0.5"
      :y-max="1.05"
      x-label="ms"
      y-label="relative to peak"
      :height="200"
      caption="Expected impulse response against the Butterworth's: the same pulse, then a ring near the corner frequency that the equal-ripple passband pays for."
    />
  </div>
</template>
