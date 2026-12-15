<script setup lang="ts">
import { benchFromStatus } from '../../wiring/bench'
import LineLevelScene from '../../wiring/scenes/LineLevelScene.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

const soundCard = benchFromStatus({ deviceKind: 'SoundCard', productName: 'Sound card' })
const split = benchFromStatus({ deviceKind: 'Split', splitOutputKind: 'SoundCard', splitInputKind: 'Hardware' })
</script>

<template>
  <div>
    <h1>Run list</h1>

    <p>
      The run list measures a selection of the project's measurements one after another, saves each
      one as a History item, and stops to show how to cable the bench wherever the wiring has to
      change. Open it with the <strong>Run list</strong> button beside <em>New measurement</em>, or
      <strong>Project ▸ Run measurements…</strong>.
    </p>

    <h2>Choosing what runs</h2>
    <p>
      Tick the measurements to run. Each one runs exactly as its own <em>Single</em> or
      <em>Run sweep</em> button would, with its own stored settings — set a measurement up on its
      own screen first, the way you want it measured. The selection and the wiring of each row are
      stored with the project when you press <strong>Start</strong>, so the next run list opens on
      the same selection.
    </p>
    <ul>
      <li>
        <strong>Every result of one run gets the same name</strong>, the timestamp by default, and
        the measurement's own notes. A run of a listed measurement that you had not saved is
        replaced by the list's.
      </li>
      <li>
        <strong>Pot tracking cannot be listed</strong>: it runs until you stop it, while you turn the
        pot. Neither can a Monitor set to run until stopped; give it a duration to list it.
      </li>
      <li>
        <strong>A THD-vs-frequency measurement with further levels</strong> saves each level as its
        own result, as it does on its own screen.
      </li>
    </ul>

    <h2>Wiring</h2>
    <p>
      Each measurement is proposed a wiring from its kind and its settings: an impedance
      measurement the impedance fixture, crosstalk both channels with both outputs loaded, a level
      given as DUT output power a power amplifier with its load, <em>Right channel is
      reference</em> the reference T-piece, and everything else a line-level DUT. The
      <em>Wiring</em> dropdown on each row overrides the proposal; <em>Set wiring for all</em> sets
      every ticked row at once. <em>Custom</em> shows the measurement's own notes instead of a
      figure — write the cabling there.
    </p>
    <p>
      The list runs every measurement sharing a wiring together, in the sidebar's order, and shows
      the wiring before the first group and at every change. The figure is drawn for the bench
      you have: the QA40x front panel, a sound card's line jacks, or for a
      <button type="button" class="manual-link" @click="showPage('split-device')">split bench</button>
      the device that plays on the left and the device that captures on the right. Shorting plugs
      are drawn only on a QA40x's inputs.
    </p>

    <LineLevelScene :bench="soundCard" caption="A line-level DUT on a sound card: the same cables, on the card's jacks." />
    <LineLevelScene :bench="split" caption="The same on a split bench: a sound card plays, a QA40x captures." />

    <h3>Measurements that change the cabling half way</h3>
    <p>
      <button type="button" class="manual-link" @click="showPage('output-impedance')">Output impedance</button>
      (a second load),
      <button type="button" class="manual-link" @click="showPage('input-noise')">input-referred noise</button>
      (the DUT's input shorted) and
      <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button>
      (hot and cold tied together) stop part way and ask for the change, exactly as on their own
      screens; the list shows the same request and a <strong>Continue</strong> button. Each runs
      last in its group, and whatever follows it starts with a prompt to put the bench back.
    </p>

    <h2>While it runs</h2>
    <p>
      The dialog steps aside while a measurement runs, so its chart can be watched, and a green
      strip under the header says which measurement of how many is running.
      <strong>Stop list</strong> there stops the running measurement and runs nothing after it; what
      was already saved stays saved. An oscilloscope measurement waiting for a trigger offers
      <em>Force trigger</em> on the same strip. The sidebar and the project menu are locked for the
      length of the list, and the project cannot be switched from another window either.
    </p>
    <p>
      Any question the list asks — wire the bench, make a runner's change, retry a failure — can be
      put aside with <strong>Hide</strong> (or Esc) to look at the screen or use the status bar; the
      strip then carries the question, with <strong>Show</strong> to bring it back and
      <strong>Continue</strong> to answer it. On the simulator that is how an output-impedance run's
      second load is chosen: hide the request, set <em>Load</em> in the status bar, Continue.
    </p>

    <h2>When a measurement fails</h2>
    <p>
      A measurement that fails — the level not reached, no tone coming back, a setting its panel
      refuses — stops the list with the measurement's own message, and three choices:
      <strong>Retry</strong> runs it again from the start (after fixing a cable, say),
      <strong>Skip</strong> leaves it out and goes on, <strong>Stop list</strong> ends the list.
      A measurement that finishes with a warning line is saved, and the summary shows the warning.
    </p>

    <h2>Afterwards</h2>
    <p>
      The summary lists what was saved, skipped or not run, and
      <strong>Generate project report…</strong> opens the
      <button type="button" class="manual-link" @click="showPage('saving')">project report</button>
      with exactly this run's results ticked.
    </p>
  </div>
</template>
