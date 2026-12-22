<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'

const { showPage } = useManual()

// One point of the sweep, from the tone going out to the point being kept. The two diamonds are the
// "points it could not trust" rule: a bad point is measured once more, then kept and flagged.
const pointFlow = `flowchart TD
  A["Play one tone"] --> B["Wait for the tone to settle"]
  B --> C["Capture and average the records"]
  C --> D["Find the tone and its harmonics"]
  D --> E{"Was the capture clean?"}
  E -->|Yes| F["Store the point"]
  E -->|No| G["Measure the point once more"]
  G --> H{"Clean now?"}
  H -->|Yes| F
  H -->|No| I["Keep the point and flag it"]
  F --> J{"More frequencies?"}
  I --> J
  J -->|Yes| A
  J -->|No| K["Sweep finished"]`

// What the two THD methods divide by.
const methodFlow = `flowchart LR
  subgraph conv ["Conventional"]
    C1["Harmonic n at n times f"] --> C2["Divide by the fundamental at f"]
  end
  subgraph norm ["Frequency normalized"]
    N1["Harmonic n at n times f"] --> N2["Divide by the fundamental at n times f"]
  end
  C2 --> R1["Includes the DUT frequency response"]
  N2 --> R2["Leaves only the distortion"]`

// The arithmetic of one point, in the order the Advanced section derives it.
const maths = `flowchart TD
  A["Record x<br/>Window w<br/>FFT"] --> D["Power density S_xx"]
  D --> E["Find each tone<br/>Sum its skirt<br/>Subtract the noise floor"]
  E --> H["Tone levels V1, V2, V3 ..."]
  H --> I["THD and D2 to D6+"]
  D --> J["Integrate the band, minus the notch"]
  J --> K["THD+N, SNR, SINAD"]`
</script>

<template>
  <div>
    <h1>THD vs frequency</h1>

    <p>
      This measurement plays one tone and steps it across the band. At every step it measures the
      distortion. It then plots distortion against frequency.
    </p>
    <p>
      <strong>THD</strong> (total harmonic distortion) is the distortion that the gear you measure adds. That gear is the DUT (device under test). It adds extra tones. Those extra tones are <strong>harmonics</strong>: tones at exactly 2, 3, 4 … times the frequency you played.
    </p>
    <p>The plot shows where an amplifier misbehaves:</p>
    <ul>
      <li><strong>At the bottom of the band:</strong> output-transformer trouble.</li>
      <li>
        <strong>In the flat middle:</strong> the feedback loop still has gain to spare. Feedback is a circuit that feeds part of the output back to the input, to cut distortion.
      </li>
      <li><strong>At the top:</strong> the loop runs out of gain, so distortion rises.</li>
    </ul>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        a power amplifier
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Tone</td><td>A pure sine wave at one frequency.</td></tr>
        <tr><td>Fundamental</td><td>The tone you play. Its harmonics sit at whole-number multiples of it.</td></tr>
        <tr>
          <td>FFT</td>
          <td>
            A calculation that splits a recording into the frequencies it contains. The result is a
            <strong>spectrum</strong>. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr><td>Bin</td><td>One narrow slot of the spectrum. Its width is the sample rate divided by the FFT size.</td></tr>
        <tr><td>Record</td><td>One captured stretch of signal that is turned into one spectrum.</td></tr>
        <tr><td>Noise floor</td><td>The faint hiss every circuit makes, the analyzer included.</td></tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean square) is the steady voltage that carries the same power.
          </td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. It is the highest frequency the analyzer can capture.</td>
        </tr>
      </tbody>
    </table>

    <h2>What it measures</h2>
    <p>At each frequency the generator plays one tone. The analyzer then waits for the tone to settle. The wait has two parts:</p>
    <ul>
      <li>the audio still in flight to the DAC (digital-to-analog converter, the part that plays the tone);</li>
      <li>
        the <strong>Capture delay</strong> in
        <button type="button" class="manual-link" @click="showPage('settings')">Configuration</button>.
      </li>
    </ul>
    <p>Then the analyzer analyses one capture for the fundamental and its harmonics.</p>

    <ManualDiagram
      :chart="pointFlow"
      label="Flowchart of one sweep point: play a tone, wait, capture, analyse, check the capture, retake once if it was bad, then store or flag the point."
      caption="What happens at every frequency of the sweep."
    />

    <p>Each point stores:</p>
    <ul>
      <li>the total harmonic distortion (<strong>THD</strong>);</li>
      <li>the individual harmonics <strong>D2</strong> through <strong>D5</strong>;</li>
      <li>everything from the sixth harmonic upward, called <strong>D6+</strong>;</li>
      <li>the measured fundamental level;</li>
      <li>the residual measured with the generator off, if you asked for it.</li>
    </ul>
    <p>
      The sweep stores all of this for every point. So you can read the chart again in percent or dB.
      You can also inspect the FFT and the waveform behind any point without running the sweep again.
    </p>

    <h3>Two ways to divide the harmonics</h3>
    <p>
      Each harmonic is divided by a reference level. You choose which with <strong>THD method</strong>
      (see Sweep settings below).
    </p>
    <ul>
      <li>
        <strong>Conventional:</strong> divide every harmonic by the fundamental at the stimulus
        frequency. This is the usual figure.
      </li>
      <li>
        <strong>Frequency normalized:</strong> divide harmonic <em>n</em> by the fundamental that the
        same sweep measured at <em>n</em> times the stimulus frequency. That is where the harmonic
        really sits. The DUT's own frequency response then drops out, and only the distortion
        (the nonlinearity) is left.
      </li>
    </ul>
    <p>A normalized run stores both sets of figures for every point.</p>

    <ManualDiagram
      :chart="methodFlow"
      label="Two paths. Conventional divides harmonic n by the fundamental at f and includes the DUT frequency response. Frequency normalized divides by the fundamental at n times f and leaves only the distortion."
      caption="The two THD methods differ only in what they divide by."
    />

    <h2>How each point is measured</h2>
    <p>
      The same arithmetic produces the THD tiles on the
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      screen and every point of the
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">amplitude sweep</button>.
      Only the axis differs.
    </p>

    <h3>Measuring one tone</h3>
    <p>
      Each point is one averaged record, Hann-windowed. A <strong>Hann window</strong> is a taper. It fades each record in and out, so the FFT of a tone stays tidy. To find the tone, the analyzer does three things:
    </p>
    <ol>
      <li>
        It takes the largest bin above the <strong>Fundamental min search</strong> frequency as the
        fundamental. That frequency is 200 Hz, so that mains hum is never mistaken for the tone.
      </li>
      <li>
        It lowers that floor to half of whatever tone is being played. This happens here and on the FFT screen. A tone below 200 Hz is therefore still found. Without this, a sweep from 20 Hz would fail to find its own tone. That would happen over the whole bottom decade, 20 Hz to 200 Hz.
      </li>
      <li>It looks for each harmonic at a whole-number multiple of the fundamental's bin.</li>
    </ol>
    <p>The fundamental and every harmonic are then measured by exactly the same three steps:</p>
    <ol>
      <li>
        Locate the peak within <strong>±2 bins</strong> of the expected bin. Clock drift can move a
        tone by a bin or two.
      </li>
      <li>
        Add up the power in the <strong>±3 bins</strong> around it. This is the tone's
        <strong>skirt</strong>, the small spread of energy beside the peak.
      </li>
      <li>Subtract the local noise floor from that sum.</li>
    </ol>
    <p>Four details decide whether the number means anything. None of them is arbitrary.</p>
    <ul>
      <li>
        <strong>The skirt is summed as power, not as amplitude.</strong> The power sum is the
        PSD (power spectral density, how power spreads over frequency) sum. A pure tone under a Hann
        window spreads real energy into the neighbouring bins. Only the power sum adds that energy back
        to the true amplitude. An amplitude sum counts the spread twice and reads high.
      </li>
      <li>
        <strong>The floor that is subtracted is a median.</strong> The analyzer takes the median (the
        middle value) of <strong>24 bins on each side</strong> of the tone. It starts those bins after the
        tone's skirt and a <strong>4-bin guard band</strong>. The guard band keeps the window's own main
        lobe and the tone's phase-noise skirt out of the "noise". A median is used so that a nearby spur
        or the next harmonic cannot inflate the floor. The median is then scaled by
        <strong>1 ÷ ln 2</strong>. Noise bins follow a pattern where median = ln 2 × mean. The mean is what has to come off a sum of bins. Without that scaling every harmonic is
        under-subtracted by 1.6 dB. Without any subtraction the result is much worse. The ±3 bins
        across eight harmonics add up 56 bins of noise floor. On the bench, a signal with no harmonics
        at all then reported THD −106 dB.
      </li>
      <li>
        <strong>A peak must stand 6 dB above the floor to be believed.</strong> If it does not, the
        analyzer uses the expected bin instead. The largest of five bins of pure noise averages 2.28 times the
        mean. That is +3.6 dB of selection bias. Unchecked peak-picking would invent a harmonic
        wherever there is none.
      </li>
      <li>
        <strong>A harmonic at or below the floor is reported at one tenth of the floor amplitude.</strong>
        That is 20 dB under the floor. dBV and dBc (decibels against the fundamental) need a finite
        number. A tenth adds only 1 % of one noise bin's power to the THD sum, which is nothing. It also
        puts the reading clearly in "below the floor" territory.
      </li>
    </ul>
    <p>
      The <strong>Harmonic count</strong> in the FFT screen's analysis settings sets how many harmonics
      are counted. The default is twelve. A sweep counts them up to <strong>Nyquist</strong>. It does
      not stop at the 20 kHz measurement band that the FFT screen uses. If it stopped at 20 kHz, every
      harmonic of a point above about 7 kHz would be out of band. THD would then read 0 across the whole
      top of the sweep.
    </p>

    <h3>What each trace means</h3>
    <p>
      Every figure on the chart is a voltage ratio against the fundamental of the same capture.
      <em>V1</em> is the fundamental. <em>Vn</em> is the <em>n</em>th harmonic.
    </p>
    <table>
      <tbody>
        <tr>
          <td>THD</td>
          <td><code>√(V2² + V3² + … + VN²) ÷ V1</code>. Every counted harmonic, added as power.</td>
        </tr>
        <tr>
          <td>D2 … D5</td>
          <td><code>Vn ÷ V1</code>. One harmonic each, so you can read them one by one.</td>
        </tr>
        <tr>
          <td>D6+</td>
          <td>
            <code>√(V6² + V7² + …) ÷ V1</code>. Everything from the sixth harmonic up, rolled into one
            trace. The chart then does not carry eleven near-identical lines "down in the grass".
          </td>
        </tr>
        <tr>
          <td>THD+N</td>
          <td>
            <p>
              Distortion <em>and</em> noise together. It is everything in the measurement
              <strong>Bandwidth</strong> except the fundamental itself, divided by the fundamental. Set
              the Bandwidth in the Sweep panel.
            </p>
            <ul>
              <li>It sits above THD by however much noise the DUT has.</li>
              <li>The two converge as the distortion rises. That is the whole reading.</li>
              <li>It is the figure a specification usually means by "THD".</li>
              <li>
                <strong>It steps down near the top of the sweep. That is the band, not the DUT.</strong>
                See <strong>Bandwidth</strong> below.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>SNR</td>
          <td>
            <p>
              The fundamental over the noise in that same band, with the distortion taken out.
            </p>
            <ul>
              <li>
                <strong>It is drawn as the noise it measures, not as the ratio.</strong> This axis counts
                downward from the fundamental. A 95 dB SNR is therefore plotted at −95 dB (0.0018 %).
                There it can be compared with THD, THD+N and the noise floor.
              </li>
              <li>Drawing it upward would need a second axis for one trace.</li>
              <li>
                A report's metrics table prints it the usual way up, counting upward in dB. So does the <code>snr_db</code> column of an exported CSV. So does the <strong>SINAD</strong> unit below.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      THD adds the harmonics as power, rather than taking "the largest of them". That is what makes the
      buckets add back up to the total: <code>THD² = D2² + D3² + D4² + D5² + D6+²</code>.
    </p>

    <h3>THD+N and SNR in more detail</h3>
    <p>Every point also measures <strong>THD+N</strong> and <strong>SNR</strong>.</p>
    <ul>
      <li>
        <strong>THD+N</strong> is everything in the measurement band except the fundamental's notch,
        divided by V1. The <strong>notch</strong> is a gap cut out of the sum. Here it runs half an
        octave either side of the fundamental, from 0.71·f to 1.41·f. That is always clear of the
        second harmonic at every FFT size.
      </li>
      <li>
        <strong>SNR</strong> is the same integral with each harmonic's own ±3 bins taken out as well.
        Distortion is then not counted as noise.
      </li>
      <li>
        Turn both traces on under <strong>Graph data</strong>. Both are in the readings table. Both are
        columns of the CSV.
      </li>
      <li>
        <strong>SINAD</strong> is THD+N turned over: <code>−20·log10(THD+N)</code>. It is signal over noise
        and distortion in dB, counting upward. 0.1&nbsp;% THD+N is 60&nbsp;dB.
      </li>
      <li>
        SINAD is not measured separately and nothing extra is stored. Every reading of it is worked out
        from the THD+N of the same point.
      </li>
      <li>
        SINAD has its own column in the readings table and in a report's table. It has a
        <code>sinad_db</code> column in the CSV. It has its own axis under <strong>Units</strong>.
      </li>
    </ul>

    <h3>Percent and dB</h3>
    <p>
      <strong>Percent</strong> is the ratio × 100. It is the distortion as a fraction of what the DUT put
      out.
    </p>
    <p>
      <strong>dB</strong> is the same ratio in decibels: <code>20·log₁₀(ratio)</code>, which is
      <code>20·log₁₀(percent ÷ 100)</code>. The plotted value also adds <em>the DUT's gain at that
      point</em>. See <strong>Units</strong> under Display panel below for why the gain is added. The
      ratio alone runs like this:
    </p>
    <table>
      <tbody>
        <tr><td>1 %</td><td>−40 dB</td></tr>
        <tr><td>0.1 %</td><td>−60 dB</td></tr>
        <tr><td>0.01 %</td><td>−80 dB</td></tr>
        <tr><td>0.001 %</td><td>−100 dB</td></tr>
      </tbody>
    </table>
    <p>
      Take an amplifier with 26 dB of gain. Those same four readings are drawn at −14, −34, −54 and −74 dB. To turn a figure on the dB axis back into percent, use:
    </p>
    <p><code>percent = 100 × 10^((dB − Magnitude) ÷ 20)</code></p>
    <p>Magnitude is that point's own value on the Magn trace.</p>

    <h3>Frequency-normalized</h3>
    <p>
      Under <strong>Frequency normalized</strong>, each harmonic is divided by a different fundamental. It is the fundamental that the same sweep measured <em>at that harmonic's own frequency</em>. The usual method divides by the fundamental at the stimulus frequency.
    </p>
    <p><code>nTHD(f) = √( Σ A<sub>n</sub>(f)² ÷ A₁(n·f)² )</code></p>
    <p>
      The DUT's linear response drops out. A roll-off, a resonance or a reflection no longer counts.
      What is left is the nonlinearity.
    </p>
    <ul>
      <li>
        <strong>Why it matters:</strong> a conventional THD divides everything by A₁(f). On a device with a 6 dB/octave slope, that reads the second harmonic 6 dB wrong. It reads the third 9.5 dB wrong. Neither error has anything to do with distortion.
      </li>
      <li>
        <strong>Where the reference comes from:</strong> the sweep's own fundamental trace. It is
        interpolated (read between the measured points) linearly in dB over log frequency. A first-order
        roll-off draws exactly that straight line on a Bode plot. So a 6 dB/octave slope reads exactly right between grid points. A resonance is at worst cut across by a chord.
      </li>
      <li>
        <strong>The sweep carries on past the frequency you asked for.</strong> It goes to five times the
        End frequency or 98 % of Nyquist, whichever comes first. Without those extra points, the top of
        the band has nothing to divide by.
      </li>
      <li>
        <strong>An order is left out when its reference is missing.</strong> If <em>n</em>·<em>f</em> still falls outside the measured span, that order is left out of the sum. It is drawn as a gap. It is not guessed.
      </li>
      <li>
        <strong>The total is withheld when the second harmonic has no reference.</strong> A "THD" made of
        whichever harmonics happened to be available is not a figure.
      </li>
      <li>Both sets are stored, so a normalized run can still be read the conventional way.</li>
    </ul>

    <h3>The noise floor trace</h3>
    <p>
      Tick <strong>Measure noise floor first</strong>. The analyzer then captures with the generator off,
      once for each pair of input and output range the sweep uses. That is usually one pair, before the sweep begins.
    </p>
    <ul>
      <li>
        The trace is the <em>mean per-bin amplitude</em> across the measurement band. It is drawn as a
        percentage of each point's own fundamental.
      </li>
      <li>
        It is a per-bin figure. So that capture always uses the largest FFT that the sweep's sample rate
        allows, whatever size the points themselves use. A per-bin level falls as the bin narrows.
      </li>
      <li>
        Under adaptive resolution, a floor taken at each point's own size would climb 16.8 dB. The climb would run from 20 Hz to 20 kHz, in 3.4 dB steps. The real noise stays perfectly constant. On a DUT whose distortion sits near the residual, that false slope would cross the distortion traces. It would do so part-way up the sweep.
      </li>
    </ul>

    <h2>Running it</h2>
    <h3>Steps</h3>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>Open <strong>Sweep</strong> in the icon rail on the left of the screen.</li>
      <li>Set <strong>Start (Hz)</strong>, <strong>End (Hz)</strong> and <strong>Steps per octave</strong>.</li>
      <li>Choose a <strong>Level mode</strong>. Type the <strong>Level</strong>, or the <strong>Power</strong> in an output-power mode.</li>
      <li>If you use a power target, type the <strong>Load (Ω)</strong>.</li>
      <li>Under <strong>Analyse</strong>, switch on <strong>L</strong>, <strong>R</strong> or both.</li>
      <li>
        In an output-referred level mode, set <strong>Ranging</strong> to Auto in the status bar. The sweep
        will not start while Ranging is Manual.
      </li>
      <li>Press <strong>Run sweep</strong> in the bar above the chart.</li>
      <li>Watch the progress. Press <strong>Cancel</strong> if you want to stop early.</li>
      <li>Read the chart. Click it to pin a point. See <em>Reading the screen</em> below.</li>
      <li>Save the result. A cancelled sweep can be saved too.</li>
    </ol>

    <h3>The buttons</h3>
    <table>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>Walks the points once and stops on its own.</td>
        </tr>
        <tr>
          <td>Cancel</td>
          <td>Stops the sweep early and keeps whatever was measured.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Discards the points on screen. It is disabled while a sweep runs, so that a stray click cannot
            throw away a two-minute measurement.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>How the screen is laid out</h3>
    <p>The screen is laid out like the FFT screen's.</p>
    <ul>
      <li>
        The <strong>icon rail</strong> (the strip of icons at the left edge) holds the settings.
        <strong>Sweep</strong> is the settings panel. <strong>Level</strong>, <strong>Freq.</strong> and
        <strong>Display</strong> sit under View. They hold the two axis windows and the display switches.
      </li>
      <li>
        Each panel opens over the chart. It closes with <strong>Esc</strong> or a click elsewhere. You
        can also pin it beside the chart with its pin.
      </li>
      <li>
        <strong>Run sweep</strong> and <strong>Cancel</strong> are in the bar above the chart, right after
        the measurement's name.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Live sweep</strong>,
        <strong>Readouts</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>.
      </li>
      <li>
        <strong>History</strong> has one row per stored result. The eye on a row draws that result on the
        chart.
      </li>
    </ul>

    <h3>The Readouts tab</h3>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles. See the FFT analysis page.
    </p>
    <ul>
      <li>While the sweep runs, the tiles read the record being measured, point by point.</li>
      <li>
        Once the sweep has stopped, the tiles follow the chart's cursor. That is the point under the
        pointer, or the one a click pinned. A line above the tiles says which point it is.
      </li>
      <li>
        A stored point holds fewer readings than a live record. Its level is its tone's. It is marked
        <em>the fundamental</em>, or <em>the tone pair</em> on the IMD sweep.
      </li>
      <li>
        A reading that a stored point does not hold at all reads <em>n/a</em>, with the reason on its
        tooltip. The peak and the noise density are two examples.
      </li>
      <li>
        The tab opens on THD %, THD+N %, the frequency and the level on the two THD sweeps. On the IMD sweep
        it opens on IMD %, the level and the gain. A tone pair has no single fundamental for THD+N or
        SINAD to be read against.
      </li>
      <li>
        Each tile has a sparkline (a tiny line chart) of the reading across the sweep's points. A ring marks
        the point being read.
      </li>
      <li>Each sweep keeps its own tiles on this bench.</li>
      <li>Like any drawer tab, it can be dragged above or below the chart, or into a window of its own.</li>
    </ul>

    <h3>The three rows above the chart</h3>
    <table>
      <tbody>
        <tr>
          <td>Top row</td>
          <td>The run. It shows the state, the point being measured, a progress bar and how long is left.</td>
        </tr>
        <tr>
          <td>Second row</td>
          <td>
            <ul>
              <li><strong>THD</strong>, <strong>THD+N</strong> and <strong>SINAD</strong> at the selected point.</li>
              <li>The <strong>%</strong> / <strong>dB</strong> / <strong>SINAD</strong> switch.</li>
              <li><strong>Autofit</strong> and <strong>Set axis</strong>.</li>
              <li>The zoom buttons.</li>
              <li><strong>View</strong>, with thick lines, data points and Autofit when measurement done.</li>
              <li>Full screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Third row</td>
          <td>
            After <strong>Show</strong> come <strong>L</strong> and <strong>R</strong>. Then come a chip per trace, in its line colour, and a chip per stored result, in its dash.
            Each chip starts with a sample of its line, which changes its colour or style. See <em>Line colours</em> below.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      These rows are shortcuts to the same settings as the Display panel. The two always agree.
    </p>

    <h3>How long is left</h3>
    <ul>
      <li>
        After two points have been measured, the status bar adds how long is left, for example "about 2 min
        left".
      </li>
      <li>
        It is worked out from how long the points so far have actually taken. So it already includes the
        DUT's settling and this PC's speed.
      </li>
      <li>
        It is rounded on purpose. It rounds to the minute above two minutes, and to ten seconds below that. At the end it says "a few seconds".
      </li>
      <li>
        The estimate under the settings is the same figure, worked out before the run. It counts the points,
        the noise floor and, in an output-referred mode, the level search at 1 kHz.
      </li>
      <li>On the simulator, the two agreed to within a second and a half.</li>
    </ul>

    <h2>Several levels in one run</h2>
    <p>
      Type more levels into <strong>Further levels</strong>. For example, type <code>1, 5</code> after a first
      level of 0.1 W. The run then sweeps the band once per level, in the order typed. Each pass uses its own
      level.
    </p>
    <ul>
      <li>
        Every pass is saved as a result of its own, the moment it finishes. It is named after its level:
        <strong>1 W</strong>, <strong>2.83 V out</strong> or <strong>−12.5 dBV generator</strong>.
      </li>
      <li>
        Every pass is checked on the chart. The finished run reads as one curve per level. The last pass is
        also the live sweep on screen.
      </li>
      <li>You can run up to four levels in all. That is as many curves as the chart draws at once.</li>
      <li>
        The status bar says which pass is running, for example "Level 2 of 3 (1 W)". The time left covers the
        passes still to come.
      </li>
      <li>
        <strong>Cancel</strong> keeps every pass that finished. The pass it interrupted stays on screen, and
        you can still save it by hand.
      </li>
      <li>
        The list is refused before anything is played if any of its levels would be refused. A pass that
        fails ends the list there.
      </li>
    </ul>

    <h2>Points it could not trust</h2>
    <p>After every point, the sweep checks how the point was captured. It checks four things:</p>
    <ol>
      <li>No audio was lost while the record filled.</li>
      <li>The record can only hold the tone just played.</li>
      <li>The fundamental it found is that tone.</li>
      <li>The tone held steady for the whole record.</li>
    </ol>
    <p>
      The fourth check catches a dropout that no counter sees. A sound card can play a millisecond of
      silence in place of the tone and then carry on as if nothing happened. One such dropout reads THD
      ten to twenty times too high, on both inputs at once. The check follows the tone's level through
      the record. A dip of more than a fifth counts as a dropout. It needs a dropout of about one
      period of the tone to see it, so at low frequencies it only catches the longer ones.
    </p>
    <p>
      <strong>A point that fails is measured again, once.</strong> This costs nothing on an ordinary run. If it
      fails again, the sweep keeps the point and <strong>flags</strong> it:
    </p>
    <ul>
      <li>an amber ring on the chart;</li>
      <li>a star beside the channel in the readings, with the reason underneath;</li>
      <li>a <code>suspect</code> column in the CSV;</li>
      <li>a footnote in a report.</li>
    </ul>
    <p>
      The flagged point's figures are what was measured. The flag says not to lean on them.
    </p>
    <ul>
      <li>A point with no reading at all is not drawn. The line under the chart says how many there were.</li>
      <li>A channel with nothing connected costs one retake for the whole sweep, not one per point.</li>
      <li>A DUT whose level moves within every record costs one retake for the whole sweep too.</li>
      <li>A single flagged point does not trip the stop threshold. Two in a row do.</li>
    </ul>

    <h2>Sweep settings</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Start / End (Hz)</td>
          <td>
            <p>The frequency range. The sweep steps upward from Start.</p>
            <ul>
              <li>Anything above 98 % of Nyquist is dropped. The panel warns when that will cut the sweep short.</li>
              <li>
                Start will not go below <strong>7.3 Hz</strong>. The analysis sums ±3 bins around each
                harmonic. A fundamental fewer than five bins up overlaps its own second harmonic, and THD
                reads near 100 %.
              </li>
              <li>
                Five bins of the longest record this app takes is 7.32 Hz. That record is 131 072 points at
                192 kHz, or 32 768 at 48 kHz. Both last 0.68 s and both have 1.465 Hz per bin. No sample rate
                makes the limit lower.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            The point density. The points are spaced logarithmically. Five is a good survey. More steps resolve
            a narrow feature but cost proportionally more time. The estimate underneath updates as you type.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <ul>
              <li>
                <strong>Generator voltage</strong> holds the drive constant. It is the simplest. Use it to
                characterise the analyzer itself, or a DUT of known gain.
              </li>
              <li>
                <strong>DUT output voltage</strong> and <strong>DUT output power</strong> are
                output-referred. The analyzer probes at 1 kHz first and works out the gain. It then sets the
                generator so that the DUT delivers what you asked for. This is what makes "THD at 1 W into
                8 Ω" possible at all.
              </li>
              <li>
                <strong>The probe starts at −40 dBV and corrects upward from there.</strong> A DUT of
                unknown gain is therefore never hit with the full output while its gain is being found.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level / Power and Unit</td>
          <td>
            The target itself. Use dBV, V or mV. In output-power mode, use watts or milliwatts. Each level mode
            keeps its own figure <em>and</em> its own unit. Switching mode brings back what that mode was last
            set to. It does not read the previous mode's number in the new unit.
          </td>
        </tr>
        <tr>
          <td>Further levels</td>
          <td>
            <ul>
              <li>
                More levels to run after the first, in the same mode and unit. Separate them with commas or
                spaces. See <em>Several levels in one run</em> above.
              </li>
              <li>Empty means an ordinary single sweep.</li>
              <li>You can add up to three. A level already in the list counts once.</li>
              <li>
                Changing the level mode or the unit clears the list. The numbers would no longer mean what you
                typed.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            The amplifier's load. It turns watts into a target voltage and reports power per point. Every other
            screen's power figures share it.
          </td>
        </tr>
        <tr>
          <td>Analyse: L, R</td>
          <td>Which inputs are analysed at each point.</td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>
            How many records are averaged before a point is recorded. More averages lower each reading's own
            noise floor. They cost time in proportion.
          </td>
        </tr>
        <tr>
          <td>THD method</td>
          <td>
            <ul>
              <li>
                <strong>Conventional</strong> is the textbook figure: harmonic over fundamental, both at the
                stimulus frequency. It folds the DUT's frequency response into the distortion. A 6 dB/octave
                roll-off reads the second harmonic 6 dB wrong and the third 9.5 dB wrong. A resonance shows up
                as a bump in every distortion trace.
              </li>
              <li>
                <strong>Frequency normalized</strong> (Temme, Listen Inc.) divides harmonic <em>n</em> by the
                fundamental that this sweep measured at <em>n</em>·f. That cancels the response and leaves the
                nonlinearity.
              </li>
              <li>
                To have those fundamentals, the sweep keeps stepping past End. It goes to five times End, or to
                just under Nyquist, whichever comes first. The line under the settings says how far.
              </li>
              <li>The extra points are drawn like any other. The Magnitude trace shows the response up there.</li>
              <li>
                Their own distortion figures stay blank. Nothing above them was measured to reference against.
              </li>
            </ul>
            <div class="manual-warning">
              <p>
                <strong>Warning: the extra points are real tones at the sweep level, above the band you asked
                about.</strong> <strong>A 20 kHz sweep at 192 kHz drives the DUT to 94 kHz.</strong>
                <strong>This matters in the output-power modes, into a tweeter or a transformer-coupled
                stage.</strong>
              </p>
            </div>
          </td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            <ul>
              <li>
                It sizes the FFT per point, instead of holding one size for the whole sweep. It also picks the
                sample rate from the top of the range.
              </li>
              <li>
                A fixed size has to suit the lowest point. It is then paid at every point above it, where the
                record is far longer than the measurement needs. So this mostly speeds up the top of a sweep.
              </li>
              <li>
                Turn it off for a fixed 192 kHz / 131072-point reference. It is slower, but the resolution and
                the noise floor are identical at every frequency.
              </li>
              <li>The line underneath always states what will actually be used.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Measure noise floor first</td>
          <td>
            Captures one generator-off record for each pair of input and output range the sweep uses. The chart can then draw the
            residual that the distortion traces sit above. Without it, a trace that dives into the floor looks
            like a region of genuinely low distortion.
          </td>
        </tr>
        <tr>
          <td>Bandwidth</td>
          <td>
            <p>
              The band that this sweep's noise figures are read over. It covers the <strong>noise floor</strong>,
              <strong>THD+N</strong> and <strong>SNR</strong> traces, and nothing else. Choose <strong>20 Hz &ndash; 20 kHz</strong>, <strong>20 Hz &ndash; 80 kHz</strong> or <strong>Custom</strong>. Custom shows two boxes for the edges.
            </p>
            <ul>
              <li>
                It does <em>not</em> bound the harmonics, unlike the same control on the FFT screen. A sweep measures the harmonics up to Nyquist. Bounded at 20 kHz, every harmonic of a point above about 7 kHz would be out of band. THD would then read exactly zero from there up.
              </li>
              <li>
                So THD, D2&ndash;D5 and D6+ do not move when you widen the band. The three band figures do.
              </li>
              <li>
                <strong>This is why THD+N falls off a cliff near the top of a sweep on the 20 kHz band.</strong>
                A harmonic stops counting toward it the moment it leaves the band. The second harmonic is gone
                above 10 kHz and the third above 6.7 kHz. From there THD+N runs on noise alone. It then sits below
                THD, which is impossible for a figure that contains THD. That is the clearest sign that the two
                are read over different spans.
              </li>
              <li>
                <strong>Measured example.</strong> A QA403 into a push-pull amplifier at 1 W, on a sweep whose
                distortion is mostly third harmonic: THD 0.046&nbsp;% and THD+N 0.047&nbsp;% agree up to
                5.95&nbsp;kHz. THD+N then drops to 0.020&nbsp;% at 6.70&nbsp;kHz and to 0.015&nbsp;% at
                10.9&nbsp;kHz. That is exactly that point's noise floor.
              </li>
              <li>
                The same sweep on <strong>20 Hz &ndash; 80 kHz</strong> has no step at all. THD+N stays above THD
                the whole way (0.057&nbsp;% to 0.081&nbsp;%). The price is 7&nbsp;dB of SNR, because the band now
                holds four times the noise.
              </li>
              <li>
                Widen the band when you care about THD+N above a few kHz. Leave it at 20&nbsp;kHz when you want
                the figure a specification quotes.
              </li>
              <li>
                The lower edge is held clear of DC. A window spreads the input's DC offset over its own main lobe. A band therefore cannot start closer than a few bins from 0 Hz.
              </li>
              <li>
                That costs nothing at a long record. 20 Hz is bin 14 of a 131072-point FFT. An adaptive
                sweep's short records at the top have 23 or 47 Hz bins. There the band really starts at about 120
                or 235 Hz, whatever you ask for.
              </li>
              <li>
                It is this sweep's own setting. It is saved and restored with the measurement. Before 2026-10-14,
                a sweep used whatever band the FFT screen had been left on. No stored result could say which.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Reading the screen</h2>

    <h3>The chart</h3>
    <ul>
      <li>
        It shows distortion against frequency. Both axes are logarithmic in percent mode.
      </li>
      <li>
        Each trace has a colour of its own: THD black, D2 blue, D3 orange, D4 green, D5 red, D6+ purple, Noise teal.
        The right channel is the same colour as the left, but paler and thinner.
      </li>
      <li>Each overlaid history run gets its own dash pattern.</li>
      <li>
        The legend under the chart draws the real line style of every entry. You can always trace a curve
        back to its run.
      </li>
      <li>
        A frequency-normalized run's traces are labelled <strong>nTHD</strong>, <strong>nD2</strong> and so on. Overlaid on a conventional run, the two read as different measurements.
      </li>
      <li>Magnitude and Noise are the same number under either method. They keep their names.</li>
    </ul>
    <p>
      During a normalized sweep, the normalized traces fill in about an octave <em>behind</em> the point being
      measured. A point's nD2 needs the fundamental at twice its frequency, and the sweep has not reached
      that yet. This is not a stall. The conventional figures for the same point are already there. The point
      is updated in place as its references arrive.
    </p>

    <h3>Line colours</h3>
    <p>
      Each chip on the legend row starts with a small sample of its line. Click a sample to change the line.
    </p>
    <ul>
      <li>
        A trace's sample changes its <strong>colour</strong> and the <strong>style</strong> of the curve you are
        reading: the live sweep, or the first stored result when nothing is measured live. Both channels and every
        stored run of that trace take the colour, so the same trace keeps one colour then and now.
      </li>
      <li>
        A stored result's sample changes its <strong>dash</strong> only. Its traces keep their own colours, which is
        what lets you compare the same trace between runs.
      </li>
      <li>
        The change is saved with this measurement only. <strong>Reset</strong> puts the line back to the bench's
        own, which is set in Configuration &#9656; <strong>Chart lines</strong>.
      </li>
      <li>The Display panel's swatches, History, reports and screenshots use the same colours.</li>
    </ul>

    <h3>The readings table</h3>
    <p>
      It is in the drawer's <strong>Live sweep</strong> tab. It shows the full set of readings at the
      frequency nearest the cursor.
    </p>
    <ul>
      <li>There is one block per run and one row per channel.</li>
      <li>The columns line up across every block. A live sweep and a stored one can be read against each other.</li>
      <li>
        <strong>Generator</strong> is the level the point was actually played at, in volts and in dBV.
      </li>
      <li>
        Under <strong>Generator voltage</strong> level mode, that is simply the Level field.
      </li>
      <li>
        Under the two output-referred modes, the analyzer solved for it from the 1 kHz probe. This column and
        the <code>gen</code> figure on the status line above the chart are the only places that state it.
      </li>
      <li>
        It is on every point. A stored result read back months later still says how hard the DUT was driven.
      </li>
      <li>
        The column is left out on the amplitude screen's <strong>Input voltage</strong> axis. There the sweep
        axis already is the generator level.
      </li>
    </ul>

    <h3>The point previews</h3>
    <p>
      Beside the readings table sit the spectrum and the waveform of the point currently selected. That is
      the point being measured while the sweep runs, or the one nearest the cursor once it has finished.
    </p>
    <p>
      This makes a suspicious point answerable. A spike in the trace is real distortion, a clipped waveform, or hum. The hum may have wandered into the harmonic being counted. The preview says which. Each checked
      history run gets its own preview pair below.
    </p>
    <h4>Pin a point</h4>
    <ol>
      <li>Click the chart. A dashed grey line marks the point. A <strong>Pinned</strong> badge appears beside the chart's title.</li>
      <li>
        Move the pointer away. The readings table and both previews stay on that point. You can now expand a
        preview and study it, instead of watching it jump back to the last point measured.
      </li>
      <li>Click another point to move the pin.</li>
      <li>Click the pinned line again, or the badge, to release it. The readings then follow the cursor again.</li>
    </ol>
    <ul>
      <li>
        The pin is dropped when you clear the sweep or leave the measurement. On the amplitude screen it is also dropped when you change the x axis.
      </li>
      <li>
        The pin is deliberately kept across a re-run. You can watch the same point before and after a change to
        the DUT.
      </li>
    </ul>

    <h4>Fit all</h4>
    <ul>
      <li>
        <strong>Fit all</strong> is in the spectrum preview's header. It fixes the preview's level axis, instead
        of scaling it to the point on screen.
      </li>
      <li>
        The window then covers every point of every sweep the chart is drawing. That is the live run and each
        checked history run. It has a grid line every 20 dB, and both ends sit on a line.
      </li>
      <li>
        This makes two points comparable. An axis that re-scales as the cursor moves hides real change. A harmonic that grew by 10 dB is drawn exactly like one that did not.
      </li>
      <li>
        All the spectrum previews on screen share the button. A run and its comparisons are read against one
        scale. Off, each preview scales to its own point.
      </li>
      <li>
        The oscilloscope preview has its own <strong>Fit all</strong>. It does the same to its volts axis. The
        window is one range, symmetric about zero, that covers every waveform the chart's points hold. Its grid
        sits at a round number of volts.
      </li>
      <li>
        Fixed, a point measured at a tenth of the drive is drawn a tenth the height. It does not fill the chart
        like every other point.
      </li>
      <li>
        The two toggles are separate, because a spectrum and a waveform are read for different things. Both are
        saved with the measurement. A screen set up for comparing comes back that way.
      </li>
      <li>
        Both start <em>on</em> for a newly created measurement. Comparing one point with the next, or a run with
        a history overlay, is what the previews are for. An axis that rescales under each of them makes every
        one of those comparisons wrong-footed.
      </li>
    </ul>

    <h2>Display panel</h2>
    <table>
      <tbody>
        <tr>
          <td>Units</td>
          <td>
            <p>
              <strong>%</strong> or <strong>dB</strong>. The two answer different questions.
            </p>
            <ul>
              <li>
                <strong>Percent</strong> is the distortion as a fraction of the DUT's <em>output</em>. It is on a
                log axis that spans several decades.
              </li>
              <li>
                <strong>dB</strong> is linear and <em>gain-compensated</em>. Each figure is converted to dB below
                the fundamental. Then the DUT's gain at that point is added back. Every trace, Magnitude
                included, is then referred to one volt of generator drive.
              </li>
              <li>
                <strong>Worked example.</strong> Take a harmonic at −51.08 dBV, under a fundamental of +9 dBV. The DUT has 14.53 dB of gain there. The harmonic is 60.08 dB down. It is drawn at
                <strong>−45.55 dB</strong>. That is the same harmonic read against the −5.53 dBV going in.
              </li>
              <li>
                The axis is labelled <strong>dB V/V</strong> for that reason. It makes the traces readable
                against each other. The harmonics of a flat DUT sit a fixed distance under its Magnitude curve.
                A bump in the response lifts the whole family together. It does not divide itself out.
              </li>
              <li>
                ARTA's distortion-vs-frequency plot and the previous QA40x application both do this. Their
                percent plots, like this one, do not.
              </li>
              <li>
                <strong>SINAD</strong> is the third choice. It is an axis, rather than a unit for the other
                traces. It shows SINAD alone, in dB, with upward being better, in a window of its own.
              </li>
              <li>
                The distortion traces count downward and have no place on that axis. <strong>Graph data</strong>
                shows the one row while SINAD is chosen. Switch back to see the others.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Graph data</td>
          <td>
            <ul>
              <li>
                Chooses which traces are drawn: THD, D2, D3, D4, D5, D6+, the noise floor,
                <strong>THD+N</strong> and <strong>SNR</strong>.
              </li>
              <li>
                On the dB axis only, it also offers <strong>Magnitude</strong>. That is the measured
                fundamental relative to the generator setpoint. It is the DUT's frequency response, riding along
                with the sweep for free.
              </li>
              <li>
                All start off except THD, D2 and D3. A chart that came up with nine lines would be unreadable.
              </li>
              <li>A report draws the traces ticked here, THD+N and SNR included.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Style</td>
          <td>Thick lines and data points.</td>
        </tr>
      </tbody>
    </table>
    <p>Beside Display, the rail has two items of their own, as the FFT screen has.</p>
    <ul>
      <li>
        <strong>Level</strong> opens the vertical window: <strong>Distortion range (%)</strong>,
        <strong>dB range</strong> when the units are dB, or <strong>SINAD range</strong> under SINAD. Each
        remembers its own window.
      </li>
      <li>
        <strong>Freq.</strong> opens <strong>Frequency range (Hz)</strong>, the horizontal window.
        <strong>From (Hz)</strong> and <strong>To (Hz)</strong> take any whole number of hertz. For example, type
        37, or <code>2k5</code> for 2500. A From at or above To is refused, with a line saying so. Every chart's
        frequency window works this way.
      </li>
      <li>
        One <strong>Autofit</strong> is in the chart's header. It fits both axes to every checked trace. The sweep axis fits the measured span. The distortion axis fits the values inside it. Autofit still rounds
        the measured span out to 5, 10, 20, 50 …
      </li>
      <li>
        <strong>Autofit when measurement done</strong> is off unless you tick it. A window you set then stays
        where you put it.
      </li>
    </ul>

    <h2>Zooming</h2>
    <ul>
      <li>Drag a box anywhere on the plot to zoom both axes.</li>
      <li>
        Double-click, or press <strong>Reset zoom</strong>, to return to the window that the Level and Freq.
        panels name.
      </li>
      <li><strong>Back</strong> steps out one zoom at a time.</li>
      <li>
        <strong>Set axis</strong> opens on the window on screen. That is the zoomed window, when there is one.
      </li>
      <li>
        <strong>Apply</strong> writes the window into the panels, so it is kept with the measurement. The
        frequency and percent boxes are lists, so it widens to the nearest values they offer.
      </li>
    </ul>

    <h2>Reading it</h2>
    <ul>
      <li>
        <strong>Which harmonic dominates tells you what kind of distortion it is.</strong>
        <ul>
          <li>D2 rising with level is ordinary asymmetry.</li>
          <li>D3 dominating suggests symmetric compression, or the start of clipping.</li>
          <li>A lot of D6+ means crossover distortion, or something genuinely unpleasant.</li>
        </ul>
      </li>
      <li>
        <strong>Watch the noise floor trace.</strong> Where a distortion trace meets it, you are measuring the
        analyzer and not the DUT. More averages per point, or more drive, buys headroom there.
      </li>
      <li>
        <strong>The top of the sweep runs out of harmonics.</strong> Above about a fifth of the Nyquist
        frequency, the higher harmonics have nowhere to land. D5 and D6+ then fall away for arithmetic
        reasons, not because the DUT improved. Raise the sample rate, or turn off adaptive resolution, if the
        top octave matters.
      </li>
      <li>
        <strong>Conventional and normalized disagree exactly where the response is not flat.</strong> Through a
        flat DUT, the two methods read the same number. That is the check that nothing else moved. Where they differ, the difference is the DUT's gain between f and n·f. That gain may be a roll-off, a resonance or a room reflection. Only the normalized figure is distortion.
        <ul>
          <li>
            The simulator's
            <button type="button" class="manual-link" @click="showPage('sim-phono-riaa')">phono stage</button>
            is the clearest demonstration.
          </li>
          <li>
            Its 40 dB tilt pulls conventional D2 2.6 dB low at 1 kHz.
          </li>
          <li>
            The normalized reading is the generator stack's true −46 dBc, flat across the band.
          </li>
        </ul>
      </li>
      <li>
        <strong>A normalized figure is blank where its reference is missing.</strong> That is every harmonic
        whose n·f lies above the last frequency the sweep measured. The reference points past End are the ones
        without figures of their own. A sweep that stopped at Nyquist loses the upper orders first, as above.
      </li>
    </ul>

    <div class="manual-note">
      <p>
        <strong>In the two output-referred level modes, the generator is raised until the DUT reaches your
        target.</strong> Set the target for the DUT you actually have connected. Check the <em>gen</em> figure in
        the progress line once the probe has settled.
      </p>
      <p>
        The status line passes through <strong>Determining input range</strong> after it. The range that the sweep
        runs on is <em>measured</em>, from the least sensitive setting. There the probe cannot clip, so it cannot
        read a peak that is really the range's own clipping level.
      </p>
      <p>
        If that measurement asks for a wider range than your target implied, the level search is repeated on it.
        Its first captures were clipped. A run then takes one or two captures longer than the point count
        suggests.
      </p>
      <p>
        <strong>The sweep will not start at all while Ranging is set to Manual in the status bar.</strong> Both
        probes need to program a range of their own. Set Ranging back to Auto, and the sweep does the ranging for
        you.
      </p>
    </div>

    <p>
      For the level axis instead of the frequency axis, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">
        THD vs amplitude
      </button>.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the sweep.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic of one point: window the record, take the FFT, form the power density, find each tone, sum its skirt, subtract the noise floor, giving the tone voltages, then THD and the D figures. The power density is also integrated over the band for THD+N, SNR and SINAD."
      caption="The calculation behind one point, from the top down."
    />

    <h3>1. From samples to a spectrum</h3>
    <p>
      A record has <ManualMath tex="N" /> samples <ManualMath tex="x[n]" /> taken at sample rate
      <ManualMath tex="f_s" />. A window <ManualMath tex="w[n]" /> (Hann here) multiplies it. The FFT of the
      windowed record is
    </p>
    <ManualMath display tex="X_k=\sum_{n=0}^{N-1} w[n]\,x[n]\,e^{-j2\pi kn/N},\qquad k=0,1,\dots,N/2" />
    <p>The bin spacing, and the two window sums that every normalisation uses, are</p>
    <ManualMath display tex="\Delta f=\frac{f_s}{N},\qquad S_1=\sum_n w[n],\qquad S_2=\sum_n w[n]^2" />
    <p>
      There are two normalisations, and they must never be mixed. The first suits a coherent tone, which lands
      on one bin. The second suits noise and any sum over several bins.
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\quad V_{\mathrm{rms}}=\frac{A}{\sqrt 2},\quad L_{\mathrm{dBV}}=20\log_{10}V_{\mathrm{rms}}" />
    <ManualMath display tex="S_{xx}(f_k)=\frac{2\,|X_k|^{2}}{f_s\,S_2}\ \ [\mathrm{V^2/Hz}],\qquad \mathrm{ENBW}=\frac{f_s\,S_2}{S_1^{2}}\ \ [\mathrm{Hz}]" />
    <p>
      Parseval's theorem ties the two together. The power density summed over all bins and multiplied by the
      bin width gives the mean square of the record, which is its variance:
    </p>
    <ManualMath display tex="\sum_k S_{xx}(f_k)\,\Delta f=\overline{x^{2}}" />
    <p>
      For a Hann window, ENBW (equivalent noise bandwidth) is 1.5 bins. For a rectangular window it is 1 bin.
      The PSD is the form in which a tone's skirt can be added up without double-counting, because Parseval holds
      for it. The amplitude form <ManualMath tex="2|X_k|/S_1" /> does not add up over several bins.
    </p>

    <h3>2. Measuring one tone</h3>
    <p>
      Let <ManualMath tex="k_1" /> be the fundamental's bin. Harmonic <ManualMath tex="n" /> is expected at
      <ManualMath tex="k_n=n\,k_1" />. For each order the analyzer works in four steps.
    </p>
    <p><strong>Step 1: find the peak.</strong> Search within ±2 bins of the expected bin.</p>
    <ManualMath display tex="\hat k_n=\arg\max_{|k-k_n|\le 2} S_{xx}(f_k)" />
    <p><strong>Step 2: estimate the local noise density.</strong> Take the median of 24 bins on each side of the tone, starting 7 bins away (3 for the skirt plus a 4-bin guard):</p>
    <ManualMath display tex="\hat N=\frac{1}{\ln 2}\;\operatorname{median}\Big\{S_{xx}(\hat k_n\pm o)\ :\ o=7,8,\dots,30\Big\}" />
    <p>
      Bins below bin 1 or above the end of the spectrum are left out. The factor
      <ManualMath tex="1/\ln 2" /> turns a median into a mean. Noise power per bin is exponentially distributed
      with some mean <ManualMath tex="\mu" />, and its median is <ManualMath tex="\mu\ln 2" />. The median is
      measured because it ignores spurs. The mean is what must be subtracted from a sum. Leaving the factor out
      under-subtracts by
    </p>
    <ManualMath display tex="10\log_{10}\frac{1}{\ln 2}=1.6\ \mathrm{dB}" />
    <p>
      <strong>Step 3: accept or reject the peak.</strong> The located peak is believed only if it stands 6 dB
      above the floor. Otherwise the expected bin is used.
    </p>
    <ManualMath display tex="S_{xx}(\hat k_n)\ \ge\ 4\,\hat N\quad(\text{else } \hat k_n:=k_n)" />
    <p>
      The reason is selection bias. The largest of five exponentially distributed bins has the expected value
      <ManualMath tex="\mu\,(1+\tfrac12+\tfrac13+\tfrac14+\tfrac15)=2.28\,\mu" />, which is
      <ManualMath tex="10\log_{10}2.28=+3.6" /> dB, even where there is only noise.
    </p>
    <p><strong>Step 4: sum the skirt and subtract the floor.</strong> The skirt is 7 bins wide (±3):</p>
    <ManualMath display tex="P_n=\sum_{k=\hat k_n-3}^{\hat k_n+3} S_{xx}(f_k)\,\Delta f\;-\;7\,\hat N\,\Delta f" />
    <ManualMath display tex="V_n=\max\!\Big(\sqrt{\max(P_n,0)},\ \ 0.1\sqrt{7\,\hat N\,\Delta f}\Big)" />
    <p>
      The second term in the <ManualMath tex="\max" /> is the "one tenth of the floor amplitude" rule. It keeps
      <ManualMath tex="V_n" /> finite and 20 dB below the floor, so dBV and dBc stay defined. In power it is
      <ManualMath tex="0.1^2=1\%" /> of one noise bin's contribution to the THD sum.
    </p>
    <p>
      Without the subtraction, eight harmonics of 7 bins each integrate 56 bins of noise floor. That is how a
      signal with no harmonic content at all once reported THD of −106 dB on the bench.
    </p>

    <h3>3. THD, the D figures, percent and dB</h3>
    <p>Write <ManualMath tex="V_1" /> for the fundamental and <ManualMath tex="V_n" /> for harmonic <ManualMath tex="n" />, up to <ManualMath tex="H" /> orders (twelve by default, limited to bins below Nyquist).</p>
    <ManualMath display tex="D_n=\frac{V_n}{V_1},\qquad \mathrm{THD}=\frac{\sqrt{\sum_{n=2}^{H}V_n^{2}}}{V_1}" />
    <ManualMath display tex="D_{6+}=\frac{\sqrt{\sum_{n\ge 6}V_n^{2}}}{V_1},\qquad \mathrm{THD}^{2}=D_2^{2}+D_3^{2}+D_4^{2}+D_5^{2}+D_{6+}^{2}" />
    <p>The chart's two units are</p>
    <ManualMath display tex="\text{percent}=100\,D,\qquad L_{\mathrm{dB}}=20\log_{10}D+G" />
    <p>
      <ManualMath tex="G" /> is the DUT's gain at that point, in dB. It is the point's own value on the Magn
      trace. Solving for percent gives the conversion quoted earlier:
    </p>
    <ManualMath display tex="\text{percent}=100\times 10^{(L_{\mathrm{dB}}-G)/20}" />
    <p>
      With <ManualMath tex="G=0" />, <ManualMath tex="1\%" /> is <ManualMath tex="20\log_{10}0.01=-40" /> dB.
      Each further factor of ten in the ratio is another 20 dB.
    </p>

    <h3>4. THD+N, SNR and SINAD</h3>
    <p>
      Let <ManualMath tex="B" /> be the set of bins in the measurement band. Its lower edge is held at least
      <ManualMath tex="\operatorname{round}(2\,\mathrm{ENBW})+2" /> bins from DC, with ENBW measured in bins. For Hann that is
      <ManualMath tex="2\times 1.5+2=5" /> bins. The notch around the fundamental is half an octave each side:
    </p>
    <ManualMath display tex="\mathcal N=\Big[\,f_1\,2^{-1/2},\ f_1\,2^{+1/2}\Big]=[0.71\,f_1,\ 1.41\,f_1]" />
    <ManualMath display tex="\mathrm{THD{+}N}=\frac{\sqrt{\sum_{k\in B\setminus\mathcal N} S_{xx}(f_k)\,\Delta f}}{V_1}" />
    <p>
      SNR removes the lobe of each harmonic as well (the set <ManualMath tex="\mathcal H" /> is ±3 bins around
      every harmonic), so distortion is not counted as noise:
    </p>
    <ManualMath display tex="\mathrm{SNR}=\frac{V_1}{\sqrt{\sum_{k\in B\setminus(\mathcal N\cup\mathcal H)} S_{xx}(f_k)\,\Delta f}}\ ,\qquad \mathrm{SNR_{dB}}=20\log_{10}\mathrm{SNR}" />
    <p>The chart draws the noise it measures, so the plotted SNR trace is <ManualMath tex="-\mathrm{SNR_{dB}}" />. SINAD is THD+N turned over:</p>
    <ManualMath display tex="\mathrm{SINAD_{dB}}=-20\log_{10}(\mathrm{THD{+}N}),\qquad 0.1\%\ \Rightarrow\ 60\ \mathrm{dB}" />
    <p>
      <strong>Why THD+N steps down near the top of a sweep.</strong> A harmonic of order <ManualMath tex="n" />
      lies at <ManualMath tex="n f_1" />. It counts toward THD+N only while
      <ManualMath tex="n f_1\le f_{\mathrm{hi}}" />, the band's upper edge. With
      <ManualMath tex="f_{\mathrm{hi}}=20\ \mathrm{kHz}" />, the second harmonic leaves the band above
      <ManualMath tex="f_1=10\ \mathrm{kHz}" /> and the third above
      <ManualMath tex="f_1=6.67\ \mathrm{kHz}" />. THD, by contrast, sums every order up to Nyquist. So THD+N
      can fall below THD, which is impossible if both were read over one span.
    </p>

    <h3>5. Frequency-normalized THD</h3>
    <p>
      Let <ManualMath tex="A_n(f)" /> be harmonic <ManualMath tex="n" /> of a point at stimulus frequency
      <ManualMath tex="f" />, and <ManualMath tex="A_1(g)" /> the fundamental the sweep measured at frequency
      <ManualMath tex="g" />.
    </p>
    <ManualMath display tex="\mathrm{nTHD}(f)=\sqrt{\sum_{n=2}^{H}\frac{A_n(f)^{2}}{A_1(n f)^{2}}}" />
    <p>
      The conventional figure divides by <ManualMath tex="A_1(f)" /> instead. On a slope of 6 dB per octave,
      <ManualMath tex="A_1(2f)=A_1(f)/2" />, so the conventional second harmonic reads
      <ManualMath tex="20\log_{10}\tfrac12=-6.02" /> dB wrong. For the third,
      <ManualMath tex="A_1(3f)=A_1(f)/3" />, which is <ManualMath tex="20\log_{10}\tfrac13=-9.54" /> dB.
    </p>
    <p>
      The reference <ManualMath tex="A_1(g)" /> comes from the sweep's own fundamental trace. Between two
      measured points <ManualMath tex="f_i<g<f_{i+1}" /> it is interpolated linearly in dB against
      <ManualMath tex="\ln f" />:
    </p>
    <ManualMath display tex="L_1(g)=L_1(f_i)+\big[L_1(f_{i+1})-L_1(f_i)\big]\,\frac{\ln(g/f_i)}{\ln(f_{i+1}/f_i)}" />
    <p>
      A first-order roll-off is <ManualMath tex="|H|\approx f_c/f" /> well above its corner
      <ManualMath tex="f_c" />. In dB that is a straight line against <ManualMath tex="\ln f" />, so the
      interpolation is exact for it. The sweep therefore runs on to
      <ManualMath tex="\min(5\,f_{\mathrm{end}},\ 0.98\,f_s/2)" />, so that
      <ManualMath tex="n f" /> always has a measured value to refer to. An order whose
      <ManualMath tex="n f" /> lies beyond the measured span is dropped from the sum, and the total is withheld
      when even <ManualMath tex="n=2" /> has no reference.
    </p>

    <h3>6. The noise floor trace</h3>
    <p>
      For white noise of density <ManualMath tex="S" />, the mean square in one bin is
      <ManualMath tex="S\,\Delta f" />. A per-bin level therefore changes with the bin width. That is why the
      floor capture always uses the largest FFT the sweep's sample rate allows.
    </p>
    <p>
      The trace is the arithmetic mean of the per-bin rms amplitudes over the band
      (<ManualMath tex="B" /> is the set of bins in the band), as a percentage of the point's own fundamental.
      Each per-bin amplitude is the level the dBV spectrum shows for that bin, turned back into volts:
    </p>
    <ManualMath display tex="V_k=\frac{\sqrt 2\,|X_k|}{S_1},\qquad \text{floor}\ [\%]=100\,\frac{\tfrac{1}{|B|}\sum_{k\in B} V_k}{V_1}" />
    <p>
      It is a mean of amplitudes, not a band-integrated power. So it is not the same number as the
      band RMS, and it is smaller than the band RMS by roughly the square root of the number of bins in the band.
    </p>

    <h3>7. The sweep grid and its limits</h3>
    <p>
      Points are spaced logarithmically, with <ManualMath tex="s" /> steps per octave. The frequency of point
      <ManualMath tex="i" /> is
    </p>
    <ManualMath display tex="f_i=f_{\mathrm{start}}\,2^{\,i/s},\qquad i=0,1,2,\dots" />
    <p>
      Points above <ManualMath tex="0.98\,f_s/2" /> are dropped. The lowest start frequency is five bins of the
      longest record:
    </p>
    <ManualMath display tex="f_{\min}=5\,\Delta f=5\times\frac{192\,000}{131\,072}=7.32\ \mathrm{Hz}" />
    <p>
      The 48 kHz case, <ManualMath tex="5\times 48\,000/32\,768" />, gives the same 7.32 Hz. A fundamental
      closer than five bins overlaps its own second harmonic's ±3-bin skirt, and THD reads near 100 %.
    </p>

    <h3>8. Output-referred levels</h3>
    <p>
      In the two output-referred modes the analyzer measures the DUT's gain <ManualMath tex="G" /> with a 1 kHz
      probe and sets the generator to
    </p>
    <ManualMath display tex="L_{\mathrm{gen}}=L_{\mathrm{target}}-G\quad[\mathrm{dBV}]" />
    <p>
      A power target <ManualMath tex="P" /> into a load <ManualMath tex="R" /> becomes a voltage target first:
    </p>
    <ManualMath display tex="V_{\mathrm{rms}}=\sqrt{P\,R},\qquad\text{for example }\sqrt{1\ \mathrm{W}\times 8\ \Omega}=2.83\ \mathrm{V}" />

    <h3>9. When a point is retaken</h3>
    <p>
      A point is judged on four things. First, no received chunk or assembled block was dropped while the
      record filled. Second, the capture did not complete on less audio than its own stimulus could have
      delivered. Third, the fundamental found is the tone played, within 1 % or two bins. Fourth, the tone's
      level held steady: the record is mixed down by the tone's frequency and averaged over whole periods,
      at least half a millisecond, and no stretch may stray from the median level by more than a fifth.
      A point that fails any one is retaken once. A retake replaces the point. It never adds to it.
    </p>
  </div>
</template>
