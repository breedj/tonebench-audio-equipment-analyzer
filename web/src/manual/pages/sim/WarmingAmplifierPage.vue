<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import { SIM_WARM_UP, simWarmUpGainDb, simWarmUpH2Percent, simWarmUpSettleS } from '../../sim/warmUp'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const minutes = (s: number) => s / 60
const span = Array.from({ length: 301 }, (_, i) => i * 2)

const gain = computed<ManualSeries[]>(() => [
  { name: 'Level', points: span.map((t) => [minutes(t), simWarmUpGainDb(t)] as [number, number]), color: 'left' },
])
const h2 = computed<ManualSeries[]>(() => [
  {
    name: 'H2',
    points: span.map((t) => [minutes(t), 20 * Math.log10(simWarmUpH2Percent(t) / 100)] as [number, number]),
    color: 'gain',
  },
])

const levelSettle = simWarmUpSettleS(SIM_WARM_UP.initialGainDb, 0.05)
const levelMarkers: ManualMarker[] = [
  { y: -0.05, label: '−0.05 dB', color: 'amber', dashed: true },
  { x: minutes(levelSettle), label: `settled ±0.05 dB at ${(levelSettle / 60).toFixed(2)} min`, color: 'amber', dashed: true },
]

const h2StartDbc = (20 * Math.log10(SIM_WARM_UP.initialH2Percent / 100)).toFixed(1)
const h2EndDbc = (20 * Math.log10(SIM_WARM_UP.finalH2Percent / 100)).toFixed(1)
</script>

<template>
  <div>
    <h1>Warming amplifier</h1>

    <p>
      This is a DUT that warms up. Its gain starts {{ -SIM_WARM_UP.initialGainDb }} dB low and its second
      harmonic starts at {{ SIM_WARM_UP.initialH2Percent }} %. Both close on their final values: unity
      gain and {{ SIM_WARM_UP.finalH2Percent }} %. They follow one time constant of
      {{ SIM_WARM_UP.timeConstantS }} s. A valve stage does the same as its cathodes and bias settle.
    </p>
    <p>
      It is there for the
      <button type="button" class="manual-link" @click="showPage('monitor')">Monitor</button>
      measurement ("Monitor (warm-up and drift)"). Without it, you could only check that measurement with
      a cold amplifier and an hour of waiting.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Time constant (τ)</td><td>The time a figure takes to close about 63 % of its remaining distance to its final value. Here it is {{ SIM_WARM_UP.timeConstantS }} s.</td></tr>
        <tr><td>Settled</td><td>A figure has settled when every later reading stays within a set tolerance of the newest one.</td></tr>
        <tr><td>H2</td><td>The second harmonic. It is a tone at twice the frequency you play.</td></tr>
        <tr><td>dBc</td><td>A level in decibels against the fundamental (the tone you play).</td></tr>
        <tr><td>THD</td><td>Total harmonic distortion. All the harmonics added together, against the fundamental.</td></tr>
        <tr><td>Cold, warm</td><td>The start of a run, and the end of the warm-up.</td></tr>
      </tbody>
    </table>

    <h2>How to run it</h2>
    <ol>
      <li>Open a <strong>Monitor (warm-up and drift)</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to <strong>Warming amplifier (τ 60 s)</strong>. It is
        under <em>Over time — for the monitor</em>.
      </li>
      <li>
        Open the <strong>Monitor</strong> item on the icon rail (Setup group). Choose the
        <strong>Tone</strong> stimulus. Set <strong>Duration (min)</strong> to 6 or more, or tick
        <strong>Until stopped</strong>.
      </li>
      <li>Press <strong>Run</strong>.</li>
      <li>
        Open the <strong>Figures</strong> item (View group). <strong>Settled within ±</strong> holds the
        tolerance for each figure. The default for the level is 0.05 dB.
      </li>
      <li>Read the <strong>Settled</strong> column on the <strong>Measurements</strong> tab.</li>
    </ol>
    <p>
      The clock is the stream's own, so "switched on" is the stream starting.
      <strong>Pressing Run starts the warm-up again from cold.</strong> So does any other screen's Run.
    </p>
    <p>
      Like every DUT model, it sits on the left input. The right input is the straight wire, which makes
      it the control.
    </p>

    <h2>The law</h2>
    <p>
      Every figure follows the same exponential. So the time a figure takes to come within a tolerance of
      where it ends has a closed form. It is τ·ln(initial error / tolerance).
    </p>
    <p>
      For the level at the Monitor's default ±0.05 dB, that is 60 · ln(20) =
      <strong>{{ levelSettle.toFixed(1) }} s</strong>. The Monitor reads it as about three minutes. It
      reports the first reading, at its interval, that falls inside the tolerance.
    </p>
    <p>
      The Monitor quotes the figure only once the run has held there as long again. <strong>Run it for
      six minutes or more to see the figure.</strong>
    </p>
    <ManualChart
      :series="gain"
      :markers="levelMarkers"
      :x-min="0"
      :x-max="10"
      :y-min="-1.2"
      :y-max="0.2"
      :x-log="false"
      x-label="Minutes after Run"
      y-label="Level re settled (dB)"
      caption="The level a Monitor run should draw against time, re its final value."
    />
    <p>
      The distortion is a square term, <code>x + k·x²</code>. It is sized so the second harmonic is the
      stated percentage at {{ SIM_WARM_UP.referenceLevelDbv }} dBV. It rises one-for-one with level above
      that, as a single-ended stage's does. At the default tone, H2 is {{ h2StartDbc }} dBc cold and
      {{ h2EndDbc }} dBc warm.
    </p>
    <p>
      At another level, the two ends move together. The time constant does not. THD follows H2, because
      there is no other harmonic.
    </p>
    <ManualChart
      :series="h2"
      :x-min="0"
      :x-max="10"
      :y-min="-60"
      :y-max="-30"
      :x-log="false"
      x-label="Minutes after Run"
      y-label="H2 at −20 dBV (dBc)"
      caption="The second harmonic against time. On a dB axis an exponential approach to a non-zero end is not a straight line."
    />

    <h2>What a run measured on the simulator</h2>
    <p>
      An 8-minute run of the Monitor settled at ±0.05 dB at 2 min 57 s. The first H2 reading was
      −34.39 dBc, against −34.38 from the law. Both match the closed form.
    </p>

    <div class="manual-note">
      <p>
        The other knobs still act on this model. <strong>Noise</strong> and <strong>Hum</strong> add to
        the left input after the warm-up. <strong>Harmonics</strong> adds the generator's own stack on
        top of this model's H2. Leave Harmonics off to read the model alone.
      </p>
      <p>
        On any other screen, this model is simply an amplifier a decibel quiet for the first few
        minutes. A THD sweep started straight after Run will show it.
      </p>
    </div>
  </div>
</template>
