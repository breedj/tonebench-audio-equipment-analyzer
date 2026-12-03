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

    <h2>Running it</h2>
    <p>
      <strong>Run sweep</strong> walks the levels once and stops. <strong>Cancel</strong> stops
      early and keeps the points measured so far. <strong>Clear</strong> discards them, and is
      disabled while a sweep runs. A sweep armed with <strong>Stop when THD exceeds</strong> ends
      itself at the first point over that figure, keeps that point, and says so in amber under the
      progress line.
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
          <td>Frequency (Hz)</td>
          <td>
            The one frequency every point is measured at — 1 kHz for a comparable number, or
            somewhere near the bottom of the band where an output transformer saturates first.
          </td>
        </tr>
        <tr>
          <td>Start / End (V)</td>
          <td>
            The generator voltage range, stepped upward from Start. The output stage cannot produce
            more than 7.9 V, so that is the ceiling.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            Points per doubling of voltage. Raise it to resolve the knee finely; the estimate
            underneath updates as you type.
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
      selected point in the left rail. The previews earn their keep here: at the knee they show the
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
            It sits at the top of the range section, whose title and From/To fields follow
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
