<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>IMD vs amplitude</h1>

    <p>
      Two tones at once, stepped from quiet to loud, with the intermodulation between them plotted
      against level. A single-tone THD sweep measures what an amplifier does to a tone's own
      harmonics; a two-tone test measures what it does to two signals that are present together,
      which is what music is. It is also the only distortion test that works on a DUT whose
      harmonics fall outside the band — a class-D amplifier's output filter removes the harmonics of
      a 10 kHz tone, but the products of 19 + 20 kHz land at 1 kHz and 18 kHz, well inside it.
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

    <h2>What it measures</h2>
    <p>
      Two conventions, chosen by the <strong>Method</strong> control, and a figure is meaningless
      without saying which:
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
          <td>A large low tone f1 and a small high carrier f2, 4:1 (12 dB apart)</td>
          <td>The sidebands f2 ± n·f1: n = 1 is order 2, n = 2 is order 3, and so on</td>
          <td>The carrier f2 — by definition the small tone, which is why SMPTE figures run higher</td>
        </tr>
        <tr>
          <td>CCIF / ITU-R</td>
          <td>Two equal tones close together at the top of the band</td>
          <td>The difference products |m·f1 − n·f2| with m + n the order: f2 − f1 (2nd), 2f1 − f2 and 2f2 − f1 (3rd) …</td>
          <td>The RMS sum of both tones, √(V1² + V2²)</td>
        </tr>
      </tbody>
    </table>
    <p>
      In both cases IMD is the RMS sum of every counted product over the reference, in percent or
      dB, and each order's own contribution is plotted as its own trace (IM2, IM3 …). The sum
      products of a CCIF pair (around 39 kHz for 19 + 20 kHz) are not counted; they are out of band
      by definition, which is what the <strong>Product band limit</strong> enforces.
    </p>
    <p>
      The CCIF reference is a convention, not a correction: other analyzers reference a single tone
      (3 dB higher on the figure for equal tones) or the arithmetic sum V1 + V2 (3 dB lower). This
      app follows the QA403 tutorial's hand calculation — "the RMS sum of the highest in-band
      products over the RMS sum of the two tones". Compare like with like.
    </p>

    <h3>The sine-equivalent level</h3>
    <p>
      Every level on this screen — the Start and End of the sweep, the x axis, the power — is a
      <em>sine-equivalent</em> level: the level of a single sine whose peak equals the two-tone
      pair's peak. That is the convention the tutorial sets every IMD test up with ("the same peak
      voltage as the sine wave of the rated power"), and it is what makes a 1 V IMD sweep apply the
      same peak drive as a 1 V THD sweep. The arithmetic: with V1 = r·V2, a 4:1 pair sits at
      −1.94 dB and −13.98 dB below the sine-equivalent level, a 1:1 pair at −6.02 dB each. Every
      point also stores the pair's true RMS, √(V1² + V2²), which for equal tones is 3 dB below the
      sine-equivalent — the tutorial notes the QA40x's own "RMS power" tile reads 52 % of the
      sine-equivalent power for exactly this reason. It is the <code>output_rms_dbv</code> column of
      the CSV; the chart and its readings show the sine-equivalent level.
    </p>

    <h2>Running it</h2>
    <p>
      <strong>Run sweep</strong> walks the levels once and stops. <strong>Cancel</strong> stops
      early and keeps the points measured so far. <strong>Clear</strong> discards them, and is
      disabled while a sweep runs. A sweep armed with <strong>Stop when IMD exceeds</strong> ends
      itself at the first point over that figure, keeps that point, and says so in amber under the
      progress line. The IMD sweep has its own runner: a THD sweep's result stays on its own screen
      while this one runs, and vice versa.
    </p>
    <p>
      Once two points have been measured, the status bar adds how long is left — "about 2 min
      left" — from how long the points so far have actually taken. The estimate under the settings
      is the same figure worked out beforehand, and counts what a run spends outside its points as
      well: a noise floor for every input range the levels are predicted to use, and in an output
      mode the level search before the first point.
    </p>

    <h2>Points it could not trust</h2>
    <p>
      After every point the sweep checks how it was captured: that no audio was lost while the record
      filled, that the record can only hold the tone just played, and that the fundamental it found
      is that tone. A point that fails is measured again, once, which costs nothing on an ordinary
      run. If it fails again it is kept and <strong>flagged</strong>: an amber ring on the chart, a
      star beside the channel in the readings with the reason underneath, a <code>suspect</code>
      column in the CSV and a footnote in a report. Its figures are what was measured; the flag is
      what says not to lean on them. A point with no reading at all is not drawn, and the line under
      the chart says how many there were. A channel with nothing connected costs one retake for the
      whole sweep, not one per point, and a single flagged point does not trip the stop threshold —
      two in a row do.
    </p>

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
          <td>IMD preset</td>
          <td>
            A standard pair: <strong>SMPTE 60 Hz + 7 kHz (4:1)</strong>, <strong>DIN 250 Hz + 8 kHz
            (4:1)</strong>, <strong>CCIF/ITU-R 19 kHz + 20 kHz (1:1)</strong>, or <strong>CCIF 18.5 +
            19.5 kHz (1:1)</strong> — the variant some prefer so the high odd-order products do not
            fall on the even-order ones. A preset fixes the two tones, the ratio, the method and the
            order default (5 for SMPTE, 3 for CCIF, the QA40x's own). <strong>Custom</strong> frees
            them. <strong>DIM 3.15 kHz square + 15 kHz (4:1)</strong> is the transient test (IEC
            60268-3): a square band-limited at 30 kHz — its odd harmonics to 28.35 kHz — plus a sine,
            the same comb the FFT screen's DIM preset plays, built by one definition both screens
            share. Its level is the comb's sine-equivalent peak, its products are read by the SMPTE
            rule around the 15 kHz sine and counted to 30 kHz, and it needs a sweep rate above
            about 58 kHz for the square's top harmonic. Its end level stops 4.81 dB under the
            generator's ceiling: the output range is chosen from the tones' summed amplitudes,
            which for the comb sit that far above its real peak. Only the products around the sine
            are counted, not the full IEC DIM product set.
          </td>
        </tr>
        <tr>
          <td>Tone 1 / Tone 2 (Hz)</td>
          <td>The pair, low tone first. Editable under Custom only.</td>
        </tr>
        <tr>
          <td>Ratio (low:high)</td>
          <td>Amplitude of tone 1 over tone 2 — 4 for SMPTE/DIN, 1 for CCIF. Editable under Custom only.</td>
        </tr>
        <tr>
          <td>Method</td>
          <td>Which convention counts the products (see above). A preset sets it; you may override it for a custom pair.</td>
        </tr>
        <tr>
          <td>Max order</td>
          <td>
            The highest product order counted, 2 to 12. SMPTE 5 counts four sideband pairs; CCIF 3
            counts the 2nd-order difference tone and both 3rd-order products.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            Where the ladder's ends are given: <strong>Generator voltage</strong>, or the pair's
            sine-equivalent level at the DUT's output as <strong>DUT output voltage</strong> or
            <strong>DUT output power</strong>. In the output modes every point's generator level is
            searched for on the measured output, exactly as on
            <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">
              THD vs amplitude
            </button>: a probe at the start, then a prediction from the previous point and up to
            three passes to land within 0.2 dB. The target is sine-equivalent, like every level on
            this screen, so "1 W" means the pair's peak is that of a 1 W sine. The sweep stops at
            the generator ceiling, keeping a point that reached 80 % of its target and dropping one
            that did not.
          </td>
        </tr>
        <tr>
          <td>Start / End (V sine-eq.)</td>
          <td>
            In generator mode, the generator level range, stepped upward from Start, as
            sine-equivalent volts. The output stage cannot produce more than the bench's top output
            range (7.9 V on a QA403) at the pair's peak, so that is the ceiling.
          </td>
        </tr>
        <tr>
          <td>Start / End and Unit (output modes)</td>
          <td>
            The DUT-output range, sine-equivalent, in V, mV or dBV &mdash; or W or mW in
            output-power mode. Each output mode keeps its own pair and unit.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            Points per doubling of the quantity the ends are in &mdash; of power in output-power
            mode, of voltage otherwise. The estimate underneath updates as you type.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>The amplifier's load, for the output-power axis. Shared with every other screen's power figures.</td>
        </tr>
        <tr>
          <td>Left / Right</td>
          <td>Which inputs are analysed at each point. The pair plays on every enabled channel.</td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded.</td>
        </tr>
        <tr>
          <td>Bandwidth</td>
          <td>
            The band this sweep's <strong>noise floor</strong> trace is measured over.
            <strong>20 Hz &ndash; 20 kHz</strong>, <strong>20 Hz &ndash; 80 kHz</strong>, or
            <strong>Custom</strong>, which shows two boxes for the edges. It is this sweep's own
            setting, saved and restored with the measurement; before 2026-10-14 a sweep used
            whatever band the FFT screen had been left on. Not the same number as the product band
            limit below, which bounds which IMD products are counted &mdash; with one connection:
            clear the product limit and it falls back to this band's upper edge.
          </td>
        </tr>
        <tr>
          <td>Measure noise floor first</td>
          <td>Captures a generator-off record for each input range the sweep uses, giving the residual the traces sit above against the floor of the range each level was measured on.</td>
        </tr>
        <tr>
          <td>Product band limit (Hz)</td>
          <td>
            The highest product frequency counted — 20 kHz by default, the tutorial's "in-band
            products only". For CCIF 19 + 20 kHz that counts 18 kHz and omits 21 kHz; widen it to
            count the products above the band as well.
          </td>
        </tr>
        <tr>
          <td>Stop when IMD exceeds … %</td>
          <td>
            Ends the sweep as soon as a measured channel reads more than this IMD, instead of
            driving on to the end level. The point that crossed the threshold is kept — it is the
            one that says where the amplifier gave up — which also means the DUT is driven one step
            past the figure. Off, the sweep runs to its end level. The threshold is saved with the
            measurement type and with every result. Its counterpart on a distortion sweep is
            <strong>Stop when THD exceeds</strong>; both read the figure their own screen plots.
          </td>
        </tr>
        <tr>
          <td>Only from level</td>
          <td>
            Shown while the threshold is armed. The threshold is tested only from this level up, in
            the same quantity as the sweep's own ends &mdash; sine-equivalent generator volts in generator mode, the output unit in the two output modes. The points below it are
            measured and kept as usual but cannot end the sweep: at the bottom of a wide sweep the
            IMD figure is limited by noise and can read high long before the DUT is anywhere
            near giving up, which would otherwise stop the run on its first point. Each level mode
            keeps its own floor. Empty tests every point, which is what a sweep always did.
          </td>
        </tr>
        <tr>
          <td>Rest between points (s)</td>
          <td>
            Seconds the generator is <em>silenced</em> before every point after the first, so an
            amplifier and its load can cool between levels &mdash; worth it on a power sweep into a
            dummy load, where the top points are hard work. The status line reads
            <strong>Resting</strong> meanwhile. The capture delay still applies after the rest, as
            after any change of stimulus, and the estimate includes the rests. 0 is no rest.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      There is no resolution choice: every point is analysed at a fixed 192 kHz / 131072 points
      wherever the bench has 192 kHz, and otherwise at the same 1.465 Hz bin at a rate it does
      have, which puts SMPTE's 60 Hz spacing 41 bins apart either way. The analysis needs the two tones (and a tone
      and its nearest product) at least 8 bins apart, or the carrier's own window lobe would read as
      a sideband; the panel refuses a pair closer than that.
    </p>

    <h2>What the views show</h2>
    <p>
      The chart, readings table and per-point previews are the THD sweeps', with the traces renamed:
      <strong>IMD</strong> is the total, <strong>IM2</strong> through <strong>IM5</strong> each
      order's own contribution, <strong>IM6+</strong> everything from the sixth order up,
      <strong>Magn</strong> the sine-equivalent output over the generator's, and
      <strong>Noise</strong> the residual. The readings table's first column is the level on the
      chosen x axis. Its first line also carries <strong>Low tone</strong> and <strong>High
      tone</strong> — each tone's own measured level, in dBV — and <strong>Pair RMS</strong>, the
      pair's true RMS; under DIM the low tone is the square's fundamental. With a Max order above 5
      the second line lists <strong>IM6</strong> up to the highest order measured one by one, where
      the chart keeps them as the single IM6+ trace. The spectrum preview in the Live sweep tab shows the pair and its products at the selected
      point — for SMPTE the sidebands fanning out around the carrier, for CCIF the difference tones at
      1 kHz and 18 kHz.
    </p>

    <h2>Display panel</h2>
    <p>
      Identical to the THD-vs-amplitude screen's: the <strong>X axis</strong> choice between
      <strong>Output voltage</strong>, <strong>Output power</strong> and <strong>Input voltage</strong>
      (all sine-equivalent), the trace checkboxes under their IMD names, the units, the ranges and
      Autofit.
    </p>

    <h2>Saving and exporting</h2>
    <p>
      A saved result stores one capture per level with the IMD figures as metric rows (<code>imd_percent</code>,
      <code>im2_percent</code> … and both level conventions), and the CSV export leads with the
      sine-equivalent generator level in volts, then per channel the output on both conventions, the
      power, the magnitude, IMD, IM2 to IM5 and the noise, then <code>im6_percent</code> up to the
      highest order any point measured — those columns only exist when Max order is above 5, and a
      point that measured fewer orders leaves its cells empty. Percentages are written to six
      significant figures, so a small one reads like <code>9.12346E-05</code>, which any
      spreadsheet takes. A stored result overlays on this chart from the History tab like any
      sweep.
    </p>

    <h2>Against the simulator</h2>
    <p>
      The simulated DUT models with a nonlinear stage show it: <strong>Class AB crossover</strong>
      (distortion that grows as the level falls), <strong>Solid state clipping</strong> (flat, then
      a wall near the rail) and <strong>Triode single-ended</strong> (rising with level). The
      straight wire reads the analyzer's own floor. The DUT sits on the left channel only, so the
      right channel always reads the floor.
    </p>

    <p>
      For a spot reading on the FFT screen with the same presets, see
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>;
      for the single-tone sweep on the same axis, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-amplitude')">THD vs amplitude</button>.
    </p>
  </div>
</template>
