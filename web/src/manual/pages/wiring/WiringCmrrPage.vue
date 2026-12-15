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
      The measurement needs two cablings of the DUT's balanced input, one per pass, and the run pauses
      between them so you can move the plugs. Only the input side changes: the DUT's output goes to
      the analyzer's input the whole time, exactly as for any
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">line-level DUT</button>.
      The left channel is drawn; the right is the same on the R connectors.
    </p>

    <h2>First pass: differential</h2>
    <CmrrDifferentialScene />

    <ul>
      <li>
        <strong>OUT L+ to the hot input, OUT L− to the cold one</strong>, with the
        <strong>output set to balanced</strong> in the status bar, so the two legs play opposite halves
        of the level asked for. With the output left unbalanced, tie the cold input to ground instead
        and leave OUT L− free: the DUT is then driven single-ended, which is what most sources do to a
        balanced input anyway.
      </li>
      <li><strong>The DUT's output to IN L+</strong>, and a shorting plug on IN L−.</li>
    </ul>

    <h2>Second pass: common mode</h2>
    <CmrrCommonModeScene />

    <ul>
      <li>
        <strong>Hot and cold tied together</strong> — a Y lead, or a short link across the two pins of
        the plug — and <strong>driven from OUT L+</strong>. Unplug OUT L−.
      </li>
      <li>
        <strong>Leave the shield and ground exactly as they were.</strong> Moving them moves the
        common-mode path, which is part of what is being measured.
      </li>
      <li>
        <strong>Leave the balanced output setting alone.</strong> It cannot be changed while a run is
        active anyway; with it on, OUT L+ plays 6.02 dB below the level asked for, and the run already
        allows for that.
      </li>
    </ul>

    <h2>The imbalance test</h2>
    <p>
      A CMRR measured with both legs driven from a stiff source says how well the input rejects in the
      best case. Real sources are not symmetrical, so a common variant repeats the measurement with a
      small resistor — 10 Ω is usual — in series with one leg in both passes. The difference between
      the two runs is how quickly the rejection falls when the legs' source impedances differ, which
      is where inputs differ most. Run it twice and compare the two from History.
    </p>

    <p>
      What the measurement does with all this is on the
      <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button> page.
    </p>
  </div>
</template>
