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
      This simulated DUT (device under test, the gear you measure) is a compressor. It measures the
      signal's own RMS level. Once that passes <strong>{{ COMPRESSOR_THRESHOLD_DBV }} dBV</strong>,
      it turns the gain down. It lets the output rise by 1 dB for every {{ COMPRESSOR_RATIO }} dB
      the input rises above that point. The detector averages over {{ COMPRESSOR_DETECTOR_MS }} ms.
      The gain takes {{ COMPRESSOR_ATTACK_MS }} ms to come down and {{ COMPRESSOR_RELEASE_MS }} ms
      to go back up.
    </p>
    <p>
      <strong
        >It is the only model here whose gain depends on the level. It is also the only one whose
        output depends on how long the signal has been there.</strong
      >
      Every other DUT answers a steady tone the same way. It makes no difference whether the tone arrived a millisecond ago or an hour ago. This one does not. Use it to see what the
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        oscilloscope
      </button>
      and its tone-burst stimulus are for.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Threshold</td><td>The level where compression starts. Here it is {{ COMPRESSOR_THRESHOLD_DBV }} dBV.</td></tr>
        <tr>
          <td>Ratio</td>
          <td>
            How many dB the input must rise for the output to rise 1 dB. Here it is
            {{ COMPRESSOR_RATIO }}:1.
          </td>
        </tr>
        <tr><td>Gain reduction</td><td>How many dB the compressor turns the signal down.</td></tr>
        <tr>
          <td>RMS</td>
          <td>Root mean square. It is the steady voltage that carries the same power as the signal.</td>
        </tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms.</td></tr>
        <tr><td>Attack</td><td>How long the gain takes to come down after the signal gets loud.</td></tr>
        <tr><td>Release</td><td>How long the gain takes to come back up after the signal stops.</td></tr>
        <tr>
          <td>Hard knee</td>
          <td>The turn from "no compression" to "compression" is a sharp corner, not a gentle curve.</td>
        </tr>
        <tr>
          <td>Envelope</td>
          <td>The outline of a signal's level over time, with the individual cycles left out.</td>
        </tr>
        <tr>
          <td>Tone burst</td>
          <td>A few cycles of a tone, then silence. The pattern repeats. It is a stimulus on the scope.</td>
        </tr>
        <tr>
          <td>IMD</td>
          <td>
            Intermodulation distortion. Two tones go in. The DUT creates extra tones at their sums
            and differences.
          </td>
        </tr>
        <tr>
          <td>THD</td>
          <td>
            Total harmonic distortion. It measures the extra tones at 2, 3, 4 … times the tone you
            played.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The law, which is the point</h2>
    <p>
      In decibels, the output equals the input below the threshold. Above it, the output is
      <code>T + (in − T)/{{ COMPRESSOR_RATIO }}</code>, where <code>T</code> is the threshold. So the <strong>Magnitude</strong> trace of a
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">
        THD vs amplitude
      </button>
      sweep stays flat up to {{ COMPRESSOR_THRESHOLD_DBV }} dBV. That is the knee. Above it, the output
      climbs at exactly a quarter of a dB per dB. No other DUT in this simulator has a gain that
      depends on the level.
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
      The slope is exact, and you can see why without measuring. The detector is linear in the
      signal, and the gain is a power of the detector. So the whole stage scales with the signal to
      the power <code>1/{{ COMPRESSOR_RATIO }}</code>. The slope cannot drift. Only the knee's
      position could move. A symmetric one-pole filter on <code>x²</code> settles at the signal's
      <em>true</em> mean square. That puts the knee exactly where the threshold says.
    </p>

    <h2>Measured on the simulator</h2>
    <p>
      Pick <strong>Compressor (4:1 above −20 dBV)</strong> from the <strong>DUT</strong> list in the
      status bar. Open a THD vs amplitude measurement and set up the <strong>Sweep</strong> item as
      below. Then press <strong>Run sweep</strong>. In the <strong>Display</strong> item set
      <strong>Units</strong> to <strong>dB</strong> and tick <strong>Magnitude</strong>.
    </p>
    <SettingsTable
      :rows="[
        ['Frequency (Hz)', '1000'],
        ['Start (V) / End (V)', '0.01 / 2'],
        ['Steps per octave', '2'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
        ['Measure noise floor first', 'off'],
      ]"
    />
    <p>
      The table lists what the app read, with the law beside it. The levels are the generator's
      level in dBV.
    </p>
    <SettingsTable
      :headings="['Input (dBV)', 'Output (dBV) and gain']"
      :rows="[
        ['−40.00', '−40.000 dBV, 0.000 dB'],
        ['−21.59', '−21.592 dBV, 0.000 dB: still unity, 1.6 dB under the knee'],
        ['−18.52', '−19.647 dBV, −1.123 dB (the law says −19.63)'],
        ['−9.32', '−17.346 dBV, −8.026 dB (the law says −17.33)'],
        ['−0.12', '−15.045 dBV, −14.930 dB (the law says −15.03)'],
        ['+6.02', '−13.511 dBV, −19.532 dB (the law says −13.495)'],
      ]"
    />
    <p>
      Every reading above the knee sits about 0.016 dB under the law. Every step of 3.07 dB in raises the
      output by 0.767 dB, which is exactly a quarter. THD at every level of this sweep is under
      0.0011 %.
    </p>

    <h2>What to expect, in numbers</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Threshold', `${COMPRESSOR_THRESHOLD_DBV} dBV, i.e. 0.1 V RMS — two thirds of the way up the default 1 mV–1 V sweep, so one sweep shows both sides of it`],
        ['Ratio', `${COMPRESSOR_RATIO}:1 — ${COMPRESSOR_RATIO} dB in for 1 dB out`],
        ['Below the threshold', 'unity gain, exactly, at every frequency; THD under 0.0011 % on the sweep above'],
        ['−8 dBV in', `${outAt(-8).toFixed(1)} dBV out (${(outAt(-8) + 8).toFixed(1)} dB of gain reduction)`],
        ['0 dBV in', `${outAt(0).toFixed(1)} dBV out (${outAt(0).toFixed(1)} dB of gain reduction)`],
        ['Attack', `${COMPRESSOR_ATTACK_MS} ms — a burst's first cycles pass at full gain (−0.04 dBV in the app's first 5 ms), which is the point of having it`],
        ['Release', `${COMPRESSOR_RELEASE_MS} ms — the first 5 ms of a burst read −0.04 dBV after a 600 ms gap and −9.64 dBV after a 50 ms gap; see below`],
        ['THD at 1 kHz, 0 dBV', '0.0003 % — essentially nothing: a steady tone well above the detector’s corner leaves the gain constant within the cycle'],
        ['THD at 25 Hz, 0 dBV', '0.46 %, third harmonic only (D2 0.0001 %) — see below'],
        ['IMD at 0 dBV', 'SMPTE 0.097 %, DIN 0.0055 %, CCIF 0.0008 % — see below'],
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
      caption="A 0 dBV tone arriving at t = 0, read in 5 ms windows. The first window passes nearly ungained, one attack time in it is about 5 dB down, and it is within 1 dB of the law's −15 dBV by the tenth and within 0.1 dB by the sixteenth. This is the curve a tone burst draws on the oscilloscope, and nothing else in this simulator has one."
    />
    <p>
      A compressor cannot know how loud a signal is until it has heard some of it. The attack time
      is how long it waits. So the <em>same</em> tone reads differently depending on when you look.
      The start of a burst passes at full gain. It overshoots the settled level by the whole 15 dB
      of gain reduction. Set up a
      <button type="button" class="manual-link" @click="showPage('oscilloscope')">
        waveform capture
      </button>
      with the <strong>Tone burst</strong> stimulus, and the scope draws the envelope for you.
    </p>
    <p>
      The release is the other half. It makes a compressor audibly <em>pump</em> instead of simply
      turning down. After the signal stops, the gain comes back over {{ COMPRESSOR_RELEASE_MS }} ms.
      A second burst that arrives before then is already compressed when it starts. Shorten the gap
      between bursts, and the second one shrinks.
    </p>

        <h3>Measured on the simulator: the attack</h3>
    <p>
      Pick <strong>Compressor (4:1 above −20 dBV)</strong> in the <strong>DUT</strong> list. Open an
      Oscilloscope measurement and set the generator on the left channel to <strong>Tone burst</strong>.
      Set the burst to 1000 Hz at 0 dBV, with <strong>Cycles on</strong> 100 and <strong>Cycles off</strong> 600.
      Use a 48 kS/s <strong>Sample rate</strong> and Mode Single. Use an edge trigger on a rising slope with a
      <strong>Level (V)</strong> of 0.3. Set the record to 1 s (Time/div 100 ms). Read the level of each 5 ms stretch of the
      burst. The app read these levels, in dBV RMS:
    </p>
    <SettingsTable
      :headings="['Time into the burst', 'Level']"
      :rows="[
        ['0–5 ms', '−0.04 dBV: no compression yet'],
        ['5–10 ms', '−1.85 dBV'],
        ['10–15 ms', '−4.68 dBV: about one attack time in'],
        ['20–25 ms', '−9.37 dBV'],
        ['45–50 ms', '−14.25 dBV'],
        ['75–80 ms', '−14.94 dBV'],
        ['Settled', '−15.0 dBV, as the law says for a 0 dBV tone']
      ]"
    />
    <h3>Measured on the simulator: the release</h3>
    <p>
      The burst stays at 100 cycles on. Change <strong>Cycles off</strong> to set the gap. The table
      gives the level of the first 5 ms of a burst. It shows how much gain the compressor still
      has turned down when the burst arrives.
    </p>
    <SettingsTable
      :headings="['Gap before the burst', 'First 5 ms of the burst']"
      :rows="[
        ['50 ms (50 cycles off)', '−9.64 dBV'],
        ['150 ms', '−2.47 dBV'],
        ['300 ms', '−0.51 dBV'],
        ['600 ms', '−0.04 dBV: fully recovered'],
      ]"
    />
    <p>
      A short gap leaves the compressor still squeezed, and the next burst starts quiet. After a gap
      of 600 ms the gain is back to unity. The 50 ms gap burst then settles at −15.00 dBV, as the
      others do.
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
      Measured with a <strong>THD vs frequency</strong> sweep at 0 dBV: Start (Hz) 25, End (Hz) 1000,
      Steps per octave 2, Left only, 4 averages. The app read these figures:
    </p>
    <SettingsTable
      :headings="['Frequency', 'THD (D3 is nearly all of it)']"
      :rows="[
        ['24.9 Hz', '0.4595 % (D3 0.4504 %, D2 0.0001 %)'],
        ['51.3 Hz', '0.1068 %'],
        ['109.9 Hz', '0.0229 %'],
        ['231.4 Hz', '0.0051 %'],
        ['474.6 Hz', '0.0012 %'],
        ['996.1 Hz', '0.0003 %'],
      ]"
    />
    <p>
      Each doubling of the frequency cuts the distortion by about 12 dB. The gain reduction
      measured beside it runs from −15.48 dB at 25 Hz to −15.02 dB at 1 kHz.
    </p>
    <p>
      Here is why it happens. At a low enough frequency, the detector stops averaging over whole
      cycles. It starts to follow the waveform itself. So the gain moves <em>within</em> each cycle.
      A gain that moves at twice the tone puts sidebands on it. They fall at the tone and at three times the tone. That is the whole mechanism. It is also why the distortion is third harmonic, with no
      second harmonic at all.
    </p>
    <p>
      <strong>The curve falls at a flat 12 dB per octave. That it is flat, not the number, tells
      it apart from the</strong>
      <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
        saturating transformer
      </button>.
      The transformer core's cubic reaches 18 dB per octave only at the top of its range. Its flux
      integrator's corner is at 30 Hz, and the bottom of the audio band is barely past it. Measured, the core reads 9.6 dB per octave from 25 to 50 Hz. From 200 to 400 Hz it reads 17.8 dB per octave.
      This compressor reads 12.2 and 12.0 throughout. So the two curves <em>cross</em>. The
      compressor is the steeper of the pair at the bottom of the band and the shallower at the top.
      That is a far better way to tell them apart on one screen than a slope quoted at one
      frequency.
    </p>

    <h2>The one model that makes the two IMD standards disagree</h2>
    <p>
      The detector follows the <em>envelope</em>. A test whose two tones beat slowly modulates the
      gain. A test whose tones beat quickly does not. Measured at 0 dBV (sine-equivalent) with an
      <strong>IMD vs amplitude</strong> sweep on the presets below:
    </p>
    <SettingsTable
      :headings="['Test', 'IMD at 0 dBV']"
      :rows="[
        ['SMPTE (60 Hz + 7 kHz)', '0.097 % — its envelope moves at 60 Hz, inside the detector’s range'],
        ['DIN (250 Hz + 8 kHz)', '0.0055 % — small but measurable; 250 Hz is at the edge of the detector’s range'],
        ['CCIF (19 + 20 kHz)', '0.0008 % — the pair beats at 1 kHz, two decades above the detector'],
      ]"
    />
    <SettingsTable
      :rows="[
        ['IMD preset', 'SMPTE 60 Hz + 7 kHz (4:1), then DIN, then CCIF/ITU-R 19 kHz + 20 kHz (1:1)'],
        ['Start (V sine-eq.) / End (V sine-eq.)', '0.5 / 1'],
        ['Steps per octave', '1'],
        ['Left / Right', 'Left only'],
        ['Averages per point', '4'],
      ]"
    />
    <p>
      SMPTE read 0.097 % at all three levels of that run: −6, −3 and 0 dBV sine-equivalent. The figure does not move with the level. The gain law has the same shape at every level above the threshold.
    </p>
    <p>
      SMPTE's 7 kHz tone comes back amplitude-modulated at 60 Hz. That is exactly what SMPTE
      measures. CCIF's pair beats far too fast for the detector to notice, so almost nothing
      happens. A real compressor has the same signature. Real compressors are notorious for it. Remember: <strong>an IMD figure belongs to the test as much as to the DUT</strong>. Pick the
      preset in the generator panel and watch the reading change. Nothing about the DUT changes.
    </p>

    <h2>Measurements</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>
        — the one it is for. Read the <strong>Magnitude</strong> trace, not the distortion
        traces. In the <strong>Display</strong> item, set <strong>Units</strong> to <strong>dB</strong>
        and tick <strong>Magnitude</strong>.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('oscilloscope')">Oscilloscope</button>
        — the attack and release envelopes, with the <strong>Tone burst</strong> stimulus. It is the
        only screen that shows what makes this model different.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">IMD vs amplitude</button>
        — SMPTE and CCIF on the same DUT, disagreeing completely.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>
        — the envelope ripple, at 0 dBV. Put the
        <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">
          saturating transformer
        </button>
        beside it for the slope comparison.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
        — a chirp sweeps at one level. So it measures the compressor settled at that level: flat,
        and simply quieter than it was driven. The gain reduction is real, and the
        <em>shape</em> is not affected. That is worth seeing.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        — not applicable.
      </li>
    </ul>

    <h2>What it is not</h2>
    <p>
      It has a <strong>hard knee</strong> and no make-up gain. The corner in the law is a corner, so
      you can read the threshold straight off it. A real compressor's soft knee would spread the
      threshold over 10 dB and make it a matter of opinion. The model also never gets louder. The
      gain is at or below unity always. That bounds the model with no rail to clip against.
    </p>
    <p>
      Its detector is <strong>RMS, not peak</strong>. That is what lets the threshold be stated in
      dBV and mean it. A peak detector would settle somewhere between the mean and the peak,
      depending on the ratio of attack to release. The knee would land wherever that happened to
      put it. Real compressors do this. It is no use in a model whose answer must be checkable.
    </p>
  </div>
</template>
