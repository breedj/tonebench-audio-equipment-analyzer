<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { bandwidth, groupDelayCurve, impulseCurve, magnitudeCurve, phaseCurve } from '../../sim/curves'
import { FILTER_CORNER_HZ, firstOrderLowPass, secondOrderLowPass } from '../../sim/filters'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Every figure on this page is computed from the same prototype the device uses (see
// ../../sim/filters.ts), not typed in from a run: this filter's whole point is that its answer is
// known in closed form, so a hand-copied number would be the one thing on the page that could be
// wrong. The sampled model and -10·log10(1 + (f/fc)²) agree to three decimals at the corner.
const dut = firstOrderLowPass(48_000)
const second = secondOrderLowPass(48_000)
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
  { name: 'First order', points: phaseCurve(dut, 20, 22_800), color: 'gain' },
  { name: 'Second order', points: phaseCurve(second, 20, 22_800), color: 'left' },
])

const compareSeries = computed<ManualSeries[]>(() => [
  { name: 'First order', points: magnitudeCurve(dut, 100, 22_800, 400), color: 'gain' },
  { name: 'Second order', points: magnitudeCurve(second, 100, 22_800, 400), color: 'left' },
])

const impulseSeries = computed<ManualSeries[]>(() => [
  { name: 'Impulse (relative to peak)', points: impulseCurve(dut, 0.2, 2.5), color: 'left' },
])
</script>

<template>
  <div>
    <h1>First order LP (2 kHz)</h1>

    <p>
      This model has one real pole at <strong>{{ FILTER_CORNER_HZ / 1000 }} kHz</strong> and nothing
      else. A pole is a frequency where the filter starts to cut. The formula is
      <em>H(s) = ω<sub>c</sub> / (s + ω<sub>c</sub>)</em>. The response is −3.01 dB at the corner.
      It falls 20 dB per decade above it. The phase heads for −90°. There is no ring and no
      overshoot. It is the simplest thing in this app that has a frequency response at all.
    </p>
    <p>
      <strong>It is here to be checked against, not to be looked at.</strong> You measure and
      believe every other model. This one has an answer written down in advance. Point an analysis
      at it when the analysis is what you doubt.
    </p>
    <p>
      Set the fit up as the section "Getting the one pole out of it" says. It then comes back with <strong>one pole at 2.00 kHz and no zeros</strong>. If it does not, the fault is in the
      fit or in the measurement. It is not in the DUT.
    </p>
    <p>
      The five-pole alignments cannot do this job. At order 5 a fit has enough freedom to track a
      curve it has misunderstood. That is how a right-half-plane pair gets reported on an
      amplifier that has none.
    </p>
    <p>
      The companion is the
      <button type="button" class="manual-link" @click="showPage('sim-second-order')">second order</button>
      model. It adds the one thing missing here: a Q.
    </p>

    <ManualChart
      :series="compareSeries"
      :x-min="100"
      :x-max="24000"
      :y-min="-70"
      :y-max="5"
      x-label="Hz"
      y-label="Gain (dB)"
      :height="240"
      caption="The two orders at the same corner: 20 dB per decade against 40. Both are exactly −3.01 dB at 2 kHz, which is what makes the pair readable against each other."
    />

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is the model you pick in the status bar.</td></tr>
        <tr><td>Low-pass</td><td>A filter that passes low frequencies and cuts high ones.</td></tr>
        <tr><td>Pole</td><td>A frequency where a filter's response starts to fall. A real pole sits on the negative real axis of the s-plane.</td></tr>
        <tr><td>Zero</td><td>A frequency where a filter's response dips. This model has none.</td></tr>
        <tr><td>Corner</td><td>The frequency where the response is −3.01 dB.</td></tr>
        <tr><td>Decade, octave</td><td>A decade is a factor of 10 in frequency. An octave is a factor of 2.</td></tr>
        <tr><td>Q</td><td>How sharply a pole pair rings. A real pole has no Q.</td></tr>
        <tr><td>ζ (zeta)</td><td>The damping of a pole. A real pole has ζ = 1.</td></tr>
        <tr><td>Group delay</td><td>How long each frequency is held up inside the filter, in microseconds (µs).</td></tr>
        <tr><td>Impulse response</td><td>What the DUT outputs for one very short pulse.</td></tr>
        <tr><td>Chirp</td><td>A sweep that glides through all the frequencies in one record. The frequency-response screen plays it.</td></tr>
        <tr><td>Nyquist view</td><td>A plot of the response as one complex curve: real against imaginary. It is a different thing from the Nyquist frequency, half the sample rate.</td></tr>
        <tr><td>rms</td><td>Root mean square. A fit error is quoted in dB rms.</td></tr>
        <tr><td>Passband median</td><td>The middle gain over a reference band. The corners are measured down from it.</td></tr>
      </tbody>
    </table>

    <h2>Pick the model</h2>
    <ol>
      <li>In the status bar, set the analyzer to <strong>Simulator</strong>.</li>
      <li>Open the <strong>DUT</strong> list. Choose <strong>First order LP (2 kHz)</strong>. Find it in the group <em>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</em>.</li>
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
        ['Slope', '20 dB per decade, because there is one pole. That is 6 dB per octave: every doubling above the corner costs the same 6 dB.'],
        ['Phase', '−45.0° at the corner exactly, −26.6° at 1 kHz, −63.4° at 4 kHz, approaching −90°. It shows on screen only with Restore removed delay ticked. See below.'],
        ['−3 dB corner', `${formatHz(bw.threeDbHighHz!)}. See the note below on why this is not 2.00 kHz.`],
        ['±1 dB corners', `< start, ${formatHz(bw.oneDbHighHz!)}`],
        ['Group delay', '79 µs at DC (1/ωc), falling with frequency: 63 µs at 1 kHz, 40 µs at the corner. A single pole has no delay peak.'],
        ['Pole–zero fit', '1 pole at 2.00 kHz, no zeros, ζ = 1 (a real pole, so no Q) and DC gain −0.00 dB. This needs the fit set up as below.'],
        ['Impulse', 'A one-sided exponential decaying with τ = 79 µs. There is no undershoot at all, which no higher order can manage.'],
        ['THD, Harmonics unticked', '0.000 %'],
        ['THD, Harmonics ticked (the default)', 'The generator’s 0.51 % until its harmonics cross the corner.'],
      ]"
    />

    <h2>Where the 2 kHz corner really sits</h2>
    <p>
      The corner is at 2 kHz exactly. The simulator builds this filter with the bilinear transform
      <em>prewarped at the corner</em>. That means the corner maps onto itself at every sample rate.
      A plain bilinear mapping would put it near 1.9 kHz at 48 kHz.
    </p>
    <p>
      The prewarp fixes the corner only. Higher up, the sampled filter still falls faster than
      the analog one. The error is small below about a tenth of the sample rate. It grows toward
      Nyquist, the highest frequency the analyzer can capture (half the sample rate).
    </p>
    <p>
      Here is the effect in numbers. At a 48 kHz sample rate, 14.0 kHz in the sampled filter
      stands for 19.9 kHz in the analog one. Put this filter in the Nyquist view with a gain of
      K = 10. The analog formula says |G| = 1 at 19.9 kHz. The sampled curve crosses |G| = 1 at
      about 14.0 kHz. That crossing does not mean the corner is at 1.4 kHz. The corner is still 2 kHz.
    </p>

    <h2>Getting the one pole out of it</h2>
    <p>
      Two settings decide whether the fit returns the textbook answer. They apply to every DUT.
      This model just makes them visible.
    </p>
    <ol>
      <li>
        <strong>Tick <em>Restore removed delay</em>.</strong> It is in the <strong>Display</strong>
        item of the icon rail, under a complex view such as Nyquist. The chirp estimator removes a
        bulk delay from every record. A rational model in <em>s</em> cannot represent a delay. So a
        fit of the uncorrected curve bends its poles to imitate one.
      </li>
      <li>
        <strong>Bring the frequency window in, to 10 Hz – 20 kHz.</strong> Use
        <strong>Frequency range (Hz)</strong> in the <strong>Range</strong> item. This matters more
        than it looks. The simulated filter is one pole in the <em>sampled</em> domain. That is one
        pole in <em>s</em> only below about a tenth of the sample rate. Near Nyquist the bilinear
        mapping bends the filter away from a 20 dB-per-decade line.
      </li>
    </ol>
    <p>
      Fit the whole 10 Hz – 90.9 kHz band of a 96 kHz span at order 1. The pole still lands at
      2.00 kHz. But the residual is <strong>1.91 dB rms</strong>. The panel says the model does not
      follow the measurement. It is right: at the top of that band the measurement is not a
      one-pole response. Over 10 Hz – 20 kHz the same fit reads <strong>0.057 dB rms</strong> and
      gives no warning. What you measure there is the sampling, not the fitter.
    </p>
    <p>
      With both set, <strong>Choose order automatically</strong> picks order 1. It is in the
      <strong>Poles &amp; zeros</strong> tab of the results drawer. The table reads a single pole
      at 2.00 kHz. It also shows a zero parked at 18 GHz and flagged <em>out of band</em>. The
      automatic order matches numerator to denominator. So it has a zero to spend, and it puts the
      zero where it does nothing.
    </p>
    <p>
      For the clean answer, untick it and set <strong>Zeros</strong> to 0. You get
      H(s) = 0.9999 / (1 + s / 2π·2.00 kHz). That is the model, to four figures.
    </p>
    <p>
      Leave the order on <em>automatic</em> over the full 96 kHz span and the fit reports order 3.
      It gives the right pole at 2.00 kHz. It adds a pole pair at 280 kHz and two zeros. Every one
      of those is flagged out of band, and the panel advises a lower order.
    </p>
    <p>
      This is not a failure. The fit spends its freedom on the part of the curve the sampling
      bent, and the panel says so. Do it once. Every over-ordered fit on a real amplifier looks
      like this.
    </p>

    <h2>Why the corners read wide</h2>
    <p>
      Both bandwidth figures come out above the textbook values. The −3 dB corner reads
      {{ formatHz(bw.threeDbHighHz!) }} and not 2.00 kHz. The ±1 dB corner reads
      {{ formatHz(bw.oneDbHighHz!) }} and not 1.02 kHz. Nothing is wrong.
    </p>
    <p>
      The corners are measured down from the <strong>passband median</strong> over the reference
      band. A first-order filter has no flat passband to take a median of. Over the default
      200 Hz – 2 kHz band the response is already sliding. The reference itself sits about a
      decibel low, and every threshold moves down with it.
    </p>
    <p>
      That is the reference doing its job. On a real amplifier it stops a transformer resonance
      from being mistaken for the passband. On this model it is worth knowing about.
    </p>
    <p>
      To fix it, set the reference band to something genuinely flat, such as 20 – 200 Hz. The
      control is in the Measurements tab of the results drawer. The two corners then come back to
      2.00 kHz and 1.02 kHz, which is what the formula says they are. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      for the control.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li><button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>: the corner, a clean 20 dB per decade, and a group delay that only falls.</li>
      <li><button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>: the same curve point by point. It is the easiest check that the two paths agree.</li>
      <li><button type="button" class="manual-link" @click="showPage('view-pole-zero')">Poles and zeros</button>: the reason this model exists. There is one pole on the negative real axis, and nothing else.</li>
      <li><button type="button" class="manual-link" @click="showPage('impulse-response')">Impulse response</button>: a one-sided exponential. Compare the second order's small undershoot.</li>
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
        ['Bandwidth reference', 'Passband median, 20 – 200 Hz (see above)'],
      ]"
    />
    <ManualChart
      :series="frSeries"
      :markers="frMarkers"
      :x-min="4"
      :x-max="24000"
      :y-min="-40"
      :y-max="5"
      :y2-min="0"
      :y2-max="100"
      :y2-step="20"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Group delay (µs)"
      :height="280"
      caption="Expected Bode plot and group delay: −3.01 dB at 2 kHz, 20 dB per decade above it, and a delay that starts at 79 µs and only falls — a single pole cannot make a delay peak."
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
      caption="Each pole is worth 90° of phase lag and 45° of it at the corner, which is the quickest way to count the order of something from its Bode plot alone."
    />
    <p>
      −45.0° at 2 kHz is exact, not approximate. It is the one reading that identifies the order
      without a slope. A pole adds 90° in total, and half of it at its own frequency.
    </p>
    <p>
      <strong>Tick <em>Restore removed delay</em> to see it.</strong> The chirp estimator takes a
      bulk delay out of every record. Here that is about one sample, which reads as 17° of phase
      at the corner. On this bench the raw trace says −27.7° and the restored one −44.94°.
    </p>
    <p>
      On the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>
      the same thing is a semicircle from 1 + j0 to the origin. It passes through 0.5 − j0.5.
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
      caption="Expected impulse response: a one-sided exponential with τ = 79 µs, nothing before it and nothing below zero. Every higher order undershoots; this one cannot."
    />
  </div>
</template>
