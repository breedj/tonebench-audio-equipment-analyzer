<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Output impedance and damping factor</h1>

    <p>
      An amplifier's output impedance against frequency, and the damping factor it implies. The
      amplifier's gain is measured with a stepped sine at a set output level into two different
      loads, and the difference between the two says how much of the output is being lost across
      the amplifier's own output impedance. With <code>q = G<sub>2</sub> / G<sub>1</sub></code>:
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
        the wiring diagram
      </button>
    </p>
    <p><code>Zout = R<sub>1</sub> · R<sub>2</sub> · (q − 1) / (R<sub>2</sub> − R<sub>1</sub> · q)</code>, and <code>DF = Z<sub>nominal</sub> / |Zout|</code>.</p>
    <p>
      With the second pass taken open (R<sub>2</sub> → ∞) that is the QA40x tutorial's
      <code>Zout = R<sub>1</sub> · (V<sub>open</sub> / V<sub>loaded</sub> − 1)</code>. The default here is
      8 Ω then 4 Ω rather than 8 Ω then nothing, because an output transformer with signal on it and
      no load across its secondary is how tube amplifiers are killed; the open second pass is an
      explicit option for amplifiers that can take it.
    </p>
    <p>
      A good solid-state amplifier reads tens of milliohms and a damping factor in the hundreds at
      low frequencies, falling towards 20 kHz as its output coil takes over; a tube amplifier
      through its output transformer reads an ohm or a few and a damping factor in single figures.
      This is the tutorial's <em>PWR Output Impedance</em> test.
    </p>

    <h2>Wiring it</h2>
    <ul>
      <li>
        <strong>Left output to the amplifier's input, amplifier output to the left input</strong> —
        the ordinary single-channel arrangement, single-ended, with a shorting plug on IN L− as
        always. Past 40 V rms use an external divider, as on every amplifier measurement.
      </li>
      <li>
        <strong>Both load resistors must be non-inductive and within a few tens of centimetres of
        the output terminals.</strong> A microhenry of lead inductance is 0.13 Ω at 20 kHz, which is
        more than a good amplifier's whole output impedance there; a wirewound resistor, unless it is
        a non-inductive type, is worse. Their exact values go in <strong>Load 1</strong> and
        <strong>Load 2</strong>. The power target is defined into Load 1; at the same generator level
        a lighter Load 2 draws more current from the amplifier (1 W into 8 Ω becomes about 2 W into
        4 Ω), so keep the level inside what the amplifier can deliver into the smaller load.
      </li>
      <li>
        <strong>For the complex method</strong>, also loop the right output to the right input, and
        tick <strong>Right channel is reference</strong>. Both passes then measure each gain with its
        phase, and Zout comes out as a resistance and a reactance.
      </li>
    </ul>

    <h2>Running it</h2>
    <p>
      The settings are the <strong>Sweep</strong> item on the icon rail at the left, and the run
      buttons are in the bar at the top beside the measurement's name. <strong>Run sweep</strong>
      starts the first pass, into Load 1: the level is probed at 1 kHz if
      it is output-referred, the input range is chosen, and the grid is walked once. Then the
      generator goes silent, a banner appears above the chart, <strong>Continue</strong> takes Run
      sweep's place in the bar, and the run waits. <strong>Swap the load for Load 2 —
      leave the amplifier on and everything else as it is — and press Continue.</strong> The second
      pass walks the same grid at the same generator level, and the curve appears point by point as
      the pairs complete. <strong>Stop</strong> at any time ends the run; stopped during the wait it
      keeps nothing, since one pass has no Zout in it, and stopped during the second pass it keeps the
      pairs measured so far.
    </p>
    <p>
      The two passes deliberately share one input range, chosen in the first pass with 6 dB of
      headroom for the second. A damping factor of 286 is a gain difference of 0.03 dB between the
      passes, and a range step between them — a tenth of a decibel of absolute gain error — would
      read as three times the whole answer. If the range does step up during a pass (the clip
      backstop is still live), the Measurements tab says which points were read across it.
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
      Every point also checks that the tone came back on the left input, the amplifier's loaded
      output — its bin has to stand 10 dB clear of the bins beside it. With nothing there the two
      passes are two readings of the floor, and a Zout solved from their difference is noise that
      looks like a measurement. A point with no tone is measured once more and named on the amber
      line; once three points have had none, and they outnumber the points that had one, the run
      stops and says so.
    </p>

    <h3>How long it takes</h3>
    <p>
      The estimate under the settings is both passes and the one probe before the first; the load
      change between them is yours and is not in it. The chart's status strip's "about 2 min left" is measured
      from the points as they land. While the run waits for <strong>CONTINUE</strong> it shows
      nothing, and the timing starts again when the second pass does, so the minutes spent changing
      the load are never taken for slow points.
    </p>

    <h3>Below what the measurement can resolve</h3>
    <p>
      Zout comes from the difference between two nearly equal gains, about a millidecibel per
      milliohm, and a difference smaller than <strong>0.005 dB</strong> is noise rather than a
      reading. What that difference solves to for your two loads is the smallest Zout the run can
      tell from zero — <strong>4.61 mΩ</strong> for 8 Ω then 4 Ω, a damping factor of 1736 against
      8 Ω. A point that solves below it is quoted as a bound: <strong>&lt; 4.61 mΩ</strong> and
      <strong>&gt; 1736</strong> in the Measurements tab and the report, and the amber line counts
      them. An excellent solid-state amplifier can be below it everywhere, and that is the right
      answer: its damping factor is too high for this method to put a number on. A point that solves
      to an impedance no source can have — the output read as if nothing were driving it — gets its
      own sentence; that is a dead or disconnected output, not a stiff one.
    </p>

    <h3>The amber line</h3>
    <p>
      The line under the chart appears the moment something is worth saying — the resolution count
      grows during the second pass — and it is shown before the curve exists. It is saved with the
      result, so it is on the CSV's <code># warning:</code> line and in the report. Besides the
      points above it says when the output-level probe could not reach the level asked for, and when
      the generator clipped.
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
          <td>Start / End (Hz)</td>
          <td>The frequency range, stepped upward. Anything above 98% of Nyquist is dropped, and the panel warns when that will truncate the run.</td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>Point density. Every point is its own capture, twice over — the estimate underneath is worth reading first. The tutorial uses 3.</td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <strong>Generator voltage</strong> holds the drive constant. The two output modes probe
            at 1 kHz first, in the first pass, and solve for the generator level that reaches the
            target at the amplifier's output into Load 1; the second pass reuses that level. The
            tutorial measures at 1 W into 8 Ω (2.83 V), which is the default. A generator level above
            what your bench can play is refused before the run starts.
          </td>
        </tr>
        <tr>
          <td>Level / Power, Unit</td>
          <td>
            The target, as on the other screens — in watts or milliwatts here, converted through the
            load. Each mode remembers its own figure and unit.
          </td>
        </tr>
        <tr>
          <td>Load 1 (Ω)</td>
          <td>
            The resistor connected for the first pass — R<sub>1</sub>, and what a power target
            converts through. Shared with the FFT screen's power readouts, since it is the same
            resistor.
          </td>
        </tr>
        <tr>
          <td>Load 2 (Ω)</td>
          <td>
            The resistor connected for the second pass — R<sub>2</sub>. Any value different from
            Load 1; 4 Ω after 8 Ω is the usual pair. The further apart the two are, the bigger the
            gain difference the measurement reads, and the less noise matters.
          </td>
        </tr>
        <tr>
          <td>Second pass open (no load)</td>
          <td>
            Takes the second pass with nothing on the output — the tutorial's arrangement, and the
            biggest possible gain difference. <strong>Never for a tube amplifier</strong>: its output
            transformer needs a load whenever there is signal on it.
          </td>
        </tr>
        <tr>
          <td>Nominal (Ω)</td>
          <td>
            What the damping factor is quoted against. Specification sheets always use 8 Ω whatever
            tap or load the amplifier was measured with, so this stays at 8 unless you want the figure
            for a particular tap.
          </td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>See <em>Magnitude or complex</em> below.</td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded, at a proportional cost in time. Worth raising for a very high damping factor, where the two gains differ by hundredths of a decibel.</td>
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

    <h2>Why there is no stimulus choice here</h2>
    <p>
      The <button type="button" class="manual-link" @click="showPage('impedance')">impedance</button>
      screen offers a chirp and pink noise beside its stepped sine, and this one deliberately does
      not. Both were built here and measured on a real amplifier on 2026-10-28, and they were
      removed again — not because they are wrong, but because of <em>where</em> they are weak.
    </p>
    <p>
      <strong>This measurement is a difference between two nearly equal gains.</strong> With
      8&nbsp;&Omega; then 4&nbsp;&Omega; and an amplifier of about 0.9&nbsp;&Omega;, the two passes
      differ by only 0.84&nbsp;dB — roughly <strong>a millidecibel of gain error per
      milliohm</strong>, so a tenth of a decibel is 0.125&nbsp;&Omega;. A stepped sine puts the whole
      drive into one bin at a time; a chirp or a noise sequence spreads the same energy over some
      sixteen thousand, which is about <strong>40&nbsp;dB less signal per measured point</strong>.
      Averaging and smoothing claw a good deal of that back, but not forty decibels of it.
    </p>
    <p>
      Measured on a push-pull EL84 at 1&nbsp;W, as the column-to-column spread inside each band:
    </p>
    <table class="manual-table">
      <thead>
        <tr><th>Band</th><th>Chirp</th><th>Pink noise</th><th>Stepped sine</th></tr>
      </thead>
      <tbody>
        <tr><td>20 – 50 Hz</td><td>&plusmn; 0.281 &Omega;</td><td>&plusmn; 0.604 &Omega;</td><td><strong>&plusmn; 0.007 &Omega;</strong></td></tr>
        <tr><td>50 – 200 Hz</td><td>&plusmn; 0.071</td><td>&plusmn; 0.313</td><td><strong>&plusmn; 0.001</strong></td></tr>
        <tr><td>200 Hz – 1 kHz</td><td>&plusmn; 0.013</td><td>&plusmn; 0.078</td><td><strong>&plusmn; 0.001</strong></td></tr>
        <tr><td>1 – 5 kHz</td><td>&plusmn; 0.008</td><td>&plusmn; 0.027</td><td>&plusmn; 0.048</td></tr>
      </tbody>
    </table>
    <p>
      All three agreed on the <em>answer</em> — the underlying gain step came out within
      1.4&nbsp;% on every one of them — so the broadband pair was measuring correctly; it simply
      scattered. And the scatter falls where it hurts most: <strong>damping factor is read for what
      an amplifier does at the bottom of the band</strong>, and that is exactly where a broadband
      stimulus is weakest and the stepped sine is near-perfect. Above a kilohertz the chirp is
      actually the tighter of the two, which is of no use to anybody. So the stepped sine is the
      only stimulus offered, and its cost is honest: two sweeps of a minute or more with a load
      change by hand in between.
    </p>
    <p class="manual-note">
      One thing the removed pair taught that is worth keeping: <strong>coherence cannot warn you
      about this.</strong> Both passes of a broadband run reported a coherence of 0.99999 while the
      impedance solved from their difference was visibly wrong — each <em>gain</em> really was
      measured that well, and it is their difference that is delicate. The same holds for the
      stepped sine, which is why the two-load comparison below is the check worth making rather
      than any single quality figure.
    </p>

    <h2>Magnitude or complex</h2>
    <p>
      With <strong>Right channel is reference</strong> off, each pass reads the tone's <em>level</em>
      on the left input and the ratio between the passes is a ratio of magnitudes — the figure the
      QA40x software reports. It assumes Zout is in phase with the load, and a reactive Zout is read
      wrong. While it is small against the loads it reads <strong>low</strong>: an output coil's
      reactance sits in quadrature with the load, so <code>|1 + Zout/R|</code> barely moves. The
      tutorial's own BC-1 shows it — the automated test read 0.066 Ω at 20 kHz against the 0.19 Ω its
      1.5 µH coil computes to, which its author noted as "a bit higher than measured by this test".
    </p>
    <p>
      Once it is comparable with the loads it reads <strong>high</strong>, and with two loads it
      runs away: the arithmetic that turns the two gains into an impedance divides by something that
      heads for zero. A tube amplifier's output transformer is the usual case — 2 Ω behind 0.3 mH of
      leakage inductance, measured into 8 Ω and then 4 Ω, reads 2.47 Ω at 1 kHz against a true
      2.75, but 47 Ω at 10 kHz against 19 and 180 Ω at 20 kHz against 38. With an open second pass
      it only ever reads low. So wherever a magnitude-only run's Zout reaches the smaller load, the
      warning line names those points and says which way they are off. Neither can be corrected
      afterwards: a ratio of levels does not say how much of Zout is reactive.
    </p>
    <p>
      With it on, the right output is looped to the right input in both passes, each gain is measured
      as a complex value (the stepped response's phase measurement), the ratio is complex, and Zout
      comes out with its phase: the coil is recovered at its true size, and the Measurements tab
      quotes the series R and L at the top of the band. It costs one cable. Both methods agree on a
      resistive Zout.
    </p>

    <h2>What the chart shows</h2>
    <p>
      The impedance chart, in ohms against frequency, with a <strong>damping factor</strong> axis on
      the right. There is one curve: the damping factor is <code>nominal / |Z|</code>, the same
      measurement read the other way round, so the right-hand axis labels round damping factors at
      the impedance each one corresponds to — the way a chart carries °C and °F. Read ohms on the
      left, damping factor on the right, and the impedance window and its <strong>Autofit</strong>
      drive both. The cursor readout gives the pair together. <strong>Show phase</strong> is offered only for a
      referenced run. The rail's <strong>Range</strong> item holds the ohms window and scale with the
      damping-factor and phase switches, the phase window and the frequency window; its
      <strong>Display</strong> item the style toggles. On the chart's toolbar, <strong>Autofit</strong>
      fits all three windows, <strong>Set axis</strong> types the frequency and ohms windows, and three
      chips quote the 1 kHz point, the worst point and the median; the legend row switches the
      damping-factor axis and the phase.
    </p>
    <p>
      Checking a saved run in <strong>History</strong> draws it with its own nominal load and its own
      reference setting, so the damping-factor axis and the <strong>Show phase</strong> box describe
      that run rather than whatever was last measured — a stored referenced run offers its phase even
      with nothing on the bench.
    </p>
    <p>
      The <strong>Measurements</strong> tab of the results drawer under the chart quotes Zout and DF at the points nearest
      <strong>20 Hz, 1 kHz and 20 kHz</strong> — the three a specification gives — the worst point
      (the highest impedance, the lowest damping factor) and the median, a point below the resolution
      quoted as the bound described above, then the two gains the 1 kHz
      reading came from, the two loads, the generator level, the input range both passes were read at, and the
      method. A saved result keeps the Zout curve and both gain passes, exports as CSV with the Zout in
      ohms and the gains in dB, overlays on the chart like any other, and reports with this table.
    </p>

    <h2>Against the simulator</h2>
    <p>
      The simulator's amplifier is an ideal source until the status bar's <strong>Zout</strong>
      dropdown says otherwise: <strong>0.03 Ω + 1.5 µH</strong> is a solid-state output (the BC-1 —
      DF 286 at low frequencies, its coil dominating at 20 kHz), <strong>2 Ω + 0.3 mH</strong> a tube
      amplifier's transformer leakage (DF 4). This is separate from the <strong>DUT</strong> dropdown:
      a DUT model is the amplifier's open-circuit response and has no output impedance of its own, so
      the two compose — pick the DUT for the frequency response you want to see and Zout for the
      damping factor. The <strong>Load</strong> dropdown is the resistor: set it to 8 Ω, run, and when
      the banner appears set it to 4 Ω (or Open, for the open method) and press Continue — the same
      swap a bench needs. With Zout at <em>None</em> the amplifier has no output impedance at all, and
      the run reads exactly that: nothing on the chart and dashes in the panel, which is correct rather
      than broken. Run 0.03 Ω + 1.5 µH both
      ways to see the two methods disagree at the top of the band: with adaptive resolution (48 kHz
      for a 20 kHz run) magnitude-only reads about 0.046 Ω at 20 kHz while the referenced run reads
      about 0.54 Ω at +87°, and 28 mΩ at DF 286 through the middle of the band either way. The coil
      reads larger than its 0.19 Ω analog figure at 48 kHz because the simulator's filters are not
      pre-warped, so the top of the band leans on the sample rate (see
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>);
      at 192 kHz it lands on 0.19 Ω. The divider is applied after the DUT model and before the
      crosstalk and the noise, and with Zout at None or Load at Open it does nothing at all. While
      both are set it is part of the simulated amplifier and every other measurement sees it too.
    </p>

    <div class="manual-note">
      <p>
        This is the load-step method: two loads, or a load and an open circuit. The other way to
        measure an output impedance — back-driving the
        amplifier's output through a resistor from a second source, with its input shorted — is the
        <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
        measurement with a 100 Ω reference resistor, and needs no pause.
      </p>
    </div>
  </div>
</template>
