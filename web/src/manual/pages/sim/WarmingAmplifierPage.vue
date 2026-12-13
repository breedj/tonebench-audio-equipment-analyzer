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
      A DUT that warms up. Its gain starts {{ -SIM_WARM_UP.initialGainDb }} dB low and its second
      harmonic at {{ SIM_WARM_UP.initialH2Percent }} %, and both close on their final values —
      unity gain and {{ SIM_WARM_UP.finalH2Percent }} % — with one time constant of
      {{ SIM_WARM_UP.timeConstantS }} s, the way a valve stage's do as its cathodes and its bias
      settle. It is there for the
      <button type="button" class="manual-link" @click="showPage('monitor')">Monitor</button>
      measurement, which otherwise could only be checked with a cold amplifier and an hour.
    </p>
    <p>
      Pick it in the status bar as <strong>Warming amplifier (τ 60 s)</strong>, under
      <em>Over time — for the monitor</em>. The clock is the stream's own, so "switched on" is the
      stream starting: <strong>pressing Run starts the warm-up again from cold</strong>, and so does
      any other screen's Run. Like every DUT model it sits on the left input; the right one is the
      straight wire, which makes it the control.
    </p>

    <h2>The law</h2>
    <p>
      Every figure is the same exponential, so the time any of them takes to come within a tolerance
      of where it ends is τ·ln(initial error / tolerance) in closed form. For the level at the
      Monitor's default ±0.05 dB that is 60 · ln(20) = <strong>{{ levelSettle.toFixed(1) }} s</strong>,
      which the Monitor reads as about three minutes, on whichever reading of its interval first
      falls inside — and quotes only once the run has held there as long again, so run it for six
      minutes or more to see the figure.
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
      The distortion is a square term, <code>x + k·x²</code>, sized so the second harmonic is the
      stated percentage at {{ SIM_WARM_UP.referenceLevelDbv }} dBV and rises one-for-one with level
      above it, as a single-ended stage's does: H2 {{ h2StartDbc }} dBc cold, {{ h2EndDbc }} dBc
      warm, at the default tone. At another level the two ends move together, and the time constant
      does not. THD follows H2, there being no other harmonic.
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

    <div class="manual-note">
      <p>
        The other knobs still act on it: Noise and Hum add to the left input after the warm-up, and
        <strong>Harmonics</strong> adds the generator's own stack on top of this model's H2 — leave it
        off to read the model alone. On any other screen the model is simply an amplifier a decibel
        quiet for the first few minutes, which a THD sweep started straight after Run will show.
      </p>
    </div>
  </div>
</template>
