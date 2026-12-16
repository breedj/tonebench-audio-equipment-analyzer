<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  SLEW_RATE_VOLTS_PER_US,
  harmonicsOfSine,
  slewLimit,
  slewOnsetHz,
  slewThdVsFrequency,
} from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const RATE = 192_000

// Computed at 192 kHz rather than the 48 kHz the memoryless pages use, because this model's
// harmonics reach a long way up: a 16 kHz tone past its onset is most of a triangle, and at 48 kS/s
// its third harmonic is already at Nyquist. The limiter's budget is a rate rather than a sample
// count, so the model itself is the same at either.
const at0dBV = computed(() => slewThdVsFrequency(1, 200, 20_000, 4, RATE))
const atMinus12 = computed(() => slewThdVsFrequency(0.251, 200, 20_000, 4, RATE))

const onset0dBV = computed(() => slewOnsetHz(Math.SQRT2))
const onsetMinus12 = computed(() => slewOnsetHz(0.251 * Math.SQRT2))
const onsetMinus20 = computed(() => slewOnsetHz(0.1 * Math.SQRT2))

const thdSeries = computed<ManualSeries[]>(() => [
  { name: 'THD at 0 dBV', points: at0dBV.value.thd, color: 'gain' },
  { name: 'THD at −12 dBV', points: atMinus12.value.thd, color: 'grey' },
])
const thdMarkers = computed<ManualMarker[]>(() => [
  { x: onset0dBV.value, label: `onset at 0 dBV, ${onset0dBV.value.toFixed(0)} Hz`, color: 'amber' },
  { x: onsetMinus12.value, label: `onset at −12 dBV`, color: 'grey' },
])

// What actually climbs once the stage is fully limited is the LEVEL falling, not the distortion:
// the output is a triangle of amplitude SR/4f, so it loses 6 dB an octave. That is the power
// bandwidth, and it is the half a THD reading alone does not show.
const gainSeries = computed<ManualSeries[]>(() => {
  const points: [number, number][] = []
  for (let i = 0; i <= 28; i++) {
    const f = 200 * Math.pow(2, i / 4)
    const r = harmonicsOfSine(slewLimit(RATE), Math.SQRT2, f, RATE, 8, 0.5 * RATE)
    points.push([f, 20 * Math.log10(r.fundamentalPeakV / Math.SQRT2)])
  }
  return [{ name: 'Gain at 0 dBV', points, color: 'gain' }]
})
</script>

<template>
  <div>
    <h1>Slew limited (2 kHz at 1 V)</h1>

    <p>
      This simulated DUT (device under test, the gear you measure) is a stage that cannot follow a
      fast edge. Its output moves by at most <strong>{{ SLEW_RATE_VOLTS_PER_US }} V/µs</strong>,
      whatever its input does. So the stage limits the <strong>slope</strong>. A sine's steepest
      slope is <code>2πfA</code>, where <code>f</code> is the frequency and <code>A</code> the peak
      voltage. That is the whole model.
    </p>
    <p>
      It is the only model here that depends on the frequency and the amplitude <em>together</em>.
      The triode and the solid-state clipper depend on the level alone. The saturating transformer
      depends on the frequency alone.
    </p>
    <p>
      Below the point where the slope reaches the limit, the stage is <strong>exactly</strong> unity.
      It is not nearly unity, as the crossover model is at low level. The clamp never binds, and the
      output equals the input sample for sample. Above that point, the sine's steep parts become
      straight ramps. That is the triangle every slew-limited stage draws on an oscilloscope.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Slew rate</td>
          <td>The fastest the output can move, in volts per microsecond. Here it is {{ SLEW_RATE_VOLTS_PER_US }} V/µs.</td>
        </tr>
        <tr>
          <td>Onset</td>
          <td>The frequency where the sine's steepest slope reaches the slew rate. Below it nothing changes.</td>
        </tr>
        <tr>
          <td>Power bandwidth</td>
          <td>The highest frequency at which the stage still delivers its full output swing.</td>
        </tr>
        <tr>
          <td>THD</td>
          <td>Total harmonic distortion. It adds up the extra tones at 2, 3, 4 … times the tone you played.</td>
        </tr>
        <tr><td>D3</td><td>The third harmonic, as a percentage of the tone you played.</td></tr>
        <tr>
          <td>Triangle wave</td>
          <td>A wave that rises and falls in straight lines. Its THD is fixed at 12.1 %.</td>
        </tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms. 0 dBV is 1 V rms, or 1.414 V peak.</td></tr>
        <tr>
          <td>Octave</td>
          <td>A doubling of frequency. "6 dB an octave" means the level halves each time.</td>
        </tr>
      </tbody>
    </table>

    <h2>Why it is here</h2>
    <p>
      A square wave <em>cannot</em> measure slew rate on this analyzer. This model is the one for
      the measurement that can. The QA403's DAC rolls off near 86 kHz. So its fastest edge rises in
      about 4 µs, against a 5.21 µs sample interval at 192 kS/s. A rate read off one of its own
      edges is the analyzer's, not the amplifier's.
    </p>
    <p>
      The honest measurement is the <strong>power bandwidth</strong>. Run a
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>
      sweep at constant amplitude. Slew limiting shows as distortion that takes off from a
      frequency which bounds the rate at <code>2πfA</code>. This model gives that curve a known
      answer.
    </p>
    <p>
      It is also the mirror of the
      <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
        saturating output transformer
      </button>,
      the other model for that screen. One climbs towards the top of the band. The other falls away
      from the bottom. The rate was chosen so the two leave a 20 Hz–20 kHz sweep the same 3.3 octaves
      to work in.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Onset at 1 V peak', `${slewOnsetHz(1).toFixed(0)} Hz — the rate divided by 2πA, and the figure the model is set by`],
        ['Onset at 0 dBV (1.414 V peak)', `${onset0dBV.toFixed(0)} Hz (the app first read distortion at 1418 Hz)`],
        ['Onset at −12 dBV', `${onsetMinus12.toFixed(0)} Hz: a quarter of the level is four times the frequency (the app first read distortion at 5672 Hz)`],
        ['Onset at −20 dBV', `${onsetMinus20.toFixed(0)} Hz (the app read 2.75 % at 15.9 kHz and 9.5 % at 20 kHz)`],
        ['Below the onset', 'THD 0.000 %, gain 0.000 dB — exactly, not nearly'],
        ['THD at 2 kHz, 0 dBV', '9.6 % (D3 9.2 %), gain −1.16 dB, as the app read at 1999.5 Hz'],
        ['THD at 4 kHz, 0 dBV', '12.2 % (D3 11.2 %), gain −6.97 dB'],
        ['THD at 8 kHz, 0 dBV', '12.5 % (D3 11.4 %), gain −12.97 dB'],
        ['Where THD stops climbing', 'about 12 % — a triangle’s own figure (12.1 %), which is what the output has become'],
        ['Harmonics', 'odd only; D2 reads 0.000 %, because a symmetric clamp on a symmetric signal stays symmetric'],
      ]"
    />

    <h2>THD vs frequency</h2>
    <p>
      Pick <strong>Slew limited (2 kHz at 1 V)</strong> from the <strong>DUT</strong> list in the
      status bar. Open a THD vs frequency measurement. Set up the <strong>Sweep</strong> item as
      below and press <strong>Run sweep</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Start (Hz) / End (Hz)', '200 / 20000'],
        ['Steps per octave', '5'],
        ['Level mode', 'Generator voltage, 0 dBV — the onset moves with the level, so a quieter sweep pushes it off the top'],
        ['Left / Right', 'Left'],
        ['Averages per point', '4'],
        ['Sample rate', '192 kS/s, so the harmonics of a 16 kHz tone are still in the band'],
        ['Display', 'Units %, THD and D3 checked'],
      ]"
    />
    <p>
      The sweep ran at 192 kS/s with Adaptive resolution on. That setting picks 192 kS/s for a sweep that ends at 20 kHz. This is what the app read at 0 dBV:
    </p>
    <SettingsTable
      :headings="['Tone', 'THD, D3 and gain']"
      :rows="[
        ['1230 Hz and below', 'THD 0.0000 %, gain 0.00 dB at every point'],
        ['1418 Hz', 'THD 0.034 %, D3 0.017 %'],
        ['1617 Hz', 'THD 3.48 %, D3 3.20 %, gain −0.16 dB'],
        ['1852 Hz', 'THD 7.71 %, D3 7.47 %, gain −0.70 dB'],
        ['2133 Hz', 'THD 10.82 %, D3 10.22 %, gain −1.61 dB'],
        ['2461 Hz', 'THD 12.03 %, gain −2.76 dB'],
        ['3703 Hz', 'THD 12.15 %, gain −6.30 dB'],
        ['7547 Hz', 'THD 12.43 %, gain −12.47 dB'],
        ['15141 Hz', 'THD 13.13 %, gain −18.45 dB'],
        ['20016 Hz', 'THD 12.88 %, gain −20.81 dB'],
      ]"
    />
    <p>
      At −12 dBV the same sweep read 0.0001 % up to 4922 Hz. It read 0.072 % at 5672 Hz and 3.86 % at 6516 Hz. It read 8.34 % at 7547 Hz and 12.06 % at 9984 Hz. The wall moved up by a factor of four, as
      the model says.
    </p>
    <ManualChart
      :series="thdSeries"
      :markers="thdMarkers"
      :x-min="180"
      :x-max="25000"
      :y-min="0.001"
      :y-max="30"
      y-log
      x-label="Hz"
      y-label="%"
      :height="260"
      caption="Expected THD against frequency at 0 dBV (black) and at −12 dBV (grey). Nothing at all below the onset, a near-vertical wall at it, then a plateau near 12 % — which is the THD of a triangle, because that is what the output has become. Four times less drive moves the whole wall four times up in frequency."
    />
    <p>
      The <strong>wall</strong> is the reading, not the plateau. THD goes from exactly zero to
      several percent inside a third of an octave. It does so at <code>SR / 2πA</code>. To find the
      slew rate, follow these steps:
    </p>
    <ol>
      <li>Read the frequency at the knee of the curve.</li>
      <li>Multiply it by <code>2πA</code>, where <code>A</code> is the peak volts you drove.</li>
      <li>
        The answer is the slew rate. Here it is {{ SLEW_RATE_VOLTS_PER_US }} V/µs, from either of
        the two curves.
      </li>
    </ol>

    <h2>Why the distortion stops climbing — and what climbs instead</h2>
    <ManualChart
      :series="gainSeries"
      :markers="thdMarkers"
      :x-min="180"
      :x-max="25000"
      :y-min="-24"
      :y-max="2"
      x-label="Hz"
      y-label="dB"
      :height="240"
      caption="Gain against frequency at 0 dBV. Flat to the onset, then 6 dB an octave down — the output is a triangle of amplitude SR/4f, so its fundamental falls as 1/f. This is the power bandwidth, and it is the half a THD reading on its own does not show."
    />
    <p>
      Once the stage cannot keep up anywhere in the cycle, the output is a <em>triangle</em>. A
      triangle has a fixed shape. Its odd harmonics fall as 1/n², and its THD is 12.1 % whatever its
      size. So the distortion reading levels off.
    </p>
    <p>
      What keeps changing is the <strong>level</strong>. The triangle's height is set by how far the
      output can travel in half a cycle. That is <code>SR/4f</code>, and it falls 6 dB an octave. The
      app read −6.30 dB at 3703 Hz and −12.47 dB at 7547 Hz: 6.17 dB for one octave. A slew-limited
      stage therefore looks like a low-pass filter with a very dirty passband. That is exactly how a
      power-bandwidth plot reads.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
        — the one it is for. Drive it at 0 dBV. At the default −20 dBV the onset sits near {{ (onsetMinus20 / 1000).toFixed(0) }} kHz. You then see only the last part of the wall.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>
        — set <strong>Frequency (Hz)</strong> to 4000. The sweep crosses the onset on the way up. It
        is the same measurement read along the other axis. The knee is at <code>SR/2πf</code>
        volts peak.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
        — a chirp sweeps the whole band at one level. So above the onset it measures a triangle. The
        gain trace falls 6 dB an octave, and the coherence drops with it. Point at this model when a
        response measurement and a THD measurement disagree about where a DUT stops working.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>
        — the picture. Put a 4 kHz tone at 0 dBV through it, and the trace is a triangle. Drop the
        level 12 dB, and it is a sine again. Nothing else changes.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — not applicable.
      </li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It is <strong>slow for a real amplifier</strong>, on purpose. A power stage swinging 30 V at
      20 V/µs has its onset above 100 kHz. Nothing in the audio band would show it. Every DUT model
      here is unity gain. So the same story at 1 V needs a rate about thirty times smaller. The
      <button type="button" class="manual-link" @click="showPage('sim-solid-state')">
        solid-state clipper
      </button>
      makes the same trade with its ±1 V rail, for the same reason.
    </p>
    <p>
      It is also a <em>pure</em> slew limit. A real stage that is slewing also clips, draws excess
      current and often latches up. None of that is here. Only the one mechanism is here, so you can
      check the number it produces.
    </p>
  </div>
</template>
