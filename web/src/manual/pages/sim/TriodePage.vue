<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { TRIODE_K2, TRIODE_K3, TRIODE_RAIL_VOLTS, harmonicsOfSine, thdVsAmplitude, triode } from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11, THD vs amplitude at 1 kHz, 1 mV – 1 V: 0.0115 % at
// 16 mV, 0.173 % at 256 mV, 0.716 % at 1 V (D2 0.709, D3 0.100); THD vs frequency at 0 dBV a
// flat 0.716 % from 19 Hz to 17 kHz. The polynomial predicts 0.734 % at 1.02 V; the app's points
// sit 2 % below it throughout, which is the ADC's soft input saturation easing the peaks.
const curves = computed(() => thdVsAmplitude(triode, 0.001, 1))
const at1V = computed(() => harmonicsOfSine(triode, Math.SQRT2, 1000, 192_000))

const thdSeries = computed<ManualSeries[]>(() => [
  { name: 'THD', points: curves.value.thd, color: 'gain' },
  { name: 'D2', points: curves.value.d2, color: 'left' },
  { name: 'D3', points: curves.value.d3, color: 'right' },
  { name: 'k2·A/2 (paper)', points: [[0.001, 100 * (TRIODE_K2 * 0.001 * Math.SQRT2) / 2], [1, 100 * (TRIODE_K2 * Math.SQRT2) / 2]], color: 'grey', dashed: true },
])

// The transfer curve itself, ±1.5 V, against a straight line.
const transferSeries = computed<ManualSeries[]>(() => {
  const points: [number, number][] = []
  for (let i = 0; i <= 200; i++) {
    const x = -1.5 + (3 * i) / 200
    points.push([x, triode(x) - x])
  }
  return [{ name: 'Output minus input (V)', points, color: 'left' }]
})
</script>

<template>
  <div>
    <h1>SE triode</h1>

    <p>
      This is a simulated single-ended triode stage. It is flat, with a soft, asymmetric transfer curve
      <code>y = v + k₂v² − k₃v³</code>. Here k₂ = {{ TRIODE_K2 }} and k₃ = {{ TRIODE_K3 }}. The curve
      acts on the input, limited at ±{{ TRIODE_RAIL_VOLTS }} V. Use it to draw a straight line on a
      THD-vs-amplitude sweep.
    </p>
    <p>
      The square term is the triode. An asymmetric curve makes <strong>second</strong> harmonic, and its
      size grows in proportion to the drive. The small cubic term is the compression every real stage
      has. The rail is where the stage runs out of swing.
    </p>
    <p>
      This is the first model whose distortion depends on level. So it is the first that gives a
      THD-vs-amplitude sweep anything to draw. Every linear model reads 0.000 %. With the simulator's
      Harmonics box ticked, they read the generator's fixed 0.51 % at every level.
    </p>
    <p>
      Selecting this model (or any of the three that follow) switches that stack <em>off</em>, whatever
      the box says. The left channel then carries only what the model does. The right channel is a clean
      generator tap, as on a real bench.
    </p>
    <p>
      The answer is also on paper. For a polynomial, <strong>H2/H1 = k₂A/2</strong> and
      <strong>H3/H1 = k₃A²/4</strong>, with A the peak drive. So H2 is 0.5 % at 1 V peak. It climbs
      exactly 1 dB per dB of level.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. Here it is a stage the simulator makes up.</td></tr>
        <tr><td>Single-ended</td><td>One valve carries the whole waveform. It makes mostly even harmonics.</td></tr>
        <tr><td>Transfer curve</td><td>A graph of output against input. A straight line means no distortion.</td></tr>
        <tr>
          <td>Harmonic (H2, H3)</td>
          <td>A tone at 2, 3 … times the fundamental. D2 and D3 are the same things as a percentage.</td>
        </tr>
        <tr><td>THD</td><td>Total harmonic distortion. The harmonics added together, as a percentage of the fundamental.</td></tr>
        <tr><td>Peak (A)</td><td>The highest voltage of the waveform. A sine's peak is 1.41 times its rms.</td></tr>
        <tr><td>Rail</td><td>The voltage where the stage runs out of swing and clips.</td></tr>
        <tr><td>Noise floor</td><td>The faint hiss of the simulated analyzer. Distortion below it cannot be measured.</td></tr>
        <tr><td>Harmonic stack</td><td>The fixed 0.51 % of harmonics the simulator adds to its generator, when Harmonics is ticked.</td></tr>
      </tbody>
    </table>

    <h2>Choose this DUT</h2>
    <ol>
      <li>Select the simulator as the analyzer. The simulator controls then appear in the status bar.</li>
      <li>Open the <strong>DUT</strong> list in the status bar.</li>
      <li>Pick <strong>SE triode</strong> from the group <em>Distorting — for THD and IMD</em>.</li>
    </ol>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Gain', '0.00 dB at any ordinary level. The curve has unit slope through the origin.'],
        ['THD at 1 V rms (1.41 V peak)', `${at1V.thdPercent.toFixed(3)} %. D2 is ${at1V.harmonicsPercent[0]!.toFixed(3)} % and D3 is ${at1V.harmonicsPercent[1]!.toFixed(3)} %. The app reads 0.716 %.`],
        ['THD at 100 mV rms', `${harmonicsOfSine(triode, 0.1 * Math.SQRT2, 1000, 192_000).thdPercent.toFixed(4)} %. A tenth of the level gives a tenth of the distortion.`],
        ['Slope', 'D2 rises 1 dB per dB of drive (20 dB per decade). D3 rises 2 dB per dB.'],
        ['Frequency', 'The same at every frequency. The curve has no memory.'],
        ['Right channel', '0.000 %. The stack is off, and the generator is clean.'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li><a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — the one it is for: a straight line.</li>
      <li><a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — flat at whatever level you choose. The level sets it, not the frequency.</li>
      <li><a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — a clean spectrum with H2 on top. It tracks the amplitude field as you type.</li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> and
        <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a> — a flat line.
        But the sweep's distortion packets now exist. The impulse screen's <em>Harmonics</em> view draws
        this model's D2 and D3. The sweep gate on the impulse screen now has something to remove.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable. Use an impedance fixture DUT for that screen.</li>
    </ul>

    <h2>THD vs amplitude</h2>
    <p>
      Open a THD vs amplitude measurement. Set the Sweep item as below. Set the X axis in the Voltage
      item. Set the Display item as below. Then press <strong>Run sweep</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Frequency (Hz)', '1000'],
        ['Start / End (V)', '0.001 / 1'],
        ['Steps per octave', '5'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
        ['Measure noise floor first', 'On'],
        ['Display', 'Units %, with THD, D2 and D3 ticked'],
      ]"
    />
    <ManualChart
      :series="thdSeries"
      :x-min="0.0008"
      :x-max="1.25"
      :y-min="0.0001"
      :y-max="10"
      y-log
      x-label="V"
      y-label="%"
      :height="260"
      caption="Expected THD against level: THD and D2 on one straight line rising 1 dB per dB, D3 two decades below rising twice as fast. The dashed grey is k₂A/2 on paper; the model sits on it."
    />
    <p>
      The straight line is the single-ended signature. A THD-vs-power plot of a real triode stage looks
      like this until the stage runs out of swing.
    </p>
    <p>The measured points leave the line in two places. Both are the analyzer's doing, not the model's.</p>
    <ul>
      <li>
        <strong>At the bottom, below about 5 mV.</strong> The measured THD flattens at 0.02 % and then
        falls more slowly. The harmonics have met the simulated noise floor. The
        <strong>Measure noise floor first</strong> pass draws that floor as a separate trace, so you can
        see it happen.
      </li>
      <li>
        <strong>Across the top decade.</strong> The points sit about 2 % under the model. The simulated
        ADC's soft input saturation eases the peaks of a 1.4 V-peak signal on the range the sweep
        selected.
      </li>
    </ul>
    <p>On the right channel, if you show it, THD reads 0.000 %. The generator is clean once the stack is off.</p>

    <h2>The transfer curve</h2>
    <ManualChart
      :series="transferSeries"
      :x-log="false"
      :x-min="-1.5"
      :x-max="1.5"
      :y-min="-0.03"
      :y-max="0.03"
      x-label="input (V)"
      y-label="output − input (V)"
      :height="200"
      caption="What the stage adds to the signal, against the signal: a parabola (k₂v²) with a small cubic tilt. Asymmetric about zero — larger for positive swings than negative — which is what makes even harmonics."
    />
    <p>
      On the FFT screen, the Oscilloscope tab of the results drawer shows this as a sine. Its positive
      half is very slightly taller than its negative half. Switch the tab on in the <strong>View ▾</strong>
      menu if you do not see it.
    </p>
    <p>
      You will not see the difference by eye at any level the sweep uses. That is usual with 0.5 %
      distortion. It is why you read distortion on the spectrum, not on the waveform.
    </p>

    <h2>THD vs frequency</h2>
    <p>Open a THD vs frequency measurement and use these settings.</p>
    <SettingsTable
      :rows="[
        ['Start / End (Hz)', '20 / 20000'],
        ['Steps per octave', '5'],
        ['Level mode', 'Generator voltage, 0 dBV'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
        ['Adaptive resolution', 'On'],
      ]"
    />
    <p>
      Expect a flat line at <strong>0.716 %</strong> from 20 Hz to 20 kHz. The app measured that figure
      at every one of its 50 points. D2 is 0.709 % and D3 is 0.100 %.
    </p>
    <p>
      The curve has no memory, so frequency cannot enter into it. Only the level does. At −20 dBV the
      same sweep reads a flat 0.072 %.
    </p>
    <p>
      Frequency changes only which harmonics fit below the top of the analysed band. The third harmonic
      of a tone near 31 kHz sits at 94 kHz, and it leaves the plot. D2 at 47 kHz belongs to a tone near
      23.5 kHz. This 20 kHz sweep never reaches it.
    </p>
  </div>
</template>
