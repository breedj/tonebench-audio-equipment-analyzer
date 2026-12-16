<script setup lang="ts">
import CmrrCommonModeScene from '../../../wiring/scenes/CmrrCommonModeScene.vue'
import CmrrDifferentialScene from '../../../wiring/scenes/CmrrDifferentialScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: CMRR</h1>

    <p>
      The measurement needs two cablings of the DUT's balanced input, one per pass. The run pauses
      between them, so you can move the plugs. Only the input side changes. The DUT's output goes to
      the analyzer's input the whole time, exactly as for any
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">line-level DUT</button>.
      The figures draw the left channel. The right channel is the same, on the R connectors.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Balanced input</td><td>An input with two signal wires, hot and cold. It reads the difference between them.</td></tr>
        <tr><td>Hot, cold</td><td>The two signal pins of a balanced input. Cold carries the opposite of hot.</td></tr>
        <tr><td>Differential</td><td>A signal that drives hot and cold in opposite directions. This is the wanted signal.</td></tr>
        <tr><td>Common mode</td><td>A signal that drives hot and cold the same way. A good input rejects it.</td></tr>
        <tr><td>CMRR</td><td>Common-mode rejection ratio. It says, in dB, how much better the input passes differential signals than common-mode ones.</td></tr>
        <tr><td>Shorting plug</td><td>A plug that shorts an input that you do not use, to hold it quiet.</td></tr>
      </tbody>
    </table>

    <h2>First pass: differential</h2>
    <CmrrDifferentialScene />

    <ol>
      <li>
        <strong>Connect OUT L+ to the hot input and OUT L− to the cold one.</strong> Set the
        <strong>output to balanced</strong> in the status bar. The two legs then play opposite halves
        of the level asked for.
      </li>
      <li>
        <strong>Connect the DUT's output to IN L+</strong>, and fit a shorting plug on IN L−.
      </li>
    </ol>
    <div class="manual-note">
      <p>
        If you leave the output unbalanced, tie the cold input to ground instead. Leave OUT L− free.
        The DUT is then driven single-ended, which is what most sources do to a balanced input anyway.
      </p>
    </div>

    <h2>Second pass: common mode</h2>
    <CmrrCommonModeScene />

    <ol>
      <li>
        <strong>Tie hot and cold together.</strong> Use a Y lead, or a short link across the two pins
        of the plug. <strong>Drive the tied pair from OUT L+.</strong>
      </li>
      <li>
        <strong>Unplug OUT L−.</strong>
      </li>
      <li>
        <strong>Leave the shield and ground exactly as they were.</strong> Moving them moves the
        common-mode path, which is part of what you measure.
      </li>
      <li>
        <strong>Leave the balanced output setting alone.</strong> You cannot change it while a run is
        active anyway. With it on, OUT L+ plays 6.02 dB below the level asked for. The run already
        allows for that.
      </li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>
          Tie hot and cold together only for the second pass, and drive the tied pair from OUT L+
          alone. Never leave OUT L− connected to it. With the output balanced, OUT L− plays the opposite of OUT L+. The two outputs would then work against each other.
        </strong>
      </p>
    </div>

    <h2>The imbalance test</h2>
    <p>
      A CMRR measured with both legs driven from a stiff source shows the best case. It shows how well
      the input rejects at its best. Real sources are not symmetrical. So a common variant repeats the measurement with a
      small resistor in series with one leg, in both passes. 10 Ω is usual.
    </p>
    <p>
      The difference between the two runs shows how quickly the rejection falls when the source
      impedances of the legs differ. That is where inputs differ most. Run the measurement twice, and
      compare the two runs in the History tab.
    </p>

    <p>
      The
      <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button>
      page explains what the measurement does with all this.
    </p>
  </div>
</template>
