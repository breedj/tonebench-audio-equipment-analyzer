<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  QUANTISER_BITS,
  QUANTISER_FULL_SCALE_VOLTS,
  QUANTISER_STEP_VOLTS,
  harmonicsOfSine,
  quantise,
  thdVsAmplitude,
} from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const RATE = 48_000

// The default amplitude sweep's own span, stopping at the rail: past 0.707 Vrms the model is
// clipping as well as quantising, which is a different curve and is drawn separately below.
const sweep = computed(() => thdVsAmplitude(quantise, 0.0005, 0.707, 4, Infinity, 1000, RATE))

// The claim the curve is read against: the error is half a step whatever the signal is doing, so
// error-to-signal falls exactly one dB per dB. Drawn as the straight line the measured THD
// scatters around.
const idealSeries = computed<ManualSeries[]>(() => {
  const rms = QUANTISER_STEP_VOLTS / Math.sqrt(12)
  return [
    { name: 'THD', points: sweep.value.thd, color: 'gain' },
    {
      name: 'error ÷ signal',
      points: [
        [0.0005, (100 * rms) / 0.0005],
        [0.707, (100 * rms) / 0.707],
      ],
      color: 'grey',
      dashed: true,
    },
  ]
})

const markers = computed<ManualMarker[]>(() => [
  {
    x: QUANTISER_STEP_VOLTS / 2 / Math.SQRT2,
    label: 'half a step',
    color: 'amber',
  },
])

const halfStepDbv = computed(() => 20 * Math.log10(QUANTISER_STEP_VOLTS / 2 / Math.SQRT2))
const quiet = computed(() => harmonicsOfSine(quantise, 0.001 * Math.SQRT2, 1000, RATE, 8, Infinity))
const loud = computed(() => harmonicsOfSine(quantise, 0.1 * Math.SQRT2, 1000, RATE, 8, Infinity))
</script>

<template>
  <div>
    <h1>12-bit (undithered)</h1>

    <p>
      This simulated DUT (device under test, the gear you measure) is a {{ QUANTISER_BITS }}-bit
      converter with no dither. It clips the signal at ±{{ QUANTISER_FULL_SCALE_VOLTS }} V. Then it
      rounds the result to the nearest step of
      <strong>{{ (QUANTISER_STEP_VOLTS * 1e6).toFixed(2) }} µV</strong>. Nothing else is in the
      path: no filter, no curve, no memory.
    </p>
    <p>
      <strong>It is the one model here whose distortion gets better as the level rises.</strong>
      That one sentence is why it is worth having. Quantisation error never exceeds half a step,
      whatever the signal does. So it is a fixed quantity <em>in volts</em>. A fixed quantity under a
      rising signal is a ratio that falls exactly as fast as the signal climbs. The triode and the
      clipper get worse with level. The crossover model has a hump. This model is the straight line
      those are read against.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Quantise</td>
          <td>Round a signal to the nearest of a fixed set of levels. Each level is a "code".</td>
        </tr>
        <tr>
          <td>Step</td>
          <td>The gap between two codes. Here it is {{ (QUANTISER_STEP_VOLTS * 1e6).toFixed(2) }} µV.</td>
        </tr>
        <tr>
          <td>Dither</td>
          <td>
            A little noise added before rounding. It turns the rounding error into a steady hiss
            instead of harmonics. This model has none.
          </td>
        </tr>
        <tr>
          <td>THD</td>
          <td>
            Total harmonic distortion. It adds up the extra tones at 2, 3, 4 … times the tone you
            played.
          </td>
        </tr>
        <tr>
          <td>Harmonic</td>
          <td>A tone at exactly 2, 3, 4 … times the tone you played. D3 is the third one.</td>
        </tr>
        <tr>
          <td>RMS</td>
          <td>Root mean square. The steady voltage that carries the same power as the signal.</td>
        </tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms.</td></tr>
        <tr>
          <td>Coherent</td>
          <td>A tone that fits a whole number of cycles in the FFT record. It lands on one bin.</td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The faint hiss every circuit makes, the analyzer included.</td>
        </tr>
      </tbody>
    </table>

    <h2>Why undithered</h2>
    <p>
      With no dither, the error is not noise. It is a fixed function of the signal. Round the same
      sample and you get the same answer. So on a coherent tone the error lands as
      <strong>harmonics</strong> instead of a floor. The fewer the codes, the louder they are. At the bottom of the default 1 mV–1 V amplitude sweep, the tone spans about three steps. The spectrum is a comb. At the top, the tone spans two thousand steps. What is left is close
      enough to white noise to read as a floor.
    </p>
    <p>
      Dither exists to prevent exactly that. This model shows what it looks like without it. The
      simulator's own noise is added <em>after</em> the DUT, so it dithers nothing. That is why the
      harmonics survive to be seen. A real converter's input noise would smooth them into a floor.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['One step', `${(QUANTISER_STEP_VOLTS * 1e6).toFixed(2)} µV — ${QUANTISER_BITS} bits over ±${QUANTISER_FULL_SCALE_VOLTS} V`],
        ['Half a step', `${halfStepDbv.toFixed(1)} dBV: a tone quieter than this never reaches a code and the output is exactly zero`],
        ['Error', `bounded by half a step at every level, RMS near Δ/√12 = ${((QUANTISER_STEP_VOLTS / Math.sqrt(12)) * 1e6).toFixed(1)} µV`],
        ['THD at 1 mV RMS', `${quiet.thdPercent.toFixed(1)} % (D3 ${quiet.harmonicsPercent[1]!.toFixed(1)} %) from the model at 48 kS/s; the app’s sweep read 6.5 % — a handful of codes`],
        ['THD at 100 mV RMS', `${loud.thdPercent.toFixed(4)} % from the model; the app read 0.0043 % at 99 mV. A hundred times the level, and a thousand times less distortion`],
        ['Full scale', `${QUANTISER_FULL_SCALE_VOLTS} V peak, −3.01 dBV: the same rail the solid-state model clips at, so the two can be compared directly`],
        ['Gain', '0.00 dB at any ordinary level; between −0.25 dB and +0.27 dB at the very bottom, where a few codes can make the fundamental larger or smaller than it went in'],
        ['Harmonics', 'odd only; D2 reads about 0.000 % in the model, because rounding is symmetric about zero (the app read 0.003 % at the bottom, where the noise sits)'],
      ]"
    />

    <h2>THD vs amplitude</h2>
    <p>
      Pick <strong>12-bit (undithered)</strong> from the <strong>DUT</strong> list in the status bar.
      Open a THD vs amplitude measurement, set up the <strong>Sweep</strong> item as below, and
      press <strong>Run sweep</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Start (V) / End (V)', '0.001 / 0.7 — stopping below the rail, or the top of the sweep is clipping rather than quantising'],
        ['Frequency (Hz)', '1000'],
        ['Steps per octave', '5'],
        ['Left / Right', 'Left'],
        ['Averages per point', '4'],
        ['Display', 'Units %, THD and D3 checked'],
      ]"
    />
    <ManualChart
      :series="idealSeries"
      :markers="markers"
      :x-min="0.0004"
      :x-max="0.9"
      :y-min="0.0005"
      :y-max="50"
      x-log
      y-log
      x-label="V RMS"
      y-label="%"
      :height="260"
      caption="Expected THD against drive (black) with the error-to-signal ratio Δ/√12 ÷ V behind it (grey dashed). The trend is one dB down for every dB up; the scatter around it is real and is the signature — an undithered error is deterministic, so what it comes to depends on exactly how that tone's samples land between the codes."
    />
    <p>
      The chart is computed at 48 kS/s. The app's sweep runs at 192 kS/s, so the scatter differs.
      The trend is the same. This is what the app read:
    </p>
    <SettingsTable
      :headings="['Drive (V RMS)', 'THD']"
      :rows="[
        ['0.00100', '6.55 % (D3 2.76 %); gain +0.265 dB'],
        ['0.00305', '1.24 %; gain +0.055 dB'],
        ['0.01069', '0.142 %'],
                ['0.02468', '0.121 %; the next point up, 0.02837, reads 0.0068 % — that is the scatter'],
        ['0.0995', '0.0043 %'],
        ['0.700', '0.0014 %'],
      ]"
    />
    <p>
      The <strong>slope</strong> is the reading. Distortion falls one dB for every dB of level. It is
      the only curve in this simulator that does that. The <strong>scatter</strong> around the slope
      is the second reading. It is not noise in the measurement. Run the same point twice and it
      repeats. The error is a function of the signal, not a random variable. A tone whose samples
      sit near code boundaries rounds differently from one that does not. At a handful of codes
      that is worth a decibel or two either way.
    </p>
    <p>
      Above 0.707 V RMS the model clips as well, and the curve turns up. The
      <button type="button" class="manual-link" @click="showPage('sim-solid-state')">
        solid-state model
      </button>
      has the same knee at the same rail. Keep the sweep below 0.707 V to read the quantisation
      alone.
    </p>

    <h2>Silence below half a step</h2>
    <p>
      A tone smaller than half a step never reaches a code. The output is then
      <strong>exactly zero</strong>. It is not quiet. It is zero. Every undithered converter does
      this when idle. It is the most direct demonstration of why dither exists. Add noise half a
      step tall, and the tone reappears. It is then encoded in how often the converter picks one code
      over the other. The price is a slightly higher floor, which is uncorrelated with the tone.
    </p>
    <p>
      Half a step here is {{ halfStepDbv.toFixed(1) }} dBV. Try this:
    </p>
    <ol>
      <li>Pick <strong>12-bit (undithered)</strong> in the <strong>DUT</strong> list.</li>
      <li>Untick <strong>Noise</strong> in the status bar.</li>
      <li>
        On the
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT screen</button>,
        play a tone at −85 dBV. The screen shows nothing at all.
      </li>
      <li>Tick <strong>Noise</strong>. The floor comes back, but the tone does not.</li>
    </ol>

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>
        — the one it is for, and the only falling curve in the set.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
        — flat. That is the point: quantisation knows nothing about frequency. Put it beside the
        <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
          saturating transformer
        </button>
        and the
        <button type="button" class="manual-link" @click="showPage('sim-slew-limited')">
          slew limiter
        </button>
        on the same screen. You then see the three shapes that axis can have.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
        — a 1 mV tone at 1 kHz draws a comb of odd harmonics. They stand clear of the floor. Raise the level 20 dB, and they drop 20 dB and spread out.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>
        — the staircase, if you drive it quietly enough and zoom in. At 1 mV the trace is six or
        seven flat treads a cycle.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — not applicable.
      </li>
    </ul>

    <h2>What it is not</h2>
    <p>
      {{ QUANTISER_BITS }} bits is <strong>deliberately poor</strong>. A realistic converter, say
      20 bits, would put its own error below the simulator's noise floor. It would draw a flat line,
      which shows nothing. This one is chosen so the default 1 mV–1 V sweep covers everything a
      quantiser does. The tone goes from three codes wide to two thousand wide.
    </p>
    <p>
      The model also has <strong>2<sup>N</sup> + 1 codes instead of 2<sup>N</sup></strong>. The
      steps span ±full scale symmetrically. A real converter's top code is one step short. That is
      one code in four thousand, and it is deliberate. It keeps the transfer curve odd-symmetric. So
      the clipping at the rails adds no second harmonic of its own. The spectrum then shows the
      quantisation alone.
    </p>
  </div>
</template>
