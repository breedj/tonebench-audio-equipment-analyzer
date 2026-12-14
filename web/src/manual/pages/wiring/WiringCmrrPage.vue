<script setup lang="ts">
import WiringDiagram from '../../components/WiringDiagram.vue'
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
    <WiringDiagram
      :terminate="['in-l-']"
      :height="400"
      alt="Output L plus to the DUT's hot input and Output L minus to its cold input; the DUT's output to Input L plus."
      caption="The DUT driven as it is used: hot from OUT+, cold from OUT−."
    >
      <template #default="{ cable }">
        <rect x="220" y="250" width="200" height="80" rx="4" class="w-block-fill" />
        <text x="320" y="296" text-anchor="middle" class="w-label">DUT</text>
        <text x="320" y="312" text-anchor="middle" class="w-note">balanced input</text>
        <text x="252" y="244" text-anchor="end" class="w-note">hot</text>
        <text x="308" y="244" class="w-note">cold</text>

        <path class="w-cable w-drive" :d="cable('out-l+', 200, [260, 250])" />
        <path class="w-cable w-drive" :d="cable('out-l-', 216, [300, 250])" />
        <text x="306" y="210" class="w-label w-drive">Drive</text>

        <path class="w-cable w-measure" :d="cable('in-l+', 0, [420, 290], { arrive: 'side' })" />
        <text x="430" y="282" class="w-note">output</text>

        <text x="320" y="375" text-anchor="middle" class="w-note">
          The DUT's ground to the cable shields.
        </text>
      </template>
    </WiringDiagram>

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
    <WiringDiagram
      :terminate="['in-l-']"
      :height="400"
      alt="Output L plus to a junction feeding both the DUT's hot and cold inputs; Output L minus unconnected; the DUT's output to Input L plus."
      caption="Hot and cold tied together and driven from OUT+ alone."
    >
      <template #default="{ cable, path }">
        <rect x="220" y="250" width="200" height="80" rx="4" class="w-block-fill" />
        <text x="320" y="296" text-anchor="middle" class="w-label">DUT</text>
        <text x="320" y="312" text-anchor="middle" class="w-note">balanced input</text>
        <text x="252" y="244" text-anchor="end" class="w-note">hot</text>
        <text x="308" y="244" class="w-note">cold</text>

        <path class="w-cable w-drive" :d="cable('out-l+', 216, [280, 216])" />
        <circle cx="280" cy="216" r="3.2" class="w-node" />
        <path class="w-thin" :d="path([[280, 216], [260, 216], [260, 250]])" />
        <path class="w-thin" :d="path([[280, 216], [300, 216], [300, 250]])" />
        <text x="306" y="208" class="w-label w-drive">Both legs</text>

        <path class="w-cable w-measure" :d="cable('in-l+', 0, [420, 290], { arrive: 'side' })" />
        <text x="430" y="282" class="w-note">output</text>

        <text x="320" y="375" text-anchor="middle" class="w-note">
          OUT L− unplugged. The shield and ground stay as they were.
        </text>
      </template>
    </WiringDiagram>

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
