<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One point of the sweep, from the pair going out to the point being kept. The two diamonds are the
// "points it could not trust" rule: a bad point is measured once more, then kept and flagged.
const pointFlow = `flowchart TD
  A["Play the pair at one level"] --> B["Wait for the pair to settle"]
  B --> C["Capture and average the records"]
  C --> D["Find both tones, then every product"]
  D --> E{"Was the capture clean?"}
  E -->|Yes| F["Store the point"]
  E -->|No| G["Measure the point once more"]
  G --> H{"Clean now?"}
  H -->|Yes| F
  H -->|No| I["Keep the point and flag it"]`

// What the two standards divide by, and which products they count.
const methodFlow = `flowchart TD
  subgraph smpte ["SMPTE / DIN"]
    S1["Products: sidebands f2 plus or minus n times f1"] --> S2["Divide by the small carrier f2"]
  end
  subgraph ccif ["CCIF / ITU-R"]
    C1["Products: difference tones m f1 minus n f2"] --> C2["Divide by the RMS sum of both tones"]
  end`

// The arithmetic of one point, in the order the Advanced section derives it.
const maths = `flowchart TD
  A["Sine-equivalent level S and ratio r"] --> B["Tone levels V1 and V2"]
  B --> C["Record, Hann window, FFT"]
  C --> D["Measure both tones and every product"]
  D --> E["Power sum of the products"]
  E --> F["IMD, IM2 to IM6+, in percent and dB"]
  D --> G["Sine-equivalent output, gain, power, pair RMS"]`
</script>

<template>
  <div>
    <h1>IMD vs amplitude</h1>

    <p>
      This measurement plays two tones at once. It steps them from quiet to loud. At every step it
      measures the intermodulation between them. It then plots that against level.
    </p>
    <p>
      <strong>Intermodulation</strong> (IMD) is distortion that mixes two signals. A DUT (device under test) that is not perfectly linear makes new tones. They sit at the sums and differences of the tones you play. Those new tones are <strong>products</strong>. A single-tone THD sweep never sees them.
      Music is many tones at once, so IMD is closer to what you hear.
    </p>
    <p>
      It is also the only distortion test that works on a DUT whose harmonics fall outside the band.
      A class-D amplifier's output filter removes the harmonics of a 10 kHz tone. But the products of a
      19 kHz and 20 kHz pair land at 1 kHz and 18 kHz. That is well inside the band.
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
    </p>

    <div class="manual-warning">
      <p>
        <strong>The sweep drives the DUT up to the End level.</strong>
        <strong>Check the DUT's rating first.</strong>
        <strong>On a power amplifier, use a dummy load and start with a low End level.</strong>
        A sweep that stops on an IMD threshold drives the DUT one step past that threshold.
      </p>
    </div>

    <p>
      This page covers what is specific to the IMD sweep. The chart, the readings table, the point
      previews and the pin work as on
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
      Read that page for them. For a spot reading on the FFT screen with the same presets, see
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Tone</td><td>A pure sine wave at one frequency.</td></tr>
        <tr>
          <td>f1, f2</td>
          <td>The two tones you play. f1 is the lower one. f2 is the higher one.</td>
        </tr>
        <tr>
          <td>Product</td>
          <td>A new tone the DUT creates by mixing f1 and f2. It sits at a sum or a difference of multiples of them.</td>
        </tr>
        <tr>
          <td>Order</td>
          <td>
            How many tone-multiples a product mixes. The product at f2 − f1 is 2nd order. The products at
            2·f1 − f2 and 2·f2 − f1 are 3rd order.
          </td>
        </tr>
        <tr>
          <td>Sideband</td>
          <td>A product beside a tone. SMPTE reads the sidebands of f2, at f2 ± n·f1.</td>
        </tr>
        <tr>
          <td>Carrier</td>
          <td>The high, small tone f2 of an SMPTE or DIN pair. The low tone "modulates" it.</td>
        </tr>
        <tr>
          <td>Reference</td>
          <td>The level the products are divided by. Each standard picks its own.</td>
        </tr>
        <tr>
          <td>Sine-equivalent level</td>
          <td>The level of one sine whose peak equals the peak of the two-tone pair. Every level on this screen uses it.</td>
        </tr>
        <tr>
          <td>FFT, bin, record</td>
          <td>
            An FFT splits a recording into its frequencies. A bin is one narrow slot of the result. A record is one
            captured stretch. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The faint hiss every circuit makes, the analyzer included.</td>
        </tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean
            square) is the steady voltage that carries the same power.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>Wire the DUT. Use the wiring links at the top of this page.</li>
      <li>
        Press <strong>New measurement</strong> and pick <strong>IMD vs amplitude</strong> in the Distortion
        group. Or select an existing one in the sidebar.
      </li>
      <li>Open <strong>Sweep</strong> in the icon rail on the left of the screen.</li>
      <li>Choose an <strong>IMD preset</strong>. SMPTE is the default.</li>
      <li>Set <strong>Start</strong> and <strong>End</strong>, then <strong>Steps per octave</strong>.</li>
      <li>Type the <strong>Load (Ω)</strong> if you want power figures.</li>
      <li>Under <strong>Analyse</strong>, switch on <strong>L</strong>, <strong>R</strong> or both.</li>
      <li>Press <strong>Run sweep</strong> in the bar above the chart.</li>
      <li>Watch the progress. Press <strong>Cancel</strong> to stop early. The points so far are kept.</li>
      <li>Read the chart and the Live sweep tab. Press <strong>Save sweep result</strong> to keep the run.</li>
    </ol>

    <h2>What it measures</h2>
    <p>
      The <strong>Method</strong> control chooses one of two conventions. A figure means nothing without its
      method. The same amplifier reads 10 to 20 dB apart between them.
    </p>
    <table>
      <thead>
        <tr>
          <th>Method</th>
          <th>Tones</th>
          <th>Products counted</th>
          <th>Referenced to</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>SMPTE / DIN</td>
          <td>A large low tone f1 and a small high carrier f2, 4:1 (12 dB apart).</td>
          <td>The sidebands f2 ± n·f1. n = 1 is order 2. n = 2 is order 3, and so on.</td>
          <td>The carrier f2. It is the small tone, so SMPTE figures run higher.</td>
        </tr>
        <tr>
          <td>CCIF / ITU-R</td>
          <td>Two equal tones close together at the top of the band.</td>
          <td>
            The difference products |m·f1 − n·f2|, where m + n is the order. f2 − f1 is 2nd order.
            2·f1 − f2 and 2·f2 − f1 are 3rd order.
          </td>
          <td>The RMS sum of both tones, √(V1² + V2²).</td>
        </tr>
      </tbody>
    </table>

    <ManualDiagram
      :chart="methodFlow"
      label="Two paths. SMPTE and DIN count the sidebands of the high tone and divide by that carrier. CCIF counts the difference tones and divides by the RMS sum of both tones."
      caption="The two methods differ in which products they count and in what they divide by."
    />

    <p>
      In both cases IMD is the RMS sum of every counted product, divided by the reference. It is shown in
      percent or dB. Each order also has its own trace: <strong>IM2</strong>, <strong>IM3</strong> and so on.
    </p>
    <p>
      The <em>sum</em> products of a CCIF pair are not counted. For 19 kHz + 20 kHz they sit near 39 kHz. They are
      out of band by definition. The <strong>Product band limit</strong> enforces that.
    </p>
    <p>
      <strong>The CCIF reference is a convention, not a correction.</strong> Other analyzers divide by a single
      tone. That reads 3 dB higher for equal tones. Others divide by the plain sum V1 + V2. That reads 3 dB lower.
      This app follows the QA403 tutorial's hand calculation. In its words, the RMS sum of the highest in-band
      products over the RMS sum of the two tones. Compare like with like.
    </p>

    <h3>The sine-equivalent level</h3>
    <p>
      Every level on this screen is a <em>sine-equivalent</em> level. That covers Start and End, the x axis and the
      power. It is the level of a single sine whose peak equals the peak of the two-tone pair.
    </p>
    <ul>
      <li>
        The tutorial sets up every IMD test this way: "the same peak voltage as the sine wave of the rated power".
      </li>
      <li>A 1 V IMD sweep therefore applies the same peak drive as a 1 V THD sweep.</li>
      <li>
        With V1 = r·V2, a 4:1 pair sits at −1.94 dB and −13.98 dB below the sine-equivalent level. A 1:1 pair sits at
        −6.02 dB each.
      </li>
      <li>
        Every point also stores the pair's true RMS, √(V1² + V2²). For equal tones that is 3 dB below the
        sine-equivalent level.
      </li>
      <li>
        The tutorial notes that the QA40x's own "RMS power" tile reads 52 % of the sine-equivalent power for this
        reason. For two exactly equal tones the arithmetic gives 50 %.
      </li>
      <li>
        The true RMS is the <code>output_rms_dbv</code> column of the CSV. The chart and its readings show the
        sine-equivalent level.
      </li>
    </ul>

    <h2>The presets</h2>
    <p>
      A preset fixes the two tones, the ratio, the method and the default order. Pick one with
      <strong>IMD preset</strong> in the Sweep panel. The products below are for the default <strong>Max order</strong>.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Preset</th>
          <th>Tones</th>
          <th>Method and order</th>
          <th>Products counted</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>SMPTE 60 Hz + 7 kHz (4:1)</strong></td>
          <td>60 Hz and 7 kHz, 4:1.</td>
          <td>SMPTE, order 5.</td>
          <td>Four sideband pairs: 7 kHz ± 60, 120, 180 and 240 Hz.</td>
        </tr>
        <tr>
          <td><strong>DIN 250 Hz + 8 kHz (4:1)</strong></td>
          <td>250 Hz and 8 kHz, 4:1.</td>
          <td>SMPTE, order 5.</td>
          <td>Four sideband pairs: 8 kHz ± 250, 500, 750 and 1000 Hz.</td>
        </tr>
        <tr>
          <td><strong>CCIF/ITU-R 19 kHz + 20 kHz (1:1)</strong></td>
          <td>19 kHz and 20 kHz, 1:1.</td>
          <td>CCIF, order 3.</td>
          <td>1 kHz (2nd order) and 18 kHz (3rd order). The 3rd-order product at 21 kHz is above the default 20 kHz limit.</td>
        </tr>
        <tr>
          <td><strong>CCIF 18.5 + 19.5 kHz (1:1)</strong></td>
          <td>18.5 kHz and 19.5 kHz, 1:1.</td>
          <td>CCIF, order 3.</td>
          <td>
            1 kHz and 17.5 kHz. The product at 20.5 kHz is above the default limit. Some people prefer this pair,
            because the high odd-order products do not fall on the even-order ones.
          </td>
        </tr>
        <tr>
          <td><strong>DIM 3.15 kHz square + 15 kHz (4:1)</strong></td>
          <td>A 3.15 kHz square and a 15 kHz sine, 4:1.</td>
          <td>SMPTE, order 5, product limit 30 kHz.</td>
          <td>Eight products: 15 kHz ± 3.15, 6.3, 9.45 and 12.6 kHz.</td>
        </tr>
        <tr>
          <td><strong>Custom</strong></td>
          <td>Your own pair, ratio and method.</td>
          <td>Your choice.</td>
          <td>Whatever the method and Max order give.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The analyzer snaps each tone to the nearest FFT bin before the sweep starts. The tone then fits a whole number
      of cycles in the record. It stays there for the whole sweep.
    </p>

    <h3>The DIM test</h3>
    <p>
      <strong>DIM</strong> means dynamic intermodulation (IEC 60268-3). It is a transient test. It plays a
      band-limited square wave plus a sine. The square's fast edges ask the amplifier for slew rate. Two gentle
      sines never do that.
    </p>
    <ul>
      <li>
        <strong>The square is played as a comb of tones.</strong> That is its odd harmonics up to a 30 kHz corner:
        3.15, 9.45, 15.75, 22.05 and 28.35 kHz. The 15 kHz sine is the sixth tone.
      </li>
      <li>
        <strong>Each square harmonic is a quarter cycle behind.</strong> That is what makes them a square and not
        a spike train with the same spectrum.
      </li>
      <li>
        <strong>The level is the comb's sine-equivalent peak.</strong> At 4:1 the 15 kHz sine sits at −13.98 dB. The
        square's 3.15 kHz fundamental sits at −1.29 dB.
      </li>
      <li>
        <strong>The sweep reads it by the SMPTE rule.</strong> It counts the products around the 15 kHz sine, up to
        30 kHz. It does not count the full IEC DIM product set.
      </li>
      <li>
        <strong>The square's other harmonics are neither tones nor products.</strong> The nearest one to a product is
        750 Hz away. That is why these two frequencies are not interchangeable with others.
      </li>
      <li>
        <strong>It needs a sweep rate above about 58 kHz.</strong> The square's top harmonic is 28.35 kHz. The
        sweep's fixed 192 kHz is far above that.
      </li>
    </ul>
    <p>
      The FFT screen plays the same comb, built from one definition. A fixture file pins the two builders together.
      See
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      for the spot reading.
    </p>
    <div class="manual-note">
      <p>
        <strong>Two DIM conventions to know.</strong> The two-tone formula would read the comb 0.52 dB high. It takes the square's fundamental as if it were the square's peak. So the sweep reads the comb's own sine-equivalent level. And the End level stops 4.81 dB under the generator's ceiling. The output range is chosen from the tones' summed amplitudes. For the comb, that sum sits that far above its real peak. On a QA403 that
        puts the End level near 4.5 V.
      </p>
    </div>

    <h2>The screen</h2>
    <p>The screen is laid out like the other sweep screens.</p>
    <ul>
      <li>
        The <strong>icon rail</strong> holds the settings. Under Setup is <strong>Sweep</strong>. Under View are
        <strong>Level</strong>, <strong>Voltage</strong> and <strong>Display</strong>. Alt + 1 to 4 opens them.
      </li>
      <li>
        Each panel opens over the chart. It closes with <strong>Esc</strong> or a click elsewhere. You can pin it
        beside the chart with its pin.
      </li>
      <li>
        The measurement bar holds <strong>Run sweep</strong> (or <strong>Cancel</strong> while a sweep runs),
        <strong>Save</strong>, <strong>Save as…</strong>, <strong>Save sweep result</strong>, <strong>Clear</strong>,
        <strong>Screenshot</strong> and <strong>Report…</strong>.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Live sweep</strong>,
        <strong>Readouts</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.
      </li>
    </ul>
    <p>The chart card has three rows above the plot.</p>
    <table>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            The run state, the point being measured, a progress bar and the time left. The line on the right names
            the x axis, for example "Output voltage · 50 points · click to pin".
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            <ul>
              <li>
                The <strong>IMD</strong> chip shows the IMD figure at the selected point. It adds the place on the x axis, for example "IMD 1.63% @ 997 mV". With both channels drawn, each chip carries an L or R tag.
              </li>
              <li>The <strong>%</strong> / <strong>dB</strong> switch.</li>
              <li><strong>Autofit</strong> and <strong>Set axis</strong>, and the zoom buttons once you zoom.</li>
              <li><strong>View</strong>, with thick lines, data points and Autofit when measurement done.</li>
              <li>Full screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            After <strong>SHOW</strong> come <strong>L</strong> and <strong>R</strong>. Then come one chip per trace
            (<strong>IMD</strong>, <strong>IM2</strong> to <strong>IM5</strong>, <strong>IM6+</strong> and
            <strong>Noise</strong>), and a chip per stored result in its own dash. Click a chip's name to draw or
            hide that trace. Click the sample at its start to change its colour or style. See <em>Line colours</em> on
            <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>.
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        There are no <strong>THD+N</strong> or <strong>SINAD</strong> chips here, and no SINAD unit. A tone pair has
        no single fundamental to read them against. The three rows are shortcuts to the same settings as the Display
        panel, and the two always agree.
      </p>
    </div>

    <h2>Running it</h2>
    <h3>The buttons</h3>
    <table>
      <tbody>
        <tr>
          <td>Run sweep</td>
          <td>Walks the levels once and stops on its own.</td>
        </tr>
        <tr>
          <td>Cancel</td>
          <td>Stops early and keeps the points measured so far.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>Discards the points on screen. It is disabled while a sweep runs.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A sweep armed with <strong>Stop when IMD exceeds</strong> ends itself at the first point over that figure. It
      keeps that point. It says so in amber under the progress line.
    </p>
    <p>
      The IMD sweep has its own runner. A THD sweep's result stays on its own screen while this one runs, and the
      other way round.
    </p>

    <h3>How long is left</h3>
    <ul>
      <li>
        After two points, the status bar adds how long is left, for example "about 2 min left". It is worked out
        from how long the points so far have actually taken.
      </li>
      <li>
        The estimate under the settings is the same figure worked out beforehand. It counts what a run spends
        outside its points as well.
      </li>
      <li>
        That covers a noise floor for every input range the levels are predicted to use. In an output mode it also
        covers the level search before the first point.
      </li>
      <li>The two badges under the settings read "≈ 50 points" and "≈ 1 m 50 s" for the defaults.</li>
    </ul>

    <h3>Points it could not trust</h3>
    <p>After every point the sweep checks how it was captured. It checks three things:</p>
    <ol>
      <li>No audio was lost while the record filled.</li>
      <li>The record can only hold the pair just played.</li>
      <li>The loudest line the analysis found is one of the two tones.</li>
    </ol>
    <ManualDiagram
      :chart="pointFlow"
      label="Flowchart of one sweep point: play the pair, wait, capture, find the tones and products, check the capture, retake once if it was bad, then store or flag the point."
      caption="What happens at every level of the sweep."
    />
    <p>
      <strong>A point that fails is measured again, once.</strong> This costs nothing on an ordinary run. If it fails
      again, the sweep keeps the point and <strong>flags</strong> it:
    </p>
    <ul>
      <li>an amber ring on the chart;</li>
      <li>a star beside the channel in the readings, with the reason underneath;</li>
      <li>a <code>suspect</code> column in the CSV;</li>
      <li>a footnote in a report.</li>
    </ul>
    <p>The flagged point's figures are what was measured. The flag says not to lean on them.</p>
    <ul>
      <li>A point with no reading at all is not drawn. The line under the chart says how many there were.</li>
      <li>A channel with nothing connected costs one retake for the whole sweep, not one per point.</li>
      <li>A single flagged point does not trip the stop threshold. Two in a row do.</li>
    </ul>

    <h2>Sweep settings</h2>
    <p>
      All of these are in the <strong>Sweep</strong> panel. The defaults are SMPTE and a range of 1 mV to 1 V. They also include 5 steps per octave and 4 averages. Only the left channel is on. The noise floor is on, and the product limit is 20 kHz.
    </p>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>IMD preset</td>
          <td>
            A standard pair. See <em>The presets</em> above. <strong>Custom</strong> frees the two tones, the ratio
            and the method. Picking DIM also pins the product band limit to 30 kHz. Leaving DIM puts the 20 kHz
            default back.
          </td>
        </tr>
        <tr>
          <td>Tone 1 / Tone 2 (Hz)</td>
          <td>
            The pair, low tone first. You can type 2k5 for 2500. You can edit them under Custom only. Tone 1 must
            stay below Tone 2.
          </td>
        </tr>
        <tr>
          <td>Ratio (low:high)</td>
          <td>Amplitude of tone 1 over tone 2. It is 4 for SMPTE and DIN, and 1 for CCIF. You can edit it under Custom only.</td>
        </tr>
        <tr>
          <td>Method</td>
          <td>
            Which convention counts the products: <strong>SMPTE / DIN (sidebands re carrier)</strong> or
            <strong>CCIF / ITU-R (difference tones)</strong>. A preset sets it. You may override it for a custom pair.
            Changing it resets Max order to that method's default. The DIM test needs SMPTE.
          </td>
        </tr>
        <tr>
          <td>Max order</td>
          <td>
            The highest product order counted, 2 to 12. SMPTE 5 counts four sideband pairs. CCIF 3 counts the
            2nd-order difference tone and both 3rd-order products.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <p>Where the ladder's two ends are given:</p>
            <ul>
              <li><strong>Generator voltage</strong>, the drive itself;</li>
              <li><strong>DUT output voltage</strong>, the pair's sine-equivalent level at the DUT's output;</li>
              <li><strong>DUT output power</strong>, the same level as power into the Load.</li>
            </ul>
            <p>
              In the two output modes every point's generator level is searched for on the measured output. The
              search works exactly as on
              <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
              It first probes at the start. It then predicts each point from the previous one. It uses up to three
              passes to land within 0.2 dB.
            </p>
            <p>
              The target is sine-equivalent, like every level here. So "1 W" means the pair's peak is that of a 1 W
              sine. The sweep stops at the generator ceiling. It keeps a point that reached 80 % of its target and
              drops one that did not.
            </p>
          </td>
        </tr>
        <tr>
          <td>Start / End (V sine-eq.)</td>
          <td>
            In generator mode, the range of generator levels, stepped upward from Start, in sine-equivalent volts. The
            lowest Start is 1 mV. The highest End is the bench's top output range at the pair's peak. That is 7.9 V on a
            QA403.
          </td>
        </tr>
        <tr>
          <td>Start / End and Unit (output modes)</td>
          <td>
            The DUT-output range, sine-equivalent. The unit is V, mV or dBV, or W or mW in output-power mode. In power
            mode the boxes read <strong>Start power</strong> and <strong>End power</strong>. Each output mode keeps
            its own pair and its own unit.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            Points per doubling of the quantity the ends are in. That is power in output-power mode, and voltage
            otherwise. It runs from 1 to 48. The estimate underneath updates as you type.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded. It runs from 1 to 64.</td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>The amplifier's load, for the output-power figures and axis. Every other screen's power figures share it.</td>
        </tr>
        <tr>
          <td>Analyse: L, R</td>
          <td>Which inputs are analysed at each point. The pair plays on every enabled channel.</td>
        </tr>
        <tr>
          <td>Bandwidth</td>
          <td>
            <p>
              The band the <strong>noise floor</strong> trace is measured over. Choose
              <strong>20 Hz &ndash; 20 kHz</strong>, <strong>20 Hz &ndash; 80 kHz</strong> or
              <strong>Custom</strong>. Custom shows two boxes for the edges.
            </p>
            <ul>
              <li>It is this sweep's own setting. It is saved and restored with the measurement. Before 2026-10-14 a sweep used whatever band the FFT screen had been left on.</li>
              <li>
                It does not bound the IMD products. The <strong>Product band limit</strong> does that. There is
                one link: if you clear the product limit, it falls back to this band's upper edge.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Measure noise floor first</td>
          <td>
            Captures a generator-off record for each pair of input and output range the sweep uses. The chart can then draw the residual that the IMD traces sit above. It uses the floor of the ranges each level was measured on.
          </td>
        </tr>
        <tr>
          <td>Product band limit (Hz)</td>
          <td>
            <p>
              The highest product frequency counted. It is 20 kHz by default, the tutorial's "in-band products only".
              For CCIF 19 + 20 kHz that counts 18 kHz and omits 21 kHz. Widen it to count the products above the band as
              well.
            </p>
            <p>
              <strong>A product above the limit is left out of the sum. It is not counted as zero. The figure is then
              quietly short.</strong>
            </p>
          </td>
        </tr>
        <tr>
          <td>Stop when IMD exceeds … %</td>
          <td>
            <p>
              Ends the sweep as soon as a measured channel reads more than this IMD. The sweep would otherwise drive on
              to the end level.
            </p>
            <ul>
              <li>
                The point that crossed the threshold is kept. It is the one that says where the amplifier gave up.
              </li>
              <li>The DUT is therefore driven one step past the figure.</li>
              <li>Off, the sweep runs to its end level.</li>
              <li>The threshold is saved with the measurement type and with every result.</li>
              <li>
                Its counterpart on a distortion sweep is <strong>Stop when THD exceeds</strong>. Each reads the figure
                its own screen plots.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Only from level</td>
          <td>
            <p>
              Shown while the threshold is armed. The threshold is tested only from this level up. The level is in the unit of the sweep's own ends. That is sine-equivalent generator volts in generator mode. In the two output modes it is the output unit.
            </p>
            <ul>
              <li>
                The points below it are measured and kept. They cannot end the sweep.
              </li>
              <li>
                At the bottom of a wide sweep, noise limits the IMD figure. It can read high long before the DUT is
                near giving up. That would stop the run on its first point.
              </li>
              <li>Each level mode keeps its own floor.</li>
              <li>Empty tests every point. That is what a sweep always did.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Rest between points (s)</td>
          <td>
            <p>
              Seconds the generator is <em>silenced</em> before every point after the first. An amplifier and its load
              can cool between levels. It is worth it on a power sweep into a dummy load, where the top points are hard
              work.
            </p>
            <ul>
              <li>The status line reads <strong>Resting</strong> meanwhile.</li>
              <li>The capture delay still applies after the rest, as after any change of stimulus.</li>
              <li>The estimate includes the rests. The longest rest is 600 s. 0 is no rest.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      There is no resolution choice. Every point is analysed at a fixed 192 kHz and 131072 points, wherever the bench
      has 192 kHz. Otherwise it uses the same 1.465 Hz bin at a rate the bench does have. The line under the settings
      says which: "Analysis: 192 kHz · 131072 points · 1.465 Hz per bin". At that bin width, SMPTE's 60 Hz is 41 bins
      from zero.
    </p>
    <p>
      The analysis needs the two tones, and a tone and its nearest product, at least 8 bins apart. Otherwise a tone's
      own window lobe would read as a sideband. The panel refuses a pair closer than that, and names the smallest
      frequency. It also refuses a high tone at or above 98 % of Nyquist.
    </p>

    <h2>Reading the screen</h2>

    <h3>The chart</h3>
    <ul>
      <li>
        It shows IMD against level. Both axes are logarithmic in percent mode.
      </li>
      <li>
        The colour names the trace. By default the total <strong>IMD</strong> is black. <strong>IM2</strong> is blue,
        <strong>IM3</strong> orange, <strong>IM4</strong> green, <strong>IM5</strong> red, <strong>IM6+</strong>
        purple and <strong>Noise</strong> teal.
      </li>
      <li>
        The right channel is the same colour as the left, but paler and thinner. Each overlaid history run gets its
        own dash pattern.
      </li>
      <li>
        <strong>IM6+</strong> is everything from the sixth order up, as one trace.
      </li>
      <li>
        <strong>Magn</strong> is the sine-equivalent output over the generator's. It is the DUT's gain. It appears on
        the dB axis only.
      </li>
      <li>
        <strong>Noise</strong> is the generator-off residual, as a share of each point's sine-equivalent output.
      </li>
    </ul>

    <h3>The readings table</h3>
    <p>
      It is in the drawer's <strong>Live sweep</strong> tab. It shows every reading at the point nearest the cursor.
      There is one block per run and one row per channel. The columns line up across blocks.
    </p>
    <p>The columns are:</p>
    <table>
      <tbody>
        <tr>
          <td>First column</td>
          <td>The level on the chosen x axis.</td>
        </tr>
        <tr>
          <td>Generator</td>
          <td>
            The sine-equivalent level the pair was played at, in volts and dBV. It is left out on the
            <strong>Input voltage</strong> axis, where the axis already is the generator level.
          </td>
        </tr>
        <tr>
          <td>IMD, IM2 to IM5</td>
          <td>The total and the first four orders, in the chosen unit.</td>
        </tr>
        <tr>
          <td>IM6+, or IM6 to IMn</td>
          <td>
            With Max order 5 or less, one folded <strong>IM6+</strong> column. It reads a dash, because no order
            above 5 was asked for. With a higher Max order, one column per order measured. The chart still draws them
            as the single IM6+ trace.
          </td>
        </tr>
        <tr>
          <td>Magnitude</td>
          <td>The DUT's gain at this level, in dB.</td>
        </tr>
        <tr>
          <td>Power</td>
          <td>The sine-equivalent output into the Load, for example "mW (8 Ω)".</td>
        </tr>
        <tr>
          <td>Noise floor</td>
          <td>The generator-off residual as a share of the output.</td>
        </tr>
        <tr>
          <td>Low tone, High tone</td>
          <td>Each tone's own measured level, in dBV. Under DIM the low tone is the square's fundamental.</td>
        </tr>
        <tr>
          <td>Pair RMS</td>
          <td>The pair's true RMS, in dBV.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The screen breaks the columns over two lines, so nothing scrolls sideways. The first line holds the levels and
      the noise. The second holds the orders. A star beside a channel marks a flagged point.
    </p>

    <h3>The point previews</h3>
    <p>
      Beside the readings sit the spectrum and the waveform of the selected point. The spectrum shows the pair and its
      products. For SMPTE you see the sidebands fan out around the carrier. For CCIF you see the difference tones at
      1 kHz and 18 kHz. Click the chart to pin a point. Use <strong>Fit all</strong> to compare points on one scale.
      Both work as on
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
    </p>

    <h3>The Readouts tab</h3>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles. While the sweep runs, the tiles read the record
      being measured. After it stops, they follow the chart's cursor or the pinned point.
    </p>
    <ul>
      <li>It opens on <strong>IMD %</strong>, the level and the gain.</li>
      <li>
        A stored point holds fewer readings than a live record. Its level is the tone pair's. The tile is marked
        <em>the tone pair</em>.
      </li>
      <li>
        <strong>THD+N</strong>, <strong>SINAD</strong>, <strong>SNR</strong> and the other noise-integrated tiles read
        <em>n/a</em>. A tone pair has no single fundamental to refer to.
      </li>
      <li>A reading a stored point does not hold at all reads <em>n/a</em>, with the reason on its tooltip.</li>
      <li>Each tile has a sparkline of the reading across the sweep. A ring marks the point being read.</li>
    </ul>

    <h2>Display panel</h2>
    <p>
      It works as on THD vs amplitude. Three items on the icon rail hold it: <strong>Level</strong>,
      <strong>Voltage</strong> and <strong>Display</strong>. The IMD screen differs in what it offers.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Voltage</td>
          <td>
            <ul>
              <li>
                <strong>X axis</strong> chooses <strong>Output voltage</strong>, <strong>Output power</strong> or
                <strong>Input voltage</strong>. All three are sine-equivalent.
              </li>
              <li>
                Output voltage and output power are what the DUT delivered. Input voltage is what drove it.
              </li>
              <li>
                <strong>From</strong> and <strong>To</strong> set the window in that axis's own unit. They are typed. The
                smallest value is a tiny positive number, because the axis is logarithmic.
              </li>
              <li>The defaults are 1 mV to 10 V for both voltage axes, and 1 µW to 100 W for power.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level</td>
          <td>
            <ul>
              <li>
                The vertical window. It reads <strong>Distortion range (%)</strong> in percent, with
                <strong>Top</strong> and <strong>Bottom</strong> chosen from a list of decades. The default is 10 % to
                0.00001 %.
              </li>
              <li>
                In dB it reads <strong>dB range</strong>, with typed Top and Bottom. The default is +20 to −160 dB.
              </li>
              <li>There is no SINAD range on this screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Display</td>
          <td>
            <ul>
              <li><strong>Units</strong>: <strong>%</strong> or <strong>dB</strong>. There is no SINAD choice.</li>
              <li>
                <strong>Autofit when measurement done</strong>. It is off unless you tick it.
              </li>
              <li>
                <strong>Channels</strong>: <strong>L</strong> and <strong>R</strong>.
              </li>
              <li>
                <strong>Graph data</strong>: <strong>IMD</strong>, <strong>IM2</strong> to <strong>IM5</strong>,
                <strong>IM6+</strong> and <strong>Noise floor</strong>. On the dB axis only, it also offers
                <strong>Magnitude</strong>. There are no THD+N or SNR rows. Each row carries the colour of its line.
              </li>
              <li>
                A new measurement starts with IMD, IM2 and IM3 on. Magnitude, IM4, IM5, IM6+ and Noise are off. Left is
                on and Right is off.
              </li>
              <li>
                <strong>Style</strong>: <strong>Thick lines</strong> (on by default) and <strong>Show data points</strong>.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Autofit</strong> in the chart's toolbar fits both axes to every checked trace. The Zooming controls (drag
      a box, <strong>Back</strong>, <strong>Reset zoom</strong>, <strong>Set axis</strong>) work as on
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
    </p>
    <h4>Percent and dB</h4>
    <ul>
      <li><strong>Percent</strong> is the ratio times 100. 1 % is −40 dB, 0.1 % is −60 dB and 0.01 % is −80 dB.</li>
      <li>
        <strong>dB</strong> is the same ratio in decibels, plus the DUT's gain at that point. The axis is then the
        distortion referred to one volt of generator drive. That is why Magn and the IMD traces read against each other.
      </li>
      <li>
        To turn a dB figure back into percent, use <code>percent = 100 × 10^((dB − Magn) ÷ 20)</code>.
      </li>
    </ul>

    <h2>Examples on the simulator</h2>
    <p>
      These examples use the built-in simulator, so you can repeat every one of them. Pick the DUT in the status bar at
      the bottom of the screen. Leave the simulator's other switches at their defaults: Noise on, Hum off and
      Harmonics on. The simulated DUT is on the left channel only. The right channel reads the floor. The IMD figures
      vary a little in the last digit from run to run, because the simulator adds random noise.
    </p>

    <h3>Example 1: a single-ended triode, SMPTE</h3>
    <p>
      <strong>Set up:</strong> choose <strong>SE triode</strong> as the DUT. Create an IMD vs amplitude measurement.
      Leave every setting in the Sweep panel at its default. Press <strong>Run sweep</strong>. It takes about
      1 min 50 s. In the picture the <strong>Noise</strong> chip is also switched on.
    </p>
    <ManualShot
      shot="imd-triode-smpte"
      :width="1354"
      :height="706"
      alt="The IMD sweep screen after a run on the SE triode. The black IMD line and the blue IM2 line rise together from about 0.01 percent at 10 millivolts to 1.6 percent at 1 volt. The orange IM3 line is lower and rises more steeply. A teal noise line falls to the lower right."
      caption="SMPTE 60 Hz + 7 kHz on the SE triode: IMD, IM2, IM3 and the noise floor against output voltage."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        The black <strong>IMD</strong> line and the blue <strong>IM2</strong> line lie almost on top of each other.
        The total is nearly all 2nd order. That suits a single-ended stage.
      </li>
      <li>
        At 1 V the chip reads <strong>IMD 1.63 % @ 997 mV</strong>. IM2 is 1.61 % and IM3 is 0.27 %.
      </li>
      <li>
        Above about 15 mV the lines are smooth. IM2 and the total climb 1.00 dB for every dB of level. Ten times the
        level gives ten times the IMD. IM3 climbs 1.91 dB per dB, close to 2.
      </li>
      <li>
        Below about 10 mV the black line stops falling and wanders between 0.008 % and 0.03 %. That is the analyzer,
        not the DUT. IM3 stays close to the teal <strong>Noise</strong> line until about 60 mV.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> trust a trace only where it is smooth and well above the Noise line. The
      Noise line is a mean per-bin figure. The IMD floor sits above it, because IMD adds up several products.
    </p>

    <ManualShot
      shot="imd-triode-db"
      :width="1354"
      :height="706"
      alt="The same sweep with the dB switch on. The IMD line reads minus 35.78 dB at 997 millivolts and falls toward minus 80 dB at the left. The Magn chip is off."
      caption="The same run with the dB switch pressed."
    />
    <p>
      <strong>What it shows:</strong> the same data in dB. The chip now reads <strong>IMD −35.78 dB @ 997 mV</strong>.
      Check it. 1.63 % is 20·log₁₀(0.0163), which is −35.76 dB. The DUT's gain at that point is −0.02 dB, and the chart
      adds it. The result is −35.78 dB.
    </p>

    <ManualShot
      shot="imd-triode-live"
      :width="1354"
      :height="474"
      alt="The Live sweep tab with a pinned point at 281 millivolts. The readings table shows the generator level, magnitude, power, noise floor, the two tone levels and the pair RMS on one line, and IMD with IM2 to IM6+ on the next. Beside it sit a spectrum preview and a waveform preview."
      caption="The Live sweep tab with the 281 mV point pinned."
    />
    <p>
      <strong>What it shows:</strong> I clicked the chart near 0.3 V. That pinned the 281 mV point. The readings are:
    </p>
    <ul>
      <li>
        <strong>Generator</strong> 281 mV (−11.02 dBV). <strong>Magnitude</strong> −0.00 dB. <strong>Power</strong>
        9.88 mW into 8 Ω.
      </li>
      <li>
        <strong>Low tone</strong> −12.96 dBV and <strong>High tone</strong> −25.00 dBV. They are 1.94 dB and 13.98 dB
        under the generator's sine-equivalent level. That is the 4:1 split.
      </li>
      <li>
        <strong>Pair RMS</strong> −12.70 dBV. It is √(V1² + V2²), a little above the low tone.
      </li>
      <li>
        <strong>IMD</strong> 0.45 %, <strong>IM2</strong> 0.45 %, <strong>IM3</strong> 0.021 %,
        <strong>IM4</strong> 0.000051 % and <strong>IM5</strong> 0.000048 %. IM6+ is a dash.
      </li>
    </ul>
    <p>
      The spectrum preview shows the tall 60 Hz tone and the 7 kHz carrier, with the DUT's harmonics. At this width the
      sidebands, which are only 60 Hz apart, merge into the carrier. Press the expand button on the preview to see
      them.
    </p>

    <h3>Example 2: a compressor, in dB with Magn</h3>
    <p>
      <strong>Set up:</strong> choose <strong>Compressor</strong> as the DUT. Pick SMPTE. Set <strong>Steps per
      octave</strong> to 3 and <strong>Averages per point</strong> to 2. Run the sweep. Press the <strong>dB</strong>
      switch. Click the <strong>Magn</strong> chip.
    </p>
    <ManualShot
      shot="imd-compressor-db"
      :width="1354"
      :height="706"
      alt="The IMD sweep on the compressor in dB. The pink Magn line is flat at 0 dB, then falls to about minus 14 dB at the right. The IMD and IM3 lines sit near minus 80 dB, jump to about minus 62 dB where Magn starts to fall, then slope down. A simulator hint is shown above the chart."
      caption="The simulated compressor: Magn falls above the knee, and IMD jumps."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        The pink <strong>Magn</strong> line is the DUT's gain. It is flat at 0 dB up to about 0.1 V. Then the
        compressor, a 4:1 stage above −20 dBV, pulls the gain down. At 1 V of generator it is −13.97 dB.
      </li>
      <li>
        <strong>IMD</strong> jumps where the gain starts to fall. It goes from 0.0008 % at 45 mV to 0.022 % at 117 mV.
        Above the knee it holds at 0.097 %, almost all of it IM3. IM5 adds 0.018 %.
      </li>
      <li>
        In dB the IMD line falls to the right, even though the percent figure is flat. The dB axis adds the gain, and
        the gain is falling. At 200 mV the chip reads −74.23 dB. That is 20·log₁₀(0.000971) = −60.25 dB, plus −13.97 dB.
      </li>
      <li>
        The x axis is the <em>output</em> voltage. The generator reached 1 V, but the output stopped at 0.2 V. So the
        curve ends there.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> a falling Magn trace is the first sign of a compressor or of clipping. Use
      <strong>Input voltage</strong> on the X axis to see the same run against what the generator did. The compressor is
      also the model where the two standards disagree. On the FFT screen at 0 dBV, SMPTE reads about 0.095 % and CCIF
      reads 0.000 %. See
      <button type="button" class="manual-link" @click="showPage('sim-compressor')">Compressor</button>.
    </p>

    <h3>Example 3: CCIF on the triode</h3>
    <p>
      <strong>Set up:</strong> choose <strong>SE triode</strong>. Pick <strong>CCIF/ITU-R 19 kHz + 20 kHz (1:1)</strong>.
      Set <strong>Steps per octave</strong> to 3 and <strong>Averages per point</strong> to 2. Run the sweep. Click the
      chart near 0.3 V to pin a point. Open the <strong>Live sweep</strong> tab.
    </p>
    <ManualShot
      shot="imd-ccif-live"
      :width="1354"
      :height="474"
      alt="The Live sweep tab for a CCIF sweep at 304 millivolts. The low and high tone levels are both minus 16.37 dBV. IMD and IM2 read 0.15 percent, IM3 reads 0.0049 percent, and IM4 to IM6 plus are dashes. The spectrum preview shows a line at 1 kilohertz and tall lines near 20 kilohertz."
      caption="CCIF 19 kHz + 20 kHz on the SE triode, with the 304 mV point pinned."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        <strong>Low tone</strong> and <strong>High tone</strong> are both −16.37 dBV. A 1:1 pair sits 6.02 dB under the
        generator's −10.34 dBV. <strong>Pair RMS</strong> is −13.36 dBV, 3.01 dB above one tone.
      </li>
      <li>
        <strong>IMD</strong> is 0.15 %. <strong>IM2</strong> is 0.15 %. That is the 1 kHz difference tone. You can see it as the lone line at the left of the spectrum. <strong>IM3</strong> is 0.0049 %.
      </li>
      <li>
        <strong>IM4</strong> and <strong>IM5</strong> are dashes. The preset's Max order is 3, so no order above 3 was
        measured. The lines above 20 kHz are outside the product limit and are not counted.
      </li>
      <li>
        At 1 V the same sweep reads <strong>IMD 0.50 %</strong> (998 mV output). The SMPTE sweep of Example 1 read
        1.63 % on the same DUT at the same peak drive. The two standards differ, so the figures differ.
      </li>
    </ul>

    <h3>Example 4: clipping and Stop when IMD exceeds</h3>
    <p>
      <strong>Set up:</strong> choose <strong>Solid state clipping</strong>. Pick SMPTE. Set <strong>Steps per
      octave</strong> to 3 and <strong>Averages per point</strong> to 2. Tick <strong>Stop when IMD exceeds</strong> and
      leave it at 1 %. Run the sweep.
    </p>
    <ManualShot
      shot="imd-stop"
      :width="1354"
      :height="706"
      alt="The IMD sweep on the solid-state clipping model. An amber line above the chart reads: Stopped at 0.788 Vrms, IMD 6.736 percent on L exceeded 1 percent. The IMD line wanders near 0.001 percent, then shoots up to 6.7 percent at the last point."
      caption="The sweep stops at the first point over 1 %, and keeps that point."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        The amber line above the chart says why the run ended: "Stopped at 0.788 Vrms: IMD 6.736 % on L exceeded 1 %."
      </li>
      <li>
        The curve stays near 0.001 % almost to the rail. It reads 0.0005 % at 0.304 V. Then the amplifier clips. The
        last point, at 775 mV out, reads 6.74 %.
      </li>
      <li>
        That last point is kept. It is the one that shows where the amplifier gave up. The DUT was driven one step past
        the threshold to find it.
      </li>
      <li>
        The orders are odd only: IM3 is 5.41 % and IM5 is 4.02 %, while IM2 and IM4 stay near 0.0001 %. Symmetric
        clipping makes odd products.
      </li>
      <li>
        The status strip reads "30 / 30 · 30 points" because the run ended normally. The line on the right says how
        many points were measured: 29.
      </li>
    </ul>

    <h3>Example 5: crossover distortion</h3>
    <p>
      <strong>Set up:</strong> choose <strong>Class AB crossover</strong>. Pick SMPTE. Set <strong>Steps per
      octave</strong> to 3 and <strong>Averages per point</strong> to 2. Leave <strong>Stop when IMD exceeds</strong>
      off. Run the sweep. In the picture a point is pinned at 304 mV. That is the dashed line.
    </p>
    <ManualShot
      shot="imd-classab"
      :width="1354"
      :height="706"
      alt="The IMD sweep on the Class AB crossover model. The IMD and IM3 lines rise from about 0.1 percent at 1 millivolt to a peak near 10 percent at about 25 millivolts, then fall to 0.0018 percent at 1 volt. The blue IM2 line stays far lower."
      caption="Class AB crossover: IMD rises, peaks, then falls as the level goes up."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        IMD <em>falls</em> as the level rises. Above the peak it drops from about 10 % near 25 mV. It reads 0.064 % at 304 mV and 0.0018 % at 1 V.
      </li>
      <li>
        At low level the DUT sits in the dead zone around zero. The gain there is −1.94 dB at 1 mV. It is back to −0.01 dB at 0.117 V.
      </li>
      <li>
        The orders are odd. At 17 mV, IM3 is 7.35 % and IM5 is 0.78 %, while IM2 is 0.002 %.
      </li>
      <li>
        On the left, IMD climbs from 0.065 % at 1 mV to 1.75 % at 6.7 mV. The dead zone matters more the smaller the
        signal.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> this is the opposite of the triode. A figure quoted at one level means little for
      a crossover. Always look at the curve. This is also where <strong>Only from level</strong> helps. It keeps a stop threshold from firing on the high figures at the bottom.
    </p>

    <h3>Example 6: the DIM comb</h3>
    <p>
      <strong>Set up:</strong> choose <strong>SE triode</strong>. Pick <strong>DIM 3.15 kHz square + 15 kHz (4:1)</strong>.
      Set <strong>Steps per octave</strong> to 3 and <strong>Averages per point</strong> to 2. Run the sweep. Click the
      chart near 0.3 V. Open the <strong>Live sweep</strong> tab.
    </p>
    <ManualShot
      shot="imd-dim-live"
      :width="1354"
      :height="474"
      alt="The Live sweep tab for a DIM sweep at 304 millivolts. The low tone reads minus 11.64 dBV and the high tone minus 24.33 dBV. IMD is 0.55 percent, IM2 0.52, IM3 0.0033, IM4 0.17 and IM5 0.0036 percent. The spectrum preview shows a crowd of lines between 1 and 60 kilohertz."
      caption="DIM on the SE triode: the comb and its products at 304 mV."
    />
    <p><strong>What it shows:</strong></p>
    <ul>
      <li>
        The generator is at 304 mV (−10.34 dBV). The <strong>High tone</strong>, the 15 kHz sine, reads −24.33 dBV. That
        is 13.98 dB down. The <strong>Low tone</strong> reads −11.64 dBV. That is the square's 3.15 kHz fundamental, 1.29 dB
        down.
      </li>
      <li>
        The spectrum is a crowd of lines. The square's own harmonics are at 3.15, 9.45, 15.75, 22.05 and 28.35 kHz. The
        products fan out from the 15 kHz sine.
      </li>
      <li>
        <strong>IMD</strong> is 0.55 %. <strong>IM2</strong> is 0.52 % and <strong>IM4</strong> is 0.17 %. <strong>IM3</strong>
        and <strong>IM5</strong> are small. A single-ended triode makes even-order products.
      </li>
      <li>
        The sweep reads the comb's own sine-equivalent level, not the two-tone formula. The conventions are in
        <em>The DIM test</em> above.
      </li>
    </ul>

    <h2>Reading it</h2>
    <p>The examples above show the shapes you will meet. Here is how to read each one.</p>
    <ul>
      <li>
        <strong>The orders tell you the kind of nonlinearity.</strong>
        <ul>
          <li>
            Even orders (IM2, IM4) mean an asymmetric stage, such as a single-ended triode. See Example 1.
          </li>
          <li>
            Odd orders (IM3, IM5) mean a symmetric one. That covers clipping (Example 4), compression (Example 2) and
            crossover (Example 5).
          </li>
        </ul>
      </li>
      <li>
        <strong>A smooth nonlinearity gives straight lines on this chart.</strong> The SMPTE reference is the carrier,
        which grows 1 dB per dB. A product of order <em>k</em> grows <em>k</em> times as fast in dB. So IM<em>k</em>
        climbs <em>k</em> − 1 dB per dB. The triode shows 1.00 for IM2 and 1.91 for IM3. A slope that is steeper than
        that is a threshold. A slope that is flatter is the analyzer's floor.
      </li>
      <li>
        <strong>A wall means clipping.</strong> IMD sits low, then shoots up over one or two steps (Example 4). The
        level just under the wall is the DUT's usable limit. <strong>Stop when IMD exceeds</strong> finds that wall
        without driving the DUT far past it.
      </li>
      <li>
        <strong>IMD that falls as the level rises means crossover distortion.</strong> Quote the curve, not one level
        (Example 5).
      </li>
      <li>
        <strong>A falling Magn trace means the gain is not constant.</strong> Compression and clipping both do it
        (Example 2). On the dB axis the IMD trace then bends with the gain.
      </li>
      <li>
        <strong>Watch the left end of the chart.</strong> Where a trace stops falling and wanders, you are measuring the
        analyzer, not the DUT. Turn on the <strong>Noise</strong> trace to see the floor. More averages per point, or
        more drive, buys headroom there.
      </li>
      <li>
        <strong>SMPTE and CCIF read different numbers for the same DUT.</strong> At the same peak drive, the triode read 1.63 % with SMPTE and 0.50 % with CCIF. See Examples 1 and 3. That is not an error. Quote the standard with every
        figure.
      </li>
      <li>
        <strong>A product left out is missing, not zero.</strong> Check the product band limit. For CCIF 19 + 20 kHz the
        21 kHz product is outside the default 20 kHz limit. Widen the limit if you want it counted.
      </li>
      <li>
        <strong>A flagged point is a warning, not a result.</strong> Look for the amber ring and the star. Run the sweep
        again before you trust a flagged point.
      </li>
    </ul>
    <p>
      The simulator pages hold the shapes of each model:
      <button type="button" class="manual-link" @click="showPage('sim-triode')">Triode single-ended</button>,
      <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB crossover</button>,
      <button type="button" class="manual-link" @click="showPage('sim-solid-state')">Solid state clipping</button> and
      <button type="button" class="manual-link" @click="showPage('sim-compressor')">Compressor</button>.
      For the single-tone version of this measurement, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
    </p>

    <h2>Saving and exporting</h2>
    <p>
      <strong>Save sweep result</strong> in the measurement bar stores the run in the History tab. See
      <button type="button" class="manual-link" @click="showPage('saving')">Saving and exporting</button>.
    </p>
    <ul>
      <li>
        A saved result stores one capture per level. The IMD figures are metric rows:
        <code>imd_percent</code>, <code>im2_percent</code> and so on, and both level conventions.
      </li>
      <li>
        The CSV leads with the sine-equivalent generator level in volts. Then come these columns for each channel: the output on both conventions, the power, the magnitude, IMD, IM2 to IM5 and the noise.
      </li>
      <li>
        <code>im6_percent</code> up to the highest order any point measured follow. Those columns exist only when Max
        order is above 5. A point that measured fewer orders leaves its cells empty.
      </li>
      <li>
        Percentages are written to six significant figures. A small one reads like <code>9.12346E-05</code>. Any
        spreadsheet takes that.
      </li>
      <li>A stored result overlays on this chart from the History tab, like any sweep.</li>
      <li>
        This screen has no <strong>Import sim…</strong> button. A LTspice or QSPICE run cannot be loaded as an IMD
        sweep.
      </li>
    </ul>

    <h2>Against the simulator</h2>
    <p>
      The simulated DUT models with a nonlinear stage show IMD. The DUT sits on the left channel only. The right channel
      always reads the floor.
    </p>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB crossover</button>:
        distortion that grows as the level falls.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('sim-solid-state')">Solid state clipping</button>:
        flat, then a wall near the rail.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('sim-triode')">Triode single-ended</button>:
        rising with level.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('sim-compressor')">Compressor</button>:
        the one model where SMPTE and CCIF disagree.
      </li>
      <li>The <strong>Straight wire</strong> reads the analyzer's own floor.</li>
    </ul>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the sweep.
    </p>
    <ManualDiagram
      :chart="maths"
      label="The arithmetic of one point: the sine-equivalent level and ratio give the two tone levels. The record is windowed and transformed. Both tones and every product are measured, and the power sum of the products gives IMD and the per-order figures. The same measurements also give the sine-equivalent output, the gain, the power and the pair RMS."
      caption="The calculation behind one point, from the top down."
    />

    <h3>1. The two tone levels</h3>
    <p>
      The sweep's ladder is in <em>sine-equivalent</em> level, written <ManualMath tex="S" />. It is an rms-scaled
      amplitude. Let <ManualMath tex="r" /> be the amplitude ratio low : high, so <ManualMath tex="V_1=r\,V_2" />. Two
      in-phase sines peak at the sum of their peaks. The pair's peak is therefore
      <ManualMath tex="\sqrt2\,(V_1+V_2)" />, and making that equal the peak <ManualMath tex="\sqrt2\,S" /> of the
      single sine gives
    </p>
    <ManualMath display tex="V_1+V_2=S,\qquad V_1=\frac{r}{r+1}\,S,\qquad V_2=\frac{1}{r+1}\,S" />
    <ManualMath display tex="L_1=L_S+20\log_{10}\frac{r}{r+1},\qquad L_2=L_S+20\log_{10}\frac{1}{r+1}" />
    <p>
      For <ManualMath tex="r=4" /> that is <ManualMath tex="20\log_{10}0.8=-1.94" /> dB and
      <ManualMath tex="20\log_{10}0.2=-13.98" /> dB. For <ManualMath tex="r=1" /> it is
      <ManualMath tex="20\log_{10}0.5=-6.02" /> dB each. The pair's true RMS is a different number:
    </p>
    <ManualMath display tex="V_{\mathrm{pair}}=\sqrt{V_1^{2}+V_2^{2}},\qquad r=1:\ \ \frac{V_{\mathrm{pair}}}{S}=\frac{1}{\sqrt2}\ \Rightarrow\ -3.01\ \mathrm{dB}\ \ (50\ \%\ \text{of the power})" />

    <h3>2. One record</h3>
    <p>
      Every point is analysed at a fixed sample rate <ManualMath tex="f_s" /> and record length <ManualMath tex="N" />:
      192 kHz and 131072 points where the bench has 192 kHz. The window is Hann. Otherwise the sweep keeps the same bin
      width at a rate the bench does have.
    </p>
    <ManualMath display tex="\Delta f=\frac{f_s}{N}=\frac{192\,000}{131\,072}=1.4648\ \mathrm{Hz}" />
    <p>
      Before the sweep, each tone is snapped to the nearest coherent frequency <ManualMath tex="k\,\Delta f" />, where
      <ManualMath tex="k" /> shares no factor with <ManualMath tex="N" /> (so <ManualMath tex="k" /> is odd for a
      power-of-two <ManualMath tex="N" />). Each tone then falls on exactly one bin with no leakage. SMPTE's 60 Hz
      becomes bin 41. The two window sums and the two normalisations are the same as on
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">THD vs frequency</button>:
    </p>
    <ManualMath display tex="A=\frac{2\,|X_k|}{S_1},\quad V_{\mathrm{rms}}=\frac{A}{\sqrt2},\qquad S_{xx}(f_k)=\frac{2\,|X_k|^{2}}{f_s\,S_2}\ \ [\mathrm{V^2/Hz}]" />

    <h3>3. Measuring a tone or a product</h3>
    <p>
      Both tones and every product go through one routine, the one that measures a harmonic on the THD screens. So an
      IMD figure and a THD figure from the same record agree about every bin. For an expected bin
      <ManualMath tex="k" /> it works in four steps. It searches ±2 bins for the peak <ManualMath tex="\hat k" />. It
      estimates the local noise density <ManualMath tex="\hat N" /> as 1 ÷ ln 2 times the median of 24 bins either
      side, starting 7 bins away. It believes the peak only if it stands 6 dB above that floor. It then sums the power
      over ±3 bins and takes the floor off:
    </p>
    <ManualMath display tex="P=\sum_{j=-3}^{3} S_{xx}(f_{\hat k+j})\,\Delta f\;-\;7\,\hat N\,\Delta f,\qquad V=\max\!\Big(\sqrt{\max(P,0)},\ \ 0.1\sqrt{7\,\hat N\,\Delta f}\Big)" />
    <p>
      The second term keeps <ManualMath tex="V" /> finite and 20 dB under the floor, so dBV and dBc stay defined. The
      derivation of each step is in section 2 of the THD-vs-frequency Advanced text.
    </p>

    <h3>4. Where the products are</h3>
    <p>
      Let <ManualMath tex="b_1" /> and <ManualMath tex="b_2" /> be the <em>located</em> bins of the two tones, after the
      search above. Products are formed from those bins in whole bins, so a tone that snapping or drift moved by one
      bin still has its products land where they are. With <ManualMath tex="N_{\max}" /> the Max order:
    </p>
    <ManualMath display tex="\text{SMPTE / DIN:}\quad k_{n}^{\pm}=b_2\pm n\,b_1,\quad n=1,\dots,N_{\max}-1\quad(\text{order }n+1)" />
    <ManualMath display tex="\text{CCIF / ITU-R:}\quad k_{m,n}=|m\,b_1-n\,b_2|,\quad m,n\ge 1,\quad m+n=\text{order}\in\{2,\dots,N_{\max}\}" />
    <p>
      An order <ManualMath tex="n" /> of SMPTE holds two products. An order <ManualMath tex="n" /> of CCIF holds
      <ManualMath tex="n-1" /> products. A product is counted only if it passes three tests:
    </p>
    <ul>
      <li>its bin is above 0 and at or below the product band limit, <ManualMath tex="\lfloor f_{\max}/\Delta f\rceil" />;</li>
      <li>it is more than 3 bins from both tones, so no tone's own skirt is counted as a product;</li>
      <li>no earlier product already sits on the same bin.</li>
    </ul>
    <p>
      A product that fails the first test is left out, never counted as zero. Check the table. For 19 + 20 kHz CCIF at
      order 3 the products are <ManualMath tex="|19-20|=1" />, <ManualMath tex="|2\times 19-20|=18" /> and
      <ManualMath tex="|19-2\times 20|=21" /> kHz. The 21 kHz one is above a 20 kHz limit. For DIM, SMPTE at order 5 gives
      <ManualMath tex="15\pm 3.15\,n" /> for <ManualMath tex="n=1,\dots,4" />, which is 11.85, 18.15, 8.7, 21.3, 5.55,
      24.45, 2.4 and 27.6 kHz. All eight are below 30 kHz.
    </p>

    <h3>5. The IMD figure</h3>
    <p>The reference depends on the method:</p>
    <ManualMath display tex="V_{\mathrm{ref}}=\begin{cases}V_2 &amp; \text{SMPTE / DIN (the carrier)}\\[2pt] \sqrt{V_1^{2}+V_2^{2}} &amp; \text{CCIF / ITU-R (the RMS sum of both tones)}\end{cases}" />
    <p>
      Let <ManualMath tex="\mathcal P_k" /> be the accepted products of order <ManualMath tex="k" />, each measured as
      <ManualMath tex="V_p" /> in section 3. The per-order figure and the total are power sums over the reference:
    </p>
    <ManualMath display tex="\mathrm{IM}_k=\frac{\sqrt{\sum_{p\in\mathcal P_k}V_p^{2}}}{V_{\mathrm{ref}}},\qquad \mathrm{IMD}=\frac{\sqrt{\sum_{p}V_p^{2}}}{V_{\mathrm{ref}}}=\sqrt{\sum_k \mathrm{IM}_k^{2}}" />
    <ManualMath display tex="\mathrm{IM}_{6+}=\sqrt{\sum_{k\ge 6}\mathrm{IM}_k^{2}},\qquad \text{percent}=100\,\mathrm{IMD},\qquad L_{\mathrm{dB}}=20\log_{10}\mathrm{IMD}+G" />
    <p>
      <ManualMath tex="G" /> is the gain of section 6. It is added only on the dB axis, as on the THD screens. An order
      with no accepted product is absent, not zero. The per-order list stops at the first absent order. Each product
      also carries its own level in dBV and in dBc against <ManualMath tex="V_{\mathrm{ref}}" />.
    </p>
    <p>
      The reference is the app's own convention, taken from the QA403 tutorial's hand calculation. Referencing one tone
      instead reads <ManualMath tex="+3.01" /> dB higher for equal tones. Referencing the plain sum
      <ManualMath tex="V_1+V_2" /> reads <ManualMath tex="-3.01" /> dB lower.
    </p>

    <h3>6. The other columns</h3>
    <p>
      The measured output's sine-equivalent level is the same sum as in section 1, taken on the measured tones. The gain
      is its difference from the generator's level. The power is that sine into the Load <ManualMath tex="R" />:
    </p>
    <ManualMath display tex="L_{S,\mathrm{out}}=20\log_{10}(V_1+V_2),\qquad G=L_{S,\mathrm{out}}-L_{S,\mathrm{gen}},\qquad P=\frac{(V_1+V_2)^{2}}{R}" />
    <p>
      The noise floor trace comes from the generator-off record, taken once per pair of input and output range. For the set <ManualMath tex="B" />
      of bins in the Bandwidth, with <ManualMath tex="V_k" /> the rms amplitude of bin <ManualMath tex="k" /> (the level the
      dBV spectrum shows):
    </p>
    <ManualMath display tex="\text{noise}\ [\%]=100\,\frac{\tfrac{1}{|B|}\sum_{k\in B}V_k}{V_1+V_2}" />
    <p>
      It is a mean of amplitudes, not a band-integrated power. The lower edge of the band is held a few bins above DC.
    </p>

    <h3>7. The tone-spacing limit</h3>
    <p>
      A product's skirt must not sit inside a tone's own window lobe. Each measurement spans ±3 bins, plus the ±2-bin
      peak search, so the smallest spacing the analysis accepts is
    </p>
    <ManualMath display tex="\min(b_1,\ b_2-b_1)\ \ge\ 2\times 3+2=8\ \text{bins}\ =\ 8\,\Delta f=11.7\ \mathrm{Hz}" />
    <p>
      Below that the analysis returns no result at all, and the panel refuses the pair first. SMPTE's 60 Hz is 41 bins,
      far clear. At a 4096-point FFT at 192 kHz it would be 1.3 bins, which is why the sweep fixes its resolution.
    </p>

    <h3>8. The DIM comb</h3>
    <p>
      The square is its odd harmonics up to the corner <ManualMath tex="f_c=30\ \mathrm{kHz}" />. Their count is
    </p>
    <ManualMath display tex="M=\Big\lfloor\frac{f_c/f_1+1}{2}\Big\rfloor=\Big\lfloor\frac{9.52+1}{2}\Big\rfloor=5" />
    <p>
      A square truncated to <ManualMath tex="M" /> odd terms overshoots the ideal one. Per unit fundamental amplitude,
      its peak is the partial sum of <ManualMath tex="\sin(nx)/n" /> at its first maximum, <ManualMath tex="x=\pi/2M" />:
    </p>
    <ManualMath display tex="p_M=\sum_{k=0}^{M-1}\frac{\sin\!\big((2k+1)\pi/2M\big)}{2k+1},\qquad p_5=0.928598" />
    <p>
      The composite peak is the square's peak plus the sine's, whatever their relative phase, because the square's flat
      top lets the sine reach its own peak somewhere on it. With <ManualMath tex="s=1/(r+1)" /> and sine-equivalent
      level <ManualMath tex="S" />, the tones are
    </p>
    <ManualMath display tex="A_{\sin}=s\,S,\qquad A_1=\frac{r\,s\,S}{p_M},\qquad A_n=\frac{A_1}{n}\ \ (n=3,5,7,9)\ \text{at}\ -90^\circ" />
    <p>
      The peak is <ManualMath tex="p_M A_1+A_{\sin}=(r+1)\,s\,S=S" />. For <ManualMath tex="r=4" /> the sine is
      <ManualMath tex="20\log_{10}0.2=-13.98" /> dB and the square's fundamental is
      <ManualMath tex="20\log_{10}(0.8/0.928598)=-1.29" /> dB. The −90° phase matters. A square is a sum of
      <em>sines</em>, and the generator sums cosines. At phase 0 the same amplitudes make a spike train with a crest
      factor 5.69 dB worse.
    </p>
    <p>
      The measured level reads the comb as a comb. The analysis reports the square's fundamental
      <ManualMath tex="V_{\mathrm{low}}" /> and the sine <ManualMath tex="V_{\mathrm{high}}" />:
    </p>
    <ManualMath display tex="L_{S,\mathrm{out}}=20\log_{10}\big(p_M V_{\mathrm{low}}+V_{\mathrm{high}}\big)\quad\text{not}\quad 20\log_{10}(V_{\mathrm{low}}+V_{\mathrm{high}})" />
    <p>
      The two-tone formula would read the fundamental as if it were the square's peak. At 4:1 with five harmonics it
      is high by <ManualMath tex="20\log_{10}\dfrac{0.8/0.928598+0.2}{1}=0.52" /> dB.
    </p>
    <p>
      The output range is chosen from the tones' <em>summed</em> amplitudes, without their phases. For the comb that sum
      sits above its real peak by the factor
    </p>
    <ManualMath display tex="F=s+\frac{r\,s}{p_M}\sum_{k=0}^{M-1}\frac{1}{2k+1}=1.7398,\qquad 20\log_{10}F=4.81\ \mathrm{dB}" />
    <p>
      so the highest sine-equivalent level the bench can play under DIM is its ceiling divided by
      <ManualMath tex="F" />. That is about 4.5 V on a QA403. The highest tone the comb plays is
      <ManualMath tex="(2M-1)f_1=28.35" /> kHz, which must lie below 98 % of Nyquist:
    </p>
    <ManualMath display tex="f_s\ \ge\ \frac{28\,350}{0.49}=57.9\ \mathrm{kHz}" />
    <p>
      No odd square harmonic can land on a product. The ratio 15 ÷ 3.15 is not an odd integer. The nearest approach is
      750 Hz, which is 512 bins.
    </p>

    <h3>9. Output-referred levels, the stop and the retake</h3>
    <p>
      In the two output modes the target is a sine-equivalent level at the DUT's output. A power target
      <ManualMath tex="P" /> into <ManualMath tex="R" /> becomes a voltage first, and the generator level follows from
      the measured gain:
    </p>
    <ManualMath display tex="V_{\mathrm{target}}=\sqrt{P\,R},\qquad L_{\mathrm{gen}}=L_{\mathrm{target}}-G" />
    <p>
      Each point starts from the previous point's gain and is corrected until it lands within 0.2 dB, in up to three
      passes. A DUT that cannot reach 80 % of the target at the generator's ceiling stops the sweep.
    </p>
    <p>
      The stop rule compares each point's IMD with the threshold <ManualMath tex="T" />, but only at points whose ladder
      level is at or above the <em>Only from level</em> floor. The first point with
      <ManualMath tex="\mathrm{IMD}\gt T" /> is kept and the sweep ends.
    </p>
    <p>
      A point is retaken once if any of three checks fails. First, no received chunk or assembled block was dropped
      while the record filled. Second, the capture did not complete on less audio than its own stimulus could deliver.
      Third, the loudest line found is one of the two tones, within the larger of 1 % and two bins:
    </p>
    <ManualMath display tex="|f_{\mathrm{found}}-f_{\mathrm{played}}|\ \le\ \max(0.01\,f_{\mathrm{played}},\ 2\,\Delta f)" />
  </div>
</template>
