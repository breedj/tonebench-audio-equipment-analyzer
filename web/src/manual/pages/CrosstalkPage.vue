<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Crosstalk</h1>

    <p>
      How much of one channel leaks into the other, in dB against frequency. One channel — the
      <em>aggressor</em> — is driven with a tone stepped across the band; the other — the
      <em>victim</em> — is fed nothing, and whatever appears at its output is the crosstalk, quoted
      relative to the aggressor's own output at the same frequency. A good stereo amplifier reads
      −70 dB or better through the midband and worsens towards the top, where capacitive coupling
      between the channels rises 6 dB per octave.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-crosstalk')">
        the wiring diagram
      </button>
    </p>

    <h2>Wiring it</h2>
    <ul>
      <li>
        <strong>Drive the aggressor from the matching generator output</strong> — left output to the
        left channel's input, or right to right. Only the driven channel's generator plays; the
        other output is silent.
      </li>
      <li>
        <strong>Short the victim's input.</strong> An open input picks up the aggressor through the
        air and the cables and reads as crosstalk the amplifier does not have. A shorting plug is
        the honest condition, and it is what the published figures assume.
      </li>
      <li>
        <strong>Load both outputs</strong> at the rated impedance, and take both amplifier outputs
        back to the matching analyzer inputs: left output to the left input, right to right. Both
        inputs are always read — the curve is the ratio between them at each point, taken from one
        capture.
      </li>
    </ul>
    <p>
      One input range serves both inputs, and it is set for the aggressor's level. The victim then
      sits far down that range, which is why the noise floor of the reading is the analyzer's own at
      that range and level — at −20 dBV drive and 5 dB of headroom, roughly −110 dB is the best a
      loopback can show.
    </p>

    <h2>Running it</h2>
    <p>
      One button, in the bar at the top beside the measurement's name: <strong>Run sweep</strong>,
      which walks the points once for each direction chosen and stops. Its settings are the
      <strong>Sweep</strong> item on the icon rail at the left. <strong>Stop</strong> ends it early and keeps what was measured — every completed
      direction and the part of the current one. There is no repeat mode: a run of minutes is not
      something anyone wants looping.
    </p>

    <h3>A break in the audio stream</h3>
    <p>
      Every point is checked for audio lost while it was being captured — a dropped transfer the
      analyzer could not recover, which splices the record and leaves every figure plausible. One
      that broke is measured again, once, which costs nothing when nothing breaks. If the retake
      breaks too it is kept, and the amber line under the chart names it, so a curve with a point
      somebody should not lean on says which one.
    </p>

    <h3>A tone that is not there</h3>
    <p>
      Every point also checks that the tone came back on the <em>driven</em> channel — its bin has to
      stand 10 dB clear of the bins beside it. A quiet victim is the measurement and is never judged;
      a silent aggressor means the amplifier channel is not connected or not on, and a run read
      against it would be two floors divided by each other. A point with no tone is measured once
      more and named on the amber line. Once three points have had none, and they outnumber the
      points that had one, the run stops and says which input and which frequencies. Not simply "the
      first three": an unplugged input still carries hum, and a test point on a mains harmonic reads
      that hum as the tone.
    </p>

    <h3>How long it takes</h3>
    <p>
      <strong>Both</strong> is two passes over the grid, and the estimate under the settings counts
      both, with one range probe before the first (the second pass starts from it) or, in an
      output-referred mode, a level probe per direction — the two channels need not have the same
      gain. The status bar's "about 2 min left" is measured from the points as they land and covers
      both passes; with <strong>Adaptive resolution</strong> on, each point is weighed by its own
      record length, the bottom of the band being far slower than the top.
    </p>

    <h3>Points read at the floor</h3>
    <p>
      A good amplifier's crosstalk is below the analyzer's own floor across much of the band, and a
      point read there is the floor, not the amplifier. A point whose victim reading is within 10 dB
      of that input's own floor around the tone is marked: the curve keeps the value, the
      Measurements tab and the report print it as <strong>≤ −112.0 dB (floor)</strong> — the
      crosstalk is no worse than that, and may be much better — and <strong>Worst</strong> is taken
      only from the points above the floor. The amber line says which points they are. One thing it
      cannot tell apart: a hum line on the victim at a test frequency sits above the floor and reads
      as crosstalk.
    </p>

    <h3>The amber line</h3>
    <p>
      The line under the chart appears the moment something is worth saying, not when the run ends,
      and it is saved with the result — on the CSV's <code># warning:</code> line and in the report.
      Under <strong>Both</strong> each sentence names its direction. Besides the points above it says
      when an output-level probe could not reach the level asked for, and when the generator clipped.
    </p>

    <h2>Crosstalk sweep settings</h2>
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
          <td>The frequency range, stepped upward. Anything above 98% of Nyquist is dropped, and the panel warns when that will truncate the run.</td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>Point density. Every point is its own capture, so this is the dominant cost — the estimate underneath is worth reading first.</td>
        </tr>
        <tr>
          <td>Direction</td>
          <td>
            <strong>Both</strong> runs two passes in one measurement — left driving first, then right
            — and puts both curves on the chart, since crosstalk is rarely symmetric.
            <strong>Left → right</strong> and <strong>Right → left</strong> run one pass each.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <strong>Generator voltage</strong> holds the drive constant. The two output modes probe
            at 1 kHz first and solve for the generator level that reaches the target at the
            <em>driven</em> channel's output — under Both, once per direction, so each pass drives
            its own channel to the same target and the two curves are comparable. The tutorial
            figure is taken at about 1 W. A generator level above what your bench can play is
            refused before the run starts.
          </td>
        </tr>
        <tr>
          <td>Level / Power, Unit, Load (Ω)</td>
          <td>
            The target and the load it is referred to, as on the other screens — a power in watts
            or milliwatts, and each mode remembering its own figure and unit.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded, at a proportional cost in time. Worth raising when the victim reads close to the noise floor.</td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            Sizes the FFT per point and picks the sample rate from the top of the range, as the
            stepped sine response does. Only the tone bin is read, so a 20 kHz run needs 48 kHz
            rather than 192 kHz. Turn it off for a fixed record: 192 kHz and 131072 points where your
            bench has 192 kHz, otherwise the same 1.465 Hz bin at a rate it does have.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What the chart shows</h2>
    <p>
      One curve per direction, in dB, on the response chart's frequency axis: <strong>L→R</strong>
      in blue, <strong>R→L</strong> in orange, negative numbers with the better figure lower on the
      chart. There is no phase, no coherence and no bandwidth reading — a crosstalk curve has none
      of those to offer — so the rail's <strong>Range</strong> item is the dB window and the
      frequency window, and <strong>Display</strong> the two style toggles. <strong>Autofit</strong>,
      on the chart's toolbar, fits both windows to every crosstalk curve on the chart, history
      included, and <strong>Autofit when measurement done</strong> does it as a run ends. The
      toolbar also quotes each direction's 1 kHz and worst figures as chips, and
      <strong>Set axis</strong> types both windows at once.
    </p>
    <p>
      The <strong>Measurements</strong> tab of the results drawer under the chart quotes each
      direction four ways: the point nearest
      <strong>1 kHz</strong>, which is the figure a specification sheet gives; the
      <strong>worst</strong> point above the floor and where it is; and the two ends of the band. A
      figure read at the floor carries the <strong>≤ … (floor)</strong> mark described above. Under it is the
      generator level the run used — under Both in an output-referred mode, the most recent pass's.
    </p>
    <p>
      Stored results overlay on the chart like any other, one dashed pair per result, and a saved
      crosstalk result exports and reports the way a response does — see
      <button type="button" class="manual-link" @click="showPage('saving')">Saving results</button>.
    </p>

    <h2>Against the simulator</h2>
    <p>
      The simulator's channels are perfectly separate until <strong>Crosstalk</strong> is ticked in
      the status bar, so an untouched simulator reads its noise floor. Ticked, each channel leaks
      into the other at −70 dB through the audio band, rising 6 dB per octave above 6 kHz — the
      shape of a capacitive coupling, and the same in both directions. A <strong>Both</strong> run
      from 20 Hz to 20 kHz draws two curves lying on top of each other, flat at −70 dB to a few
      kilohertz and then climbing: to about −59 dB at 20 kHz when the run samples at 192 kHz, and to
      about −53 dB at 48 kHz, which is what <strong>Adaptive resolution</strong> picks for a 20 kHz
      run — the simulator's filters are not pre-warped, so the top of the band leans on the sample
      rate (see
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>).
      With the box unticked, and <strong>Noise</strong> off, the victim is digital silence and every
      point reads the −200 dB floor.
    </p>

    <div class="manual-note">
      <p>
        Crosstalk is a ratio of two outputs, so it is independent of gain and of the drive level as
        long as neither channel clips. If the victim's curve tracks the aggressor's harmonics rather
        than its fundamental — a climb at the top that follows the drive level — the coupling is
        being measured through distortion, and the level is too high.
      </p>
    </div>
  </div>
</template>
