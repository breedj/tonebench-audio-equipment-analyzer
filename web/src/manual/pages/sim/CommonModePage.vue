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
      This model is a balanced input with its hot and cold wires tied together and driven alike. What
      leaks through is its common-mode gain. That gain is {{ SIM_COMMON_MODE.gainDb }} dB at low
      frequencies. It rises 6 dB an octave above {{ SIM_COMMON_MODE.zeroHz / 1000 }} kHz. A real input's
      rejection falls with frequency the same way, as the capacitances of its two legs stop matching.
    </p>
    <p>
      It is there for the
      <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button>
      measurement ("Common-mode rejection (CMRR)").
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Balanced input</td><td>An input with a hot and a cold wire. It reads the difference between them.</td></tr>
        <tr><td>Common mode</td><td>A signal that appears on both wires alike. A good balanced input rejects it.</td></tr>
        <tr><td>Differential</td><td>A signal that appears on the two wires with opposite signs. This is the wanted signal.</td></tr>
        <tr><td>CMRR</td><td>Common-mode rejection ratio. It is the differential gain divided by the common-mode gain, in dB. Higher is better.</td></tr>
        <tr><td>Zero, pole</td><td>The two corner frequencies of a first-order filter. Here the zero is at {{ SIM_COMMON_MODE.zeroHz / 1000 }} kHz. The pole is at {{ SIM_COMMON_MODE.poleHz / 1000 }} kHz.</td></tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency the analyzer can capture.</td></tr>
        <tr><td>Prewarped</td><td>Adjusted so a chosen frequency (here 1 kHz) lands exactly where the analog filter puts it.</td></tr>
      </tbody>
    </table>

    <h2>How to run it</h2>
    <p>
      The simulator cannot see a cable. So the re-cabling the measurement asks for at its pause is a model
      switch.
    </p>
    <ol>
      <li>Open a <strong>Common-mode rejection (CMRR)</strong> measurement.</li>
      <li>
        In the status bar, set <strong>DUT</strong> to
        <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>.
        Run the differential pass on it.
      </li>
      <li>
        When the run pauses, set <strong>DUT</strong> to <strong>Balanced input, common mode</strong>. It
        is under <em>Balanced input — for CMRR</em>.
      </li>
      <li>Press <strong>Continue</strong>.</li>
    </ol>
    <p>Like every DUT model, this one sits on the left input.</p>

    <h2>What a run reads</h2>
    <p>
      The model is a first-order section. It has a zero at {{ SIM_COMMON_MODE.zeroHz / 1000 }} kHz. It has
      a pole at {{ SIM_COMMON_MODE.poleHz / 1000 }} kHz. It goes through a bilinear transform prewarped at
      the zero.
    </p>
    <ul>
      <li>It is exact at 1 kHz.</li>
      <li>
        It is <strong>steeper than the analog curve near Nyquist</strong>. At 48 kHz, the CMRR reads
        35.2 dB at 20 kHz. An analog input with the same corner would read 44.
      </li>
      <li>At 192 kHz, the two agree to half a decibel across the audio band.</li>
    </ul>
    <p>
      A run measured on the model reads the curve below to the hundredth of a decibel. Measured at 50 Hz,
      1.46 kHz and 20 kHz at 48 kHz, it read 70.0, 65.01 and 35.20 dB.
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
        <strong>Noise</strong> and <strong>Hum</strong> add to the input after the model. So the
        common-mode pass reads its residue on top of the simulator's floor. At the default 0 dBV drive,
        the residue is well clear of the floor and no point is a bound. The run on which the chart above
        was checked had none.
      </p>
    </div>
  </div>
</template>
