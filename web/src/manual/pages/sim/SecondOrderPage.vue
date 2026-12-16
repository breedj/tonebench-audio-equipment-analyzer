<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { bandwidth, groupDelayCurve, impulseCurve, magnitudeCurve, phaseCurve } from '../../sim/curves'
import { butterworthLowPass, FILTER_CORNER_HZ, firstOrderLowPass, secondOrderLowPass } from '../../sim/filters'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Computed from the same prototype the device uses, for the reason the first-order page gives: the
// value of these two models is that their answer is known in advance, so nothing here is typed in.
const dut = secondOrderLowPass(48_000)
const first = firstOrderLowPass(48_000)
const bw = bandwidth(dut, 4, 22_800, 200, 2000, 24)

const db = (hz: number) => dut.magnitudeDb(hz).toFixed(2)

const frSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain (dB)', points: magnitudeCurve(dut, 4, 22_800, 400, 24), color: 'gain' },
  { name: 'Group delay (µs)', points: groupDelayCurve(dut, 4, 22_800), color: 'phase', axis: 'y2' },
])
const frMarkers = computed<ManualMarker[]>(() => [
  { y: -3, color: 'left' },
  { x: FILTER_CORNER_HZ, label: `−3 dB ${formatHz(FILTER_CORNER_HZ)}`, color: 'left' },
])

const phaseSeries = computed<ManualSeries[]>(() => [
  { name: 'Second order', points: phaseCurve(dut, 20, 22_800), color: 'gain' },
  { name: 'First order', points: phaseCurve(first, 20, 22_800), color: 'left' },
])

const compareSeries = computed<ManualSeries[]>(() => [
  { name: 'Second order', points: magnitudeCurve(dut, 100, 22_800, 400), color: 'gain' },
  { name: 'First order', points: magnitudeCurve(first, 100, 22_800, 400), color: 'left' },
  { name: 'Butterworth, 5th order', points: magnitudeCurve(butterworthLowPass(48_000), 100, 22_800, 400), color: 'amber' },
])

const impulseSeries = computed<ManualSeries[]>(() => [
  { name: 'Impulse (relative to peak)', points: impulseCurve(dut, 0.2, 2.5), color: 'left' },
])
</script>

<template>
  <div>
    <h1>Second order LP (2 kHz)</h1>

    <p>
      This model has one conjugate pole pair at <strong>{{ FILTER_CORNER_HZ / 1000 }} kHz</strong>
      with <strong>Q = 0.707</strong>. That is a second-order Butterworth, with <em>ζ = 1/√2</em>.
      The response is −3.01 dB at the corner. It falls 40 dB per decade above it. The phase passes
      −90° at the corner and heads for −180°. There are two poles and nothing else in the path.
    </p>
    <p>
      <strong>The Q is the point.</strong> Like the
      <button type="button" class="manual-link" @click="showPage('sim-first-order')">first order</button>
      model, this one exists to be checked against, not to be looked at. The first order has no Q
      to report. This one has a Q that was <em>chosen</em>, not measured. Three readouts must agree
      with it:
    </p>
    <ul>
      <li>The <strong>Poles and zeros</strong> panel must say Q 0.707 and ζ 0.707 at 2.00 kHz.</li>
      <li>The <strong>s-plane map</strong> must put the pair on the 45° line. (ζ is the cosine of the angle from the negative real axis.)</li>
      <li>A two-pole fit must have nothing left over.</li>
    </ul>
    <p>
      A Q that comes back as 0.71 is right. A Q that comes back as 1.4 means something has
      inverted a ratio.
    </p>

    <ManualChart
      :series="compareSeries"
      :x-min="100"
      :x-max="24000"
      :y-min="-100"
      :y-max="5"
      x-label="Hz"
      y-label="Gain (dB)"
      :height="260"
      caption="Order counted off the slope: 20, 40 and 100 dB per decade, all through −3.01 dB at the same corner. Any of the three is a Butterworth — it is the order that differs."
    />

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is the model you pick in the status bar.</td></tr>
        <tr><td>Low-pass</td><td>A filter that passes low frequencies and cuts high ones.</td></tr>
        <tr><td>Pole pair</td><td>Two poles that mirror each other. Together they make a filter ring or not.</td></tr>
        <tr><td>Q</td><td>How sharply a pole pair rings. A high Q rings long. Q = 0.707 does not ring.</td></tr>
        <tr><td>ζ (zeta)</td><td>The damping of the pair. ζ = 1/(2Q), so Q = 0.707 means ζ = 0.707.</td></tr>
        <tr><td>Maximally flat</td><td>As flat as a filter can be in the passband, with no bump.</td></tr>
        <tr><td>s-plane</td><td>A map where each pole or zero is a point. Left of the vertical axis means stable.</td></tr>
        <tr><td>Group delay</td><td>How long each frequency is held up inside the filter, in microseconds (µs).</td></tr>
        <tr><td>Phase margin</td><td>How far the phase is from −180° where the gain crosses 1.</td></tr>
        <tr><td>Undershoot</td><td>The impulse response dips below zero after the main pulse.</td></tr>
        <tr><td>rms</td><td>Root mean square. A fit error is quoted in dB rms.</td></tr>
        <tr><td>Passband median</td><td>The middle gain over a reference band. The corners are measured down from it.</td></tr>
      </tbody>
    </table>

    <h2>Pick the model</h2>
    <ol>
      <li>In the status bar, set the analyzer to <strong>Simulator</strong>.</li>
      <li>Open the <strong>DUT</strong> list. Choose <strong>Second order LP (2 kHz)</strong>. Find it in the group <em>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</em>.</li>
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
        ['Gain', `${db(100)} dB at 100 Hz, ${db(1000)} dB at 1 kHz, ${db(2000)} dB at 2 kHz, ${db(4000)} dB at 4 kHz, ${db(8000)} dB at 8 kHz, ${db(20000)} dB at 20 kHz`],
        ['Slope', '40 dB per decade, because there are two poles. That is 12 dB per octave.'],
        ['Phase', '−90.0° at the corner exactly, −43.3° at 1 kHz, −136.7° at 4 kHz, approaching −180°. It shows on screen only with Restore removed delay ticked. Measured here: −89.82° at the corner.'],
        ['−3 dB corner', `${formatHz(bw.threeDbHighHz!)} against the default reference band; 2.00 kHz exactly against a flat one. See the first-order page.`],
        ['±1 dB corners', `< start, ${formatHz(bw.oneDbHighHz!)}`],
        ['Group delay', '112 µs at DC (√2/ωc), peaking at about 136 µs just under the corner, then falling. It is the smallest model with a delay peak at all.'],
        ['Pole–zero fit', 'A pole pair at 2.00 kHz, Q = 0.707, ζ = 0.707, in the left half-plane, DC gain −0.00 dB. Measured, with the fit set up as below.'],
        ['Impulse', 'A single pulse with one small undershoot of about 4 % and no ring. Q 0.707 is the most damping a second order can have without the knee rounding off.'],
        ['THD, Harmonics unticked', '0.000 %'],
        ['THD, Harmonics ticked (the default)', 'The generator’s 0.51 % until its harmonics cross the corner.'],
      ]"
    />

    <h2>What the fit returns</h2>
    <p>Set up the way the
      <button type="button" class="manual-link" @click="showPage('sim-first-order')">first-order page</button>
      describes:
    </p>
    <ol>
      <li>Tick <strong>Restore removed delay</strong> in the <strong>Display</strong> item of the icon rail.</li>
      <li>Bring the <strong>Frequency range (Hz)</strong> in to 10 Hz – 20 kHz. Use the <strong>Range</strong> item. The fit then skips the bilinear warp near Nyquist.</li>
      <li>Open the <strong>Poles &amp; zeros</strong> tab of the results drawer.</li>
    </ol>
    <p>
      <strong>Choose order automatically</strong> picks order 2. The table reads a
      <strong>pole pair at 2.00 kHz with Q 0.707</strong>. The residual is <strong>0.009 dB
      rms</strong>. Untick it and set Zeros to 0. The same pair comes back at 0.112 dB rms.
    </p>
    <p>
      The automatic order also places a zero pair at 70.6 kHz, flagged <em>RHP, out of band</em>.
      The residual is <em>lower</em> with it than without. The reason: those zeros are four
      decades of extrapolation away from anything measured. What they do is compensate the last
      fraction of a decibel of sampling warp at the top of the window.
    </p>
    <p>
      A root the panel marks out of band is a root the data did not constrain. The figure to read
      here is the pole pair. The one to check is its Q.
    </p>

    <h2>Why Q = 1/√2 and not something else</h2>
    <p>
      This is the damping at which a second-order low-pass is <em>maximally flat</em>. A higher Q
      lifts a bump before the corner. A lower Q rounds the knee off early. Only this value puts
      the response exactly −3.01 dB at ω<sub>c</sub> with no peak anywhere. It is the one
      second-order damping a reader recognises on sight, which is what a check needs.
    </p>
    <p>
      It is also a boundary worth knowing on the decay charts. At Q 0.707 there is no ring to
      decay. The
      <button type="button" class="manual-link" @click="showPage('sim-bandpass')">Bandpass</button>
      (Q 20) and the
      <button type="button" class="manual-link" @click="showPage('sim-marginally-stable')">Marginally stable</button>
      model (Q 500) show a pole pair nearer the jω axis.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li><button type="button" class="manual-link" @click="showPage('view-pole-zero')">Poles and zeros</button>: the reason this model exists. There is one pair, Q 0.707, on the 45° line.</li>
      <li><button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>: two poles and nothing else. It is the simplest surface that is not a single spike.</li>
      <li><button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>: 40 dB per decade, and the first delay peak in this group.</li>
      <li><button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>: the same curve point by point.</li>
      <li><button type="button" class="manual-link" @click="showPage('impulse-response')">Impulse response</button>: one small undershoot and no ring.</li>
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
        ['Right channel is reference', 'On. The delay columns then carry the filter’s own delay, not only its excess.'],
        ['Smoothing', '1/24 octave'],
        ['Averages', '1'],
        ['Bandwidth reference', 'Passband median, 20 – 200 Hz'],
      ]"
    />
    <ManualChart
      :series="frSeries"
      :markers="frMarkers"
      :x-min="4"
      :x-max="24000"
      :y-min="-70"
      :y-max="5"
      :y2-min="0"
      :y2-max="200"
      :y2-step="50"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Group delay (µs)"
      :height="280"
      caption="Expected Bode plot and group delay: −3.01 dB at 2 kHz, 40 dB per decade above it, and a delay that rises from 112 µs to about 136 µs before the corner — the gentlest version of the peak the fifth-order alignments exaggerate."
    />

    <h2>Phase</h2>
    <ManualChart
      :series="phaseSeries"
      :x-min="20"
      :x-max="24000"
      :y-min="-200"
      :y-max="10"
      x-label="Hz"
      y-label="Phase (°)"
      :height="220"
      caption="Two poles are 180° in total and 90° of it at the corner — exactly twice the first order's, at every frequency where both are far from their corner."
    />
    <p>
      On the <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>
      this is the contour that starts at 1 + j0. It crosses the negative imaginary axis at the
      corner, where |G| = 0.707 at −90°. Then it spirals into the origin.
    </p>
    <p>
      It is the clearest small example of what a complex-plane view is for. It is also the one case
      where you can check the picture against arithmetic done on paper.
    </p>
    <p>
      Take a gain K of 10 in the Nyquist view. At a 48 kHz sample rate, the curve crosses |G| = 1 at about 6.0 kHz. The analog formula puts that crossing at 6.32 kHz, which is 3.16 times the corner.
      The difference is the warp that the sampling adds above about a tenth of the sample rate.
      The corner itself is exactly 2 kHz, because the simulator prewarps its filters at the corner.
    </p>

    <h2>Impulse response</h2>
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
      caption="Expected impulse response: a single pulse with one shallow undershoot and no ring. Compare the Chebyshev, whose ripple buys a visible one."
    />
  </div>
</template>
