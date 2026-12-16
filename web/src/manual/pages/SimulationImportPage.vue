<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The steps of every import, from the simulator to the chart.
const importFlow = `flowchart TD
  A["Run the simulation"] --> B["Keep the simulator open"]
  B --> C["Open a measurement in Tonebench"]
  C --> D["History tab: press Import sim…"]
  D --> E["Pick the .raw or .qraw file"]
  E --> F["Check the dialog, press Import"]
  F --> G["Press the eye on the new SIM row"]`

// Which kind of run goes to which measurement.
const chooseFlow = `flowchart TD
  F["The data file"] --> T["A .tran run"]
  F --> A["An .ac run"]
  T --> T1["FFT analysis"]
  T --> T2["THD vs frequency"]
  T --> T3["THD vs amplitude"]
  T --> T4["Oscilloscope"]
  A --> A1["Frequency response or Stepped sine response"]
  A --> A2["Impedance"]`

// What happens to a transient run between the file and the stored spectrum.
const transientFlow = `flowchart TD
  A["Read the traces and the time axis"] --> B["Put them on an even time grid"]
  B --> C["Remove each trace's DC level"]
  C --> D["Filter, then thin out to the analysis rate"]
  D --> E["Find the tone, lock the record to whole cycles"]
  E --> F["Run the same analysis as the FFT screen"]`
</script>

<template>
  <div>
    <h1>Importing a simulation</h1>

    <p>
      You can draw a circuit simulation next to a bench measurement. Then you can check a change in
      the circuit against the bench. The simulator is LTspice or QSPICE (free circuit simulators).
      Tonebench reads the data file that the simulator writes.
    </p>
    <p>
      <strong>The measurement you have open decides what the file becomes.</strong> Seven of the 16
      measurements take a simulation. Each one reads a different kind of run and makes a different
      result.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Simulator</td><td>A program that calculates how a circuit behaves. This page covers LTspice and QSPICE.</td></tr>
        <tr><td>Schematic, netlist</td><td>The circuit you draw in the simulator, and the lines of text that describe it.</td></tr>
        <tr>
          <td>Directive</td>
          <td>A line that starts with a dot, such as <code>.tran</code>. It tells the simulator what to calculate.</td>
        </tr>
        <tr>
          <td>Transient run (<code>.tran</code>)</td>
          <td>The simulator calculates voltages against time. You get waveforms, as on an oscilloscope.</td>
        </tr>
        <tr>
          <td>AC sweep (<code>.ac</code>)</td>
          <td>The simulator calculates gain and phase at many frequencies. It assumes a small signal.</td>
        </tr>
        <tr>
          <td><code>.step</code></td>
          <td>A directive that runs the whole simulation again for each value in a list.</td>
        </tr>
        <tr><td>Trace</td><td>One column of the file: the voltage at one node, or the current through one part.</td></tr>
        <tr>
          <td>Raw file</td>
          <td>The data file the simulator writes. It ends in <code>.raw</code> (LTspice) or <code>.qraw</code> (QSPICE).</td>
        </tr>
        <tr>
          <td>Timestep</td>
          <td>The gap in time between two calculated points. The <em>maximum timestep</em> is the biggest gap you allow.</td>
        </tr>
        <tr>
          <td>Operating point</td>
          <td>The steady DC voltages and currents of the circuit before any signal arrives.</td>
        </tr>
        <tr>
          <td>FFT, bin</td>
          <td>
            An FFT splits a recording into its frequencies. A bin is one narrow slot of the result. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Fundamental, harmonic</td>
          <td>
            The fundamental is the tone you play. Its harmonics are tones at exactly 2, 3, 4 … times its frequency.
          </td>
        </tr>
        <tr>
          <td>Nyquist frequency</td>
          <td>Half the sample rate. A recording cannot show anything above it.</td>
        </tr>
        <tr>
          <td>Bode curve, corner</td>
          <td>
            A Bode curve plots gain and phase against frequency. A corner is a frequency where the gain has fallen by a
            set amount, such as 3&nbsp;dB.
          </td>
        </tr>
        <tr>
          <td>Trigger</td>
          <td>The rule that picks the instant a scope trace starts. The instant is t&nbsp;=&nbsp;0.</td>
        </tr>
        <tr>
          <td>THD, THD+N, SNR</td>
          <td>
            Distortion, distortion plus noise, and signal-to-noise ratio. See
            <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What each measurement takes</h2>
    <p>
      Only the History tab of these seven measurements has an <strong>Import sim…</strong> button. The other nine measurements have none:
    </p>

    <ul>
      <li>IMD vs amplitude</li>
      <li>Impulse response</li>
      <li>Crosstalk</li>
      <li>Output impedance / damping factor</li>
      <li>Potentiometer tracking</li>
      <li>Monitor (warm-up and drift)</li>
      <li>Input-referred noise</li>
      <li>Common-mode rejection (CMRR)</li>
      <li>Wow &amp; flutter</li>
    </ul>

    <ManualDiagram
      :chart="chooseFlow"
      label="Flowchart. A transient run goes to FFT analysis, THD vs frequency, THD vs amplitude or the Oscilloscope. An AC run goes to Frequency response, Stepped sine response or Impedance."
      caption="The kind of run in the file decides which measurements can read it."
    />

    <!-- Not `manual-wrap`: that rule gives the first column 40 % for tables whose first cell is a
         phrase, and here it is a measurement's name — short, and better left on one line. -->
    <table>
      <thead>
        <tr>
          <th>On this measurement</th>
          <th>What the file must hold</th>
          <th>What to put in the schematic</th>
          <th>What you get</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>FFT analysis</strong></td>
          <td>A transient run, <code>.tran</code>.</td>
          <td>
            <ul>
              <li><code>.options plotwinsize=0</code>. <strong>Required</strong> on LTspice.</li>
              <li><code>.tran 0 &lt;stop&gt; &lt;start&gt; &lt;maxstep&gt;</code>, for example <code>.tran 0 100m 5m 1u</code>.</li>
              <li>QSPICE needs the maximum step too.</li>
              <li>Optional: <code>.step</code> over anything.</li>
            </ul>
          </td>
          <td>
            One <strong>spectrum</strong> per run. THD, THD+N, SNR and the harmonic markers mean the same as on a
            captured spectrum.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs frequency</strong></td>
          <td>A transient run with a <code>.step</code> over the tone.</td>
          <td>
            <ul>
              <li>The directives above.</li>
              <li><code>.param freq 1k</code> and <code>.step param freq 50 5050 100</code>.</li>
              <li>The source's frequency written as <code>{freq}</code>.</li>
              <li>Keep each run short. It runs once per point.</li>
            </ul>
          </td>
          <td>
            One <strong>sweep</strong>. Each run is one point. Each point keeps its own spectrum as a preview.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs amplitude</strong></td>
          <td>A transient run with a <code>.step</code> over the source's amplitude.</td>
          <td>
            <ul>
              <li>The directives above.</li>
              <li><code>.param freq 1k</code> and <code>.step oct param amplitude 1m 500m 5</code>.</li>
              <li>The source written as <code>SINE(0 {amplitude} 1k)</code>.</li>
              <li>Save the drive node as well: <code>.save V(in) V(out)</code>.</li>
            </ul>
          </td>
          <td>
            One <strong>sweep</strong>. Each run is one point at its own measured level.
          </td>
        </tr>
        <tr>
          <td><strong>Oscilloscope</strong></td>
          <td>A transient run, <code>.tran</code>.</td>
          <td>
            <ul>
              <li><code>.options plotwinsize=0</code> on LTspice.</li>
              <li>A maximum step: <code>.tran 0 30m 10m 1u</code>.</li>
              <li>A few periods are enough.</li>
              <li>Optional: <code>.step</code> over anything.</li>
            </ul>
          </td>
          <td>
            The <strong>waveform itself</strong>. It sits under the live trace, with t&nbsp;=&nbsp;0 on this
            screen's trigger. One waveform per run.
          </td>
        </tr>
        <tr>
          <td><strong>Frequency response</strong></td>
          <td>An AC sweep, <code>.ac</code>.</td>
          <td>
            <ul>
              <li><code>.ac dec 100 1 1Meg</code>. Logarithmic, 100 points per decade, well past the band.</li>
              <li>Save the output node and the input node.</li>
              <li>Optional: <code>.step</code> over anything except the frequency.</li>
            </ul>
          </td>
          <td>
            A <strong>Bode curve</strong>. It has phase, group delay, phase delay and the ±1&nbsp;dB and
            −3&nbsp;dB corners. The Nyquist, Nichols, pole-zero and |H(s)| views read it too.
          </td>
        </tr>
        <tr>
          <td><strong>Stepped sine response</strong></td>
          <td colspan="3">
            The same AC sweep, read the same way. The two response screens share one import. See
            <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>.
          </td>
        </tr>
        <tr>
          <td><strong>Impedance</strong></td>
          <td>An AC sweep, <code>.ac</code>, with a current saved.</td>
          <td>
            <ul>
              <li><code>.ac dec 100 1 1Meg</code>.</li>
              <li>Save the source's current. With a <code>.save</code> line, add it: <code>.save V(spk) I(V1)</code>.</li>
              <li>A 1&nbsp;A AC current source makes the voltage equal the impedance.</li>
              <li>Optional: <code>.step</code> over a part value.</li>
            </ul>
          </td>
          <td>
            A curve in <strong>ohms</strong>: one node voltage over the current through the source. The resonance
            readout and the component fit read it as they read a bench curve.
          </td>
        </tr>
      </tbody>
    </table>

    <div class="manual-note">
      <p>
        <strong>An AC sweep says nothing about distortion.</strong> It is a small-signal linearisation about the
        operating point. A circuit that sounds dreadful at real levels still draws a clean response. The
        transient import answers that question.
      </p>
    </div>

    <p>
      The two response screens and the impedance screen have their own import sections. This page gives the short
      version of those. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>,
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button> and
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      for the full steps.
    </p>

    <h2>Get the file from the simulator</h2>
    <p>
      You do not export anything. The simulator saves the data file by itself when it runs. Look in the folder of the
      schematic.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Simulator</th><th>The file to import</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>LTspice</td>
          <td>
            <code>&lt;schematic name&gt;.raw</code>. It must be binary. A <code>.qraw</code> written in LTspice format
            works too.
          </td>
        </tr>
        <tr>
          <td>QSPICE</td>
          <td>
            <code>&lt;name&gt;.qraw</code>, beside the netlist or schematic. A <code>.qraw</code> exported in LTspice
            format works too. QSPICE also writes no <code>.log</code> file.
          </td>
        </tr>
      </tbody>
    </table>

    <p>The file browser lists only <code>.raw</code> and <code>.qraw</code> files. These files are refused or ignored:</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>File</th><th>What happens</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>A text file ("Values:" in the header) or a Fast-Access file</td>
          <td>
            Refused. The message says: run the simulation again so the simulator writes a binary <code>.raw</code>.
          </td>
        </tr>
        <tr>
          <td>A text or CSV export from the waveform viewer, a <code>.txt</code> or a <code>.plt</code></td>
          <td>Not offered. The app reads no text exports.</td>
        </tr>
        <tr>
          <td>A <code>.fft</code> or <code>.four</code> table, or a <code>.log</code></td>
          <td>
            Not read as data. The <code>.log</code> is read for one thing only: the names of <code>.step</code> values.
          </td>
        </tr>
        <tr>
          <td>An <code>.op.raw</code> or <code>.qopraw</code></td>
          <td>Refused. It is the operating-point file the simulator writes beside every run. It holds one solution.</td>
        </tr>
      </tbody>
    </table>

    <h2>How to import a file</h2>
    <ol>
      <li>
        <strong>Run the simulation.</strong> Keep the simulator open. Both simulators can delete the file when
        they close. See <a href="#scratch">The file is a scratch file</a>.
      </li>
      <li>Open the measurement in the sidebar. The table above says which one fits your run.</li>
      <li>Open the <strong>History</strong> tab of the results drawer, under the chart.</li>
      <li>
        Press <strong>Import sim…</strong>. A file browser opens. Its title is <em>Open a simulation (LTspice .raw or
        QSpice .qraw)</em>. On the response screens it says <em>Open a simulated sweep</em> instead.
      </li>
      <li>Type the folder in the path box and press Enter. Click the file. Press <strong>Open</strong>.</li>
      <li>Wait while the dialog reads the file. The dialog reads the whole file, so a large file takes a few seconds.</li>
      <li>
        Read the grey box and any amber lines. The box says what the file holds. The amber lines are warnings about
        the run.
      </li>
      <li>Choose the traces. Change a setting only if you need to.</li>
      <li>Press <strong>Import</strong>.</li>
      <li>
        A new row appears in History with a violet <strong>SIM</strong> chip. <strong>Nothing is ticked after the
        import.</strong> Press the eye on the row to draw the result on the chart.
      </li>
    </ol>

    <ManualDiagram
      :chart="importFlow"
      label="Flowchart of an import: run the simulation, keep the simulator open, open a measurement, press Import sim in the History tab, pick the file, check the dialog and press Import, then press the eye on the new row."
      caption="The steps of every import."
    />

    <div class="manual-note">
      <p>
        <strong>Choose another file…</strong> in the dialog opens the file browser again. <strong>Manual</strong> opens
        this page. <strong>Simulating for an import</strong>, a fold-out in the dialog, repeats the simulator tips from
        this page.
      </p>
    </div>

    <p>
      The result is stored inside the project file. It travels with the project. You can rename it, annotate it, export it to CSV and put it in a report. You can delete it. It behaves like any saved result.
    </p>
    <p>
      The History row names it <em>&lt;file&gt; - &lt;trace&gt;</em> unless you type a name. The row shows a
      <strong>SIM</strong> chip. A <strong>Simulations</strong> heading appears in the list only when the project also
      holds measured results. Without measured results, the SIM chip is the only mark.
    </p>
    <p>
      The measurement you have open picks the dialog. The app then checks the file itself. A file of the wrong kind is refused by name. The message says which measurement it belongs on.
    </p>

    <h2 id="fft">FFT analysis: a transient run becomes a spectrum</h2>
    <p>
      Import a <code>.tran</code> run on an <strong>FFT analysis</strong> measurement. The app analyses it exactly as
      the FFT screen analyses live audio. So its distortion figures mean the same thing. A circuit with a 1 kHz
      source gives the spectrum, THD, THD+N, SNR and harmonic markers of that circuit.
    </p>

    <h3>What to put in the schematic</h3>
    <ol>
      <li>On LTspice, add <code>.options plotwinsize=0</code>. This is <strong>required</strong>.</li>
      <li>
        Add <code>.tran 0 &lt;stop&gt; &lt;start&gt; &lt;maxstep&gt;</code>. For example
        <code>.tran 0 250m 5m 1u</code>.
      </li>
      <li>
        Optional: add <code>.save V(in) V(out)</code>. It makes the file much smaller. The import reads two traces at
        most.
      </li>
      <li>On QSPICE, write the maximum step out: <code>.tran 0 100m 0 1u</code>.</li>
      <li>Run the simulation. Keep the simulator open.</li>
    </ol>

    <p>
      Three things about a transient run reach the measurement. Only one of them can be fixed afterwards.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>What you set</th>
          <th>What it decides</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The <strong>maximum timestep</strong> (<code>.tran</code>'s fourth number)</td>
          <td>
            The simulator's effective sample rate. It sets the highest frequency the run can show at all.
            1&nbsp;µs is a 1&nbsp;MHz grid. That is far more than audio needs, and a good default. The import refuses a
            run whose <em>coarsest</em> step cannot carry the top of your measurement band. Interpolating such a run
            would invent samples.
          </td>
        </tr>
        <tr>
          <td>The <strong>saved length</strong> (<code>stop − start</code>)</td>
          <td>
            The resolution: bin width ≈ 1 ÷ saved seconds. No setting in this app can fix this one afterwards.
            See below.
          </td>
        </tr>
        <tr>
          <td>The <strong>start-save time</strong> (<code>.tran</code>'s third number)</td>
          <td>
            How much of the startup settling is thrown away before anything is recorded. You can also skip further in
            with the dialog's <strong>Analyse&nbsp;from</strong>. So this one is recoverable. You can only go later, and
            only within what was saved.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>LTspice</h3>
    <p>
      Two directives and one <code>.tran</code> line decide whether a run is usable. The first is not optional.
    </p>
    <table>
      <thead>
        <tr>
          <th>Directive</th>
          <th>Why</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>.options plotwinsize=0</code></td>
          <td>
            <strong>Required.</strong> It switches off LTspice's waveform compression. Compression throws away most of
            the samples. Measured on a real push-pull EL84 amplifier: with compression on, 5.7&nbsp;% of the points
            survive. The same circuit then reads <strong>THD 0.63&nbsp;%</strong> against a true
            <strong>0.38&nbsp;%</strong>. The third harmonic is 4.2&nbsp;dB wrong. It does not look broken. It looks like
            a worse amplifier. The import refuses such a file and says so. It does not report the figure.
          </td>
        </tr>
        <tr>
          <td><code>.tran 0 &lt;stop&gt; &lt;start&gt; &lt;maxstep&gt;</code></td>
          <td>
            For example <code>.tran 0 100m 5m 1u</code>. <em>maxstep</em> sets the simulator's effective sample rate.
            1&nbsp;µs is a 1&nbsp;MHz grid, far more than enough for audio. <em>start</em> is when LTspice begins
            saving. Put it past the startup settling of the circuit. <em>stop&nbsp;−&nbsp;start</em> is the saved
            length. It fixes your resolution. See below.
          </td>
        </tr>
        <tr>
          <td><code>.save V(in) V(out)</code></td>
          <td>
            <strong>Worth adding.</strong> LTspice saves every node and every device current unless you tell it
            otherwise. The import reads two traces at most. Measured on the reference amplifier: 141 variables over
            245&nbsp;004 points is a <strong>276&nbsp;MB</strong> <code>.raw</code>. The same run saving only the
            nodes the import uses is <strong>4&nbsp;MB</strong>. Its 61-step sweep is <strong>220&nbsp;MB</strong>
            with the three traces it saves. It would be <strong>7.8&nbsp;GB</strong> with all of them. It costs
            nothing in accuracy: what is saved is bit-identical, and what is dropped was never read. It also saves
            reading time, because the import reads the whole file.
          </td>
        </tr>
        <tr>
          <td><code>.options numdgt=7</code></td>
          <td>
            <strong>Not needed.</strong> It writes double-precision data, which doubles the file. It measured
            identically. The samples are stored at single precision either way. The arithmetic floor of the analysis
            sits around −182&nbsp;dBc, far below that. LTspice's own single-precision values are bit-identical to
            what is stored.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A 95&nbsp;ms run of the push-pull amplifier, with all its traces, is <strong>107&nbsp;MB</strong>.
    </p>

    <h3>QSPICE</h3>
    <p>
      QSPICE writes the same container. A <code>.qraw</code> imports exactly as a <code>.raw</code> does. That holds for
      the native file and for one exported in LTspice format. There is no compression option to worry about. Get one
      thing right: the timestep. <code>.tran&nbsp;100m</code> on its own lets QSPICE choose, and it chooses very freely.
      A real QSPICE run of its own AudioAmp example steps between <strong>6&nbsp;ps and 42&nbsp;µs</strong>. That is
      seven orders of magnitude. The 42&nbsp;µs worst case carries only 11.8&nbsp;kHz, so the import refuses it. Give
      the transient a maximum step and it behaves like any other:
    </p>
    <p><code>.tran 0 100m 0 1u</code></p>
    <p>
      Read it as: run to 100&nbsp;ms, start saving at 0, step no coarser than 1&nbsp;µs. A run whose steps still vary
      widely is imported anyway. The app resamples it at a bounded rate and adds a note.
    </p>

    <h3>Is <code>.four</code> worth adding?</h3>
    <p>
      <strong>Not for this import, which reads nothing from it. It is worth adding as a cross-check.</strong>
      <code>.four</code> makes the simulator write its own Fourier table to the log file. For example, <code>.four 1k V(out)</code> does it for a 1&nbsp;kHz tone. That is an independent
      calculation of the same thing. Comparing it with what Tonebench reports is the best confidence check there is.
      This is how the feature was verified. On a push-pull EL84 run, LTspice's <code>.four</code> gave
      <strong>THD 0.3796&nbsp;%</strong>, H2 at −59.98 and H3 at −48.73&nbsp;dBc. Tonebench read
      <strong>0.3792&nbsp;%</strong>, −60.16 and −48.72. The dominant harmonic agrees to a hundredth of a decibel.
    </p>
    <p>
      The app does not import <code>.four</code> as data. It would be a <em>worse</em> number next to a better one.
      LTspice's <code>.four</code> reports <code>N-Period=1</code>: it analyses a single cycle, the last one in the
      run. Tonebench analyses the whole saved length. That is ninety-five cycles in that example. So its figure is the
      better estimate of a steady state. The small disagreement above is mostly that one-cycle window. Two differently
      defined THD figures on one screen would raise the question "which is right?".
    </p>

    <h3>Resolution comes from the length of the run</h3>
    <p>
      The analysis rate is chosen so that the record spans the whole saved run. So the bin width is always
    </p>
    <p><strong>bin width ≈ 1 ÷ saved seconds</strong></p>
    <p>
      <em>The FFT size cannot change it.</em> A larger FFT raises the analysis rate, so the spectrum reaches higher.
      It buys no resolution at all. The dialog suggests the largest size the run can fill. The spectrum then reaches as
      high as the simulation itself resolved, much as LTspice's own FFT does. Pick a smaller size only to stop the
      spectrum lower. The bin width stays the same.
    </p>
    <table>
      <thead>
        <tr>
          <th>Saved length</th>
          <th>Bin width</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>95 ms (<code>.tran 0 100m 5m</code>)</td><td>10.5 Hz</td></tr>
        <tr><td>200 ms</td><td>5.0 Hz</td></tr>
        <tr><td>341 ms</td><td>2.93 Hz — the same as the analyzer at 192 kHz / 65536 points</td></tr>
      </tbody>
    </table>
    <p>
      To lay a simulation over a measurement at matching resolution, simulate for about a third of a second. Nothing
      else gets you there.
    </p>
    <div class="manual-warning">
      <p>
        <strong>A short run gives an amber warning.</strong> The warning appears when the bottom edge of the
        measurement band is less than 4 bins from zero. With the default band from 20 Hz, a 95&nbsp;ms run puts
        20&nbsp;Hz only 1.9 bins in. The dialog calls that "too coarse". Figures that integrate over the band stop meaning
        much. The dialog tells you to save at least 200&nbsp;ms, which is 4 bins at 20&nbsp;Hz. Or raise the lower band
        edge. The warning does not block the import.
      </p>
    </div>

    <h3>The dialog</h3>
    <p>
      The dialog is called <strong>Import simulation</strong>. The grey box at the top lists what the file holds:
      <em>Run</em>, <em>Points</em>, <em>Saved</em>, <em>Timestep</em>, <em>Simulator rate</em> and <em>Traces</em>. A
      stepped file also shows <em>Runs</em>. Amber lines under it are warnings. The box near the bottom shows the
      arithmetic: how many milliseconds are analysed, the bin width and the analysis rate.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Left channel / Right channel</td>
          <td>
            Which trace becomes which channel. A tube-amp run carries dozens. The EL84 example has 41 node voltages
            and 99 branch currents. You choose here, not in LTspice. A second trace is useful for a stage's input
            beside its output. The dialog opens on a trace named like <code>V(out)</code> if it finds one.
          </td>
        </tr>
        <tr>
          <td>Analyse from (ms)</td>
          <td>
            Where the analysed record starts. On LTspice this is absolute simulation time, the number LTspice shows.
            On QSPICE it counts from 0, because QSPICE rebases its saved window. A valve amplifier's coupling
            capacitors and bias take a long time to settle. A record that straddles that measures the settling.
          </td>
        </tr>
        <tr>
          <td>Level offset (dB)</td>
          <td>
            A dB offset applied to the samples, for when the bench sees the node through a divider or a pad. The
            app applies it at analysis time. So you can correct it afterwards without importing again.
          </td>
        </tr>
        <tr>
          <td>FFT size</td>
          <td>
            How far above the band the spectrum is computed. It is <em>not</em> the resolution. Sizes larger than the
            run can support are disabled.
          </td>
        </tr>
        <tr>
          <td>Window</td>
          <td>The analysis window, as on the FFT screen.</td>
        </tr>
        <tr>
          <td>Measurement band (Hz)</td>
          <td>The band the THD and noise figures integrate over, as on the FFT screen. It opens on 20–20000.</td>
        </tr>
        <tr>
          <td>Name</td>
          <td>Leave it empty to name the result after the file and the left trace.</td>
        </tr>
        <tr>
          <td>Lock the record to whole cycles</td>
          <td>
            Shortens the record by up to one cycle of the detected tone so it holds a whole number of cycles. The
            record is then exactly periodic in the stimulus. Every harmonic lands on a bin centre instead of leaking
            across its neighbours. The chirp frequency-response measurement rests on the same trick. Leave it on
            unless the stimulus is noise or a multi-tone, where there is no single tone to lock to.
          </td>
        </tr>
        <tr>
          <td>Runs to import</td>
          <td>
            Appears for a <code>.step</code>ped file. All runs start ticked. The fold-out says how many are in.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Two things the import does for you</h3>
    <p>
      <strong>It removes the node's DC operating point.</strong> A plate node sits at a few hundred volts with a
      signal of a few volts on it. Left in, that DC leaks out of any analysis window. It swamps the bottom of the
      measurement band. The same capture then reads THD+N 8373&nbsp;% and SNR −38.5&nbsp;dB. That is arithmetically
      correct and describes nothing worth knowing. The app records the removed voltage with the result. So the
      operating point is reported, not lost.
    </p>
    <p>
      <strong>It filters before it resamples.</strong> A simulator runs at a far higher rate than the analysis needs.
      Thinning the samples without a filter would fold everything above the new Nyquist frequency back into the audio
      band. It would read as distortion that the circuit does not have. Measured on a test signal: without the filter, a 200&nbsp;kHz component reappears at 27.5&nbsp;kHz. It has nearly full amplitude. With the filter it is 129&nbsp;dB down.
    </p>

    <ManualDiagram
      :chart="transientFlow"
      label="Flowchart of a transient import: read the traces and the time axis, put them on an even grid, remove the DC level, filter and thin out, find the tone and lock the record, run the FFT screen's analysis."
      caption="What the import does to the samples before the spectrum."
    />

    <h3>Changing the settings afterwards</h3>
    <p>
      The app stores the imported samples, not just the spectrum. So you can change almost everything on the form
      later. The app rebuilds the spectrum without the original file. That matters. The next run of the simulator
      overwrites a <code>.raw</code> file, and the simulator may delete it. A stored path could not be relied on.
    </p>
    <ol>
      <li>Open the <strong>History</strong> tab.</li>
      <li>Press the <strong>⋯</strong> menu on the SIM row.</li>
      <li>
        Choose <strong>Re-analyse…</strong>. The row shows this entry only for a simulation. The
        <strong>Re-analyse simulation</strong> dialog opens.
      </li>
      <li>
        Change the settings. They are prefilled with what the result used. The one exception is the FFT size. It opens
        on the largest size the stored samples can fill. The stored size is marked <em>(stored)</em>. <strong>Back to
        stored</strong> returns to it.
      </li>
      <li>Press <strong>Re-analyse</strong>.</li>
    </ol>
    <p>
      The result is rewritten in place. It keeps its name, its notes and its place in the list. If it is ticked on the
      chart, the trace redraws when it is done.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Afterwards you can change</th>
          <th>And you cannot change</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The window, the FFT size, the level offset, the measurement band, whole-cycle locking</td>
          <td>
            <strong>Which traces were imported.</strong> The other columns of the file were discarded. A different node
            means importing the file again.
          </td>
        </tr>
        <tr>
          <td>
            <strong>Analyse from</strong>, forwards. Moving it later skips further into the stored samples. That is
            how you cut out settling you did not cut out at import.
          </td>
          <td>
            <strong>Analyse from, backwards</strong> past the figure the import used. The samples begin there. The app
            never stored anything earlier. The dialog says so. It does not quietly analyse from where the samples do
            begin.
          </td>
        </tr>
        <tr>
          <td>Nothing about the resolution</td>
          <td>
            <strong>The bin width.</strong> It is 1 ÷ the analysed length. Only a longer simulation improves it, and
            that needs a fresh run and a fresh import. Note the corollary: moving <em>Analyse from</em> later shortens
            the record. So it makes the bins <em>coarser</em>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A re-analysis rewrites the result. It does not add one. That is deliberate: the settings are an opinion about
      one simulation run, not a second measurement of it. To keep both, import the file twice and name them apart.
    </p>

    <h3>Example: a push-pull EL84 amplifier</h3>
    <p>
      The file is an LTspice transient run of a push-pull EL84 tube amplifier with a 1&nbsp;kHz source. The schematic has
      <code>.options plotwinsize=0</code> and <code>.tran 0 250m 5m 1u</code>. It saves every trace: 141 variables over
      245&nbsp;004 points, a 276&nbsp;MB file. You can repeat it with any amplifier of your own.
    </p>
    <ol>
      <li>Open an <strong>FFT analysis</strong> measurement. Open the <strong>History</strong> tab.</li>
      <li>Press <strong>Import sim…</strong>. Type the folder in the path box and press Enter.</li>
    </ol>
    <ManualShot
      shot="simulation-import-browser"
      :width="1120"
      :height="540"
      alt="The file browser titled Open a simulation. It shows a path box and four files that end in .raw. The Open button is grey until a file is clicked."
      caption="The file browser lists only .raw and .qraw files. Click the file, then press Open."
    />
    <ol start="3">
      <li>Click the file. Press <strong>Open</strong>. The dialog reads the file. The 276&nbsp;MB file takes a few seconds.</li>
      <li>
        Read the grey box. It says <em>Run Transient Analysis</em>, <em>Points 245004</em> and <em>Saved
        5.00–250.00 ms</em>. It says <em>Timestep 1.00 µs median, 1.00 µs worst</em>, <em>Simulator rate 1000.0 kHz</em>
        and <em>Traces 140</em>.
      </li>
      <li>
        <strong>Left channel</strong> opens on <em>V(out)</em>. <strong>FFT size</strong> opens on <em>131072
        (suggested)</em>. The box near the bottom says <em>245.00 ms analysed → 4.08 Hz bins at 535.0 kHz</em>. There
        is no amber warning, because 20&nbsp;Hz is 4.9 bins in.
      </li>
      <li>Leave everything else alone. Press <strong>Import</strong>.</li>
    </ol>
    <ManualShot
      shot="simulation-import-fft-dialog"
      :width="1120"
      :height="891"
      alt="The Import simulation dialog. A grey box lists the file facts. Below it are Left channel V(out), Right channel none, Analyse from 5, Level offset 0, FFT size 131072 suggested, Window Hann, Measurement band 20 to 20000, a Lock the record to whole cycles tick box, and the line 245.00 ms analysed gives 4.08 Hz bins."
      caption="The Import simulation dialog for the EL84 run, before you press Import."
    />
    <p>Press the eye on the new History row. Press <strong>Autofit</strong>.</p>
    <ManualShot
      shot="simulation-import-fft-result"
      :width="1340"
      :height="900"
      alt="An orange spectrum from 10 hertz to 200 kilohertz. A tall peak at 1 kilohertz reaches about plus 9 dBV. Smaller peaks stand at 2 and 3 kilohertz and at higher orders. The History row below shows the SIM chip and THD 0.380 percent."
      caption="The imported spectrum, drawn on the FFT chart. The row below carries the SIM chip."
    />
    <ul>
      <li>
        <strong>The row</strong> is named <em>EL84 amplifier - transient - V(out)</em>. It has a violet
        <strong>SIM</strong> chip and the headline <em>ch0 THD 0.380 %</em>. The cross-check above gave 0.3792&nbsp;% on
        a run of the same amplifier.
      </li>
      <li>
        <strong>The fundamental</strong> stands at about +9&nbsp;dBV. The second harmonic stands near −51&nbsp;dBV. That
        is about 60&nbsp;dB down. The third harmonic stands near −40&nbsp;dBV, about 49&nbsp;dB down. The third harmonic is stronger than the second.
      </li>
      <li>
        <strong>The spectrum reaches 200&nbsp;kHz</strong>, because the dialog suggested the largest FFT. The pale band
        under the curve is the min/max band of the display.
      </li>
      <li>
        <strong>The DC level was removed.</strong> The Re-analyse dialog shows it: <em>Operating point removed
        0.00539847 V</em>.
      </li>
    </ul>
    <p>
      To change the window or the band later, open the <strong>⋯</strong> menu of the row and choose
      <strong>Re-analyse…</strong>.
    </p>
    <ManualShot
      shot="simulation-import-reanalyse"
      :width="1120"
      :height="752"
      alt="The Re-analyse simulation dialog. It names the result, lists Traces V(out), Samples 5.00 to 250.00 ms and Operating point removed 0.00539847 V, then Analyse from 5, Level offset 0, FFT size 131072 stored, Window Hann and the band 20 to 20000. Back to stored is greyed."
      caption="The Re-analyse dialog. The stored FFT size is marked (stored)."
    />

    <h2 id="stepped-tran">A stepped transient: THD vs frequency and THD vs amplitude</h2>
    <p>
      <code>.step param freq 1k 10k 1k</code> beside a <code>.tran</code> runs the whole transient once per tone. <code>.step oct param amplitude 1m 500m 5</code> runs it once per drive level. What the runs <em>are</em> depends on what you want from them. So the measurement you import them on decides. The app refuses a step the screen cannot use. It does not draw it.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Import it on</th>
          <th>What you get</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>THD vs frequency</strong></td>
          <td>
            <strong>One sweep</strong>, each run a point. This is usually the one you want. A tone stepped across the
            band is a distortion-against-frequency curve written another way. Reading it as a stack of spectra leaves
            you comparing eight charts by eye. <strong>Each point sits at the fundamental that its own run's analysis
            located.</strong> So the step does not have to say what frequency it was. That is also why a QSPICE run
            works as well. QSPICE records its steps nowhere on disk.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs amplitude</strong></td>
          <td>
            <strong>One sweep</strong> again, along the level axis. Each run is a point at the level <em>it</em>
            measured. That is what a <code>.step</code> over the source's amplitude produces. Pick the drive node in
            the <strong>Drive node</strong> box. The app reads it as the <strong>Input voltage</strong> axis, not as a
            second channel. An amplitude sweep's x is the level going in. Without it, the <strong>Output
            voltage</strong> and <strong>Output power</strong> axes still work. Power needs the Load on that screen.
            The input axis then repeats the output. It does not invent a drive.
          </td>
        </tr>
        <tr>
          <td><strong>FFT analysis</strong></td>
          <td>
            <strong>One result per run.</strong> Each is a full spectrum. You can overlay it, re-analyse it at a
            different window or FFT size, and report on it. You get everything a single imported transient gives you,
            once per step.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What to put in the schematic</h3>
    <ol>
      <li>Add <code>.options plotwinsize=0</code> on LTspice. Add the <code>.tran</code> line. Both are as above.</li>
      <li>
        <strong>For THD vs frequency:</strong> add <code>.param freq 1k</code> and
        <code>.step param freq 50 5050 100</code>. Write the source's frequency as <code>{freq}</code>. A step list in
        octaves works too, for example <code>.step oct param freq 10 40k 5</code>.
      </li>
      <li>
        <strong>For THD vs amplitude:</strong> add <code>.param freq 1k</code> and
        <code>.step oct param amplitude 1m 500m 5</code>. Write the source as <code>SINE(0 {amplitude} 1k)</code>. The
        amplitude is the source's <strong>peak</strong> volts. Add <code>.save V(in) V(out)</code>.
      </li>
      <li>
        Use a maximum step of 5&nbsp;µs or finer. The dialog widens the measurement band up to 100&nbsp;kHz. The
        import then tests the coarsest step against that band. A coarser step can pass the first check and fail at
        <strong>Import</strong>.
      </li>
      <li>Keep each run short. The simulator runs it once per point.</li>
    </ol>

    <h3>What the dialog does differently</h3>
    <ul>
      <li>
        <strong>A sweep sets its own measurement band.</strong> The x of the points is each run's own tone. The band is
        the window those tones must fall inside. It is not a preference. The bench's 20&nbsp;Hz – 20&nbsp;kHz is the wrong window. A <code>.step</code> list may run from 10&nbsp;Hz to 40&nbsp;kHz. So the band opens as wide
        as the file can carry. It runs from one bin (never below 1&nbsp;Hz) up to 100&nbsp;kHz. It stops lower if the longest usable FFT cannot reach 100&nbsp;kHz. The FFT size moves with it. A higher analysis rate is the only
        thing a larger FFT buys. Both are still yours to change.
      </li>
      <li>
        <strong>The search for the tone starts lower.</strong> It normally starts at 200&nbsp;Hz. That stops mains hum at 50 or 100&nbsp;Hz being mistaken for the signal. A simulation has no hum. So an import lowers the start to the
        bottom of the analysed band. A step at 50&nbsp;Hz is then measured at 50&nbsp;Hz. It does not lock onto
        whatever sits above it.
      </li>
      <li>
        <strong>Import needs at least two runs.</strong> The dialog blocks the button with an amber line when fewer
        are ticked.
      </li>
      <li>
        <strong>The Load box counts.</strong> On THD vs amplitude, the Load (Ω) typed on that screen is used for the
        power axis. Type it before you import.
      </li>
    </ul>
    <p>
      The sweep keeps each point's spectrum as a preview. Click a point on the chart to see what it was measured from,
      as on a measured sweep. A sweep stores its points as figures, not samples. So there is nothing to recompute from.
      <strong>Re-analyse</strong> is not offered. Import again for a different window or start time.
    </p>
    <p>
      Everything the sweep cannot know is left out. There is no generator on the simulator side. So there is no drive
      level and no input-voltage axis on THD vs frequency. There is no load, so no power. There is no averaging and no
      noise pass. The settings that a report prints say what produced the curve.
    </p>

    <h3>What is left out and what is refused</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>The run</th><th>What happens</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>A run with no tone in the band, or on a frequency another run already read</td>
          <td>
            <strong>Left out, not refused.</strong> A <code>.step</code> that runs past the band takes every run up
            there with it. One bad step must not throw away fifty good ones. The dialog stays open afterwards and names
            what it dropped. The stored result names it too. So a sweep that is not the whole file can say which runs
            are missing. Only a file with fewer than two usable runs is refused. A run with no tone is named, because
            what the peak search settles on instead is noise. Widen the band, or untick that run.
          </td>
        </tr>
        <tr>
          <td>Steps closer together than one bin, on THD vs frequency</td>
          <td>
            Two steps closer than the bin width land on the same bin. The app counts them as the same frequency. The
            bin width is 1 ÷ the saved seconds. So you need one second of saved run per hertz of spacing. Simulate for
            longer, space the steps more widely at the bottom, or untick the ones that collide.
          </td>
        </tr>
        <tr>
          <td>A transient with no <code>.step</code>, on THD vs frequency</td>
          <td>
            Refused. One run is one point and a curve needs at least two. The dialog says so. Import it on an
            <strong>FFT analysis</strong> measurement, where it becomes one spectrum. Or add
            <code>.step param freq 50 5050 100</code> to the schematic and sweep the tone.
          </td>
        </tr>
        <tr>
          <td>A step over something other than the tone, on THD vs frequency</td>
          <td>
            Refused. If every run measures the same frequency, there is no sweep axis. The message points at the FFT
            screen, where each run becomes its own spectrum.
          </td>
        </tr>
        <tr>
          <td>Runs that all sit at one level, on <strong>THD vs amplitude</strong></td>
          <td>
            Refused. A <code>.step</code> over a component value plays every run at the same drive. The points would
            stack on one x. The levels must span at least 1&nbsp;dB over the whole set. An amplifier that compresses at
            the top of its range still clears that. So the most interesting point of the curve is never thrown away.
            The refusal points at the FFT screen.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Example: THD vs frequency from a tone-stepped run</h3>
    <p>
      The file is the same amplifier with a <code>.step</code> over the tone. The schematic has
      <code>.options plotwinsize=0</code>, <code>.tran 0 200m 0 2u</code>, <code>.param freq 1k</code> and
      <code>.step oct param freq 10 40k 5</code>. The source is <code>SINE(0 {amplitude} {freq})</code> with
      <code>.param amplitude 500m</code>. It saves <code>.save V(IN) V(OUT) V(PREAMP)</code>. That is 61 runs, 3 traces
      and 220&nbsp;MB. LTspice wrote a <code>.log</code> beside the file with one <code>.step freq=…</code> line per run.
    </p>
    <ol>
      <li>Open a <strong>THD vs frequency</strong> measurement. Open the History tab. Press <strong>Import sim…</strong>.</li>
      <li>Pick the file. The grey box says <em>Runs 61 (stepped)</em>.</li>
      <li>
        The band opens as <em>5</em> to <em>100000</em> Hz. <strong>FFT size</strong> opens on <em>65536
        (suggested)</em>. The box near the bottom says <em>200.00 ms analysed → 5.00 Hz bins at 327.7 kHz</em>.
      </li>
      <li>
        A red line says <em>This run is too short for this band</em>. 5&nbsp;Hz is only 1.0 bins in. It asks for at
        least 800&nbsp;ms. The line is a warning. It does not block the import.
      </li>
      <li>Press <strong>Import</strong>. A progress line counts the runs as the app analyses them. A file with many runs takes longer.</li>
    </ol>
    <ManualShot
      shot="simulation-import-thdf-note"
      :width="1120"
      :height="1100"
      alt="The Import simulation dialog for a stepped run of 61 runs. The grey box lists Runs 61. An amber line says this is a stepped run. A red line says the run is too short for this band. At the bottom an amber box says Imported, left out 4 of the 61 runs, and names them."
      caption="After the import, the dialog stays open and names the runs it left out."
    />
    <p>
      The amber box says <em>Imported. Left out 4 of the 61 runs: step freq=11.487, step freq=15.1572, step freq=17.411,
      step freq=26.3902 — the same frequency as an earlier run, which 5 Hz bins cannot tell apart.</em> Those steps are
      closer than one 5&nbsp;Hz bin to an earlier step. Press <strong>Close</strong>. Press the eye on the row. Press
      <strong>Autofit</strong>.
    </p>
    <ManualShot
      shot="simulation-import-thdf-result"
      :width="1340"
      :height="900"
      alt="A distortion against frequency chart from 10 hertz to 50 kilohertz. The THD line sits near 0.35 percent from 40 hertz to 8 kilohertz, rises slightly near 10 to 16 kilohertz, then falls. Below 35 hertz the lines jump to tens of percent. The History row shows the SIM chip."
      caption="The imported sweep, from the 200 ms run. The points below about 35 Hz are not usable."
    />
    <ul>
      <li>
        <strong>From about 40&nbsp;Hz to 8&nbsp;kHz</strong> the THD line sits at about 0.35&nbsp;%. The third harmonic
        (orange) carries most of it. The second harmonic (blue) is near 0.1&nbsp;%. The curve rises to about
        0.42&nbsp;% around 10 to 16&nbsp;kHz and then falls.
      </li>
      <li>
        <strong>Below about 35&nbsp;Hz the lines jump to tens of percent.</strong> That is the short run, not the
        amplifier. A 10&nbsp;Hz tone has two cycles in 200&nbsp;ms, and the bins are 5&nbsp;Hz wide. The red line in the
        dialog predicted it. A run of 800&nbsp;ms or more would fix it.
      </li>
      <li>Click a point on the chart to see the spectrum it was measured from.</li>
    </ul>

    <h3>Example: THD vs amplitude from a level-stepped run</h3>
    <p>
      The file is the same amplifier with a <code>.step</code> over the level. The schematic has
      <code>.options plotwinsize=0</code>, <code>.tran 0 100m 0 2u</code>, <code>.param freq 1k</code>,
      <code>.step oct param amplitude 1m 500m 5</code> and <code>.save V(IN) V(OUT) V(PREAMP)</code>. The source is
      <code>SINE(0 {amplitude} {freq})</code>. That is 46 runs, from 1&nbsp;mV to 500&nbsp;mV peak. This file has no
      <code>.log</code>, so the runs are numbered.
    </p>
    <ol>
      <li>Open a <strong>THD vs amplitude</strong> measurement. Type <em>8</em> in <strong>Load (Ω)</strong> on the Sweep panel.</li>
      <li>Open the History tab. Press <strong>Import sim…</strong>. Pick the file.</li>
      <li>Set <strong>Left channel</strong> to <em>V(out) (V)</em>. Set <strong>Drive node</strong> to <em>V(in) (V)</em>.</li>
      <li>
        Read the amber lines. The run saves 100&nbsp;ms. That gives 10.00&nbsp;Hz resolution. The line says 20&nbsp;Hz is
        only 2.0 bins in. The band opens as 10 to 100000 Hz. The red line asks for 400&nbsp;ms. Both are warnings. They
        do not block the import.
      </li>
      <li>Press <strong>Import</strong>. Press the eye on the row. Press <strong>Autofit</strong>.</li>
    </ol>
    <ManualShot
      shot="simulation-import-thda-dialog"
      :width="1120"
      :height="1100"
      alt="The Import simulation dialog for 46 stepped runs. The second field is named Drive node and holds V(in). Amber lines say the runs are numbered and that the run is coarse at the bottom of the band. The band opens as 10 to 100000."
      caption="For THD vs amplitude the second trace is called Drive node."
    />
    <ManualShot
      shot="simulation-import-thda-result"
      :width="1340"
      :height="900"
      alt="A distortion against output voltage chart on log axes, from about 6 millivolts to 2.8 volts. The THD line rises from 0.0002 percent to about 0.35 percent. The blue second harmonic leads at low levels and the orange third harmonic crosses it near 1 volt."
      caption="The imported level sweep. The row below carries the SIM chip."
    />
    <ul>
      <li>
        <strong>The THD line rises with level.</strong> It starts near 0.0002&nbsp;% at about 6&nbsp;mV of output. It
        reaches about 0.35&nbsp;% at about 2.8&nbsp;V. That is 1&nbsp;W into 8&nbsp;Ω.
      </li>
      <li>
        <strong>The second harmonic (blue) leads at low levels.</strong> The third harmonic (orange) rises faster. It
        crosses the second near 1&nbsp;V and leads above that.
      </li>
      <li>
        <strong>The chart's x axis is the output voltage here.</strong> The drive node gives the
        <strong>Input voltage</strong> axis. Choose it with the <strong>X axis</strong> control in the Display panel.
      </li>
    </ul>

    <h2 id="scope">Oscilloscope: a transient run becomes a waveform</h2>
    <p>
      On an <strong>Oscilloscope</strong> measurement the same transient run is kept as a <strong>waveform</strong>. The
      app analyses it into nothing. It lands in History like a saved capture. Tick it and it appears under the live trace
      as a reference. It is cut to the window on screen and placed by time. The dialog is called <strong>Import simulated
      waveform</strong>.
    </p>
    <p>
      <strong>t&nbsp;=&nbsp;0 goes where this screen's trigger fires.</strong> A simulation has no trigger of its own.
      So the import runs the scope's trigger over the chosen trace. It takes the level as it stands on the chart. It takes the hysteresis and the source from the trigger panel. It takes the slope from the saved settings. It puts t&nbsp;=&nbsp;0 on the first crossing after <strong>Start</strong>. The simulated waveform then sits on the same
      instant of the cycle as the capture you compare it with.
    </p>

    <h3>What to put in the schematic</h3>
    <ol>
      <li>Add <code>.options plotwinsize=0</code> on LTspice.</li>
      <li>Add a maximum step: <code>.tran 0 30m 10m 1u</code>. On QSPICE write <code>.tran 0 30m 0 1u</code>.</li>
      <li>A few periods are enough.</li>
      <li>Optional: <code>.step</code> over anything. Each run becomes its own waveform.</li>
    </ol>

    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Left channel, Right channel</td><td>The traces that become channel A and channel B. Right can stay empty.</td></tr>
        <tr>
          <td>Start (ms)</td>
          <td>Where the waveform starts. Skip the startup transient. The app searches for the trigger from here.</td>
        </tr>
        <tr>
          <td>Stop (ms)</td>
          <td>
            Where the waveform ends. The dialog opens on the whole run if it fits, and on the end of it if it does not.
            It says the longest window the rate allows.
          </td>
        </tr>
        <tr>
          <td>Level offset (dB)</td>
          <td>
            For a divider or a pad. <strong>The app applies it to the stored samples.</strong> You cannot change it
            afterwards, unlike the FFT import.
          </td>
        </tr>
        <tr><td>Name</td><td>Leave it empty for the file name and the left trace.</td></tr>
      </tbody>
    </table>

    <ul>
      <li>
        <strong>The app triggers on the trace with its own mean removed.</strong> That is how the analyzer's AC-coupled
        inputs see a signal. A plate node at 250&nbsp;V would otherwise never cross a 0.1&nbsp;V trigger level. The
        stored samples keep their DC. The chart removes the mean for display anyway. The CSV holds the node's real
        voltage.
      </li>
      <li>
        <strong>A level the run never crosses falls back to the run's own 50&nbsp;% level.</strong> A flat trace puts
        t&nbsp;=&nbsp;0 at the start of the window. Either case is written in the result's notes. The app uses a pulse-width, window, dropout or runt trigger as a plain edge at its level and slope. It uses a math or stimulus source as the left trace. It also uses the left trace when the source is channel B and there is no right trace.
      </li>
      <li>
        <strong>The waveform keeps the simulator's own rate.</strong> That is the median timestep, as for the spectrum.
        The app does not thin it out to 48–192&nbsp;kS/s. An edge, ringing or overshoot is there as simulated. A
        waveform holds at most 4&nbsp;194&nbsp;304 samples a channel. At 1&nbsp;MHz that is 4.2&nbsp;s.
      </li>
      <li>
        A current trace is drawn on the volts axis as if it were volts. The dialog warns you.
      </li>
    </ul>
    <p>
      <strong>Re-analyse</strong> is not offered. The samples are the whole result. Like every reference trace, you
      cannot measure anything off it on screen.
    </p>

    <h3>Example: the EL84 output under a live trace</h3>
    <p>
      The file is the transient run of the FFT example. Its schematic has <code>.tran 0 250m 5m 1u</code>. The
      live trace is the simulator's <em>Straight wire</em>, captured with <strong>Single</strong> on the
      <strong>Scope 1 kHz</strong> measurement.
    </p>
    <ol>
      <li>Press <strong>Single</strong>. Open the History tab. Press <strong>Import sim…</strong>. Pick the file.</li>
      <li>
        The grey box says <em>Stored at 1000.0 kHz</em> and <em>Traces 140</em>. <strong>Left channel</strong> opens on
        <em>V(out) (V)</em>.
      </li>
      <li>Type <em>10</em> in <strong>Start (ms)</strong>. Type <em>16</em> in <strong>Stop (ms)</strong>.</li>
      <li>
        The box near the bottom says <em>5,999 samples per channel at 1000.0 kHz</em>. It says where t = 0 will go: on
        the first crossing of 0.00 V on the left trace.
      </li>
      <li>Press <strong>Import</strong>. Press the eye on the row.</li>
    </ol>
    <ManualShot
      shot="simulation-import-scope-dialog"
      :width="1120"
      :height="664"
      alt="The Import simulated waveform dialog over the oscilloscope screen. It shows Left channel V(out), Start 10, Stop 16, Level offset 0 and the line 5,999 samples per channel at 1000.0 kHz with the sentence about where t equals 0 goes."
      caption="The Import simulated waveform dialog. Stop may be at most 4194 ms after Start at this rate."
    />
    <ManualShot
      shot="simulation-import-scope-result"
      :width="1340"
      :height="900"
      alt="The oscilloscope screen. A blue live sine of about 0.7 volts peak runs across the whole window. A teal simulated sine of about 4.15 volts peak covers six cycles from minus 0.5 to plus 5.5 milliseconds, with a rising crossing on the trigger line at 0."
      caption="The simulated waveform (teal) under the live trace (blue). Both cross zero upward at t = 0."
    />
    <ul>
      <li>
        <strong>The two traces line up on the trigger.</strong> Both rise through 0 V at t&nbsp;=&nbsp;0. The simulated
        trace covers the window you stored, from −0.5&nbsp;ms to 5.5&nbsp;ms.
      </li>
      <li>
        <strong>The simulated trace is about 4.15&nbsp;V at its peak.</strong> The live trace is about 0.7&nbsp;V. They
        are different circuits. The picture shows how an imported waveform is drawn, not a match.
      </li>
      <li>The row has a <strong>SIM</strong> chip and no <strong>Re-analyse</strong> entry.</li>
    </ul>

    <h2 id="ac">Frequency response and Stepped sine response: an AC sweep</h2>
    <p>
      An AC analysis is the quickest useful thing a simulator can tell you about an amplifier. It shows where the amplifier rolls off. It shows how much phase is left at the top of the band. It shows whether the feedback loop has any margin. It runs in a second or two where a transient run takes minutes. The answer is exact, not estimated from a windowed
      record. Import it on a <strong>Frequency response</strong> or <strong>Stepped sine response</strong> measurement.
      It draws on the Bode chart under the measured curve. The Nyquist, Nichols, pole-zero and |H(s)| views all work off
      it as they do off a chirp. The dialog is called <strong>Import simulated response</strong>. The
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button> page
      has the full steps and a worked example.
    </p>

    <h3>What to put in the schematic</h3>
    <p>
      Add one directive: <code>.ac dec 100 1 1Meg</code>. It means logarithmic spacing, 100 points per decade, then the
      range.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Part</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><code>dec</code></td>
          <td>
            Points spread evenly in <em>ratio</em>, which is how the chart draws them. Use this, not <code>lin</code>.
            A linear sweep puts almost every point in its top decade. The bottom of the band is then drawn from a
            handful of points. The import says so if you do. A <code>lin</code> sweep that starts at
            <strong>0 Hz</strong> has that one point left out, with a warning. DC has no phase delay and no place on a
            logarithmic axis. The rest of the sweep is imported unchanged.
          </td>
        </tr>
        <tr>
          <td><code>100</code></td>
          <td>
            Points per decade. It sets how closely a corner can be located. 100 is 2.3&nbsp;% between points, 20 is
            12&nbsp;% and 5 is 58&nbsp;%. Below about 20 the import warns.
          </td>
        </tr>
        <tr>
          <td>the range</td>
          <td>
            Go well past the band you care about in both directions. The app cannot find corners outside the sweep. They
            read as clamped.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <code>.options plotwinsize=0</code> and <code>numdgt=7</code> do nothing here. They are about how a transient
      waveform is stored. An AC run has no waveform. Keep one sweep at 65&nbsp;536 points or fewer. The import refuses a
      longer one.
    </p>

    <h3>The dialog, in short</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Output trace</td>
          <td>The node whose response this is, usually the output. It opens on a <code>V(out)</code> trace if there is one.</td>
        </tr>
        <tr>
          <td>Reference trace</td>
          <td>
            Divide the output by this. Pick the <strong>input node</strong>. That is what a bench measurement does. It
            also makes the answer the circuit's own gain. It is the only way to be right if the AC source is not exactly
            1. The dialog opens on <code>V(in)</code> if it finds one.
          </td>
        </tr>
        <tr>
          <td>Analysed band (Hz)</td>
          <td>Where the corners are searched for. It opens on 20–20000. You can change it afterwards.</td>
        </tr>
        <tr><td>Level offset (dB)</td><td>For a divider or a pad.</td></tr>
        <tr><td>Bandwidth reference</td><td><em>Passband median</em> or <em>Trace peak</em>.</td></tr>
        <tr>
          <td>Reference band (Hz)</td>
          <td>The band the passband median is taken over. It opens on 200–2000. It is capped. The corners themselves are not.</td>
        </tr>
        <tr><td>Name</td><td>Leave it empty for the file name and the output trace.</td></tr>
        <tr><td>Sweeps to import</td><td>Appears for a stepped file. Each ticked sweep becomes its own result.</td></tr>
      </tbody>
    </table>

        <p>
      <strong>An example.</strong> The file is an LTspice <code>.ac</code> run of a push-pull tube amplifier. It holds 771
      points from 0.100&nbsp;Hz to 5.00&nbsp;MHz at 100 points per decade, with 140 traces. The dialog opens on
      <em>V(out)</em> and the reference <em>V(in)</em>. The box near the bottom says <em>771 points over 7.70 decades →
      2.33 % between points</em>.
    </p>
    <ManualShot
      shot="fr-import-dialog"
      :width="1600"
      :height="1100"
      alt="The Import simulated response dialog: a box with the file path and its facts, Output trace V(out), Reference trace V(in), the analysed band 20 to 20000 hertz, level offset 0, Passband median as the bandwidth reference with a 200 to 2000 hertz band, a name box and the Import button."
      caption="The Import simulated response dialog, after the file was chosen."
    />
    <ManualShot
      shot="fr-import-overlay"
      :width="1246"
      :height="834"
      alt="The measured tube amplifier gain in black, about 0 dB in the middle, and the imported simulation in red, about plus 18 dB in the middle, rolling off at both ends."
      caption="The imported amplifier simulation (red) drawn over a measured curve (black)."
    />
    <p>
      The imported circuit has about +18&nbsp;dB of gain. It rolls off below about 30&nbsp;Hz and above about
      100&nbsp;kHz.
    </p>

    <h3>Pick a reference trace</h3>
    <p>
      The output trace on its own is the transfer function only if the simulator's AC source is exactly 1. That is
      LTspice's <code>AC 1</code> default. Picking the <strong>input node</strong> as the reference divides one by the
      other. On the QSPICE reference circuit, the input sags to 0.9914 at 1&nbsp;kHz under its own loading. That is
      0.075&nbsp;dB of difference. The import warns when the reference varies by more than a tenth of a decibel.
    </p>
    <p>
      With a reference, the result keeps three curves: the gain, and both of the single curves it came from. So you can
      undo and redo the division later. Without a reference, the result keeps the single gain curve. Its levels are then
      dB relative to 1&nbsp;V.
    </p>

    <h3>What an AC run cannot tell you</h3>
    <p>
      <strong>An AC analysis is a small-signal linearisation about the operating point.</strong> The simulator finds the
      bias, linearises everything around it and solves the resulting linear circuit at each frequency. Two things follow:
    </p>
    <ul>
      <li>
        <strong>It says nothing about distortion, clipping or slew limiting.</strong> A circuit that sounds dreadful at
        real levels still shows a perfectly clean AC response. The transient import on an FFT analysis measurement
        answers that question.
      </li>
      <li>
        <strong>The drive level does not exist.</strong> Every level gives the same curve. So the import offers no
        level control, and the stored result records none.
      </li>
    </ul>

    <h3>There is no smoothing</h3>
    <p>
      Fractional-octave smoothing exists to tame measurement noise. A simulated curve has none. Smoothing it would only
      throw detail away. Leaving it alone also lets the sweep be stored at full resolution. That is what makes the band
      and the bandwidth reference changeable afterwards. <strong>Re-analyse</strong> on the row re-runs the corner search
      over the stored curve without the file. Narrow the band and widen it again, and the original corners come back.
    </p>
    <p>
      A re-analysis cannot change two things, for the same reason as on the transient side. It cannot change which traces were imported. It cannot change what to divide a single imported curve by. The dialog says "This result holds only one curve, so there is nothing to divide it by".
    </p>
    <p>
      Branch currents can be imported here too. The app measures them correctly, but they are in amps. Their levels are
      dB relative to 1&nbsp;A. The chart's axis and the noise-density figures are written for volts. Read the shape and
      the relative figures, not the absolute levels. The dialog says so when you choose a current trace. To get
      <em>ohms</em>, use the impedance import below.
    </p>

    <h2 id="impedance">Impedance: an AC sweep read as ohms</h2>
    <p>
      Open the file on an <strong>Impedance</strong> measurement. The app reads it as ohms. It divides one node voltage by the current through the source that drives it. It does this at every frequency the simulator solved. A modelled driver,
      crossover or output transformer then draws under the measured one. The resonance readout and the component fit
      work off it as they work off a bench curve. The dialog is called <strong>Import simulated impedance</strong>. The
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button> page has the full steps and a
      worked example.
    </p>
    <p>
      The schematic has to <em>save</em> a current. LTspice saves everything by default. If you have a
      <code>.save</code> line, add the source's current to it:
    </p>
    <p><code>.save V(spk) I(V1)</code></p>
    <p>
      A simple recipe is a 1&nbsp;V AC source across the part. A 1&nbsp;A AC current source works as well. The voltage
      then <em>is</em> the impedance.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Voltage across it</td>
          <td>
            The node the source drives. It is the top of the thing being measured. The form opens on one whose name says
            so (<code>in</code>, <code>dut</code>, <code>load</code>, <code>spk</code>…). Where nothing is named
            helpfully, it opens on the first voltage.
          </td>
        </tr>
        <tr>
          <td>Current through it</td>
          <td>
            Normally the source's own, <code>I(V1)</code>, which is what the form opens on. Both are required. That
            removes an assumption rather than adding work. With a 1&nbsp;A source the current column is a constant 1. So
            picking it <em>is</em> the "read the voltage as ohms" shortcut.
          </td>
        </tr>
        <tr>
          <td>Current direction</td>
          <td>
            A source's current flows into its own <strong>+</strong> terminal. So V/I usually comes out half a turn
            round. A flat 6.8&nbsp;Ω load reads −6.8&nbsp;Ω at 180°. A swapped bench fixture gives the same signature.
            <strong>Automatic</strong> flips it when most of the curve has a negative real part. No passive one-port can
            have that. The dialog says so in a warning. The other two settings, <em>As the simulator stored it</em> and
            <em>Inverted</em>, are there if you disagree.
          </td>
        </tr>
        <tr><td>Name, Notes</td><td>Leave the name empty for the file name and the two traces.</td></tr>
        <tr><td>Sweeps to import</td><td>Appears for a stepped file. Each ticked sweep becomes its own impedance result.</td></tr>
      </tbody>
    </table>

        <p>
      <strong>An example.</strong> The file is the exact AC solution of a voice coil and cone model. The netlist is
      <code>V1 in 0 AC 1</code>, <code>Re in a 6.4</code>, <code>Rm a 0 53.6</code>, <code>Lm a 0 75.83m</code>,
      <code>Cm a 0 164.96u</code> and <code>.ac dec 100 1 1Meg</code>. The file holds 601 points from 1&nbsp;Hz to
      1&nbsp;MHz. The dialog picks <em>V(in)</em> and <em>I(V1)</em> by itself and the direction stays
      <em>Automatic</em>.
    </p>
    <ManualShot
      shot="impedance-import-dialog"
      :width="1100"
      :height="690"
      alt="The Import simulated impedance dialog. It shows the file path, Run AC Analysis, 601 points, a sweep from 1 hertz to 1 megahertz, one voltage and one current. The voltage is V(in), the current is I(V1), the direction is Automatic."
      caption="The import dialog, with the traces it picked for itself."
    />
    <ManualShot
      shot="impedance-import-overlay"
      :width="1246"
      :height="810"
      alt="The measured loudspeaker curve and the imported model curve drawn on top of each other on a log frequency axis from 1 hertz to 1 megahertz. Both peak at 60 ohms near 45 hertz."
      caption="A measured loudspeaker and the imported model, on one chart."
    />
    <p>
      Both curves peak at 60&nbsp;Ω near 45&nbsp;Hz. The Readings tab reads <em>fs 45.00 Hz</em> for the measurement and for
      the imported row.
    </p>

    <p>
      <strong>There is no fixture, and the stored settings say so.</strong> There is no reference resistor, no open or
      short standard and no drive level. A division of two solved quantities needs none of them. Those rows carry zeros.
      They do not carry figures that would describe a bench run that never happened. A report on the result prints what
      produced it instead.
    </p>
    <p>
      An AC analysis is a linearisation. So the result has no impedance rise of a driver with excursion. It has no core saturation. It has no inductor going nonlinear at power.
    </p>

    <h2 id="stepped">A .step in an AC run: one result per step</h2>
    <p>
      <code>.step param ra 22k 35k 1k</code> beside an <code>.ac</code> directive runs the sweep once per value. The
      simulator writes them all into one file. The dialog says how many sweeps the file holds. It offers them as a list
      of tick boxes, all ticked. Each sweep you keep becomes a <strong>result of its own</strong>.
    </p>
    <p>
      Separate results are more useful than one result holding fourteen curves. Each appears on its own row in History.
      You can tick the two you want to compare. You can delete the eight that were a dead end. You can report on one. Three at a time
      can be shown over each other. That is the overlay limit everywhere in the app. A stepped <code>.tran</code> run is
      read as described above. A transient run with a <code>.step</code> that you import on an FFT analysis measurement
      also gives one result per run.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>What you see</th><th>Why</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Names like <code>… - ra=29000</code> from LTspice</td>
          <td>
            The step values are not in the <code>.raw</code> at all. The header says <code>stepped</code> and nothing
            more. LTspice writes one <code>.step ra=29000</code> line per step into the <code>.log</code> beside it. The
            names come from there. Keep the log next to the raw file and the results name themselves.
          </td>
        </tr>
        <tr>
          <td>Names like <code>… - step 2 of 3</code> from QSPICE</td>
          <td>
            QSPICE prints the same lines to its console and writes no log file. There is nothing on disk to read them
            from. The sweeps are numbered in the order they ran.
          </td>
        </tr>
        <tr>
          <td>Each result has its own corners</td>
          <td>
            The app analyses every sweep on its own. It has its own passband reference, its own ±1&nbsp;dB and
            −3&nbsp;dB corners and its own delay curves. That is the point of stepping: the figures are what you are
            comparing.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A stepped file must carry the <code>stepped</code> flag in its header. The app cuts the sweeps where the axis stops
      increasing. A time axis that goes backwards in a file that does not say it is stepped is refused.
    </p>

    <h2 id="scratch">The file is a scratch file, and both simulators can delete it</h2>
    <p>
      A <code>.raw</code> or <code>.qraw</code> is working data, not a document. The next run of the same schematic
      overwrites it. <strong>Both simulators have a setting that deletes it by itself:</strong>
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Simulator</th>
          <th>Setting</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>LTspice</td>
          <td>
            <strong>Automatically delete .raw files</strong>, in
            Tools&nbsp;&rsaquo;&nbsp;Control&nbsp;Panel&nbsp;&rsaquo;&nbsp;Operation.
          </td>
        </tr>
        <tr>
          <td>QSPICE</td>
          <td><strong>Auto delete simulation data files</strong>, in its settings.</td>
        </tr>
      </tbody>
    </table>
    <div class="manual-warning">
      <p>
        <strong>With either setting ticked, the file exists only while the simulator still has the run open.</strong>
        Close the simulator after simulating and the file goes with it. Import it first, with the simulator left open.
        Only then close it. If the file browser shows an empty folder where you expected a <code>.raw</code>, that
        setting is the usual reason. Run the simulation again and leave the window open.
      </p>
    </div>
    <p>
      You can also untick the setting. That is worth doing on a schematic you are iterating on. The cost is disk space.
      These files are large, because they hold every node of every timestep. The EL84 transient example used on this page
      is <strong>276&nbsp;MB</strong> for 245&nbsp;ms of a push-pull amplifier.
    </p>
    <p>
      None of this affects a simulation you have already imported. Tonebench stores the samples of the traces you chose inside the project file. The source file may not be there later. See
      <strong>Changing the settings afterwards</strong> above.
    </p>

    <h2>After the import: what Re-analyse can change</h2>
    <p>
      The <strong>⋯</strong> menu of a SIM row has <strong>Re-analyse…</strong> only for the imports that store something to
      recompute. Everything is in the History tab.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Measurement</th><th>Re-analyse can change</th><th>It cannot change</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>FFT analysis</td>
          <td>Window, FFT size, level offset, band, whole-cycle lock, Analyse from (forwards only).</td>
          <td>The traces. The bin width.</td>
        </tr>
        <tr>
          <td>THD vs frequency, THD vs amplitude</td>
          <td>Not offered. A sweep stores figures, not samples.</td>
          <td>Import again for another window or start time.</td>
        </tr>
        <tr>
          <td>Oscilloscope</td>
          <td>Not offered. The samples are the whole result.</td>
          <td>The level offset is baked into the samples.</td>
        </tr>
        <tr>
          <td>Frequency response, Stepped sine response</td>
          <td>
            Analysed band, bandwidth reference (mode and band), level offset, and which curve divides which. The last
            one only if both curves were stored. The dialog is <strong>Re-analyse simulated response</strong>.
          </td>
          <td>The traces. A reference you did not import.</td>
        </tr>
        <tr>
          <td>Impedance</td>
          <td>The current direction, in the dialog <strong>Re-analyse simulated impedance</strong>.</td>
          <td>
            The two traces. Negating an impedance leaves the magnitude alone and moves the phase half a turn. That is
            why the direction can be turned over without the file. An impedance curve has no band and no reference
            level.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What is refused, and why</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>File</th>
          <th>What happens</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Too coarsely stepped for the band</td>
          <td>
            Refused. The message names <code>.options plotwinsize=0</code> (LTspice) or a maximum timestep (QSPICE). See
            above for what it costs.
          </td>
        </tr>
        <tr>
          <td>An <code>.op.raw</code> or <code>.qopraw</code></td>
          <td>
            Refused. It is the operating-point file the simulator writes beside every run. It holds one solution, not a
            waveform.
          </td>
        </tr>
        <tr>
          <td>An <code>.ac</code> run, on a transient screen</td>
          <td>
            Refused <em>there</em>. The message says where it belongs. It is a frequency response, not a waveform. It
            imports on a <strong>Frequency response</strong> measurement instead.
          </td>
        </tr>
        <tr>
          <td>A transient run, on an AC screen</td>
          <td>Refused. The message says to open it on an FFT analysis measurement instead.</td>
        </tr>
        <tr>
          <td>LTspice's own FFT export</td>
          <td>
            Refused. It is already a spectrum, windowed by LTspice. Import the transient run itself. The window and the
            resolution are then yours to choose.
          </td>
        </tr>
        <tr>
          <td>An AC sweep with more than 65&nbsp;536 points</td>
          <td>Refused. A <code>.ac dec 100</code> sweep of the audio band is far below that.</td>
        </tr>
        <tr>
          <td>A <code>.dc</code>, <code>.noise</code> or <code>.tf</code> run</td>
          <td>Refused, with the run's own name echoed back. No screen here takes one.</td>
        </tr>
        <tr>
          <td>A run whose current is missing, on Impedance</td>
          <td>
            The dialog says the file holds no current trace. Add the source's current to what the simulation saves.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A transient run with a <code>.step</code> is <strong>not</strong> refused. An FFT analysis reads it as one result per run. The two THD sweeps read it as one sweep. The Oscilloscope reads it as one waveform per run.
    </p>

    <h2 class="manual-advanced">Advanced: how the import reads a file</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to import a file. Every formula below
      comes from the import code. Where a convention is the app's own, the text says so.
    </p>

    <h3>1. The container</h3>
    <p>
      Both simulators write the same binary container: a text header, then the data. The header is UTF-16, and older
      ASCII headers are read too. The app finds the layout from the file size. It does not trust the <code>double</code>
      flag. That is why the layouts of both simulators read. The kind of run comes from the
      <code>Plotname:</code> line: Transient, Operating Point, AC Analysis, FFT or other. Each importer accepts only its
      own kind and refuses the rest by name.
    </p>
    <p>
      A transient file stores the time column as a signed number. LTspice may also write a start offset
      <ManualMath tex="t_0" /> in the header. The app turns the column into absolute seconds:
    </p>
    <ManualMath display tex="t_i=\lvert s_i\rvert+t_0" />
    <p>
      QSPICE writes no offset line. It rebases its saved window to start at 0. That is why <em>Analyse from</em> counts
      from 0 on QSPICE. An AC file stores each trace as a complex pair, a real and an imaginary 64-bit float. A
      <code>.step</code>ped file carries the <code>stepped</code> flag. The app cuts it into sweeps where the abscissa
      stops increasing. The sweeps need not be the same length. LTspice's <code>.log</code> names the steps. A number in
      the log is rounded to 6 significant figures.
    </p>

    <h3>2. The time axis and the rate</h3>
    <p>
      Let <ManualMath tex="\Delta t_i=t_{i+1}-t_i" />. The app takes the median and the maximum of the steps. The native
      rate is the reciprocal of the <em>median</em> step. A simulator takes a few very short steps at a discontinuity.
      The mean would follow them.
    </p>
    <ManualMath display tex="f_{\mathrm{nat}}=\frac{1}{\operatorname{median}(\Delta t_i)}" />
    <p>
      A gap of <ManualMath tex="\Delta t_{\max}" /> cannot show anything above <ManualMath tex="1/(2\,\Delta t_{\max})" />.
      So the import refuses a file whose coarsest step cannot carry the top of the measurement band
      <ManualMath tex="f_{\mathrm{hi}}" />:
    </p>
    <ManualMath display tex="\frac{1}{2\,\Delta t_{\max}}\;\lt\;f_{\mathrm{hi}}\;\Rightarrow\;\text{refused}" />
    <p>
      The samples go onto an even grid by linear interpolation. The grid rate is the native rate, held between a floor
      and a ceiling. The floor is four times the band top. The ceiling is 64 times the coarsest step's rate. The ceiling
      is the difference between working and falling over. A QSPICE run with 6&nbsp;ps steps would otherwise need sixteen
      billion samples for a tenth of a second.
    </p>
    <ManualMath display tex="f_{\mathrm{r}}=\operatorname{clamp}\!\Big(f_{\mathrm{nat}},\ \min(F_{\mathrm{floor}},F_{\mathrm{ceil}}),\ \max(F_{\mathrm{floor}},F_{\mathrm{ceil}})\Big),\qquad F_{\mathrm{floor}}=4f_{\mathrm{hi}},\ \ F_{\mathrm{ceil}}=\frac{64}{\Delta t_{\max}}" />
    <p>
      When <ManualMath tex="f_{\mathrm{r}}" /> is below the native rate by more than 0.1&nbsp;%, the dialog adds an
      "adaptive timesteps" warning. Linear interpolation is a decision, not laziness. The input is already dense against
      the band. It is not adequate for a compressed waveform. That is why the app refuses one.
    </p>

    <h3>3. The FFT analysis</h3>
    <p>
      The import subtracts each trace's mean and stores the removed value. The scope import keeps the DC. Each column is then quantised and stored as the result's samples, at the grid rate of section 2. The stored samples start at the Analyse-from
      time. Call the usable length <ManualMath tex="T" /> (end of the run minus the start time). The analysis rate and
      the bin width follow from it:
    </p>
    <ManualMath display tex="f_s=\frac{N}{T},\qquad \Delta f=\frac{f_s}{N}=\frac{1}{T}" />
    <p>
      So the FFT size <ManualMath tex="N" /> cancels out of the bin width. <ManualMath tex="N" /> is clamped between 1024
      and <ManualMath tex="2^{20}" />, and to the largest power of two the samples can fill. With
      <ManualMath tex="f_{\mathrm{nat}}" /> as the native rate:
    </p>
    <ManualMath display tex="N_{\max}=\max\{\,2^k:\ 2\cdot 2^k\le T f_{\mathrm{nat}}\,\}" />
    <p>
      The record is built by low-pass filtering and then thinning to <ManualMath tex="f_s" />. The filter is designed for
      160&nbsp;dB of stopband attenuation. Its passband ends at 0.9 of the new Nyquist frequency. The figure 160 comes
      from the image of the source grid. Thinning replicates the input about the source rate. A tone at
      <ManualMath tex="f" /> leaves a line at <ManualMath tex="\lvert m f_{\mathrm{source}}\pm k f\rvert" /> in the band.
      That line is a harmonic of nothing. At 160&nbsp;dB it sits at −216&nbsp;dBc, below anything a simulation can show.
    </p>
    <p>
      The level offset <ManualMath tex="L" /> in dB multiplies the record, at analysis time and never in the stored
      samples:
    </p>
    <ManualMath display tex="x[n]\leftarrow x[n]\cdot 10^{L/20}" />
    <p>
      The record then goes through the same code as the FFT screen: the same window, the same tone search, the same
      harmonic sums and the same noise integrals. There is no averaging, because a simulation is deterministic. There is
      no weighting, no filter and no mains exclusion. The tone search starts at
      <ManualMath tex="\min(200\ \mathrm{Hz},\,f_{\mathrm{lo}})" />. That is the convention described for the sweeps.
    </p>

    <h3>4. The record locked to whole cycles</h3>
    <p>
      The first pass runs at <ManualMath tex="f_s=N/T" /> and is thrown away. Its only result is the fundamental
      <ManualMath tex="f_0" />. If Lock the record to whole cycles is on, the second pass uses
    </p>
    <ManualMath display tex="P=\lfloor f_0\,T\rfloor,\qquad f_s'=\frac{N f_0}{P}" />
    <p>
      The record then lasts <ManualMath tex="N/f_s'=P/f_0" />: exactly <ManualMath tex="P" /> periods. Every harmonic
      falls on a bin centre. If <ManualMath tex="P\lt 1" />, or there is no single tone, the first rate is kept.
    </p>

    <h3>5. The resolution warning</h3>
    <p>
      The number of bins between zero and the lower band edge is <ManualMath tex="f_{\mathrm{lo}}\,T" />. Below 4 bins the
      dialog warns. Below 2 bins it says "too coarse". The saved length that gives 4 bins is
    </p>
    <ManualMath display tex="T_{\mathrm{needed}}=\frac{4}{f_{\mathrm{lo}}}" />
    <p>For the default <ManualMath tex="f_{\mathrm{lo}}=20" /> Hz that is 200&nbsp;ms. The run of 95&nbsp;ms gives 1.9 bins.</p>

    <h3>6. The sweeps</h3>
    <p>
      Each run is analysed exactly as in section 3. A sweep point is built by the same function that builds a point of a
      measured sweep. Its x is the fundamental that the analysis <em>located</em>. It is not the step value. Two runs
      are the same point when their fundamentals differ by no more than a millionth of the frequency. In practice two
      steps closer than the bin width land on one bin. On the level axis the span of the runs must satisfy
    </p>
    <ManualMath display tex="\max_k L_k-\min_k L_k\;\ge\;1\ \mathrm{dB}" />
    <p>
      where <ManualMath tex="L_k" /> is the level of run <ManualMath tex="k" />. This is a span over the whole set, not a
      pairwise test. A compressing amplifier delivers two steps at almost the same level, and that is the most
      interesting point of the curve. The band of a sweep import is widened to
    </p>
    <ManualMath display tex="f_{\mathrm{lo}}=\max\!\Big(1\ \mathrm{Hz},\ \frac{1}{T}\Big),\qquad f_{\mathrm{hi}}=\min\!\Big(100\ \mathrm{kHz},\ \text{what the run can carry}\Big)" />
    <p>
      Because <ManualMath tex="f_{\mathrm{hi}}" /> can be 100&nbsp;kHz, the coarse-step test of section 2 runs again at
      import with this band. A run that passed the first look can still fail there. The stored settings of a THD vs frequency sweep carry <code>NotApplicable</code> for the level mode. They carry no generator, no noise pass and an average count of 1.
    </p>

    <h3>7. The oscilloscope waveform</h3>
    <p>
      The samples go onto an even grid at the median-step rate, rounded to 9 significant figures. The app does not thin
      them. The DC is kept. The trigger is searched on the trace with its own mean removed, at the screen's level and
      slope. The grid is then shifted so that the first crossing lies exactly on a sample. That sample is
      <ManualMath tex="t=0" />. The window may hold at most
    </p>
    <ManualMath display tex="2^{22}=4\,194\,304\ \text{frames per channel}" />
    <p>
      so the longest window is <ManualMath tex="2^{22}/f_{\mathrm{nat}}" />. At 1&nbsp;MHz that is 4.19&nbsp;s. The level
      offset multiplies the stored samples by <ManualMath tex="10^{L/20}" />.
    </p>

    <h3>8. The AC sweep</h3>
    <p>
      Each complex column <ManualMath tex="H(f)" /> becomes a level and an unwrapped phase:
    </p>
    <ManualMath display tex="\mathrm{dB}(f)=20\log_{10}\lvert H(f)\rvert,\qquad \varphi(f)=\arg H(f)\ \text{(unwrapped)}" />
    <p>
      With a reference trace the gain is the output over the reference. The level offset <ManualMath tex="L" /> is added
      to the gain only:
    </p>
    <ManualMath display tex="G(f)=\mathrm{dB}_{\mathrm{out}}(f)-\mathrm{dB}_{\mathrm{ref}}(f)+L,\qquad \varphi_G=\varphi_{\mathrm{out}}-\varphi_{\mathrm{ref}}-360^{\circ}\Big\lceil\frac{\varphi_0-180^{\circ}}{360^{\circ}}\Big\rceil" />
    <p>
      Here <ManualMath tex="\varphi_0" /> is the first value of the phase difference. The shift pins the first point into
      (−180°, 180°]. Subtracting two unwrapped curves can leave a stray whole number of turns. Group delay does not see
      it, because a constant differentiates away. Phase delay divides the phase by frequency, so a stray 360° would be a
      real error. The import and every re-analysis use the same function, so they agree to the last digit. Without a
      reference, the gain is the output alone, in dB relative to 1&nbsp;V, or 1&nbsp;A for a current trace. The corners
      and the delays then come from the same code as a stepped-sine run. There is no smoothing and no coherence figure.
      The spacing between points of a logarithmic sweep with <ManualMath tex="n" /> points per decade is
    </p>
    <ManualMath display tex="10^{1/n}-1\ \ \Rightarrow\ \ n=100:\ 2.3\,\%,\quad n=20:\ 12\,\%,\quad n=5:\ 58\,\%" />
    <p>
      The app decides log or linear spacing from the data. It calls the sweep logarithmic when the median step, taken in logarithms, is within 10&nbsp;% of the average step.
    </p>

    <h3>9. The impedance</h3>
    <p>
      At every frequency the app divides the two complex values. A zero current gives 0&nbsp;Ω, never infinity, because a
      non-finite value would be stored as null and would truncate the answer:
    </p>
    <ManualMath display tex="Z(f)=\frac{V(f)}{I(f)}\quad(I\neq 0),\qquad Z=0\ \ (I=0)" />
    <p>
      In <strong>Automatic</strong> mode the app computes the fraction <ManualMath tex="q" /> of points whose real part
      is negative. If <ManualMath tex="q\gt 0.5" />, it replaces <ManualMath tex="Z" /> by <ManualMath tex="-Z" /> and
      warns. The stored curve holds <ManualMath tex="20\log_{10}\lvert Z\rvert" /> in dB relative to 1&nbsp;Ω, the phase
      of <ManualMath tex="Z" />, and a coherence of exactly 1. Exact arithmetic has no second estimate to disagree with.
      The stored direction is what lets Re-analyse turn the curve over later. It re-decides <strong>Automatic</strong>
      against the stored curve, so asking for it on an already correct result does nothing.
    </p>

    <h3>10. What is the app's own convention</h3>
    <ul>
      <li>The median step for the native rate, and the 4× and 64× bounds on the grid.</li>
      <li>The suggested FFT size: the largest the samples can fill.</li>
      <li>The 160&nbsp;dB filter and the 0.9 passband edge.</li>
      <li>The 4-bin and 2-bin thresholds of the resolution warning.</li>
      <li>The 1&nbsp;dB level-span rule on the amplitude axis, and the 100&nbsp;kHz cap on a sweep's band.</li>
      <li>The 4&nbsp;194&nbsp;304-frame limit of a waveform, and the 65&nbsp;536-point limit of an AC sweep.</li>
      <li>The "more than half negative" rule of the automatic current direction.</li>
    </ul>
  </div>
</template>
