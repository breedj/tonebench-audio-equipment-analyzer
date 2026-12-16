<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { bandwidth, groupDelayCurve, impulseCurve, magnitudeCurve } from '../../sim/curves'
import { BESSEL_DELAY_AT_DC, besselLowPass, butterworthLowPass, chebyshevLowPass, ellipticLowPass, FILTER_CORNER_HZ } from '../../sim/filters'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-21 (24 kHz span, 1/24-octave smoothing, right channel as
// reference, output-voltage mode at 0 dBV): −0.01 dB at 100 Hz, −0.18 at 500 Hz, −0.72 at 1 kHz,
// −1.64 at 1.5 kHz, −3.00 at 2 kHz, −7.5 at 3 kHz, −14.5 at 4 kHz, −30.0 at 6 kHz, −43.8 at
// 8 kHz; reference level −0.87 dB; ±1 dB "< 4 Hz – 1.60 kHz", −3 dB "< 4 Hz – 2.24 kHz"; group
// delay 192.1 µs at 100 Hz, 192.9 at 1 kHz, 194.6 at 2 kHz, 192.5 at 2.5 kHz; generator settled
// at +0.86 dBV; DUT delay 8.9 samples.
const dut = besselLowPass(48_000)
const bw = bandwidth(dut, 4, 22_800, 200, 2000, 24)
const delayUs = (BESSEL_DELAY_AT_DC / (2 * Math.PI * FILTER_CORNER_HZ)) * 1e6

const delaySeries = computed<ManualSeries[]>(() => [
  { name: 'Bessel', points: groupDelayCurve(dut, 20, 6000), color: 'right' },
  { name: 'Butterworth', points: groupDelayCurve(butterworthLowPass(48_000), 20, 6000), color: 'gain' },
  { name: 'Chebyshev', points: groupDelayCurve(chebyshevLowPass(48_000), 20, 6000), color: 'left' },
  { name: 'Elliptic', points: groupDelayCurve(ellipticLowPass(48_000), 20, 6000), color: 'amber' },
])
const delayMarkers: ManualMarker[] = [{ x: FILTER_CORNER_HZ, label: 'corner', color: 'grey', dashed: true }]

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: magnitudeCurve(dut, 4, 22_800, 400, 24), color: 'gain' },
  { name: 'Group delay (µs)', points: groupDelayCurve(dut, 4, 22_800), color: 'phase', axis: 'y2' },
])
const frMarkers = computed<ManualMarker[]>(() => [
  { y: bw.referenceDb - 3, color: 'left' },
  { x: bw.threeDbHighHz!, label: `−3 dB ${formatHz(bw.threeDbHighHz!)}`, color: 'left' },
  { x: bw.oneDbHighHz!, label: `±1 dB ${formatHz(bw.oneDbHighHz!)}`, color: 'amber' },
])

const impulseSeries = computed<ManualSeries[]>(() => [
  { name: 'Bessel', points: impulseCurve(dut, 0.2, 2.5), color: 'right' },
  { name: 'Butterworth', points: impulseCurve(butterworthLowPass(48_000), 0.2, 2.5), color: 'grey', dashed: true },
])
</script>

<template>
  <div>
    <h1>Bessel LP (2 kHz)</h1>

    <p>
      This is a simulated fifth-order Bessel low-pass filter. It is normalised to −3.01 dB at
      <strong>{{ FILTER_CORNER_HZ / 1000 }} kHz</strong>, so you can lay it over the
      <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth</button>.
      Use it to see what a flat group delay looks like on every response screen.
    </p>
    <p>
      A Bessel filter is designed for one thing: a <strong>maximally flat group delay</strong>.
      Every frequency in the passband comes out delayed by the same
      <strong>{{ delayUs.toFixed(0) }} µs</strong>. That is {{ BESSEL_DELAY_AT_DC.toFixed(4) }}/ω<sub>c</sub>
      for this normalisation. A waveform keeps its shape, and a step passes without overshoot.
    </p>
    <p>
      The price is the gentlest roll-off of the four. An octave above the corner it is 14 dB down,
      where the Butterworth is 31 dB down. It does not reach −3 dB abruptly. It droops toward it from a
      decade below.
    </p>
    <p>
      This is the model for the <em>Group delay</em> and <em>Phase delay</em> curves on the response
      screens. They read a flat line here and a peak at the corner on every other filter.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. Here it is a filter the simulator makes up.</td></tr>
        <tr><td>Low-pass</td><td>A filter that passes low frequencies and cuts high ones.</td></tr>
        <tr><td>Corner</td><td>The frequency where the filter is 3 dB below its passband level.</td></tr>
        <tr><td>Passband</td><td>The range of frequencies the filter lets through.</td></tr>
        <tr>
          <td>Group delay</td>
          <td>How long a small burst of each frequency takes to pass through the DUT.</td>
        </tr>
        <tr>
          <td>Phase delay</td>
          <td>The delay of the tone itself, worked out from its phase. It matches group delay when the phase is a straight line.</td>
        </tr>
        <tr><td>Roll-off</td><td>How fast the level falls above the corner.</td></tr>
        <tr><td>Octave</td><td>A doubling of frequency.</td></tr>
        <tr>
          <td>Reference level</td>
          <td>The level the corners are measured down from. By default it is the median of the passband.</td>
        </tr>
        <tr><td>Chirp</td><td>A sweep that glides from a low to a high frequency in one record.</td></tr>
      </tbody>
    </table>

    <h2>Choose this DUT</h2>
    <ol>
      <li>Select the simulator as the analyzer. The simulator controls then appear in the status bar.</li>
      <li>Open the <strong>DUT</strong> list in the status bar.</li>
      <li>
        Pick <strong>Bessel LP (2 kHz)</strong> from the group
        <em>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</em>.
      </li>
    </ol>
    <div class="manual-note">
      <p>
        The simulated DUT sits on the <strong>left</strong> input. The right input is a clean copy of
        the generator. That is why the frequency response below uses <em>Right channel is reference</em>.
      </p>
    </div>

    <ManualChart
      :series="delaySeries"
      :markers="delayMarkers"
      :x-min="20"
      :x-max="6000"
      :y-min="0"
      :y-max="1400"
      :y-step="200"
      x-label="Hz"
      y-label="Group delay (µs)"
      :height="260"
      caption="Group delay of the four alignments. The Bessel holds 193 µs to the corner and beyond; the Butterworth rises 54 % to its corner; the Chebyshev and the elliptic spike to a millisecond or more, which is what their steep skirts cost in the time domain."
    />

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Gain', '−0.01 dB at 100 Hz, −0.18 at 500 Hz, −0.72 at 1 kHz, −1.64 at 1.5 kHz, −3.00 at 2 kHz, −7.5 at 3 kHz, −14.5 at 4 kHz, −30.0 at 6 kHz, −44 at 8 kHz'],
        ['Group delay', `${delayUs.toFixed(0)} µs, flat. It reads 192.1 µs at 100 Hz, 192.9 at 1 kHz, 194.6 at the corner and 192.5 at 2.5 kHz. It stays within 1.5 % of its DC value well past the corner.`],
        ['Phase delay', 'The same figure. A constant group delay means a linear phase.'],
        ['Reference level', '−0.87 dB. The response already droops inside the 200 Hz – 2 kHz reference band, so its median sits below 0.'],
        ['−3 dB corners', `< start, ${formatHz(bw.threeDbHighHz!)}. The app measures 3 dB below the −0.87 dB reference, so the corner lands past the 2 kHz where the response crosses −3 dB absolute.`],
        ['±1 dB corners', `< start, ${formatHz(bw.oneDbHighHz!)}`],
        ['DUT delay', '9 samples at 48 kHz. That is the 193 µs of bulk delay, the same number the group delay reads.'],
        ['Impulse', 'The narrowest and cleanest pulse of the four. It has no ring and no undershoot to speak of.'],
        ['THD', '0.000 %. With Harmonics ticked it reads 0.51 % at the bottom of the band. It eases off from a few hundred hertz as the harmonics droop.'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li><a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — with the right channel as reference, the Group delay curve is a straight line at 193 µs.</li>
      <li><a href="#" @click.prevent="showPage('stepped-response')">Stepped sine response</a> — the same flat delay. The stepped phase carries the physical turns, so it needs no anchor.</li>
      <li><a href="#" @click.prevent="showPage('impulse-response')">Impulse response</a> — a symmetric-looking pulse with no ring. It shows what a flat delay means.</li>
      <li><a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — with Harmonics ticked, a gentle fall rather than the Butterworth's cliff.</li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable. Use an impedance fixture DUT for that screen.</li>
    </ul>

    <h2>Frequency response</h2>
    <p>
      Open a Frequency response measurement and use these settings. Pick the delay curve from the
      <strong>Delay</strong> list in the Display panel.
    </p>
    <SettingsTable
      :rows="[
        ['Set generator by', 'Output voltage, amplitude 0, unit dBV'],
        ['Span (Hz)', '24000'],
        ['Start (Hz)', '2'],
        ['Resolution (Hz)', '0.37'],
        ['Right channel is reference', 'On. Without it the delay curve shows only the excess over the bulk delay the screen removed. For a Bessel that is nearly nothing.'],
        ['Smoothing', '1/24 octave'],
        ['Averages', '1'],
        ['Bandwidth reference', 'Passband median, 200 – 2000 Hz. Set it in the Measurements tab of the results drawer.'],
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
      :y2-max="300"
      :y2-step="100"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Group delay (µs)"
      :height="280"
      caption="Expected Bode plot and group delay: a slow droop into a −3 dB corner and a gentle slope above it, under a delay that stays at 193 µs through the whole passband and only lets go an octave above the corner."
    />
    <p>
      The <strong>reference level</strong> reads −0.87 dB. The response already falls inside the
      200 Hz – 2 kHz reference band (−0.72 dB at 1 kHz). The app takes the passband median over linear
      frequency, which weights it toward the top of the band.
    </p>
    <p>
      The corners are measured from that level. So the −3 dB row reads 2.24 kHz, which is 3 dB below
      −0.87. It does not read the 2.00 kHz where the curve crosses −3 dB absolute.
    </p>
    <p>
      Narrow the reference band to 200 – 500 Hz. The reference then moves to −0.09 dB and the corner
      to 2.02 kHz. You can change the band after the run, in the Measurements tab.
    </p>

    <h2>Impulse response</h2>
    <p>Open an Impulse response measurement. It shows a narrow pulse with no ring.</p>
    <ManualChart
      :series="impulseSeries"
      :x-log="false"
      :x-min="-0.2"
      :x-max="2.5"
      :y-min="-0.3"
      :y-max="1.05"
      x-label="ms"
      y-label="relative to peak"
      :height="200"
      caption="Expected impulse response against the Butterworth's: a slightly narrower pulse with no undershoot and no ring — the time-domain face of a flat group delay."
    />
  </div>
</template>
