<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One run, from the level search to the curves on screen.
const runFlow = `flowchart TD
  A["Set the level. Output modes probe the DUT first"] --> B["Pick the input range"]
  B --> C["Play the periodic sweep"]
  C --> D["Throw away the first record"]
  D --> E["Capture records and average them"]
  E --> F["Divide the capture by the sweep"]
  F --> G["Gate the impulse, smooth, find the corners"]
  G --> H["Draw gain, phase, delay and coherence"]`

// What Right channel is reference decides.
const referenceFlow = `flowchart TD
  Q{"Right channel is reference ticked?"}
  Q -->|Yes| Y["Left is divided by the right input. Source, cables and analyzer output cancel. The phase is real"]
  Q -->|No| N["Left is divided by the sweep the app made. The analyzer output path is included. No real phase"]`

// The arithmetic in the order the Advanced section derives it.
const mathFlow = `flowchart TD
  A["Record y, one period long"] --> B["FFT: Y at every bin"]
  B --> C["Remove the rotation, add to the sums"]
  C --> D["H from the sums, coherence from the sums"]
  D --> E["Impulse response, gate, back to H"]
  E --> F["Unwrap the phase, smooth, anchor"]
  F --> G["Corners, delays, fit"]`
</script>

<template>
  <div>
    <h1>Frequency response</h1>

    <p>
      This measurement plays a sweep and measures what your gear does to it at every frequency. The sweep is a <strong>chirp</strong>. It is a sine tone whose pitch rises smoothly from the bottom
      of the band to the top. One run takes a few seconds. A stepped sweep takes minutes.
    </p>
    <p>One run gives you three curves across every frequency:</p>
    <ul>
      <li><strong>gain</strong>: how loud the output is;</li>
      <li><strong>phase</strong>: how late the output wave is;</li>
      <li><strong>coherence</strong>: how far you can trust each point.</li>
    </ul>
    <p>The DUT (device under test) is the gear you measure.</p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        a power amplifier
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-reference')">
        with a reference channel
      </button>
    </p>

    <p>
      You can also read the same sweep as an
      <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a>. Use that for a
      loudspeaker in a room. Gating the impulse means cutting out the part of the record you do not want. That throws the reflections away and leaves the DUT alone.
    </p>
    <p>
      Four other pages cover the views of the same data:
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>,
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>,
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>.
      Use <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      for the same curves, one tone at a time.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Chirp</td><td>A sine tone that sweeps smoothly from a low frequency to a high one.</td></tr>
        <tr>
          <td>Transfer function</td>
          <td>What the DUT does to a signal at each frequency. It has a size (gain) and a delay (phase).</td>
        </tr>
        <tr>
          <td>Gain</td>
          <td>Output level divided by input level, in dB. 0 dB means no change. −3 dB means about 71 % of the voltage.</td>
        </tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms.
            Rms (root mean square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr><td>Phase</td><td>How far the output wave is shifted against the input, in degrees. 360° is one whole wave.</td></tr>
        <tr><td>Group delay</td><td>The time a narrow band of frequencies takes to pass through the DUT.</td></tr>
        <tr><td>Phase delay</td><td>The time shift of one single tone at one frequency.</td></tr>
        <tr>
          <td>Coherence</td>
          <td>A number from 0 to 1 for each frequency. It says how much of the output the sweep explains. 1 is perfect.</td>
        </tr>
        <tr>
          <td>FFT, bin, record</td>
          <td>
            An FFT is a calculation that splits a recording into its frequencies. One slot of the result is a
            <strong>bin</strong>. The recording behind one result is a <strong>record</strong>. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr><td>Reference</td><td>The signal you divide the output by. Here it is the sweep or the right input.</td></tr>
        <tr><td>Passband</td><td>The flat, useful part of a response.</td></tr>
        <tr><td>Corner</td><td>A frequency where the response has fallen a set number of dB (3 dB, say) from the passband.</td></tr>
        <tr><td>Span</td><td>The highest frequency you measure.</td></tr>
        <tr>
          <td>Pole, zero</td>
          <td>Frequencies where a filter's response bends down (pole) or up (zero). The Poles and zeros section explains them.</td>
        </tr>
      </tbody>
    </table>

    <h2>Measure a response in seven steps</h2>
    <ol>
      <li>
        Wire the DUT. Feed the generator output into the DUT. Take the DUT output to the left input.
        Feed the same generator output to the right input too, if you can.
      </li>
      <li>
        Select <strong>Frequency response</strong> in the sidebar. Or press <strong>New measurement</strong>
        and pick it under <strong>Frequency &amp; time response</strong>.
      </li>
      <li>
        Press <strong>Generator</strong> in the icon rail (<strong>Alt+1</strong>). Set
        <strong>Amplitude</strong>, <strong>Span (Hz)</strong> and <strong>Averages</strong>.
      </li>
      <li>
        Tick <strong>Right channel is reference</strong> if the right input is fed. Clear it if it is not.
      </li>
      <li>Press <strong>Single</strong> in the bar above the chart. Wait a few seconds.</li>
      <li>Press <strong>Autofit</strong> on the chart toolbar to fit the axes to the curve.</li>
      <li>Press <strong>Save response result</strong> to keep the curve. It appears in the History tab.</li>
    </ol>

    <h2>What it measures</h2>
    <p>
      The sweep is made exactly periodic over one analysis record. Every record then holds one
      complete sweep, wherever the capture happened to start. The analyzer divides the captured
      spectrum by the spectrum of the sweep. That division gives the response.
    </p>
    <p>
      You need no trigger and no alignment. That is why this measurement is both fast and repeatable.
    </p>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of one run: set the level, pick the input range, play the sweep, throw away the first record, capture and average records, divide by the sweep, gate and smooth, then draw the curves."
      caption="What happens in one run."
    />

    <p>You get three curves per run:</p>
    <ul>
      <li>
        <strong>Magnitude</strong> — the DUT's own output level in dBV, or its gain in dB against a
        reference.
      </li>
      <li>
        <strong>Phase</strong> — with the bulk propagation delay (the time the whole signal needs to
        pass through) removed.
      </li>
      <li><strong>Coherence</strong> — how well the averaged records agreed, bin by bin.</li>
    </ul>

    <h3>Two ways to reference it</h3>
    <ManualDiagram
      :chart="referenceFlow"
      label="Decision chart. With Right channel is reference ticked, left is divided by the right input and the phase is real. With it cleared, left is divided by the sweep the app made, and the analyzer output path is included."
      caption="What Right channel is reference changes."
    />
    <p>
      <strong>Right channel is reference</strong> off: the app measures the left input against the
      sweep it generated. That is right for most work. It needs one cable.
    </p>
    <p>
      <strong>Right channel is reference</strong> on: the same signal goes to the right input. The app
      measures the left input <em>relative to it</em>. The source, the cabling and the analyzer's own
      output stage divide out.
    </p>
    <ul>
      <li>Only in this mode is the result a true complex transfer function with a meaningful phase.</li>
      <li>Only in this mode do the Nyquist and Nichols views work.</li>
    </ul>

    <h3 id="reference-guard">The app checks the reference input is fed</h3>
    <p class="manual-callout">
      <strong>The box is ticked by default, so check that the right input really is fed.</strong>
      A bench with one channel wired has nothing on it. Dividing by nothing gives a Gain trace, a phase, a group delay and a delay reading. They all look plausible. They mean nothing. If you have
      one cable, clear the box. The measurement against the generated sweep is then correct and
      complete. It includes the analyzer's own output path.
    </p>
    <p>
      Under the checkbox the app reports <strong>the signal on that input against the channel's own
      noise</strong>, in dB.
    </p>
    <ul>
      <li>A real reference tap reads 60 dB and better.</li>
      <li>
        Below about 20 dB the line turns amber. It names both ways out: feed the right input, or
        clear the box.
      </li>
      <li>
        When the reference is fine, the line says so. A clean path reads "The reference input is
        carrying the stimulus cleanly".
      </li>
    </ul>
    <p>
      The app needs no second capture for this. It uses a property of any real signal path.
      <strong>A transfer function is smooth from one frequency bin to the next. Noise is not.</strong> A cable, a delay or a filter, however steep, moves the phase by nearly the same
      amount between neighbouring bins. So the <em>second</em> difference of the phase is essentially
      zero. Noise shows up there directly. Its size gives the signal-to-noise ratio of that channel.
    </p>
    <p>
      The estimate is good to two or three decibels from 0 to 60 dB. A clean path still reads 160 dB
      and better, even through a steep anti-alias filter. So a sharp converter filter is never taken
      for a disconnected input.
    </p>
    <p>
      The same reading gates the <strong>clock-drift staleness check</strong>. If the reference input
      carries almost nothing, the run makes no residual reading at all. It does not fit a ramp to
      noise. That guard exists because of a real false alarm. A bench had one channel wired and the box
      ticked by default. The app claimed that a drift figure was a fifth out. Three independent
      measurements had agreed on that figure.
    </p>
    <div class="manual-warning">
      <p>
        <strong>What the check cannot catch:</strong> a reference input that carries a loud, clean
        signal that is not the stimulus passes. An unrelated source or heavy crosstalk from the other
        channel are examples. The check bounds the noise on that channel. It does not prove the
        channel is fed from the generator.
      </p>
    </div>

    <h2>Running it</h2>
    <h3>How the screen is laid out</h3>
    <p>
      The settings sit on the <strong>icon rail</strong> on the left of the chart. Each button opens a
      panel over the chart. Press Esc or click elsewhere to close it. Press its pin to keep it open
      beside the chart.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Where</th><th>What is there</th></tr>
      </thead>
      <tbody>
        <tr><td>Setup: <strong>Generator</strong> (Alt+1)</td><td>The measurement settings. The next section lists every control.</td></tr>
        <tr><td>Setup: <strong>Stability</strong> (Alt+2)</td><td>The gain and phase margins. They fill under Nyquist and Nichols.</td></tr>
        <tr><td>View: <strong>Range</strong> (Alt+3)</td><td>The axis windows.</td></tr>
        <tr><td>View: <strong>Display</strong> (Alt+4)</td><td>The view switches and the <strong>Target curve</strong> section.</td></tr>
        <tr>
          <td>Bar above the chart</td>
          <td>
            <strong>Run</strong>, <strong>Single</strong> and <strong>Stop</strong> (on a stepped sine:
            <strong>Run sweep</strong> and <strong>Stop</strong>). Right after the name of the
            measurement.
          </td>
        </tr>
        <tr>
          <td>Results drawer under the chart</td>
          <td>
            <strong>Poles &amp; zeros</strong> and <strong>Transfer function</strong> (only under the
            four views that fit a model), <strong>Readouts</strong>, <strong>Measurements</strong>,
            <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Alt+1</strong> to <strong>Alt+4</strong> press the rail buttons from top to bottom. To use
      <strong>Ctrl</strong> instead, choose it under Configuration ▸ General ▸ <strong>Panel
      shortcuts</strong>. History has one row per stored result. The eye on a row draws it on the chart.
    </p>

    <h3>The buttons</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Button</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Run</td><td>Sweeps and measures again and again until you press Stop. Use it while you adjust something.</td></tr>
        <tr><td>Single</td><td>Measures once and stops itself.</td></tr>
        <tr><td>Stop</td><td>Ends the run and silences the generator. The last finished pass stays on screen.</td></tr>
        <tr><td>Save, Save as…</td><td>Save the measurement's settings. See <button type="button" class="manual-link" @click="showPage('saving')">Saving</button>.</td></tr>
        <tr><td>Save response result</td><td>Stores the curves on screen as a result. It appears in History.</td></tr>
        <tr><td>Clear</td><td>Clears the curves on screen. Stop the run first. It deletes nothing saved to History and leaves the settings alone.</td></tr>
        <tr><td>Screenshot</td><td>Saves the chart as a picture. See "Screenshot and report" below.</td></tr>
        <tr><td>Report…</td><td>Makes a PDF of this measurement.</td></tr>
      </tbody>
    </table>

    <h3>What the first record is for</h3>
    <p>
      The app throws away the first record of a run. It does not measure it. Audio queued before the
      stimulus changed is still reaching the DAC (digital-to-analog converter, the part that plays the
      sweep). This measurement analyses with a rectangular window (no taper). It assumes the record
      holds exactly one whole sweep. A record that is part old chirp and part new chirp is a period
      of nothing.
    </p>
    <p>
      The cost is one record per run. The time estimate in the panel already includes it.
    </p>

    <h3>How long a run takes</h3>
    <p>The estimate in the panel counts these steps:</p>
    <ul>
      <li>the capture delay, which is paid every time the stimulus changes;</li>
      <li>the probe that picks the input range, at the generator level;</li>
      <li>in an output-referred mode, the level search too;</li>
      <li>the first record, which is thrown away;</li>
      <li>the records you asked for in <strong>Averages</strong>.</li>
    </ul>
    <p>
      After a single run has taken two records, the status strip adds how long is left. The app
      measures that from how long the records have really taken. A continuous run has no end, so it
      shows none.
    </p>

    <h3>A break in the audio stream</h3>
    <p>
      The app checks every record for audio lost while it was captured. Such a loss is a dropped
      transfer that the analyzer could not recover. It splices the record, and every figure still
      looks plausible.
    </p>
    <ul>
      <li>A record that broke is measured again, once. That costs nothing when nothing breaks.</li>
      <li>If the retake breaks too, the app keeps it. The amber line under the chart names it.</li>
      <li>
        The short captures made before the run are checked the same way. They choose the input range
        and, where the run solves one, the generator level. A spliced one gives a wrong level, not a
        noisy one.
      </li>
    </ul>

    <h3>The amber line under the chart</h3>
    <p>
      Anything the run needs you to know before you believe it is one amber line under the chart.
      Examples are a start frequency raised to the analyzer's own floor and a record that broke on
      its retake.
    </p>
    <ul>
      <li>It appears while the run is still going, not only after Stop.</li>
      <li>It belongs to that run. A new run clears it.</li>
      <li>
        <strong>Saving keeps it.</strong> A stored result carries its run's line. The CSV writes it
        as a <code># warning:</code> line at the top. A report prints it as a <em>Run warning</em>
        callout between the settings and the readings.
      </li>
    </ul>
    <p>So a curve measured with a caveat never prints or exports as a clean one.</p>

    <h2>Measurement settings</h2>
    <p>
      Open <strong>Generator</strong> in the icon rail. The panel is called <strong>Measurement
      settings</strong>. It has three groups: <strong>Generator</strong>, <strong>Stimulus</strong>
      and <strong>Processing</strong>. All controls lock while a run is going.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
          <th>Default</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Set generator by</td>
          <td>
            <strong>Input voltage</strong> drives the generator at the level you enter.
            <strong>Output voltage</strong> and <strong>Output power</strong> probe the DUT first.
            They set the generator so that much comes back out of the DUT, measured at the bandwidth
            reference. See <em>Setting the level by output</em> below. The line under the selector says
            where the target applies.
          </td>
          <td>Output voltage</td>
        </tr>
        <tr>
          <td>Amplitude (or Power) and Unit</td>
          <td>
            The target, in dBV, V or mV. In power mode the label is <strong>Power</strong> and the
            units are W and mW. Each level mode keeps its own figure <em>and</em> its own unit. So
            switching the mode brings back what that mode was last set to. It never reads the old
            number in the new unit.
          </td>
          <td>0 dBV</td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>Only in power mode. It turns the target watts into a voltage: <ManualMath tex="V = \sqrt{P \times R}" />.</td>
          <td>8 Ω</td>
        </tr>
        <tr>
          <td>Signal</td>
          <td>What to play. See the next table.</td>
          <td>Sweep (chirp)</td>
        </tr>
        <tr>
          <td>Span (Hz)</td>
          <td>
            The highest frequency measured: 24, 48 or 96 kHz, and <strong>192 kHz</strong> on a
            bench that captures at 384 kHz. The box lists them as 24000, 48000, 96000 and 192000. The sample rate is twice the span. The list only holds
            rates your analyzer really has. A standalone QA403 stops at 96000, because 384 kHz is an
            input-only rate there. A split bench whose capture half reaches 384 kHz offers the 192000
            rung. A wider span costs no extra time. Only resolution does.
          </td>
          <td>96000</td>
        </tr>
        <tr>
          <td>Start (Hz)</td>
          <td>
            Where the sweep begins. Only shown for the sweep. Flux in a transformer goes as V/f. So below
            about 10 Hz a transformer-coupled DUT sees several times more core flux than in the band
            you read. The bottom of the sweep can then disturb the measurement above it. Raise this
            value to find out whether it did. The reported band starts 25 % above this value (never below 4 Hz).
            Allowed: 0.5 to 1000 Hz, and at least a decade below where the sweep ends.
          </td>
          <td>2</td>
        </tr>
        <tr>
          <td>Cut-off (Hz)</td>
          <td>
            Where a pink or speech sequence stops rising towards DC. It is flat below this value and
            follows its own slope above. Pure 1/f keeps climbing all the way down. That wastes DAC
            headroom and sends DC into whatever you drive. This box replaces <strong>Start (Hz)</strong>
            when you pick a noise signal. It is not shown for White PN, which has no slope. Allowed:
            1 to 1000 Hz.
          </td>
          <td>5</td>
        </tr>
        <tr>
          <td>Resolution (Hz)</td>
          <td>
            Bin width: 1.46, 0.73 or 0.37 Hz. Finer resolution reaches lower in frequency. It costs
            proportionally more time per record.
          </td>
          <td>1.46</td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>
            Fractional-octave smoothing of the curve: <strong>None</strong>, <strong>1/69 (min)</strong>,
            1/48, 1/24, 1/12, 1/6 or <strong>1/3 (max)</strong>. Wider settings remove ripple. The
            bandwidth figures are measured on the smoothed curve, so smoothing changes them too.
          </td>
          <td>1/24</td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            How many sweeps to average, from 1 to 20. Coherence only means something from two upward.
            A single record always reads 1.
          </td>
          <td>1</td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>
            Measure left relative to the right input, not against the generated sweep. See above. The
            line underneath says how much signal reaches that input. It warns when almost none does.
          </td>
          <td>On</td>
        </tr>
        <tr>
          <td>Correct for clock drift</td>
          <td>
            See the next section. Only on a bench built from <em>two</em> sound cards, and only on the
            sweep.
          </td>
          <td>On</td>
        </tr>
      </tbody>
    </table>
    <p>The strip at the foot of the panel states:</p>
    <ul>
      <li>
        the sample rate, FFT size, bin width and seconds per record. At the defaults it reads
        <em>Analysis 192 kHz · 131072 pts · 1.46 Hz/bin · 0.68 s/record</em>;
      </li>
      <li>in power mode, the voltage the target asks for (<em>Target … V rms into … Ω</em>);</li>
      <li>the estimated run time, as a badge (about 3.3 s at the defaults).</li>
    </ul>

    <h3>Correct for clock drift</h3>
    <p>
      Two sound cards are two crystals (clocks). So the capture is a very slightly time-scaled copy of
      what was played. A sweep reads that as a delay that grows with frequency. You would see it as
      the DUT's own phase and group delay. The correction takes that ramp off. The checkbox label
      carries the figure, for example <em>Correct for clock drift (+104.0 ppm)</em>.
    </p>
    <ul>
      <li>It reaches the Left and Right traces. Magnitudes stay untouched.</li>
      <li>
        The <strong>Gain</strong> trace is one captured channel against the other. The drift has
        already divided out of it.
      </li>
      <li>The result records which figure corrected it.</li>
      <li>
        The line underneath says how far the two clocks separate over one record and how old the
        figure is. After a run with <strong>Right channel is reference</strong> it also says whether
        that run still shows any drift. That is how a stale figure announces itself.
      </li>
      <li>
        On a two-clock bench with no figure, the panel says what to do. Tick Right channel is
        reference, or run the Clock drift test. See
        <a href="#" @click.prevent="showPage('clock-drift')">clock drift</a>.
      </li>
    </ul>

    <h3>Notices under the settings</h3>
    <ul>
      <li>
        <strong>The analyzer's lowest frequency.</strong> The analyzer is AC-coupled at both ends. It
        cannot make a usable stimulus below a certain frequency. If your <strong>Start (Hz)</strong>
        is lower, the sweep starts at that floor. The panel says so before the run. Below the floor
        the analyzer would measure its own high-pass and report it as the DUT's.
      </li>
      <li>
        <strong>Two sample-rate families.</strong> This measurement plays a periodic stimulus. A split
        bench whose generator and capture rates are not whole multiples of each other cannot carry
        it. The panel refuses the measurement and names the stepped sine as the way out.
      </li>
      <li>
        <strong>A level the generator cannot reach.</strong> The panel refuses a level above the
        generator's top output range.
      </li>
    </ul>

    <h3>Which signal to play</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Signal</th><th>What it is</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Sweep (chirp)</td>
          <td>
            The default. It is the only signal that separates the DUT's own distortion out of the
            measurement. Deconvolving a sweep puts the harmonics in packets at known places. The gate
            then deletes them.
          </td>
        </tr>
        <tr>
          <td>Pink PN</td>
          <td>Equal energy per octave. The best signal-to-noise at the bottom of the band.</td>
        </tr>
        <tr>
          <td>White PN</td>
          <td>Equal energy per bin. ARTA recommends it for electronic systems.</td>
        </tr>
        <tr>
          <td>Male PN [2011], Female PN [2011], Male PN [2020]</td>
          <td>
            Speech shapes from IEC 60268-16. They are for speech-intelligibility work. They are
            <em>not</em> for measuring a response, for the reason the accuracy table below gives.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The five <strong>PN</strong> entries are periodic noise sequences. Each lasts exactly one
      analysis record. They are ARTA's own list. So a measurement here under the same name is
      comparable with one in ARTA.
    </p>
    <p>
      Against a distorting DUT the sweep is the better measurement, whichever you would otherwise
      pick. Noise spreads its distortion evenly over the record as a raised floor. Nothing can
      separate that from the response.
    </p>

    <h3>Setting the level by output</h3>
    <p>
      Set <strong>Set generator by</strong> to <strong>Output voltage</strong> or <strong>Output
      power</strong>. The amplitude you enter is now what should come <em>out</em> of the DUT. The run
      starts by finding the generator level that gives it:
    </p>
    <ol>
      <li>The app plays a short chirp and reads the DUT's gain from it.</li>
      <li>It corrects the generator by the shortfall.</li>
      <li>It repeats until the level lands within half a decibel.</li>
    </ol>
    <p>The status strip shows the search as it goes.</p>
    <p>
      A DUT's output is not one level. It is a curve. So the target must say <em>where</em> on the
      curve it applies. It applies at the <strong>bandwidth reference</strong> from the Measurements
      panel. That is the same reference the ±1 dB and −3 dB corners are measured from.
    </p>
    <ul>
      <li>
        <strong>Passband median</strong> (the default): the target is the median level over the
        <strong>From</strong> – <strong>To</strong> band beside it. The median is the middle value. That band is 200 Hz
        – 2 kHz unless you change it. A datasheet quotes a level this way. "1 V out" means at 1 kHz,
        in the passband. For a flat DUT it is simply the level everywhere.
      </li>
      <li>
        <strong>Peak</strong>: the target is the highest point of the response. So nothing in the
        sweep exceeds it. Use it for a DUT whose response is a peak. Use it too when what you care
        about is not driving anything past a level.
      </li>
    </ul>
    <p>
      The line under the selector tells you which it is, for example <em>at 200–2000 Hz (bandwidth
      reference)</em>. After the run the <strong>Reference</strong> row of the Measurements tab shows
      the level the probe aimed at.
    </p>
    <p>
      For a shaped DUT the difference is large. A phono stage has 20 dB more gain at 20 Hz than at
      1 kHz. Take a target of 0 dBV:
    </p>
    <ul>
      <li>At the default band, the stage puts out 0 dBV at 1 kHz and +20 dBV at its low end.</li>
      <li>With the band moved to 50 – 100 Hz, the generator drops by 15 dB. 0 dBV appears there instead.</li>
      <li>Under <strong>Peak</strong>, the lowest frequencies read 0 dBV and 1 kHz sits 20 dB below.</li>
    </ul>
    <p>
      Put the reference band where the DUT is flat and where you would quote its level. Then the
      target means what you expect.
    </p>
    <p>Four more things follow from this:</p>
    <ul>
      <li>
        The input range is <em>measured</em> to fit the DUT's actual peak. It is not predicted from
        the target. The peak of a shaped DUT sits well above its reference level. A range chosen for
        the target would clip it. If the peak needs a wider range than the target suggested, the
        app repeats the level search on that range. The first captures were clipped.
      </li>
      <li>
        A level the generator cannot reach, more than 18 dBV out of it, is clamped, and the log says
        so. Ask for less, or move the reference band to where the DUT has more gain.
      </li>
      <li>
        The search has a <em>floor</em> as well, at −60 dBV. A DUT with gain meets it from the other
        direction: reaching the target needs <em>less</em> drive than that. So the output level you
        can ask for is bounded by the DUT's gain. The bound tightens as the level falls. At 0 dBV out
        it allows 60 dB of gain. At 5 mV it allows only about 14 dB. Past it the run is refused. The
        app will not measure at a level you did not set.
      </li>
      <li>
        Changing the bandwidth reference <em>after</em> a run re-finds the corners on the curves on
        screen. It cannot re-drive the DUT, because the level was decided before the sweep. Run again
        for the new target to apply.
      </li>
    </ul>
    <p>
      The app also stops a run when the DUT returns less than 80 % of the level you asked for. It
      does this only when the generator is already at its ceiling. Otherwise a DUT that is off, muted or on the wrong socket gives a complete, plausible curve. It would be a curve of the analyzer's own noise floor.
      The 80 % is read in the target's own quantity: 0.97 dB for a power, 1.94 dB for a voltage.
    </p>
    <div class="manual-note">
      <p>
        That floor looks like a complaint about the DUT. It is really a complaint about the question.
        A preamp (a phono, microphone or tape head stage) is specified by what you put <em>into</em>
        it. It is not specified by a level you set at its output. The output-referred modes are the
        wrong tool for one, however its gain is set. Put <strong>Set generator by</strong> back to <strong>Input
        voltage</strong>. Enter the level you want at the DUT's input. Read the curve as <strong>Gain
        (dB)</strong>.
      </p>
    </div>
    <p>
      Sometimes the reference band holds no bin of the probe's short record. A band a few hertz wide at
      the bottom of a 96 kHz span is an example. The app then sets the level against the median of the
      whole sweep, and the log warns. Widen the band.
    </p>

    <h3>How accurate each signal is</h3>
    <p>
      The table is measured against a <strong>straight wire</strong>. That is the one DUT whose answer
      is known exactly: 0.000&nbsp;dB at every frequency. Noise, hum, harmonics and crosstalk were
      switched off. Smoothing was 1/12 octave, with eight records. With nothing noisy in the path, what
      is left is what each signal can and cannot measure.
    </p>
    <table class="manual-table">
      <thead>
        <tr>
          <th>Signal</th>
          <th>30 Hz – 3 kHz</th>
          <th>3 – 8 kHz</th>
          <th>8 – 15 kHz</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>White PN</td><td>0.000 dB</td><td>0.000 dB</td><td>0.000 dB</td></tr>
        <tr><td>Sweep (chirp)</td><td>0.001 dB</td><td>0.003 dB</td><td>0.006 dB</td></tr>
        <tr><td>Pink PN</td><td>0.002 dB</td><td>0.009 dB</td><td>0.019 dB</td></tr>
        <tr><td>Female PN [2011]</td><td>0.005 dB</td><td>0.059 dB</td><td>0.187 dB</td></tr>
        <tr><td>Male PN [2020]</td><td>0.001 dB</td><td>0.032 dB</td><td>0.284 dB</td></tr>
        <tr><td>Male PN [2011]</td><td>0.027 dB</td><td>1.456 dB</td><td>8.311 dB</td></tr>
      </tbody>
    </table>
    <p>
      <strong>Every one of them is exact below 3 kHz.</strong> The error at the top follows how little
      energy the signal puts there.
    </p>
    <ul>
      <li>White PN is flat, so it is perfect everywhere.</li>
      <li>The sweep's constant envelope comes next.</li>
      <li>Pink's −3 dB per octave costs two hundredths of a decibel at the top.</li>
      <li>
        The speech shapes fall off a cliff above a few kilohertz, because speech does. There is
        almost nothing up there to divide the measured response by. What comes back is the
        deconvolution's floor, not the DUT.
      </li>
    </ul>
    <p>
      The <strong>male 2011 and male 2020 pair proves that mechanism</strong>. The 2020 shape is the
      2011 one with 6&nbsp;dB taken off 125&nbsp;Hz and 3&nbsp;dB off 250&nbsp;Hz. That is a change at
      the <em>bottom</em>. Yet it measures nearly thirty times better at the <em>top</em>. Lowering
      the loudest part of the spectrum narrows the range between the loudest and the quietest bin.
      That range, not the absolute level, decides whether the treble survives the division.
    </p>
    <p>
      In practice, <strong>measure a response with the sweep, White PN or Pink PN.</strong> Use a
      speech shape when you want the DUT driven with a speech-like spectrum. Intelligibility work, or
      a check under a realistic crest factor (the ratio of peak to rms), are examples. Read its top
      octave knowing it is the signal's limit and not the DUT's.
    </p>
    <p class="manual-note">
      These are the signals' own figures, with no noise in the path. On a real bench the analyzer's
      noise floor limits every one of them further. It hurts the quiet end of whichever spectrum you
      chose: pink at the top, white at the bottom.
    </p>

    <h2>What the screen shows</h2>

    <h3>The chart card</h3>
    <p>Three rows sit above the plot.</p>
    <p>
      The <strong>status strip</strong> says what the run is doing and how far it has got, with a thin
      progress bar. At the right, in small figures, you see:
    </p>
    <ul>
      <li>the time left;</li>
      <li>the generator level the run settled on (<em>gen 0.01 dBV</em>);</li>
      <li>the bin width (<em>1.46 Hz/bin</em>);</li>
      <li>
        the recovered <strong>DUT delay</strong>, in samples. It shows only when the right input was
        the reference.
      </li>
    </ul>
    <p>
      The delay is a real propagation delay only in that mode. Against the generated sweep, the
      rotation recovered is just where the record happened to start in a periodic stimulus. So the
      app does not show it then.
    </p>
    <p>The <strong>toolbar</strong> under it holds:</p>
    <ul>
      <li>
        The <strong>PM</strong> and <strong>GM</strong> chips (under Nyquist and Nichols). They give
        the Stability panel's phase and gain margin, with the frequency each is read at. They are
        green when positive and red when negative. Under Bode a line says that margins appear under
        Nyquist and Nichols.
      </li>
      <li>
        The view switch <strong>Bode · Nyquist · Nichols · P/Z · |H(s)|</strong>. The four complex
        views are greyed out when the run measured no single complex response. The tooltip says why.
      </li>
      <li><strong>Autofit</strong>, which fits every axis the view shows, frequency first.</li>
      <li>
        <strong>Set axis</strong>. It opens on the window on screen, which is the zoom when there is
        one. It has From and To in hertz on every view. Under Bode it also has Top and Bottom for the
        Gain or dBV axis. <strong>Apply</strong> writes them into the Range panel. The frequency is
        rounded outward to that panel's own steps. So zoom, open, Apply keeps a zoom.
      </li>
      <li>The zoom buttons, once the chart is zoomed.</li>
      <li>
        <strong>View ▾</strong>, which holds the switches about how the chart is read. See the list
        below.
      </li>
      <li>The expand button.</li>
    </ul>
    <p><strong>View ▾</strong> holds these, as the view has them:</p>
    <ul>
      <li>the Nyquist radius, the Nichols phase (Wrapped or Unwrapped) or the s-plane radius;</li>
      <li><strong>Read against target</strong>: Deviation or Overlay, when a target is set;</li>
      <li><strong>Cursor readout</strong>: Floating or Docked;</li>
      <li><strong>Show fitted model</strong> and <strong>Hide roots out of band</strong> on the complex views;</li>
      <li><strong>Thick lines</strong> and <strong>Show data points</strong>;</li>
      <li><strong>Autofit when measurement done</strong>.</li>
    </ul>
    <p>
      The <strong>legend row</strong> under it starts with the word <strong>Show</strong>.
    </p>
    <ul>
      <li>
        Under Bode: <strong>L</strong> (blue) and <strong>R</strong> (orange), in the colours of their curves. R
        is absent while the right input is the reference. Then <strong>Phase</strong> and, on a chirp,
        <strong>Coherence</strong>. These chips draw or hide those curves.
      </li>
      <li>Under Nyquist and Nichols: a <strong>Fitted model</strong> chip.</li>
      <li>On every view: a chip per stored result on the chart, in its own colour. It hides or shows that result.</li>
      <li>At the right end: a short note about what is drawn.</li>
    </ul>
    <p>Each chip writes the same setting as its checkbox in the Display panel. So the two always agree.</p>

    <h3>Line colours</h3>
    <p>
      Each line has a small sample on the legend row. Click it to change that line's colour or style for this
      measurement only.
    </p>
    <ul>
      <li>
        <strong>Gain</strong> has its sample on a chip of its own when the chart shows the gain: under Bode with
        the gain view, and always under Nyquist and Nichols. <strong>L</strong> and <strong>R</strong> have
        theirs just before the button. <strong>Phase</strong> and <strong>Coherence</strong> have theirs at the
        start of their chip.
      </li>
      <li>
        A stored result's sample changes its <strong>colour</strong>. Its magnitude stays solid and its phase and
        delay dashed, in that colour. The colour stays with the result when you tick others on or off.
      </li>
      <li>
        <strong>Reset</strong> puts the line back to the bench's own, which is set in Configuration &#9656;
        <strong>Chart lines</strong>, in the <em>Frequency response</em> group.
      </li>
      <li>History, reports and screenshots use the same colours. So does the impulse screen's gated response.</li>
    </ul>

    <h3>Bode</h3>
    <p>
      The Bode view plots magnitude against log frequency. It can add extra traces on their own
      right-hand axes.
    </p>

    <h4>Level or gain</h4>
    <ul>
      <li><strong>FR (dBV)</strong> shows each input's own level.</li>
      <li>
        <strong>Gain (dB)</strong> shows the transfer function, which is the measurement relative to
        its reference.
      </li>
      <li>
        The switch is <strong>View</strong> in the Display panel. The vertical axis is titled
        <strong>Level (dBV)</strong> or <strong>Gain (dB)</strong>.
      </li>
      <li>
        In the FR (dBV) view, the <strong>Channels</strong> checkboxes <strong>Left</strong> and
        <strong>Right</strong> choose which input is drawn. <strong>Right</strong> is not offered
        when the right input is the reference. What its dBV trace would show then is the generator,
        not a measurement.
      </li>
    </ul>
    <p>
      The dBV level is the level the DUT would give if a sine at the generator's amplitude drove it.
      So it reads in the same units as the FFT screen.
    </p>

    <h4>Phase</h4>
    <ul>
      <li>
        Phase is in degrees. It has an axis of its own in the bottom half of the plot. The magnitude
        keeps the full height. So you read the two curves in their own halves.
      </li>
      <li>
        The phase is wrapped into ±180°. A phase that passes −180° comes back at +180°. It does not
        run off the axis. A DUT with several turns of phase draws the classic sawtooth.
      </li>
      <li>The axis is fixed. There is no window to set, and nothing for Autofit to fit.</li>
      <li>
        The curve is always the <strong>Gain (dB)</strong> trace's phase, which is the transfer
        function's. It does not matter which view is on screen or which channels are ticked. So one
        capture reads the same phase everywhere.
      </li>
      <li>
        With <strong>Right channel is reference</strong> off, there is no second measured channel to
        compare against. The curve is then the left input against the generated sweep. It carries the
        analyzer's own output path along with the DUT.
      </li>
      <li>
        <strong>The phase is not drawn where the response is more than 60 dB below the reference
        level.</strong> There the phase is rounding noise, and the unwrapper would wind up without end.
        The curve shows a gap, not a zero.
      </li>
      <li>
        The phase is anchored at the bandwidth reference. The whole turns (multiples of 360°) are
        removed so the phase at the reference lies within ±180°. So an inverting amplifier reads
        about −180° in its passband, not a turn and a half off the plot.
      </li>
    </ul>
    <p>
      <strong>Restore removed delay</strong>, under the Phase checkbox, decides what is drawn:
    </p>
    <ul>
      <li>
        <strong>Off:</strong> the bulk delay the estimator removed is left out. The curve is excess
        phase only. A minimum-phase DUT (one with no pure delay) reads a few degrees across its
        passband.
      </li>
      <li>
        <strong>On:</strong> the delay is put back. The curve is the physical phase: 0 → −450° through
        a fifth-order corner.
      </li>
    </ul>
    <p>
      Off is the right reading for a DUT whose own delay is the thing you want to remove. A
      loudspeaker, a converter and anything behind a buffer are examples. Under Nyquist and Nichols the
      same switch is in the Display panel. Overlays (stored results) are always drawn without the
      delay put back.
    </p>
    <p>
      If the Phase checkbox is missing, the measurement on screen has no phase. The label reads
      <strong>Phase difference</strong> when both inputs measure signals of their own. Then the curve
      is the difference between two paths, not the DUT's phase response.
    </p>

    <h4>Delay</h4>
    <p>
      The selector is labelled <strong>Delay</strong>. Its choices are <strong>None</strong>,
      <strong>Group delay</strong> and <strong>Phase delay</strong>. It draws one curve at a time, on a
      fourth axis at the right. That axis reads in µs or ms, as the size of its window calls for.
    </p>
    <ul>
      <li>
        Group delay is <ManualMath tex="-\frac{1}{360}\,\mathrm{d}\varphi/\mathrm{d}f" /> (φ in degrees,
        f in hertz). It is the time a narrow band around each frequency takes to pass through the DUT.
      </li>
      <li>
        Phase delay is <ManualMath tex="-\varphi/(360\,f)" /> (with φ in degrees). It is the time a
        single tone at that frequency is shifted by.
      </li>
      <li>
        The app computes both from the full-resolution phase, before it thins the curve for display.
        So they are the same measurement whatever the frequency window.
      </li>
    </ul>
    <p>Two things about them are conventions, not defects:</p>
    <ul>
      <li>
        The group delay is a straight-line fit of the phase over the <strong>Smoothing</strong>
        setting's window. With smoothing <em>None</em> it is a bin-to-bin difference and reads as
        noise. Pick 1/12 or wider to read it.
      </li>
      <li>
        Against the generated sweep, the bulk delay went out with the record's arbitrary start point.
        So the Left and Right traces, and Gain without a measured reference, show <em>excess</em>
        delay only. That is the part that varies with frequency. With <strong>Right channel is
        reference</strong> on, the measured DUT delay is put back. The Gain trace's curve is then the
        physical delay.
      </li>
    </ul>
    <p>
      Phase delay is referenced so that the phase at the bandwidth reference sits inside ±180°. So an
      inverting DUT reads half a period, not zero. A <strong>Delay range</strong> section appears in
      the Range panel while a delay curve is on. If a stored result has no delay curve, an amber line
      names it: <em>Delay was not recorded for: …</em>.
    </p>

    <h4>Coherence</h4>
    <p>
      Coherence runs from 0 to 1. It says how repeatable each bin was across the averaged records. It
      falls where noise, or too little stimulus energy, makes a bin untrustworthy. That is typically
      the extreme bottom of the sweep. <strong>Read the response only where coherence is high.</strong>
    </p>
    <p>
      With one average the box shows an amber line: <em>Coherence needs 2+ averages; a single record
      reads 1 everywhere.</em>
    </p>

    <h4>Bandwidth markers</h4>
    <p>
      The <strong>±1 dB</strong> and <strong>−3 dB</strong> markers are a labelled arrow at each
      corner. Dashed lines run down to the axis. The label reads like <em>−3 dB · 2.00 kHz
      (partial)</em>. The corners are where the curve crosses the threshold below (or, for the ±1 dB
      row, above) the reference level. The Measurements tab quotes the level itself. The plot does not
      draw it. The word <em>partial</em> means one corner was never reached inside the measured band.
    </p>

    <h3>Cursor readout</h3>
    <p>
      Hover over a chart. You get every curve's figures at one frequency in a single table, one row per
      curve. A row exists for each input, each history item, and, on Nyquist and Nichols, the fitted
      model. Each row shows that curve's colour and its <strong>magnitude</strong> and
      <strong>phase</strong> side by side.
    </p>
    <ul>
      <li>On Bode, the delay and coherence appear when those traces are on.</li>
      <li>On Nyquist, <strong>Re</strong> and <strong>Im</strong> appear.</li>
      <li>On Bode, the frequency is also written on the x axis under the cursor line.</li>
      <li>On the two complex planes, a ring marks each curve where it is at that frequency.</li>
      <li>
        History item names lose whatever they all start with. A report lists that shared start once,
        in the Bode chart's header.
      </li>
    </ul>
    <p>
      <strong>Cursor readout</strong> in the <strong>View ▾</strong> menu chooses where that table goes.
      One setting serves all three views:
    </p>
    <ul>
      <li>
        <strong>Floating</strong> — a card beside the cursor, over the plot. It flips to the other side
        near the right edge. Nothing on the page moves when the pointer enters or leaves.
      </li>
      <li>
        <strong>Docked</strong> — a column beside the plot (under it on a narrow window). It keeps the
        same width whether it holds a reading or not. So the pointer never resizes the plot. On Nyquist
        and Nichols it sits above the Crossings table. The chevron in its header folds it away and gives
        the width to the plot. The strip left behind brings it back.
      </li>
    </ul>
    <p>
      <strong>Click</strong> the chart to pin the readout at a frequency. The pointer can then go
      elsewhere. The pin button on the card, or the <strong>pinned</strong> chip in the docked column,
      lets go of it again. The app keeps the form and the fold for this browser. It does not store them with the
      measurement. They are about how you read a chart, not about what was measured.
    </p>

    <h3 id="target-curve">Reading it against a target curve (RIAA)</h3>
    <p>
      A phono stage, a de-emphasis network or a tape equaliser is meant to follow a curve. You quote
      its accuracy as how far it strays from that curve, not as a bandwidth. Open the Display panel.
      Its <strong>Target curve</strong> section sets one:
    </p>
    <ul>
      <li>
        <strong>Target</strong> offers:
        <ul>
          <li><strong>None</strong>.</li>
          <li>
            <strong>RIAA playback</strong>: 3180 µs and 75 µs poles, a 318 µs zero. It reads +19.27 dB
            at 20 Hz and −19.62 dB at 20 kHz.
          </li>
          <li>
            <strong>RIAA playback + IEC</strong>: adds the 1976 amendment's extra 7950 µs high-pass,
            3 dB down at 20 Hz. Many preamps follow it, and many do not.
          </li>
          <li><strong>RIAA record (inverse)</strong>.</li>
          <li><strong>50 µs de-emphasis</strong> and <strong>75 µs de-emphasis</strong>.</li>
          <li>
            <strong>Custom time constants</strong>: two poles and a zero in µs. The boxes are <strong>Pole
            µs</strong>, <strong>Zero µs</strong> and <strong>Pole µs</strong>. A 0 leaves one out. This
            covers a tape equaliser.
          </li>
        </ul>
        Every target reads 0 dB at 1 kHz. <strong>Invert</strong> turns any of them upside down.
      </li>
      <li>
        <strong>Deviation</strong> draws the response <em>minus</em> the target on a window of its own.
        The Range item's <strong>Deviation range (dB)</strong> sets it, ±2 dB to start. A 0 dB line and
        a shaded ± tolerance band sit between the two <strong>Judged</strong> frequencies.
        <strong>Overlay</strong> leaves the response as it is and draws the target over it, dashed in
        teal. The same switch is in the chart card's <strong>View</strong> menu.
      </li>
      <li>
        <strong>Normalise at (Hz)</strong> is where the response and the target are made to meet. The
        default is 1 kHz. A target says what the shape should be. It never says what level the DUT has.
        So the gain drops out. A frequency outside the measured band moves to the band's nearest end.
      </li>
      <li>
        <strong>Tolerance ± dB</strong> and the frequencies in <strong>Judged from</strong> and
        <strong>To</strong> decide the <strong>Pass</strong> or <strong>Fail</strong> chip on the card.
        The chip sits beside the <strong>Worst</strong> deviation and where it is.
      </li>
    </ul>
    <p>The drawer's Measurements tab prints the rest, and the report prints the same block:</p>
    <ul>
      <li>the most above and below the target;</li>
      <li>the deviation at 20, 50, 100 Hz and 10, 20 kHz;</li>
      <li>when both inputs are drawn, how far the left and right channels differ.</li>
    </ul>
    <p>
      The app judges both the top and the bottom of each display column. So a ripple inside one column
      is not hidden. It also reads the band's own edges between columns. So a coarse stepped sweep is
      still judged all the way to 20 kHz.
    </p>
    <p>
      The target is <strong>display only</strong>. The stored response, its corners, the bandwidth rows
      and the CSV all stay as measured. You can read a stored result against another target at any
      time, with nothing re-measured. A ticked History item is read against the same target, each
      normalised at its own level. The corners are not drawn on a deviation, because they describe the
      measured curve.
    </p>
    <p>
      The <strong>phase is not compared</strong>. A chirp's phase has its bulk delay removed. A stepped
      run's phase is often a difference between two channels. A target phase subtracted from either
      would look like a deviation without being one.
    </p>
    <p>
      For a phono stage, use the
      <button type="button" class="manual-link" @click="showPage('stepped-response')">stepped sine</button>.
      Pick a level the stage cannot clip at 20 Hz. There it has 19 dB more gain than at 1 kHz.
    </p>

    <h2>Poles, zeros and the transfer function</h2>
    <p>
      The drawer's <strong>Poles &amp; zeros</strong> and <strong>Transfer function</strong> tabs exist
      under the four views that fit a model. Those are Nyquist, Nichols, P/Z and |H(s)|. The tabs are
      hidden under Bode. Both read one fit. The fit is a rational s-domain model of whatever band is plotted.
    </p>
    <p>
      A <strong>pole</strong> is a frequency where the response bends down. A <strong>zero</strong> is
      one where it bends up. A filter is fully described by where its poles and zeros are.
    </p>

    <h3>Poles and zeros</h3>
    <p>Four tiles head the tab:</p>
    <ul>
      <li><strong>Order</strong>: the model's order.</li>
      <li><strong>Fit error</strong>: green while the model tracks the measurement, amber when it does not.</li>
      <li><strong>DC gain</strong>: the model's gain at 0 Hz.</li>
      <li><strong>Roots out of band</strong>: how many roots lie outside the measured band.</li>
    </ul>
    <p>Under the tiles you find:</p>
    <ul>
      <li>
        A frequency map. It lays every root on a log-frequency line. Poles sit above it and zeros below. A shaded band shows what the sweep covered. A root too far outside the band to place sits at the end of the axis. A zero at the origin is typical. An arrow and the root's frequency mark it.
      </li>
      <li>
        A table of roots. It lists each root's frequency, <strong>Q</strong> and order. A conjugate pair counts
        twice. The status is <strong>in band</strong>, <strong>out of band</strong> or
        <strong>RHP</strong> (right half-plane).
      </li>
    </ul>
    <p>
      <strong>Choose order automatically</strong> sits in the panel's header. It takes the lowest order
      that fits about as well as the best one tried. It searches orders with as many zeros as poles. Untick
      it to set <strong>Poles</strong> (1 to 10) and <strong>Zeros</strong> separately. Set Zeros to 0
      for an all-pole DUT, such as any of the simulator's four classic filters. Otherwise the fit adds
      as many zeros as poles and spends them on noise.
    </p>
    <p>
      The order is <strong>saved with the measurement</strong>. A pinned Poles/Zeros pair comes back
      when you reopen it. A report of that measurement fits at the order you chose. A measurement that
      never touched the controls stays on <em>Choose order automatically</em>.
    </p>
    <p>
      The fit follows whichever run the plot draws <strong>solid</strong>. That is the live measurement
      when there is one. Otherwise it is the first checked history item. So you can open a saved result from
      History and switch to P/Z. You get its roots, its stability margins and its measured band, with
      no new measurement. A table of roots describes one model. So a second checked run is drawn as a
      contour and nothing more.
    </p>
    <p>
      When more than one run could be fitted, a <strong>Fit</strong> dropdown appears. Its first
      entry, <em>Automatic</em>, fits the live run, or the first checked history item if nothing is
      live. Pick a run to fit that one. The chosen run feeds all of these:</p>
    <ul>
      <li>every figure on the panel and on the Transfer function tab;</li>
      <li>the roots on the chart and the |H(s)| views;</li>
      <li>the model and the margins on Nyquist and Nichols.</li>
    </ul>
    <p> A stored result is fitted as saved: its removed delay cannot be restored.
    </p>

    <h4>How to trust a fit</h4>
    <p>
      The residual makes the table falsifiable. The panel says plainly when the model does not follow
      the measurement. It shows these amber callouts when they apply:
    </p>
    <ul>
      <li>
        <strong>The removed delay is still out.</strong> On a chirp run, the fit sees a phase lead that
        is not a rational function of s. It spends poles imitating it. Expect too high an order and a
        right-half-plane pair. Tick <strong>Restore removed delay</strong> first. A pole–zero fit of a
        chirp run wants the delay <em>restored</em>.
      </li>
      <li>
        <strong>The model does not follow the measurement.</strong> The error is above 0.5 dB rms.
        Treat the values as meaningless. Raise the order, or narrow the frequency window onto the
        region of interest.
      </li>
      <li>
        <strong>DC gain is extrapolated.</strong> The lowest root lies <em>below</em> the measured
        band. The tile then reads <strong>≈ …</strong> in amber and a note names the root. The passband
        gain is what the Bode trace reports.
      </li>
      <li>
        <strong>Every root lies outside the measured band.</strong> The sweep constrains no component.
        Widen the sweep.
      </li>
      <li>
        <strong>Most of the model is extrapolation.</strong> The panel suggests an order and Zeros 0.
        Out-of-band roots stay part of H(s) and of the fit error.
      </li>
      <li>
        <strong>A pole–zero pair cancels.</strong> The pair moves the response by under 1 dB across the
        band. That is the fit spending order on noise. Lower the order.
      </li>
    </ul>
    <p>
      A root outside the measured band is an extrapolation. Widen the sweep rather than trust one.
    </p>
    <p>
      A right-half-plane root has two possible causes: the removed delay, or too high an order. The
      size of the removed delay tells you which. If the delay is a fraction of a sample, putting it
      back does nothing. Look at the residual then. Suppose the fit is already within a few hundredths of a decibel at a lower order. Then the extra roots buy nothing.
    </p>

    <h3>Transfer function</h3>
    <p>
      This tab writes the fitted model as <ManualMath tex="H(s)" />. It shows a product of first- and
      second-order factors, over a fraction line. A colour legend names the factors.
      They are <strong>zero in band</strong>, <strong>pole in band</strong>, <strong>out of band</strong> and
      <strong>right half-plane</strong>.
    </p>
    <ul>
      <li>
        By default the form is normalised on DC: every section is 1 at s = 0. So the leading number is
        H(0). A high-pass fit has a zero at or near the origin. It then uses a root form, and the note
        under the formula says why.
      </li>
      <li>
        The note states the conventions. Frequencies are in hertz. Coefficient arrays are in rad/s.
        Second-order sections are <ManualMath tex="1 + 2\zeta s/\omega_n + (s/\omega_n)^2" /> with
        <ManualMath tex="\omega_n = 2\pi f" />. The middle coefficient is 2ζ, not ζ and not 1/Q.
      </li>
      <li>
        If the fit is poor, a callout says <strong>This describes the fit, not the DUT.</strong>
      </li>
    </ul>
    <p>
      <strong>Copy as</strong> copies the formula in the format you pick: <strong>MATLAB /
      Octave</strong>, <strong>Python</strong> (scipy.signal), <strong>LTspice</strong> (a Laplace
      expression), <strong>LaTeX</strong>, <strong>Plain text</strong> or <strong>Coefficients</strong>
      (num[], den[]). Some browsers refuse to write to the clipboard. The in-app preview pane is one.
      The app then puts the text in a box below and selects it for you.
    </p>

    <h2>Stability</h2>
    <p>
      The <strong>Stability</strong> panel is in the icon rail. It fills under Nyquist and Nichols. The
      other views have no −1 point to measure from, and the panel says so there.
    </p>
    <ul>
      <li>
        A table gives the <strong>phase margin</strong> and the <strong>gain margin</strong>. The
        <em>at</em> column gives the frequency of each.
      </li>
      <li>
        The margin is the <em>worst</em> one. The phase margin is
        <ManualMath tex="180^\circ + \angle G" /> at each crossing of unity gain. The gain margin is
        <ManualMath tex="-20\log_{10}|G|" /> at each crossing of the critical phase (−180°, plus or
        minus whole turns). The app reports the smallest of each.
      </li>
      <li>
        If the curve crosses unity gain or the critical phase more than once, a line gives the counts
        of crossings.
      </li>
      <li>
        If it crosses neither inside the plotted window, an amber line says there is nothing to
        measure a margin from. Those are not margins of zero.
      </li>
      <li>
        <strong>Invert loop sign (180°)</strong> says whether the summing-junction inversion sits
        inside the measured path. Check it against a known-stable case before you trust the figures.
      </li>
      <li>
        With the dB radius on Nyquist, a line says the radius is not distance-preserving. Read the
        margins from the numbers, not from how close the curve looks to −1.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>Margins describe a loop gain.</strong> They mean stability only if this sweep measured
        one. That needs the generator injected in series into the feedback path, with the two inputs
        either side of the injection. An amplifier measured input to output gives a closed-loop
        response. A margin read from it is a number about nothing.
      </p>
    </div>

    <h2>The other views</h2>
    <p>
      The same data can be drawn as one complex curve, not two curves against frequency. Each view has
      its own page. Read it for what every mark means and how to read a margin off it.
    </p>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>
        — the response as a curve in the complex plane.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>
        — gain against phase.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('view-pole-zero')">Pole–zero map</button>
        — the fitted roots in the s-plane.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>
        — the fitted model as a relief over the s-plane.
      </li>
    </ul>
    <p>Rules that hold for all four:</p>
    <ul>
      <li>
        They need a genuine complex response. So they work only when the right channel is the
        reference. Otherwise the switch is greyed out.
      </li>
      <li>Every history item you tick is drawn in its History colour. The fitted model is near-black and dashed.</li>
      <li>
        The amber rings on Nyquist and Nichols mark <em>frequencies on the curve</em>, the crossings the
        Stability panel quotes. They are not zeros.
      </li>
      <li>
        <strong>Radius: Linear</strong> (Nyquist) is the textbook plot. Distances mean what they look
        like. <strong>dB</strong> keeps a much wider range on screen, but it is no longer
        distance-preserving. Its <strong>Floor (dB)</strong> box sets how deep it goes.
      </li>
      <li>
        <strong>Restore removed delay</strong> puts the bulk delay back, so the contour is the physical
        one.
      </li>
      <li>
        <strong>Show fitted model</strong> draws the Poles &amp; zeros model over the measurement on
        Nyquist and Nichols. <strong>Hide out of band from the plot</strong> (on by default) leaves the
        fit's extrapolated roots off the two s-plane views.
      </li>
      <li>
        The <strong>s-plane radius</strong> (Linear or Log) and, for |H(s)|, the <strong>Surface</strong>
        (Map, Relief or Slice) are in the Display panel.
      </li>
    </ul>

    <h2>With a microphone</h2>
    <p>
      For a loudspeaker, put a measurement microphone on the left input and the generator's own output on
      the right as the reference. With microphone correction on and the microphone assigned to the left
      input, its calibration file is taken out of the Left curve and the Gain, so the curve is the
      loudspeaker's and not the microphone's. With its sensitivity typed in, <strong>Display ▸ Level
      unit</strong> offers <strong>dB SPL</strong> on the <strong>FR (dBV)</strong> view. Read the
      <strong>Left</strong> curve there: the Gain is a ratio and has no sound pressure, so dB SPL is not
      offered on the Gain view. See
      <button type="button" class="manual-link" @click="showPage('microphones')">Measurement microphones</button>.
    </p>

    <h2>The Measurements tab</h2>
    <p>
      Open the drawer's <strong>Measurements</strong> tab. Across the top, one sentence says what the
      corners are measured down from. An example is <em>Corners are measured down from the passband
      median over 200 – 2000 Hz = 0.00 dB</em>. The level is the reference level on the curve on
      screen. Under it are three cards.
    </p>

    <h3>Bandwidth card</h3>
    <ul>
      <li>
        A small log frequency axis draws the bands. The measured band is a green box. The reference
        band is shaded blue and labelled <em>ref</em>. The peak is a dashed line. A bar for
        <strong>−3 dB</strong> sits above one for <strong>±1 dB</strong>. Each bar has the colour of
        its markers on the chart.
      </li>
      <li>
        The table gives each band's <strong>f low</strong>, <strong>f high</strong>,
        <strong>Width</strong> and <strong>Span</strong> in octaves.
      </li>
      <li>
        A corner shown with <strong>&lt;</strong> or <strong>&gt;</strong> was never reached inside the
        measured band. That is where the search stopped, not where the response rolls off. Its bar has
        no end stop there, and its span reads "&gt;". The band is at least that wide. Widen the sweep
        before you quote it.
      </li>
      <li>The <strong>On chart</strong> switch at the end of each row turns that band's markers on the chart on and off.</li>
    </ul>

    <h3>Level card</h3>
    <p>
      It gives the peak level (<strong>Max. amplitude</strong>, or <strong>Max. gain</strong> in the gain
      view) with its linear ratio. It also gives the frequency of the peak and the
      <strong>Reference</strong> level with what it was taken over.
    </p>

    <h3>Delay card</h3>
    <ul>
      <li>
        <strong>Group delay</strong> and <strong>Phase delay</strong> at the reference. That is the median over the reference band the corners use. Under a Peak reference it is the value at the peak.
      </li>
      <li>
        <strong>GD minimum</strong> and <strong>GD maximum</strong>: the extremes over the whole
        measured band, with the frequency of each.
      </li>
      <li>A negative group delay is shown in red.</li>
      <li>
        An extreme on the first or last measured column carries an amber <strong>edge</strong> badge
        and a line saying so. It is where the measurement stopped. The delay may go on past the sweep.
        On an amplifier the maximum sits at the low-frequency corner. A 10 Hz high-pass alone is worth some 15 ms there.
      </li>
      <li>
        These figures read from the same curve the chart's Delay trace is drawn from. They mean
        physical delay only where that curve does.
      </li>
      <li>
        A result saved before the delay curves existed says so here. It draws no delay curve. Measure
        it again to get them.
      </li>
    </ul>

    <h3>Deviation from target card</h3>
    <p>With a target curve set, a fourth card gives the verdict and the worst deviation.</p>

    <h3>Copy and CSV</h3>
    <p>
      <strong>Copy</strong> and <strong>CSV</strong> in the tab strip write every figure on the tab. Copy
      is tab-separated. CSV is a file.
    </p>

    <h3>Changing the reference after the measurement</h3>
    <p>
      You can change the reference after the run. The app finds the corners again on the curves on
      screen, without a new run, and the chart's markers follow. Nothing about the measurement itself
      moves. The reference is a reading <em>of</em> the response, not a parameter of the stimulus. That
      is why it lives here. The smoothing is baked into the curve, so it stays in the settings.
    </p>
    <ul>
      <li>
        The dropdown after <em>measured down from the</em> offers <strong>Passband median</strong> (the
        default) and <strong>Peak</strong>. The median takes the middle level over the reference band
        beside it. <strong>Peak</strong> uses the highest point of the curve. It is right only when the
        DUT's response <em>is</em> a peak, such as a bandpass filter or a tweeter. The same reference is
        where an output-referred generator level applies.
      </li>
      <li>
        The two <strong>Hz</strong> boxes after <em>over</em> set the band for the median. The default is 200 Hz – 2 kHz. It must lie somewhere the DUT is flat. A band that straddles a corner is
        already part-way down the roll-off. Every figure referenced to it shifts with it. The boxes
        appear only under the passband median. Under <strong>Peak</strong> there is no band, so they are
        hidden.
      </li>
    </ul>
    <p>
      The setting is saved with the measurement, like the others. A result saved afterwards records the
      reference its corners were found against.
    </p>

    <h3>The two rows ask different questions</h3>
    <ul>
      <li>
        <strong>±1 dB</strong> is a <em>flatness</em> figure. It is the band over which the response
        stays within 1 dB of the reference. That holds above the reference as well as below. A datasheet means this by
        "20 Hz – 20 kHz ±1 dB".
      </li>
      <li>
        <strong>−3 dB</strong> is a <em>roll-off</em> figure. It is where the response has fallen 3 dB
        below the reference. It is one-sided by convention. On a DUT with a peak inside the sweep, it
        can lie beyond that peak. That is correct: the response has not fallen 3 dB anywhere before it.
      </li>
    </ul>

    <h3>Choosing the reference</h3>
    <p>
      An output transformer's leakage inductance resonates against its winding capacitance somewhere
      above the audio band. On a real amplifier that peak is often several dB <em>above</em> the
      passband. Referenced to the peak, the −1 dB threshold is then above the whole passband. The search
      steps off the resonance at once. Both corners land on its own skirts. You get a "bandwidth" a
      couple of kHz wide, centred on the resonance. That correctly measures the resonance and says
      nothing about the amplifier. So the default reference is the passband median.
    </p>
    <p>
      Use <strong>Peak</strong> when the DUT's response is itself a single hump and there is no passband
      to reference. A bandpass filter, a tweeter and a driver's impedance rise are examples.
    </p>
    <p>
      If the reference band lies entirely outside the measured range, the panel says so. It falls back
      to the peak. It does not quote figures against a band it never measured. A 20 kHz – 24 kHz sweep
      with the default 200 Hz – 2 kHz band is an example.
    </p>

    <h2>The Readouts tab</h2>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles (see the
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      page). It carries this screen's own readings. The tiles are the Measurements tab's figures plus
      the curve at the chart's cursor. They read from the same curve, so the two never disagree. There
      is no input to choose, because a response belongs to the measurement.
    </p>
    <p>
      The tab opens on the level at the cursor, the peak and the two −3 dB corners. You can add the
      others. The app keeps your tiles for every frequency-response measurement on this bench.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Tile</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr><td>Peak dB</td><td>The highest level of the curve.</td></tr>
        <tr><td>Peak at Hz</td><td>Where that peak is.</td></tr>
        <tr><td>Reference dB</td><td>The level the corners are measured down from.</td></tr>
        <tr><td>−3 dB low Hz, −3 dB high Hz, −3 dB width</td><td>The −3 dB corners and the band between them.</td></tr>
        <tr><td>±1 dB low Hz, ±1 dB high Hz, ±1 dB width</td><td>The ±1 dB corners and the band between them.</td></tr>
        <tr><td>Group delay @ ref</td><td>The group delay at the reference.</td></tr>
        <tr><td>Phase delay @ ref</td><td>The phase delay at the reference.</td></tr>
        <tr><td>Group delay min, Group delay max</td><td>The smallest and largest group delay, each with its frequency.</td></tr>
        <tr><td>Cursor Hz</td><td>The frequency under the pointer, or the one a click pinned.</td></tr>
        <tr><td>Level @ cursor dB</td><td>The level at that frequency.</td></tr>
        <tr><td>Phase @ cursor °</td><td>The phase at that frequency.</td></tr>
        <tr><td>Group delay @ cursor</td><td>The group delay at that frequency.</td></tr>
        <tr><td>Coherence @ cursor</td><td>The coherence at that frequency.</td></tr>
      </tbody>
    </table>
    <p>A tile reads <strong>n/a</strong> with a reason when it has nothing to show:</p>
    <ul>
      <li><em>nothing measured yet</em> — before the first run;</li>
      <li><em>move the pointer over the chart, or click it to pin a frequency</em> — for the five cursor tiles;</li>
      <li>
        <em>this result carries no delay curves</em> — for the four delay tiles and Group delay @
        cursor. Either the result was stored before the delay curves existed, or the run measured no phase.
      </li>
    </ul>
    <p>A line above the tiles says which frequency the cursor tiles follow.</p>

    <h2>Range and Display</h2>
    <p>
      <strong>Autofit</strong> on the chart's toolbar fits every axis the view shows, frequency first.
      The axis windows are under <strong>Range</strong> in the icon rail:
    </p>
    <ul>
      <li><strong>Frequency range (Hz)</strong> first, with typed <strong>From</strong> and <strong>To</strong> boxes. It is on screen under every view.</li>
      <li>
        <strong>dBV range</strong> or <strong>Gain range</strong>, with <strong>Top</strong> and
        <strong>Bottom</strong>. Which one shows depends on the view. Each remembers its own window.
      </li>
      <li><strong>Deviation range (dB)</strong> replaces that one while a target is read as a deviation.</li>
      <li>
        <strong>Delay range</strong> (in µs or ms, following the window's size) while a delay trace is
        selected.
      </li>
      <li>
        <strong>Gain range (dB)</strong> under Nichols, with an <strong>Auto</strong> box. Auto always
        keeps 0 dB and the −180° marker in view. Untick it to set the window yourself.
      </li>
      <li>
        <strong>Pole/zero range (Hz)</strong> under P/Z, with an <strong>Auto</strong> box and four
        bounds (σ/2π from and to, jω/2π from and to). A hand-set window is drawn exactly as given. Two
        axes of different spans tilt the angles that damping is read from. Keep them equal, or use Auto,
        when you read ζ off the picture.
      </li>
    </ul>
    <p>
      The phase has no window of its own. It is drawn wrapped into ±180° on an axis fixed to the bottom
      half of the plot. So there is nothing to set and nothing for Autofit to fit.
    </p>
    <p><strong>Display</strong> holds the rest:</p>
    <ul>
      <li>
        <strong>Projection</strong>: Bode, Nyquist, Nichols, P/Z or |H(s)|. The four complex ones are
        greyed out without a complex response.
      </li>
      <li>Under Bode, <strong>View</strong>: <strong>FR (dBV)</strong> or <strong>Gain (dB)</strong>.</li>
      <li><strong>Autofit when measurement done</strong>: refits at the end of every pass, the delay window included.</li>
      <li>Under FR (dBV), <strong>Channels</strong>: <strong>Left</strong> and <strong>Right</strong>.</li>
      <li>
        <strong>Extra traces</strong>: <strong>Phase</strong>, <strong>Restore removed delay</strong>,
        the <strong>Delay</strong> selector and <strong>Coherence</strong>.
      </li>
      <li><strong>Style</strong>: <strong>Thick lines</strong> and <strong>Show data points</strong>.</li>
      <li>The <strong>Target curve</strong> section (see above).</li>
          </ul>
    <p>
      The notes you add to the chart live in the drawer's <strong>Annotations</strong> tab. It shows
      the notes of the view on screen.
    </p>

    <h2>Zooming</h2>
    <ol>
      <li>Drag a box across the Bode plot to zoom both axes.</li>
      <li>
        The toolbar then shows <strong>Back</strong>, which steps back through your zooms, and
        <strong>Reset zoom</strong>.
      </li>
      <li>
        Double-click, press Reset zoom, or change any axis bound in the panels to return to the window
        the panel names. Those bounds are the window, not a starting suggestion.
      </li>
      <li>To keep a zoom, open <strong>Set axis</strong> and press <strong>Apply</strong>.</li>
    </ol>
    <p>
      On Nyquist and Nichols, drag a box to zoom and use the same Reset zoom button. Zooming the Bode
      plot also narrows the band the pole–zero fit is taken over. That is the intended way to fit one
      region of a response instead of all of it.
    </p>

    <h2>Screenshot, report, saving and History</h2>
    <ul>
      <li>
        <strong>Screenshot</strong> in the bar downloads the plot on screen as a 1600 × 900 PNG. It
        covers Bode, Nyquist, Nichols or the pole–zero map. It uses the light colour scheme, the zoom
        on screen, the bandwidth markers and any overlays.
      </li>
      <li>
        <strong>Report…</strong> makes a PDF of this measurement. You choose what goes in:
        <ul>
          <li>the results ticked in its dialog (the current one is among them);</li>
          <li>any of the four views;</li>
          <li>the notes, the settings and the Measurements panel's readings.</li>
        </ul> The report's charts follow the display
        panel's view and ranges, not the zoom.
      </li>
      <li>
        A stored result has its own Report button in its <strong>⋯</strong> menu in the History tab.
        The <strong>⋯</strong> menu also holds Edit, Re-analyse (an imported simulation only), CSV and
        Delete.
      </li>
      <li>
        The CSV carries the run's amber warning as a <code># warning:</code> line, as above.
      </li>
    </ul>
    <p>
      See <button type="button" class="manual-link" @click="showPage('saving')">Saving</button> for the
      details and the project report.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      You can repeat every example below on the built-in simulator. You need no hardware. In the status
      bar at the bottom of the window, choose the DUT named in the example. Leave <strong>Noise</strong>
      ticked and <strong>Hum</strong> and <strong>Crosstalk</strong> clear. Leave every other setting at
      its default unless the example says otherwise. Figures are what the simulator gave on one run. A
      noisy figure can differ in its last digit when you repeat it. See
      <button type="button" class="manual-link" @click="showPage('simulator')">the simulator page</button>
      for the DUTs.
    </p>

    <h3>Example 1: a low-pass filter (Butterworth)</h3>
    <p><strong>Settings.</strong> DUT: <em>Butterworth LP (2 kHz)</em>. Generator panel: <strong>Span (Hz)</strong> 24000, <strong>Averages</strong> 8. Everything else is the default: Output voltage, 0 dBV, 1/24 smoothing, <strong>Right channel is reference</strong> on. Display panel: <strong>View</strong> Gain (dB) and <strong>Delay</strong> Group delay. Press <strong>Single</strong>. Then switch on the <strong>Phase</strong> and <strong>Coherence</strong> chips and press <strong>Autofit</strong>. Finally, set three windows in the Range panel. The frequency window is 10 – 20000 Hz. The gain window is +5 to −80 dB. The delay window is −0.1 to 0.5 ms.</p>
    <ManualShot
      shot="fr-butterworth-bode"
      :width="1246"
      :height="834"
      alt="Bode plot of the Butterworth low-pass: a black gain curve flat at 0 dB and falling steeply past 2 kHz, a violet phase curve, a green coherence curve that falls above 8 kHz and a pink group delay curve that peaks near 2 kHz."
      caption="Example 1: the Butterworth low-pass on the Bode view, with phase, coherence and group delay."
    />
    <p>How to read it:</p>
    <ul>
      <li>
        <strong>Gain (black).</strong> It is flat at 0 dB and falls past 2 kHz. The −3 dB marker reads
        <em>2.00 kHz (partial)</em> and the ±1 dB marker reads <em>1.75 kHz (partial)</em>. A low-pass
        filter has no lower corner inside the band. So the search stops at the bottom of the measured
        band, 4.39 Hz, and the app says <em>partial</em>.
      </li>
      <li>
        <strong>Group delay (pink).</strong> It is about 250 µs at low frequencies. It rises to about
        400 µs close to the corner. A filter delays a signal most at its corner. The curve stops near 7 kHz,
        where the phase is no longer measured.
      </li>
      <li>
        <strong>Phase (violet).</strong> It stays within a few degrees of 0° across the passband. The app
        removed the filter's bulk delay (14.1 samples, shown as <em>DUT delay</em> in the status strip).
        The curve stops where the response is more than 60 dB below the reference.
      </li>
      <li>
        <strong>Coherence (green).</strong> It is 1.0 up to about 8 kHz. Above that the filter has taken
        the signal down to the simulator's noise floor. Coherence falls and flickers. Do not trust the
        curves there.
      </li>
      <li>
        The status strip says <em>gen 0.01 dBV</em>. That is the generator level the probe settled on to
        get 0 dBV at the reference.
      </li>
    </ul>

    <h3>Example 1 continued: the Measurements and Readouts tabs</h3>
    <p>Open the drawer's <strong>Measurements</strong> tab after the same run.</p>
    <ManualShot
      shot="fr-butterworth-measurements"
      :width="1354"
      :height="504"
      alt="The Measurements tab for the Butterworth: the Bandwidth card with its small plot and two rows, a Level card and a Delay card."
      caption="The Measurements tab of Example 1."
    />
    <ul>
      <li>
        The sentence on top reads <em>Corners are measured down from the Passband median over 200 – 2000
        Hz = −0.01 dB</em>.
      </li>
      <li>
        <strong>Bandwidth.</strong> −3 dB: <em>&lt; 4.39 Hz</em> to <em>2.00 kHz</em>. ±1 dB:
        <em>&lt; 4.39 Hz</em> to <em>1.75 kHz</em>. The "&lt;" marks mean the lower corner was never
        reached. The span reads "&gt; 8.8 oct" for the −3 dB row and "&gt; 8.6 oct" for the ±1 dB row.
      </li>
      <li>
        <strong>Level.</strong> <em>Max. gain 0.00 dB (1.000 ×)</em> at 4.39 Hz. The filter has no peak,
        so the highest point of a flat curve is anywhere.
      </li>
      <li>
        <strong>Delay.</strong> Group delay 283.8 µs and phase delay 264.5 µs at the reference. Look at
        <strong>GD maximum</strong>: <em>115.947 ms at 19.3 kHz</em>. That is not the filter. It is noise
        in the stopband, where coherence has collapsed. Read the extremes against the coherence curve.
      </li>
    </ul>
    <p>
      The <strong>Readouts</strong> tab shows the same figures as large tiles. This tab opens with four tiles:
      <strong>Level @ cursor dB</strong>, <strong>Peak dB</strong>, <strong>−3 dB low Hz</strong> and
      <strong>−3 dB high Hz</strong>. <strong>Add measurement</strong> adds more tiles from the list in
      "The Readouts tab" above. The cursor tile reads <em>n/a</em> until you hover over the chart.
    </p>
    <ManualShot
      shot="fr-butterworth-readouts"
      :width="1354"
      :height="545"
      alt="The Readouts tab with four tiles: Level at cursor (n/a), Peak dB 0.00, minus 3 dB low Hz less than 4.39 Hz and minus 3 dB high Hz 2.00 kHz."
      caption="The Readouts tab of Example 1."
    />

    <h3>Example 2: which reference? A tube amplifier</h3>
    <p><strong>Settings.</strong> DUT: <em>Tube amp</em>. Generator panel: <strong>Span (Hz)</strong> 96000, <strong>Smoothing</strong> 1/12, <strong>Averages</strong> 4. The rest is default. Press <strong>Single</strong> and then <strong>Autofit</strong>. The Display panel is on <strong>FR (dBV)</strong> (the default).</p>
    <ManualShot
      shot="fr-tube-passband"
      :width="1246"
      :height="834"
      alt="Level curve of the tube amplifier: rolled off at both ends, a small lift near 45 Hz and a peak of 4.3 dB near 38 kHz, with a plus or minus 1 dB marker from 52.5 Hz to 27.2 kHz and a minus 3 dB marker from 11.4 Hz to 52.2 kHz."
      caption="Example 2: the tube amplifier, corners measured down from the passband median (the default)."
    />
    <p>
      The curve is rolled off at both ends. The output transformer's resonance gives a peak of 4.34 dB at
      37.8 kHz. A small lift sits near 45 Hz. With the default <strong>Passband median</strong>:
    </p>
    <ul>
      <li>−3 dB: 11.38 Hz to 52.2 kHz (52.2 kHz wide, 12.2 octaves).</li>
      <li>±1 dB: 52.53 Hz to 27.2 kHz (27.1 kHz wide, 9.0 octaves).</li>
      <li>The reference is 0.00 dB, the median over 200 – 2000 Hz.</li>
    </ul>
    <p>
      The ±1 dB lower corner at 52.5 Hz is the 45 Hz lift, not a roll-off. The response is more than 1 dB
      above the reference there.
    </p>
    <p>
      Now open the Measurements tab. Change the dropdown after <em>measured down from the</em> to
      <strong>Peak</strong>. Press <strong>Autofit</strong> again. The curves are the same. Only the
      reading changes.
    </p>
    <ManualShot
      shot="fr-tube-peak"
      :width="1246"
      :height="834"
      alt="The same tube amplifier curve with the corner markers now bunched around 30 to 43 kHz."
      caption="The same measurement with the reference set to Peak."
    />
    <ManualShot
      shot="fr-tube-measurements-peak"
      :width="1354"
      :height="553"
      alt="The Measurements tab with the reference set to Peak: the minus 3 dB row reads 29.7 kHz to 43.2 kHz."
      caption="The Measurements tab under a Peak reference."
    />
    <ul>
      <li>−3 dB: 29.7 kHz to 43.2 kHz (13.5 kHz wide, 0.5 octave).</li>
      <li>±1 dB: 35.2 kHz to 40.2 kHz (4.93 kHz wide, 0.2 octave).</li>
      <li>The reference is now 4.34 dB, the peak.</li>
    </ul>
    <p>
      This "bandwidth" is a few kilohertz wide and centred on the resonance. It correctly measures the
      resonance. It says nothing about the amplifier. That is why the default reference is the passband
      median.
    </p>

    <h3>Example 3: a delay of 12 ms (DSP processor)</h3>
    <p><strong>Settings.</strong> DUT: <em>DSP processor (12 ms)</em>. Generator panel: <strong>Span (Hz)</strong> 24000, <strong>Averages</strong> 4. Display panel: <strong>View</strong> Gain (dB) and <strong>Delay</strong> Group delay. Press <strong>Single</strong>, switch on the <strong>Phase</strong> chip and press <strong>Autofit</strong>.</p>
    <ManualShot
      shot="fr-dsp-delay-removed"
      :width="1246"
      :height="834"
      alt="Bode plot of the DSP processor with the removed delay left out: the gain is flat to about 20 kHz, the phase stays near 0 degrees and the group delay is a flat line at 12.01 ms."
      caption="Example 3: Restore removed delay off. The phase is excess phase only."
    />
    <p>
      The status strip says <em>DUT delay 576.8 samples</em>. At 48 kHz that is 12.02 ms, the processor's
      latency. The group delay is a flat 12.01 ms: 12.007 ms at the reference, up to 12.160 ms at 20.4
      kHz. The −3 dB corner is 20.0 kHz and the ±1 dB corner 19.3 kHz. The phase stays near 0° across the
      passband. The estimator took the 12 ms out of it.
    </p>
    <p>Now tick <strong>Restore removed delay</strong> in the Display panel.</p>
    <ManualShot
      shot="fr-dsp-delay-restored"
      :width="1246"
      :height="834"
      alt="The same plot with the delay restored: the violet phase curve now sweeps up and down between plus 180 and minus 180 degrees many times across the band."
      caption="The same measurement with Restore removed delay on."
    />
    <p>
      The phase is now the physical phase. A 12 ms delay turns the phase by 360° for every 83 Hz. The
      curve wraps into ±180°, so it draws a dense sawtooth. The gain and group delay do not change. Use
      this setting when you want to read the real phase, or before you fit poles and zeros. Leave it off
      when the delay is the thing you want to remove.
    </p>

    <h3>Example 4: reading a target curve (phono stage)</h3>
    <p><strong>Settings.</strong> DUT: <em>Phono stage (RIAA)</em>. Generator panel: <strong>Set generator by</strong> Input voltage, <strong>Amplitude</strong> −20 (dBV), <strong>Span (Hz)</strong> 24000, <strong>Averages</strong> 4. The stage has 19 dB more gain at 20 Hz than at 1 kHz. A drive of −20 dBV keeps it from clipping. Display panel: <strong>View</strong> Gain (dB), then in <strong>Target curve</strong> choose <strong>Target</strong> RIAA playback and <strong>Deviation</strong>. Press <strong>Single</strong> and <strong>Autofit</strong>.</p>
    <ManualShot
      shot="fr-riaa-deviation"
      :width="1246"
      :height="834"
      alt="Deviation from the RIAA playback target: a line at 0 dB inside a shaded band of plus and minus 0.5 dB, dipping to minus 0.36 dB near 15 kHz."
      caption="Example 4: the deviation of the phono stage from the RIAA playback curve."
    />
    <ul>
      <li>The toolbar chips read <em>vs RIAA playback</em>, <em>Worst −0.36 dB 14.7 kHz</em> and <em>Pass ±0.50 dB</em>.</li>
      <li>The curve is flat at 0 dB up to a few kilohertz. It dips to −0.36 dB at 14.7 kHz. That is the simulator's own small departure from the analog curve.</li>
      <li>The shaded band is the ±0.5 dB tolerance, judged from 20 Hz to 20 kHz. The curve stays inside it, so the verdict is Pass.</li>
      <li>The curve rises above the band past 20 kHz. That is outside the judged band.</li>
    </ul>
    <p>Now choose <strong>Overlay</strong>.</p>
    <ManualShot
      shot="fr-riaa-overlay"
      :width="1246"
      :height="834"
      alt="The phono stage gain curve falling from plus 20 dB at the bottom of the band to minus 20 dB at 22 kHz, with the dashed target drawn exactly on top of it."
      caption="The same measurement in Overlay: the target drawn over the response."
    />
    <p>
      The gain falls from +19.9 dB at the bottom of the band to about −20 dB at 22 kHz. The dashed target
      lies on it. Notice the bandwidth markers. The ±1 dB marker is 1.46 Hz wide at 633 Hz, and the −3 dB
      marker is partial. A shaped curve has no passband. Judge it against its target, not by corners.
    </p>

    <h3>Example 5: coherence and averages (an oscillating DUT)</h3>
    <p><strong>Settings.</strong> DUT: <em>Oscillating</em>. Generator panel: <strong>Set generator by</strong> Input voltage, <strong>Amplitude</strong> −20 (dBV), <strong>Span (Hz)</strong> 24000. Display panel: <strong>View</strong> Gain (dB). Run once with <strong>Averages</strong> 1 and once with 8. Switch on the <strong>Coherence</strong> chip and press <strong>Autofit</strong> each time.</p>
    <ManualShot
      shot="fr-oscillating-1avg"
      :width="1246"
      :height="834"
      alt="Gain curve with a tall narrow peak near 1 kHz and a green coherence line at 1.0 across the whole band."
      caption="Example 5: one average. The gain shows a peak, and the coherence says everything is fine."
    />
    <p>
      The DUT is a circuit that oscillates by itself near 1 kHz. With one average the curve shows a peak
      of <em>+33.36 dB</em> at 1.01 kHz. The coherence reads 1.0 everywhere. That is the warning:
      <strong>one record always reads coherence 1</strong>. The peak is not a gain. The oscillation is not
      a response to the sweep.
    </p>
    <ManualShot
      shot="fr-oscillating-8avg"
      :width="1246"
      :height="834"
      alt="The same plot after eight averages: the peak is lower and the coherence line drops almost to zero around 1 kHz."
      caption="Eight averages. The coherence collapses around 1 kHz."
    />
    <p>
      With eight averages the peak is smaller (+31.02 dB). The coherence falls almost to 0 around 1 kHz.
      The free-running tone has a different phase in each record, so the records no longer agree. The
      coherence now tells you that the bins near 1 kHz are not a response. Use two averages or more
      whenever the coherence matters.
    </p>

    <h3>Example 6: poles and zeros of the Butterworth</h3>
    <p><strong>Settings.</strong> Use Example 1's measurement. Under the chart toolbar, press <strong>P/Z</strong>. In the Display panel tick <strong>Restore removed delay</strong>. Open the drawer's <strong>Poles &amp; zeros</strong> tab. Untick <strong>Choose order automatically</strong> and set <strong>Poles</strong> 5 and <strong>Zeros</strong> 0 (a fifth-order low-pass has five poles and no zeros).</p>
    <ManualShot
      shot="fr-butterworth-poles-wide"
      :width="1354"
      :height="660"
      alt="Poles and zeros tab for the wide band: fit error 2.456 dB, three poles at 1.84, 1.99 and 2.54 kilohertz and a callout saying that the model does not follow the measurement."
      caption="Example 6, wide window: 10 Hz to 15.3 kHz. The model does not follow the measurement."
    />
    <p>
      The plotted band here is 10.25 Hz to 15.3 kHz. It includes the stopband, where the data is noise.
      The fit error is <em>2.456 dB rms</em> and the amber callout says <em>The model does not follow the
      measurement</em>. Narrow the frequency window with the Range panel to 100 – 5000 Hz.
    </p>
    <ManualShot
      shot="fr-butterworth-poles"
      :width="1354"
      :height="609"
      alt="Poles and zeros tab for the narrow band: fit error 0.230 dB, green, and three poles at 1.83, 1.99 and 2.56 kilohertz."
      caption="The same fit over 101 Hz to 4.98 kHz."
    />
    <ul>
      <li>The fit error falls to <em>0.230 dB rms</em> (1.477 dB peak). The tile turns green.</li>
      <li>DC gain is −0.02 dB. No root lies out of band.</li>
      <li>
        The table lists three entries. A pair sits at 1.83 kHz with Q 0.596. A second pair sits at 1.99 kHz with Q 1.665. A real pole sits at 2.56 kHz. An ideal fifth-order Butterworth has all its poles at 2 kHz, with Q 0.618, 1.618 and
        a real pole. The fit is close, not exact. The simulated filter is a sampled version of the
        ideal one.
      </li>
    </ul>
    <p>Open the <strong>Transfer function</strong> tab.</p>
    <ManualShot
      shot="fr-butterworth-formula"
      :width="1354"
      :height="315"
      alt="The Transfer function tab: H(s) written as a gain of 0.9975 times three sections in the denominator, with a colour legend and the line on conventions."
      caption="The fitted H(s) in the Transfer function tab."
    />
    <p>
      It reads <em>H(s) = 0.9975 ·</em> 1 over two second-order sections and one first-order section.
      The sections match the table: 1.83 kHz, 1.99 kHz and 2.56 kHz. The note reads <em>Normalised on DC:
      every section is 1 at s = 0</em>. So the leading number is H(0).
    </p>


    <h2>Import an AC simulation</h2>
    <p>
      You can compare a real measurement with a circuit simulation. Press <strong>Import sim…</strong>
      in the History tab of a Frequency response (or Stepped sine response) measurement. The app reads
      an LTspice or QSpice <code>.ac</code> sweep. It measures it as this screen measures a chirp. So
      its corners and phase mean the same thing. The imported curve is a result in History with a
      <strong>SIM</strong> chip. Tick its eye to draw it over your measurement.
    </p>

    <h3>What the simulation needs</h3>
    <ol>
      <li>
        Add <code>.ac dec 100 1 1Meg</code> to the circuit. <strong>dec</strong> gives log spacing.
        Keep at least 20 points per decade. Use <strong>dec</strong>, not <strong>lin</strong>. A linear
        sweep puts almost every point in its top decade.
      </li>
      <li>Start above 0 Hz. Run the sweep well past the band you want to analyse.</li>
      <li>Keep one sweep at 65,536 points or fewer.</li>
      <li>
        Save the output node and the input node. If you used <code>.save</code>, list both. The input
        node becomes the reference.
      </li>
      <li>
        Run the simulation. Import before you close the simulator. Both simulators can be told to delete
        the result file when they close.
      </li>
    </ol>
    <p>
      <code>.step</code> is allowed, for example <code>.step param ra 22k 35k 1k</code>. You get one
      result per sweep. LTspice also writes a <code>.log</code> beside the file. The app uses it to name
      the steps. QSpice names them <em>step N of M</em>.
    </p>

    <h3>The dialog</h3>
    <p>
      The file must be a binary <code>.raw</code> (LTspice) or <code>.qraw</code> (QSpice). A text file
      is refused. A transient (<code>.tran</code>), operating-point, FFT or <code>.noise</code> file is
      refused too. The dialog is called <strong>Import simulated response</strong>.
    </p>
    <p>
      <strong>An example.</strong> The file used here is an LTspice <code>.ac</code> run of a push-pull
      tube amplifier circuit, saved as <code>amplifier-ac.raw</code>. It holds 771 points from 0.100 Hz
      to 5.00 MHz at 100 points per decade, with 140 traces. First measure the simulator's <em>Tube
      amp</em> as in Example 2, with the Display panel on <strong>Gain (dB)</strong>. Open the History
      tab, press <strong>Import sim…</strong> and pick the file. The dialog opens on the output node
      <em>V(out)</em> and the reference node <em>V(in)</em>. Leave the other fields as they are and press
      <strong>Import</strong>.
    </p>
    <ManualShot
      shot="fr-import-dialog"
      :width="1600"
      :height="1100"
      alt="The Import simulated response dialog: a box with the file path and its facts, Output trace V(out), Reference trace V(in), the analysed band 20 to 20000 hertz, level offset 0, Passband median as the bandwidth reference with a 200 to 2000 hertz band, a name box and the Import button."
      caption="The Import simulated response dialog, after the file was chosen."
    />
    <p>The dialog box at the top says <em>Run AC Analysis</em>, <em>Points 771</em> and <em>Density 100/decade</em>. Near the bottom it says <em>771 points over 7.70 decades → 2.33 % between points</em>.</p>
    <ManualShot
      shot="fr-import-history"
      :width="1354"
      :height="175"
      alt="One row in the History tab: an eye, a red line, the name amplifier-ac minus V(out), a violet SIM chip, the date and a menu button."
      caption="The imported curve is a History row with a SIM chip."
    />
    <p>
      Tick the eye on the row. The simulated curve joins the chart.
    </p>
    <ManualShot
      shot="fr-import-overlay"
      :width="1246"
      :height="834"
      alt="The measured tube amplifier gain in black, about 0 dB in the middle, and the imported simulation in red, about plus 18 dB in the middle, rolling off at both ends."
      caption="The imported amplifier simulation (red) drawn over the simulator's own tube amplifier (black)."
    />
    <p>
      The imported circuit has about +18 dB of gain. It rolls off below about 30 Hz and above about 100
      kHz. The red curve runs on to 500 kHz. Your measurement stops at 90.9 kHz, the top of its analysed
      band. This is an unrelated amplifier. The picture only shows how an imported curve is drawn. In
      real use you simulate your own circuit and compare the two.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Sweeps to import</td><td>Appears for a stepped run. Tick the sweeps you want. Each becomes its own result.</td></tr>
        <tr><td>Output trace</td><td>The node whose response this is. Usually the output.</td></tr>
        <tr>
          <td>Reference trace</td>
          <td>
            The node to divide by, normally the input. This is what a bench measurement does. It is the
            only way to be right if the AC source is not exactly 1 V. Choose <em>— none —</em> and the
            levels are dB relative to 1 V.
          </td>
        </tr>
        <tr><td>Analysed band (Hz)</td><td>Where the corners are searched for. The default is 20 – 20000 Hz. You can change it afterwards.</td></tr>
        <tr><td>Level offset (dB)</td><td>Use it if the bench sees this node through a divider or a pad.</td></tr>
        <tr><td>Bandwidth reference</td><td><strong>Passband median</strong> or <strong>Trace peak</strong>.</td></tr>
        <tr><td>Reference band (Hz)</td><td>The band for the median. The default is 200 – 2000 Hz.</td></tr>
        <tr><td>Name</td><td>The name of the result.</td></tr>
      </tbody>
    </table>
    <p>
      The dialog shows the run, the point count, the sweep range and the density. It also shows how many
      percent lie between points. That spacing is as closely as a corner can be located. There is no
      window, FFT size or smoothing. An AC sweep is already a frequency response, and every point of it
      is exact.
    </p>

    <h3>What you get and what it cannot do</h3>
    <ul>
      <li>
        With a reference, the app stores three curves: Gain, Left (the output) and Right (the
        reference). Without one it stores Gain only.
      </li>
      <li>
        It stores the ±1 dB and −3 dB corners, the group and phase delay, and the whole sweep. So the
        Nyquist, Nichols, P/Z and |H(s)| views read it too.
      </li>
      <li>
        <strong>Re-analyse</strong> in the row's <strong>⋯</strong> menu recomputes the band, the
        bandwidth reference, the level offset and which trace divides which. It does not need the file.
        You cannot change the traces, or add a reference later.
      </li>
      <li>
        An AC analysis is a small-signal linearisation about the operating point. It says nothing about
        distortion, clipping or slew limiting. A circuit that misbehaves at real levels still shows a
        clean AC response.
      </li>
      <li>
        <code>.options plotwinsize</code> and <code>numdgt</code> do nothing here. They are about
        transient waveforms.
      </li>
    </ul>
    <p>The dialog warns you about:</p>
    <ul>
      <li>a sweep that does not reach the analysed band;</li>
      <li>a non-log sweep;</li>
      <li>fewer than 20 points per decade;</li>
      <li>a reference that varies by more than 0.1 dB.</li>
    </ul>
    <p>
      See
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button>
      for the full story.
    </p>

    <h2>Reading it</h2>
    <ul>
      <li>
        <strong>Ripple that appears only where the DUT distorts is not response.</strong> Deconvolving a
        sweep also recovers the DUT's harmonic distortion. It lands in the same record as a comb of
        ripple over exactly the band that distorts. Lowering the drive shrinks it. That diagnoses it.
        Smoothing and averaging do not remove it.
      </li>
      <li>
        <strong>Take the reference from the right input for anything phase-related.</strong> Without it
        there is no phase, no Nyquist, no Nichols and no margins.
      </li>
      <li>
        <strong>Check coherence before you believe the extremes.</strong> The bottom of a sweep has the
        least stimulus energy per bin. It is where a response first stops being a measurement.
      </li>
      <li>
        <strong>Check the amber line.</strong> It names a raised start, a retaken record and anything
        else that makes a curve less sure.
      </li>
    </ul>
    <p>
      When the chirp's assumptions get in the way, use
      <button type="button" class="manual-link" @click="showPage('stepped-response')">
        Stepped sine response
      </button>
      instead. That applies to a DUT that will not tolerate a wideband sweep. It applies too to a DUT whose
      behaviour depends on being driven at one frequency at a time. It produces the same curves from
      the same code, one tone at a time.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section explains, in technical terms, what the app computes and why. Every formula follows
      the code in <code>Tonebench.Dsp</code> and the runner. Where a convention is the app's own, the
      text says so. Symbols: <ManualMath tex="f_s" /> is the sample rate (twice the Span),
      <ManualMath tex="N" /> the FFT size, <ManualMath tex="\Delta f = f_s/N" /> the bin width, and
      <ManualMath tex="k" /> the bin index, so bin <ManualMath tex="k" /> sits at
      <ManualMath tex="k\,\Delta f" />.
    </p>

    <ManualDiagram
      :chart="mathFlow"
      label="Flowchart of the arithmetic: a record, its FFT, rotation removal and the sums, then H and coherence, then the gated impulse, then phase unwrapping and smoothing, then corners, delays and the fit."
      caption="The arithmetic of one pass, in the order this section derives it."
    />

    <h3>1. The sweep is exactly one period long</h3>
    <p>
      The QA403 streams continuously and has no capture trigger. A record therefore starts at an
      arbitrary point of the stimulus. The app avoids any trigger machinery by making the sweep
      periodic. Its period is exactly the analysis FFT size, <ManualMath tex="T = N/f_s" />. The sweep
      runs from <ManualMath tex="f_1" /> (<strong>Start (Hz)</strong>) to <ManualMath tex="f_2" /> and
      has an instantaneous frequency that rises geometrically:
    </p>
    <ManualMath
      display
      tex="f(\tau) = f_1\,e^{k\tau/T},\qquad k = \ln\frac{f_2}{f_1},\qquad \varphi(\tau) = \frac{2\pi f_1 T}{k}\left(e^{k\tau/T} - 1\right)"
    />
    <p>
      The output is <ManualMath tex="x(\tau) = A\,\sin\varphi(\tau)\,w(\tau)" />. The peak
      <ManualMath tex="A = \sqrt{2}\cdot 10^{G/20}" /> follows from the level
      <ManualMath tex="G" /> in dBV. The sweep spends equal time per octave. So its energy density falls
      3 dB per octave. The end is <ManualMath tex="f_2 = 0.98\,f_s/2" />. On a split bench whose generator
      is the slower half, it is 0.8 of the generator's own Nyquist. The window
      <ManualMath tex="w" /> is a raised-cosine fade of 5 ms at each end of the period. It removes the
      step where the phase wraps. The reference spectrum comes from the same function, so the fade
      divides out. It only costs stimulus energy at the very bottom and top.
    </p>
    <p>
      The same formula exists in three places, because the device project has no reference to the DSP
      project. A test pins all three sample for sample. A drift between them would show up as a false
      DUT response.
    </p>
    <p>
      Now take a record that starts at an unknown offset <ManualMath tex="m" /> into the period. In
      steady state the DUT output is also periodic. So the record's spectrum is exactly
    </p>
    <ManualMath display tex="Y_k = H(f_k)\,X_k\,e^{\,j2\pi k m/N}" />
    <p>
      A circular shift changes only the phase. The magnitude <ManualMath tex="|Y_k/X_k| = |H(f_k)|" /> is
      correct wherever the record landed. A whole period transforms exactly. So the analysis window is
      <strong>Rectangular</strong>, with no window correction to apply. A taper would break the
      periodicity the scheme rests on.
    </p>
    <p>
      Resolution follows from the size. The size is
      <ManualMath tex="N = \mathrm{round}(f_s \cdot 32768/48000)\times r" /> with
      <ManualMath tex="r" /> the Resolution multiplier (1, 2 or 4). So 48, 96 and 192 kHz give 32768,
      65536 and 131072 points, and <ManualMath tex="\Delta f = 1.4648/r" /> Hz at every span.
    </p>

    <h3>2. One record becomes an estimate: H1, the regulariser and the rotation</h3>
    <p>
      For every record <ManualMath tex="r" /> the app has the reference spectrum
      <ManualMath tex="X" /> and the captured spectrum <ManualMath tex="Y_r" />. It first removes the
      rotation, and then it accumulates three sums over the records:
    </p>
    <ManualMath
      display
      tex="S_{xy} = \sum_r Y'_r X^{*},\qquad S_{xx} = \sum_r |X|^2,\qquad S_{yy} = \sum_r |Y'_r|^2"
    />
    <ManualMath
      display
      tex="H_k = \frac{S_{xy}}{S_{xx} + \lambda},\qquad \lambda = 10^{-6}\,\max_k S_{xx},\qquad \gamma_k^2 = \frac{|S_{xy}|^2}{S_{xx}\,S_{yy}}"
    />
    <p>
      This is the <strong>H1 estimator</strong>. It is the right one when the noise sits mainly on the
      output. The app accepts its known bias when the reference is a noisy measured channel, because the
      other choice biases the far more common case.
    </p>
    <ul>
      <li>
        <strong>The regulariser <ManualMath tex="\lambda" /></strong> keeps the band edges finite. An
        exponential sweep puts almost no energy above its end frequency. A bare
        <ManualMath tex="Y/X" /> there divides noise by nearly nothing and draws a wall of garbage. The
        bias is exact and one-sided: every bin is scaled by
        <ManualMath tex="1/(1+\lambda/S_{xx})" />. It is largest where the sweep has least energy. The
        app uses <ManualMath tex="10^{-6}" /> because the reference implementation's
        <ManualMath tex="10^{-4}" /> measured up to 0.10 dB of droop inside the swept band. At
        <ManualMath tex="10^{-6}" /> the in-band cost is about 0.001 dB. An out-of-band bin is still
        bounded by a factor of 100.
      </li>
      <li>
        <strong>The rotation is removed before the accumulation, and that order matters.</strong> Each
        record's <ManualMath tex="H" /> carries a different linear phase ramp. Averaging complex spectra
        without removing it makes them cancel. More averaging would then give a <em>worse</em> result.
        The app finds the bulk delay from the impulse response
        <ManualMath tex="h = \mathrm{IFFT}(H)" />. Let <ManualMath tex="p" /> be the index of its largest
        sample and <ManualMath tex="a_i = |h_i|" />. A parabola through three points refines the peak:
        <ManualMath display tex="\delta = \frac{a_{p-1} - a_{p+1}}{2\,(a_{p-1} - 2a_p + a_{p+1})},\quad |\delta|\le\tfrac12,\qquad \tau = p + \delta" />
        An index past <ManualMath tex="N/2" /> reads as a negative delay. The record is then rotated:
        <ManualMath tex="Y'_k = Y_k\,e^{\,j2\pi k\tau/N}" />.
      </li>
      <li>
        <strong>The rotation is a delay only when the reference is measured.</strong> Against the
        synthetic sweep, <ManualMath tex="\tau" /> is the record's arbitrary start point. It is uniform
        over the period and different from run to run. When the right input is the reference, the app
        runs a second estimator on that pair: <ManualMath tex="X" /> is the right capture and
        <ManualMath tex="Y" /> is the left capture. Both spectra come from one capture, so the rotation
        cancels in the ratio. What the peak search finds is then the DUT's own delay. The status strip
        shows it as <strong>DUT delay</strong>. The two traces against the synthetic sweep never show
        it. This pair also gives the Gain trace its own honest coherence. A ratio of two estimates has
        none.
      </li>
      <li>
        <strong>Coherence</strong> <ManualMath tex="\gamma^2" /> lies in [0, 1]. It is identically 1 for a
        single record. That is why the app asks for two averages or more. The app also keeps a
        <em>confidence</em> per bin, <ManualMath tex="\sqrt{S_{xx}}/\max\sqrt{S_{xx}}" />. It is near zero
        outside the swept band, where <ManualMath tex="H" /> is meaningless however good the coherence
        looks.
      </li>
      <li>
        <strong>Records are independent measurements.</strong> A continuous run builds new estimators
        every pass. A blend across minutes would stop responding to the DUT.
      </li>
    </ul>
        <p>
      The H1 form follows the reference implementation <code>qa40x-rs</code>. The size of
      <ManualMath tex="\lambda" /> is the app's own: that implementation uses
      <ManualMath tex="10^{-4}" />. A test predicts the bias instead of tolerating it.
    </p>

    <p>
      When the right input is the reference, the app does <em>not</em> correct the Gain trace for clock
      drift. Both spectra come from one capture, on one clock. The ramp has already cancelled. Applying
      the correction there would put a ramp <em>in</em>.
    </p>

    <h3>3. Deconvolving a sweep recovers its distortion too: the gate</h3>
    <p>
      The inverse transform of <ManualMath tex="H" /> is the impulse response. Deconvolving an
      exponential sweep also recovers the DUT's harmonic distortion. The <em>k</em>-th harmonic comes
      back as its own packet. It arrives <em>ahead</em> of the linear impulse by
    </p>
    <ManualMath display tex="\Delta_k = N\,\frac{\ln k}{\ln (f_2/f_1)}\ \text{samples}" />
    <p>
      Ahead, over a circular record, means folded to the far end, still inside the buffer. Nothing
      separates those packets in the frequency domain. They add into <ManualMath tex="H" /> as a comb
      whose spacing is the reciprocal of their offset. A DUT that distorts over part of the band grows
      ripple over exactly that part.
    </p>
    <p>
      Measured on a push-pull tube amplifier (192 kHz, a 524288-sample sweep): 0.24 dB rms of ripple over
      20–40 Hz, spaced 3.494 Hz. The third harmonic predicts 3.586 Hz. The ripple fell to 0.002 dB rms by
      160 Hz, where the output transformer stops distorting. <strong>Only the gate removes it.</strong>
      Smoothing cannot. Averaging cannot, because the packets are deterministic (coherence stayed at
      0.9985). Taking the reference from the right input cannot either. That channel sees the stimulus,
      not the DUT's output.
    </p>
    <p>
      The gate is a circular window about the linear impulse (the largest peak). It keeps
    </p>
    <ManualMath
      display
      tex="n_{\mathrm{pre}} = \left\lfloor \tfrac12\,\frac{N\ln 2}{\ln(f_2/f_1)} \right\rfloor,\qquad n_{\mathrm{post}} = \frac N2,\qquad n_{\mathrm{taper}} = \max\!\left(1, \left\lfloor \tfrac{n_{\mathrm{pre}}}{2}\right\rfloor\right)"
    />
    <p>
      The window is 1 between the tapers. A raised cosine of <ManualMath tex="n_{\mathrm{taper}}" />
      samples forms each edge. The window is 0 outside. The bound
      <ManualMath tex="n_{\mathrm{pre}}" /> stops half way back to the second-harmonic packet. The bound
      <ManualMath tex="n_{\mathrm{post}}" /> stops at half the period. The packet at <ManualMath tex="N/2" />
      belongs to <ManualMath tex="k = \sqrt{f_2/f_1}" />, which is the 217th harmonic for a 2 Hz to 94 kHz
      sweep. Harmonics 2 to 217 fall in the discarded stretch. The gated impulse is transformed back to
      give the final <ManualMath tex="H" />.
    </p>
    <p>
      The gate costs a factor of two in resolution. A gate of <ManualMath tex="L" /> samples cannot
      resolve anything narrower than <ManualMath tex="f_s/L" />. That is affordable only because the
      record is long. Gating a 2.73 s sweep to 1.45 s costs 0.69 Hz against 0.37 Hz bins. A noise
      stimulus has no packets to delete. Its gate keeps the whole period:
      <ManualMath tex="n_{\mathrm{pre}} = N/2-1" />, <ManualMath tex="n_{\mathrm{post}} = N/2" />, a taper
      of <ManualMath tex="N/16" />. It costs none of the factor two. Noise spreads distortion evenly over
      the record as a raised floor, and no window can separate that out.
    </p>

    <h3>4. The magnitude trace, smoothing and the band</h3>
    <p>
      The app searches and reports only where the stimulus put energy. The band is
    </p>
    <ManualMath
      display
      tex="f_{\mathrm{low}} = \max(4,\ 1.25\,f_1),\qquad f_{\mathrm{high}} = \min\!\left(0.95\,\frac{f_s}{2},\ f_2\right)"
    />
    <p>
      The 4 Hz floor is what the 2 Hz default has always given. Above it, the inset is only 25 %. The
      fade is a fixed 5 ms and spans under 2 % of a decade at any start frequency. A wider inset would
      put a band such as 9–16 Hz out of reach.
    </p>
    <p>
      <strong>Smoothing is a power average, and the app converts to dB afterwards.</strong> For the
      denominator <ManualMath tex="n" /> in 1/<ManualMath tex="n" /> octave, let
      <ManualMath tex="\rho = 2^{1/(2n)}" />. The smoothed bin is
    </p>
    <ManualMath
      display
      tex="|\tilde H_k|^2 = \frac{1}{M}\sum_{j=\lceil k/\rho\rceil}^{\lfloor k\rho\rfloor} |H_j|^2,\qquad L_k = 20\log_{10}|\tilde H_k| + G_{\mathrm{off}}"
    />
    <p>
      Here <ManualMath tex="M" /> is the number of bins in the window. Edges round inward, and the window
      is clamped to the band. The offset <ManualMath tex="G_{\mathrm{off}}" /> is the generator level
      <ManualMath tex="G" /> for the Left and Right traces and the FR (dBV) view. It is 0 for the Gain
      trace. A power average is the physically meaningful operation. A dB average is dragged down by any
      null. A power average also keeps the smoothed curve at the same energy. The smoothed curve keeps
      the linear bin grid, so a smoothed and an unsmoothed trace stay comparable bin for bin.
    </p>
    <p>
      The sums run per block, not from one running total over the whole trace. A running total is
      catastrophic on a trace with a deep stopband. The total is dominated by the passband, so recovering
      a stopband band means subtracting two numbers of order 10³ to get 10⁻¹¹. The answer is rounding,
      often exactly zero. Measured on the simulated Butterworth at a 96 kHz span, the running total read
      −600 dB above 38 kHz, where the true trace reads −138 dB at 40 kHz.
    </p>
    <p>
      The same idea applies to the other end. A smoothing window may not reach past the analysed band. A
      1/3-octave window centred on the top bin reaches 12 % past it, into bins with no stimulus in them.
    </p>
    <p>
      The trace for display is thinned to a set number of log-spaced columns. Each column keeps its
      minimum and maximum, so a single-bin spike survives. Phase, coherence and the delays are sampled at
      the column's centre.
    </p>

    <h3>5. Phase: unwrapping, the floor and the anchor</h3>
    <p>
      The phase is the argument of <ManualMath tex="H_k" /> in degrees, unwrapped bin by bin. Each step
      stays within half a turn of the last. A response that gathers several turns then reads as a
      continuous curve. The unwrapper starts at bin 0 and walks through the sub-band bins before it
      reaches the analysed band. So the in-band phase carries an arbitrary whole number of turns.
    </p>
    <ul>
      <li>
        <strong>The floor.</strong> Below
        <ManualMath tex="10^{-6}\max|H|" /> (120 dB down) a bin's phase is rounding noise. The unwrapper
        holds the last value there. It does not unwrap through it. Measured on a simulated Bessel at a
        96 kHz span: without this, unwrapping five thousand random-phase bins reached −1 311 194° by 95
        kHz. A rounding floor is deterministic, so coherence stays 1.0 and cannot catch it. The display
        adds a shallower floor of 60 dB below the reference level, where a reader could no longer follow
        the curve.
      </li>
      <li>
        <strong>The anchor.</strong> The app subtracts the whole turns (multiples of 360°) at the bandwidth
        reference bin, so the phase there lies in (−180°, 180°]. It does so <em>before</em> any delay is
        put back. Measured on a real amplifier at 1 W: the Left trace read −467° at 10 Hz and −562° at
        90 kHz. Anchored, the same capture read −61.5° at 5.9 Hz, −179.5° at 1 kHz and −202.2° at 90 kHz.
        That is an inverting amplifier with the coupling capacitors' lead at the bottom and a gentle lag
        at the top.
      </li>
      <li>
        <strong>Smoothing the phase.</strong> The phase column takes a magnitude-weighted mean of the
        <em>unwrapped</em> angles over the same bands as the magnitude:
        <ManualMath tex="\tilde\varphi_k = \sum_j |H_j|\,\varphi_j \big/ \sum_j |H_j|" />. A phasor sum
        would hand back a value in (−180°, 180°] and discard every turn that the anchor and the Restore
        removed delay switch act on. The weighting stops a notch, whose phase swings through half a turn
        over a few bins that carry almost nothing, from dragging the column it sits in.
      </li>
      <li>
        <strong>Restoring the delay</strong> adds the removed bulk delay <ManualMath tex="\tau_d" /> (in
        seconds) back: <ManualMath tex="\varphi_{\mathrm{phys}}(f) = \varphi(f) - 360^\circ f\,\tau_d" />.
        The display then wraps the result into ±180°. The wrap comes last. Restoring puts the turns
        there, and wrapping first would hand them straight back.
      </li>
    </ul>

    <h3>6. Group delay and phase delay</h3>
    <p>
      With <ManualMath tex="\varphi" /> in degrees, group delay and phase delay are
    </p>
    <ManualMath
      display
      tex="\tau_g = -\frac{1}{360}\frac{\mathrm{d}\varphi}{\mathrm{d}f},\qquad \tau_\varphi = -\frac{\varphi}{360\,f}"
    />
    <p>
      The app does not differentiate bin by bin. A derivative amplifies the phase noise by
      <ManualMath tex="1/\Delta f" />. 0.01° of phase noise on 0.37 Hz bins is 75 µs of group delay per
      bin, on a DUT whose true mid-band group delay is a few microseconds. Instead it fits a straight
      line to the unwrapped phase over the smoothing window, the same window as the magnitude, clamped
      to the analysed band. With bin index <ManualMath tex="x" /> and phase <ManualMath tex="y" /> in
      degrees over <ManualMath tex="n" /> bins:
    </p>
    <ManualMath
      display
      tex="\text{slope} = \frac{\sum xy - \sum x\sum y/n}{\sum x^2 - (\sum x)^2/n},\qquad \tau_g = -\frac{\text{slope}}{360\,\Delta f}"
    />
    <p>
      A fit over <ManualMath tex="n" /> bins is about <ManualMath tex="\sqrt{n/6}" /> less noisy than
      differentiating and averaging the same window, which uses only its two ends. With smoothing
      <em>None</em> the app falls back to a central difference. That is honest, and noisy. The window is
      clamped to the analysed band because unwrapped phase outside it is random turns. Bins outside the
      band read 0 and never NaN. A NaN is not a JSON number, and it would truncate the whole response.
    </p>
    <p>
      <strong>Conventions.</strong> The app computes both delays from the unsmoothed phase, because the
      regression already runs over the smoothing window. Smoothing first would apply the window twice.
      The phase delay is anchored on the chirp. The unwrapper's arbitrary
      <ManualMath tex="k\cdot 360^\circ" /> would otherwise read as <ManualMath tex="k/f" /> of delay. A
      stepped sweep takes no anchor. Its phase already holds the physical turns, and anchoring would
      delete real delay. The removed delay <ManualMath tex="\tau_d" /> is added back only where it was
      real: to the Gain trace when a gain estimator exists. Against the synthetic sweep it is 0 and the
      curves are excess delay only. Either way, an inverting DUT reads half a period of phase delay.
    </p>

    <h3>7. Bandwidth corners and the reference</h3>
    <p>
      Let <ManualMath tex="L(f)" /> be the smoothed trace in dB. The reference level is
    </p>
    <ManualMath
      display
      tex="L_{\mathrm{ref}} = \operatorname*{median}_{f_a\le f\le f_b} L(f)\quad(\text{Passband median}),\qquad L_{\mathrm{ref}} = \max_f L(f)\quad(\text{Peak})"
    />
    <p>
      The default band is <ManualMath tex="f_a = 200" /> Hz to <ManualMath tex="f_b = 2000" /> Hz. The
      median runs over <em>linear</em> bins. So the band must sit where the DUT is flat. The search
      starts at the bin nearest the geometric centre <ManualMath tex="\sqrt{f_a f_b}" /> and walks
      outward in both directions. A corner is where the trace first crosses a threshold:
    </p>
    <ul>
      <li><strong>−3 dB</strong> (one-sided): the first bin below <ManualMath tex="L_{\mathrm{ref}} - 3" />.</li>
      <li>
        <strong>±1 dB</strong> (symmetric): the first bin below <ManualMath tex="L_{\mathrm{ref}} - 1" />
        or above <ManualMath tex="L_{\mathrm{ref}} + 1" />.
      </li>
    </ul>
    <p>
      The crossing is interpolated linearly in dB between the two bracketing bins, along a log frequency
      axis. If the walk reaches the edge of the band without a crossing, the corner is the band edge and
      the result is marked as clamped. You see that as <strong>&lt;</strong> or <strong>&gt;</strong>. The
      width is <ManualMath tex="f_{\mathrm{high}} - f_{\mathrm{low}}" /> and the span is
      <ManualMath tex="\log_2(f_{\mathrm{high}}/f_{\mathrm{low}})" /> octaves. A reference band with no
      bin inside the analysed range falls back to the peak, and the panel says so.
    </p>
    <p>
      <strong>Why the median, and why two searches.</strong> Referencing the maximum assumes the maximum
      lies in the passband. An output transformer breaks that. Its leakage resonance sits above the audio
      band, often several dB above the passband. So <ManualMath tex="\text{peak} - 1" /> is a threshold
      the whole passband is already below. The walk steps off the resonance on its first move. Measured
      on the simulator's tube amplifier: peak-referenced reads 37.2–38.8 kHz, 1.52 kHz wide.
      Passband-referenced reads 11.35 Hz to 44.0 kHz, which is that model's own poles. A downward-only
      1 dB search would also walk straight up through a +4.5 dB resonance without stopping. So the 1 dB
      row is symmetric. Under a peak reference the two are identical, since nothing in a trace exceeds
      its own maximum.
    </p>
    <p>
      The app finds the corners on the full-resolution smoothed trace, before decimation. The decimated
      traces cannot answer for a new reference. Half a display column at the low end is several hertz.
      So the runner keeps its results. Applying a reference rebuilds the traces from them. The stored row
      keeps <code>reference_db</code>, because the median of a band appears in none of the other stored
      figures.
    </p>

    <h3>8. Setting the level by output</h3>
    <p>
      In the output-referred modes the run searches for a generator level
      <ManualMath tex="G" /> that makes the DUT put out the target <ManualMath tex="T" /> at the
      reference. The probe plays a short chirp (at most 16384 points). It deconvolves that capture. It
      takes the DUT's level at the reference, the median gain over the bins inside the band, or the
      maximum gain under Peak. It then corrects, and repeats up to a tolerance of 0.5 dB:
    </p>
    <ManualMath display tex="G \leftarrow G + \bigl(T - (G + g_{\mathrm{ref}})\bigr),\qquad g_{\mathrm{ref}} = \operatorname*{median}_{f\in\text{band}} 20\log_{10}|H(f)|" />
    <p>
      The app reads a chirp's level from the deconvolved median, not from one bin. A sweep spreads its
      energy over thousands of bins, so the loudest bin sits far below the sweep's amplitude. A
      peak-bin probe settled the generator 14 dB high against a plain loopback. A median is used because
      a mean in dB is dragged down by any null and a mean of magnitudes is pulled up by any resonance.
    </p>
    <p>
      The input range comes first. A probe that clips reads the loss as missing gain, raises the
      generator and clips harder. Measured against a plain loopback asking for 6 dBV with a range left at
      0 dBV, the generator settled 10.7 dB high. So an output-voltage target predicts the range from the
      target and applies it before it probes. The run then measures the range from the widest setting and
      settles again if that came out wider.
    </p>
    <p>
      The refusals follow from the same arithmetic. The generator's reach is bounded below by −60 dBV
      and above by the generator's ceiling. The distance to the floor is <ManualMath tex="T - (-60)" />.
      That is 60 dB at <ManualMath tex="T = 0" /> dBV and 14 dB at 5 mV. The bound falls as the target
      falls, so no amount of turning a preamp down reaches it. A run stops when the DUT returns less
      than 80 % of the target at the generator's ceiling. The limit is
      <ManualMath tex="20\log_{10}0.8 = -1.94" /> dB for a voltage and
      <ManualMath tex="10\log_{10}0.8 = -0.97" /> dB for a power. A power goes as the square, so a
      single limit for both would be twice or half the figure you were promised.
    </p>

    <h3>9. Poles, zeros and the transfer function</h3>
    <p>
      The fit models the plotted band as a rational function
      <ManualMath tex="H(s) = N(s)/D(s)" />. It uses Levy's linear least squares with
      Sanathanan–Koerner reweighting. First it minimises
      <ManualMath tex="\sum_i |N(j\omega_i) - H_i\,D(j\omega_i)|^2" />. Then it solves again, weighting
      each point by <ManualMath tex="1/|D_{\mathrm{prev}}(j\omega_i)|^2" />, which converges on the error
      that matters, <ManualMath tex="|H - N/D|" />. The frequency is normalised by the band's geometric
      mean. A sweep over three decades would otherwise raise the top coefficient to about
      <ManualMath tex="(2\pi\cdot 20000)^n" />, around 10²⁶ at order 5, and the normal equations would be
      numerically empty.
    </p>
    <ul>
      <li>
        <strong>Fit error</strong> is the rms of <ManualMath tex="|L_{\mathrm{fit}} - L_{\mathrm{meas}}|" />
        in dB over the fitted points. It is called poor above 0.5 dB.
      </li>
      <li>
        For a complex pair <ManualMath tex="s = -\sigma \pm j\omega" />, the frequency is
        <ManualMath tex="|s|/2\pi" />, the damping is <ManualMath tex="\zeta = \sigma/|s|" /> and the
        quality factor is <ManualMath tex="Q = |s|/(2\sigma) = 1/(2\zeta)" />. A real root has no Q.
      </li>
      <li>
        The model is continuous-time. It cannot represent a pure delay, because
        <ManualMath tex="e^{-sT}" /> is not rational. That is why a chirp run wants the delay
        <em>restored</em> before you read the roots. On the simulated fifth-order Butterworth, delay
        removed gave a right-half-plane pair, Q 0.61/1.33 and a real pole at 3.91 kHz, at 0.053 dB rms
        (poles 5, zeros 0). Delay restored gave Q 0.589/1.652 against the alignment's 0.618/1.618, all
        in the left half-plane, at 0.006 dB rms.
      </li>
      <li>
        A pole and a zero <em>cancel</em> when the pair moves the response by less than 1 dB peak to peak
        across the band. The app does not judge by how close their frequencies are. A notch is a zero pair
        sitting on a pole pair. It swings 10.98 dB, so it is not a cancellation.
      </li>
      <li>
        The fitted DC gain is a reading only when every root lies above the measured band. A root below
        it means the model bends through a corner that the sweep never reached. The residual cannot catch
        that. So the app marks the figure as extrapolated.
      </li>
    </ul>
    <p>
      The coefficients are in real <ManualMath tex="s" />. The app divides the normalised coefficient
      <ManualMath tex="c_k" /> by <ManualMath tex="\omega_s^k" />. It reads the gain from
      <ManualMath tex="\mathrm{num}[0]/\mathrm{den}[0]" />, not from the DC magnitude. A magnitude has no
      sign, so an inverting stage would otherwise show as non-inverting. A fixture file pins the browser's
      arithmetic to the server's, and nothing pins the model itself to the DUT.
    </p>

    <h3>10. Stability margins</h3>
    <p>
      On the contour <ManualMath tex="G(j\omega)" /> (Nyquist and Nichols), the app interpolates every
      crossing and reports the worst:
    </p>
    <ManualMath
      display
      tex="\mathrm{PM} = \operatorname{wrap}_{(-180,180]}\!\bigl(180^\circ + \angle G\bigr)\Big|_{|G|=1},\qquad \mathrm{GM} = -20\log_{10}|G|\Big|_{\angle G \equiv 180^\circ\ (\mathrm{mod}\ 360^\circ)}"
    />
    <p>
      The critical phase is every value congruent to 180° modulo 360°. It is not the literal −180°, which
      a DUT that has gathered a turn never reaches. The wrap matters. The unwrapper starts at bin 0, so
      the in-band phase carries an arbitrary number of turns. A contour does not mind, since
      <ManualMath tex="e^{j360^\circ k} = 1" />. But <ManualMath tex="180^\circ + \varphi" /> would be a
      whole number of turns wrong without the wrap. A ripple near crossover gives a real trace several 0
      dB crossings, so the first one found would report a comfortable margin for a loop whose real margin
      sits elsewhere.
    </p>

    <h3>11. The clock-drift correction and the reference check</h3>
    <p>
      <strong>Clock drift.</strong> Two clocks make the capture a time-scaled copy of what was played:
      <ManualMath tex="y(\tau) = x\bigl(\tau(1+\varepsilon)\bigr)" />, with
      <ManualMath tex="\varepsilon \approx -\delta" /> and <ManualMath tex="\delta" /> the clock ratio
      error. It is the drift figure the Clock drift test measures. The sweep reaches frequency
      <ManualMath tex="f" /> at <ManualMath tex="t(f) = T\ln(f/f_1)/\ln(f_2/f_1)" />. Scaling time moves
      that arrival by <ManualMath tex="\varepsilon\,t(f)" />. So against an unscaled reference, every
      frequency is early or late by that much. That is a delay that grows with frequency, which group
      delay reports as the DUT. The app inverts this constant ratio in the transfer function itself,
      before the impulse is formed. So the impulse, the gate and the decay surfaces are corrected too.
      Measured on a MOTU M4 playing into a Sound BlasterX G6 at −104 ppm: 71 µs of slip across a 0.683 s
      record, 511° of phase at 20 kHz. It cannot undo jitter, a clock that is still settling, or a signal
      below the capture device's floor. A QA403 re-locks its clock for 15–30 s after a rate change.
    </p>
    <p>
      <strong>The reference check.</strong> The app takes the unwrapped phase of the right-input
      estimate. It forms the second difference
      <ManualMath tex="d_k = \varphi_{k+1} - 2\varphi_k + \varphi_{k-1}" />. Let
      <ManualMath tex="\sigma_2" /> be its rms in radians over the analysed band, using only triples of
      bins that were all measured. Held bins would read as a perfect channel, because a constant has a
      second difference of 0. For a per-bin signal-to-noise ratio <ManualMath tex="r" /> the phase error
      is about <ManualMath tex="1/r" /> radians. The rms of a second difference of independent errors is
      <ManualMath tex="\sqrt6" /> times that. So
    </p>
    <ManualMath display tex="r \approx \frac{\sqrt6}{\sigma_2},\qquad \mathrm{SNR_{dB}} = 20\log_{10} r\ \ (\text{clamped to } [-10,\,200])" />
    <p>
      The channel is usable at 20 dB or more. Measured against known signal-to-noise ratios: 60 dB reads
      62.9, 40 reads 42.8, 30 reads 32.7, 20 reads 22.9, 10 reads 12.6, 0 reads 2.1 and −20 reads −0.3.
      A pure delay through an eight-pole filter at 0.94 of Nyquist still reads 160 dB. It needs at least
      64 bins. This is why the app uses it, not coherence (which is 1 for one record) and not level (a
      reference tap may legitimately sit behind a divider).
    </p>

    <h3>12. What is the app's own convention</h3>
    <ul>
      <li>The 0.98 Nyquist end of the sweep, the 0.95 Nyquist top of the analysed band and the 25 % inset above the start.</li>
      <li>The 5 ms fade, and the gate bounds in section 3.</li>
      <li>The regulariser <ManualMath tex="10^{-6}" />.</li>
      <li>The dB level of the FR (dBV) view: the level the DUT would give if a sine at the generator's amplitude drove it.</li>
      <li>The corner searches: one-sided for −3 dB, symmetric for ±1 dB, from the passband median by default.</li>
      <li>The phase floors (120 dB in the estimator, 60 dB in the display) and the anchor.</li>
      <li>The wrap of the displayed phase into ±180°, on the bottom half of the plot.</li>
      <li>The 80 % reach limit, the 0.5 dB probe tolerance and the −60 dBV search floor.</li>
    </ul>
  </div>
</template>
