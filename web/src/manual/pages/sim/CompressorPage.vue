<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  COMPRESSOR_ATTACK_MS,
  COMPRESSOR_DETECTOR_MS,
  COMPRESSOR_RATIO,
  COMPRESSOR_RELEASE_MS,
  COMPRESSOR_THRESHOLD_DBV,
  compressorAttackEnvelope,
  compressorLevelLaw,
  compressorThdVsFrequency,
} from '../../sim/waveshapers'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const RATE = 48_000

const law = computed(() => compressorLevelLaw(-40, 6, 2, 1000, RATE))
const ripple = computed(() => compressorThdVsFrequency(1, 25, 1000, 3, RATE))
const attack = computed(() => compressorAttackEnvelope(0, 0.3, 5, 1000, RATE))

const lawSeries = computed<ManualSeries[]>(() => [
  { name: 'Measured out', points: law.value.outDbv, color: 'gain' },
  { name: 'The law', points: law.value.law, color: 'grey', dashed: true },
])
const lawMarkers = computed<ManualMarker[]>(() => [
  { x: COMPRESSOR_THRESHOLD_DBV, label: `threshold, ${COMPRESSOR_THRESHOLD_DBV} dBV`, color: 'amber' },
])

const rippleSeries = computed<ManualSeries[]>(() => [
  { name: 'THD at 0 dBV', points: ripple.value.thd, color: 'gain' },
])

const attackSeries = computed<ManualSeries[]>(() => [
  { name: 'Output level', points: attack.value, color: 'gain' },
])
const attackMarkers = computed<ManualMarker[]>(() => [
  { x: COMPRESSOR_ATTACK_MS / 1000, label: 'one attack time', color: 'amber' },
  { y: -15, label: 'the law’s −15 dBV', color: 'grey', dashed: true },
])

/** The settled output for a given input, from the law — what the table quotes. */
function outAt(inDbv: number): number {
  return inDbv <= COMPRESSOR_THRESHOLD_DBV
    ? inDbv
    : COMPRESSOR_THRESHOLD_DBV + (inDbv - COMPRESSOR_THRESHOLD_DBV) / COMPRESSOR_RATIO
}
</script>

<template>
  <div>
    <h1>Compressor (4:1 above −20 dBV)</h1>

    <p>
      A compressor: it measures the signal's own RMS and turns the gain down once that passes
      <strong>{{ COMPRESSOR_THRESHOLD_DBV }} dBV</strong>, by one decibel for every
      {{ COMPRESSOR_RATIO }} above it. The detector averages over
      {{ COMPRESSOR_DETECTOR_MS }} ms, the gain takes {{ COMPRESSOR_ATTACK_MS }} ms to come down and
      {{ COMPRESSOR_RELEASE_MS }} ms to go back up.
    </p>
    <p>
      <strong
        >It is the only model here whose gain depends on the level, and the only one whose output
        depends on how long the signal has been there.</strong
      >
      Those are two different things, and no other DUT in this simulator demonstrates either: every
      one of them answers a steady tone the same way whether it arrived a millisecond ago or an
      hour ago. This one does not, which is why it is the model to reach for when you want to see
      what the
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        oscilloscope
      </button>
      and the tone-burst stimulus are for.
    </p>

    <h2>The law, which is the point</h2>
    <p>
      In decibels the output is the input below the threshold and
      <code>T + (in − T)/{{ COMPRESSOR_RATIO }}</code> above it. So a
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">
        THD vs amplitude
      </button>
      sweep's <strong>Gain</strong> trace is flat to a knee at {{ COMPRESSOR_THRESHOLD_DBV }} dBV
      and then climbs at exactly a quarter of a dB per dB. Nothing else in this simulator has a
      level-dependent gain to read at all.
    </p>
    <ManualChart
      :series="lawSeries"
      :markers="lawMarkers"
      :x-min="-42"
      :x-max="8"
      :y-min="-42"
      :y-max="8"
      :x-log="false"
      x-label="dBV in"
      y-label="dBV out"
      :height="260"
      caption="Measured output against input at 1 kHz (black) over the law written out (grey dashed). Unity to the knee, a quarter of a dB per dB above it. The two agree to 0.02 dB at every level, and the residual is the same at every level — it is the asymmetric gain smoother being pulled very slightly down by the ripple on its target, not an error in the law."
    />
    <p>
      The <strong>slope</strong> is exact for a reason worth knowing rather than measuring: the
      whole stage is homogeneous of degree <code>1/{{ COMPRESSOR_RATIO }}</code> in the signal,
      since the detector is linear in it and the gain is a power of the detector. So the slope
      cannot drift with whatever the detector happens to settle to — only the knee's position could,
      and a symmetric one-pole on <code>x²</code> settles at the signal's <em>true</em> mean square,
      which is what puts the knee exactly where the threshold says.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Threshold', `${COMPRESSOR_THRESHOLD_DBV} dBV, i.e. 0.1 V RMS — two thirds of the way up the default 1 mV–1 V sweep, so one sweep shows both sides of it`],
        ['Ratio', `${COMPRESSOR_RATIO}:1 — ${COMPRESSOR_RATIO} dB in for 1 dB out`],
        ['Below the threshold', 'unity gain and 0.000 % THD, exactly, at every frequency'],
        ['−8 dBV in', `${outAt(-8).toFixed(1)} dBV out (${(outAt(-8) + 8).toFixed(1)} dB of gain reduction)`],
        ['0 dBV in', `${outAt(0).toFixed(1)} dBV out (${outAt(0).toFixed(1)} dB of gain reduction)`],
        ['Attack', `${COMPRESSOR_ATTACK_MS} ms — a burst's first cycles pass at full gain, which is the point of having it`],
        ['Release', `${COMPRESSOR_RELEASE_MS} ms — back within a tenth of a dB of unity about 800 ms after the signal stops`],
        ['THD at 1 kHz', '0.0003 % — essentially nothing: a steady tone well above the detector’s corner leaves the gain constant within the cycle'],
        ['THD at 25 Hz', '0.45 %, third harmonic only — see below'],
        ['Gain', 'never above unity, so the model is bounded by its own input with no rail to clip against'],
      ]"
    />

    <h2>Why it takes time, and what that looks like</h2>
    <ManualChart
      :series="attackSeries"
      :markers="attackMarkers"
      :x-min="0"
      :x-max="0.3"
      :y-min="-18"
      :y-max="2"
      :x-log="false"
      x-label="s"
      y-label="dBV"
      :height="240"
      caption="A 0 dBV tone arriving at t = 0, read in 5 ms windows. The first window passes nearly ungained, one attack time in it is about 5 dB down, and it settles on the law's −15 dBV within ten of them. This is the curve a tone burst draws on the oscilloscope, and nothing else in this simulator has one."
    />
    <p>
      A compressor cannot know how loud a signal is until it has heard some of it, and the attack
      time is how long it waits. So the <em>same</em> tone reads differently depending on when you
      look: the start of a burst passes at full gain and overshoots the settled level by the whole
      15 dB of gain reduction. Set up a
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        waveform capture
      </button>
      with the <strong>Tone burst</strong> stimulus and the envelope is drawn for you.
    </p>
    <p>
      The release is the other half, and it is what makes a compressor audibly <em>pump</em> rather
      than merely turn down: after the signal stops the gain comes back over
      {{ COMPRESSOR_RELEASE_MS }} ms, so a second burst arriving before then is already compressed
      when it starts. Shorten the gap between bursts and watch the second one shrink.
    </p>

    <h2>Its own distortion: envelope ripple</h2>
    <ManualChart
      :series="rippleSeries"
      :x-min="22"
      :x-max="1100"
      :y-min="0.0002"
      :y-max="2"
      x-log
      y-log
      x-label="Hz"
      y-label="%"
      :height="240"
      caption="THD against frequency at 0 dBV. A flat 12 dB per octave towards the bass — two poles, the detector's and the gain smoother's — and third harmonic only, since the gain is modulated at twice the tone and symmetrically. Below the threshold this curve is identically zero at every frequency."
    />
    <p>
      Low enough in frequency, the detector stops averaging over whole cycles and starts to follow
      the waveform itself — so the gain moves <em>within</em> each cycle, and a gain that moves at
      twice the tone puts sidebands on it at the tone and at three times it. That is the whole
      mechanism, and it is why the distortion is third harmonic with no second at all.
    </p>
    <p>
      <strong>It falls at a flat 12 dB per octave, and that it is flat is what tells it from the</strong>
      <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
        saturating transformer
      </button>
      <strong>rather than the number.</strong> The core's cubic reaches 18 dB per octave only
      asymptotically, because its flux integrator's corner is at 30 Hz and the bottom of the audio
      band is barely past it: measured, the core reads 9.6 dB per octave from 25 to 50 Hz and 17.8
      from 200 to 400, where this one reads 12.2 and 12.0 throughout. So the two curves
      <em>cross</em> — the compressor is the steeper of the pair at the bottom of the band and the
      shallower at the top, which is a far better way to tell them apart on one screen than a slope
      quoted at one frequency.
    </p>

    <h2>The one model that makes the two IMD standards disagree</h2>
    <p>
      What the detector follows is the <em>envelope</em>, so a test whose two tones beat slowly
      modulates the gain and one whose tones beat quickly cannot. Measured at 0 dBV:
    </p>
    <SettingsTable
      :headings="['Test', 'IMD at 0 dBV']"
      :rows="[
        ['SMPTE (60 Hz + 7 kHz)', '0.095 % — its envelope moves at 60 Hz, inside the detector’s range'],
        ['DIN (250 Hz + 8 kHz)', 'small but measurable — 250 Hz is at the edge of it'],
        ['CCIF (19 + 20 kHz)', '0.000 % — the pair beats at 1 kHz, two decades above the detector'],
      ]"
    />
    <p>
      SMPTE's 7 kHz tone comes back amplitude-modulated at 60 Hz, which is precisely what SMPTE
      measures; CCIF's pair beats far too fast for the detector to notice and nothing happens at
      all. That is a real compressor's own signature — they are notorious for exactly this — and it
      is also the clearest reminder in this simulator that
      <strong>an IMD figure is a property of the test as much as of the DUT</strong>. Pick the
      preset in the generator panel and watch the reading change with nothing about the DUT
      changing.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-amplitude')">THD vs amplitude</a> — the one it
        is for, read on the <strong>Gain</strong> trace rather than the distortion one. Switch Units
        to dB and tick Gain.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('oscilloscope')">Oscilloscope</a> — the attack and
        release envelopes, with the Tone burst stimulus. The only screen that shows what makes this
        model different.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('imd-vs-amplitude')">IMD vs amplitude</a> — SMPTE and
        CCIF on the same DUT, disagreeing completely.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('thd-vs-frequency')">THD vs frequency</a> — the
        envelope ripple, at 0 dBV. Put the
        <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
          saturating transformer
        </button>
        beside it for the slope comparison.
      </li>
      <li>
        <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> — a chirp
        sweeps at one level, so what it measures is the compressor settled at that level: flat, and
        simply quieter than it was driven. The gain reduction is real and the <em>shape</em> is not
        affected, which is itself worth seeing.
      </li>
      <li><a href="#" @click.prevent="showPage('impedance')">Impedance</a> — not applicable.</li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It has a <strong>hard knee</strong> and no make-up gain: the corner in the law is a corner, so
      you can read the threshold straight off it, where a real compressor's soft knee would spread
      it over 10 dB and make the figure a matter of opinion. And it never gets louder — the gain is
      at or below unity always, which is also what bounds the model with no rail to clip against.
    </p>
    <p>
      Its detector is <strong>RMS, not peak</strong>, which is what lets the threshold be stated in
      dBV and mean it. A peak detector would settle somewhere between the mean and the peak
      depending on the attack-to-release ratio, and the knee would land wherever that happened to
      put it — true of real compressors, and no use at all in a model whose answer is supposed to
      be checkable.
    </p>
  </div>
</template>
