<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import {
  SIM_POT,
  SIM_POT_PERIOD_SECONDS,
  SIM_POT_STROKE_SECONDS,
  simPotCurve,
  simPotLeftAttenuationDb,
  simPotTrackingErrorDb,
} from '../../sim/potentiometer'
import { useManual } from '../../useManual'

const { showPage } = useManual()

/** The chart's x axis is the depth below full volume, positive, so 0 dB sits at the left as it does on the screen. */
const down = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => [-x, y] as [number, number])

const schedule = computed<ManualSeries[]>(() => [
  {
    name: 'Left gang',
    points: Array.from({ length: 561 }, (_, i) => [i / 10, simPotLeftAttenuationDb(i / 10)] as [number, number]),
    color: 'left',
  },
])

const curves = computed<ManualSeries[]>(() => [
  { name: 'Referenced at full volume', points: down(simPotCurve(0, SIM_POT.endStopDb, 0.5, true)), color: 'gain' },
  { name: 'No reference', points: down(simPotCurve(0, SIM_POT.endStopDb, 0.5, false)), color: 'grey', dashed: true },
])

const toleranceMarkers: ManualMarker[] = [
  { y: 1, label: '+1 dB', color: 'amber', dashed: true },
  { y: -1, label: '−1 dB', color: 'amber', dashed: true },
  { x: 60, label: 'tolerance down to −60 dB', color: 'amber', dashed: true },
  { x: 80, label: 'about where a −20 dBV trace stops', color: 'grey', dashed: true },
]

const errorAt = (db: number) => simPotTrackingErrorDb(db).toFixed(2)

/** The curve's own figure at an attenuation on its axis -- the mean of the two gangs, so a little deeper than the left gang. */
const fine = simPotCurve(0, SIM_POT.endStopDb, 0.01, true)
const curveAt = (db: number) =>
  fine.reduce((best, p) => (Math.abs(p[0] - db) < Math.abs(best[0] - db) ? p : best))[1].toFixed(2)
</script>

<template>
  <div>
    <h1>Stereo pot (turns itself)</h1>

    <p>
      This is a dual-gang volume control that turns <strong>itself</strong>. It is there for the
      <button type="button" class="manual-link" @click="showPage('pot-tracking')">Potentiometer tracking</button>
      measurement. On a real bench, a hand turns the shaft while you measure. The simulator has no hand.
      So the shaft follows a fixed schedule, and every point of it is known. The two gangs (the two
      halves of the control, one per channel) differ by a known law.
    </p>
    <p>
      It is the one model that sits on <em>both</em> inputs. Every other DUT model sits on the left input
      alone. That lets a ratio of the two channels divide it out. Here the ratio of the two is the
      measurement.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Gang</td><td>One of the two tracks of a dual pot. One track serves the left channel and one the right.</td></tr>
        <tr><td>Tracking error</td><td>How far the left and right gangs differ, in dB, at one shaft position.</td></tr>
        <tr><td>Attenuation</td><td>How far the level is turned down from full volume, in dB.</td></tr>
        <tr><td>End stop</td><td>The lowest point of the shaft's travel. Here it is {{ SIM_POT.endStopDb }} dB.</td></tr>
        <tr><td>Reference</td><td>The level that counts as 0 dB. It removes the mismatch of the amplifier and the analyzer.</td></tr>
        <tr><td>Floor margin</td><td>How far above its noise floor a channel must be for a record to count. The default is 30 dB.</td></tr>
        <tr><td>Tolerance</td><td>The most the tracking error may be, in dB, for the pot to pass.</td></tr>
      </tbody>
    </table>

    <h2>How to run it</h2>
    <ol>
      <li>Open a <strong>Potentiometer tracking</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Stereo pot (turns itself)</strong>. It is
        under <em>Stereo — both channels at once</em>.
      </li>
      <li>
        Open the <strong>Tracking</strong> item on the icon rail (Setup group). The default tone is
        −20 dBV. Under <strong>Reference</strong>, leave <strong>Measured from</strong> on
        <strong>At Run</strong>.
      </li>
      <li>Press <strong>Run</strong>. Do not touch the shaft. The model turns itself.</li>
      <li>Press <strong>Stop</strong> after one cycle, which is {{ SIM_POT_PERIOD_SECONDS }} s.</li>
      <li>Read the curve and open the <strong>Measurements</strong> tab in the results drawer.</li>
    </ol>
    <p>
      <strong>Pick this model only for this measurement.</strong> On any other screen it just attenuates
      both channels. That looks like a DUT that keeps going quiet.
    </p>

    <h2>The schedule</h2>
    <p>
      Every acquisition starts at full volume. The pot rests there for {{ SIM_POT.holdTopSeconds }} s,
      which is long enough for a run to take its reference. Then it turns down at
      {{ SIM_POT.rateDbPerSecond }} dB a second to the end stop at {{ SIM_POT.endStopDb }} dB. It rests
      there for {{ SIM_POT.holdBottomSeconds }} s and comes back up the same way.
    </p>
    <ul>
      <li>One stroke takes {{ SIM_POT_STROKE_SECONDS }} s.</li>
      <li>One cycle takes {{ SIM_POT_PERIOD_SECONDS }} s.</li>
    </ul>
    <p>The clock is the stream's own. Pressing Run starts the schedule again from the top.</p>
    <ManualChart
      :series="schedule"
      :x-min="0"
      :x-max="56"
      :y-min="-100"
      :y-max="0"
      :x-log="false"
      x-label="Seconds into the run"
      y-label="Left gang (dB)"
      caption="One cycle of the shaft. The right gang follows it, with the tracking error below."
    />

    <h2>The law</h2>
    <p>
      The right gang is the left gang plus a constant {{ SIM_POT.mismatchDb }} dB, less a tracking error.
      The constant stands in for the amplifier and the analyzer around a real pot. Their channels are
      never exactly equal.
    </p>
    <p>
      The tracking error grows as the cube of the depth. It is under 0.1 dB down to −23 dB. It is
      {{ errorAt(-50) }} dB at −50 dB and {{ errorAt(-96) }} dB at the end stop. This is the shape of a
      carbon track whose two halves were laid down a little differently.
    </p>
    <p>
      It is deliberately bad enough that the default tolerance of ±1 dB down to −60 dB reads
      <strong>Fail</strong>. You set the tolerance in the <strong>Tolerance</strong> item (View group).
    </p>
    <ManualChart
      :series="curves"
      :markers="toleranceMarkers"
      :x-min="0"
      :x-max="96"
      :y-min="-2"
      :y-max="8"
      :x-log="false"
      x-label="Attenuation (dB below full volume)"
      y-label="Error, left − right (dB)"
      caption="What a run should draw. With a reference the constant mismatch is gone and the curve starts at 0 dB; without one the whole curve sits 0.3 dB lower."
    />
    <p>
      The curve is drawn against the <em>mean</em> of the two gangs' attenuations. That is what the
      measurement puts on its axis. There is no shaft sensor, so the attenuation is all it knows.
    </p>
    <p>
      Against the default −20 dBV tone, the simulator's own noise floor stops the trace at about
      <strong>−80 dB</strong>. Two runs stopped at −79.5 and −82.5 dB. Below that, one channel is within 30 dB of
      its floor. The records are counted but kept off the curve. That is the floor margin doing its job.
    </p>

    <h2>Measured against it</h2>
    <SettingsTable
      :headings="['Reading', 'Value']"
      :rows="[
        ['Reference', 'At Run, 0.00 dB on both channels, the mismatch taken out'],
        ['Error at −30 dB', `+${curveAt(-30)} dB on the curve; the Measurements tab read +0.22 dB`],
        ['Error at −50 dB', `+${curveAt(-50)} dB on the curve; read +0.98 dB`],
        ['Error at −60 dB', `+${curveAt(-60)} dB on the curve; read +1.64 and +1.67 dB in two runs`],
        ['Crosses +1 dB', 'near −50 dB, so the verdict is Fail'],
        ['Followed down to', 'about −80 dB with a −20 dBV tone and the 30 dB margin'],
        ['The second stroke', 'lands on the first: the band round each bin is the noise of a few records'],
      ]"
    />
    <p>
      The curve's figures are a little under the law's at the same number. The curve reads
      {{ curveAt(-60) }} dB at −60 dB, against {{ errorAt(-60) }} for the law. The reason is the axis. It
      is the mean of the two gangs. Where the curve reads −60 dB, the left gang is still at about −59.2.
    </p>
    <p>
      Now set <strong>Measured from</strong> to <strong>None</strong> and run again. Every figure reads
      0.30 dB lower. That difference is the whole case for taking a reference.
    </p>

    <div class="manual-note">
      <p>
        This model is not unity gain. A volume control's job is to attenuate. It is the third exception
        to the simulator's "left input only, unity gain" rule. The impedance fixtures and Phono RIAA
        are the other two. It is safe for the same reason: it only ever attenuates, so it cannot clip the input.
      </p>
      <p>
        The other knobs still act on top of it. Turning <strong>Noise</strong> up or down moves where the
        trace stops. <strong>Crosstalk</strong> also shows on this screen, because it moves the
        left-minus-right difference most where the two gangs differ most.
      </p>
    </div>
  </div>
</template>
