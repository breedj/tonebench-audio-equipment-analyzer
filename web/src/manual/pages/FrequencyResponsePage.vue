<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Frequency response</h1>

    <p>
      Plays an exponential chirp — a sine sweeping smoothly from the bottom of the band to the top —
      and recovers the DUT's whole transfer function from it in one pass. A run takes a few seconds
      where a stepped sweep takes minutes, and it produces gain, phase and a coherence figure across
      every bin.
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

    <p>
      The same sweep can be read as an
      <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a> instead, which
      is what you want if the DUT is a loudspeaker in a room: gating the impulse throws the
      reflections away and leaves the DUT alone.
    </p>

    <h2>What it measures</h2>
    <p>
      The chirp is made exactly periodic over the analysis record, so every record holds one
      complete sweep no matter when the capture happened to start. Dividing the captured spectrum by
      the stimulus recovers the response; no trigger and no alignment are needed, which is why this
      measurement is both fast and repeatable.
    </p>
    <p>
      What you get per run is a magnitude curve — the DUT's own output level in dBV, or its gain in
      dB relative to a reference — a phase curve with the bulk propagation delay removed, and a
      coherence curve saying how well the averaged records agreed bin by bin.
    </p>

    <h3>Two ways to reference it</h3>
    <p>
      With <strong>Right channel is reference</strong> off, the left input's response is measured
      against the sweep the app generated. That is right for most work and needs only one cable.
    </p>
    <p>
      With it on, the same signal is fed to the right input and the left is measured
      <em>relative to it</em>, so the source, the cabling and the analyzer's own output stage divide
      out. Only in this mode is the result a true complex transfer function with a meaningful
      phase — and only in this mode do the Nyquist and Nichols projections become available.
    </p>

    <h3 id="reference-guard">The app checks the reference input is fed</h3>
    <p class="manual-callout">
      <strong>The box is ticked by default, so check that the right input really is fed.</strong>
      A bench with one channel wired has nothing on it, and dividing by nothing produces a Gain
      trace, a phase, a group delay and a delay reading that all look entirely plausible and mean
      nothing. If you only have one cable, clear the box: the measurement against the generated
      sweep is correct and complete, it simply includes the analyzer's own output path.
    </p>
    <p>
      Underneath the checkbox the app reports <strong>how much signal is arriving on that input
      against the channel's own noise</strong>, in dB. A real reference tap reads 60 dB and better.
      Below about 20 dB the line turns amber and names both ways out — feed the right input, or
      clear the box.
    </p>
    <p>
      It measures this without a second capture, from a property that holds for any real signal
      path: <strong>a transfer function is smooth from one frequency bin to the next, and noise is
      not.</strong> A cable, a delay, a filter however steep — each moves the phase by nearly the
      same amount between neighbouring bins, so the <em>second</em> difference of the phase is
      essentially zero. Noise shows up there directly, and its size gives the signal-to-noise ratio
      of that channel. The estimate is good to two or three decibels from 0 to 60 dB, and a clean
      path still reads 160 dB and better even through a steep anti-alias filter — so a sharp
      converter filter is never mistaken for a disconnected input.
    </p>
    <p>
      The same reading gates the <strong>clock-drift staleness check</strong>: a run whose reference
      input is carrying almost nothing makes no residual reading at all, rather than fitting a ramp
      to noise. That guard exists because the first such reading taken on a real bench was a false
      alarm of exactly that kind — one channel wired, the box ticked by default, and a confident
      claim that a drift figure three independent measurements agreed on was a fifth out.
    </p>
    <p>
      <strong>What it cannot catch</strong>, and the reading must not be taken for more: a reference
      input carrying a loud clean signal that is not the stimulus — an unrelated source, or heavy
      crosstalk from the other channel — passes. It bounds the noise on that channel; it does not
      establish that the channel is fed from the generator.
    </p>

    <h2>Running it</h2>
    <p>
      The screen is laid out like the FFT screen's. The settings are under <strong>Generator</strong>
      in the icon rail on the left, and the gain and phase margins under <strong>Stability</strong>;
      <strong>Range</strong> and <strong>Display</strong> under View hold the axis windows and the
      display switches. Each opens over the chart and closes with Esc or a click elsewhere, or can be
      pinned beside the chart with its pin. <strong>Run</strong>, <strong>Single</strong> and
      <strong>Stop</strong> (<strong>Run sweep</strong> and <strong>Stop</strong> on a stepped sine)
      are in the bar above the chart, right after the measurement's name. Under the chart is the results drawer:
      <strong>Poles &amp; zeros</strong> and <strong>Transfer function</strong> under the four views
      that fit a model, then <strong>Readouts</strong>, <strong>Measurements</strong>,
      <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>, one row per
      stored result, whose eye draws it on the chart.
    </p>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles (see that page) with this
      screen's own readings: the Measurements tab's figures — the peak and where it is, the
      reference, both bandwidths' corners and widths, the delays — and the curve at the chart's
      cursor: its frequency, level, phase, group delay and coherence, at the frequency under the
      pointer or the one a click pinned. A line above the tiles says which. The figures are the
      Measurements tab's own, from the same curve; there is no input to choose, a response being the
      measurement's. It opens on the level at the cursor, the peak and the two −3 dB corners, and the
      tiles are kept for every frequency-response measurement on this bench.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Run</td>
          <td>Sweeps and re-measures until you press Stop — useful while adjusting something.</td>
        </tr>
        <tr>
          <td>Single</td>
          <td>Measures once and stops itself.</td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Ends the run and silences the generator; the last completed pass stays on screen.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The first record of a run is deliberately thrown away rather than measured: audio queued
      before the stimulus changed is still reaching the DAC, and this measurement analyses with a
      rectangular window on the premise that the record holds exactly one whole sweep. A record that
      is part old chirp and part new one is a period of nothing. The cost is one record per run, and
      the time estimate in the panel already includes it.
    </p>
    <p>
      That estimate also counts the capture delay, paid every time the stimulus changes, and the
      probes before the first record: the input range at the generator level, and in an
      output-referred mode the level search too. Once a single run has taken two records, the status
      bar adds how long is left, measured from how long the records have actually taken; a
      continuous run has no end and shows none.
    </p>

    <h3>A break in the audio stream</h3>
    <p>
      Every record is checked for audio lost while it was being captured — a dropped transfer the
      analyzer could not recover, which splices the record and leaves every figure plausible. One
      that broke is measured again, once, which costs nothing when nothing breaks. If the retake
      breaks too it is kept, and the amber line under the chart names it, so a curve with a point
      somebody should not lean on says which one.
      The short captures made before the run to choose the input range — and the generator
      level, where the run solves one — are checked the same way, a spliced one being a wrong
      level rather than a noisy one.
    </p>

    <h3>The amber line under the chart</h3>
    <p>
      Anything the run needs you to know before believing it is one amber line under the chart —
      a start frequency raised to the analyzer's own floor, a record that broke on its retake.
      It appears while the run is still going, not only after STOP, and it belongs to that run: a new
      run clears it. <strong>Saving keeps it.</strong> A stored result carries its run's line, the
      CSV writes it as a <code># warning:</code> line at the top, and a report prints it as a
      <em>Run warning</em> callout between the settings and the readings, so a curve measured with a
      caveat does not print or export as a clean one.
    </p>

    <h2>Measurement settings</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Set generator by</td>
          <td>
            <strong>Input voltage</strong> drives the generator at the level you enter.
            <strong>Output voltage</strong> and <strong>output power</strong> probe the DUT first
            and set the generator so that much comes back out of it — at the bandwidth reference.
            See <em>Setting the level by output</em> below; the line under the selector says where
            the target applies.
          </td>
        </tr>
        <tr>
          <td>Amplitude / Power and unit</td>
          <td>
            The target, in dBV, V or mV — or in watts or milliwatts, with the load below.
            Each level mode keeps its own figure <em>and</em> its own unit, so switching mode
            brings back what that mode was last set to rather than reading the previous
            mode's number in the new unit.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>Only in power mode: turns the target watts into a voltage, V = √(P × R).</td>
        </tr>
        <tr>
          <td>Frequency span (Hz)</td>
          <td>
            The highest frequency measured — 24, 48 or 96 kHz, and <strong>192 kHz</strong> on a
            bench that captures at 384. The sample rate is twice the span, so the list is filtered
            to the rates your analyzer actually has: a standalone QA403 stops at 96 kHz because
            384 kHz is an input-only rate there, while a split whose capture half reaches it offers
            the 192 kHz rung. A wider span costs no extra time; only resolution does.
          </td>
        </tr>
        <tr>
          <td>Signal</td>
          <td>
            What to play. <strong>Sweep (chirp)</strong> is the default and the only one that
            separates the DUT's own distortion out of the measurement — deconvolving a sweep puts
            the harmonics in packets at known places, which the gate then deletes. The five
            <strong>PN</strong> entries are periodic noise sequences lasting exactly one analysis
            record, and are ARTA's own list, so a measurement here under the same name is comparable
            with one there. <strong>Pink PN</strong> has equal energy per octave and the best
            signal-to-noise at the bottom of the band; <strong>White PN</strong> has equal energy
            per bin, which is what ARTA recommends for electronic systems; the three speech shapes
            follow IEC 60268-16 and are for speech-intelligibility work — <em>not</em> for measuring
            a response, for the reason the accuracy table below gives. Against a distorting DUT the
            sweep is the better measurement whichever you would otherwise pick: noise spreads its
            distortion evenly over the record as a raised floor, and nothing can separate that from
            the response.
          </td>
        </tr>
        <tr>
          <td>Chirp start (Hz)</td>
          <td>
            Where the sweep begins. Below about 10 Hz a transformer-coupled DUT sees several times
            the core flux it does in the band you actually read, because flux goes as V/f — so the
            bottom of the sweep can disturb the measurement above it. Raising this is how you find
            out whether it did. The reported band starts 25% above this value. Only shown for the
            sweep.
          </td>
        </tr>
        <tr>
          <td>Cut-off (Hz)</td>
          <td>
            Where a pink or speech sequence stops rising towards DC: flat below it, its own slope
            above. Pure 1/f keeps climbing all the way down, which is spent DAC headroom and DC into
            whatever is being driven. Replaces the chirp start when a noise signal is selected, and
            is not shown for White PN, which has no slope for a corner to start.
          </td>
        </tr>
        <tr>
          <td>Resolution (Hz)</td>
          <td>
            Bin width: 1.46, 0.73 or 0.37 Hz. Finer resolution reaches lower in frequency and costs
            proportionally more time per record.
          </td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>
            Measure left relative to the right input rather than against the generated sweep — see
            above. The line underneath says how much signal is reaching that input, and warns when
            almost none is.
          </td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>
            Fractional-octave smoothing of the curve, from none to 1/3 octave. Wider settings remove
            ripple. The bandwidth figures are measured on the smoothed curve, so this affects them
            too.
          </td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            How many sweeps to average. Coherence only means something from two upward — a single
            record always reads 1.
          </td>
        </tr>
        <tr>
          <td>Correct for clock drift</td>
          <td>
            Only on a bench built from <em>two</em> sound cards whose
            <a href="#" @click.prevent="showPage('clock-drift')">clock drift</a> has been measured,
            and only on the sweep. Two cards are two crystals, so the capture is a very slightly
            time-scaled copy of what was played — which a sweep reads as a delay that grows with
            frequency, i.e. as the DUT's own phase and group delay. This takes that ramp off, by
            the figure printed on the checkbox, and leaves every magnitude untouched. It reaches
            the Left and Right traces; the <strong>Gain</strong> trace is one captured channel
            against the other and has already had the drift divide out of it. On by default, and
            the result records which figure corrected it. The line underneath says how far the two
            clocks separate over one record, how old the figure is, and — once a run with
            <strong>Right channel is reference</strong> has finished — whether that run still shows
            any drift, which is how a figure that has gone stale announces itself.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The lines underneath state the sample rate, FFT size, bin width, seconds per record, the
      solved target voltage in power mode, and the estimated run time.
    </p>

    <h3>Setting the level by output</h3>
    <p>
      With <strong>Set generator by</strong> on <strong>Output voltage</strong> or
      <strong>Output power</strong>, the amplitude you enter is what should come <em>out</em> of the
      DUT, and the run starts by finding the generator level that produces it: a short chirp is
      played, the DUT's gain is read from it, the generator is corrected by the shortfall, and that
      repeats until the level lands within half a decibel. The status strip shows the search as
      it goes.
    </p>
    <p>
      A DUT's output is not one level but a curve, so the target has to say <em>where</em> on the
      curve it applies. It applies at the <strong>bandwidth reference</strong> from the Measurements
      panel — the same reference the ±1 dB and −3 dB corners are measured from:
    </p>
    <ul>
      <li>
        <strong>Passband median</strong> (the default): the target is the median level over the
        <strong>From</strong> – <strong>To</strong> band beside it, 200 Hz – 2 kHz unless you change
        it. This is how
        a datasheet quotes a level — "1 V out" means at 1 kHz, in the passband — and for a flat DUT
        it is simply the level everywhere.
      </li>
      <li>
        <strong>Peak</strong>: the target is the highest point of the response, so nothing in the
        sweep exceeds it. Right for a DUT whose response is a peak, and the reading to use when what
        you care about is not driving anything past a level.
      </li>
    </ul>
    <p>
      The line under the selector — <em>at 200–2000 Hz (bandwidth reference)</em>, say — tells you
      which it is, and after the run the panel's <strong>Reference</strong> row is the level the
      probe aimed at. For a shaped DUT the difference is large. A phono stage has 20 dB more gain
      at 20 Hz than at 1 kHz: driven to "0 dBV" at the default band, it puts out 0 dBV at 1 kHz and
      +20 dBV at its low end; with the band moved to 50 – 100 Hz the generator drops by 15 dB and
      0 dBV appears there instead; under <strong>Peak</strong> the lowest frequencies read 0 dBV and
      1 kHz sits 20 dB below. Put the reference band where the DUT is flat and where you would
      quote its level, and the target means what you expect.
    </p>
    <p>
      Four things follow from this:
    </p>
    <ul>
      <li>
        The input range is <em>measured</em> to fit the DUT's actual peak, not predicted from the
        target — the peak of a shaped DUT sits well above its reference level, and a range chosen
        for the target would clip it. If the peak turns out to need a wider range than the target
        suggested, the level search is repeated on that range, since its first captures were
        clipped.
      </li>
      <li>
        A level the generator cannot reach — more than 18 dBV out of it — is clamped, and the log
        says so. Ask for less, or move the reference band to where the DUT has more gain.
      </li>
      <li>
        The search has a <em>floor</em> as well, at −60 dBV, and a DUT with gain meets it from the
        other direction: reaching the target needs <em>less</em> drive than that. The output level
        you can ask for is therefore bounded by the DUT's gain, and the bound tightens as the level
        falls — at 0 dBV out it allows 60 dB of gain, at 5 mV only about 14 dB. Past it the run is
        refused rather than measured at a level you did not set.
      </li>
      <li>
        Changing the bandwidth reference <em>after</em> a run re-finds the corners on the curves
        already on screen but cannot re-drive the DUT: the level was decided before the sweep. Run
        again for the new target to apply.
      </li>
    </ul>
    <p>
      That floor is the one to recognise, because it looks like a complaint about the DUT and is
      really a complaint about the question. A preamp — a phono, microphone or tape head stage — is
      specified by what you put <em>into</em> it, not by a level you set at its output, so the
      output-referred modes are the wrong tool for one however its gain is set. Put
      <strong>Set generator by</strong> back to <strong>Input voltage</strong>, enter the level you
      want at the DUT's input, and read the curve as <strong>Gain (dB)</strong>.
    </p>
    <p>
      If the reference band holds no bin of the probe's short record — a band a few hertz wide at
      the bottom of a 96 kHz span, say — the level is set against the median of the whole sweep
      instead, and the log warns. Widen the band.
    </p>

    <h3>How accurate each signal is</h3>
    <p>
      Measured against a <strong>straight wire</strong> — the one DUT whose answer is known exactly,
      0.000&nbsp;dB at every frequency — with noise, hum, harmonics and crosstalk switched off, at
      1/12-octave smoothing and eight records. With nothing noisy in the path, what is left is what
      each signal can and cannot measure.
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
      <strong>Every one of them is exact below 3 kHz</strong>, and the error at the top is in
      proportion to how little energy the signal puts there. White PN is flat and is therefore
      perfect everywhere; the sweep's constant envelope is next; pink's −3 dB per octave costs two
      hundredths of a decibel at the top. The speech shapes fall off a cliff above a few kilohertz
      because speech does, so there is almost nothing up there to divide the measured response by,
      and what comes back is the deconvolution's floor rather than the DUT.
    </p>
    <p>
      The <strong>male 2011 and male 2020 pair is the proof of that mechanism</strong>, and the
      reason it is worth stating rather than hand-waving: the 2020 shape is the 2011 one with
      6&nbsp;dB taken off 125&nbsp;Hz and 3&nbsp;dB off 250&nbsp;Hz — a change at the <em>bottom</em>
      — and yet it measures nearly thirty times better at the <em>top</em>. Lowering the loudest part
      of the spectrum narrows the range between the loudest bin and the quietest, and it is that
      range, not the absolute level, that decides whether the treble survives the inversion.
    </p>
    <p>
      In practice: <strong>measure a response with the sweep, White PN or Pink PN.</strong> Use a
      speech shape when you want the DUT driven with a speech-like spectrum — intelligibility work,
      or checking behaviour under a realistic crest factor — and read its top octave knowing it is
      the signal's limit and not the DUT's.
    </p>
    <p class="manual-note">
      These are the signals' own figures, with no noise in the path. On a real bench every one of
      them is further limited by the analyzer's noise floor, which hurts the quiet end of whichever
      spectrum you chose — pink at the top, white at the bottom.
    </p>

    <h2>What the views show</h2>

    <h3>The chart card</h3>
    <p>
      Three rows sit above the plot. The <strong>status strip</strong> says what the run is doing and
      how far it has got, with a thin progress bar, and at the right in small mono figures the time
      left, the generator level the run settled on, the bin width, and — only when the right input was the reference — the recovered
      <strong>DUT delay</strong> in samples. That figure is a real propagation delay only in that
      mode; measured against the generated sweep, the rotation recovered is just where the record
      happened to start in a periodic stimulus, so it is not shown at all.
    </p>
    <p>
      The <strong>toolbar</strong> under it carries the <strong>PM</strong> and <strong>GM</strong>
      chips — the Stability panel's phase and gain margin with the frequency each is read at, green
      when positive and red when negative — under Nyquist and Nichols; the view switch
      <strong>Bode · Nyquist · Nichols · P/Z · |H(s)|</strong> (the four complex views greyed out when
      the run measured no single complex response, its tooltip saying why);
      <strong>Autofit</strong>; <strong>Set axis</strong>; the zoom buttons once the chart is zoomed;
      <strong>View ▾</strong>; and the expand button. <strong>Set axis</strong> opens on the window
      on screen — the zoom, when there is one — with From and To in hertz on every view and, under
      Bode, Top and Bottom for the Gain or dBV axis; Apply writes them into the Range panel, the
      frequency rounded outward to that panel's own steps, so zoom, open, Apply keeps a zoom.
      <strong>View ▾</strong> holds the switches that are about how the chart is read: the Nyquist
      radius, the Nichols phase or the s-plane radius as the view has one, the cursor readout's form,
      <strong>Show fitted model</strong> and <strong>Hide roots out of band</strong> on the complex
      views, <strong>Thick lines</strong>, <strong>Show data points</strong> and
      <strong>Autofit when measurement done</strong>.
    </p>
    <p>
      The <strong>legend row</strong> under Bode is <strong>L</strong> and <strong>R</strong> (R
      absent while the right input is the reference), then <strong>Phase</strong> and — on a chirp —
      <strong>Coherence</strong> as chips that draw or hide those curves; under Nyquist and Nichols a
      <strong>Fitted model</strong> chip; and on every view a chip per stored result on the chart, in
      its own dash, which hides or shows it. Each chip writes the same setting as its checkbox in the
      Display panel, so the two always agree.
    </p>

    <h3>Bode</h3>
    <p>
      Magnitude against log frequency, with optional extra traces on their own right-hand axes.
    </p>
    <ul>
      <li>
        <strong>FR (dBV)</strong> shows each input's own level. <strong>Gain (dB)</strong> shows the
        transfer function — the measurement relative to its reference.
      </li>
      <li>
        <strong>Phase</strong>, in degrees, on an axis of its own that occupies the bottom half of
        the plot — STEPS' layout, so the magnitude keeps the full height and the two curves are
        read in their own halves. It is wrapped into ±180°: a phase passing −180° comes back at
        +180° rather than running off the axis, so a DUT with several turns of phase draws the
        classic sawtooth. The axis is fixed — there is no window to set. The curve is always the
        <strong>Gain (dB)</strong> trace's phase — the transfer function's — whichever view is on
        screen and whichever channels are ticked, so one capture reads the same phase everywhere;
        with <strong>Right channel is reference</strong> off there is no second measured channel to
        compare against, and that curve is the left input against the generated sweep, which carries
        the analyzer's own output path along with the DUT.
        <strong>Restore removed delay</strong>, under the checkbox, decides what is drawn: off, the
        bulk delay the estimator removed is left out, so the curve is excess phase only and a
        minimum-phase DUT reads a few degrees across its passband; on, the delay is put back and
        the curve is the physical phase (0 → −450° through a fifth-order corner). Off is the right
        reading for a DUT whose own delay is the thing being removed — a loudspeaker, a converter,
        anything behind a buffer.
      </li>
      <li>
        <strong>Delay</strong> — <strong>Group delay</strong> or <strong>Phase delay</strong>, one at
        a time, on a fourth axis at the right that reads in µs or ms as its window's size calls for.
        Group delay is −dφ/df, the time a narrow band around each frequency takes to pass through the
        DUT; phase delay is −φ/(360·f), the time a single tone at that frequency is shifted by. Both
        are computed from the full-resolution phase before the curve is decimated for display, so
        they are the same measurement whatever the frequency window. Two things about them are
        conventions, not defects. The group delay is a straight-line fit of the phase over the
        <strong>Smoothing</strong> setting's window — with smoothing <em>None</em> it is a bin-to-bin
        difference and reads as noise; pick 1/12 or wider to read it. And against the generated
        sweep the bulk delay went out with the record's arbitrary start point, so the Left and Right
        traces — and Gain without a measured reference — show <em>excess</em> delay only, the part
        that varies with frequency; with <strong>Right channel is reference</strong> on, the measured
        DUT delay is put back and the Gain trace's curve is the physical delay. Phase delay is
        referenced so that the phase at the bandwidth reference sits inside ±180°, which means an
        inverting DUT reads half a period rather than zero.
      </li>
      <li>
        <strong>Coherence</strong>, 0 to 1, how repeatable each bin was across the averaged records.
        It falls where noise or too little stimulus energy makes a bin untrustworthy, which is
        typically the extreme bottom of the sweep. Read the response only where coherence is high.
      </li>
      <li>
        <strong>±1 dB</strong> and <strong>−3 dB</strong> bandwidth markers: a labelled arrow at each
        corner with dashed lines down to the axis. The corners are where the curve crosses the
        threshold below (or, for the ±1 dB row, above) the reference level — the level itself is
        quoted in the Measurements panel rather than drawn on the plot.
      </li>
    </ul>

    <h3 id="target-curve">Reading it against a target curve (RIAA)</h3>
    <p>
      A phono stage, a de-emphasis network or a tape equaliser is meant to follow a curve, and its
      accuracy is quoted as how far it strays from that curve rather than as a bandwidth. The
      Display item's <strong>Target curve</strong> section sets one:
    </p>
    <ul>
      <li>
        <strong>Target</strong> — <strong>RIAA playback</strong> (3180 µs and 75 µs poles, a 318 µs
        zero: +19.27 dB at 20 Hz, −19.62 dB at 20 kHz), <strong>RIAA playback + IEC</strong> (the
        1976 amendment's extra 7950 µs high-pass, 3 dB down at 20 Hz — many preamps follow it and
        many do not), <strong>RIAA record (inverse)</strong>, <strong>50 µs</strong> and
        <strong>75 µs de-emphasis</strong>, and <strong>Custom time constants</strong>: two poles and
        a zero in µs, 0 leaving one out, which covers a tape equaliser. Every target reads 0 dB at
        1 kHz. <strong>Invert</strong> turns any of them upside down.
      </li>
      <li>
        <strong>Deviation</strong> draws the response <em>minus</em> the target on a window of its
        own (the Range item's <strong>Deviation range (dB)</strong>, ±2 dB to start), with a 0 dB
        line and the ± tolerance band shaded between the two <strong>Judged</strong> frequencies.
        <strong>Overlay</strong> leaves the response as it is and draws the target over it, dashed in
        teal. The same switch is in the chart card's <strong>View</strong> menu.
      </li>
      <li>
        <strong>Normalise at</strong> is where the response and the target are made to meet, 1 kHz
        by default: a target says what the shape should be, never what level the DUT has, so its
        gain drops out. A frequency outside the measured band is moved to the band's nearest end.
      </li>
      <li>
        <strong>Tolerance ± dB</strong> and the two frequencies it is judged over decide the
        <strong>Pass</strong> or <strong>Fail</strong> chip on the card, beside the
        <strong>Worst</strong> deviation and where it is. The drawer's Measurements tab prints the
        rest — the most above and below, the deviation at 20, 50, 100 Hz and 10, 20 kHz and, when
        both inputs are drawn, how far the left and right channels differ — and the report prints the
        same block. Both the top and the bottom of each display column are judged, so a ripple inside
        one is not hidden, and the band's own edges are read between columns, so a coarse stepped
        sweep is still judged all the way to 20 kHz.
      </li>
    </ul>
    <p>
      It is <strong>display only</strong>. The stored response, its corners, the bandwidth rows and
      the CSV all stay as measured, so a stored result can be read against another target at any
      time with nothing re-measured; a ticked History item is read against the same target, each
      normalised at its own level. The corners are not drawn on a deviation, because they describe
      the measured curve. The <strong>phase is not compared</strong>: a chirp's has its bulk delay
      removed and a stepped run's is often a difference between two channels, and a target phase
      subtracted from either would look like a deviation without being one. For a phono stage, use
      the <button type="button" class="manual-link" @click="showPage('stepped-response')">stepped
      sine</button> at a level the stage cannot clip at 20 Hz, where it has 19 dB more gain than at
      1 kHz.
    </p>

    <h3>Measurements panel</h3>
    <p>
      In the drawer's <strong>Measurements</strong> tab. Across the top, one sentence says what the
      corners are measured down from — <em>Corners are measured down from the passband median over
      200 – 2000 Hz = 0.00 dB</em> — with the level that reference came out at on the curve on
      screen. Below it, three cards.
    </p>
    <p>
      <strong>Bandwidth</strong> draws the bands on a small log frequency axis: the measured band as a
      green box, the reference band shaded blue and labelled <em>ref</em>, the peak as a dashed line,
      and a bar for <strong>−3 dB</strong> above one for <strong>±1 dB</strong>, each in the colour its
      markers have on the chart. The table under it gives each band's <strong>f low</strong>,
      <strong>f high</strong>, <strong>Width</strong> and <strong>Span</strong> in octaves. A corner
      shown with <strong>&lt;</strong> or <strong>&gt;</strong> was never reached inside the measured
      band — that is where the search stopped, not where the response rolls off — and its bar is drawn
      without an end stop there; its span reads "&gt;", the band being at least that wide. Widen the
      sweep before quoting it. The <strong>On chart</strong> switch at the end of each row turns that
      band's markers on the chart on and off.
    </p>
    <p>
      <strong>Level</strong> gives the peak level (<strong>Max. amplitude</strong>, or
      <strong>Max. gain</strong> in the gain view) with its linear ratio, the frequency it occurs at,
      and the <strong>Reference</strong> level with what it was taken over.
    </p>
    <p>
      <strong>Delay</strong> gives <strong>Group delay</strong> and <strong>Phase delay</strong> at
      the reference — the median over the same reference band the corners use, or the value at the
      peak under a Peak reference — and <strong>GD minimum</strong> / <strong>GD maximum</strong>, the
      extremes over the whole measured band with the frequency each sits at. A negative group delay
      is shown in red. An extreme on the first or last measured column carries an amber
      <strong>edge</strong> badge and a line saying so: it is where the measurement stopped, and the
      delay may go on past the sweep — on an amplifier the maximum is at the low-frequency corner,
      where a 10 Hz high-pass alone is worth some 15 ms. These read from the same curve the chart's
      Delay trace is drawn from, so they mean physical delay only where that curve does. A result
      saved before the delay curves existed says so here and draws no delay curve; measure it again
      to get them.
    </p>
    <p>
      With a target curve set, a fourth card, <strong>Deviation from target</strong>, gives the
      verdict and the worst deviation. <strong>Copy</strong> and <strong>CSV</strong> in the tab strip
      write every figure on the tab, tab-separated or as a file.
    </p>
    <p>
      The reference can be changed after the measurement: the corners are re-found on the curves
      already on screen, without a new run, and the chart's markers follow. Nothing about the
      measurement itself moves — the reference is a reading <em>of</em> the response, not a parameter
      of the stimulus, which is why it lives here and the smoothing, which is baked into the curve,
      stays in the settings.
    </p>
    <ul>
      <li>
        The dropdown after <em>measured down from the</em> — <strong>Passband median</strong> (the default) takes
        the median level over the reference band beside it. <strong>Peak</strong> uses the highest point
        of the curve — right only when the DUT's response <em>is</em> a peak, such as a bandpass
        filter or a tweeter. See <em>Choosing the reference</em> below. The same reference is where
        an output-referred generator level applies — see <em>Setting the level by output</em>.
      </li>
      <li>
        The two <strong>Hz</strong> boxes after <em>over</em> — the band the passband median is
        taken over, 200 Hz – 2 kHz by default. It must lie somewhere the DUT is flat: a band that
        straddles a corner is already part-way down the roll-off, and every figure referenced to it
        shifts with it. The two boxes appear only under the passband median; under <strong>Peak</strong>
        there is no band to take a median over, so they are hidden and the dropdown stands alone.
      </li>
    </ul>
    <p>
      The setting is saved with the measurement like the others, so a result saved afterwards
      records the reference its corners were found against.
    </p>
    <p>
      The two rows answer different questions, which is why one is symmetric and the other is not:
    </p>
    <ul>
      <li>
        <strong>±1 dB</strong> is a <em>flatness</em> figure — the band over which the response stays
        within 1 dB of the reference, above it as well as below. This is the band a datasheet means
        by "20 Hz – 20 kHz ±1 dB".
      </li>
      <li>
        <strong>−3 dB</strong> is a <em>roll-off</em> figure — where the response has fallen 3 dB
        below the reference, and one-sided by convention. On a DUT with a peak inside the sweep it
        can therefore lie beyond that peak, which is correct: the response has not fallen 3 dB
        anywhere before it.
      </li>
    </ul>

    <h3>Choosing the reference</h3>
    <p>
      An output transformer's leakage inductance resonates against its winding capacitance somewhere
      above the audio band, and on a real amplifier that peak is often several dB
      <em>above</em> the passband. Referenced to the peak, the −1 dB threshold is then above the
      whole passband: the search steps off the resonance immediately and both corners land on its
      own skirts, reporting a "bandwidth" a couple of kHz wide centred on the resonance. That is a
      correct measurement of the resonance and says nothing about the amplifier — so the default
      reference is the passband median.
    </p>
    <p>
      Use <strong>Peak</strong> when the DUT's response is itself a single hump and there is no
      passband to reference: a bandpass filter, a tweeter, a driver's impedance rise.
    </p>
    <p>
      If the reference band lies entirely outside the measured range — a 20 kHz – 24 kHz sweep with
      the default 200 Hz – 2 kHz band, say — the panel says so and falls back to the peak, rather
      than quoting figures against a band it never measured.
    </p>

    <h3 id="projections">Nyquist, Nichols, the pole–zero map and the |H(s)| surface</h3>
    <p>
      Each has a page of its own:
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">the Nyquist view</button>,
      <button type="button" class="manual-link" @click="showPage('view-nichols')">the Nichols view</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">the pole–zero map</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">the |H(s)| surface</button>
      — what each one plots, what every mark on it means, and how to read a margin off it. In
      summary:
    </p>
    <p>
      The same data drawn as one complex curve rather than two curves against frequency. Both need a
      genuine complex response, so both are only available when the right channel is the reference.
      Every history item ticked is drawn in its History colour, and the fitted model near-black
      and dashed. On Nyquist a <strong>Crossings</strong> panel beside the plot gives, per curve,
      where it crosses −180° and the gain margin there, plus the frequencies where |G| = 1; the plot
      itself carries the unit circle with the region inside it shaded, |G| rings in dB and, on the
      linear radius, a disc of radius 0.5 round −1. On Nichols a legend in the corner names the
      marks, with amber rings at the crossings the Stability panel quotes. Those marks are
      <em>frequencies on the curve</em>; they are not zeros. Poles and zeros live in a different
      plane altogether, which is the third projection.
    </p>
    <ul>
      <li>
        <strong>Radius: Linear</strong> is the textbook Nyquist plot — distances mean what they look
        like. <strong>dB</strong> keeps a much wider range on screen but is no longer
        distance-preserving, so read margins from the numbers rather than from how close the curve
        looks to −1.
      </li>
      <li>
        <strong>Restore removed delay</strong> puts the bulk delay the estimator removed back, so
        the contour is the physical one; its page says when to leave it off.
      </li>
      <li>
        <strong>Show fitted model</strong> draws the Poles and zeros panel's model over the
        measurement on Nyquist and Nichols, and <strong>Hide out of band from the plot</strong>
        (on by default) leaves the fit's extrapolated roots off the two s-plane views.
      </li>
      <li>
        <strong>Poles/zeros</strong> draws the fitted model's roots in the s-plane, in hertz: σ/2π
        along the bottom, jω/2π up the side, a violet × per pole and a teal ○ per zero, conjugates
        included, on the same square scale so a Butterworth's poles sit on a circle. The right
        half-plane is tinted red, dotted rays mark constant damping, and the measured band is drawn
        in green — a half-ring between its decades on the <strong>Log</strong> radius, a line on the
        jω axis on <strong>Linear</strong> — the only part of the plane the data spoke for; a root
        outside it is faded with an amber label, being the fit's extrapolation. Hover a root for its
        frequency, Q and damping.
      </li>
    </ul>

    <h3>Stability panel</h3>
    <p>
      Under <strong>Stability</strong> in the rail, filled under Nyquist and Nichols — the other views
      have no −1 point to measure from, and there it says so. Gain and phase margins with the frequency each occurs at, and an <strong>Invert loop sign</strong>
      toggle for whether the summing-junction inversion sits inside the measured path.
    </p>
    <div class="manual-note">
      <p>
        Margins describe a <strong>loop gain</strong>. They mean stability only if this sweep
        measured one — the generator injected in series into the feedback path, with the two inputs
        either side of the injection. An amplifier measured input-to-output yields a closed-loop
        response, from which a margin is a number about nothing.
      </p>
    </div>

    <h3>Poles and zeros</h3>
    <p>
      The drawer's <strong>Poles &amp; zeros</strong> tab, with the written-out H(s) in
      <strong>Transfer function</strong> beside it; both tabs are there under the four views that
      fit a model, and not under Bode. A rational s-domain fit of whatever band is currently plotted. Four tiles head it — the
      model's <strong>Order</strong>, the <strong>Fit error</strong> (green while the model tracks
      the measurement, amber when it does not), the <strong>DC gain</strong> and how many
      <strong>Roots out of band</strong> there are. Under them a frequency map lays every root on a
      log-frequency line, poles above it and zeros below, over the shaded band the sweep covered; a
      root too far outside that band to place — a zero at the origin, typically — is drawn at the
      end of the axis with an arrow and its frequency beside it. The table under the map lists each
      root with its frequency, Q, order (a conjugate pair counts twice) and whether it is in band or
      right-half-plane. The residual is what makes the table
      falsifiable: the panel says so plainly when the model does not follow the measurement, and
      warns when a pole–zero pair moves the response by less than a decibel across the band, which
      is the fit spending order on noise. A root outside the measured band is an extrapolation —
      widen the sweep rather than trusting one — and when the lowest root is <em>below</em> the
      band the DC gain is one too, so its tile reads <strong>≈ …</strong> in amber and a note under
      the table names the root that causes it. If every root is outside the band, the panel says
      that as well: the sweep has then constrained no component at all.
      <strong>Choose order automatically</strong>, in the panel's header, searches orders with as many zeros as poles;
      untick it to set <strong>Poles</strong> and <strong>Zeros</strong> separately, and set Zeros
      to 0 for an all-pole DUT — any of the simulator's four classic filters, say — which is
      otherwise fitted with as many zeros as poles and spends them on noise. The same roots
      are drawn by the <strong>Poles/zeros</strong> projection; the table and the map always show
      one fit.
    </p>
    <p>
      The order is <strong>saved with the measurement</strong>, so a pinned Poles/Zeros pair comes
      back when you reopen it, and a report of that measurement fits at the order you chose rather
      than re-deciding automatically. A measurement that never touched the controls stays on
      <em>Choose order automatically</em>.
    </p>
    <p>
      The fit follows whichever run the plot draws <strong>solid</strong>: the live measurement when
      there is one, and otherwise the first checked history item. So opening a saved result from
      History and switching to Poles/zeros gives you its roots, its stability margins and its
      measured band, with no need to measure again. One fit at a time — a table of roots describes
      one model, so a second checked run is drawn as a contour and nothing more.
    </p>

    <h2>Cursor readout</h2>
    <p>
      Hovering a chart gives every curve's figures at one frequency in a single table, one row per
      curve — each input, each history item, and on Nyquist and Nichols the fitted model — with that
      curve's colour and its <strong>magnitude</strong> and <strong>phase</strong> side by side, plus
      the delay and coherence on Bode when those traces are on, and <strong>Re</strong> and
      <strong>Im</strong> on Nyquist. On Bode the frequency is also written on the x axis under the
      cursor line, and on the two complex planes a ring marks each curve where it is at that
      frequency. History item names lose whatever they all start with, which the Bode header lists
      once in the Bode chart's header in a report.
    </p>
    <p>
      <strong>Cursor readout</strong> in the <strong>View ▾</strong> menu chooses where that table goes, and the choice is
      one setting for all three views:
    </p>
    <ul>
      <li><strong>Floating</strong> — a card beside the cursor, over the plot, flipping to the other side near the right edge. Nothing on the page moves when the pointer enters or leaves.</li>
      <li><strong>Docked</strong> — a column beside the plot (under it on a narrow window), always the same width whether it holds a reading or not, so the plot is never resized by the pointer. On Nyquist and Nichols it sits above the Crossings table. The chevron in its header folds it away and gives the width to the plot; the strip left behind brings it back.</li>
    </ul>
    <p>
      <strong>Click</strong> the chart to pin the readout at a frequency, so the pointer can go
      elsewhere — the pin button on the card, or the <strong>pinned</strong> chip in the docked
      column, lets go of it again. The form and the fold are kept for this browser rather than
      stored with the measurement, being about how you read a chart rather than about what was
      measured.
    </p>

    <h2>Display panels</h2>
    <p>
      <strong>Autofit</strong> on the chart's toolbar fits
      every axis the view is showing, frequency first. The axis windows are under
      <strong>Range</strong> in the rail, <strong>Frequency range (Hz)</strong> first, then whichever
      the view has:
      <strong>Gain range</strong> (or <strong>dBV range</strong>, whichever view is showing — each
      remembers its own) and <strong>Delay range</strong>
      (in µs or ms, following the window's size) while a delay trace is selected. The phase has no
      window of its own: it is drawn wrapped into ±180° on an axis fixed to the bottom half of the
      plot, as STEPS draws one, so there is nothing to set and nothing for Autofit to fit.
      <strong>Display</strong> in the rail holds the rest:
      <strong>Projection</strong> chooses Bode, Nyquist, Nichols, Poles/zeros or |H(s)|, and under Bode
      <strong>View</strong> switches FR (dBV) against Gain (dB); then the channel checkboxes, the
      bandwidth markers and the extra traces — the Phase and Coherence checkboxes and the
      <strong>Delay</strong> selector (None, Group delay, Phase delay).
      <strong>Autofit when measurement done</strong> refits at the end of every pass, the delay
      window included.
    </p>

    <h2>Zooming</h2>
    <p>
      Drag a box across the Bode plot to zoom both axes; the toolbar then shows
      <strong>Back</strong>, which steps back through the zooms, and <strong>Reset zoom</strong>.
      Double-click, press Reset zoom, or change any of the display panel's own axis bounds, to return to
      the window the panel names — those bounds are the window, not a starting suggestion. On Nyquist and Nichols,
      drag a box to zoom and use the same Reset zoom button. To keep a zoom, open
      <strong>Set axis</strong> and press Apply. Zooming the Bode plot also narrows the
      band the pole–zero fit is taken over, which is the intended way to fit one region of a
      response rather than all of it.
    </p>

    <h2>Screenshot and report</h2>
    <p>
      <strong>Screenshot</strong> in the toolbar downloads the plot on screen — Bode, Nyquist,
      Nichols or the pole–zero map — as a 1600 × 900 PNG in the light colour scheme, at the zoom on screen, with the
      bandwidth markers and any overlays. <strong>Report…</strong> makes a PDF of this measurement:
      the results ticked in its dialog, the current one among them, with any of the four
      projections, the notes, the settings and the Measurements panel's readings, as chosen; a stored
      result has its own Report button in History details. The report's charts follow the display
      panel's view and ranges, not the zoom. See <em>Projects, saving and history</em> for the
      details and the project report.
    </p>

    <h2>Reading it</h2>
    <ul>
      <li>
        <strong>Ripple that appears only where the DUT distorts is not response.</strong>
        Deconvolving a sweep also recovers the DUT's harmonic distortion, which lands in the same
        record as a comb of ripple over exactly the band that distorts. Lowering the drive shrinks
        it — which diagnoses it. Smoothing and averaging do not.
      </li>
      <li>
        <strong>Take the reference from the right input for anything phase-related.</strong> Without
        it there is no phase, no Nyquist, no Nichols and no margins.
      </li>
      <li>
        <strong>Check coherence before believing the extremes.</strong> The bottom of a sweep has
        the least stimulus energy per bin and is where a response first stops being a measurement.
      </li>
    </ul>

    <p>
      When the chirp's assumptions get in the way — a DUT that will not tolerate a wideband sweep,
      or one whose behaviour depends on being driven at one frequency at a time — use
      <button type="button" class="manual-link" @click="showPage('stepped-response')">
        Stepped sine response
      </button>
      instead. It produces the same curves from the same code, one tone at a time.
    </p>
  </div>
</template>
