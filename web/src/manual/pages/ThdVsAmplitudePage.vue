<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>THD vs amplitude</h1>

    <p>
      The other axis of the same measurement: one fixed frequency, with the generator level stepped
      from quiet to loud. It is how you find an amplifier's clipping knee, its usable output power
      at a chosen distortion figure, and whether distortion falls with level (noise-limited) or
      rises with it (genuinely nonlinear).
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
      At each level the generator plays one tone, and one capture is analysed for the fundamental
      and its harmonics — the same per-point data as the frequency sweep: THD, D2 through D5, D6+,
      THD+N, SNR, the fundamental level, and optionally the generator-off residual. The x axis is the level
      rather than the frequency, and can be read as the DUT's output voltage, its output power, or
      the voltage that went in. How a tone's amplitude is measured, how the harmonics become THD,
      D2–D5 and D6+, and what the percent and dB axes each mean are set out under
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>; all of it applies here unchanged.
    </p>
    <p>
      The knee is the point of the whole plot. Below it, THD is usually flat or falling; at it, the
      trace turns sharply upward within a fraction of a volt. Reading across from a chosen
      distortion figure — 1% is the classic — to the output-power axis gives the rated power.
    </p>
    <p>
      <strong>SINAD against output level</strong> is the same run read the other way up: pick
      <strong>SINAD</strong> under <strong>Units</strong> and the chart draws
      <code>−20·log10(THD+N)</code> in dB, upward being better, against whichever x axis is selected.
      Nothing extra is measured; the figure is worked out from each point's THD+N, and it is also a
      column of the readings table, of a report's table and of the CSV (<code>sinad_db</code>).
    </p>

    <h2>Running it</h2>
    <p>
      <strong>Run sweep</strong> walks the levels once and stops. <strong>Cancel</strong> stops
      early and keeps the points measured so far. <strong>Clear</strong> discards them, and is
      disabled while a sweep runs. A sweep armed with <strong>Stop when THD exceeds</strong> ends
      itself at the first point over that figure, keeps that point, and says so in amber under the
      progress line.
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

    <h2>Sweeping at the DUT's output</h2>
    <p>
      In the two output modes each point's generator level is found on the measured output, so the
      x value of every point is a level the DUT really delivered. Before the first point the sweep
      probes once at the sweep's own frequency, starting at &minus;40 dBV and correcting upward, so a
      DUT of unknown gain is never hit with the full output while its gain is being found; the input
      range is predicted from the first target and then measured from the least sensitive range, as
      on the frequency sweep. After that every point starts from the gain the previous one measured,
      and if it lands more than <strong>0.2 dB</strong> from its target it is measured again with a
      corrected generator level, up to <strong>three</strong> passes. The correction follows how much
      the output actually moved for the last change of drive, not the gain alone: near the clip an
      amplifier's output barely moves however hard it is driven, and correcting on gain would keep
      a point labelled 8 W that measured 3.6 W. So points well below the knee take one capture and
      the points at and past it take two or three, which the estimate allows for.
    </p>
    <p>
      The sweep ends at the <strong>generator ceiling</strong>. If the DUT comes back within 80 % of
      a target there (in the target's own quantity, so 0.97 dB short for a power and 1.94 dB for a
      voltage) the point is kept at the level it reached and the sweep stops after it, saying so in
      amber. Short of 80 % the point is not kept &mdash; it is not the level asked for &mdash; and the
      amber line says how far the DUT got. At the other end, a DUT with so much gain that the first
      target would need the generator below 1 mV is refused before anything is played, with the
      message naming the lever: set the level at the DUT's input instead.
    </p>
    <p>
      The mode, the ends and the unit are saved with the measurement and with every result, and the
      report's settings table names the level as DUT output.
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
          <td>Frequency (Hz)</td>
          <td>
            The one frequency every point is measured at — 1 kHz for a comparable number, or
            somewhere near the bottom of the band where an output transformer saturates first.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            Where the ladder's ends are given. <strong>Generator voltage</strong> steps the drive
            itself, which is what this screen always did. <strong>DUT output voltage</strong> and
            <strong>DUT output power</strong> step the level at the DUT's <em>output</em> instead
            &mdash; "10 mW to 2 W into 8 &Omega;", the way a datasheet's THD-vs-power curve is
            drawn &mdash; and the generator level of every point is searched for. See
            <em>Sweeping at the DUT's output</em> below for how, and what it costs.
          </td>
        </tr>
        <tr>
          <td>Start / End (V)</td>
          <td>
            In generator mode, the generator voltage range, stepped upward from Start. The output
            stage cannot produce more than the bench's top output range (7.9 V on a QA403), so that
            is the ceiling.
          </td>
        </tr>
        <tr>
          <td>Start / End and Unit (output modes)</td>
          <td>
            The DUT-output range, in V, mV or dBV &mdash; or W or mW in output-power mode. The
            generator ceiling does not apply here: what bounds the run is what the DUT can reach.
            Each output mode keeps its own pair and its own unit, so switching mode brings back
            what that mode was last set to.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            Points per doubling of the quantity the ends are in: per doubling of voltage in the
            voltage modes, per doubling of <em>power</em> in output-power mode (3 dB rather than
            6 dB a step). Raise it to resolve the knee finely; the estimate underneath updates as
            you type.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            The amplifier's load. Always relevant here, because the chart's output-power axis is
            computed from it. Shared with every other screen's power figures.
          </td>
        </tr>
        <tr>
          <td>Left / Right</td>
          <td>Which inputs are analysed at each point.</td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded.</td>
        </tr>
        <tr>
          <td>Measure noise floor first</td>
          <td>
            Captures a generator-off record for each input range the sweep uses, giving the residual
            the distortion traces sit above. See the note below on why there can be more than one.
          </td>
        </tr>
        <tr>
          <td>Bandwidth</td>
          <td>
            The band this sweep's noise figures are read over: the <strong>noise floor</strong>,
            <strong>THD+N</strong> and <strong>SNR</strong> traces, and nothing else.
            <strong>20 Hz &ndash; 20 kHz</strong>, <strong>20 Hz &ndash; 80 kHz</strong>, or
            <strong>Custom</strong>, which shows two boxes for the edges. It does <em>not</em> bound
            the harmonics, unlike the same control on the FFT screen: a sweep measures those up to
            Nyquist, because bounded at 20 kHz every harmonic of a point above about 7 kHz would be
            out of band and THD would read exactly zero from there up. So THD, D2&ndash;D5 and D6+
            do not move when you widen it, and the three band figures do. The lower edge is also held clear of
            DC: a window spreads the input's DC offset over its own main lobe, so a band cannot
            start closer than a few bins from 0 Hz. That costs nothing at a long record &mdash; 20 Hz
            is bin 14 of a 131072-point FFT &mdash; but an adaptive sweep's short records at the top
            have 23 or 47 Hz bins, where the band really does start at about 120 or 235 Hz whatever
            you ask for. It is this sweep's own setting, saved and restored with the measurement; before
            2026-10-14 a sweep used whatever band the FFT screen had been left on, which no stored
            result could say afterwards.
          </td>
        </tr>
        <tr>
          <td>Stop when THD exceeds … %</td>
          <td>
            Ends the sweep as soon as a measured channel reads more than this THD, instead of
            driving on to the end voltage. The point that crossed the threshold is kept — it is the
            one that says where the amplifier gave up — which also means the DUT is driven one step
            past the figure. Off, the sweep runs to its end voltage. The threshold is saved with the
            measurement type and with every result.
          </td>
        </tr>
        <tr>
          <td>Only from level</td>
          <td>
            Shown while the threshold is armed. The threshold is tested only from this level up, in
            the same quantity as the sweep's own ends &mdash; generator volts in generator mode, the output unit in the two output modes. The points below it are
            measured and kept as usual but cannot end the sweep: at the bottom of a wide sweep the
            THD figure is limited by noise and can read high long before the DUT is anywhere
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
      There is no resolution choice on this screen: every point is analysed at a fixed
      192 kHz / 131072 points, because the harmonic analysis needs the fundamental several bins up
      and one frequency does not benefit from adapting anything.
    </p>

    <h2>What the views show</h2>
    <p>
      The chart, readings table and per-point previews are exactly those of the frequency sweep —
      the trace at the cursor, the full readings underneath, and the spectrum and waveform of the
      selected point in the drawer's Live sweep tab. The previews earn their keep here: at the knee they show the
      waveform flattening, which is the difference between a real clipping measurement and a number
      that merely got large.
    </p>

    <h2>Display panel</h2>
    <p>
      Identical to the frequency sweep's, plus one control it does not have:
    </p>
    <table>
      <tbody>
        <tr>
          <td>X axis</td>
          <td>
            <strong>Output voltage</strong> and <strong>Output power</strong> are what the DUT
            delivered — the axes to quote a rated power from.
            <strong>Input voltage</strong> is what it was driven with, which is the axis to use when
            comparing against a source's own limits or when the DUT's gain is what you are studying.
            It sits at the top of the range section — the rail's <strong>Voltage</strong> item — whose title and From/To fields follow
            whichever axis is selected, each remembering its own window while the measurement is
            open. Saving keeps the selected axis' window; the other two open on their defaults.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Zooming</h2>
    <p>
      Drag a box to zoom both axes; double-click or press <strong>Reset zoom</strong> to return to
      the display panel's window. <strong>Back</strong> steps out one zoom at a time, and
      <strong>Set axis</strong> writes the zoomed window into the display panel. Zooming into the knee is the usual move — it occupies a small part
      of a sweep that spans several decades of level.
    </p>

    <div class="manual-note">
      <p>
        The analyzer's own noise floor depends on its input range — about 35 dB between the
        quietest and the 24 dBV range on a QA403 — so the noise trace is measured on the range each
        point was captured on. The first point on a new range is followed by a generator-off
        capture of that range's floor, which is why a sweep pauses briefly where the range steps up,
        and why the trace steps there too: that step is the analyzer, not the DUT. It used to be one
        capture before the sweep, which read low at the top of a wide sweep.
      </p>
    </div>

    <p>
      For the frequency axis at one level, see
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>.
    </p>
  </div>
</template>
