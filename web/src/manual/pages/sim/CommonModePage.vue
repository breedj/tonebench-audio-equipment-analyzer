<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import { SIM_COMMON_MODE, simCmrrDb } from '../../sim/commonMode'
import { useManual } from '../../useManual'

const { showPage } = useManual()

const span = Array.from({ length: 241 }, (_, i) => 20 * 10 ** (i / 80))

const series = computed<ManualSeries[]>(() => [
  { name: 'At 48 kHz', points: span.filter((f) => f < 0.95 * 24000).map((f) => [f, simCmrrDb(f, 48000)] as [number, number]), color: 'left' },
  { name: 'At 192 kHz', points: span.map((f) => [f, simCmrrDb(f, 192000)] as [number, number]), color: 'gain' },
])

const markers: ManualMarker[] = [{ x: SIM_COMMON_MODE.zeroHz, label: 'zero at 1 kHz', color: 'grey', dashed: true }]
</script>

<template>
  <div>
    <h1>Balanced input, common mode</h1>

    <p>
      A balanced input with its hot and cold tied together and driven alike: what leaks through is its
      common-mode gain, {{ SIM_COMMON_MODE.gainDb }} dB at low frequencies and rising 6 dB an octave
      above {{ SIM_COMMON_MODE.zeroHz / 1000 }} kHz, the way a real input's rejection falls with
      frequency as the capacitances of its two legs stop matching. It is there for the
      <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button> measurement.
    </p>
    <p>
      The simulator cannot see a cable, so the re-cabling the measurement asks for at its pause is a
      model switch: run the differential pass on
      <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>,
      and at the pause pick <strong>Balanced input, common mode</strong>, under
      <em>Balanced input — for CMRR</em>, before pressing Continue. Like every DUT model it sits on the
      left input.
    </p>

    <h2>What a run reads</h2>
    <p>
      The section is first order, a zero at {{ SIM_COMMON_MODE.zeroHz / 1000 }} kHz and a pole at
      {{ SIM_COMMON_MODE.poleHz / 1000 }} kHz, through a bilinear transform prewarped at the zero. So it
      is exact at 1 kHz and <strong>steeper than the analog curve near Nyquist</strong>: at 48 kHz the
      CMRR reads 35.2 dB at 20 kHz where an analog input with the same corner would read 44. At
      192 kHz the two agree to half a decibel across the audio band. A run measured on the model reads
      the curve below to the hundredth of a decibel.
    </p>
    <ManualChart
      :series="series"
      :markers="markers"
      :x-min="20"
      :x-max="20000"
      :y-min="30"
      :y-max="80"
      x-label="Frequency (Hz)"
      y-label="CMRR (dB)"
      caption="The CMRR a run reads on the model after a differential pass on Straight wire, sampled at 48 and 192 kHz."
    />

    <div class="manual-note">
      <p>
        Noise and Hum add to the input after the model, so the common-mode pass reads its residue on
        top of the simulator's floor. At the default 0 dBV drive the residue is well clear of it and no
        point is a bound; the run on which the chart above was checked had none.
      </p>
    </div>
  </div>
</template>
