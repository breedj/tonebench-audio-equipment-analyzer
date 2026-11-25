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
      Every sample held for {{ FACTOR }} of them, with no anti-alias filter on either side — a
      deliberately bad digital link, or a track-and-hold in front of a converter. At 48 kS/s that is
      a {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz resampling; at 96 and 192 it holds for 10 and 20
      samples, so it is the same stage on any bench.
    </p>
    <p>
      <strong
        >It is the only model here that is not a nonlinearity, and the only one that produces
        frequencies that are not harmonics.</strong
      >
      It is perfectly <em>linear</em> — double the input and the output doubles to the last bit,
      there is no curve in it anywhere — and yet it has no frequency response at all, because it is
      linear <em>time-varying</em>. Holding each sample folds every image of the signal back into
      the band: a 1 kHz tone comes back with company at 8.6 and 10.6 kHz, which are not multiples
      of anything.
    </p>

    <h2>So THD and THD+N disagree completely, and that is the measurement</h2>
    <p>
      This is the model to reach for when somebody asks what the difference between those two
      readings is. Measured at 1 kHz: the harmonic bins hold <strong>0.000 %</strong> while
      <strong>{{ nonToneAt(1000).toFixed(1) }} %</strong> of the output is not the tone at all. No
      other DUT in this simulator can separate the two figures, and nothing else explains as plainly
      what each of them covers.
    </p>
    <p>
      And the <strong>total RMS is exactly unchanged</strong> — holding a sample repeats a value the
      signal really had, so the stage moves energy about without adding or removing any. The level
      reads right while the signal is wrecked, which means a meter cannot detect this fault at all
      and the spectrum is the only place it shows.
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

    <h2>Whether it reads as harmonics or as junk depends on the tone</h2>
    <p>
      Which is the same class of fact as the
      <button type="button" class="manual-link" @click="showPage('sim-quantised')">
        quantiser's
      </button>
      lock against the sample rate, one step along. Where the tone <em>divides</em> the hold rate
      the images land on that tone's own harmonics after all, so the identical error moves onto the
      bins a THD reading looks at:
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
      <strong>Which is why the hold rate is {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz</strong>, and the
      value is forced rather than chosen. It has to divide every supported sample rate exactly — 48
      over 5, 96 over 10, 192 over 20 — so the model is one stage on any bench; and it must
      <em>not</em> divide the round frequencies anybody types, or the whole point of it is invisible
      at the default tone. 8, 12 and 16 kHz all pass the first test and fail the second at 1 kHz;
      10 kHz fails the first. {{ SAMPLE_HOLD_RATE_HZ / 1000 }} kHz is what is left, and 1200 Hz is
      then the round figure that <em>does</em> divide it.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Hold rate', `${SAMPLE_HOLD_RATE_HZ / 1000} kHz — ${FACTOR} samples at 48 kS/s, 10 at 96, 20 at 192`],
        ['Its Nyquist', `${NYQUIST / 1000} kHz: above here nothing is measurable at all`],
        ['Total RMS', 'exactly unchanged, at every frequency'],
        ['Fundamental at 1 kHz', `${gainAt(1000).toFixed(2)} dB`],
        ['Fundamental at 2 kHz', `${gainAt(2000).toFixed(2)} dB`],
        ['At the hold’s Nyquist', '+2.24 dB or silence — the phase decides; see below'],
        ['Not the tone, at 1 kHz', `${nonToneAt(1000).toFixed(1)} %`],
        ['Not the tone, at 3 kHz', `${nonToneAt(3000).toFixed(0)} %`],
        ['THD at 1 kHz', '0.000 % — the harmonic bins are empty'],
        ['THD at 1200 Hz', '22.6 % — the same error, on the harmonics'],
        ['Delay', `${((FACTOR - 1) / 2 / RATE * 1e6).toFixed(1)} µs, i.e. (N−1)/2 samples`],
      ]"
    />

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
      Both curves are closed form, and they are closed form for the same reason: the stage is linear
      and periodic in N, so the component that comes back at the input's own frequency has as its
      coefficient the average of <code>e^(−jωr)</code> over the N samples each value is held for —
      and that average <em>is</em> the kernel. Everything the kernel does not account for is the
      images, and the RMS being untouched is what fixes how much of it there is.
    </p>

    <h2>At the hold's Nyquist the phase decides everything</h2>
    <p>
      The one result from this model nobody predicts, and worth knowing before it is reported as a
      fault. The kernel above only tells the whole story <em>below</em> the hold's Nyquist. At
      exactly half the hold rate the first image lands <em>on the tone itself</em>, and because a
      real tone is two exponentials the two contributions are equal in size — so they either add in
      full or cancel in full, and the <strong>phase</strong> is what decides which.
    </p>
    <p>
      Two holds span one period of the tone there, so the latch lands on the same two points of it
      for ever. On the tone's <strong>peaks</strong> the output is exactly
      <code>2 × K</code> — <strong>+2.24 dB, louder than it went in</strong>. On its
      <strong>zero crossings</strong> every latched value is zero and the output is
      <strong>silence</strong>. Same stage, same tone, same rate; twice the signal or none of it,
      which is the clearest possible statement that this thing has no frequency response at all.
    </p>
    <p>
      It is also why a figure measured at 4800 Hz is not reproducible: the phase between the hold
      grid and the tone is whatever the run happens to arrange. Driven through the app the same
      model read −7.96 dB; the kernel alone predicts −3.92. Both are correct. (And on the peaks the
      output is a 50 %-duty square wave, whose <em>discrete</em> fundamental is
      <code>2/(N·sin(π/2N))</code> = 1.2944 — not the continuous <code>4/π</code> = 1.2732 anyone
      would reach for, which is its N → ∞ limit and reads 0.14 dB low at N = 5.)
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('fft-spectrum')">FFT analysis</a> — the one it is for.
        A 1 kHz tone at −10 dBV draws the tone and a row of images that are plainly not harmonics;
        the harmonic markers sit on empty bins, which is the whole demonstration. Compare the THD
        and THD+N tiles.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — a curve
        that is nearly zero with spikes wherever the swept tone happens to divide 9.6 kHz. Flat and
        low is the wrong reading and that is the point.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('oscilloscope')">Oscilloscope</a> — the staircase. Put
        a 500 Hz tone through it and each period is drawn in about {{ Math.round(RATE / 500 / FACTOR) }} flat
        treads; this is also the plainest way to see that nothing nonlinear is happening.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — a
        chirp through it reads the kernel's droop below the hold's Nyquist and collapses above it,
        with the coherence falling as it goes. The model to point at when asked what aliasing does
        to a response measurement.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable.</li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It is <strong>not a quantiser</strong> and the two are worth not confusing: the
      <button type="button" class="manual-link" @click="showPage('sim-quantised')">
        12-bit model
      </button>
      is coarse in <em>level</em> and this one is coarse in <em>time</em>. One is nonlinear and
      memoryless, the other linear and time-varying. Drive them both and the quantiser's error
      shrinks as the level rises while this one's does not move at all, because it is a fraction of
      the signal rather than a fixed quantity.
    </p>
    <p>
      And it is a <em>pure</em> sample-and-hold: a real converter would have a reconstruction filter
      after it, which is exactly what removes the images and is exactly what this model leaves out.
      What is here is the one mechanism, so the figures it produces can be checked.
    </p>
  </div>
</template>
