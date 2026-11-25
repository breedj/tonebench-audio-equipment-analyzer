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

const at2k = computed(() => harmonicsOfSine(slewLimit(RATE), Math.SQRT2, 2000, RATE, 8, 0.5 * RATE))
const at8k = computed(() => harmonicsOfSine(slewLimit(RATE), Math.SQRT2, 8000, RATE, 8, 0.5 * RATE))
</script>

<template>
  <div>
    <h1>Slew limited (2 kHz at 1 V)</h1>

    <p>
      A stage that cannot follow a fast edge. Its output moves by at most
      <strong>{{ SLEW_RATE_VOLTS_PER_US }} V/µs</strong>, whatever its input does — so what is
      limited is the <strong>slope</strong>, and a sine's steepest slope is <code>2πfA</code>. That
      is the whole of the model, and it is the only one here that depends on the frequency and the
      amplitude <em>together</em>: the triode and the solid-state clipper depend on the level alone,
      the saturating transformer on the frequency alone.
    </p>
    <p>
      Below the point where the slope reaches the budget the stage is <strong>exactly</strong>
      unity — not nearly, as the crossover model is at low level: the clamp simply never binds, and
      the output is the input sample for sample. Above it the sine's steep parts become straight
      ramps, which is the triangle every slew-limited stage draws on an oscilloscope.
    </p>

    <h2>Why it is here</h2>
    <p>
      Because a square wave <em>cannot</em> measure slew rate on this analyzer, and this is the
      model for the measurement that can. The QA403's DAC rolls off near 86 kHz, so the fastest edge
      it can produce rises in about 4 µs against a 5.21 µs sample interval at 192 kS/s — a rate read
      off one of its own edges is the analyzer's, not the amplifier's. The honest measurement is the
      <strong>power bandwidth</strong>: a
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>
      sweep at constant amplitude, where slew limiting shows as distortion taking off from a
      frequency that bounds the rate at <code>2πfA</code>. This model is that curve with a known
      answer behind it.
    </p>
    <p>
      It is also the mirror of the
      <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
        saturating output transformer
      </button>, which is the other model for that screen: one climbs towards the top of the band
      and the other falls away from the bottom, and the rate was chosen so the two leave a
      20 Hz–20 kHz sweep the same 3.3 octaves to work in.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Onset at 1 V peak', `${slewOnsetHz(1).toFixed(0)} Hz — the rate divided by 2πA, and the figure the model is set by`],
        ['Onset at 0 dBV (1.414 V peak)', `${onset0dBV.toFixed(0)} Hz`],
        ['Onset at −12 dBV', `${onsetMinus12.toFixed(0)} Hz: a quarter of the level is four times the frequency`],
        ['Below the onset', 'THD 0.000 %, gain 0.000 dB — exactly, not nearly'],
        ['THD at 2 kHz, 0 dBV', `${at2k.thdPercent.toFixed(1)} % (D3 ${at2k.harmonicsPercent[1]!.toFixed(1)} %), gain ${(20 * Math.log10(at2k.fundamentalPeakV / Math.SQRT2)).toFixed(2)} dB`],
        ['THD at 8 kHz, 0 dBV', `${at8k.thdPercent.toFixed(1)} % (D3 ${at8k.harmonicsPercent[1]!.toFixed(1)} %), gain ${(20 * Math.log10(at8k.fundamentalPeakV / Math.SQRT2)).toFixed(1)} dB`],
        ['Where THD stops climbing', '12.1 % — a triangle’s own figure, which is what the output has become'],
        ['Harmonics', 'odd only; D2 reads 0.000 %, because a symmetric clamp on a symmetric signal stays symmetric'],
      ]"
    />

    <h2>THD vs frequency</h2>
    <SettingsTable
      :rows="[
        ['Start / End (Hz)', '200 / 20000'],
        ['Steps per octave', '5'],
        ['Level mode', 'Generator voltage, 0 dBV — the onset moves with the level, so a quieter sweep pushes it off the top'],
        ['Left / Right', 'Left'],
        ['Averages per point', '4'],
        ['Sample rate', '192 kS/s, so the harmonics of a 16 kHz tone are still in the band'],
        ['Display', 'Units %, THD and D3 checked'],
      ]"
    />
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
      The <strong>wall</strong> is the reading, not the plateau: THD goes from exactly zero to
      several percent inside a third of an octave, and where it does is
      <code>SR / 2πA</code>. Read the frequency off the knee, multiply by <code>2πA</code> with
      <code>A</code> the peak volts you drove, and the answer is the slew rate — here
      {{ SLEW_RATE_VOLTS_PER_US }} V/µs, whichever of the two curves you take it from.
    </p>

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
      Once the stage can no longer keep up anywhere in the cycle the output is a <em>triangle</em>,
      and a triangle has a fixed shape: odd harmonics falling as 1/n², and a THD of 12.1 % whatever
      its size. So the distortion reading levels off. What goes on changing is the
      <strong>level</strong>, because the triangle's height is set by how far the output can travel
      in half a cycle — <code>SR/4f</code> — which falls 6 dB an octave. A stage that is slew
      limited therefore looks like a low-pass filter with a very dirty passband, and that is exactly
      how a power-bandwidth plot reads.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — the one it
        is for. Drive it at 0 dBV; at the default −20 dBV the onset sits near 12 kHz and you see
        only the last part of the wall.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — set the
        frequency to 4 kHz and the sweep crosses the onset on the way up, which is the same
        measurement read along the other axis: the knee is at <code>SR/2πf</code> volts.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — a chirp
        sweeps the whole band at one level, so above the onset it is measuring a triangle. The gain
        trace falls 6 dB an octave and the coherence drops with it; this is the model to point at
        when a response measurement and a THD measurement disagree about where a DUT stops working.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('oscilloscope')">Oscilloscope</a> — the picture. Put a
        4 kHz tone at 0 dBV through it and the trace is a triangle; drop the level 12 dB and it is a
        sine again, with nothing else changed.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable.</li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It is <strong>slow for a real amplifier</strong>, deliberately. A power stage swinging 30 V at
      20 V/µs has its onset above 100 kHz, where nothing in the audio band would show it — and every
      DUT model here is unity gain, so the same story at 1 V needs a rate about thirty times
      smaller. The
      <button type="button" class="manual-link" @click="showPage('sim-solid-state')">
        solid-state clipper
      </button>
      makes the same trade with its ±1 V rail, and for the same reason.
    </p>
    <p>
      And it is a <em>pure</em> slew limit: a real stage that is slewing is also clipping, drawing
      excess current and often latching up, none of which is here. What is here is the one mechanism,
      so the number it produces can be checked.
    </p>
  </div>
</template>
