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
      Not a DUT but a <em>source</em>: what the simulator puts on its input in place of its own
      generator, like the 1 kHz and pink-noise sources under <strong>Source</strong> in the status
      bar. It is a 3150 Hz wow &amp; flutter test tone at −20 dBV, on both inputs, from a deck that
      runs slightly fast and does not turn quite steadily. It is there for the
      <button type="button" class="manual-link" @click="showPage('wow-flutter')">Wow &amp; flutter</button>
      measurement, whose answer it gives in closed form.
    </p>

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
      Both depths are of the mean frequency, the standards' reference. The tone's phase is the exact
      integral of that frequency, so nothing in the source is an approximation, and the run's figures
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

    <div class="manual-note">
      <p>
        Leave this screen's own Source on <strong>Record</strong>: Play tone switches the generator on,
        and the simulator's input then carries this source regardless — what replaces the generator at
        the input is the source, whatever is played. The other knobs still act: Noise and Hum add to
        the input, and with enough of either the floor shows in the spectrum as a carpet under the two
        lines.
      </p>
    </div>
  </div>
</template>
