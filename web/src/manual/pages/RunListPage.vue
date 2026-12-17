<script setup lang="ts">
import { benchFromStatus } from '../../wiring/bench'
import LineLevelScene from '../../wiring/scenes/LineLevelScene.vue'
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

const soundCard = benchFromStatus({ deviceKind: 'SoundCard', productName: 'Sound card' })
const split = benchFromStatus({ deviceKind: 'Split', splitOutputKind: 'SoundCard', splitInputKind: 'Hardware' })

// What the list does for each measurement in its running order. The first box repeats only where
// the wiring changes, and the pause for a re-cable happens inside the "wait" box.
const oneRun = `flowchart TD
  A["Wiring prompt<br/>(only where the wiring changes)"] --> B["Open the measurement<br/>and start it"]
  B --> C["Wait for it to end<br/>(it may pause for a cabling change)"]
  C --> D{"Did it finish?"}
  D -->|No| E["Retry, Skip or Stop list"]
  E -->|Retry| B
  E -->|Skip| G
  D -->|Yes| F["Save the result<br/>under the run name"]
  F --> G{"More measurements?"}
  G -->|Yes| A
  G -->|No| H["Summary"]`
</script>

<template>
  <div>
    <h1>Run list</h1>

    <p>
      The run list measures several of the project's measurements, one after another. It saves each
      one as a History item. It stops to show you how to cable the bench wherever the wiring has to
      change.
    </p>
    <p>
      Open it with the <strong>Run list</strong> button under <em>New measurement</em> in the
      measurement list. Or choose <strong>Project ▸ Run measurements…</strong>. The menu item sits
      between <em>Properties…</em> and <em>Report…</em>. For the list and the menu, see
      <button type="button" class="manual-link" @click="showPage('user-interface')">The user interface</button>.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test: the gear you measure.</td></tr>
        <tr><td>Wiring</td><td>How the cables join the analyzer and the DUT. The list calls one arrangement a wiring.</td></tr>
        <tr><td>Group</td><td>Measurements that share one wiring. They run together.</td></tr>
        <tr><td>History item</td><td>A saved result. You find it in the History tab of the results drawer.</td></tr>
        <tr><td>Strip</td><td>The green bar under the header. It shows where the list is while a measurement runs.</td></tr>
        <tr><td>Shorting plug</td><td>A plug that joins an input's two pins, so the input reads zero.</td></tr>
        <tr><td>T-piece</td><td>A cable splitter. It sends one output to two places.</td></tr>
        <tr><td>Reference</td><td>A copy of the signal sent to the right input, so the analyzer can compare it with the DUT's output.</td></tr>
      </tbody>
    </table>

    <h2>Run several measurements in a row</h2>
    <ol>
      <li>
        Set up each measurement on its own screen first. The list uses the settings stored with each
        measurement. Make sure each one runs the way you want.
      </li>
      <li>
        Open the run list. The button is greyed out while a measurement runs, and when the project
        has no measurements. The menu item is greyed out while the app is busy, and when no project is open.
      </li>
      <li>Tick the measurements to run. <strong>Select all</strong> ticks every row you may list. <strong>None</strong> clears them.</li>
      <li>Check the wiring button on each row. It shows a small picture of the cabling. Press it to choose another wiring where the proposal is wrong.</li>
      <li>Read the <em>Running order</em> card. It shows the groups and how many wiring prompts you will see.</li>
      <li>Check the <em>Result name</em>. Every result of this run gets that name.</li>
      <li>
        Press <strong>Start</strong>. If the open measurement has unsaved changes, the app asks once
        whether to discard them.
      </li>
      <li>When a <em>Wire the bench</em> prompt appears, cable the bench as shown. Then press <strong>Continue</strong>.</li>
      <li>Watch the strip while each measurement runs. Press <strong>Stop list</strong> if you need to end the list.</li>
      <li>Answer any question the list asks: a pause, or a failure.</li>
      <li>
        Read the summary at the end. Press <strong>Generate project report…</strong> to print the
        results, or <strong>Close</strong>.
      </li>
    </ol>

    <ManualShot
      shot="ui-run-list"
      :width="1030"
      :height="758"
      alt="The Run list dialog: a list of measurements with tick boxes and a wiring button with a small picture for each, the running order, a result name box, and Cancel and Start buttons."
      caption="The run list. Tick the measurements, choose the wiring, and press Start."
    />

    <h2>What happens to each measurement</h2>
    <p>
      The list works through the running order. For each measurement it follows the chart below.
    </p>
    <ManualDiagram
      :chart="oneRun"
      label="Flowchart of one measurement in the run list: a wiring prompt where the wiring changes, open and start the measurement, wait for it to end, check whether it finished, retry or skip if not, save the result under the run name, then go on to the next measurement or show the summary."
      caption="One measurement in the list. The wiring prompt appears only where the wiring changes."
    />

    <h2>Choosing what runs</h2>
    <p>
      Tick the measurements to run. Each one runs exactly as its own <em>Single</em> or
      <em>Run sweep</em> button would. It uses its own stored settings. Set a measurement up on its
      own screen first, the way you want it measured.
    </p>
    <p>
      The selection and the wiring of each row are stored with the project when you press
      <strong>Start</strong>. The next run list opens on the same selection.
    </p>
    <p>
      A measurement that cannot be listed is greyed out. Its row says why. If the project has no
      measurements, the dialog says so.
    </p>
    <ul>
      <li>
        <strong>Every result of one run gets the same name.</strong> The default is the date and
        time. Each result also keeps the measurement's own notes.
      </li>
      <li>
        A run of a listed measurement that you had not saved is replaced by the list's.
      </li>
      <li>
        <strong>Pot tracking cannot be listed.</strong> It runs until you stop it, while you turn
        the pot by hand.
      </li>
      <li>
        A <strong>Monitor</strong> set to run until stopped cannot be listed either. Give it a
        duration to list it.
      </li>
      <li>
        A <strong>THD-vs-frequency</strong> measurement with further levels saves each level as its
        own result, as it does on its own screen.
      </li>
    </ul>

    <h2>Wiring</h2>
    <p>
      Each measurement is proposed a wiring from its kind and its settings. The wiring button on
      each row shows the proposal as <em>Automatic</em>, with the name of the wiring under it.
    </p>
    <p>To choose another wiring:</p>
    <ol>
      <li>Press the wiring button on the row. The <em>Connection</em> dialog opens.</li>
      <li>
        Look at the pictures. Each one draws the analyzer on the left, the device in the middle and
        the cables. <strong>Orange</strong> is the analyzer's output, <strong>blue</strong> goes to
        input L and <strong>red</strong> goes to input R. A dashed red cable is the reference loop.
      </li>
      <li>Press the card you want. A tick appears on it, and the <em>Selected</em> chip names it.</li>
      <li>Press <strong>Apply</strong>. <strong>Cancel</strong> keeps the old wiring.</li>
    </ol>
    <p>
      The cards sit under six headings: <em>Automatic</em>, <em>Line level</em>,
      <em>Power amplifiers</em>, <em>Fixtures &amp; tests</em>, <em>Sources</em> and <em>Custom</em>.
      The <em>Automatic</em> card puts the row back on its proposal.
    </p>
    <p>
      <em>Set wiring for all…</em> opens the same dialog for every ticked row at once. It has no
      card ticked to begin with, and <strong>Apply</strong> stays off until you pick one.
    </p>

    <h3>What the list proposes</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>The measurement</th><th>The proposed wiring</th></tr>
      </thead>
      <tbody>
        <tr><td>Impedance</td><td>Impedance fixture</td></tr>
        <tr><td>Crosstalk</td><td>Both channels, both outputs loaded</td></tr>
        <tr><td>Output impedance</td><td>Output impedance: two loads, looped reference</td></tr>
        <tr><td>CMRR</td><td>Balanced input (CMRR)</td></tr>
        <tr><td>Wow &amp; flutter, source <em>Play tone</em></td><td>Tape deck</td></tr>
        <tr><td>Wow &amp; flutter, source <em>Play file</em></td><td>Loopback</td></tr>
        <tr><td>Wow &amp; flutter, any other source</td><td>Turntable through a phono stage</td></tr>
        <tr>
          <td>Any other kind, level given as DUT output power</td>
          <td>Power amplifier with load</td>
        </tr>
        <tr>
          <td>Any other kind, <em>Right channel is reference</em> on (or an impulse response with the right channel as reference)</td>
          <td>Line-level DUT, right input as reference. With DUT output power: Power amplifier, right input as reference.</td>
        </tr>
        <tr><td>Everything else</td><td>Line-level DUT</td></tr>
      </tbody>
    </table>
    <p>
      The dialog also offers <em>Loopback</em> and <em>Custom — see the measurement’s notes</em>.
      <em>Custom</em> shows the measurement's own notes instead of a figure. Write the cabling there.
    </p>

    <h3>The order of the list</h3>
    <p>
      The list runs every measurement that shares a wiring together, in the sidebar's order. It shows
      the wiring before the first group and at every change. The <em>Running order</em> card lists the
      groups before you start.
    </p>
    <p>
      The figure is drawn for the bench you have. That is the QA40x front panel or a sound card's
      line jacks. For a
      <button type="button" class="manual-link" @click="showPage('split-device')">split bench</button>,
      it shows the playing device on the left and the capturing device on the right. Shorting plugs are
      drawn only on a QA40x's inputs.
    </p>

    <LineLevelScene :bench="soundCard" caption="A line-level DUT on a sound card: the same cables, on the card's jacks." />
    <LineLevelScene :bench="split" caption="The same on a split bench: a sound card plays, a QA40x captures." />

    <p>The wiring prompt shows:</p>
    <ul>
      <li>
        <em>Wiring n of m</em> and a short description of your bench;
      </li>
      <li>the name of the wiring and one or two sentences that say what to connect;</li>
      <li>the figure, or the measurement's own notes for <em>Custom</em>;</li>
      <li>a <em>Runs with this wiring</em> card that lists the measurements this wiring serves.</li>
    </ul>
    <p>
      On the simulator the prompt adds a sentence. It says the simulator needs no cabling. The figure
      shows how a real bench would be wired. With <em>Custom</em>, the prompt prints each
      measurement's notes, or says it has none.
    </p>
    <div class="manual-warning">
      <p><strong>For a power amplifier, fit the load before you switch on.</strong></p>
    </div>

    <h3>Measurements that change the cabling half way</h3>
    <p>
      Three measurements stop part way and ask for a change, exactly as on their own screens:
    </p>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('output-impedance')">Output impedance</button>
        (a second load);
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('input-noise')">input-referred noise</button>
        (the DUT's input shorted);
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('cmrr')">CMRR</button>
        (hot and cold tied together).
      </li>
    </ul>
    <p>
      The list shows the same request and a <strong>Continue</strong> button. The dialog is titled
      with the measurement's name and "needs you". Each of these runs last in its group. The
      measurement that follows it in the same group starts with a prompt titled
      <strong>Put the bench back</strong>. That prompt says which measurement changed the cabling.
      The <em>Running order</em> card marks such a group with "again" after the wiring's name.
    </p>

    <h2>While it runs</h2>
    <p>
      The dialog steps aside while a measurement runs, so you can watch its chart. A green strip
      under the header says which measurement of how many is running. It also says what it is doing:
      <em>Opening</em>, <em>Starting</em>, the screen's own status, or <em>Saving</em>.
    </p>
    <ul>
      <li>
        <strong>Stop list</strong> on the strip stops the running measurement. It runs nothing after
        it. What was already saved stays saved.
      </li>
      <li>
        An oscilloscope measurement that waits for a trigger offers <em>Force trigger</em> on the
        same strip.
      </li>
      <li>The sidebar and the project menu are locked for the length of the list.</li>
      <li>
        Nobody can switch the project from another window either. The app holds the project for the
        server, and renews that hold every 10 seconds. The hold has a 30-second lease.
      </li>
    </ul>

    <h3>Putting a question aside</h3>
    <p>
      Any question the list asks can be put aside. That covers wiring the bench, making a runner's
      change and retrying a failure. Press <strong>Hide</strong> (or Esc) to look at the screen or
      use the status bar.
    </p>
    <ul>
      <li>The strip then carries the question.</li>
      <li><strong>Show</strong> brings the dialog back.</li>
      <li><strong>Continue</strong> answers the question. A failure has no Continue.</li>
    </ul>
    <p>
      On the simulator that is how an output-impedance run's second load is chosen. Hide the request,
      set <em>Load</em> in the status bar, then press Continue.
    </p>

    <h2>When a measurement fails</h2>
    <p>
      A measurement can fail in several ways:
    </p>
    <ul>
      <li>it did not reach its level;</li>
      <li>no tone came back;</li>
      <li>its panel refuses a setting;</li>
      <li>it stopped before it finished;</li>
      <li>it finished but could not be saved.</li>
    </ul>
    <p>
      The list stops. It shows the measurement's own message under the title <em>… did not
      finish</em>, and offers three choices:
    </p>
    <ul>
      <li><strong>Retry</strong> runs it again from the start. Use it after you fix a cable, say.</li>
      <li><strong>Skip</strong> leaves it out and goes on with the next measurement.</li>
      <li><strong>Stop list</strong> ends the list.</li>
    </ul>
    <p>Results already saved stay saved either way.</p>
    <p>
      A measurement that finishes with a warning line is saved, and the summary shows the warning.
      You can also hide a failure with <strong>Hide</strong>.
    </p>
    <div class="manual-note">
      <p>
        Some runners do not report a clipped generator themselves. So the list asks the analyzer after
        each run. If the generator clipped, the list adds a sentence to the warning. It says a level above the
        output range’s full scale reached the DAC. The measurement ran through a clipped stimulus.
        A run that already says so is not given it twice.
      </p>
    </div>

    <h2>Afterwards</h2>
    <p>
      The summary lists each measurement and what happened to it:
    </p>
    <ul>
      <li><strong>Saved</strong>, or <strong>Saved · n results</strong> where a run saved several;</li>
      <li><strong>Saved, with a warning</strong>, with the warning under the name;</li>
      <li><strong>Skipped</strong>, with the reason;</li>
      <li><strong>Stopped</strong>;</li>
      <li><strong>Not run</strong>, for measurements after a stop.</li>
    </ul>
    <p>
      The footer counts the results saved. <strong>Generate project report…</strong> opens the
      <button type="button" class="manual-link" @click="showPage('saving')">project report</button>
      with exactly this run's results ticked. It is greyed out if nothing was saved.
    </p>
  </div>
</template>
