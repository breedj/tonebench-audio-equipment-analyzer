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
      A dual-gang volume control that turns <strong>itself</strong>. The real
      <button type="button" class="manual-link" @click="showPage('pot-tracking')">potentiometer tracking</button>
      measurement is made while a hand turns the shaft, and the simulator has no hand: so the shaft
      follows a fixed schedule, every point of which is known, and the two gangs differ by a known
      law. It is the one model that sits on <em>both</em> inputs — every other one sits on the left so
      that a ratio of the two can divide it out, and here the ratio of the two is the measurement.
    </p>
    <p>
      Pick it in the status bar as <strong>Stereo pot (turns itself)</strong>, under
      <em>Stereo — both channels at once</em>. It does nothing for any other measurement but
      attenuate both channels, which on most screens just looks like a DUT that keeps going quiet.
    </p>

    <h2>The schedule</h2>
    <p>
      Every acquisition starts at full volume and rests there for {{ SIM_POT.holdTopSeconds }} s —
      long enough for a run to take its reference — then turns down at {{ SIM_POT.rateDbPerSecond }} dB
      a second to the end stop at {{ SIM_POT.endStopDb }} dB, rests {{ SIM_POT.holdBottomSeconds }} s
      and comes back up the same way: {{ SIM_POT_STROKE_SECONDS }} s a stroke and
      {{ SIM_POT_PERIOD_SECONDS }} s a cycle. The clock is the stream's own, so pressing Run starts the
      schedule again from the top.
    </p>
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
      The right gang is the left gang plus a constant {{ SIM_POT.mismatchDb }} dB — standing in for
      the amplifier and the analyzer around a real pot, whose channels are never exactly equal — less
      a tracking error that grows as the cube of the depth: under 0.1 dB to −23 dB,
      {{ errorAt(-50) }} dB at −50 dB and {{ errorAt(-96) }} dB at the end stop. The shape of a
      carbon track whose two halves were laid down a little differently, and deliberately bad enough
      that the default tolerance of ±1 dB down to −60 dB reads <strong>Fail</strong>.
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
      The curve is drawn against the <em>mean</em> of the two gangs' attenuations, which is what the
      measurement puts on its axis — there is no shaft sensor, so the attenuation is all it knows.
      Against the default −20 dBV tone the simulator's own noise floor stops the trace at about
      <strong>−80 dB</strong> (−79.5 and −82.5 dB in two runs). Below that, one channel is within 30 dB
      of its floor, and the records are counted but kept off the curve: the floor margin doing its job.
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
      The curve's figures are a little under the law's at the same number — {{ curveAt(-60) }} dB at
      −60 dB against {{ errorAt(-60) }} — because the axis is the mean of the two gangs, and where the
      curve reads −60 dB the left gang is still at about −59.2. Set <strong>Reference</strong> to <strong>None</strong> and the same run
      reads every figure 0.30 dB lower; that difference is the whole case for taking a reference.
    </p>

    <div class="manual-note">
      <p>
        Not unity gain, by definition — a volume control's job is to attenuate — and so the second
        exception to the simulator's unity-gain rule after the impedance fixtures, and safe for the
        same reason: it only ever attenuates, so it cannot clip the input. The other knobs still act
        on top of it, so turning <strong>Noise</strong> up or down moves where the trace stops.
      </p>
    </div>
  </div>
</template>
