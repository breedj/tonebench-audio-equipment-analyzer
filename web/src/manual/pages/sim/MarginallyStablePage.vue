<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { burstDecaySlice, impulseCurve, magnitudeCurve, phaseCurve } from '../../sim/curves'
import { DB_PER_PERIOD_NUMERATOR, MARGINAL_GAIN_DB, MARGINAL_Q, marginallyStable } from '../../sim/models'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// Measured through the app on 2026-09-11 (24 kHz span, 1/24-octave smoothing): a flat-topped bump
// of +2.2 dB from 990 to 1010 Hz where the model has a +12 dB peak 2 Hz wide — the smoothing's
// 29 Hz band averaging 12 dB over 2 Hz — and 0.00 dB everywhere else.
const dut = marginallyStable(48_000)
// A peaking section's poles sit at Q·A, with A = 10^(gain/40): the ring decays at that Q, not at
// the nominal one.
const poleQ = MARGINAL_Q * Math.pow(10, MARGINAL_GAIN_DB / 40)
const dbPerPeriod = DB_PER_PERIOD_NUMERATOR / poleQ
const ringTimeConstantMs = (poleQ / Math.PI) // periods of 1 kHz to fall 8.7 dB, i.e. milliseconds

const zoomSeries = computed<ManualSeries[]>(() => [
  { name: 'Gain, no smoothing (dB)', points: magnitudeCurve(dut, 980, 1020, 800), color: 'gain' },
  { name: 'Gain, 1/24 octave', points: magnitudeCurve(dut, 980, 1020, 200, 24), color: 'grey', dashed: true },
  { name: 'Phase (°)', points: phaseCurve(dut, 980, 1020, 800), color: 'phase', axis: 'y2' },
])
const impulseSeries = computed<ManualSeries[]>(() => [{ name: 'Impulse (relative to peak)', points: impulseCurve(dut, 2, 60), color: 'left' }])
const burstSeries = computed<ManualSeries[]>(() => [
  { name: '1 kHz', points: burstDecaySlice(dut, 1000, 30), color: 'left' },
  { name: '900 Hz', points: burstDecaySlice(dut, 900, 30), color: 'grey', dashed: true },
])
</script>

<template>
  <div>
    <h1>Marginally stable</h1>

    <p>
      Marginally stable is an amplifier whose feedback loop has almost run out of phase margin. That
      is the safety gap before it would oscillate. It is flat everywhere, with one resonance at
      <strong>1 kHz</strong>. The resonance is so sharp that it rings for a third of a second after
      any excitation. It has Q {{ MARGINAL_Q }}, +{{ MARGINAL_GAIN_DB }} dB, and is about 2 Hz wide.
    </p>
    <p>
      Nothing about it is unstable. Every pole is inside the unit circle. Its output is a response to
      its input, like any other DUT's. It is the picture of <em>nearly</em>.
    </p>

    <h2>What it is for</h2>
    <p>
      It shows that a magnitude plot and a decay plot answer different questions.
    </p>
    <ul>
      <li>
        <strong>On a Bode plot</strong> (gain against frequency), this is a narrow peak like any
        other. Through the default smoothing it is not even that.
      </li>
      <li>
        <strong>On a burst decay</strong>, it is unmistakable. A resonance at pole Q
        {{ poleQ.toFixed(0) }} loses {{ dbPerPeriod.toFixed(3) }} dB per period. Over thirty periods,
        the ridge falls under a decibel. It refuses to die.
      </li>
    </ul>
    <p>That is the argument for having decay charts at all.</p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Resonance</td><td>A peak in the response where something stores and returns energy.</td></tr>
        <tr><td>Q</td><td>How sharp a resonance is. A high Q is narrow and rings long.</td></tr>
        <tr>
          <td>Pole</td>
          <td>
            A number that fixes how a filter rings. A peaking section's poles sit at a higher Q than
            its label. Here that is Q {{ poleQ.toFixed(0) }}.
          </td>
        </tr>
        <tr><td>Phase margin</td><td>How far a feedback loop is from oscillating. A small margin means a ring.</td></tr>
        <tr>
          <td>Burst decay</td>
          <td>A decay surface counted in periods of each frequency, not in milliseconds.</td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>Averages the trace over a fraction of an octave. A narrow peak can vanish in it.</td>
        </tr>
        <tr>
          <td>Resolution (Hz)</td>
          <td>The width of one FFT bin. A smaller number is a finer picture and a longer record.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>A score from 0 to 1 for how well the output follows the input. 1.000 is perfect.</td>
        </tr>
      </tbody>
    </table>

    <h2>Set it up</h2>
    <ol>
      <li>Choose <strong>Simulator</strong> in the <strong>Analyzer</strong> dropdown in the status bar.</li>
      <li>Choose <strong>Marginally stable</strong> in the <strong>DUT</strong> dropdown, in the group <strong>Linear — response, no distortion</strong>.</li>
      <li>Leave <strong>Noise</strong> ticked. Leave <strong>Hum</strong> unticked.</li>
    </ol>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Peak', `+${MARGINAL_GAIN_DB} dB at 1000 Hz, 2 Hz wide, with Smoothing None; +2.2 dB flat-topped over 990 – 1010 Hz through 1/24 octave`],
        ['Everywhere else', '0.00 dB, 0°'],
        ['Phase', 'a full 180° turn inside 2 Hz — invisible at any ordinary resolution'],
        ['Ring', `a 1 kHz tail with a time constant of about ${ringTimeConstantMs.toFixed(0)} ms; still audible at −60 dB a third of a second in`],
        ['Burst decay', `${dbPerPeriod.toFixed(3)} dB per period at 1 kHz: under 1 dB over the last twenty periods, after a 26 dB step in the first five`],
        ['THD', '0.000 % with Harmonics unticked. With Harmonics ticked (the default): the generator’s 0.51 %. At 500 Hz the second harmonic sits on the peak and D2 reads 12 dB high.'],
      ]"
    />

    <h2>What to measure with it</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('impulse-response')">Impulse response</a> — the burst
        decay is the one that tells the truth about it.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — the
        peak, and how completely smoothing can hide it.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('stepped-response')">Stepped sine response</a> — five
        points per octave step straight over a 2 Hz peak. Even 48 per octave still miss it half the
        time.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — a 1 kHz tone comes
        back +12 dB. Move it to 1010 Hz and it comes back at 0 dB.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — zero. With
        Harmonics ticked, it is flat at 0.51 %. There is a spike at 500 Hz (H2 on the peak) and a
        dip at 1 kHz.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable.</li>
    </ul>

    <h2>Frequency response</h2>
    <SettingsTable
      :rows="[
        ['Set generator by', 'DUT output voltage, 0 dBV'],
        ['Signal', 'Sweep (chirp)'],
        ['Frequency span (Hz)', '24000'],
        ['Resolution (Hz)', '0.37 — see below'],
        ['Right channel is reference', 'On'],
        ['Smoothing', 'None'],
        ['Averages', '1'],
        ['Display', 'Frequency range 980 – 1020 Hz, or zoom in with a drag'],
      ]"
    />
    <ol>
      <li>Choose the settings above.</li>
      <li>Press <strong>Single</strong> in the measurement bar.</li>
      <li>Set the frequency window to 980 – 1020 Hz, or drag a zoom box around 1 kHz.</li>
    </ol>
    <ManualChart
      :series="zoomSeries"
      :x-log="false"
      :x-min="980"
      :x-max="1020"
      :y-min="-2"
      :y-max="14"
      :y2-min="-180"
      :y2-max="180"
      :y2-step="90"
      x-label="Hz"
      y-label="Gain (dB)"
      y2-label="Phase (°)"
      :height="260"
      caption="Expected response between 980 and 1020 Hz: a +12 dB peak 2 Hz wide with the phase turning through 180° inside it, and (dashed) what the default 1/24-octave smoothing makes of it — a +2.2 dB plateau 20 Hz wide."
    />
    <p>Two settings decide whether this peak is measured at all:</p>
    <ul>
      <li>
        <strong>Resolution.</strong> At the default 1.46 Hz per bin, the 2 Hz peak is one bin. At
        0.37 Hz it gets five bins. The record then grows to 2.7 s.
      </li>
      <li>
        <strong>Smoothing.</strong> A 1/24-octave band is 29 Hz at 1 kHz. A power average of 12 dB
        over 2 Hz, spread across 29 Hz, is +2.2 dB. The app measured exactly that.
      </li>
    </ul>
    <p>
      The record also has to be long enough for the ring to finish inside it. Otherwise the sweep's
      own gate truncates the tail and broadens the peak. The ring's time constant is
      {{ ringTimeConstantMs.toFixed(0) }} ms. So a 0.68 s record is comfortable and a 0.34 s one is
      not.
    </p>
    <p>
      Coherence stays at 1.000 throughout. This is a linear, deterministic DUT, however alarming its
      ring looks.
    </p>

    <h2>Impulse response</h2>
    <SettingsTable
      :rows="[
        ['Set generator by', 'DUT output voltage, 0 dBV'],
        ['Signal', 'Sweep (chirp). New impulse measurements start on Pink PN, which has no harmonic curves.'],
        ['Frequency span (Hz)', '24000'],
        ['Resolution (Hz)', '0.37'],
        ['Divide by', 'None (the generated sweep)'],
        ['Gate: Before (ms) / After (ms)', '2 / 300 — the ring lasts that long'],
        ['Burst decay', 'Time-frequency resolution 1/3 octave (older projects call it Prefer frequency), Max periods 30, Points per period 8'],
      ]"
    />
    <ol>
      <li>Choose the settings above. The decay settings are in the <strong>Decay</strong> item of the icon rail.</li>
      <li>Press <strong>Single</strong>.</li>
      <li>Pick <strong>Impulse response</strong>, then <strong>Burst decay</strong>, in the chart card's toolbar.</li>
    </ol>
    <ManualChart
      :series="impulseSeries"
      :x-log="false"
      :x-min="-2"
      :x-max="60"
      :y-min="-0.4"
      :y-max="1.05"
      x-label="ms"
      y-label="relative to peak"
      :height="220"
      caption="Expected impulse response, first 60 ms: the direct spike, then a 1 kHz ring that has lost only 2 dB by the end of the chart. In the volts view it looks like a small tail; switch to Normalised (dB) and it is a straight line falling 0.027 dB per cycle for hundreds of cycles."
    />
    <p>
      In the volts view the ring looks like a small tail. Press the <strong>Normalised (dB re peak)</strong>
      chip in the chart card's legend row, or tick it in the <strong>View</strong> menu. The tail
      becomes a straight line.
    </p>
    <ManualChart
      :series="burstSeries"
      :x-log="false"
      :x-min="0"
      :x-max="30"
      :y-min="-60"
      :y-max="2"
      x-label="periods"
      y-label="dB"
      :height="220"
      caption="Expected burst decay at 1 kHz (blue): a 26 dB step as the wavelet leaves the broadband spike behind, then a shelf that falls under a decibel across the remaining periods. 900 Hz (dashed), where nothing rings, drops straight into the floor."
    />
    <p>The shelf is the point. Here is why it looks like this:</p>
    <ul>
      <li>The spike at t = 0 is broadband and large. The ring is narrowband and, at any one instant, small.</li>
      <li>
        The wavelet reads a big number while it overlaps the spike. It reads a much smaller one
        afterwards. The step between them is the ratio of the two.
      </li>
      <li>
        After that, the ring decays at its pole Q of {{ poleQ.toFixed(0) }}. A +12 dB peaking section
        at Q 500 has its poles at twice the nominal Q. That is {{ dbPerPeriod.toFixed(3) }} dB per
        period. Over the last twenty periods of the chart, that is {{ (20 * dbPerPeriod).toFixed(2) }} dB.
      </li>
      <li>
        On the screen's waterfall, you see a ridge at 1 kHz that runs flat to the back of the
        surface. Every other frequency has long since dropped into the floor.
      </li>
    </ul>
    <p>
      Compare the
      <button type="button" class="manual-link" @click="showPage('sim-bandpass')">Bandpass</button>.
      It falls 1.36 dB per period and is gone by thirty. The two models differ by a factor of
      twenty-five in Q. They look nothing alike here. They look nearly identical on a smoothed Bode
      plot.
    </p>
  </div>
</template>
