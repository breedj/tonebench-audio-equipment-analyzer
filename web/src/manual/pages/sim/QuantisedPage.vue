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
      A {{ QUANTISER_BITS }}-bit converter with no dither: the signal clipped at
      ±{{ QUANTISER_FULL_SCALE_VOLTS }} V and then rounded to the nearest step of
      <strong>{{ (QUANTISER_STEP_VOLTS * 1e6).toFixed(2) }} µV</strong>. Nothing else — no filter, no
      curve, no memory.
    </p>
    <p>
      <strong>It is the one model here whose distortion gets better as the level rises</strong>, and
      that one sentence is why it is worth having. Quantisation error is bounded by half a step
      whatever the signal is doing, so it is a fixed quantity <em>in volts</em> — and a fixed
      quantity under a rising signal is a ratio that falls exactly as fast as the signal climbs. The
      triode and the clipper get worse with level, the crossover has a hump; this is the straight
      line those are read against.
    </p>

    <h2>Why undithered</h2>
    <p>
      Because with no dither the error is not noise. It is a deterministic function of the signal —
      round the same sample and you get the same answer — so on a coherent tone it lands as
      <strong>harmonics</strong> rather than as a floor, and the fewer the codes the louder they
      are. At the bottom of the default 1 mV–1 V amplitude sweep the tone spans about three steps
      and the spectrum is a comb; at the top it spans two thousand and what is left is close enough
      to white to read as a floor.
    </p>
    <p>
      That is exactly what dither exists to prevent, and this model is what it looks like without
      it. The simulator's own noise is added <em>after</em> the DUT, so it dithers nothing — which
      is why the harmonics survive to be seen rather than being smoothed into a floor the way a real
      converter's input noise would smooth them.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['One step', `${(QUANTISER_STEP_VOLTS * 1e6).toFixed(2)} µV — ${QUANTISER_BITS} bits over ±${QUANTISER_FULL_SCALE_VOLTS} V`],
        ['Half a step', `${halfStepDbv.toFixed(1)} dBV: a tone quieter than this never reaches a code and the output is exactly zero`],
        ['Error', `bounded by half a step at every level, RMS near Δ/√12 = ${((QUANTISER_STEP_VOLTS / Math.sqrt(12)) * 1e6).toFixed(1)} µV`],
        ['THD at 1 mV RMS', `${quiet.thdPercent.toFixed(1)} % (D3 ${quiet.harmonicsPercent[1]!.toFixed(1)} %) — a handful of codes`],
        ['THD at 100 mV RMS', `${loud.thdPercent.toFixed(4)} % — forty times more codes, four hundred times less distortion`],
        ['Full scale', `${QUANTISER_FULL_SCALE_VOLTS} V peak, −3.01 dBV: the same rail the solid-state model clips at, so the two can be compared directly`],
        ['Gain', '0.00 dB at any ordinary level; up to +0.3 dB at the very bottom, where a few codes can make the fundamental larger than it went in'],
        ['Harmonics', 'odd only; D2 reads 0.000 %, because rounding is symmetric about zero'],
      ]"
    />

    <h2>THD vs amplitude</h2>
    <SettingsTable
      :rows="[
        ['Start / End (V)', '0.001 / 0.7 — stopping below the rail, or the top of the sweep is clipping rather than quantising'],
        ['Frequency', '1 kHz'],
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
      The <strong>slope</strong> is the reading: one dB of distortion for every dB of level, falling.
      It is the only curve in this simulator that does that. The <strong>scatter</strong> around it
      is the second reading and is not noise in the measurement — run the same point twice and it
      repeats. It is the error being a function of the signal rather than a random variable: a tone
      whose samples happen to sit near code boundaries rounds differently from one that does not,
      and at a handful of codes that is worth a decibel or two either way.
    </p>
    <p>
      Past 0.707 V RMS the model is clipping as well, and the curve turns up — the same knee the
      <button type="button" class="manual-link" @click="showPage('sim-solid-state')">
        solid-state model
      </button>
      has, at the same rail. Keep the sweep below it to read the quantisation alone.
    </p>

    <h2>Silence below half a step</h2>
    <p>
      A tone smaller than half a step never reaches a code at all, so the output is
      <strong>exactly zero</strong> — not quiet, zero. That is the idle-channel behaviour of every
      undithered converter, and the most direct demonstration of why dither exists: add noise half a
      step tall and the tone reappears, encoded in how often the converter picks one code over the
      other, at the price of a slightly higher but uncorrelated floor.
    </p>
    <p>
      Half a step here is {{ halfStepDbv.toFixed(1) }} dBV. Put a tone at −85 dBV through it with the
      simulator's Noise box off and the
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT screen</button>
      shows nothing whatsoever; turn Noise on and the floor comes back but the tone does not.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — the one it
        is for, and the only falling curve in the set.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — flat, which
        is itself the point: quantisation knows nothing about frequency. Put it beside the
        <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
          saturating transformer
        </button>
        and the
        <button type="button" class="manual-link" @click="showPage('sim-slew-limited')">
          slew limiter
        </button>
        on the same screen for the three shapes that axis can have.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — a 1 mV tone at
        1 kHz draws a comb of odd harmonics standing clear of the floor. Raise the level 20 dB and
        they drop 20 and spread out.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('oscilloscope')">Oscilloscope</a> — the staircase, if
        you drive it quietly enough and zoom in: at 1 mV the trace is six or seven flat treads a
        cycle.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable.</li>
    </ul>

    <h2>What it is not</h2>
    <p>
      {{ QUANTISER_BITS }} bits is <strong>deliberately poor</strong>. A converter good enough to be
      realistic — 20 bits, say — would put its own error below the simulator's noise floor and draw
      a flat line, which demonstrates nothing. This one is chosen so the default 1 mV–1 V sweep
      spans the whole of what a quantiser does, from a tone three codes wide to one two thousand
      wide.
    </p>
    <p>
      It also has <strong>2<sup>N</sup> + 1 codes rather than 2<sup>N</sup></strong>: the steps span
      ±full scale symmetrically, where a real converter's top code is one step short. One code in
      four thousand, and taken on purpose — it keeps the transfer curve odd-symmetric, so the
      clipping at the rails adds no second harmonic of its own and what the spectrum shows is the
      quantisation alone.
    </p>
  </div>
</template>
