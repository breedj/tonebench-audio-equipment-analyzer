<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The whole run, from the two probes to the last point. The probe depends on the Level mode.
const runFlow = `flowchart TD
  A["Press Run sweep"] --> B{"Level mode"}
  B -->|"DUT output voltage or power"| C["Probe at 1 kHz: find the generator level"]
  B -->|"Generator voltage"| D["Use the Level you typed"]
  C --> E["Probe the input range"]
  D --> E
  E --> F["Measure the points, lowest frequency first"]
  F --> G["Silence the generator"]
  G --> H["Finished: curves stay on screen"]`

// One point. The two diamonds are the rules for a point that cannot be trusted.
const pointFlow = `flowchart TD
  A["Set the input range for this point"] --> B["Play one tone"]
  B --> C["Throw one whole record away"]
  C --> D["Capture and average the records"]
  D --> E["Read the tone bin on both inputs"]
  E --> F{"Audio lost, or no tone found?"}
  F -->|"No"| G["Store level, gain and phase"]
  F -->|"Yes"| H["Measure the point once more"]
  H --> I{"Still not clean?"}
  I -->|"No"| G
  I -->|"Yes"| J["Keep the point and flag it"]`

// What the Advanced section derives, in order.
const maths = `flowchart TD
  A["Grid of frequencies<br/>snapped to coherent bins"] --> B["Hann record, FFT<br/>per point"]
  B --> C["Tone bin amplitude<br/>of each input"]
  C --> D["Level L and R in dBV"]
  C --> E["Phase of X_L over X_R"]
  D --> F["Gain = L minus R"]
  E --> G["Unwrap across the points"]
  G --> H["Group delay and phase delay"]
  D --> I["Tone-present test"]`
</script>

<template>
  <div>
    <h1>Stepped sine response</h1>

    <p>
      This measurement gives the same level, gain and phase curves as the chirp measurement. It plays
      one tone at a time. It takes minutes instead of seconds. In return, nothing else plays while a
      point is measured. Each point is one steady sine: settled, captured, recorded. Then the next
      tone starts.
    </p>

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

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Tone, point</td><td>A tone is a pure sine wave at one frequency. A point is one tone measured once.</td></tr>
        <tr><td>DUT</td><td>Device under test. It is the gear you measure.</td></tr>
        <tr><td>Level, gain</td><td>The level is how loud a signal is, in dBV. The gain is the output level minus the input level, in dB.</td></tr>
        <tr>
          <td>dB, dBV</td>
          <td>A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean square) is the steady voltage that carries the same power.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>How far one signal runs ahead of or behind another, in degrees. 360° is one whole cycle.</td>
        </tr>
        <tr>
          <td>FFT, bin, record</td>
          <td>
            An FFT is a calculation that splits a recording into its frequencies. A bin is one narrow slot of that
            result. A record is the stretch of signal that makes one result. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Coherent tone</td>
          <td>A tone that fits a whole number of cycles into the record. It lands exactly on one bin and leaks nowhere else.</td>
        </tr>
        <tr><td>Noise floor</td><td>The faint hiss every circuit makes, the analyzer included.</td></tr>
        <tr><td>Nyquist</td><td>Half the sample rate. It is the highest frequency the analyzer can capture.</td></tr>
        <tr><td>Reference</td><td>The right input, when it carries the same signal that goes into the DUT. The left input is then measured against it.</td></tr>
      </tbody>
    </table>

    <h2>When to prefer it over the chirp</h2>
    <ul>
      <li>
        <strong>The DUT behaves differently under a wideband signal.</strong> A limiter, a compressor, a
        protection circuit or a transformer near saturation answers the whole sweep at once. A stepped
        sine asks it one question at a time.
      </li>
      <li>
        <strong>You want a result with no deconvolution in it.</strong> Deconvolution (dividing a recording
        by the signal that made it) can fold a DUT's distortion back into the record. Each point here is a
        plain single-tone measurement, so that cannot happen.
      </li>
      <li>
        <strong>You need one specific frequency measured properly</strong> rather than a bin near it. Every
        point is a tone placed exactly where you asked.
      </li>
      <li>
        <strong>The DUT needs a wide dynamic range.</strong> One tone puts all its energy in one bin. A
        phono stage, whose curve spans 40 dB, is the usual case.
      </li>
    </ul>
    <p>
      For everything else the chirp is faster and finer. The two store and draw their results with the same
      code. So you can compare them directly, and overlay one on the other. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>.
    </p>

    <h2>What it measures</h2>
    <p>
      At every frequency the generator plays one tone. The analyzer waits for it to settle. It then reads
      the level of the tone on both inputs. From the two levels it works out the gain. From the two phases
      it works out the phase.
    </p>
    <p>Every run starts with a probe. It then measures the points from the lowest frequency up.</p>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of a run: press Run sweep, probe the generator level when the Level mode is output-referred, probe the input range, measure the points from the lowest frequency up, silence the generator, then finish with the curves on screen."
      caption="The whole run."
    />

    <h3>Two ways to reference it</h3>
    <ul>
      <li>
        <strong>Right channel is reference, on:</strong> the right input must carry the signal that goes into
        the DUT. Gain is the left level minus the right level. The result is a true transfer function (how the
        DUT changes a signal), and it has a phase. This is the default.
      </li>
      <li>
        <strong>Right channel is reference, off:</strong> gain is the left level minus the level the
        generator was told to play.
      </li>
    </ul>
    <p>
      The phase depends on the right output too:
    </p>
    <ul>
      <li>Right output on, reference on: the phase is the DUT's own phase response. The control is called <strong>Phase</strong>.</li>
      <li>
        Right output on, reference off: both inputs measure signals of their own. The phase is the difference between
        two paths, not the DUT's phase. The control is called <strong>Phase difference</strong>.
      </li>
      <li>Right output off: there is nothing to compare against, so there is no phase at all.</li>
    </ul>

    <h3>Why the phase is left against right only</h3>
    <p>
      A stepped sine has no trigger. A single input's own phase depends on where in the cycle the record
      happened to start. That is different at every point. Only the <em>difference</em> between two inputs
      captured together means anything. So the app reports the phase of left over right, or none at all.
    </p>
    <p>
      The phase belongs to the <strong>Gain</strong> trace. The Left and Right traces carry no phase. With
      the right output switched off there is nothing to compare against, and the phase controls are not offered.
    </p>

    <h2>Running it</h2>
    <h3>Steps</h3>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>Open <strong>Generator</strong> in the icon rail at the left of the screen. Its panel is titled <strong>Stepped sweep</strong>.</li>
      <li>Set <strong>Start (Hz)</strong>, <strong>End (Hz)</strong> and <strong>Steps per octave</strong>.</li>
      <li>Choose a <strong>Level mode</strong>. Type the <strong>Level</strong>, or the <strong>Power</strong> in the power mode.</li>
      <li>In an output mode, type the <strong>Load (Ω)</strong>.</li>
      <li>Tick <strong>Right channel is reference</strong> if the right input carries the DUT's input signal.</li>
      <li>Read the two badges at the foot of the panel: the number of points and the time. Change the settings if the time is too long.</li>
      <li>Press <strong>Run sweep</strong> in the bar above the chart.</li>
      <li>Press <strong>Autofit</strong> on the chart when the run has finished. <strong>Autofit when measurement done</strong> is off until you tick it in the View menu.</li>
      <li>Save the result with <strong>Save response result</strong>.</li>
    </ol>

    <h3>The buttons</h3>
    <table>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>
            Walks the points once and stops on its own. There is no repeat mode, because nobody wants a run of
            minutes looping.
          </td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Ends the run early, silences the generator and keeps the points measured so far.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>Discards the curves on screen. It is not available while a run is going.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Run sweep</strong> is greyed out while the panel shows a red message. The message says what to
      change. For example, it names a start frequency that is too low.
    </p>

    <h3>How the screen is laid out</h3>
    <p>The screen is the frequency-response screen. The chirp measurement shares it.</p>
    <ul>
      <li>
        The <strong>icon rail</strong> (the strip of icons at the left edge) holds the settings.
        <strong>Generator</strong> and <strong>Stability</strong> are under Setup. <strong>Range</strong> and
        <strong>Display</strong> are under View.
      </li>
      <li>
        Each panel opens over the chart. It closes with <strong>Esc</strong> or a click elsewhere. You can pin it
        beside the chart with its pin.
      </li>
      <li>
        <strong>Run sweep</strong> and <strong>Stop</strong> are in the bar above the chart, right after the
        measurement's name.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Live sweep</strong>,
        <strong>Poles &amp; zeros</strong>, <strong>Transfer function</strong>, <strong>Readouts</strong>,
        <strong>Measurements</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>.
      </li>
      <li>
        <strong>Live sweep</strong> exists on this measurement only. <strong>Poles &amp; zeros</strong> and
        <strong>Transfer function</strong> appear under the four views that fit a model, not under Bode.
      </li>
      <li><strong>History</strong> has one row per stored result. The eye on a row draws that result on the chart.</li>
    </ul>

    <h3>A break in the audio stream</h3>
    <p>
      Every point is checked for audio lost while it was captured. A lost transfer splices the record and
      leaves every figure looking normal. A point that broke is measured again, once. That costs nothing when
      nothing breaks. If the retake breaks too, the point is kept. The amber line under the chart then names
      it. So a curve with a point you should not lean on tells you which one.
    </p>

    <h3>A tone that is not there</h3>
    <p>
      Every point also checks that the tone it played came back on the <strong>left</strong> input. That input
      is the DUT's output. The tone's bin has to stand <strong>10 dB</strong> above the bins beside it.
    </p>
    <ul>
      <li>
        Without this check, an unplugged DUT would draw a smooth, believable curve. It would be the analyzer's own noise floor.
      </li>
      <li>A point with no tone is measured once more. It is not measured again while the tone stays missing.</li>
      <li>
        The point is then kept and named on the amber line. The reading there is the noise floor. Either
        nothing is connected, or the DUT's response is below the floor at that frequency.
      </li>
      <li>
        <strong>This measurement never stops on it.</strong> A high-pass filter swept from inside its stopband reads the floor at its first points. An unplugged DUT does the same.
      </li>
    </ul>

    <h3>The amber line</h3>
    <p>
      The line under the chart appears the moment something is worth saying. It does not wait for the end of
      the run. It is saved with the result. So it is on the CSV's <code># warning:</code> line and in the
      report too. Besides the points above, it says two more things:
    </p>
    <ul>
      <li>
        The output-level probe could not reach the level you asked for. It ran out of passes, or the generator
        was at its ceiling.
      </li>
      <li>The generator clipped at some point of the run.</li>
    </ul>

    <h3>How long it takes</h3>
    <p>The estimate under the settings counts what a point does:</p>
    <ul>
      <li>the <strong>Capture delay</strong> (see <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>) and the audio still queued for the DAC;</li>
      <li>the record that the tone change arms. It is thrown away, because it still holds part of the previous tone;</li>
      <li>the averages;</li>
      <li>the probe at 1 kHz before the first point.</li>
    </ul>
    <p>
      Once two points are measured, the status strip adds the time left, for example "about 2 min left". It comes from how long the points so far have taken.
    </p>
    <ul>
      <li>
        With <strong>Adaptive resolution</strong> on, a point at 20 Hz takes many times as long as one at 20 kHz.
      </li>
      <li>
        So the points are weighed by their own predicted length. They are not counted alike. Otherwise the slow bottom of the band would make the whole run look twice as long as it is.
      </li>
      <li>On the simulator a ten-point run took 19.1 s against an estimate of 18.9 s.</li>
    </ul>
    <p>The status strip shows the phase of the run in words:</p>
    <table>
      <tbody>
        <tr><td>Determining generator level</td><td>The 1 kHz level probe is running. Output modes only.</td></tr>
        <tr><td>Determining input range</td><td>The input-range probe is running.</td></tr>
        <tr><td>Point <em>n</em> of <em>m</em></td><td>The sweep. With more than one average, the line adds the number of averages.</td></tr>
        <tr><td>Finished, Cancelled, Failed</td><td>How the run ended. A failed run shows its reason.</td></tr>
      </tbody>
    </table>
    <p>
      The right end of the strip shows the generator level in use, for example <em>gen −20.00 dBV</em>. It also
      shows the bin width of the first point.
    </p>

    <div class="manual-note">
      <p>
        <strong>Steps per octave times averages per point is the run time.</strong> A 20 Hz to 20 kHz run at 12 steps
        per octave is about 120 points. At four averages each, that is a long time to hold a valve amplifier at
        full drive. Survey with the chirp, then step only the region that matters.
      </p>
    </div>

    <h2>Stepped sweep settings</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Start (Hz) / End (Hz)</td>
          <td>
            <p>The frequency range, stepped upward.</p>
            <ul>
              <li>Anything above 98 % of Nyquist is dropped. The panel warns when that will cut the run short.</li>
              <li>
                Start must be at least <strong>3 bins</strong> up. Below that the tone's own main lobe would reach
                DC, and a level cannot be read. The panel says the lowest figure.
              </li>
              <li>
                At the standard record length that is 4.4 Hz at every sample rate. The longest standard record is
                0.68 s, which gives 1.465 Hz bins.
              </li>
              <li>
                Ask for a lower Start and the run raises the longest record to 2.73 s by itself. The limit then
                falls to 1.1 Hz. An ordinary 20 Hz run is not affected.
              </li>
              <li>
                With <strong>Adaptive resolution</strong> off, the record is fixed. Turn adaptive resolution on to
                reach below 4.4 Hz.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            The point density, from 1 to 48. Every point is its own capture, so this is the biggest cost of the
            measurement. Read the estimate under the settings before you press Run sweep.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>
            How many records are averaged before a point is recorded. More averages lower the noise of every
            reading. They cost time in proportion. The most is 20.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <ul>
              <li><strong>Generator voltage</strong> holds the drive constant.</li>
              <li>
                <strong>DUT output voltage</strong> and <strong>DUT output power</strong> probe at 1 kHz first. They
                solve for the generator level that gives your target at the DUT's output. See
                <em>Setting the level by output</em> below.
              </li>
              <li>A generator level above what your bench can play is refused before the run starts.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level / Power, Unit</td>
          <td>
            The target. Use dBV, V or mV. In the power mode, use watts (W) or milliwatts (mW). Each level mode
            remembers its own figure <em>and</em> its own unit. Switching mode brings back what that mode was last
            set to.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            Shown in the two output modes. It turns watts into a target voltage. It is the same box that the
            power readings on other screens use.
          </td>
        </tr>
        <tr>
          <td>Generator channels: Left, Right</td>
          <td>
            <p>Which outputs play the tone.</p>
            <ul>
              <li>Both inputs are always analysed. The gain is a ratio between them, so the two must come from one capture.</li>
              <li>At least one output must play.</li>
              <li>
                <strong>Right</strong> is locked on while the right input is the reference. The reference has to
                be fed the signal it is compared against.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>
            <p>Loop the right output back to the right input, and compare the two.</p>
            <ul>
              <li>This makes gain a real transfer function, and gives it a phase.</li>
              <li>
                Without it, gain is the left channel's own level shifted by the drive. There is no phase to report at all.
              </li>
              <li>Turning the right output off turns the reference off. Turning the reference on turns the right output on.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            <ul>
              <li>
                It sizes the FFT per point, and picks the sample rate from the top of the range. This
                measurement reads only the tone, with no harmonics. So a 20 kHz run needs 48 kHz instead of
                192 kHz. That is a quarter of the work.
              </li>
              <li>
                It chooses among <strong>your bench's</strong> rates: the ones your analyzer can both capture and
                play. A split bench that reaches 384 kHz sweeps up to 188 kHz. A bench that stops at 192 kHz stops at
                94 kHz.
              </li>
              <li>
                Both halves decide. A QA403 captures at 384 kHz but only plays up to 192 kHz. On its own it keeps the
                lower ceiling, however you set it.
              </li>
              <li>
                Turn it off for a fixed record that you can compare with a THD sweep. That is 192 kHz and 131072
                points where your bench has 192 kHz. Otherwise it is the same 1.465 Hz bin at a rate your bench has.
              </li>
              <li>
                The line under the settings states what will be used. <strong>End (Hz)</strong> warns when it is above
                what the bench can reach.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The <strong>Bandwidth reference</strong> is set at the top of the <strong>Measurements</strong> tab, not in this
      panel. It decides what the ±1 dB and −3 dB corners are measured down from. It has the same control, the same
      default and the same reasoning as the chirp measurement. Change it after the sweep and the corners of the
      points on screen are found again. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>.
    </p>

    <h3>Setting the level by output</h3>
    <p>
      In an output mode, the number you type is what should come <em>out</em> of the DUT. The run first
      finds the generator level that gives it.
    </p>
    <ol>
      <li>It starts at <strong>−40 dBV</strong> and plays a 1 kHz tone. So a DUT of unknown gain never meets the full output while its gain is being found.</li>
      <li>It reads the level that comes back on the left input, the DUT's output. It never reads the reference.</li>
      <li>It raises the generator by the shortfall. It repeats this up to five times, until it is within 0.5 dB.</li>
      <li>The level it settles on is the generator level for every point.</li>
    </ol>
    <p>The run stops with a message in three cases:</p>
    <ul>
      <li>
        <strong>No signal comes back.</strong> A reading under −120 dBV means the path is broken. Nothing is connected, the DUT is off, or the wrong channel is used. The run stops. It does not wind the generator up to its ceiling.
      </li>
      <li>
        <strong>The generator reaches its ceiling and the DUT is still short of 80 % of the target.</strong> Check
        the DUT, or use a lower target.
      </li>
      <li>
        <strong>The target is too low for the DUT's gain.</strong> The generator would have to go below the probe's
        starting level of −40 dBV. Set the level at the DUT's input instead.
      </li>
    </ul>
    <p>
      If the probe ends a little short of the target, or runs out of passes, the amber line says so. The run then
      measures at the level it reached.
    </p>

    <h3>How the input range is chosen</h3>
    <p>
      The analyzer's input has fixed ranges, 6 dB apart. A range that is too sensitive clips. A range that is
      too wide raises the noise floor. This measurement chooses the range itself, in three steps.
    </p>
    <ol>
      <li>
        <strong>Before the first point</strong> it parks on the widest range. It plays a probe tone at 1 kHz at the
        real generator level. It picks the range from the peak that comes back, with 5 dB of headroom. The probe tone
        is kept inside the swept band.
      </li>
      <li>
        <strong>Before every point</strong> it predicts the range from the last measured peak. It corrects for the
        change in generator level.
      </li>
      <li>
        <strong>The range only goes up during a run.</strong> It never goes to a more sensitive range than one
        already used. A range change mid-sweep would write the attenuator's range-to-range error into the curve as a step. A slightly higher noise floor everywhere is the better trade.
      </li>
    </ol>
    <ul>
      <li>
        The analyzer's own ranger can still step the range <em>up</em> if a point clips. That point is then measured
        again on the new range.
      </li>
      <li>
        <strong>Manual means manual.</strong> With Ranging set to Manual in the status bar, the run leaves the input
        range alone.
      </li>
    </ul>

    <ManualDiagram
      :chart="pointFlow"
      label="Flowchart of one point: set the input range, play one tone, throw one whole record away, capture and average, read the tone bin on both inputs, check for lost audio or a missing tone, retake once, then store or flag the point."
      caption="What happens at every frequency of the sweep."
    />

    <h2>What the views show</h2>
    <p>
      The views are the chirp measurement's, since both produce the same curves:
    </p>
    <ul>
      <li>the Bode chart with its level and gain views, and the phase;</li>
      <li>the ±1 dB and −3 dB bandwidth markers, and the <strong>Measurements</strong> tab with the corners and the bandwidth;</li>
      <li>
        with the right channel as reference, the Nyquist and Nichols views. They come with their
        <strong>Stability</strong> panel and the <strong>Poles &amp; zeros</strong> tab.
      </li>
    </ul>
    <p>
      See <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      for what each of these means. The four other views have pages of their own:
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">the Nyquist view</button>,
      <button type="button" class="manual-link" @click="showPage('view-nichols')">the Nichols view</button>,
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">the pole–zero map</button> and
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">the |H(s)| surface</button>.
    </p>
    <p>
      The channel colours are the app's own. The left input is <strong>blue</strong>. The right input is <strong>orange</strong>.
      With the right channel as reference, the right trace is not drawn.
    </p>

    <h3>What is different here</h3>
    <ul>
      <li>
        <strong>No coherence trace.</strong> Coherence says how well records agree bin by bin. A stepped point's
        coherence is 1 by construction. Drawing it would be a flat line that claims a measurement nobody made. The
        checkbox is not offered.
      </li>
      <li>
        <strong>No delay figure in the status strip, and no delay removed.</strong> Nothing is deconvolved, so there is
        no bulk delay to recover. So <strong>Restore removed delay</strong> is not offered. The phase it plots is already
        the physical one.
      </li>
      <li>
        <strong>The delay curves are physical.</strong> With the right channel as reference, the <strong>Delay</strong> trace shows the DUT's own delay. So do the delay rows of the Measurements tab. Nothing is put back.
      </li>
      <li>
        <strong>Group delay is a finite difference.</strong> It is the slope of the phase between the neighbouring
        points. It is right only while the tone spacing keeps each phase step under half a turn. At <em>n</em> steps
        per octave, a DUT with delay τ is readable up to about
        <em>f</em> = 1 / (2 · τ · (2<sup>1/<em>n</em></sup> − 1)).
      </li>
      <li>
        <strong>Example:</strong> a 12 ms digital processor at 4 steps per octave runs out at about 220 Hz. Step
        density is the lever. Use more steps per octave.
      </li>
    </ul>

    <p>
      The <strong>Target curve</strong> works here as on the chirp. Choose RIAA, a de-emphasis or your own time
      constants. The view then reads as a deviation, with a Pass or Fail against a tolerance. This is the screen to
      use it on for a phono stage. One tone at a time has the dynamic range for the 40 dB that the RIAA curve spans.
      See <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>,
      under <em>Reading it against a target curve</em>.
    </p>
    <p>
      <strong>Show data points</strong> is in the chart's <strong>View</strong> menu. Turn it on here. It marks where
      readings were really taken. On a stepped run that is real information, not decoration.
    </p>

    <h3>The Readouts and Measurements tabs</h3>
    <ul>
      <li>
        <strong>Readouts</strong> is the FFT screen's tab of large tiles. See
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>.
        Its tiles read the curve at the chart's cursor, or at the point a click pinned. They also read the peak and the corners.
      </li>
      <li>
        <strong>Measurements</strong> holds the peak, the reference, the two bandwidths with their corners, and the
        delays. Its figures come from the same curve.
      </li>
    </ul>

    <h3>The point previews</h3>
    <p>
      The <strong>Live sweep</strong> tab shows the <strong>spectrum</strong> and the <strong>waveform</strong> of one
      measured point. In these two small charts, left is blue and right is red.
    </p>
    <ul>
      <li>While the sweep runs, they show the point being measured.</li>
      <li>Afterwards, they show the point nearest the pointer as it moves over the chart. Or they show the pinned point.</li>
      <li>
        They are the capture behind a reading. That makes a surprising point answerable. A level that sits low is
        the DUT, a clipped waveform, or hum that wandered into the tone's own bin. The preview says which.
      </li>
      <li>
        Only the stepped sine has these. A chirp excites the whole band at once. There is no "capture at 1 kHz" to show.
      </li>
    </ul>

    <h4>Pin a point</h4>
    <ol>
      <li>
        <strong>Hover the chart.</strong> The previews move to the point nearest the pointer. Take the pointer off the
        chart and they fall back to the last point measured.
      </li>
      <li>
        <strong>Click the chart</strong> to pin a point. A dashed line marks it. The cursor readout says
        <strong>pinned</strong>. Both previews and the readout then stay on that point, however the pointer moves.
      </li>
      <li>Expand a preview now, and study it.</li>
      <li>Click another point to move the pin.</li>
      <li>Click the pinned line again, or the readout's pin, to release it.</li>
    </ol>
    <ul>
      <li>The pin is dropped when you clear the curves and when you leave the measurement.</li>
      <li>It is kept across a re-run. You can watch one frequency before and after a change to the DUT.</li>
      <li>
        For the cursor readout, see <em>Cursor readout</em> on the
        <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button> page.
      </li>
    </ul>

    <h4>Fit all</h4>
    <ul>
      <li>
        <strong>Fit all</strong> is in each preview's header. It holds the axis still, instead of scaling it to the
        point on screen.
      </li>
      <li>
        One window then covers every point of this run and of every history run checked on. That is what makes two
        points comparable by eye.
      </li>
      <li>
        Each checked history run gets its own preview pair underneath. It shows that run's capture at the same
        frequency as the live pair. So you see the two runs' spectra at one tone, side by side.
      </li>
      <li>A result saved before this existed has no captures stored, and draws no pair.</li>
    </ul>

    <h2>Zooming</h2>
    <ul>
      <li>Drag a box to zoom, as on every response chart.</li>
      <li>Double-click, or press <strong>Reset zoom</strong>, to return to the window the Range panel names.</li>
      <li>A click that does not drag pins the cursor instead. See <em>Pin a point</em> above.</li>
    </ul>

    <h2>Examples you can repeat on the simulator</h2>
    <p>
      Every example below uses the built-in simulator, so you can get the same figures. Choose
      <strong>Simulator</strong> as the analyzer, and pick the DUT in the status bar. Noise is on, hum is off, and the
      harmonic stack is on. Those are the simulator's defaults. Add a measurement of the kind <strong>Stepped sine</strong>.
      Leave every setting that is not named at its default. The last digit of a figure can change from run to run,
      because the simulator's noise is random.
    </p>

    <h3>Example 1: a tube amplifier</h3>
    <p>
      In the status bar, set <strong>DUT</strong> to <strong>Tube amp</strong>. Open <strong>Generator</strong> in the
      icon rail and change two settings:
    </p>
    <ul>
      <li><strong>Steps per octave:</strong> 3 (the default is 5).</li>
      <li><strong>Level:</strong> −20 dBV, with <strong>Level mode</strong> on Generator voltage.</li>
    </ul>
    <p>
      The rest stays at the default. That is 20 Hz to 20 kHz, 1 average per point, <strong>Right channel is
      reference</strong> on and <strong>Adaptive resolution</strong> on.
    </p>

    <ManualShot
      shot="stepped-response-panel"
      :width="1600"
      :height="900"
      alt="The Stepped sweep panel open over an empty chart. Start 20, End 20000, Steps per octave 3, Averages per point 1, Level mode Generator voltage, Level minus 20 dBV, Left and Right both on, Right channel is reference on, Adaptive resolution on. The foot of the panel reads Analysis 48 kHz, 32768 to 1024 points, 1.465 to 46.88 Hz per bin, about 30 points and about 32 seconds."
      caption="The settings of example 1. Read the foot of the panel: 30 points and about 32 s."
    />

    <p>What the foot of the panel says:</p>
    <ul>
      <li><strong>48 kHz.</strong> Adaptive resolution picked the lowest rate that holds a 20 kHz tone.</li>
      <li>
        <strong>32768–1024 points.</strong> The record is long at 20 Hz and short at 20 kHz. Each point holds about 64
        cycles of its tone.
      </li>
      <li><strong>1.465–46.88 Hz per bin.</strong> The bin width at the two ends of the sweep.</li>
      <li><strong>≈ 30 points, ≈ 32 s.</strong> The run took 29.6 s.</li>
    </ul>

    <p>
      Press <strong>Run sweep</strong>. When it has finished, press <strong>Autofit</strong>. Then open
      <strong>View</strong> and switch on <strong>Show data points</strong>. Last, press the <strong>Phase</strong> chip
      under the toolbar.
    </p>

    <ManualShot
      shot="stepped-response-bode"
      :width="1354"
      :height="650"
      alt="Bode chart of the tube amplifier measured with the stepped sine. The blue level curve is flat at minus 20 dBV from 100 Hz to 10 kHz, rises to a peak of minus 18.8 dBV near 40 Hz, and lifts to about minus 19 dBV at 20 kHz. Small dots mark the 30 measured points. A dotted violet phase curve falls from a small lead at the bottom of the band to a lag at 20 kHz. Orange and blue dashed markers show the plus or minus 1 dB and minus 3 dB corners, both marked partial."
      caption="Example 1: the tube amplifier at −20 dBV, 30 points."
    />

    <p>How to read it:</p>
    <ul>
      <li>
        <strong>The level is flat at −20.00 dBV from about 100 Hz to 10 kHz.</strong> The simulated DUT has unity gain
        in its passband. So the output equals the −20 dBV that went in.
      </li>
      <li>
        <strong>There is a bump at the bottom.</strong> The peak is −18.83 dBV at 39.55 Hz. That is 1.17 dB over the
        reference, which is −20.00 dB. It is a transformer lift. The top of the band lifts about 1 dB too, at 20 kHz.
      </li>
      <li>
        <strong>The lowest point is 19.04 Hz, not 20 Hz.</strong> Every tone is moved to the nearest coherent bin. At
        that record length the bins are 1.465 Hz apart.
      </li>
      <li>
        <strong>The dots are the measured points.</strong> Between them the chart draws straight lines. Nothing was
        measured there.
      </li>
      <li>
        <strong>The dotted violet curve is the phase</strong>, on the axis at the right in degrees. It leads at the
        bottom of the band and lags at the top. It has no removed delay, so it is the DUT's physical phase.
      </li>
      <li>
        <strong>The corner markers say "partial".</strong> The Measurements tab reads ±1 dB: 53.62 Hz to above 20.0 kHz.
        It reads −3 dB: below 19.04 Hz to above 20.0 kHz. A "&lt;" or "&gt;" means the search stopped at the edge of
        the band. The response never fell out of that window inside the sweep.
      </li>
      <li>
        <strong>The ±1 dB band starts at 53.62 Hz, not at 20 Hz.</strong> The peak at 40 Hz is more than 1 dB over the reference. The reference is the median of 200–2000 Hz. The corners are measured from it.
      </li>
      <li>
        The delay rows read 6.9 µs at the reference. The largest group delay is 6.377 ms at 19.04 Hz. It sits on the
        edge of the band. So the Measurements tab warns that it may be larger below the sweep.
      </li>
    </ul>

    <h3>Example 2: the capture behind one point</h3>
    <p>
      Use the same run. Open the <strong>Live sweep</strong> tab. Click the chart at about 1.5 kHz to pin a point. A dashed
      line marks it. In this picture the cursor readout is set to <strong>Docked</strong> in the View menu. It is a column at
      the right of the chart. The default is <strong>Floating</strong>.
    </p>

    <ManualShot
      shot="stepped-response-live-sweep"
      :width="1354"
      :height="700"
      alt="The lower part of the chart with a pinned point at 1.46 kHz, and below it the Live sweep tab. The Spectrum chart shows one tall peak at 1.46 kHz with a row of smaller harmonic peaks above it and a noise floor near minus 120 dBV. The Oscilloscope chart shows one clean sine cycle of 0.67 ms, peaking at about 0.14 V."
      caption="Example 2: the Live sweep tab for the point at 1.46 kHz. Blue is left, red is right."
    />

    <ul>
      <li>
        <strong>The spectrum shows one tall peak at 1.46 kHz.</strong> It is the tone. The noise floor is around −120 dBV.
      </li>
      <li>
        <strong>The smaller peaks are the simulator's harmonics.</strong> They sit at 2, 3, 4 … times the tone. The
        measurement reads only the tone's bin. The harmonics do not change the level you see on the chart.
      </li>
      <li>
        <strong>The waveform is one clean cycle.</strong> The window is 0.67 ms. The peak is about 0.14 V, which is
        −20 dBV rms (0.1 V rms × √2).
      </li>
      <li>
        <strong>Left and right lie on top of each other.</strong> The right input is the reference, so it carries the same
        tone as the left. That is why the gain is 0 dB here.
      </li>
      <li>
        The cursor tag on the axis reads 1.46 kHz. That is the frequency of the point the previews show.
      </li>
    </ul>
    <p>
      A dip in the curve has three possible causes: the DUT, a clipped waveform, or hum in the tone's own bin. The previews show which.
    </p>

    <h3>Example 3: setting the level by the DUT's output</h3>
    <p>
      This example shows what the probe does. In the status bar, set <strong>DUT</strong> to <strong>Straight wire</strong>.
      Press <strong>⋯</strong> to show all the simulator's boxes. Set <strong>Zout</strong> to <strong>2 Ω + 0.3 mH</strong>
      and <strong>Load</strong> to <strong>4 Ω</strong>. That puts a tube amplifier's output stage in front of a 4 Ω load. Then
      change the panel:
    </p>
    <ul>
      <li><strong>Steps per octave:</strong> 2.</li>
      <li><strong>Level mode:</strong> DUT output voltage.</li>
      <li><strong>Level:</strong> 0 dBV.</li>
      <li><strong>Load (Ω):</strong> the box that appears in this mode. Leave it as it is. A voltage target does not use it.</li>
    </ul>

    <ManualShot
      shot="stepped-response-output-mode"
      :width="1354"
      :height="650"
      alt="Bode chart of a straight wire behind a simulated tube amplifier output stage into 4 ohms. The status strip reads Finished, Point 20 of 20, gen 3.93 dBV. The blue level curve is nearly flat at about 0.4 dBV up to 500 Hz, crosses 0 dBV near 1 kHz, and falls to minus 25 dBV at 20 kHz. Dashed markers show the plus or minus 1 dB corner at 1.73 kHz and the minus 3 dB corner at 3.25 kHz."
      caption="Example 3: the probe set the generator to +3.93 dBV to get 0 dBV at the output."
    />

    <ul>
      <li>
        <strong>The strip reads gen 3.93 dBV.</strong> That is the generator level the probe settled on. The output stage
        and the load divide the signal. So the generator had to be 3.93 dB higher than the target.
      </li>
      <li>
        <strong>The target is the level at 1 kHz.</strong> The probe plays 1 kHz and reads the left input. The curve crosses
        0 dBV close to 1 kHz.
      </li>
      <li>
        <strong>The curve falls at the top of the band.</strong> The coil of the output stage and the 4 Ω load form a
        low-pass filter. The corners read ±1 dB at 1.73 kHz and −3 dB at 3.25 kHz.
      </li>
      <li>
        The run took 19.6 s for 20 points. The probe adds a few seconds before the first point. The panel's estimate
        counted it.
      </li>
      <li>
        The Measurements tab reads a reference level of 0.23 dB. That is the median over 200–2000 Hz, not the level at
        1 kHz. The two names for 0 dBV differ by that small figure.
      </li>
    </ul>

    <h3>Example 4: a lead that is not there</h3>
    <p>
      This example shows the tone check. Set <strong>DUT</strong> to <strong>Straight wire</strong>, and put <strong>Zout</strong> and
      <strong>Load</strong> back to none. In the panel, set <strong>Steps per octave</strong> to 1. Set <strong>Level mode</strong>
      to Generator voltage, with <strong>Level</strong> −20 dBV. Then switch off <strong>Left</strong> under
      <strong>Generator channels</strong>. The left input now has nothing at all to measure.
    </p>

    <ManualShot
      shot="stepped-response-no-tone"
      :width="1354"
      :height="700"
      alt="Above the chart, an amber line reads: No tone was found above the noise floor on the left input at 19 Hz, 42.5 Hz, 92.3 Hz, 202.1 Hz, 427.7 Hz, 925.8 Hz and 4 more, so those readings are the floor rather than the DUT's output. The Bode chart below shows a ragged blue curve between minus 124 and minus 141 dBV."
      caption="Example 4: the tone is missing at all 10 points. The amber line says so."
    />

    <ul>
      <li>
        <strong>The curve is the noise floor, not the DUT.</strong> It wanders between −124 and −141 dBV. A real DUT
        output at −20 dBV would be a smooth line near that level.
      </li>
      <li>
        <strong>The amber line lists the points with no tone</strong>: 19 Hz, 42.5 Hz, 92.3 Hz, 202.1 Hz, 427.7 Hz, 925.8 Hz
        and 4 more. All 10 points failed the check.
      </li>
      <li>
        <strong>The run did not stop.</strong> This measurement never stops on a missing tone. It took 10.4 s.
      </li>
      <li>
        <strong>The bandwidth markers mean nothing here.</strong> They are drawn on a curve of noise. Trust the amber line
        first.
      </li>
      <li>
        Without the check, the same curve would look like a measurement of a DUT with very low gain.
      </li>
    </ul>

    <h3>Example 5: a phono stage against the RIAA curve</h3>
    <p>
      Set <strong>DUT</strong> to <strong>Phono stage (RIAA)</strong>. In the <strong>Generator</strong> panel, set
      <strong>Steps per octave</strong> to 2 and <strong>Level</strong> to −20 dBV. Run the sweep. That is 20 points in 19.1 s.
      Press <strong>Autofit</strong>. Then open <strong>Display</strong> under View. In the <strong>Target curve</strong> section,
      choose <strong>RIAA playback</strong> as the <strong>Target</strong>. The <strong>Deviation</strong> view is on by default.
    </p>

    <ManualShot
      shot="stepped-response-riaa-deviation"
      :width="1354"
      :height="650"
      alt="Chart of the deviation of the simulated phono stage from the RIAA playback curve. The toolbar shows vs RIAA playback, Worst minus 0.34 dB at 13.9 kHz, and Pass plus or minus 0.50 dB. A shaded band marks plus or minus 0.5 dB. The blue deviation curve lies on 0 dB up to about 2 kHz, falls to minus 0.34 dB at 13.9 kHz and returns to 0 at 20 kHz."
      caption="Example 5: the phono stage's deviation from the RIAA playback curve."
    />

    <ul>
      <li>
        <strong>The chart now shows the response minus the target.</strong> The flat line at 0 dB means the stage follows the RIAA curve.
        The curve spans about 40 dB between 20 Hz and 20 kHz.
      </li>
      <li>
        <strong>The shaded band is the tolerance.</strong> It is ±0.50 dB by default. <strong>Pass</strong> means the deviation stays inside it
        between the two frequencies of <strong>Judged from</strong> and <strong>To</strong>. Here that is 20 Hz to 20 kHz.
      </li>
      <li>
        <strong>The worst deviation is −0.34 dB at 13.9 kHz.</strong> At 10 kHz it is −0.24 dB. At 20 Hz, 50 Hz, 100 Hz and 20 kHz it is
        0.00 dB. The target is normalised at 1 kHz.
      </li>
      <li>
        <strong>The small dip is the model's own, not an error of the measurement.</strong> The simulated stage is a sampled copy of the RIAA curve. At 48 kHz it departs from the analog curve a little near the top.
      </li>
      <li>
        The Measurements tab holds the same figures in its <em>Deviation from target</em> block. Its reference reads −18.31 dB. That is the median of 200–2000 Hz. The stage's gain falls steeply with frequency, so the median sits below the level at 1 kHz.
      </li>
    </ul>
    <p>
      The deviation is read on the screen only. The stored response, its corners and the CSV stay as measured. See
      <button type="button" class="manual-link" @click="showPage('sim-phono-riaa')">the phono stage model</button> for the model.
    </p>

    <h2>Importing a simulation</h2>
    <p>
      You can draw a circuit simulation on this chart. It sits next to a measurement, so you can compare the design
      with the real DUT.
    </p>
    <ol>
      <li>
        In LTspice or QSpice, run an AC analysis, for example <code>.ac dec 100 1 1Meg</code>. Use <code>dec</code>,
        not <code>lin</code>. Start above 0 Hz. Run well past the band you will analyse. Use at least 20 points per
        decade, and no more than 65,536 points per sweep.
      </li>
      <li>Give the source <code>AC 1</code>, or save the input node as well, and pick it as the reference.</li>
      <li>Save the output node. Save the input node too, if you want a reference.</li>
      <li>Optionally add <code>.step</code> to vary a component. Each step becomes one result.</li>
      <li>Open <strong>History</strong> and press <strong>Import sim…</strong>. Pick the <code>.raw</code> or <code>.qraw</code> file.</li>
    </ol>
    <p>
      The dialog asks for these:
    </p>
    <ul>
      <li><strong>Output trace:</strong> the node whose response this is.</li>
      <li><strong>Reference trace:</strong> the dialog divides the output by it. Pick the input node.</li>
      <li><strong>Analysed band (Hz):</strong> where the corners are searched for.</li>
      <li><strong>Level offset (dB):</strong> use it if the bench sees the node through a divider or a pad.</li>
      <li><strong>Bandwidth reference</strong> and its band, and a name.</li>
    </ul>
    <p>
      With no reference, the levels are dB relative to 1 V. That is the circuit's gain only if the AC source is
      exactly 1.
    </p>
    <p>
      You get a row in History marked <em>sim</em>. Tick its eye to draw it on the chart. The Nyquist, Nichols, pole–zero
      and |H(s)| views read it too. <strong>Re-analyse</strong> in the row's ⋯ menu changes the band, the bandwidth
      reference, the offset and which trace divides which. See
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button> for the
      full details.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the sweep.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic of one run: a grid of frequencies snapped to coherent bins, a Hann-windowed record and an FFT per point, the tone bin amplitude of each input, the levels in dBV, the gain as left minus right, the phase of left over right unwrapped across the points, the group and phase delay, and the tone-present test."
      caption="The calculation behind the curves."
    />

    <h3>1. The frequency grid</h3>
    <p>
      Let <ManualMath tex="s" /> be the steps per octave and <ManualMath tex="\Omega=\max\!\big(1,\log_2(f_{\mathrm{end}}/f_{\mathrm{start}})\big)" /> the number of octaves.
      The app plans <ManualMath tex="M=\max(2,\lfloor s\,\Omega\rfloor)" /> steps. The frequency of point <ManualMath tex="i" /> is
    </p>
    <ManualMath display tex="f_i=\min\!\Big(f_{\mathrm{start}}\,2^{\,i\,\Omega/M},\ f_{\mathrm{end}}\Big),\qquad i=0,1,\dots,M" />
    <p>
      Points above <ManualMath tex="0.98\,f_s/2" /> are dropped. Each frequency is then snapped to a coherent bin, as in the next section. Frequencies that land on the same
      tone are kept once. At least two distinct points must be left.
    </p>

    <h3>2. Coherent bins, record length and sample rate</h3>
    <p>
      A record of <ManualMath tex="N" /> samples at <ManualMath tex="f_s" /> has bin spacing <ManualMath tex="\Delta f=f_s/N" />. A tone is coherent when it
      sits exactly on bin <ManualMath tex="k" />, with <ManualMath tex="k" /> coprime to <ManualMath tex="N" />:
    </p>
    <ManualMath display tex="f=k\,\frac{f_s}{N},\qquad \gcd(k,N)=1" />
    <p>
      The app takes the nearest such <ManualMath tex="k" /> to the frequency you asked for. It must be coprime because the
      waveform then never repeats a sample value at the same phase inside the record. The tone's energy lands in one bin with no leakage.
    </p>
    <p>
      Under adaptive resolution each point has its own record length. It holds about 64 cycles of the tone, rounded up to a power of two:
    </p>
    <ManualMath display tex="N(f)=\operatorname{clamp}\!\Big(2^{\lceil\log_2(64\,f_s/f)\rceil},\ N_{\min},\ N_{\max}\Big)" />
    <p>
      The floor <ManualMath tex="N_{\min}" /> keeps bins no wider than 46.875 Hz, with an absolute minimum of 1024 points. The ceiling
      <ManualMath tex="N_{\max}" /> is the largest power of two inside 0.6827 s (131072 samples at 192 kHz), and never more than 131072.
      It is a time, so the bin is 1.465 Hz at every rate. This is the app's own choice, and the same ladder the THD sweeps use.
    </p>
    <p>
      The lowest start frequency is three bins up. This measurement needs no harmonics, so it does not need the five bins a THD sweep needs:
    </p>
    <ManualMath display tex="f_{\mathrm{start}}\ \ge\ 3\,\frac{f_s}{N_{\max}}\ \approx\ 4.4\ \mathrm{Hz}" />
    <p>
      If you ask for less, <ManualMath tex="N_{\max}" /> is raised to the longest power of two inside 2.73 s (524288 samples at 192 kHz, and the same duration at the other rates).
      The floor becomes <ManualMath tex="3\times 0.366\ \mathrm{Hz}=1.1\ \mathrm{Hz}" /> at 48 kHz.
    </p>
    <p>
      The sample rate is the lowest rate on your bench's ladder for which <ManualMath tex="0.98\,f_s/2\ge f_{\mathrm{end}}" />. Only the tone must fit. A THD sweep asks for five harmonics.
    </p>

    <h3>3. Reading the tone bin</h3>
    <p>
      The record is multiplied by a Hann window <ManualMath tex="w[n]" /> and transformed:
    </p>
    <ManualMath display tex="X_k=\sum_{n=0}^{N-1}w[n]\,x[n]\,e^{-j2\pi kn/N},\qquad S_1=\sum_n w[n]" />
    <p>
      For a coherent tone of peak amplitude <ManualMath tex="A" />, the energy sits in bin <ManualMath tex="k" /> and <ManualMath tex="|X_k|=A\,S_1/2" />. So one bin gives the whole amplitude, with no
      summing over a skirt:
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\qquad V_{\mathrm{rms}}=\frac{A}{\sqrt 2},\qquad L=20\log_{10}V_{\mathrm{rms}}\ \ [\mathrm{dBV}]" />
    <p>
      This is the same peak-over-√2 convention every dBV in the app uses. The bin read is the bin the grid planned. It is never the peak the analyzer
      happened to find, because a peak search can lock onto mains hum or a DUT's own oscillation, and that error cannot be seen in the result.
    </p>
    <p>
      With <ManualMath tex="n" /> averages, the app averages the power spectra of the records (amplitude squared), then converts the mean to a level. A mean of dB values or of voltages would be biased. Each average starts half a record after the one before. The
      first average is the record that refills the window after the flush. So <ManualMath tex="n" /> averages cost
    </p>
    <ManualMath display tex="1+\frac{n-1}{2}\ \text{records}" />
    <p>
      The pipeline's averager works on power, so it throws the phase away. It cannot average a phase. The phase of a point is taken from the last record only. That is fine, because a coherent tone has a low-variance phase in one record.
    </p>

    <h3>4. Gain and phase</h3>
    <p>
      Both inputs come from the same tick of the pipeline, so bin <ManualMath tex="k" /> means the same instant in both. Write <ManualMath tex="L_L" />, <ManualMath tex="L_R" /> for the two
      levels, and <ManualMath tex="L_{\mathrm{gen}}" /> for the generator level in dBV.
    </p>
    <ManualMath display tex="G=\begin{cases}L_L-L_R & \text{right channel is reference}\\[2pt] L_L-L_{\mathrm{gen}} & \text{otherwise}\end{cases}" />
    <p>
      The phase is the argument of the ratio of the two complex bins, whenever the right output plays:
    </p>
    <ManualMath display tex="\varphi_i=\arg\!\left(\frac{X_L[k]}{X_R[k]}\right)" />
    <p>
      Both channels use the same window, so the window cancels in the ratio. If <ManualMath tex="X_R[k]=0" /> the phase is left at 0. With the right output off there is no phase at all, and the
      app reports none. A single input's own angle would depend on where the untriggered record started, uniformly over a period, and different at every point.
    </p>
    <p>
      The phase is unwrapped across the points. Each step is kept within half a turn of the one before. A DUT that
      adds several turns then reads as one continuous curve, not a sawtooth. Let <ManualMath tex="\varphi'_i" /> be the raw angle. The unwrapped value is
    </p>
    <ManualMath display tex="\varphi_i=\varphi'_i+360^\circ m_i,\qquad m_i\in\mathbb Z\ \text{chosen so that}\ |\varphi_i-\varphi_{i-1}|\le 180^\circ" />
    <p>
      This works only if the tone spacing makes each phase step smaller than half a turn.
    </p>

    <h3>5. Group delay and phase delay</h3>
    <p>
      Both delays are computed on the sweep's own grid, from the unwrapped phase in degrees. Group delay is a central difference. It is one-sided at the two ends.
    </p>
    <ManualMath display tex="\tau_g[i]=-\frac{\varphi_{i+1}-\varphi_{i-1}}{360\,(f_{i+1}-f_{i-1})},\qquad \tau_p[i]=-\frac{\varphi_i}{360\,f_i}" />
    <p>
      The phase delay is not anchored. A stepped run removes no delay, and its unwrapper starts at the first tone. So the phase already carries the DUT's physical turns. Anchoring it at a passband tone would delete a whole turn of real delay from any DUT slower than half a period there.
      This differs from the chirp, whose phase is anchored. See <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>.
    </p>
    <p>
      Each step must stay under half a turn, <ManualMath tex="360\,\tau\,\Delta f\lt 180^\circ" />. With <ManualMath tex="\Delta f=f(2^{1/s}-1)" /> that gives the limit quoted earlier:
    </p>
    <ManualMath display tex="f\ \lt\ \frac{1}{2\,\tau\,(2^{1/s}-1)}" />
    <p>
      For <ManualMath tex="\tau=12\ \mathrm{ms}" /> and <ManualMath tex="s=4" />, <ManualMath tex="2^{1/4}-1=0.1892" />, so <ManualMath tex="f\lt 220\ \mathrm{Hz}" />.
    </p>

    <h3>6. The curves and the corners</h3>
    <p>
      Every point is already a measurement. So nothing is decimated or smoothed. The three curves are Left (<ManualMath tex="L_L" />), Right (<ManualMath tex="L_R" />) and Gain (<ManualMath tex="G" />, with <ManualMath tex="\varphi" />).
      The coherence is written as 1 and not drawn. The ±1 dB and −3 dB corners and the peak are found on the Gain curve exactly as on the chirp. The reference is the median of the reference band by default. That is the app's own convention. The ±1 dB search is two-sided, and the −3 dB search looks only for where the response has fallen below the reference.
    </p>

    <h3>7. The generator level in the output modes</h3>
    <p>
      A power target <ManualMath tex="P" /> into a load <ManualMath tex="R" /> becomes a voltage target first:
    </p>
    <ManualMath display tex="V_{\mathrm{rms}}=\sqrt{P\,R},\qquad L_{\mathrm{target}}=20\log_{10}V_{\mathrm{rms}}" />
    <p>
      The probe starts at <ManualMath tex="L_{\mathrm{gen}}^{(0)}=-40\ \mathrm{dBV}" />. At each pass it reads the left level <ManualMath tex="L_L^{(j)}" /> at 1 kHz and corrects by the error:
    </p>
    <ManualMath display tex="e^{(j)}=L_{\mathrm{target}}-L_L^{(j)},\qquad L_{\mathrm{gen}}^{(j+1)}=\min\!\big(L_{\mathrm{gen}}^{(j)}+e^{(j)},\ L_{\mathrm{ceiling}}\big)" />
    <p>
      It stops when <ManualMath tex="|e|\le 0.5\ \mathrm{dB}" />, after five passes, or at the generator's ceiling. At the ceiling, the run stops with a message if the DUT is short of 80 % of the target. It stops if <ManualMath tex="L_L" /> reads below −120 dBV.
      The 80 % is measured in the target's own quantity: 0.9691 dB for a power and 1.9382 dB for a voltage, because power goes as the square.
    </p>
    <p>
      The gain here is <ManualMath tex="L_L-L_R" /> or <ManualMath tex="L_L-L_{\mathrm{gen}}" />, with <ManualMath tex="L_{\mathrm{gen}}" /> the level that was solved.
    </p>

    <h3>8. The input range</h3>
    <p>
      The ladder is the analyzer's own. For an expected RMS-referenced peak <ManualMath tex="P" /> (in dBV) the selector takes the smallest range <ManualMath tex="R" /> with
    </p>
    <ManualMath display tex="R\ \ge\ P+5\ \mathrm{dB}" />
    <p>
      If nothing fits, it takes the widest range. The per-point prediction adds the change in generator level to the last measured peak <ManualMath tex="P_{\mathrm{last}}" /> at generator level <ManualMath tex="L_{\mathrm{gen,last}}" />:
    </p>
    <ManualMath display tex="\hat P_i=P_{\mathrm{last}}+\big(L_{\mathrm{gen}}-L_{\mathrm{gen,last}}\big),\qquad R_i=\max\!\big(R(\hat P_i),\ R_{i-1}\big)" />
    <p>
      The <ManualMath tex="\max" /> is the ratchet. The peak is the louder of both channels, because one input range serves both. The device's own ranger keeps its step-up trip point 2 dB above the headroom. So a range this selector chose is never already on the boundary.
    </p>

    <h3>9. The tone-present test</h3>
    <p>
      The test runs on the spectrum of the input that carries the tone. That is the left input. Let <ManualMath tex="\ell_k" /> be the level of bin <ManualMath tex="k" /> in dBV, and <ManualMath tex="b" /> the tone's bin. The window's main lobe claims
      <ManualMath tex="h=\lceil 2\,\mathrm{ENBW}\rceil" /> bins each side, where ENBW is the equivalent noise bandwidth in bins. For Hann, ENBW = 1.5, so <ManualMath tex="h=3" />. The floor is the median of the bins around the lobe:
    </p>
    <ManualMath display tex="\hat F=\operatorname{median}\{\ell_k:\ h\lt|k-b|\le h+32,\ k\ge 1\}" />
    <ManualMath display tex="\text{tone present}\iff \ell_b\ \ge\ \hat F+10\ \mathrm{dB}" />
    <p>
      A median is used so that a hum line or a harmonic inside the span cannot lift the floor. The lobe is excluded so the tone is never compared with its own skirt.
      Bin 0 is left out, because on an AC-coupled input it is the front end's own offset. A bin of digital silence is no tone. The test passes where it cannot judge, for example with fewer than eight bins. A check that cannot be made must not stop a run.
    </p>
    <p>
      A run may stop on missing tones only where the judged input is never a filter's output. The stepped response never stops, for the reason in <em>A tone that is not there</em>.
    </p>

    <h3>10. The record that is thrown away, and a retake</h3>
    <p>
      A stimulus change flushes the pipeline and discards the audio already queued for the DAC. That is the play latency, not the round trip through the DUT and the ADC. So some old audio still reaches the front of the next record.
      A level measurement reads an absolute level, so a record that is part old tone and part new one reads the new bin low by the fraction that is old. THD is immune because it is a ratio within one record. This is not.
    </p>
    <p>
      So the record armed by the change is thrown away. Waiting one whole record is the only bound that does not depend on a latency figure the app never measures. The damage is a fixed number of frames, so it scales as
      <ManualMath tex="1/N" />. It was worst with short adaptive records at the top of the band. The cost is one extra record per point. The time estimate counts it.
    </p>
    <p>
      The expected time of one point, in seconds, with record time <ManualMath tex="T=N/f_s" />, capture delay <ManualMath tex="t_d" />, and 0.1 s for the in-flight audio, is
    </p>
    <ManualMath display tex="t_{\mathrm{point}}=T+0.1+t_d+\Big(1+\tfrac{n-1}{2}\Big)T+2\times 0.05" />
    <p>
      The last term is the two analysis ticks (0.05 s each) that a point waits for. The capture timeout of a point is three times this plus 2 s, plus the stream settle. It exists to notice a wedged device.
    </p>
    <p>
      A point is judged on three things. No received chunk or assembled block was dropped while the measured record filled. The capture did not finish on less audio than its own flush asked for: it needs <ManualMath tex="\text{frames delivered}\ge\text{discard}+N" />. And the tone is present. A point that fails any of these is measured once more. A second failure for a missing tone is not repeated.
      A retake replaces the point. It never adds to it.
    </p>
  </div>
</template>
