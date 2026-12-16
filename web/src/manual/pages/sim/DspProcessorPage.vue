<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { bandwidth, impulseCurve, logSpace, magnitudeCurve, phaseCurve } from '../../sim/curves'
import { PROCESSOR_CORNER_HZ, PROCESSOR_LATENCY_MS, digitalProcessor } from '../../sim/models'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (24 kHz span, 1/24-octave smoothing): 0.00 dB to
// 15 kHz, −2.84 at 20 kHz, −23.2 at 22 kHz; ±1 dB "< 4.4 Hz – 19.27 kHz", −3 dB "< 4.4 Hz –
// 19.99 kHz"; recovered delay 576.76 samples, which is 12.02 ms at 48 kHz.
const dut = digitalProcessor(48_000)
const bw = bandwidth(dut, 4.4, 22_800, 200, 2000, 24)
const delaySamples48k = (PROCESSOR_LATENCY_MS * 48_000) / 1000

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: magnitudeCurve(dut, 4.4, 22_800, 400, 24), color: 'gain' },
  { name: 'Phase, delay removed (°)', points: phaseCurve(dut, 4.4, 22_800, 400, delaySamples48k), color: 'phase', axis: 'y2' },
])
const frMarkers = computed<ManualMarker[]>(() => [
  { y: -3, color: 'left' },
  { x: bw.threeDbHighHz!, label: `−3 dB ${formatHz(bw.threeDbHighHz!)}`, color: 'left' },
  { x: bw.oneDbHighHz!, label: `±1 dB ${formatHz(bw.oneDbHighHz!)}`, color: 'amber' },
])

// The phase as it would be with the delay *not* removed, wrapped to ±180°: 12 ms is 4320° per
// kilohertz, so drawn as points it is a solid band above a few hundred hertz — which is the point.
const rawPhaseSeries = computed<ManualSeries[]>(() => [
  {
    name: 'Phase with the delay restored (°)',
    points: logSpace(4.4, 22_800, 1500).map((f) => [f, dut.phaseDeg(f)] as const),
    color: 'phase',
    kind: 'points',
  },
])

const impulseSeries = computed<ManualSeries[]>(() => [{ name: 'Impulse (relative to peak)', points: impulseCurve(dut, 1, 14), color: 'left' }])
const impulseMarkers: ManualMarker[] = [{ x: PROCESSOR_LATENCY_MS, label: `${PROCESSOR_LATENCY_MS} ms`, color: 'amber' }]
</script>

<template>
  <div>
    <h1>DSP processor (12 ms)</h1>

    <p>
      This model is a digital processor. It has two parts:
    </p>
    <ul>
      <li>
        A fourth-order Butterworth low-pass at <strong>{{ PROCESSOR_CORNER_HZ / 1000 }} kHz</strong>.
        It is maximally flat below the corner. It is −3 dB at the corner. It falls 24 dB per octave above it.
      </li>
      <li>
        <strong>{{ PROCESSOR_LATENCY_MS }} ms of pure latency</strong>. That is {{ delaySamples48k }} samples
        at 48 kHz and 2304 at 192 kHz.
      </li>
    </ul>
    <p>
      It is the only model with a pure delay. Every other model answers within a sample. On those models
      the frequency-response screen's <em>DUT delay</em> readout is only the chirp's arbitrary
      rotation. The impulse response's peak is always at zero. This model puts the impulse
      12 ms in. It gives the delay readout a real number to report.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is the model you pick in the status bar.</td></tr>
        <tr><td>Latency, delay</td><td>The time the signal spends inside the device before it comes out.</td></tr>
        <tr><td>Low-pass</td><td>A filter that passes low frequencies and cuts high ones.</td></tr>
        <tr><td>Butterworth</td><td>A filter type that is as flat as possible in the passband.</td></tr>
        <tr><td>Corner</td><td>The frequency where the response has fallen by 3 dB.</td></tr>
        <tr><td>Chirp</td><td>A sweep that glides through all the frequencies in one record. The frequency-response screen plays it.</td></tr>
        <tr><td>Phase</td><td>How far the output wave is shifted against the input, in degrees.</td></tr>
        <tr><td>Impulse response</td><td>What the DUT outputs for one very short pulse. It shows when and how the signal arrives.</td></tr>
        <tr><td>Gate</td><td>The window that keeps a stretch of the impulse response and discards the rest.</td></tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency the analyzer can capture. The Nyquist <em>view</em> is a different thing: a plot of the response as one complex curve.</td></tr>
      </tbody>
    </table>

    <h2>Pick the model</h2>
    <ol>
      <li>In the status bar, set the analyzer to <strong>Simulator</strong>.</li>
      <li>Open the <strong>DUT</strong> list. Choose <strong>DSP processor (12 ms)</strong> in the group <em>Linear — response, no distortion</em>.</li>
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
        ['Gain', '0.00 dB to 15 kHz, −0.13 dB at 18 kHz, −3.01 dB at 20 kHz, −24.7 dB at 22 kHz'],
        ['DUT delay', `${delaySamples48k} samples at a 24 kHz span (${PROCESSOR_LATENCY_MS}.0 ms); 1152 at 48 kHz; 2304 at 96 kHz`],
        ['Phase, delay removed', 'The filter’s own: 0° through the passband, turning to −180° at the corner.'],
        ['Phase, delay restored', `A slope of ${(360 * PROCESSOR_LATENCY_MS / 1000 * 1000).toFixed(0)}° per kilohertz. That is 240 turns by 20 kHz.`],
        ['−3 dB corners', `< start, ${formatHz(bw.threeDbHighHz!)}`],
        ['±1 dB corners', `< start, ${formatHz(bw.oneDbHighHz!)}`],
        ['Impulse', `A symmetric-looking pulse at t = ${PROCESSOR_LATENCY_MS} ms. It rings briefly at the corner.`],
        ['THD, Harmonics unticked', '0.000 %'],
        ['THD, Harmonics ticked (the default)', 'The generator’s 0.51 % until the harmonics reach the corner.'],
      ]"
    />

    <h2>Measurements</h2>
    <ul>
      <li><button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>: the one to see the delay readout. It also has the <em>Restore removed delay</em> option.</li>
      <li><button type="button" class="manual-link" @click="showPage('impulse-response')">Impulse response</button>: an impulse that is not at zero, and what the gate does about it.</li>
      <li><button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>: the same brick wall, and a phase that wraps 240 times.</li>
      <li><button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>: zero with Harmonics unticked. With it ticked, the line is flat at 0.51 % until 10 kHz. There H2 crosses the corner and D2 disappears. D3 goes at 6.7 kHz.</li>
      <li><button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button> and <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>: the same as the straight wire at 1 kHz. With Harmonics ticked, a 10 kHz tone loses its second harmonic.</li>
      <li><button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>: not applicable.</li>
    </ul>

    <h2>Frequency response</h2>
    <p>Run the chirp measurement with these settings.</p>
    <SettingsTable
      :rows="[
        ['Set generator by', 'Output voltage, 0 dBV'],
        ['Frequency span (Hz)', '24000'],
        ['Chirp start (Hz)', '2'],
        ['Resolution (Hz)', '1.46'],
        ['Right channel is reference', 'On. The delay is only recovered against a measured reference.'],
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
      :y-min="-30"
      :y-max="6"
      :y2-min="-180"
      :y2-max="180"
      :y2-step="90"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Phase (°)"
      :height="280"
      caption="Expected Bode plot: flat, then a fourth-order corner at 20 kHz; the phase is the filter's own once the screen has removed the 576-sample delay it recovered from the impulse."
    />
    <p>
      The progress line above the chart reads <strong>DUT delay {{ delaySamples48k }} samples</strong>.
      The measured figure is 576.8. The fourth-order filter adds a group delay of a fraction of a
      sample to the processor's 576.
    </p>
    <p>
      This figure is real only because the right channel is the reference. Both spectra then come
      from one capture, so the chirp's arbitrary rotation cancels. What is left is the DUT.
      Against the generated sweep, the screen does not show the readout at all. It would be a
      random number between 0 and the record length.
    </p>
    <ManualChart
      :series="rawPhaseSeries"
      :x-min="4"
      :x-max="24000"
      :y-min="-180"
      :y-max="180"
      x-label="Hz"
      y-label="Phase (°)"
      :height="200"
      caption="The same phase with the delay left in — what Restore removed delay shows on the Nyquist view, drawn wrapped: 12 ms is 4.3° per hertz, so the trace wraps every 83 Hz and reads as a solid band above a few hundred hertz."
    />
    <p>
      The second picture is why the screen removes the delay by default. Twelve milliseconds is
      240 full turns across the band. Unwrapped, it is a straight line down to −86 400°. Wrapped,
      it looks like noise. Either way it hides the two hundred degrees the filter itself adds.
    </p>
    <p>
      To see the delay, tick <strong>Restore removed delay</strong>. It is in the
      <strong>Display</strong> item of the icon rail. On the Nyquist and Nichols views the contour
      then becomes the physical one: a spiral of 240 turns. Use that picture to study loop
      stability with this processor inside the loop. Do not use it for anything else.
    </p>

    <h2>Impulse response</h2>
    <p>Run the impulse measurement with these settings.</p>
    <SettingsTable
      :rows="[
        ['Set generator by', 'Output voltage, 0 dBV'],
        ['Frequency span (Hz)', '24000'],
        ['Divide by', 'Right input channel, so the impulse lands at its true delay'],
        ['Gate: Before (ms) / After (ms)', '1 / 20'],
        ['Gate window', 'Hann'],
      ]"
    />
    <ManualChart
      :series="impulseSeries"
      :markers="impulseMarkers"
      :x-log="false"
      :x-min="-1"
      :x-max="14"
      :y-min="-0.4"
      :y-max="1.05"
      x-label="ms"
      y-label="relative to peak"
      :height="220"
      caption="Expected impulse response, drawn against the sweep's own time axis: nothing for 12 ms, then a 20 kHz-band-limited pulse with the fourth-order filter's short pre- and post-ring."
    />
    <p>
      The impulse screen puts the <em>peak</em> at t = 0, whatever its delay. On screen you see the
      pulse at the origin with the gate on either side. The screen reports the 12 ms as the delay.
      It does not draw it as empty space.
    </p>
    <p>
      The gate's <em>Before</em> field keeps what lies ahead of the peak. Here that is the
      filter's own pre-ring, a fraction of a millisecond. That is why the field is never zero:
      a band-limited impulse rings before itself.
    </p>
    <p>
      Set <strong>Divide by</strong> to <strong>Nothing</strong> and the rotation is arbitrary.
      The screen still finds the peak. The delay is then simply unknown. The gated response is
      identical either way.
    </p>
  </div>
</template>
