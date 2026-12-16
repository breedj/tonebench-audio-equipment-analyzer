<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { CORE_CORNER_HZ, CORE_FLUX_LIMIT_VOLTS, coreSaturation, coreSaturationThdVsFrequency, harmonicsOfSine } from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11, THD vs frequency at 0 dBV, 20 Hz – 20 kHz: 4.87 % at
// 19 Hz, 2.52 % at 35 Hz, 0.75 % at 61 Hz, 0.184 % at 106 Hz, 0.039 % at 184 Hz, 0.0073 % at
// 320 Hz, nothing measurable above 500 Hz; D2 zero, THD entirely D3. The model below agrees to
// within 10 % of the figure at every point, the difference being the ADC's own soft clip on the
// 1.4 V peaks at the range the sweep chose.
const at0dBV = computed(() => coreSaturationThdVsFrequency(1, 20, 20_000))
const atMinus20 = computed(() => coreSaturationThdVsFrequency(0.1, 20, 20_000))
const at20Hz = computed(() => harmonicsOfSine(coreSaturation(48_000), Math.SQRT2, 20, 48_000, 8, Infinity, 0.25))

const thdSeries = computed<ManualSeries[]>(() => [
  { name: 'THD at 0 dBV', points: at0dBV.value.thd, color: 'gain' },
  { name: 'D3 at 0 dBV', points: at0dBV.value.d3, color: 'right', dashed: true },
  { name: 'THD at −20 dBV', points: atMinus20.value.thd, color: 'grey' },
])
const thdMarkers: ManualMarker[] = [{ x: CORE_CORNER_HZ, label: `core corner ${CORE_CORNER_HZ} Hz`, color: 'amber' }]

// THD against level at 20 Hz: the classic 2 dB per dB of a cubic, since the flux is proportional
// to the drive below the corner. Computed at 48 kHz — the model's flux corner is a frequency, not
// a sample count, so the rate does not enter, and a 20 Hz tone needs a quarter the record there.
const amplitudeSeries = computed<ManualSeries[]>(() => {
  const points: [number, number][] = []
  for (let i = 0; i <= 20; i++) {
    const vrms = 0.01 * Math.pow(10, (2 * i) / 20)
    points.push([vrms, harmonicsOfSine(coreSaturation(48_000), vrms * Math.SQRT2, 20, 48_000, 8, Infinity, 0.25).thdPercent])
  }
  return [{ name: 'THD at 20 Hz', points, color: 'gain' }]
})
</script>

<template>
  <div>
    <h1>Output transformer (saturating)</h1>

    <p>
      This is a simulated output transformer whose core saturates. Use it for a THD-vs-<em>frequency</em>
      sweep. Its linear response is flat. What it limits is the <strong>flux</strong>, which is the signal
      added up over time.
    </p>
    <p>
      The model works in three steps:
    </p>
    <ol>
      <li>It passes the signal through a one-pole low-pass at <strong>{{ CORE_CORNER_HZ }} Hz</strong>. That is the flux.</li>
      <li>It lets the core pass only <code>Φ·tanh(flux/Φ)</code> of it. Here Φ = {{ CORE_FLUX_LIMIT_VOLTS }} V.</li>
      <li>It sends that on as the output.</li>
    </ol>
    <p>
      Below the corner, the flux follows the signal. A loud tone drives the core into its curve. Above
      the corner, the flux falls 6 dB per octave. The cubic distortion that comes from it falls three
      times as fast: <strong>18 dB per octave</strong>.
    </p>
    <p>
      So third-harmonic distortion climbs steeply towards the bottom of the band. It is absent above a
      couple of hundred hertz.
    </p>
    <p>
      Every transformer-coupled amplifier draws this curve in real life. The
      <button type="button" class="manual-link" @click="showPage('sim-tube-amp')">Tube amp</button>
      model deliberately has no saturation. Its THD curve is nothing at all. With the simulator's
      Harmonics box ticked, it is the generator's flat 0.51 %, bent by the response. This model is the
      missing half of a real output stage.
    </p>
    <p>
      Like the other three nonlinear models, it switches the generator's harmonic stack off, whatever
      that box says. So what you measure is its own.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. Here it is a transformer the simulator makes up.</td></tr>
        <tr><td>Core saturation</td><td>The iron core cannot hold more magnetic flux. The output then bends away from the input.</td></tr>
        <tr>
          <td>Flux</td>
          <td>The magnetic field in the core. It is the signal added up over time, so it grows when the frequency falls.</td>
        </tr>
        <tr><td>Corner</td><td>The frequency where the flux stops following the signal. Here it is 30 Hz.</td></tr>
        <tr><td>Octave</td><td>A doubling of frequency.</td></tr>
        <tr><td>Odd harmonics</td><td>Harmonics at 3, 5, 7 … times the fundamental. A symmetric curve makes only these.</td></tr>
        <tr><td>THD</td><td>Total harmonic distortion. The harmonics added together, as a percentage of the fundamental.</td></tr>
        <tr><td>dBc</td><td>A level in decibels against the fundamental.</td></tr>
        <tr><td>Volt-seconds</td><td>The drive level divided by frequency. It is what saturates a core.</td></tr>
        <tr><td>Chirp start</td><td>The frequency where a frequency response sweep begins.</td></tr>
      </tbody>
    </table>

    <h2>Choose this DUT</h2>
    <ol>
      <li>Select the simulator as the analyzer. The simulator controls then appear in the status bar.</li>
      <li>Open the <strong>DUT</strong> list in the status bar.</li>
      <li>Pick <strong>Output transformer (saturating)</strong> from the group <em>Distorting — for THD and IMD</em>.</li>
    </ol>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['THD at 20 Hz, 0 dBV', `${at20Hz.thdPercent.toFixed(1)} %. It is almost entirely D3 (${at20Hz.harmonicsPercent[1]!.toFixed(1)} %), with D5 at ${at20Hz.harmonicsPercent[3]!.toFixed(2)} %. The app reads 4.87 % at 19 Hz.`],
        ['Slope', '18 dB per octave, falling: about 2.5 % at 35 Hz, 0.75 % at 60 Hz, 0.18 % at 105 Hz, 0.04 % at 185 Hz'],
        ['Above 500 Hz', 'Below 0.001 %. The sweep cannot measure it.'],
        ['Level dependence', 'As A². Twenty dB less drive gives 40 dB less D3. At −20 dBV the whole curve sits under 0.05 %.'],
        ['Gain', '0.00 dB. The small-signal response is flat. Even at 20 Hz and 0 dBV the fundamental loses only 0.2 dB.'],
        ['Harmonics', 'Odd only. D2 reads 0.000 %, because the tanh is symmetric.'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li><a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — the one it is for.</li>
      <li><a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — set the frequency to 20 Hz and it climbs 2 dB per dB. Leave it at 1 kHz and there is nothing to see. That is the point.</li>
      <li><a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — a 1 kHz tone is clean. A 20 Hz tone at 0 dBV carries D3 at −27 dBc and D5 at −45.</li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — flat.
        But on this model the <em>Start (Hz)</em> setting earns its place. The bottom of a sweep started
        at 2 Hz drives the core ten times harder than the band you read. The packets the distortion
        leaves in the deconvolution ripple the response above it. Raise the start to 8 Hz and watch the
        ripple go. That is the reason the control exists.
      </li>
      <li><a href="#" @click.prevent="showPage('impulse-response')">Impulse response</a> — the <em>Harmonics</em> view draws D3 rising towards the bottom of the band. It reads it out of the same sweep.</li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable. Use an impedance fixture DUT for that screen.</li>
    </ul>

    <h2>THD vs frequency</h2>
    <p>
      Open a THD vs frequency measurement. Set the Sweep item as below. Set the Display item to Units %,
      with THD and D3 ticked. Then press <strong>Run sweep</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Start / End (Hz)', '20 / 20000'],
        ['Steps per octave', '5'],
        ['Level mode', 'Generator voltage, 0 dBV. At the default −20 dBV the curve is under 0.05 % everywhere.'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
        ['Adaptive resolution', 'On'],
        ['Measure noise floor first', 'On'],
        ['Display', 'Units %, with THD and D3 ticked'],
      ]"
    />
    <ManualChart
      :series="thdSeries"
      :markers="thdMarkers"
      :x-min="15"
      :x-max="25000"
      :y-min="0.0001"
      :y-max="10"
      y-log
      x-label="Hz"
      y-label="%"
      :height="260"
      caption="Expected THD against frequency at 0 dBV (black; D3 dashed underneath, indistinguishable) and at −20 dBV (grey): 18 dB per octave down from the bottom of the band, gone by 500 Hz. Below 300 Hz the −20 dBV curve is the same shape 40 dB lower; above it both are noise."
    />
    <p>
      Check the slope. It is 18 dB per octave, so THD falls by eight for every doubling of frequency. It
      reads 4.7 % at 20 Hz, 0.75 % at 60 Hz and 0.04 % at 185 Hz. From 20 to 60 Hz the frequency rises by a factor
      of three. The distortion falls by 27, since 3³ = 27.
    </p>
    <p>
      That is exactly three times the 6 dB per octave the flux falls at. The distortion is cubic
      in the flux. Above 500 Hz the trace is the simulated noise floor. The D3 of a 1 kHz tone is below
      one part in a million.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Sweep this model at 0 dBV, not at a polite −20 dBV. A transformer's saturation depends on
        volt-seconds. A sweep at −20 dBV shows a clean transformer that is not. The same core at full
        drive is at 5 %.</strong>
      </p>
    </div>
    <p>A real measurement is made at the amplifier's rated output for exactly this reason.</p>

    <h2>THD vs amplitude, at 20 Hz</h2>
    <p>Open a THD vs amplitude measurement and use these settings.</p>
    <SettingsTable
      :rows="[
        ['Frequency (Hz)', '20'],
        ['Start / End (V)', '0.01 / 1'],
        ['Steps per octave', '5'],
        ['Averages per point', '4'],
      ]"
    />
    <ManualChart
      :series="amplitudeSeries"
      :x-min="0.008"
      :x-max="1.25"
      :y-min="0.0001"
      :y-max="10"
      y-log
      x-label="V"
      y-label="%"
      :height="220"
      caption="Expected THD against level at 20 Hz: a straight line rising 2 dB per dB — the cubic — bending over only as the tanh reaches its limit near the top."
    />
    <p>
      At 1 kHz the same sweep is a flat line at nothing. That contrast is the whole diagnosis of core
      saturation on a real amplifier. The distortion depends on level <em>and</em> on frequency together.
      It disappears entirely above the bass.
    </p>
    <p>
      The sweep's fixed 192 kHz / 131072-point record puts 20 Hz at bin 14. That is comfortably clear of
      the fundamental's own skirts, so D3 at 60 Hz is read cleanly.
    </p>
  </div>
</template>
