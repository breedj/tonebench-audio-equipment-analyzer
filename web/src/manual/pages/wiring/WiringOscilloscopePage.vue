<script setup lang="ts">
import WiringDiagram from '../../../wiring/WiringDiagram.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: the oscilloscope</h1>

    <p>
      The scope measures whatever is on an input. So any wiring in this manual will do. You can use a
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">loopback</button>,
      a
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">line-level DUT</button>,
      or a
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">power amplifier</button>
      through its divider. (A DUT is the device under test, the gear you measure.)
    </p>
    <p>
      One thing is worth wiring differently: the <em>second</em> input. On a scope, it helps to see
      the stimulus on the picture beside the response. That is worth one extra cable.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Stimulus</td><td>The signal the analyzer sends into the DUT.</td></tr>
        <tr><td>Reference</td><td>A copy of the stimulus on a second input. You compare the DUT's output with it.</td></tr>
        <tr><td>BNC tee</td><td>A BNC connector with three legs. It splits one signal into two cables.</td></tr>
        <tr><td>AC-coupled</td><td>The input blocks steady DC voltage. Only changing signals pass.</td></tr>
        <tr><td>Trigger</td><td>The event that starts a capture. The scope waits for it before it draws.</td></tr>
        <tr><td>Rise time</td><td>How long an edge takes to climb from 10 % to 90 % of its height.</td></tr>
      </tbody>
    </table>

    <h2>The reference leg</h2>

    <WiringDiagram
      :terminate="['in-l-', 'in-r-']"
      :height="380"
      alt="Output L plus drives the device under test and also goes to Input R plus; the device's output returns to Input L plus. Both minus inputs carry shorting plugs."
      caption="One cable out, one back, and a tee from the same output to the right input."
    >
      <template #default="{ cable, link }">
        <rect x="200" y="300" width="290" height="60" rx="4" class="w-block-fill" />
        <text x="345" y="328" text-anchor="middle" class="w-label">Device under test</text>
        <text x="345" y="345" text-anchor="middle" class="w-note">amplifier, filter, stage…</text>

        <path class="w-cable w-drive" :d="cable('out-l+', 300, [242, 300])" />
        <path class="w-cable w-measure" :d="cable('in-l+', 300, [445, 300])" />
        <path class="w-cable w-drive" :d="link('out-l+', 'in-r+', 215)" />
        <circle cx="242" cy="300" r="3" class="w-node" />
        <circle cx="445" cy="300" r="3" class="w-node" />

        <text x="250" y="262" class="w-label w-drive">Drive</text>
        <text x="453" y="262" class="w-label w-measure">Measure</text>
        <text x="345" y="205" text-anchor="middle" class="w-note w-drive">
          Reference: what went in
        </text>
      </template>
    </WiringDiagram>

    <ol>
      <li><strong>Connect OUT L+</strong> to the DUT's input, through a BNC tee.</li>
      <li><strong>Connect the tee's other leg</strong> to <strong>IN R+</strong>. This is the reference.</li>
      <li><strong>Connect the DUT output</strong> to <strong>IN L+</strong>.</li>
      <li>
        <strong>Fit shorting plugs on IN L− and IN R−.</strong> Fit both, as always. An open − leg
        costs about 33 dB of noise floor. See
        <button type="button" class="manual-link" @click="showPage('wiring-basics')">
          Connections and cables
        </button>.
      </li>
    </ol>

    <p>
      In the Acquisition panel, tick <strong>Left</strong> and <strong>Right</strong> under
      <strong>Channels</strong>. The scope then captures, draws and measures both traces together.
      The difference between them is the DUT. You can read it directly:
    </p>
    <ul>
      <li>the delay through the DUT;</li>
      <li>the inversion, if it has one;</li>
      <li>which half of the wave clips first;</li>
      <li>how an edge changes shape on the way through.</li>
    </ul>

    <h3>Levels</h3>
    <p>
      The two inputs share one range. The app chooses it for the louder input. With a DUT that has
      gain, that is the output. The reference then sits well down the range. That is fine for looking
      at it and poor for measuring it.
    </p>
    <p>
      If the reference matters more than the output, drive harder and attenuate the output instead.
      The
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">power amplifier</button>
      page describes the same trade.
    </p>

    <h2>Two things this wiring cannot give you</h2>
    <ul>
      <li>
        <strong>DC.</strong> The inputs are AC-coupled, with a corner near 0.2 Hz. A step of DC moves
        the trace for about a second. Then it drifts back to where it was. A bias voltage, a rail, or
        an offset at a speaker terminal all read as zero here after a moment. On a quiet input, the
        <strong>Mean</strong> reading is the analyzer's own few millivolts of residual offset. It is
        not the DUT's. Use a multimeter for DC.
      </li>
      <li>
        <strong>A fast edge of its own making.</strong> The analyzer's DAC rolls off near 86 kHz. So
        the squarest square it can play rises in about 4 µs. That is roughly one sample at 192 kS/s.
        A rise time measured from it is the analyzer's own, unless the DUT is slower than about
        1 V/µs. With the reference leg wired as above, you can at least see <em>both</em> edges and
        compare them. That is the honest version of the measurement.
      </li>
    </ul>

    <h2>Looking at something the analyzer did not make</h2>
    <p>
      The analyzer has no trigger socket and no external trigger input. The second channel is a good
      substitute.
    </p>
    <ol>
      <li>Put the signal you want to trigger on into the right input.</li>
      <li>In the Trigger panel, set <strong>Source</strong> to <strong>Right</strong>.</li>
      <li>Watch the left trace.</li>
    </ol>
    <p>
      This covers most of what an external trigger is for. Examples are a sync pulse, a gate, or the
      other half of a stereo pair. The wiring rule is the usual one. Whatever you connect, the unused
      − inputs keep their plugs.
    </p>

    <div class="manual-warning">
      <p>
        <strong>
          Nothing in this app is a high-voltage instrument. The input range tops out at 42 dBV, about
          126 V rms. A speaker terminal on a large amplifier will exceed that at full output. Use the
          divider from the
          <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
            power amplifier
          </button>
          page.
        </strong>
      </p>
    </div>
    <p>
      Then tell the app about the divider. The trace then reads in the DUT's own volts.
    </p>
    <ol>
      <li>Press the <strong>external gain</strong> badge on the status bar.</li>
      <li>Pick <strong>10:1</strong>. Or type the figure, if your divider is something else.</li>
      <li>When the divider comes off, press <strong>1:1</strong>.</li>
    </ol>
    <div class="manual-warning">
      <p>
        <strong>
          Always press 1:1 when the divider comes off. A stored gain nobody remembers setting makes
          every level in the app wrong by its whole size. Nothing on screen contradicts it.
        </strong>
      </p>
    </div>
  </div>
</template>
