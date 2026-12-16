<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  SAMPLE_HOLD_RATE_HZ,
  sampleHoldFactorAt,
  sampleHoldFundamentalGain,
  sampleHoldResponse,
  sampleHoldSpectrum,
} from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const RATE = 48_000
const FACTOR = sampleHoldFactorAt(RATE)
const NYQUIST = SAMPLE_HOLD_RATE_HZ / 2

const response = computed(() => sampleHoldResponse(20, NYQUIST, 12, RATE))
const loose = computed(() => sampleHoldSpectrum(1000, RATE))
const locked = computed(() => sampleHoldSpectrum(1200, RATE))

const responseSeries = computed<ManualSeries[]>(() => [
  { name: 'Fundamental', points: response.value.gainDb, color: 'gain' },
])
const nonToneSeries = computed<ManualSeries[]>(() => [
  { name: 'Not the tone', points: response.value.nonTonePercent, color: 'gain' },
])
const nyquistMarker: ManualMarker[] = [
  { x: NYQUIST, label: `the hold’s Nyquist, ${NYQUIST / 1000} kHz`, color: 'amber' },
]

const looseSeries = computed<ManualSeries[]>(() => [
  { name: 'The tone', points: loose.value.tone, color: 'gain', kind: 'stem' },
  { name: 'Its images', points: loose.value.images, color: 'amber', kind: 'stem' },
])
const lockedSeries = computed<ManualSeries[]>(() => [
  { name: 'The tone', points: locked.value.tone, color: 'gain', kind: 'stem' },
  { name: 'Its images', points: locked.value.images, color: 'amber', kind: 'stem' },
])

const gainAt = (hz: number) =>
  20 * Math.log10(sampleHoldFundamentalGain(hz, RATE, FACTOR))
const nonToneAt = (hz: number) => {
  const d = sampleHoldFundamentalGain(hz, RATE, FACTOR)
  return (100 * Math.sqrt(Math.max(0, 1 - d * d))) / d
}
</script>

<template>
  <div>
    <h1>Sample and hold ({{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz)</h1>

    <p>
      This simulated DUT (device under test, the gear you measure) holds every sample for
      {{ FACTOR }} of them. It has no anti-alias filter on either side. Think of a deliberately bad
      digital link, or a track-and-hold in front of a converter. At 48 kS/s it is a
      {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz resampling. At 96 and 192 kS/s it holds for 10 and 20 samples. It is the same stage on any bench.
    </p>
    <p>
      <strong
        >It is the only model here that is not a nonlinearity. It is also the only one that makes
        frequencies that are not harmonics.</strong
      >
      It is perfectly <em>linear</em>. Double the input and the output doubles to the last bit.
      There is no curve in it anywhere. Yet it has no frequency response at all. It is linear <em>time-varying</em>: its behaviour depends on where in the hold cycle a sample falls.
      Holding each sample folds every image of the signal back into the band. A 1 kHz tone comes back
      with company at 8.6 and 10.6 kHz. Those are not multiples of anything.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Hold</td>
          <td>The stage keeps one sample's value and repeats it, instead of passing each new sample.</td>
        </tr>
        <tr>
          <td>Hold rate</td>
          <td>How often a new value is taken. Here it is {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz.</td>
        </tr>
        <tr>
          <td>Image</td>
          <td>
            A copy of the tone at another frequency. Holding a sample makes copies at
            <code>k × 9.6 kHz ± f</code>, where <code>f</code> is the tone.
          </td>
        </tr>
        <tr>
          <td>Harmonic</td>
          <td>A tone at exactly 2, 3, 4 … times the tone you played.</td>
        </tr>
        <tr>
          <td>THD</td>
          <td>
            Total harmonic distortion. It counts only the harmonics. Images that are not harmonics
            do not count.
          </td>
        </tr>
        <tr>
          <td>THD+N</td>
          <td>
            Total harmonic distortion plus noise. It counts everything in the measurement band
            except the tone.
          </td>
        </tr>
        <tr>
          <td>Linear</td>
          <td>Twice the input gives exactly twice the output. Nothing is bent or clipped.</td>
        </tr>
        <tr>
          <td>RMS</td>
          <td>Root mean square. The steady voltage that carries the same power as the signal.</td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. Here, "the hold's Nyquist" is half the hold rate: {{ NYQUIST / 1000 }} kHz.</td>
        </tr>
        <tr>
          <td>Coherent</td>
          <td>A tone that fits a whole number of cycles in the FFT record. It lands on one bin.</td>
        </tr>
      </tbody>
    </table>

    <h2>THD and THD+N disagree completely, and that is the measurement</h2>
    <p>
      Use this model when somebody asks what the difference between those two readings is. At
      1 kHz, the harmonic bins hold <strong>0.000 %</strong>. Yet
      <strong>{{ nonToneAt(1000).toFixed(1) }} %</strong> of the output is not the tone at all. No
      other DUT in this simulator separates the two figures. Nothing else shows as plainly what each
      one covers.
    </p>
    <p>
      The <strong>total RMS is exactly unchanged</strong>. Holding a sample repeats a value the
      signal really had. So the stage moves energy about without adding or removing any. The level
      reads right while the signal is wrecked. A meter cannot detect this fault at all. Only the
      spectrum shows it.
    </p>
    <ManualChart
      :series="looseSeries"
      :x-min="500"
      :x-max="24000"
      :y-min="-40"
      :y-max="5"
      x-log
      x-label="Hz"
      y-label="dBc"
      :height="230"
      caption="A 1 kHz tone through the hold (black) and the images it comes back with (amber), measured by running the real stage. 8.6 and 10.6 kHz first, then 8.6 and 11.2 above 19.2 kHz. None of them is a multiple of 1 kHz, so a distortion analyser looking at harmonics sees a clean tone."
    />

    <h2>Measured on the simulator</h2>
    <p>
      Pick <strong>Sample and hold (9.6 kHz)</strong> from the <strong>DUT</strong> list in the
      status bar. Open a THD vs amplitude measurement. In the <strong>Sweep</strong> item, set <strong>Frequency (Hz)</strong> to the tone you want. Set <strong>Start (V)</strong> to 0.28 and <strong>End (V)</strong> to 0.36. Set <strong>Steps per octave</strong> to 1, use Left only,
      and press <strong>Run sweep</strong>. The first point is −11.06 dBV. The app snaps each tone to
      the nearest FFT bin. These were the readings:
    </p>
    <SettingsTable
      :headings="['Tone the app played', 'Reading']"
      :rows="[
        ['1000.49 Hz', 'gain −0.155 dB; THD 0.00003 %; THD+N 16.0 %'],
        ['1199.71 Hz', 'gain −0.224 dB; THD 18.2 %; THD+N 19.4 %'],
        ['1999.51 Hz', 'gain −0.627 dB; THD 0.00005 %; THD+N 33.7 %'],
        ['3001.46 Hz', 'gain −1.441 dB; THD 0.00002 %; THD+N 54.8 %'],
      ]"
    />
    <p>
      THD+N reads lower than the full "not the tone" figure of {{ nonToneAt(1000).toFixed(1) }} %.
      The measurement band ends at 20 kHz, so images above 20 kHz are left out. THD+N climbs with
      frequency, as the table above says it should.
    </p>

    <h2>Whether it reads as harmonics or as junk depends on the tone</h2>
    <p>
      This is the same class of fact as the
      <button type="button" class="manual-link" @click="showPage('sim-quantised')">
        quantiser's
      </button>
      lock against the sample rate, one step along. Where the tone <em>divides</em> the hold rate,
      the images land on that tone's own harmonics after all. The identical error then moves onto
      the bins a THD reading looks at:
    </p>
    <ManualChart
      :series="lockedSeries"
      :x-min="500"
      :x-max="24000"
      :y-min="-40"
      :y-max="5"
      x-log
      x-label="Hz"
      y-label="dBc"
      :height="230"
      caption="The same stage at 1200 Hz, which is 9600/8. Every image now lands on a harmonic of the tone — 8.4 and 10.8 kHz are H7 and H9 — so THD reads 22.6 % where at 1 kHz it read nothing. The error has not changed size; only where it falls has."
    />
    <p>
      The tone must be <em>exactly</em> 1200 Hz for this. The THD sweeps move the tone to the nearest FFT bin. They played 1199.71 Hz above and read 18.2 %. The 22.6 % figure comes from exactly
      1200 Hz, with <strong>Snap to bin</strong> off in the generator panel.
    </p>
    <p>
      <strong>This is why the hold rate is {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz.</strong> The value is
      forced, not chosen. It has to divide every supported sample rate exactly: 48 over 5, 96 over
      10 and 192 over 20. Then the model is one stage on any bench. It must also <em>not</em> divide
      the round frequencies anybody types. Otherwise the point of the model is invisible at the
      default tone. 8, 12 and 16 kHz pass the first test and fail the second at 1 kHz. 10 kHz fails
      the first. {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz is what is left. Then 1200 Hz is the round
      figure that <em>does</em> divide it.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Hold rate', `${SAMPLE_HOLD_RATE_HZ / 1000} kHz — ${FACTOR} samples at 48 kS/s, 10 at 96, 20 at 192`],
        ['Its Nyquist', `${NYQUIST / 1000} kHz: above here nothing is measurable at all`],
        ['Total RMS', 'exactly unchanged, at every frequency'],
        ['Fundamental at 1 kHz', `${gainAt(1000).toFixed(2)} dB (the app read −0.155 dB at 1000.49 Hz)`],
        ['Fundamental at 2 kHz', `${gainAt(2000).toFixed(2)} dB (the app read −0.627 dB at 1999.51 Hz)`],
        ['At the hold’s Nyquist', '+2.24 dB or silence — the phase decides; see below'],
        ['Not the tone, at 1 kHz', `${nonToneAt(1000).toFixed(1)} %`],
        ['Not the tone, at 3 kHz', `${nonToneAt(3000).toFixed(0)} %`],
        ['THD at 1 kHz', '0.000 % — the harmonic bins are empty (the app read 0.00003 %)'],
        ['THD at 1200 Hz', '22.6 % at exactly 1200 Hz — the same error, on the harmonics'],
        ['Delay', `${((FACTOR - 1) / 2 / RATE * 1e6).toFixed(1)} µs, i.e. (N−1)/2 samples`],
      ]"
    />

    <h2>THD across the band</h2>
    <p>
      A THD vs frequency sweep shows the same split. The app read this with these settings: Start (Hz) 200, End (Hz) 5500, Steps per octave 3, Level −10 dBV, Left only, 4 averages.
    </p>
    <SettingsTable
      :headings="['Tone', 'THD, THD+N and gain']"
      :rows="[
        ['202 Hz', 'THD 0.000 %; THD+N 3.4 %; gain −0.01 dB'],
        ['1043 Hz', 'THD 0.000 %; THD+N 17.0 %; gain −0.17 dB'],
        ['1664 Hz', 'THD 0.001 %; THD+N 27.9 %; gain −0.43 dB'],
        ['2133 Hz', 'THD 17.1 %; THD+N 36.8 %; gain −0.71 dB'],
        ['2695 Hz', 'THD 0.006 %; THD+N 48.4 %; gain −1.15 dB'],
        ['3422 Hz', 'THD 0.016 %; THD+N 65.9 %; gain −1.88 dB'],
        ['4359 Hz', 'THD 14.4 %; THD+N 44.3 %; gain −3.15 dB'],
        ['5484 Hz', 'THD 24.0 %; THD+N 42.0 %; gain −2.78 dB'],
      ]"
    />
    <p>
      THD sits at nearly nothing, then jumps at a few tones. Those tones are simple fractions of
      9.6 kHz. 2133 Hz is 9600 × 2/9. 5484 Hz is close to 9600 × 4/7. The images then land on that
      tone's own harmonics. Flat and low is the wrong reading, and that is the point.
    </p>

    <h2>The tone's own level, in closed form</h2>
    <ManualChart
      :series="responseSeries"
      :markers="nyquistMarker"
      :x-min="20"
      :x-max="5500"
      :y-min="-5"
      :y-max="1"
      x-log
      x-label="Hz"
      y-label="dB"
      :height="230"
      caption="What the hold leaves of the tone's own frequency: the Dirichlet kernel |sin(Nω/2)| / (N |sin(ω/2)|), which is the exact figure rather than the familiar sinc approximation to it. Flat at the bottom of the band, −3.92 dB at the hold's own Nyquist."
    />
    <ManualChart
      :series="nonToneSeries"
      :markers="nyquistMarker"
      :x-min="20"
      :x-max="5500"
      :y-min="0.5"
      :y-max="200"
      x-log
      y-log
      x-label="Hz"
      y-label="%"
      :height="230"
      caption="And how much of the output is therefore something else: sqrt(1 − D²)/D, which is exact because the total RMS is exact. Under 2 % below 100 Hz, nearly a fifth at 1 kHz, more than half the signal by 3 kHz."
    />
    <p>
      Both curves have a closed form, for one reason. The stage is linear and periodic in N. So the
      part that comes back at the input's own frequency has one coefficient. That coefficient is the
      average of <code>e^(−jωr)</code> over the N samples each value is held for. That average
      <em>is</em> the kernel. Everything the kernel does not account for is the images. The RMS
      staying untouched fixes how much of it there is.
    </p>

    <h2>At the hold's Nyquist the phase decides everything</h2>
    <p>
      This is the one result nobody predicts. Know it before you report it as a fault. The kernel
      above tells the whole story only <em>below</em> the hold's Nyquist. At exactly half the hold
      rate, the first image lands <em>on the tone itself</em>. A real tone is two exponentials, so the
      two contributions are equal in size. They either add in full or cancel in full. The
      <strong>phase</strong> decides which.
    </p>
    <p>
      Two holds span one period of the tone there. So the latch lands on the same two points of it
      for ever. On the tone's <strong>peaks</strong>, the output is exactly <code>2 × K</code>. That
      is <strong>+2.24 dB, louder than it went in</strong>. On its <strong>zero crossings</strong>,
      every latched value is zero, and the output is <strong>silence</strong>. It is the same stage,
      the same tone and the same rate. You get twice the signal or none of it. That is the clearest
      proof that this thing has no frequency response at all.
    </p>
    <p>
      So a figure measured at 4800 Hz is not reproducible. The phase between the hold grid and the
      tone is whatever the run happens to arrange. Driven through the app, the same model read
      −7.96 dB. The kernel alone predicts −3.92. Both are correct. On the peaks the output is a
      50 %-duty square wave. Its <em>discrete</em> fundamental is <code>2/(N·sin(π/2N))</code> =
      1.2944. The continuous <code>4/π</code> = 1.2732 is its N → ∞ limit, which anyone would reach
      for. It reads 0.14 dB low at N = 5.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
        — the one it is for. A 1 kHz tone at −10 dBV draws the tone and a row of images that are
        plainly not harmonics. The harmonic markers sit on empty bins. That is the whole
        demonstration. Compare the THD and THD+N tiles.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
        — a curve that is nearly zero, with spikes wherever the swept tone divides 9.6 kHz. Flat and
        low is the wrong reading.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>
        — the staircase. Put a 500 Hz tone through it. Each period is drawn in about
        {{ Math.round(RATE / 500 / FACTOR) }} flat treads. This is also the plainest way to see that
        nothing nonlinear is happening.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
        — a chirp through it reads the kernel's droop below the hold's Nyquist and collapses above
        it. The coherence falls as it goes. This is the model to point at when you are asked what
        aliasing does to a response measurement.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — not applicable.
      </li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It is <strong>not a quantiser</strong>. Do not confuse the two. The
      <button type="button" class="manual-link" @click="showPage('sim-quantised')">
        12-bit model
      </button>
      is coarse in <em>level</em>. This one is coarse in <em>time</em>. One is nonlinear and
      memoryless. The other is linear and time-varying. Drive them both. The quantiser's error
      shrinks as the level rises. This one's does not move at all, because it is a fraction of the
      signal rather than a fixed quantity.
    </p>
    <p>
      It is also a <em>pure</em> sample-and-hold. A real converter would have a reconstruction
      filter after it. That filter removes the images, and this model leaves it out. What is here is
      the one mechanism, so you can check the figures it produces.
    </p>
  </div>
</template>
