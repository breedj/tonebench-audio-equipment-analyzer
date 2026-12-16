<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()

/** SimulatedExternalSource's tape transport: the deviation from the mean speed, in %. */
const WOW_PERCENT = 0.1
const WOW_HZ = 100 / 180
const FLUTTER_PERCENT = 0.05
const FLUTTER_HZ = 9.6

const span = Array.from({ length: 2401 }, (_, i) => i * 0.0025)
const deviation = computed<ManualSeries[]>(() => [
  {
    name: 'Speed deviation',
    points: span.map(
      (t) => [t, WOW_PERCENT * Math.sin(2 * Math.PI * WOW_HZ * t) + FLUTTER_PERCENT * Math.sin(2 * Math.PI * FLUTTER_HZ * t)] as [number, number],
    ),
    color: 'left',
  },
])
</script>

<template>
  <div>
    <h1>Tape 3150</h1>

    <p>
      This is not a DUT. It is a <em>source</em>. It is what the simulator puts on its input in place of
      its own generator. The 1 kHz and Pink sources work the same way. It is a 3150 Hz wow &amp; flutter
      test tone at −20 dBV, on both inputs. It comes from a deck that runs slightly fast and does not turn
      quite steadily.
    </p>
    <p>
      It is there for the
      <button type="button" class="manual-link" @click="showPage('wow-flutter')">Wow &amp; flutter</button>
      measurement. The source gives that measurement's answer in closed form.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Wow</td><td>Slow speed wander of a tape or record. It lies between 0.5 and 6 Hz.</td></tr>
        <tr><td>Flutter</td><td>Fast speed wander. It lies between 6 and 200 Hz.</td></tr>
        <tr><td>Speed error</td><td>How far the average speed is from correct. Here the deck runs 0.3 % fast.</td></tr>
        <tr><td>Weighting</td><td>A filter that makes the figure match how audible the wander is. It is the CCIR 409 curve.</td></tr>
        <tr><td>2σ (AES6)</td><td>The level that 95 % of the weighted deviation stays under.</td></tr>
        <tr><td>JIS RMS</td><td>The weighted root-mean-square deviation, as the Japanese standard quotes it.</td></tr>
        <tr><td>Drift</td><td>Very slow speed change, below 0.2 Hz.</td></tr>
      </tbody>
    </table>

    <h2>How to run it</h2>
    <ol>
      <li>Open a <strong>Wow &amp; flutter</strong> measurement.</li>
      <li>
        In the status bar, set <strong>In</strong> to <strong>Tape 3150</strong>. The <strong>In</strong>
        box shows only on the FFT analysis and Wow &amp; flutter screens, or while a source is on. Press
        the <strong>⋯</strong> button to show every simulator knob.
      </li>
      <li>
        Open the <strong>Tone</strong> item on the icon rail (Setup group). <strong>Leave Source on
        Record.</strong>
      </li>
      <li>Press <strong>Run</strong>. Read for at least 30 s.</li>
    </ol>
    <div class="manual-note">
      <p>
        Play tone switches the generator on. The simulator's input then still carries this source,
        whatever is played. The source replaces the generator at the input. So Record is the honest
        setting here.
      </p>
    </div>

    <h2>The transport</h2>
    <SettingsTable
      :headings="['Part', 'What it does']"
      :rows="[
        ['Speed error', '+0.300 %: the tone averages 3159.45 Hz.'],
        ['Wow', '0.100 % peak at 0.556 Hz — 33⅓ rpm, a record’s once-a-turn.'],
        ['Flutter', '0.050 % peak at 9.6 Hz.'],
      ]"
    />
    <p>
      Both depths are of the mean frequency, which is the standards' reference. The tone's phase is the
      exact integral of that frequency. So nothing in the source is an approximation. The run's figures
      have an answer to be checked against.
    </p>
    <ManualChart
      :series="deviation"
      :x-min="0"
      :x-max="6"
      :y-min="-0.2"
      :y-max="0.2"
      :x-log="false"
      x-label="Time (s)"
      y-label="Deviation (%)"
      caption="The speed deviation the source carries, unweighted: the wow as the slow swell, the flutter riding on it."
    />

    <h2>What the measurement should read</h2>
    <SettingsTable
      :headings="['Reading', 'In closed form']"
      :rows="[
        ['Speed error', '+0.300 %'],
        ['Spectrum', 'Lines of 0.100 % at 0.556 Hz and 0.050 % at 9.6 Hz; with Rotation markers on 33⅓ rpm the first is named 1× rotation. A run needs about 30 s to resolve the wow line from the low-frequency end of the axis.'],
        ['Wow, Flutter (RMS)', '0.071 % and 0.035 %: each line’s peak over √2.'],
        ['Unweighted RMS, peak', '0.079 % and 0.150 %, the band’s 0.2 Hz corner taking off under 1 %.'],
        ['Weighted RMS (JIS)', '0.036 %: the weighting is −9.9 dB at 0.556 Hz and −1.9 dB at 9.6 Hz.'],
        ['Weighted 2σ (AES6)', '0.067 %, and the weighted peak 0.072 %.'],
        ['Drift', 'About 0.013 %, though the source has none: the wow seen through the skirt of the 0.2 Hz low-pass the drift is read through, (0.2 / 0.556)² of 0.100 %. A real drift reads the same way, with the wow’s share on top.'],
      ]"
    />
    <p>
      A 30 s run on the simulator read these figures:</p>
    <ul>
      <li>Speed +0.301 %.</li>
      <li>Weighted 2σ 0.0669 %, weighted RMS 0.0364 % and weighted peak 0.0724 %.</li>
      <li>Wow 0.0707 % and flutter 0.0354 %.</li>
      <li>Spectrum lines 0.100 % at 0.559 Hz and 0.050 % at 9.60 Hz.</li>
    </ul>
    <p>
      These match the closed form above.
    </p>

    <div class="manual-note">
      <p>
        The other knobs still act. <strong>Noise</strong> and <strong>Hum</strong> add to the input. With
        enough of either, the floor shows in the spectrum as a carpet under the two lines.
      </p>
    </div>
  </div>
</template>
