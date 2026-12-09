<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Oscilloscope</h1>

    <p>
      The waveform itself, against time: a triggered capture of up to one second, drawn as it was
      sampled. Everything else in this app answers a question about a signal — how much distortion,
      how flat, how quiet. This one shows you the signal, which is what you want when the question
      is <em>what is it doing</em>: clipping on one half, ringing after an edge, a burst of hum once
      a second, a transient that no average survives.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-oscilloscope')">
        the wiring diagram
      </button>
    </p>

    <h2>What is on this screen</h2>
    <p>
      Every function of this screen in one list, as a map of the sections below. None of it has to
      be touched to take a capture — a stimulus, a trigger level and <strong>Run</strong> are
      enough. The rest is for when the picture has raised a question.
    </p>
    <p>
      The settings are on the icon rail at the left. Under <strong>Setup</strong>:
      <strong>Generator</strong>, <strong>Acquire</strong> (the sample rate, the timebase, the
      pre-trigger and the channels, with the <strong>Record</strong> panel under them),
      <strong>Trigger</strong>, <strong>Filters</strong> and <strong>Mask</strong>. Under
      <strong>View</strong>: <strong>Vertical</strong>, <strong>Math</strong> and
      <strong>Display</strong> (the view, which traces are drawn and how, persistence and the
      cursors). Each opens over the chart, or pins beside it and the chart makes room.
      <strong>Autoset</strong>, <strong>Force trigger</strong>, <strong>Run</strong>,
      <strong>Single</strong> and <strong>Stop</strong> are in the bar at the top, beside the
      measurement's name. Under the chart, the results drawer holds <strong>Selected
      measurements</strong>, <strong>Reading over time</strong>, <strong>Annotations</strong>,
      <strong>Notes</strong> and <strong>History</strong>.
    </p>
    <p>
      Above the plot, the chart card has three rows. The <strong>status strip</strong> says whether
      the scope is running, what the trigger is doing (Armed, Ready, Trig'd, Auto, Scan or Stop), and any
      flag on the record on screen — averaged, untriggered, the mask verdict — followed by the time
      window and the record length. The <strong>toolbar</strong> carries the four knobs turned most:
      <strong>Time/div</strong>, <strong>V/div</strong>, <strong>Centre (V)</strong> and
      <strong>Trig level (V)</strong>, each with <strong>−</strong>/<strong>+</strong>. Time/div and
      V/div open the 1-2-5 grid behind the value; Centre and Trig level are typed. Centre moves one
      division a press, and the trigger level a tenth of one. Then <strong>Y–T</strong> /
      <strong>X–Y</strong>, the time and level cursor buttons, <strong>Autofit</strong>, the zoom
      buttons, and <strong>View</strong> (Drawing, the Show switches, Persistence, and the cursors'
      style and mode). The <strong>legend row</strong> under it has the L and R switches,
      <strong>Math 1</strong> and <strong>Math 2</strong> (click one to open the Math panel), a chip
      for each selected measurement with its × and a <strong>+</strong> to add more, and a chip for
      each stored capture you have ticked in History. The zoom bar sits under that.
    </p>

    <h3>Acquisition</h3>
    <ul>
      <li>
        <strong>Sample rate</strong> — 48, 96 or 192 kS/s on a QA403, 384 kS/s with the experimental
        setting (input only, the generator stands down), or whatever the card offers on a sound card.
      </li>
      <li>
        <strong>Timebase</strong> — 2 µs/div to 100 ms/div on a 1-2-5 ladder, stepped with
        <strong>−</strong>/<strong>+</strong> or picked out of the grid behind the value. The record
        is ten divisions of it, so 20 µs to 1 s.
      </li>
      <li><strong>Channels</strong> — capture the left input, the right, or both.</li>
      <li>
        <strong>Run modes</strong> — <strong>Auto</strong> (draws something whether or not the
        trigger fires), <strong>Normal</strong>, <strong>Single</strong>, and <strong>Roll</strong>,
        which has no trigger at all and scrolls the newest window past.
      </li>
      <li>
        <strong>Accumulation</strong> — <strong>Normal</strong>, <strong>Average</strong> ×2 to ×256
        (records aligned to a fraction of a sample first), or <strong>Envelope</strong>, the band
        every record since the reset has stayed inside.
      </li>
      <li>
        <strong>Pre-trigger</strong> — 0 to 100 % of the record, typed or dragged on the chart's top
        edge.
      </li>
    </ul>

    <h3>Trigger</h3>
    <ul>
      <li>
        <strong>Five kinds</strong> — <strong>Edge</strong>, <strong>Pulse width</strong> (the glitch
        trigger), <strong>Window</strong> (into or out of a band), <strong>Dropout</strong> (fires
        when the signal stops) and <strong>Runt</strong> (an edge that did not reach the far
        threshold).
      </li>
      <li>
        <strong>Source</strong> — either input, or <strong>Stimulus</strong>: the generator's own
        repeat, which has no jitter at all and holds a chirp or periodic noise still.
      </li>
      <li>
        <strong>Level</strong> (with a <strong>50 %</strong> button), <strong>slope</strong>,
        <strong>hysteresis</strong> and <strong>holdoff</strong>, plus a second threshold where the
        kind takes a band and width bounds for pulse width.
      </li>
      <li>
        <strong>Trigger state</strong> beside the run dot — Armed, Ready, Trig'd, Stop, Auto or
        Scan — and the capture rate on the chart's own header.
      </li>
    </ul>

    <h3>Views</h3>
    <ul>
      <li><strong>Y–T</strong> — the waveform against time.</li>
      <li>
        <strong>X–Y</strong> — one input against the other, with phase, correlation and the
        amplitude ratio under it.
      </li>
      <li>
        <strong>Eye</strong> — the window folded on the signal's own measured period, with the spread
        at each phase and the crossing jitter.
      </li>
      <li>
        <strong>Zoom</strong> — drag a box on the plot, or drive the bar under it;
        <strong>Back</strong>, <strong>Reset zoom</strong> and <strong>Set axis</strong>. Zoom far
        enough and the analyzer sends every sample rather than a decimated picture.
      </li>
      <li>
        <strong>Autofit</strong> (frames what is drawn, reference traces included),
        <strong>Autoset</strong> (timebase from the measured frequency, plus the vertical and the
        trigger level), and an <strong>Autoscale</strong> mode on each of the V/div and Time/div
        knobs.
      </li>
    </ul>

    <h3>How the trace is drawn</h3>
    <ul>
      <li>
        <strong>Lines</strong>, <strong>sin(x)/x</strong> reconstruction, or <strong>Dots</strong>,
        which draws nothing the analyzer did not measure.
      </li>
      <li>
        A <strong>min/max band</strong> wherever a column covers more than one sample, and raw
        samples once the window is tight enough to say <em>every sample drawn</em>.
      </li>
      <li>
        <strong>Thick lines</strong>, <strong>data-point markers</strong>, and a show/hide per
        channel.
      </li>
      <li>
        <strong>Persistence</strong> — keep the last 8, 32 or 128 records as a haze, or every one of
        them, in the channel's own colour or on a colour map.
      </li>
    </ul>

    <h3>Derived traces</h3>
    <ul>
      <li>
        <strong>Two math channels</strong> — A−B, B−A, A+B, A×B, A÷B, −A, −B, dA/dt, dB/dt, ∫A dt
        and ∫B dt, each with its own axis and unit, computed on the samples rather than on the drawn
        columns, with the two sources chosen per channel.
      </li>
      <li>
        <strong>Residual</strong> — one sine fitted to the window and subtracted, so what is left is
        the distortion and the noise.
      </li>
      <li>
        <strong>Reference traces</strong> — any stored capture drawn beside the live one, cut to the
        same window and read through the same display path.
      </li>
      <li>
        <strong>Pass/fail mask</strong> — a reference widened by a time and a level tolerance, with a
        running tally and a verdict on the header.
      </li>
    </ul>

    <h3>Measurements</h3>
    <ul>
      <li>
        <strong>Thirty-one readings</strong> in four groups — vertical (peaks, settled levels, RMS and
        spread, averages, shape), horizontal (rate, widths, edges, peak times), area, and channel
        delay — each taken off whichever trace you point it at.
      </li>
      <li>
        <strong>Statistics</strong> per reading: count, mean, min, max, peak-to-peak and standard
        deviation, over the records this screen read.
      </li>
      <li>
        <strong>Trend</strong> and <strong>distribution</strong> plots of one chosen reading, which is
        what separates a drift from a jump from an alternation.
      </li>
      <li>
        <strong>Cursors</strong> — a time pair, which also gates every reading to the stretch between
        them, and a level pair with a <strong>Track</strong> mode that follows the trace; Δt, ΔV and
        the slope between them.
      </li>
    </ul>

    <h3>The generator</h3>
    <ul>
      <li>
        A stimulus staged on this screen and kept apart from the FFT screen's — tone, square,
        triangle, sawtooth, pulse, tone burst, DC, noise, chirp, multitone or a
        <code>.wav</code> played on a loop — editable while the run goes on.
      </li>
    </ul>

    <h3>Keeping a capture</h3>
    <ul>
      <li>
        <strong>Save</strong> the record as a result, with its settings and its notes, and reopen it
        later under any display setting.
      </li>
      <li>
        <strong>Annotations</strong> on the Y–T view (a point, a region or a rule), a
        <strong>screenshot</strong>, and a <strong>PDF report</strong> that draws whichever view the
        measurement was last read in.
      </li>
      <li>
        Two flags on the header where they apply: a <strong>spliced</strong> record, and one
        <strong>Auto</strong> forced with nothing having crossed the level.
      </li>
    </ul>

    <h2>There is no trigger socket, and that is an advantage</h2>
    <p>
      A bench scope waits for an event and then starts recording. This analyzer streams continuously
      and never stops, so a capture is a <em>window chosen out of the stream</em> — the samples
      before the trigger were already in hand when it fired. Pre-trigger therefore costs nothing:
      <strong>100 %</strong> is a legal setting, and a record that is entirely history is as cheap
      as one that is entirely future. It also means the trigger is software, so it can be moved,
      re-levelled and re-armed on a capture already running without restarting anything.
    </p>
    <p>
      What a capture is <em>not</em> is a continuous recording cut into lengths. Each record is
      found and taken on its own: the trigger is walked over the samples as they arrive, the record
      is whole once its post-trigger half has landed, and only then does the search for the next
      event begin. The stream between one record and the next carries on and is not captured by
      anything.
    </p>

    <figure class="manual-figure">
      <svg viewBox="0 0 520 176" role="img" aria-label="A timeline in three rows. The top row is the continuous stream, divided into blocks of about 21 milliseconds. The middle row shows three triggered records taken out of it, each shorter than the spacing between them, with shaded pre-trigger history before each trigger and unrecorded stream in the gaps between them. The bottom row shows that only one of the three records reaches the chart.">
        <!-- The block grid, drawn again across the records row so a record is visibly not aligned
             to it. Two segments rather than one full-height line: the band between them carries
             the labels, and a guide through them strikes the words out. -->
        <line x1="138" y1="20" x2="138" y2="40" class="dashed tap" />
        <line x1="226" y1="20" x2="226" y2="40" class="dashed tap" />
        <line x1="314" y1="20" x2="314" y2="40" class="dashed tap" />
        <line x1="402" y1="20" x2="402" y2="40" class="dashed tap" />
        <line x1="138" y1="98" x2="138" y2="128" class="dashed tap" />
        <line x1="226" y1="98" x2="226" y2="128" class="dashed tap" />
        <line x1="314" y1="98" x2="314" y2="128" class="dashed tap" />
        <line x1="402" y1="98" x2="402" y2="128" class="dashed tap" />
        <!-- The stream -->
        <text x="50" y="12" class="muted">One continuous stream, delivered a block at a time</text>
        <rect x="50" y="20" width="440" height="20" />
        <line x1="50" y1="52" x2="138" y2="52" class="tap" />
        <line x1="50" y1="48" x2="50" y2="56" class="tap" />
        <line x1="138" y1="48" x2="138" y2="56" class="tap" />
        <text x="144" y="56" class="muted">one block &mdash; 21.3 ms on a QA403, 4096 frames at 192 kS/s</text>
        <!-- The records -->
        <text x="50" y="78" class="muted">A record is a triggered window out of it &mdash; 3840 frames for 20 ms</text>
        <text x="90" y="94" text-anchor="middle" class="muted">trigger</text>
        <text x="191" y="94" text-anchor="middle" class="muted">not captured</text>
        <line x1="191" y1="98" x2="191" y2="112" class="dashed tap" />
        <line x1="152" y1="112" x2="230" y2="112" class="dashed tap" />
        <rect x="70" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="230" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="330" y="100" width="20" height="26" fill="currentColor" fill-opacity="0.12" stroke="none" />
        <rect x="70" y="100" width="82" height="26" />
        <rect x="230" y="100" width="82" height="26" />
        <rect x="330" y="100" width="82" height="26" />
        <line x1="90" y1="96" x2="90" y2="130" />
        <line x1="250" y1="96" x2="250" y2="130" />
        <line x1="350" y1="96" x2="350" y2="130" />
        <!-- What reaches the chart -->
        <text x="271" y="142" text-anchor="middle" class="muted">replaced</text>
        <text x="371" y="142" text-anchor="middle" class="muted">replaced</text>
        <line x1="111" y1="130" x2="111" y2="148" />
        <line x1="107" y1="143" x2="111" y2="148" />
        <line x1="115" y1="143" x2="111" y2="148" />
        <rect x="70" y="150" width="82" height="18" />
        <text x="160" y="163" class="muted">one record on the chart, up to about thirty a second</text>
      </svg>
      <figcaption>
        The trigger is found as the samples go past, so the shaded pre-trigger history was already
        in hand when it fired. A record straddles the block grid freely &mdash; but no more than one
        of them can be finished per block.
      </figcaption>
    </figure>

    <p>
      Three things decide how often the picture changes, and the first is the one nobody expects.
      Samples arrive a <strong>block</strong> at a time, and the capture advances once per block, so
      <strong>at most one record is finished per block</strong>. The block is not a setting on this
      screen: it belongs to the device. On a <strong>QA403</strong> the oscilloscope asks for
      blocks of a fixed <em>time</em>, about 21 ms, so the number of frames follows the sample rate
      and the ceiling is the same at every rate up to 192 kS/s. A <strong>sound card</strong>
      delivers a fixed 1024 frames whatever the rate, so its block gets shorter as the rate rises.
    </p>
    <table>
      <thead>
        <tr>
          <th>Sample rate</th>
          <th>QA403</th>
          <th>Sound card &mdash; 1024 frames</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>48 kS/s</td><td>1024 frames, 21.3 ms &mdash; 47 records a second</td><td>21.3 ms &mdash; 47 a second</td></tr>
        <tr><td>96 kS/s</td><td>2048 frames, 21.3 ms &mdash; 47 a second</td><td>10.7 ms &mdash; 94 a second</td></tr>
        <tr><td>192 kS/s</td><td>4096 frames, 21.3 ms &mdash; 47 a second</td><td>5.3 ms &mdash; 188 a second</td></tr>
        <tr><td>384 kS/s</td><td>4096 frames, 10.7 ms &mdash; 94 a second</td><td>&mdash;</td></tr>
      </tbody>
    </table>
    <p>
      One exception on a QA403: if something is already playing at that sample rate when you press
      Run &mdash; a pass-through, or a generator left on from another screen &mdash; the oscilloscope
      joins that stream as it is, 4096-frame blocks and all, rather than interrupt the output to
      reopen it. At 48 kS/s that is 12 records a second until the output is stopped.
    </p>
    <p>
      Those are ceilings rather than rates, and the right-hand column is one nothing downstream
      keeps up with: the run looks for a finished record every 10 ms, so it cannot collect more
      than about a hundred a second however fast the trigger fires. Past that the engine replaces
      a record before it has been collected, and one that is never collected is neither counted nor
      averaged &mdash; reachable only on a sound card at a high rate with a record of a few
      milliseconds.
    </p>
    <p>
      So on a QA403 the sample rate does not change how often the picture updates. Whether you reach
      that ceiling at all depends on the record, and at a long one you never come close. A record
      shorter than a block usually finishes inside the block its trigger landed in; a 20 ms record
      on a QA403 is nearly a whole block long and takes one or two of them; and a
      <strong>500 ms</strong> record is about twenty-three blocks long, so what governs is the time
      it takes to fill rather than the block at all &mdash; roughly 400 ms between records, two or
      three a second, and the chart then collects every one of them.
    </p>
    <p>
      At that length the gaps in the figure above close up and <em>invert</em>. The next trigger
      comes about 400 ms after the last one, but the record it starts reaches 125 ms back for its
      pre-trigger history &mdash; so it begins before the previous record ended, and consecutive
      captures <strong>overlap</strong> rather than leaving stream uncaptured between them. Dead
      time is what you get when the record is short against the block; it is not a rule.
    </p>
    <p>
      Then only one finished record is kept at a time &mdash; a new one replaces whatever had not
      been collected &mdash; and the chart asks for the next one as soon as it has drawn the last,
      held to about <strong>thirty a second</strong>. So at a short record some of what is captured
      is still replaced before anybody sees it. The <strong>record</strong>
      count under the chart is what the run <em>collected</em>; the trace in front of you is the
      last one that was asked for. Nothing keeps the ones in between: the capture buffer holds about twice
      the record length, so there is no history to scroll back into, and a one-off event is caught
      by arming <strong>Single</strong> rather than by watching a running trace go by.
      <strong>Roll</strong> (below) is the one exception to all of this &mdash; no trigger, and the
      record is simply the newest window.
    </p>
    <p>
      You do not have to take any of those figures on trust. Configuration &rsaquo; Diagnostics has
      <strong>Show the oscilloscope's capture rate</strong>, which puts a badge on the chart while a
      run is going reading all three per second &mdash; committed, collected, drawn &mdash; with the
      breakdown and the counts behind them in its tooltip. It is off by default, it costs no extra
      requests (the figures ride on polls that already happen), and the same three are written to
      the log at the end of every run whether or not the badge is shown. The last of the three is
      the one that decides how fast <strong>Persistence</strong> builds a picture, since the haze
      accumulates once per record drawn.
    </p>

    <h2>Acquisition</h2>
    <p>
      <strong>Every control here is live.</strong> A scope is set up while it is running, so
      changing the record length, the pre-trigger or the channel pair hands the new setting to the
      capture in flight — nothing stops and nothing is lost but the records already accumulated.
      The <strong>sample rate</strong> is the one exception: it re-clocks the analyzer, which cannot
      be done to a capture already under way, so changing it stops and starts the run for you.
      Either way the persistence picture, the averaging or envelope, and the measurement statistics
      start again, because records taken under two configurations are not one population.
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
          <td>Sample rate</td>
          <td>
            The capture rate, and with it the finest detail there is: one sample every 5.2 µs at
            192 kS/s, 20.8 µs at 48 kS/s. The one control here that cannot be handed to a capture
            already running, because it re-clocks the analyzer — so changing it stops and starts
            the run for you, in the background.
          </td>
        </tr>
        <tr>
          <td>Time/div</td>
          <td>
            The timebase, 2&nbsp;µs/div to 100&nbsp;ms/div in 1-2-5 steps, on a tile with
            <strong>−</strong> and <strong>+</strong> either side of it: one press is one step, and
            hovering either button names the rung it is about to give. Press the
            figure itself for the whole ladder at once, laid out as decades down and ×1 ×2 ×5
            across — where you can also see that there is nothing below 2&nbsp;µs and nothing above
            100&nbsp;ms. With that open, the wheel and ← → step as well, and Esc closes it. The
            plot is ten divisions wide, so the record is ten times this — which the badge quotes,
            together with the sample count, because what the timebase costs is memory. Up to one
            second; longer is the stream recorder's job (Configuration ▸ Diagnostics).
            <strong>The zoom is a second look rather than the timebase</strong>: drag a box on the
            plot and the per-division readout above it follows what is <em>drawn</em> rather than
            what was captured, with <strong>Back</strong> and <strong>Reset zoom</strong> beside
            it. Stepping the timebase <em>ends</em> such a zoom and draws the new record whole,
            which is what the knob means — a window from the capture before it would be a
            different stretch of a different capture.
            <strong>Autoscale</strong>, the button at the right of the tile, is a
            <em>toggle</em>: pressed, it sets the timebase to five cycles of whatever frequency the
            record measured, and left on it keeps it there as the frequency changes. It lights
            while it is on. See <a href="#scope-autoscale">Autoscale</a> below.
          </td>
        </tr>
        <tr>
          <td>Pre-trigger (%)</td>
          <td>
            How much of the record sits before the trigger, 0 to 100 — or
            <strong>drag the amber T along the top of the plot</strong>, which is the same setting
            by eye and lands on whole percentages. The axis is measured from the trigger, so
            t&nbsp;=&nbsp;0 never moves: what the drag moves is the record under it. What these settings add up to — the record in
            samples, the sample interval and what one capture costs end to end — is in the
            <strong>Record</strong> panel at the foot of the rail.
          </td>
        </tr>
        <tr>
          <td>Channels</td>
          <td>
            Which inputs are captured — a scope's CH1 and CH2 buttons. An input that is not captured
            is not drawn, is not measured and is not saved; whether a <em>captured</em> channel is
            drawn is the Display item's own pair.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Trigger</h2>
    <p>
      <strong>Mode</strong>, <strong>Records</strong>, <strong>Source</strong>,
      <strong>Kind</strong>, <strong>Slope</strong> and <strong>Condition</strong> are lists that
      draw each option as a small figure of what it does, and the button shows the chosen one's
      figure. <em>Edge</em>, <em>Pulse width</em>, <em>Window</em>, <em>Dropout</em> and
      <em>Runt</em> are five words to parse where five pictures are scanned — and every row says
      what it finds while the list is open, which is when you are choosing. Open one with a click
      or with ↑/↓, move with the arrows, choose with Enter, and leave with Escape.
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
          <td>Mode</td>
          <td>
            <strong>Auto</strong> draws a record anyway if nothing crosses the level within the
            timeout, and marks it <em>Untriggered</em> — what stops a mis-set level looking like a
            dead input. <strong>Normal</strong> waits as long as it takes and shows nothing until
            something qualifies. <strong>Single</strong> catches one record and holds it.
            <strong>Roll</strong> has no trigger at all — see <strong>Roll</strong> below.
          </td>
        </tr>
        <tr>
          <td>Records</td>
          <td>
            What the analyzer does with each record after the first — <strong>Normal</strong>,
            <strong>Average</strong> or <strong>Envelope</strong>. See <strong>Averaging and
            envelope</strong> below. Disabled under Single and Roll, which produce nothing to
            combine.
          </td>
        </tr>
        <tr>
          <td>Average over</td>
          <td>
            How many records the mean is of, 2 to 256. Shown only under <strong>Average</strong>;
            the note under the control says how long that many will take to settle.
          </td>
        </tr>
        <tr>
          <td>Kind</td>
          <td>
            <strong>Edge</strong>, <strong>Pulse width</strong>, <strong>Window</strong>,
            <strong>Dropout</strong> or <strong>Runt</strong> — what the analyzer is looking for. See
            <strong>The advanced triggers</strong> below. Edge is what a scope does unless you tell
            it otherwise.
          </td>
        </tr>
        <tr>
          <td>Source</td>
          <td>
            Which channel the trigger watches — or <strong>Stimulus</strong>, which watches no
            channel at all and fires on the generator's own repeat. See <strong>The stimulus
            trigger</strong> below. A channel source must be one of the captured channels.
          </td>
        </tr>
        <tr>
          <td>Slope</td>
          <td>
            Rising, falling or either — and <em>what</em> that selects depends on the kind. On an
            edge trigger it is the direction through the level; on a pulse-width trigger it decides
            which stretch is the pulse (rising measures the stretch <em>above</em> the level); on a
            window trigger it chooses between entering and leaving the band.
          </td>
        </tr>
        <tr>
          <td>Level (V)</td>
          <td>
            The threshold. Normally set by <strong>dragging the dashed line</strong> on the chart;
            the box is for a figure you already know. <strong>0 V</strong> puts it on ground, which
            needs nothing to have been captured, and <strong>50 %</strong> puts it half way between
            the extremes of the record on screen — the trigger source's own extremes, not both
            channels', since a level between two traces is a level on neither.
            <br /><br />
            The figure is in the analyzer's own volts, and <strong>the dashed line may sit a few
            millivolts away from it on the axis</strong>. That is deliberate. The trigger compares
            the input as the analyzer delivers it, which includes the input's own standing offset —
            about −4.6&nbsp;mV on a QA403's left input and −6.6&nbsp;mV on its right — while the
            trace is drawn with that offset removed (see <em>The signal path</em>). So the line is
            drawn where the trigger really fires against the trace, and a level you drag, or set
            with <strong>50 %</strong> or Autoset, is converted back before it goes in the box:
            50 % on a small symmetric tone reads about −4.6&nbsp;mV there rather than 0. With
            <strong>LF reject</strong> on, the trigger no longer sees the offset and the line sits
            on the figure. On a signal of a volt none of this is visible; on one of ten millivolts
            it is half the waveform.
          </td>
        </tr>
        <tr>
          <td>Second level / Second threshold (V)</td>
          <td>
            The other of the two voltages the window and runt triggers need. The order does not
            matter — the chart and the capture both sort the pair — and both kinds draw the band
            between them. Shown only on those kinds.
          </td>
        </tr>
        <tr>
          <td>No edge within (ms)</td>
          <td>
            The dropout trigger's timeout: how long an absence of qualifying edges has to last.
            Milliseconds, because this is for a signal that <em>stops</em> rather than for a glitch.
            Shown only on that kind.
          </td>
        </tr>
        <tr>
          <td>Condition, Width (µs)</td>
          <td>
            The pulse-width trigger's condition — <strong>shorter than</strong>,
            <strong>longer than</strong> or <strong>between</strong> — and the width or widths it is
            set by. Microseconds, because that is the scale this control is for. Shown only on that
            kind.
          </td>
        </tr>
        <tr>
          <td>Hysteresis (V)</td>
          <td>
            The noise-reject band, drawn as a faint band around the line. The trigger has to leave
            the band on the far side before it will fire again, so raise it when a noisy signal
            fires several times per edge and the trace will not stand still.
          </td>
        </tr>
        <tr>
          <td>LF reject</td>
          <td>
            A high-pass <strong>on the trigger path only</strong>, with its corner beside it. Takes
            mains hum and a drifting baseline out of the scanner’s view, so the trigger fires on
            the signal rather than on what the signal is sitting on. 100 Hz by default, which is
            above the mains rather than on it — a one-pole corner at 50 Hz only halves it.
          </td>
        </tr>
        <tr>
          <td>HF reject</td>
          <td>
            A low-pass on the trigger path only. Takes hiss and switching noise out, so a slow
            waveform triggers once a cycle rather than on every noise excursion through the level.
            20 kHz by default, so nothing a reader is looking at is cut.
          </td>
        </tr>
        <tr>
          <td>Holdoff (ms)</td>
          <td>How long after a capture the trigger refuses to fire again — for a waveform with several qualifying edges per cycle.</td>
        </tr>
        <tr>
          <td>Auto timeout (ms)</td>
          <td>How long <strong>Auto</strong> waits before taking a record anyway. Shown only in Auto.</td>
        </tr>
      </tbody>
    </table>

    <p>
      <strong>Every control takes effect where it is turned.</strong> A scope is set up while it is
      running, so nothing here needs a stop and a start: the settings are handed to the capture in
      flight, within one record. The only exception is the sample rate, which re-clocks the
      analyzer and therefore restarts the run.
    </p>

    <h2>Trigger coupling</h2>

    <p>
      <strong>The record is never filtered by these.</strong> What they change is what the
      <em>scanner</em> sees — which is the gap a filter on the trace cannot close: quietening the
      picture leaves the trigger scanning the raw samples, so a signal riding on hum still fires on
      the hum. Every bench scope answers this with two switches on the trigger path, and so does
      this one. The samples that are kept, measured, drawn and stored are the ones the analyzer
      delivered, hum and all.
    </p>

    <p>
      <strong>What hum actually does to a trigger is worth knowing, because the obvious picture is
      wrong.</strong> It does not make the trigger fire at the hum’s rate: the last crossing before
      any moment is almost always the fast component’s, so the trigger lands on your signal either
      way. What the hum does is move <em>where</em> on the signal’s cycle that crossing falls — the
      sum crosses the level where <em>signal = level — hum</em>, and the hum has moved by the next
      record. That is the complaint: the trace will not stand still.
    </p>

    <p>
      <strong>Both filters are first order, and that is fixed rather than a default.</strong> A
      single pole is 6 dB an octave with the least group delay any causal filter of that slope can
      have, and a trigger reject has no use for a sharp skirt: what it is for is making one feature
      the loudest thing the scanner sees, which a gentle slope does as well as a steep one.
    </p>

    <p>
      <strong>It moves the trigger point, and the panel says by how much.</strong> A causal filter
      delays, so the crossing the scanner finds is later than the one in the samples — by
      <em>1/(2&#960;f<sub>c</sub>)</em> at the far side of the corner, falling toward zero on the
      other. On a repeating waveform that is a fixed offset and harmless: the trace stands still,
      just not quite where an unfiltered trigger would have put it. <strong>On a single shot t = 0
      moves.</strong> Set sensibly the figure is small — an LF reject at 100 Hz is 1.59 ms at worst
      and an HF reject at 20 kHz is 8 µs — and it is worth watching when a reject is set close to
      the signal.
    </p>

    <p>
      <strong>Use it with the hysteresis rather than instead of it.</strong> The two answer different
      halves: a reject is a <em>frequency</em> and hysteresis is a <em>level</em>, and what is left
      after a one-pole reject is a residue that can still cross the level where the signal passes
      through it. Measured on a 100 Hz signal under 0.9 V of 40 kHz noise, an HF reject at 1 kHz
      leaves 23 mV — enough to trigger at the falling edge as well as the rising one, which reads
      as a trace flipping between two positions. A hysteresis past the residue removes it; hysteresis
      alone cannot touch the 0.9 V it started from.
    </p>

    <p>
      Switching both on leaves a band for the trigger to see, and the LF corner has to be below the
      HF one — the other way round passes nothing in between, which is refused rather than left to
      be discovered. The <strong>stimulus</strong> source reads no samples at all, so the coupling
      does nothing under it; the setting is kept and comes back with the source.
    </p>

    <p>
      <strong>These two switches are the whole of this screen’s filtering</strong>, and that is
      on purpose rather than for want of the machinery. The
      <button type="button" class="manual-link" @click="showPage('filter-chain')">
        filter patches
      </button>
      are the FFT screen’s: they filter a stimulus or a capture before the FFT, where the
      question is what a reading is <em>of</em>. Here the question is what the trigger fires on,
      which a single pole answers with the least delay of any filter of that slope — so a chain
      of blocks would buy a sharper corner and pay for it in exactly the quantity that matters.
    </p>

    <h2>The advanced triggers</h2>

    <p>
      An edge trigger fires on <em>every</em> crossing, so a fault that happens once in a thousand
      cycles is one trace in a thousand and is never on screen when you look at it. The other two
      kinds select the fault itself.
    </p>

    <h3>Pulse width — the glitch trigger</h3>

    <p>
      A pulse here is a stretch on one side of the level: with <strong>Slope</strong> rising, the
      stretch <em>above</em> it, measured from the crossing up to the crossing back down. Set a
      width condition and the analyzer fires on a pulse that meets it and on nothing else. A
      crossover notch is a pulse far narrower than the half-cycle around it; an output that has
      latched is one far wider; neither can be picked out by a level alone.
    </p>

    <p>
      <strong>Both crossings are interpolated</strong>, so a width is measured to a fraction of a
      sample rather than to the nearest one — at 192 kS/s a sample is 5.2 µs, which on a 50 µs
      glitch would be a tenth of the figure. What no interpolation can do is show a pulse narrower
      than one sample: there is no such pulse in any record, so a <strong>shorter than</strong>
      condition below the sample interval is refused rather than left to never fire. Raising the
      sample rate is the lever there.
    </p>

    <p>
      <strong>When it fires depends on which bound you set, and that is deliberate.</strong> With an
      upper bound — "shorter than 50 µs" — the width is not known until the pulse ends, so it fires
      on the pulse's <em>trailing</em> edge. With a lower bound alone — "longer than 50 µs" — it
      fires as soon as the pulse has lasted that long, without waiting for an end, because a level
      that has stuck never produces one and that is exactly the fault the condition is set for. With
      100&nbsp;% pre-trigger the record then shows what led up to it.
    </p>

    <h3>Window — in and out of a band</h3>

    <p>
      Two levels make a band, and the trigger fires on the signal <strong>entering</strong> it
      (Slope rising), <strong>leaving</strong> it (falling) or both (either). It is the trigger for
      something that is supposed to stay put: set the band around a bias point or a rail and trigger
      on leaving, and the capture is of the moment it misbehaved.
    </p>

    <p>
      The band is drawn on the chart between the two lines, in the trigger source's own colour — it
      is to this kind what the hysteresis band is to an edge trigger, the one thing that makes two
      numbers in the rail aimable at a signal. A level off the vertical window is clamped to the
      edge and drawn solid rather than dashed, the way a single level is.
    </p>

    <p>
      <strong>A signal that jumps clean through the band in one sample does not fire.</strong> Each
      sample is either inside or outside and only a transition counts, so a step from below the band
      to above it is outside-to-outside: nothing was ever observed inside. That is also the honest
      answer, since a band narrower than one sample's worth of slew cannot be seen to have been
      entered — and it is why a very tight band simply never fires rather than firing on every edge.
    </p>

    <h3>Dropout — the trigger that waits for nothing</h3>

    <p>
      Every other trigger waits for something to happen. This one fires when a qualifying edge has
      <em>not</em> happened for as long as you set, which is what an intermittent fault actually
      looks like: an amplifier that mutes for a tenth of a second, an oscillator that drops out, a
      connection that goes open. None of them produces an event to trigger on, and with 100 %
      pre-trigger the record is the signal right up to the moment it stopped.
    </p>

    <p>
      <strong>Slope</strong> decides what counts as a sign of life — <strong>Either</strong> means a
      crossing in any direction. Raise the <strong>hysteresis</strong> here before anything else: a
      signal sitting on the level crosses it constantly on its own noise, so without it a dead input
      looks perfectly alive and the trigger never fires at all. Two things worth knowing. The clock
      counts from the <em>first sample of the run</em> as well as from each edge, so an input that
      is already dead fires after one timeout rather than waiting for ever. And a signal that stays
      dead goes on firing once a timeout, which is what keeps something on screen.
    </p>

    <p>
      <strong>It will also fire on a hole in the stream</strong>, and that is worth recognising
      before it is read as a DUT fault. A dropped USB chunk or a starved DAC is a stretch of
      recording with no edges in it. The record says which it was: a capture that spans a drop is
      marked <strong>spliced</strong> on the chart and in the saved measurement, because a hole and
      a dead amplifier look identical in a waveform.
    </p>

    <h3>Runt — an edge that did not make it</h3>

    <p>
      A runt is a pulse that crosses one threshold and fails to reach the other: a stage that cannot
      quite swing to the rail on one cycle in a thousand, a supply that sags under a transient. Set
      the two thresholds either side of where a good pulse goes, and <strong>Rising</strong> catches
      a pulse up that never reaches the upper one. It fires on the way back, where "it never got
      there" becomes known.
    </p>

    <p>
      Neither a level nor a width can pick a runt out — it is exactly as wide as a good pulse and it
      crosses exactly the same lower threshold — which is the whole reason the kind exists. At audio
      bandwidth it is the most marginal of the five: the same fault usually reads better as
      distortion against level on a THD sweep. It earns its keep on a switching or logic waveform,
      and on anything where one cycle in a thousand is the question.
    </p>

    <h2>The stimulus trigger</h2>

    <p>
      This analyzer composes the stimulus, so the stimulus's phase is known exactly rather than
      inferred from the signal coming back — and <strong>Source ▸ Stimulus</strong> turns that into
      a trigger. It fires on the generator's own repeat: no level, no slope, no kind, and no
      jitter. No bench oscilloscope has it, because none of them generates what you are measuring.
    </p>

    <p>
      <strong>What it is for is a stimulus with no edge to find.</strong> A chirp, a periodic-noise
      sequence and a multitone comb have no feature an edge trigger can lock to, so they draw as a
      wash that redraws differently every capture. Triggered on the stimulus they stand perfectly
      still — which is what makes a transient visible in one, and what makes <strong>Average</strong>
      worth anything on them at all, since averaging rests on sample i of every record being the
      same point on the waveform. On a square or a triangle it is still worth having: the trigger
      point is exact rather than interpolated, so there is no sub-sample residue left over.
    </p>

    <p>
      It needs a stimulus whose repeat is a whole number of samples. A <strong>square</strong> and a
      <strong>triangle</strong> are built that way and are what this screen's own generator offers;
      a chirp qualifies too, and is what the frequency-response and impulse measurements play. A
      plain tone is refused, and deliberately — its period is the sample rate over its frequency, a
      whole number of samples only for frequencies nobody types, and rounding it would walk the
      trace sideways a fraction of a sample per cycle. A tone has a clean crossing to trigger on
      instead. Noise is refused for a different reason: the noise this panel stages runs
      continuously rather than repeating, so there is nothing to lock to.
    </p>

    <p>
      <strong>What it is not is absolute phase.</strong> Between the generator writing a sample and
      the ADC returning it there is the output queue, the DUT and the analog path, and this app does
      not measure that delay. So t&nbsp;=&nbsp;0 is a consistent point of the stimulus offset by an
      unknown constant, not the stimulus's own zero crossing. Consistent is the whole of what a
      stable trace needs; for an absolute figure, measure the delay — that is what the frequency
      response's group delay reading is.
    </p>

    <h2>Averaging and envelope</h2>

    <p>
      <strong>Records</strong> decides what happens to each capture after the first, and the two
      modes beyond Normal answer opposite questions.
    </p>

    <table>
      <thead>
        <tr><th>Mode</th><th>What it answers</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Normal</td>
          <td>Each record replaces the one before it. What a scope does.</td>
        </tr>
        <tr>
          <td>Average</td>
          <td>
            <em>What does this signal look like with the noise taken out?</em> The mean of the last
            N records, sample position by sample position: the uncorrelated part falls as
            <strong>√N</strong> while the signal stays — 12 dB of noise floor at 16 records, 24 dB
            at 256. The badge on the chart counts up while it fills.
          </td>
        </tr>
        <tr>
          <td>Envelope</td>
          <td>
            <em>How much does it move?</em> The band every sample position has swept since the run
            started. A signal that repeats exactly draws as a line; jitter, drift, modulation and a
            fault that happens once in a hundred cycles all draw as a band.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Averaging needs a trigger that is standing still</h3>

    <p>
      <strong>This is the one thing that can go wrong silently.</strong> Averaging works because
      sample <em>i</em> of every record is the same point on the same repeating signal — which is
      true only as far as the trigger puts it there. Average records that are <em>not</em> aligned
      and the signal itself is low-passed: the trace comes out smaller and rounder, which reads as
      quieter. Nothing in the analyzer can tell those two apart, so get the trigger steady first
      (raise <strong>Hysteresis</strong> until the trace stands still under Normal), and treat a
      trace whose <em>amplitude</em> fell when you turned averaging on as a trigger problem rather
      than a measurement.
    </p>

    <p>
      Two consequences worth knowing. A record that is marked <strong>Spliced</strong> is left out
      rather than combined — two non-adjacent pieces of the stream are not the same point on the
      waveform as everything already in the average. And anything that changes <em>what</em> is
      being combined starts it again: the mode, the count, the record length, the pre-trigger
      position, a Clear, or a new run.
    </p>

    <h3>Records are aligned between samples before they are combined</h3>

    <p>
      The trigger is interpolated — the analyzer reports where the crossing really was, to a
      fraction of a sample — but a record has to <em>start</em> on a whole sample, so every capture
      ends up with its trigger a different fraction of a sample from its own first frame. One record
      does not care. Combining them does, and nothing about the symptom points at the cause: a
      residual offset spread over half a sample attenuates a sinusoid by
      <strong>0.9 dB at a quarter of the sample rate and 3.6 dB at 0.95 of Nyquist</strong>, which
      reads as a <em>smaller</em> waveform rather than a misaligned one.
    </p>

    <p>
      So each record after the first is read across onto the first one's fractional grid, with the
      same windowed-sinc reconstruction the <strong>sin(x)/x</strong> drawing uses. Measured on a
      60 kHz tone at 192 kS/s — three and a bit samples a period — averaging sixteen records costs
      <strong>0.013 dB</strong> of amplitude, where without the alignment it would cost 1.44. Two consequences
      worth knowing: the <strong>first</strong> record of an accumulation is used exactly as
      captured, so a single capture is never interpolated and its figures are readings of the
      samples themselves; and the correction leaves a small error in the sixteen samples at each
      <em>end</em> of an averaged record, where there is no signal outside to read. Keep an edge you
      are timing away from the very edges of the window.
    </p>

    <p>
      <strong>This is the useful half of equivalent-time sampling, and the other half would buy
      nothing here.</strong> A bench scope interleaves records taken at different fractional offsets
      to synthesise a sample rate above its own, which works because its sampler is slower than its
      front end. On this analyzer the band limit <em>is</em> the ADC's own decimation filter, applied
      before the samples exist — so there is nothing between the samples that the samples do not
      already determine, and nothing above Nyquist left to recover. Interleaving would add noise
      averaging that plain averaging already gives, and no information at all. Measured: reading one
      record between its samples agrees with a record genuinely taken at that offset to within 1 %
      of full scale at 3.2 samples a period, which is the reconstruction's own residue that close to
      Nyquist.
    </p>

    <h3>An envelope is not a waveform</h3>

    <p>
      It is two outlines, so only the questions that are about a band have answers:
      <strong>Vmax</strong>, <strong>Vmin</strong> and <strong>Vpp</strong>. Every other reading
      is <em>absent</em> rather than computed — a mean or an RMS of an outline is
      arithmetic on something that was never a signal, a period or a duty cycle would be a reading
      of the accumulation rather than of the DUT, and a rise time between two outlines is the jitter
      and the edge added together. For the same reason the <strong>math channels</strong>, the
      <strong>X–Y figure</strong>, the <strong>eye</strong> and the <strong>residual</strong> are all
      absent on an envelope.
    </p>

    <p>
      The envelope keeps the worst case rather than the last N records, because what it is read for
      is “how far does this ever move” — a bound that quietly forgot a bad record three captures ago
      would answer a different question every time you looked. <strong>Clear</strong> starts the band
      again.
    </p>

    <p>
      Neither mode is offered under <strong>Single</strong>, which holds one record and so has
      nothing to combine it with, or under <strong>Roll</strong>, whose windows overlap by all but
      one roll step — averaging those would low-pass the signal and an envelope of them would be the
      same band drawn N times.
    </p>

    <h3>Two modes a bench scope has that this one does not need</h3>

    <p>
      <strong>Peak detect</strong> is already how every record works here: the capture keeps every
      sample, and the chart draws the minimum and the maximum of each display column, so nothing
      wider than one sample can hide between pixels. There is nothing to switch on. Zoom in until
      the header reads <em>every sample drawn</em> and you are looking at the samples themselves.
    </p>

    <p>
      <strong>High resolution</strong> — averaging adjacent samples to trade bandwidth for vertical
      detail — is what an in-path low-pass would do, where you could see its corner and its slope
      rather than hiding it behind a single button. That filter has been taken out for now; see
      <strong>The signal path</strong> below.
    </p>

    <h2>Roll</h2>

    <p>
      <strong>Roll draws the newest samples as they arrive, with no trigger.</strong> What is on
      screen is always the last <em>record length</em> of the stream, so <strong>t&nbsp;=&nbsp;0 is
      now</strong> and the whole record sits to its left: the axis runs from
      −<em>record</em>&nbsp;to&nbsp;0 rather than straddling a trigger. Entering or leaving Roll
      therefore moves the time window onto the new axis, because a window from the other side of
      that switch can hold no samples at all.
    </p>

    <p>
      It is for the signals a trigger cannot help with: a drifting bias, a thermal effect, a supply
      sagging over seconds, a slow sweep by hand — anything whose period is comparable with the
      record or which has no period at all. Set a long record (up to a second) and watch it scroll.
    </p>

    <p>
      Four things follow from there being no trigger, and all four are on screen rather than left to
      be worked out. The chart carries a <strong>Rolling</strong> badge. <strong>No trigger line and
      no trigger marker are drawn</strong> — the level, the slope and the hysteresis had no part in
      where this window starts, so a line across the trace would be read as something it is not, and
      those controls are disabled in the Trigger panel while Roll is selected. There is no
      <em>Untriggered</em> flag either, since nothing was meant to trigger. And a saved Roll capture
      reopens with t&nbsp;=&nbsp;0 at its right-hand edge, which is where it was.
    </p>

    <p>
      The window is built <strong>when it is asked for</strong> rather than committed on a clock, so
      a rolling display costs only what the screen is actually reading — and a drop in the stream
      shortens the history available for a moment rather than splicing two pieces of it together: a
      rolled record is never marked spliced, because a window that would cross a break is refused.
    </p>

    <h2>The generator</h2>
    <p>
      This screen has its own, the rail's <strong>Generator</strong> item, and it is staged and saved with the
      measurement — independently of the FFT screen's. Press <strong>Run</strong> or
      <strong>Single</strong> and the stimulus goes out with the capture; change it while the scope
      runs and the change reaches the device without interrupting anything. <strong>Stop</strong>
      silences it. It plays only while the capture does: a control touched while the scope is
      stopped — <strong>Play on</strong> included — stages what the next run will play rather than
      playing it, which is the one place this differs from the FFT screen, where the generator is a
      live control in its own right. Ten stimuli, in the four groups the picker sorts them into: <strong>Tones</strong>
      (one tone or several, and a <strong>tone burst</strong> — a tone switched on and off in whole
      cycles, for what an amplifier does with a signal that <em>starts</em>);
      <strong>Broadband</strong> (a multitone comb, white noise); <strong>Waveforms</strong>
      (square, triangle, <strong>sawtooth</strong> and <strong>pulse</strong> — the first two are
      the ones described on the
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      page, the sawtooth is the only shape here with even harmonics of its own, and the pulse is a
      square with its duty chosen); and <strong>Steady &amp; file</strong> — a signed
      <strong>DC level</strong>, and <strong>Arbitrary (.wav)</strong>, a file played on a loop,
      resampled to the analyzer's own rate and normalised to the level you set.
    </p>
    <div class="manual-note">
      <p>
        <strong>Two of the app's stimuli are deliberately not offered here.</strong>
        <em>Off</em> is not a stimulus — the <strong>Play on</strong> pair is the on/off control, and
        a second way to say "silent" would be two controls disagreeing. The <em>chirp</em> is hidden
        rather than removed: a measurement saved with one still opens on it and still plays it, and
        it is the frequency-response measurements' own stimulus, where it has a screen that knows
        what to do with the result.
      </p>
    </div>
    <p>
      <strong>Stimulus</strong> is a button carrying the chosen kind's figure and name, and it opens
      a dialog of all of them — a figure, a name and a line saying what each is for. Ten names in a
      dropdown are read; ten figures are scanned, in the four groups above — which are by what a
      stimulus is <em>for</em> rather than by what it looks like, which is why the burst is with the
      tones and not with the waveforms. Picking one changes the panel underneath it, since a tone
      asks for a frequency where a burst asks for cycles on and off.
      <strong>Enabled channels</strong> is the same two-segment L/R control the Display and
      Acquisition rails use.
    </p>
    <p>
      There is <strong>no Load</strong> here, unlike the FFT screen's generator. A load in ohms is
      what turns volts into watts, and nothing on this screen reads a power — the oscilloscope
      measures and stores volts. Set it on <strong>FFT analysis</strong> or on whichever sweep is
      going to quote the watts.
    </p>

    <h2>The chart</h2>
    <p>
      Time runs across, <strong>zero is the trigger</strong>, and anything before it is negative —
      the same convention the decay surfaces use. The dashed vertical line marks t = 0 and the
      dashed horizontal one is the trigger level, with its grab handle at the right-hand edge; when
      the level is off the top or bottom of the window the handle becomes an arrow pointing the way
      it went, rather than disappearing.
    </p>
    <p>
      <strong>The zoom bar</strong> across the top of the chart is the whole record, drawn small,
      with a box showing which part of it the chart below is looking at. Drag the box to move the
      window, drag either edge to resize it, or click anywhere on the bar to jump there keeping the
      same span. The dashed amber line on it is the trigger, so the bar says where you are in the
      record even when the chart is showing a tenth of a millisecond of it. It is the whole width
      of the chart under it: the record's own timebase and the window's length are on the chart's
      own status line a few pixels below, so the bar spends its width on the picture instead.
    </p>
    <p>
      The box and the chart are <strong>one window</strong>: dragging the box, dragging the plot and
      pressing Back all move the same thing, so the bar always shows where the chart really is.
    </p>
    <p>
      <strong>Drag to zoom, double-click to reset.</strong> A zoom is not only a magnification: the
      window is sent to the analyzer, which cuts the record to it and — once the window holds no
      more samples than the chart has columns to draw them in — sends <strong>every sample</strong>
      rather than a min/max summary. The header says which you are looking at, and
      <em>every sample drawn</em> is what makes an edge or a rise time believable. Zoomed out, each
      column carries both extremes of what it spans, so nothing narrower than a column can hide.
      <strong>Back</strong> steps out one zoom at a time, <strong>Set axis</strong> writes the
      window into the Vertical item's boxes, and <strong>Reset zoom</strong> goes all the way out.
    </p>

    <h3>Display</h3>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>V/div and Centre</td>
          <td>
            A scope's vertical pair rather than a top and a bottom: eight divisions of a round
            figure, centred where you put it. A graticule is read by counting squares, which only
            works if a square is a round number. Two tiles with <strong>−</strong> and
            <strong>+</strong>, as the timebase has: V/div steps the ladder and opens the same
            kind of grid when you press the figure, while <strong>Centre</strong> has no ladder —
            its buttons move it <em>one division</em> at a time, whatever the V/div is, and you can
            type a figure straight into it. The ladder runs from 10 µV/div to 50 V/div — the bottom
            is under the analyzer's own noise floor, which is the point of having it.
          </td>
        </tr>
        <tr>
          <td>Autoscale (V/div)</td>
          <td>
            The button at the right of the tile, and a <em>toggle</em>: pressed, it fits the
            vertical to the whole of what is drawn — the checked history items included — and
            centres the window on it, which is Autofit's vertical half on its own. Left on it keeps
            doing so as the signal changes, and lights while it is on. See
            <a href="#scope-autoscale">Autoscale</a> below.
          </td>
        </tr>
        <tr>
          <td>Channels (L / R)</td>
          <td>
            Which captured inputs are drawn, each in its own trace colour while it is. An input
            that is not being captured is still shown, greyed, and says where to turn it on.
          </td>
        </tr>
        <tr>
          <td>Trigger level</td>
          <td>Whether the line and its hysteresis band are drawn over the trace.</td>
        </tr>
        <tr>
          <td>Drawing</td>
          <td>
            How one sample is joined to the next — <strong>Lines</strong>, <strong>sin(x)/x</strong>
            or <strong>Dots</strong>. See <strong>How the trace is drawn</strong> below. The last
            two need the samples themselves, so they apply only where the window is tight enough
            for the header to read <em>every sample drawn</em>; where it does not, the chosen
            button is <strong>dimmed</strong> and says so on hover — the trace is lines until you
            zoom in far enough.
          </td>
        </tr>
        <tr>
          <td>View</td>
          <td>
            Which picture the chart draws — <strong>Y–T</strong>, the waveforms against time,
            <strong>X–Y</strong>, one input against the other, or <strong>Eye</strong>, every cycle
            folded on the signal’s own period. Each carries a small figure of the picture it draws;
            the chosen one is in colour and the other two are grey. See <strong>The X–Y view</strong>
            and <strong>The eye view</strong> below.
          </td>
        </tr>
        <tr>
          <td>Math 1, Math 2</td>
          <td>
            Two derived waveforms, each computed from inputs you choose — see
            <strong>The math channels</strong> below. Each button shows its own expression
            (<em>L − R</em>, <em>dR/dt</em>) or <em>Off</em>, and opens a dialog of the seven
            operations with a <strong>Source A</strong> and <strong>Source B</strong> beside them.
            Each drawing channel also carries its own <strong>per-division</strong> and
            <strong>centre</strong>, in that operation’s own unit, with an Autoscale that holds
            rather than re-ranging on every record — see
            <a href="#scope-math">The math channels</a>.
            Math 1 is drawn in violet and Math 2 in dashed pink, each against its own axis on the
            right.
          </td>
        </tr>
        <tr>
          <td>History</td>
          <td>
            Stored results ticked here are drawn behind the live trace as reference traces — see
            <strong>Reference traces</strong> below. Up to three.
          </td>
        </tr>
        <tr>
          <td>Persistence</td>
          <td>
            How many records the chart keeps — see <strong>Persistence</strong> below. Off draws
            each record over the last; anything else keeps a history behind it.
          </td>
        </tr>
        <tr>
          <td>Residual</td>
          <td>
            Draws each channel again with its fitted fundamental taken out — see
            <strong>The residual</strong> below.
          </td>
        </tr>
        <tr>
          <td>Cursors</td>
          <td>
            Two pairs of measuring lines — see <strong>Cursors</strong> below. Switching a pair on
            places it a quarter and three quarters across the window, so there is always something
            to grab.
          </td>
        </tr>
        <tr>
          <td>Show</td>
          <td>
            Four buttons: the trigger level, the residual, thick lines, and a marker per sample.
            The last is drawn only where the window is tight enough for the chart to hold real
            samples, because a marker on a min/max column would mark the column.
          </td>
        </tr>
        <tr>
          <td>Autofit</td>
          <td>
            Fits both axes to what is on screen: the time window to the whole record, the V/div and
            centre to the visible traces — the checked history items included, so a stored capture
            taller than the live one is framed rather than left running off the top. A press, never
            automatic — see <strong>Autoset</strong> in the top bar for the other way to frame an
            unknown signal.
          </td>
        </tr>
      </tbody>
    </table>

    <div class="manual-note">
      <p>
        <strong>The Display panel is buttons rather than tick boxes</strong>, because six labelled
        rows is the tallest way to put six settings on a rail whose problem is height. Each button
        is lit when it is on and recessed when it is off, so the state does not depend on telling
        two colours apart; hovering one names it and says what it does.
      </p>
      <p>
        <strong>The same goes for the panels themselves.</strong> What a panel is for is on its
        round icon — hover it and the sentence that used to sit under the controls appears. What a
        panel is saying about <em>right now</em> stays where you can see it: a warning, a count,
        a pass/fail tally.
      </p>
    </div>

    <h2>How the trace is drawn</h2>
    <p>
      <strong>Lines</strong> is what a scope has always drawn and is exact wherever there are
      plenty of samples a cycle. Near the top of the band it stops being true: a sampled waveform
      is band-limited by the analyzer’s own filter, so between any two samples there is exactly one
      signal it could have been — and that is not the straight line.
    </p>
    <p>
      At 48 kS/s a 1 kHz tone has 48 samples a period and the difference is invisible. A 20 kHz
      tone has 2.4, the samples land on a different part of every cycle, and lines between them
      draw a jagged shape whose peak wanders from cycle to cycle. That reads as amplitude
      modulation or as a dirty generator, and it is neither. <strong>sin(x)/x</strong> draws the
      band-limited waveform instead: measured on a tone at 2.37 samples a period, straight lines
      are out by about a third of full scale and the reconstruction by under one per cent.
    </p>
    <p>
      <strong>Dots</strong> draws the samples and nothing joining them — the honest picture when
      what you are reading is where the samples fell, and the one that can never show something the
      analyzer did not measure.
    </p>
    <div class="manual-note">
      <p>
        <strong>It is reconstruction, not resolution.</strong> sin(x)/x adds no information: it
        draws the one waveform consistent with the samples <em>and</em> with the band limit the
        hardware already imposes. It is right because that band limit is real — the ADC cannot pass
        anything above Nyquist — and it would be just as wrong as the straight lines, in a
        different direction, for a signal that broke it.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Both need the samples, and a wide window has none.</strong> Past a couple of samples
        a column the analyzer sends both extremes of each column instead of the samples, and which
        values fell where inside one is exactly what that leaves out. So on a wide window the two
        fall back to lines and the rail says so. Zoom in until the chart header reads <em>every
        sample drawn</em>.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>What happens at the ends of the window.</strong> The reconstruction sums sixteen
        samples either side of every point it draws, and at the edge of what is on screen it would
        have nothing to reach into — so the analyzer sends a margin of real samples beyond the
        window, which are never drawn. That makes the ends of a zoomed window as exact as its
        middle. At the <em>record's</em> own ends there genuinely is nothing outside, and the
        reconstruction falls back to what it can see; the residual error there is largest on a
        signal near the top of the band, which is also where you are most likely to be using this
        mode. If an end looks wrong, widen the capture rather than the window.
      </p>
    </div>

    <h2>The signal path</h2>
    <p>
      One step, applied by the analyzer to the whole record before anything is drawn, measured,
      combined or plotted: <strong>the record’s own mean is subtracted, per channel</strong>. So
      the picture and every figure beside it are of the same waveform, and the trace sits on zero
      however much standing offset the input carries.
    </p>
    <div class="manual-note">
      <p>
        <strong>There is no AC/DC control, because the hardware has only one of them.</strong>
        Both the QA403 and a sound card block DC in hardware, with a corner near 0.2 Hz — so what
        reaches a capture is never the DUT’s DC, only the front end’s own standing offset,
        measured at about −4.5 mV on the left input and different on the two channels. A
        <strong>DC</strong> setting could therefore only ever show you that, which reads as a DUT
        offset and is not one, so it was taken out on 27 November 2026. A measurement saved while
        it existed reopens with the mean subtracted whichever way it was stored.
      </p>
      <p>
        <strong>It is the mean and not a high-pass, and that is the more correct operation here.</strong>
        What is being removed is a constant, and subtracting the mean removes a constant
        <em>exactly</em>: no corner to choose, no settling, and nothing to ring at the start of the
        record where the pre-trigger view is read. It is the <em>record’s</em> mean rather than
        the window’s, so scrolling along the record does not move the trace up and down.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>The in-path filter has been taken out for now.</strong> A low-pass, high-pass,
        band-pass and notch used to sit here. They were removed on 18 November 2026,
        to be rebuilt properly later. The arithmetic was not the problem: the filter ran forward and
        then backward so that it added no delay, and in the middle of a record it was exact. The
        ends were not. Filtering a sample needs signal on <em>both</em> sides of it, a record has
        none outside itself, and what stood in for the missing signal left the first and last period
        of the corner reading up to a third of full scale wrong — measured on a tone sitting on the
        corner, the first millisecond overshot the settled amplitude by 69&nbsp;%. Bounding that is
        not the same as removing it; removing it means filtering the record <em>in context</em>,
        with a margin of real samples either side, which is a change to how a capture is taken.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Every reading is of the trace on screen, and what is stored is not.</strong>
        Every level figure is of the trace with the mean taken off — the figures are of what is on
        screen, which is the only honest arrangement. The samples that go into a saved result are
        always the capture as it arrived, so a stored capture keeps whatever offset its front end
        had, and a later build that reads it a different way can.
      </p>
    </div>

    <h2>The X–Y view</h2>
    <p>
      <strong>View ▸ X–Y</strong> throws the time axis away and plots the left input against the
      right: a goniometer, a vectorscope, a Lissajous figure — the same picture under three names.
      Two channels become a <em>shape</em> rather than two traces, and the shape is read at a
      glance where the same information on a time axis is "two traces that look similar".
    </p>
    <table>
      <thead>
        <tr>
          <th>What you see</th>
          <th>What it means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>A straight line up to the right, at 45°</td>
          <td>A matched pair, in phase. The dashed diagonals are drawn for exactly this comparison.</td>
        </tr>
        <tr>
          <td>A straight line at some other angle</td>
          <td>In phase, but one channel is louder — the <strong>Right / left</strong> row says by how much.</td>
        </tr>
        <tr>
          <td>A straight line up to the <em>left</em></td>
          <td>Out of phase: one lead is inverted, or the pair is wired the wrong way round. Correlation reads −1.</td>
        </tr>
        <tr>
          <td>A circle</td>
          <td>A quarter period apart — 90°, which is what a single reactance does.</td>
        </tr>
        <tr>
          <td>An ellipse</td>
          <td>Everything in between; the fatter it is, the nearer 90°.</td>
        </tr>
        <tr>
          <td>A loop with a kink, or a bowtie</td>
          <td>A nonlinearity between the two — a crossover region, a clipping stage, a magnetic hysteresis loop.</td>
        </tr>
        <tr>
          <td>A fuzzy cloud</td>
          <td>The two are unrelated, or one of them is noise.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Three readings travel with the figure and appear in <strong>Measurements</strong>.
      <strong>Correlation</strong> is Pearson’s r over the pairs drawn — +1 when the two move
      together, 0 when they are unrelated or a quarter period apart, −1 when they are mirror
      images — and it is the one figure here that is always meaningful. <strong>Phase</strong> is
      how far the right input lags the left, <em>signed</em>, and is quoted only when both channels
      carry one common tone: on two different tones the figure is a knot and no single number is
      its phase. <strong>Right / left</strong> is the amplitude ratio, written both as a ratio and
      in decibels.
    </p>
    <div class="manual-note">
      <p>
        <strong>Both axes take the same V/div, and the plot is square.</strong> The first reading
        anyone takes off this picture is whether the line sits at 45°, and different scales on the
        two axes would tilt it by an amount no axis label reveals — a matched pair would read as a
        mismatched one. So the <strong>Vertical</strong> section’s V/div sets both, over eight
        divisions, and the centre offset does not apply here.
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>Turn Persistence on.</strong> A single record’s figure is a thin loop; a goniometer
        is read as a <em>density</em>, and that is what makes a wandering phase, an intermittent
        channel or a once-in-a-while glitch visible at all. See <strong>Persistence</strong> below —
        it works the same way here, and this is where it earns the most.
      </p>
    </div>
    <p>
      The figure is drawn from <strong>pairs of samples</strong>, which is why it carries its own
      sample count: everywhere else this screen can summarise a wide window as both extremes of
      each column, and here it cannot — a column’s minimum and maximum say that the two channels
      each reached these levels somewhere in that stretch, and throw away which value of one went
      with which of the other, which is the whole of what this picture is. So a long window is
      drawn from its <em>first</em> 8192 pairs and the panel says so. Narrow the window to move the
      stretch. Taking every n-th pair instead would be the obvious way to cover the whole window
      and is the one that lies: a stride near a whole number of periods collapses an ellipse onto a
      line, and you would read a phase error as a matched pair.
    </p>
    <p>
      Which stretch of the record the figure is drawn from is the <strong>Time window</strong>
      section’s From and To. The zoom bar is hidden here — it navigates a time axis, which this
      picture does not have — and because there is no drag to zoom with either, those two boxes
      are the only control, which is why this view and the eye are the only two that show them at
      all: the waveform view has the zoom bar instead. Switching to X–Y ends any zoom the
      waveform view was holding, so the boxes and the picture always agree. The trigger line, the
      cursors and the notes belong to the waveform view and come back with it.
    </p>

    <h2>The eye view</h2>

    <p>
      Pick <strong>Eye</strong> and the window is cut into single cycles of the signal’s own
      measured period and all of them are drawn on top of each other. A signal that repeats exactly
      folds into <em>one line</em>. Anything that moves it from one cycle to the next spreads that
      line into a band — and the shape of the band says what moved it.
    </p>

    <p>
      This is not the eye diagram of a data link. There is no symbol clock to recover here: a comms
      eye folds on the clock and reads the opening a receiver has to decide in, where this folds on
      the tone and reads <strong>repeatability</strong>. What it finds is the class of fault that
      looks like “a slightly fuzzy trace” on a time axis and like nothing at all in a spectrum
      averaged over seconds.
    </p>

    <table>
      <thead>
        <tr><th>What you see</th><th>What it usually is</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>One clean line</td>
          <td>
            Every cycle in the window is the same. The starting point — a loopback at a round
            frequency folds to a single line, which is how you know the view is working.
          </td>
        </tr>
        <tr>
          <td>A band widest at the peaks</td>
          <td>
            The amplitude is varying: a rail sagging under drive, a thermal effect, a generator that
            is not settled, or hum at a frequency unrelated to the tone riding on it. The
            <strong>Where</strong> reading names the phase.
          </td>
        </tr>
        <tr>
          <td>A band widest at the crossings</td>
          <td>
            The timing is varying — jitter. The <strong>Jitter</strong> reading is the standard
            deviation of the folds’ own crossings, measured between samples, so it reads below the
            5.2 µs sample interval.
          </td>
        </tr>
        <tr>
          <td>A band at one phase only</td>
          <td>
            Something is switching at that point in the cycle: a crossover, a protection circuit, a
            class-B stage’s handover.
          </td>
        </tr>
        <tr>
          <td>Two or three distinct lines</td>
          <td>
            The signal alternates between states rather than wandering — every other cycle
            different, which a smooth band would not show.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Reading it</h3>

    <p>
      <strong>The traces are translucent, and that is the measurement rather than the styling.</strong>
      Where every cycle agrees the strokes land on each other and the line reads solid; where they
      disagree the band is as faint as the number of cycles that went through each part of it. One
      opaque stroke would draw a hundred agreeing cycles and a single outlier as the same flat line,
      which is the one thing this picture must not do. Turn <strong>Persistence</strong> on as well
      and the overlay accumulates across captures, which is what makes an intermittent fault visible.
    </p>

    <p>
      The dashed vertical marks where the band is widest — the phase the <strong>Where</strong>
      reading names. The readings under the chart are of the overlay rather than of the record:
      <strong>Spread</strong> is how far apart the cycles got at their worst phase, not the
      waveform’s own amplitude, and <strong>Mean spread</strong> is the band’s average width, which
      is the figure to watch where the worst case is set by one bad cycle.
    </p>

    <h3>When there is no eye</h3>

    <p>
      The view says which of three things it is rather than coming up blank. <strong>No frequency
      was measured</strong> in this window, so there is no period to fold on — widen it until a
      <strong>Freq</strong> reading appears under the chart. <strong>Fewer than two whole periods</strong> are in the window,
      so there is nothing to overlay. Or nothing has been captured yet. A picture folded on a
      guessed period would be a band of noise that looks exactly like a jittery signal, so it is
      never drawn.
    </p>

    <p>
      Two limits are worth knowing. The overlay draws at most <strong>256 cycles</strong>, and the
      first of them rather than every n-th — striding the cycles would hide exactly the one-in-three
      fault someone turns this on to find; the header says when the window held more, and narrowing
      the window moves the overlay along the record. And a period longer than about 10 ms at
      192 kS/s (94 Hz) is drawn at reduced resolution: every cycle is drawn at the same coarser
      step, so they stay aligned, but the fine detail between those points is not in the picture.
    </p>

    <p>
      One more, and it is a real floor rather than a setting. A period is almost never a whole
      number of samples, so each cycle is placed at its exact fractional position and read
      <em>between</em> samples — without that, a perfectly repeating signal would draw as a band
      that grows with the length of the overlay. What is left is the straight line between two
      samples, which at 48 samples a cycle is about a thousandth of the amplitude and near the top
      of the band is much more. So <strong>a reading of a few tenths of a per cent on a high
      frequency is the picture’s own floor, not the signal’s</strong>: compare a suspect
      measurement against the same signal at a lower frequency, or against a loopback, before
      believing a small spread.
    </p>

    <p>
      The eye is drawn for <strong>one input</strong> — the first one the measurement captures,
      named on the axis. Two bands at different levels over each other are a wash rather than two
      readings, and the figures are per channel.
    </p>

    <h2>Measurements</h2>
    <p>
      Readings are chosen from the <strong>+</strong> in the <strong>Selected measurements</strong>
      table under the chart and read there, in the table rather than in the rail. The rail's own
      <strong>Record</strong> panel holds what no measurement can report, because it describes the
      record rather than the signal in it, in two halves. <strong>Next capture</strong> is what the
      Acquisition settings add up to: the record's length and sample count, one sample interval, and
      what a capture costs end to end once the settle is counted. <strong>On screen</strong> is the
      record that was actually taken — how long it is, the rate it was sampled at, how much of it
      sits before the trigger, and what the chart is showing it at. The two are routinely different,
      which is the point of showing both: change the rate or the timebase without running again and
      the first moves while the second stays where it was.
    </p>
    <p>
      <strong>Every reading is measured on the analyzer rather than read off the picture.</strong>
      Maximum, minimum and peak to peak would survive the drawing — both extremes of every column
      are kept — and nothing else would: an average of column maxima is an average of the envelope,
      and a rise time read off a column pair is a reading of the column width. So the whole set is
      taken on the samples themselves, at full resolution, over the window on screen.
    </p>
    <table>
      <thead>
        <tr>
          <th>Reading</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Maximum, Minimum, Peak to peak</td>
          <td>The extremes of the window, and the distance between them.</td>
        </tr>
        <tr>
          <td>Mean, RMS, AC RMS</td>
          <td>
            The average of the samples, the true RMS with it included, and the RMS about it. On a
            signal riding on an offset, AC RMS is the figure to quote.
          </td>
        </tr>
        <tr>
          <td>Crest factor</td>
          <td>Peak over true RMS. 1.41 for a sine, 1.00 for a square, higher for anything peaky.</td>
        </tr>
        <tr>
          <td>Top, Base, Amplitude</td>
          <td>
            The two <em>settled</em> levels, taken from a histogram of the samples rather than from
            the maximum and the minimum — which is the whole difference between a rise time that is
            right and one that reads fast. A square that overshoots reaches well past the level it
            settles at, and the edge is timed between the settled pair.
          </td>
        </tr>
        <tr>
          <td>Period, Frequency, + Width, − Width, Duty</td>
          <td>Measured between crossings of the middle of the top and base, interpolated between samples.</td>
        </tr>
        <tr>
          <td>Rise, Fall</td>
          <td>10 % to 90 % of the first clean edge, against the settled pair. See the floor below.</td>
        </tr>
        <tr>
          <td>Rise slew, Fall slew</td>
          <td>
            The same edge as a rate: <strong>0.8 × amplitude ÷ the edge time</strong>, which is the
            classical 10–90 % slew rate — eight tenths, because that is the part of the swing a
            10–90 % time spans. Written with the denominator scaled, 2.400 V/µs rather than
            2.4 MV/s, the way a datasheet quotes one. The falling edge is given as a
            <strong>magnitude</strong> so the two compare directly: an amplifier whose two differ
            has an asymmetric output stage. Both share the floor below, and it bites them harder
            than it bites Rise and Fall — a rate read off the analyzer’s own edge is the
            analyzer’s. Offered for the captured inputs only: a slew rate of a derivative would be
            V/s².
          </td>
        </tr>
        <tr>
          <td>Overshoot, Preshoot</td>
          <td>How far past the top, and below the base, the record goes — as a percentage of the amplitude.</td>
        </tr>
        <tr>
          <td>Cycle mean, Cycle RMS, Cycle stdev</td>
          <td>
            The same three levels over <em>one period</em> rather than over the window, and
            frequently the right ones. A timebase almost never leaves a whole number of cycles on
            screen, and what the part-cycle contributes biases the whole-window RMS of a periodic
            signal — by up to 0.4 % with ten cycles in view, 1.9 % with two and 3.6 % with one,
            worst an eighth of a cycle past a whole number and exactly nothing at a whole number or
            a quarter past it. On a <em>transient</em> the reverse holds and the window's own figure
            is the one that means something, which is why both are reported.
          </td>
        </tr>
        <tr>
          <td>Time@max, Time@min</td>
          <td>
            When the extremes fell, on the chart's own axis — negative anywhere in the pre-trigger.
            The <em>first</em> such sample, so a clipped flat top says where the clipping began.
          </td>
        </tr>
        <tr>
          <td>Area, Cycle area</td>
          <td>The integral of the window, and of one period, in volt-seconds.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>A reading the waveform does not have is left out rather than dashed.</strong> A period
      needs two crossings, an edge needs two settled levels, and a record with one level — DC,
      silence, structureless noise — has neither, so the list is simply shorter. No attempt is made
      to decide whether a waveform &ldquo;has&rdquo; a top: a sine's samples really do pile up at the
      peaks, so no test separates it from a square, and every bench instrument quotes a top and a
      base for a sine anyway.
    </p>

    <div class="manual-note">
      <p>
        <strong>The inputs are AC-coupled</strong>, on the QA403 and on every sound card. A DC
        offset applied to an input moves the trace for about a second and then it returns, so
        <strong>Mean</strong> on a quiet input is the analyzer's own residual offset — a few
        millivolts, different on each channel, and corrected by nobody — rather than the DUT's DC.
        Measure DC with a multimeter.
      </p>
    </div>

    <h2>The readout under the chart</h2>
    <p>
      The <strong>Selected measurements</strong> tab of the drawer under the chart shows the readings you are
      watching, large enough to read at a glance. Its header carries three buttons:
      <strong>+</strong> opens the picker, the bar-chart button turns the
      <strong>statistics</strong> columns on and off, and the circular arrow
      <strong>clears</strong> what they have accumulated and starts counting again — it does not
      take any rows off the table, which is what the cross beside a row is for. Pick readings from
      a figure of each: the four tabs are <strong>Vertical</strong> (how tall),
      <strong>Horizontal</strong> (how long), <strong>Miscellaneous</strong> and
      <strong>Channel delay</strong>. Each tab is divided again under its own headings —
      <em>Peaks</em>, <em>Levels</em>, <em>Averages</em>, <em>RMS &amp; spread</em> and
      <em>Shape</em> on the first of them — and the heading says what its members have in common,
      which is usually the thing that tells two near-identical names apart: <em>Top</em> and
      <em>Base</em> are settled levels, where <em>Max</em> and <em>Min</em> are extremes.
    </p>
    <p>
      <strong>Source</strong>, at the top of that dialog, is which trace the tiles below it are
      being ticked for — the left input, the right, or either math channel. Tick a reading, switch
      the
      source, tick it again, and it appears once for each. The cross beside a row in the table takes
      off <em>that</em> row, so the same measurement on the other input stays.
    </p>
    <p>
      The Channel delay group is the exception and has no source to choose: a phase, a skew or a
      correlation is not a reading either channel has on its own, so it has one row.
    </p>
    <div class="manual-note">
      <p>
        <strong>A selection outlives a capture.</strong> You can ask for a reading on a trace this
        measurement is not reading — the right input when only the left is ticked, or a math
        channel with no operation chosen — and it simply has no row until it is. The dialog says so
        rather than refusing, because the alternative is being unable to set up a measurement before
        making it.
      </p>
      <p>
        Readings chosen before this control existed are shown on <em>every</em> trace, which is what
        they always meant, and stay that way until the dialog is used again.
      </p>
    </div>
    <table>
      <thead>
        <tr>
          <th>Channel delay</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Phase</td>
          <td>
            How far the right input lags the left, from the argument of each channel's own
            single-bin transform. Absent where the two disagree about their frequency, where either
            is silent, or where one number is not this figure's phase.
          </td>
        </tr>
        <tr>
          <td>Skew</td>
          <td>
            That same lag written as a time. It is the phase divided by the frequency rather than a
            second measurement, so it is defined exactly where the phase is and carries the same
            ambiguity beyond half a period.
          </td>
        </tr>
        <tr>
          <td>Correlation, R/L ratio</td>
          <td>
            Pearson's r over the pair, and the right input's AC RMS over the left's. The
            correlation is the one figure here that is always meaningful.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Statistics</h3>
    <p>
      Turn <strong>Statistics</strong> on in the table's header and each row gains its mean, its
      extremes, how far it has wandered (<strong>Pk-Pk</strong>), its standard deviation and a
      count. What a single reading says is what this capture was; what a column of them says is
      whether the DUT is steady — a peak-to-peak that reads 306 mV every record and one that reads
      306 mV on average while wandering over 3 mV are two different amplifiers, and nothing on a
      per-record display tells them apart. <strong>Reset statistics</strong> starts the count again.
    </p>
    <div class="manual-note">
      <p>
        <strong>Count is records this screen read, not records the run committed.</strong> A record
        is fetched when the run's own counter moves, so every one counted is a distinct capture —
        but a run commits faster than a browser polls and the ones in between are never fetched.
        Every figure beside the count is of those same records.
      </p>
      <p>
        The count starts again on its own whenever a reading stops meaning the same thing: a
        capture setting, the stretch of the record being measured, the cursors, either math
        channel's operation. A
        mean over two configurations is a mean of two different measurements, and the figure would
        not say so.
      </p>
    </div>
    <p>
      A reading the waveform has not got shows a <strong>dash</strong> here, where the panel above
      leaves it out altogether. The difference is that here somebody asked for it: in a list nobody
      chose, a short list is honest; in a fixed set of rows a reader picked, a blank reads as
      something that failed to arrive.
    </p>
    <p>
      Which measurements are shown, and whether statistics are kept, are saved with the measurement
      and printed in a report. What they have <em>averaged to</em> is not: that is a history of a
      run rather than of the capture, which is why a reopened result shows its chosen rows and no
      statistics.
    </p>

    <h3>Reading over time</h3>
    <p>
      Under that table, <strong>Reading over time</strong> plots one of the chosen readings against
      the records it came from. Pick the reading from the dropdown — it offers exactly the rows the
      table is showing — and the plot either way:
    </p>
    <table>
      <thead>
        <tr><th>Plot</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Trend</td>
          <td>
            Each record's reading against the record it came from, with the mean dashed and ±1σ
            shaded. Drift, a step, a once-an-hour glitch.
          </td>
        </tr>
        <tr>
          <td>Distribution</td>
          <td>
            How often each value came up. A bell is noise; two groups with a gap between them are
            something switching; a long tail on one side is a reading that is usually fine and
            occasionally much worse.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Why this is here at all.</strong> Mean, Min, Max, Pk-Pk and Stdev are <em>order-free
      and shape-free</em>: a reading that drifted steadily across a run, one that sat still and
      jumped once, and one that alternates between two values every record give the same five
      figures — and so do a bell and two clusters a long way apart whose mean no record ever read.
      Those are four different faults and each of them is one glance at a plot.
    </p>
    <div class="manual-note">
      <p>
        <strong>The axis is labelled against its own middle.</strong> Every reading on this screen
        is written to four significant figures, which is right for a reading and useless for an axis
        fitted to a spread: a peak-to-peak of 1.419 V that wanders over 44 µV would have three ticks
        all reading <code>1.419 V</code>. So the middle tick is the value and the others are signed
        offsets from it — <code>1.419 V</code> with <code>+43.67 µV</code> above and
        <code>−43.67 µV</code> below.
      </p>
      <p>
        A record the measurement had no reading on is a <strong>gap in the trend</strong>, never a
        zero and never joined across: a frequency that keeps losing its second crossing is exactly
        what this is reached for. The distribution leaves those records out instead, having no place
        on a value axis to put them.
      </p>
    </div>
    <p>
      The plot keeps the newest <strong>1024</strong> readings; the statistics beside it go on
      counting every record read, and the caption says so when the two differ. Which reading is
      plotted and which of the two pictures is drawn are saved with the measurement. What the plot
      has <em>accumulated</em> is not — a history of a run rather than of a capture, and thrown away
      whenever a capture setting makes the records stop being comparable.
    </p>

    <h2 id="scope-math">The math channels</h2>
    <p>
      <strong>Math 1</strong> and <strong>Math 2</strong> each draw one more trace, computed from
      the captured waveforms. Press either button under Math and a dialog offers the seven
      operations as figures, with <strong>Source A</strong> and <strong>Source B</strong> under
      them — so <em>which</em> inputs the expression reads is yours, and the button and the axis
      then write the sockets rather than A and B: <em>L − R</em>, <em>R − L</em>,
      <em>dR/dt</em>. The four that combine two traces and the three that read one are under
      headings of their own, which is also the answer to when Source B does anything. Each figure
      draws the operands faintly in their own inks and the <em>result</em> over them in the colour
      that channel will appear in, so what comes out of A × B is a picture rather than a sign. The
      footer writes the whole expression out. Nothing is applied until <strong>Apply</strong>, and
      <strong>Turn off</strong> is how a channel goes away.
    </p>
    <p>
      Each derived trace has <strong>its own axis on the right</strong>, which is not a nicety: a
      differential reading is routinely a thousandth of what it came from — the millivolts of
      difference between two ten-volt signals — and on the waveforms’ own axis that is a flat
      line on zero. Several of the operations are not in volts at all, and the axis says which unit
      it is in. Math 1 is violet and Math 2 is <strong>dashed</strong> pink: neither is a shade of
      an input’s, because a derived trace belongs to neither, and the dash is what tells the two
      apart in a black-and-white report. Both channels on costs 144&nbsp;px of plot width to the
      two axes, which is the price of asking for two.
    </p>
    <p>
      <strong>And its own vertical.</strong> While a math channel is drawing, the Math panel carries
      the same pair the Vertical panel does — a <strong>per-division</strong> stepper and a
      <strong>centre</strong> — written in that operation’s own unit: 10.00&nbsp;V/ms for a
      derivative, a bare number for a ratio, V² for a product. Eight divisions make the window, so a
      derived trace is counted in squares exactly as a waveform is.
    </p>
    <p>
      Its <strong>Autoscale</strong> works like V/div’s and is <strong>on</strong> to begin with,
      because this axis ranged itself before the control existed. Left on it keeps the trace framed
      while the signal changes, but it <em>holds</em> while the picture is still a good one rather
      than re-deriving on every record — which is what a scale that re-ranges continuously does to a
      wobbly trace, and it makes the graticule uncountable. Turn it off to pin the scale where it is.
    </p>
    <div class="manual-note">
      <p>
        The centre matters more here than on the volts axis. A difference and a derivative sit near
        zero, but <strong>A ÷ B</strong> sits at one and <strong>A × B</strong> on its own DC term
        — a product of two tones has one — so on either of those the centre is what brings the trace
        onto the window at all. The buttons move it one division at a time.
      </p>
      <p>
        The pair is only shown while that channel has something to draw: an axis labelled for a
        quantity nothing is drawing would say nothing, and its Autoscale would have nothing to
        follow.
      </p>
    </div>
    <table>
      <thead>
        <tr>
          <th>Operation</th>
          <th>Unit</th>
          <th>What it is for</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>A − B</td>
          <td>V</td>
          <td>
            A <strong>software differential probe</strong>, and the one most of this exists for:
            what is across a transformer winding, a bridged output, a current shunt or a ground
            loop, with neither end of it at ground. There is no second entry for B − A, because
            a differential reading has a sign and exchanging the two sources is how you set it.
          </td>
        </tr>
        <tr>
          <td>A + B</td>
          <td>V</td>
          <td>Twice the common-mode part of a differential pair, and the sum of a push-pull stage’s two halves.</td>
        </tr>
        <tr>
          <td>A × B</td>
          <td>V²</td>
          <td>
            Instantaneous power, where one channel measures a voltage and the other the current
            through a shunt — divide by the shunt’s ohms to read watts. The trace itself is in V²,
            because this screen does not know that one of your inputs is a current.
          </td>
        </tr>
        <tr>
          <td>A ÷ B</td>
          <td>—</td>
          <td>
            A ratio, <strong>railed at ±1000</strong>. Only meaningful where B is a settled level:
            against two AC waveforms the denominator passes through zero every cycle and the trace
            rails there, which the rail counts and reports. For a transfer function use the
            frequency-response measurement, which is the right tool for it.
          </td>
        </tr>
        <tr>
          <td>−A</td>
          <td>V</td>
          <td>One input inverted, for comparing an inverting stage against its own input.</td>
        </tr>
        <tr>
          <td>dA/dt</td>
          <td>V/s</td>
          <td>
            The slope — a <strong>slew-rate trace</strong>, written in V/µs at anything a real
            amplifier does. Read the caveat below before quoting a figure off it.
          </td>
        </tr>
        <tr>
          <td>∫A dt</td>
          <td>V·s</td>
          <td>
            The running integral, which is a flux or a charge. The window’s mean is removed first,
            so the trace starts at zero and is the AC part’s integral rather than an absolute one.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The three one-operand entries read <strong>Source A</strong> alone, so Source B is dimmed
      while one of them is chosen, with a line saying it does nothing here — dimmed rather than
      disabled, so it is still set where you want it when you go back to a two-input entry. The
      <strong>Measurements</strong> panel gives each derived trace the same reading set every
      waveform gets — peak to peak, RMS, period, rise time and the rest — written in its own
      unit. Peak to peak of L − R is exactly what a differential probe is for.
    </p>
    <div class="manual-note">
      <p>
        <strong>A derivative is honest about the analyzer, not about the DUT.</strong>
        Differentiation lifts the top of the band by 6 dB per octave, which at 192 kS/s is some
        73 dB over 20 Hz — so on a quiet signal the trace is a picture of the quantisation noise
        rather than of the waveform. And the fastest edge this analyzer can produce rises in about
        4 µs against a 5.2 µs sample interval, so a slope read off a fast edge is <em>its</em> slew
        rate unless the DUT is slower than roughly 1 V/µs. For a real figure, drive the DUT and the
        right input from the same generator and compare, or use the power-bandwidth method on
        <strong>THD vs frequency</strong>, where slew limiting reads as distortion climbing as
        roughly f².
      </p>
    </div>
    <div class="manual-note">
      <p>
        <strong>The derived waveform is computed on the samples, never on what is drawn.</strong>
        Where a window is wide the chart draws both extremes of each column rather than every
        sample, and the difference of two <em>envelopes</em> is not the envelope of a difference —
        the two extremes need not even fall at the same instant. Measured on a pair of 1 V sines a
        millivolt apart, subtracting the envelopes gives a flat −1 mV where the real difference is
        a 3 kHz sine of ±1 mV: the wrong sign, the wrong shape, and no minimum at all. So the whole
        operation is run on the analyzer over the window’s own samples, and the figures beside it
        are measurements of that.
      </p>
    </div>
    <p>
      An operation that needs an input the measurement is not capturing draws nothing and says
      which one — by the socket you chose, not by the operand — rather than computing against
      silence and labelling the result L − R. Tick the input under
      <strong>Acquisition ▸ Channels</strong>.
    </p>
    <p>
      A measurement saved before there were two channels reopens with its stored operation on
      Math&nbsp;1, Source&nbsp;A on the left input and Source&nbsp;B on the right — which is what
      A and B meant then. One saved as <em>B − A</em>, <em>−B</em>, <em>dB/dt</em> or
      <em>∫B dt</em> comes back as the same trace under its own entry with the two sources
      exchanged.
    </p>

    <h2>Reference traces</h2>

    <p>
      Tick a stored result in <strong>History</strong> and it is drawn on the chart behind the live
      trace in its own shade — a reference. Up to three at once, which is the overlay
      limit everywhere in this app. The point of it is the comparison a scope is mostly used for:
      the amplifier before a change against the amplifier after it, or one channel's capture against
      the other's.
    </p>

    <p>
      <strong>A reference is cut to the same window as the live trace, by the analyzer, every time
      the window moves.</strong> That is what makes the two comparable: a stored capture shown at
      its own full length beside a 1 ms zoom would be two pictures of different stretches of time
      laid over each other. Zoom in and the references come back cut to the zoom; drag the zoom bar
      and they follow it. They go through the same <strong>signal path</strong> as the live trace
      — each has its own record’s mean taken off — so a reference and the trace it is being
      compared against are read the same way.
    </p>

    <p>
      Both records are laid out <em>against the trigger</em>, so t = 0 is t = 0 on both however much
      pre-trigger each was taken with. Where a reference was taken at a different sample rate its
      samples are placed by time rather than one-for-one, so a 48 kS/s capture drawn beside a
      192 kS/s one keeps its real timebase. Where a reference does not reach as far as the window
      does, it stops: the trace simply has a gap there rather than a flat line along zero.
    </p>

    <p>
      <strong>A reference draws only the inputs this measurement is capturing.</strong> A stored
      capture may hold both channels where this one holds a single input, and drawing its right
      channel beside a left-only live trace puts a trace on the chart with nothing to compare it
      against — and no way to take it off again, since the <strong>Right</strong> box that would
      is disabled while the measurement is not capturing that input. So a reference is cut to the
      same pair of channels as the live trace. Capture both inputs and both of its channels come
      back.
    </p>

    <table>
      <thead>
        <tr><th>What it shows</th><th>Reading</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Its own colours</td>
          <td>
            <strong>Teal</strong> for the left input and <strong>olive</strong> for the right —
            never the live trace's blue and orange, which is the whole of how a stored capture is
            told from the one being measured. A reference of a left-only measurement draws one
            trace.
          </td>
        </tr>
        <tr>
          <td>Lighter, run by run</td>
          <td>
            A second and third reference are the same two colours lifted toward white. The hues
            have run out at that point: three references is six traces, and six colours nobody can
            name is worse than one family that reads as “the stored ones”.
          </td>
        </tr>
        <tr>
          <td>Drawn behind, and solid</td>
          <td>
            The live trace is painted over it. Solid, like everything on this chart that is drawn
            from a capture: a dash on a waveform beats against the sample grid, so a dashed trace
            shimmers as the window moves and breaks up exactly where it is dense.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      <strong>A reference can be a simulation.</strong> <strong>Import sim…</strong> in the History
      header reads an LTspice or QSpice <code>.tran</code> run and stores it as a waveform at the
      simulator's own rate, with t&nbsp;=&nbsp;0 put where this screen's trigger would fire on it —
      so a simulated stage lines up on the capture of the real one. See
      <em>Importing a simulation</em> for the details.
    </p>

    <h3>What a reference does not do</h3>

    <p>
      <strong>Nothing is measured off it.</strong> The readings under the chart, the cursors'
      gated figures, the math channels and the residual are all of the <em>live</em> record — a reference is
      a picture. Nor does selecting a stored capture in History load it as the record: this screen
      only ever reads the capture it took itself. A stored capture's samples are all in its CSV
      export, so a figure the panel does not give can be worked out from that.
    </p>

    <p>
      Checking a result does not change the picture's own history either: the persistence haze is a
      history of the live display, so a reference is drawn as a line and never accumulated into it,
      and neither the sample markers nor the min/max band of a second and third reference are drawn
      — one band is a reading, three over each other are a wash.
    </p>

    <p>
      References belong to the measurement that is open, and unticking is how they go away. Opening
      another measurement clears them, which is the rule on every screen here: a measurement's chart
      draws its own results.
    </p>

    <h2>The trigger state</h2>
    <p>
      The bar above the chart carries a word for what the analyzer is doing, where every other
      screen has a progress track. A scope’s run does not progress — Auto and Normal go round the
      same loop for as long as you leave them — so the six states a bench oscilloscope prints in
      the corner of its screen are worth more:
    </p>
    <table>
      <thead>
        <tr><th>State</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Armed</td>
          <td>
            Collecting the samples that go <em>before</em> the trigger. Nothing can trigger it
            yet: a crossing now would have no pre-trigger history behind it.
          </td>
        </tr>
        <tr><td>Ready</td><td>The pre-trigger is filled, and it is waiting for a trigger.</td></tr>
        <tr><td>Trig’d</td><td>A trigger fired; the samples after it are still arriving.</td></tr>
        <tr>
          <td>Auto</td>
          <td>
            Auto mode is drawing <em>without</em> a trigger, because none arrived inside the
            timeout. Amber, because the trace on screen is not of a triggered event — check the
            level, the slope and the source.
          </td>
        </tr>
        <tr><td>Scan</td><td>Roll: there is no trigger at all, and the newest window slides across.</td></tr>
        <tr><td>Stop</td><td>Not acquiring. Whatever was last captured is on screen.</td></tr>
      </tbody>
    </table>
    <p>
      The coloured dot beside it still belongs to the <em>run</em> — whether it is working, has
      finished, was stopped or failed — and the badge to the trigger. A steady alternation of
      <strong>Ready</strong> and <strong>Trig’d</strong> is a scope doing its job; a badge stuck
      on <strong>Armed</strong> means the record is longer than the analyzer has managed to
      collect, and one stuck on <strong>Auto</strong> means nothing is crossing your level.
    </p>

    <h2>Autoset</h2>
    <p>
      <strong>Autoset</strong>, in the top bar before the run buttons, is one press that makes an unknown signal
      readable and standing still: it fits the vertical to the measured extremes, sets the
      <strong>timebase</strong> to about five of the signal's own cycles, sets the trigger level
      to the middle of it, and shows the whole of the record it has just asked for. It is a
      horizontal control, not a chooser of windows: five cycles of 20 Hz is 250 ms, which a 20 ms
      capture does not hold at any zoom, so the record is what changes.
    </p>
    <p>
      <em>About</em> five, because the timebase lands on a 1-2-5 rung: five cycles of 600 Hz is
      8.3 ms, which is 0.83 ms a division, and the nearest rung is 1 ms — so the record holds six.
      The two tiles' own <strong>Autoscale</strong> toggles do each half of this on their own, and
      go on doing it; Autoset is the one press that does both and sets the trigger with them.
    </p>
    <div class="manual-note">
      <p>
        <strong>It is not Autofit.</strong> Autofit, on the chart card's toolbar, frames the
        <em>record</em> — the whole of it across. That is the right answer for looking at a capture
        and the wrong one for looking at a waveform: a 20 ms record of a 1 kHz tone drawn whole is
        twenty cycles in a few hundred pixels, where nothing about the shape of one can be read.
      </p>
      <p>
        Autoset reads the record on screen, so capture something first — the button is disabled
        until there is one. Every figure it uses is measured: the extremes, the frequency and the
        midpoint are the same ones the readings under the chart and the 50 % button read.
      </p>
    </div>
    <p>
      <strong>It sets the timebase</strong>, which is what makes it a horizontal control at all:
      five cycles over the ten divisions, on the nearest rung, so the record itself grows or
      shrinks to hold what was asked for — five cycles of 20&nbsp;Hz is 250&nbsp;ms, which no
      amount of windowing could have shown on a 20&nbsp;ms capture. The window it sets is the whole
      of that new record. With no frequency measured — noise, DC, silence — the timebase is left
      alone and the vertical and the trigger level are still set.
    </p>
    <p>
      What it measures is the <strong>whole record</strong>, whatever stretch of it the chart is
      zoomed to — and so do the trigger's <strong>50 %</strong> button and the Time/div tile's
      Autoscale. Zoomed in on one edge, the middle of the signal is still the middle of the signal
      and not of the edge on screen. Only the vertical fits, Autofit and V/div Autoscale, go by
      what is drawn, because framing what is drawn is their whole job.
    </p>

    <h2 id="scope-force-trigger">Force trigger</h2>
    <p>
      <strong>Force trigger</strong>, beside Autoset, captures a record <em>now</em> without waiting
      for a trigger. It is for the case where <strong>Normal</strong> or <strong>Single</strong> has
      been armed on a level nothing crosses: the status reads Ready, the chart stays empty, and
      there is no trace to read a better level off. One press puts a record on screen — flagged
      <strong>Untriggered</strong>, because nothing lined it up — and the run then goes on waiting
      exactly as it was. From there <strong>50 %</strong> or Autoset can set the level from the
      signal that is really there.
    </p>
    <p>
      It is Auto's timeout given once, on request, and the record it produces is treated as one of
      Auto's: left out of an Average or an Envelope, and ignored by the Autoscale toggles. The
      button is live only while a triggered run is going. A stopped scope has nothing to force, and
      Roll has no trigger at all. Pressed while a record is already being captured it does nothing,
      and the record that was on its way is the one you get.
    </p>

    <h2 id="scope-autoscale">Autoscale</h2>
    <p>
      Each of the two knobs — <strong>V/div</strong> under Vertical and
      <strong>Time/div</strong> under Acquire — carries an <strong>Autoscale</strong> button at
      its right-hand end. It is a <em>toggle</em>, not a press: it lights while it is on, and while
      it is on the knob follows the signal. Turn one on and it fits at once; turn it off and the
      setting stays where the last fit left it.
    </p>
    <table class="manual-table">
      <thead>
        <tr>
          <th>Knob</th>
          <th>What it keeps</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>V/div</td>
          <td>
            The whole of what is drawn inside the graticule, filling no more than nine tenths of its
            height — the references included, since they are on the chart too — with the Centre
            written to match. It is Autofit's vertical half, applied on every record rather than
            once.
          </td>
        </tr>
        <tr>
          <td>Time/div</td>
          <td>
            About five cycles of the measured frequency. This one changes the <em>record</em>, so it
            re-tunes the capture as it moves.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Neither moves on every record, and that is deliberate.</strong> Both settings are
      rungs of a 1-2-5 ladder, and re-deriving the right rung on every capture is enough to make a
      signal sitting near a boundary flip between two of them for as long as it is left — which on
      the vertical redraws the graticule several times a second, and on the horizontal throws away
      the record in flight each time. So each knob is left alone while the picture is still a good
      one: the trace filling between about a third and nine tenths of the height, and the record
      holding between about two and a half and ten cycles. Outside that it is fitted, and a fit
      always lands well inside, so it cannot start again.
    </p>
    <p>
      <strong>A frequency that drops a long way is searched for.</strong> The frequency is measured
      from the record, so a record shorter than one cycle cannot measure one — and a tone that falls
      by more than about a factor of three in one step lands there. Rather than stopping, the
      timebase widens one rung per capture until something is measurable and then fits: 600&nbsp;Hz
      on a 10&nbsp;ms record jumped to 60&nbsp;Hz takes about three quarters of a second to settle
      at five cycles. It is visible as a search, and one press stops it.
    </p>
    <div class="manual-note">
      <p>
        <strong>Nothing to measure, nothing to follow.</strong> Neither knob acts on a record
        <strong>Auto</strong> forced — the badge over the chart reads <em>Auto</em> — because that
        is the analyzer saying nothing crossed the trigger level. A dead input is not silent, it is
        the front end's own noise, in which the frequency reading finds a different answer on every
        record; without that rule the timebase chased it to the bottom of the ladder. The press
        itself is unconditional, so one press still frames a noise floor.
      </p>
      <p>
        A signal that <em>does</em> trigger and has no period — noise above your trigger level, a
        lone pulse — walks the timebase to the longest record there is and stops. That is the honest
        end of "five cycles of the measured signal" where there are no cycles.
      </p>
      <p>
        And while a knob is on, turning it by hand is undone by the next record. That is what the
        mode means; turn it off to drive the knob yourself.
      </p>
    </div>

    <h2>The pass/fail mask</h2>
    <p>
      Tick <strong>Compare against the reference</strong> in the Mask panel and every record is
      judged against a band built from the reference on the chart. The chart says
      <strong>Mask pass</strong> or <strong>Mask fail</strong> per record, its tooltip says how many
      columns left the band and by how much, and the panel counts the run.
    </p>
    <p>
      The band is drawn as a <strong>filled orange area</strong> around the reference, with a solid
      edge top and bottom. It is the stretch of level a record is allowed to be in, and drawn as an
      area the question “is the trace inside it” is answered by looking rather than by following
      two lines.
    </p>
    <p>
      The band is built from the <strong>first</strong> checked history item. That is why there is
      no reference to pick here: nothing is stored that could go stale against a result you later
      delete, or name a different run after an import. Tick the golden run and the panel names it.
    </p>
    <table>
      <thead>
        <tr><th>Tolerance</th><th>What it allows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Level</td>
          <td>How far above and below the reference the trace may go, in volts.</td>
        </tr>
        <tr>
          <td>Time</td>
          <td>
            How far early or late it may be. This opens the band to the whole height of whatever the
            reference does within that time, so an <em>edge</em> is allowed to move rather than only
            to sit at a different level.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Why the band is a dilation and not two offset copies.</strong> A DUT whose output is a
      millivolt low everywhere fails a ±1 mV level tolerance; one whose output is identical but
      arrives 2 µs late fails it far harder, because near an edge a couple of microseconds is most
      of the amplitude. So at each column the band runs from the lowest the reference reaches
      anywhere within ±Δt, less ΔV, up to the highest it reaches in that same stretch, plus ΔV. On a
      flat stretch that is simply ±ΔV; on an edge it opens to the whole height of the edge.
    </p>
    <div class="manual-note">
      <p>
        <strong>Both outlines of a wide window are judged</strong>, not just the line that is drawn.
        Where the window is wide the analyzer sends a min and a max per column, and a spike that
        lives inside one column is exactly what a mask is pointed at.
      </p>
      <p>
        A column the reference has nothing to say about — one outside the stored capture's own
        stretch — has <strong>no band</strong> and is not judged. A record where nothing could be
        judged is neither a pass nor a failure, which is why the count beside the verdict is of
        columns rather than of the whole window.
      </p>
    </div>
    <p>
      The tolerances are saved with the measurement, which is right: they are a specification. The
      count is not — a history of a run, like the statistics, and it starts again whenever the
      measurement, the band or the reference changes, because a count that spans two tolerances is a
      count of two different tests. It counts the records this screen read, as the statistics do.
    </p>

    <h2>Persistence</h2>
    <p>
      With <strong>Keep</strong> set to anything but Off, the chart stops drawing each record over
      the last and starts <strong>accumulating</strong> them: how often the trace passes through a
      pixel decides how that pixel is painted. A steady waveform burns in bright; jitter, noise and
      a once-in-a-while glitch show as a haze around it.
    </p>
    <p>
      <strong>In the Y–T view the measured traces themselves are not drawn while it is on</strong>,
      and nothing is lost by that: the newest record has just added one to every cell it passed
      through and the decay has not touched it yet, so it is already the brightest thing in the
      picture — under <strong>Colour map</strong> the top of the palette, and under the channel’s
      own colour full opacity. Drawn as a line on top as well it covered the warm middle of the very
      haze it was part of, which is what it did until 27 November 2026 — and it was the
      <em>band</em> between each column’s extremes that covered most of it, not the line. The
      <em>derived</em> traces are still drawn: the residual, the two math channels, the references
      and the mask, because each of them says something the haze does not and none of them is
      accumulated into it. The <strong>X–Y</strong> and <strong>Eye</strong> views keep their own
      locus, which is stroked faintly rather than filled and so does not hide what is under it.
    </p>
    <p>
      <strong>This is the one display here that answers a question the ordinary trace cannot.</strong>
      A glitch one record in fifty is invisible on a chart that redraws each record over the last,
      and unmistakable on one that keeps them — which is what <strong>Infinite</strong> is for: set
      it, leave the scope running in Normal or Auto, and come back.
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
          <td>Keep</td>
          <td>
            How many records are kept — <strong>8</strong>, <strong>32</strong>,
            <strong>128</strong>, or <strong>∞</strong>, all of them. A <em>record count</em>
            rather than a time, because records arrive at a rate set by the record length, the
            trigger and the DUT: two seconds is anywhere between one record and two hundred. The
            buttons are labelled with the count; hover one for the whole phrase.
          </td>
        </tr>
        <tr>
          <td>Colour</td>
          <td>
            <strong>Channel's colour</strong> paints the haze in each trace's own hue, brighter the
            more often the trace goes there — the classic analog-scope picture.
            <strong>Colour map</strong> grades it instead, cold where the trace rarely goes and hot
            where it often does, which is how a digital-phosphor scope draws it.
          </td>
        </tr>
        <tr>
          <td>Map</td>
          <td>Which colour map, when it is one — the same three the decay surfaces use, so a colour means one thing throughout.</td>
        </tr>
        <tr>
          <td>Clear persistence</td>
          <td>
            Throws away what has been accumulated and starts again from the next record — for when
            you have changed something about the DUT and the old picture is no longer the one you
            want to read. It clears the goniometer’s and the eye’s pictures too, so switching view
            does not bring an old one back.
          </td>
        </tr>
      </tbody>
    </table>
    <div class="manual-note">
      <p>
        <strong>The picture is thrown away whenever a pixel would stop meaning the same thing.</strong>
        Zoom, change the V/div or the centre, resize the window or open another measurement, and the
        accumulated history goes: every count in it was a claim about a different part of the
        signal. The same goes for anything that changes what the records <em>are</em> — the
        timebase, the sample rate, the trigger, the averaging — and that one is thrown away
        <em>twice</em>: once as the window moves, and again when the first record of the new length
        arrives, because for the second or so a retune takes the analyzer is still delivering the
        previous one. It starts again from the next record, which is a second or two at most. It is
        not saved with the measurement and not in a report either — what is kept is a history of a
        <em>display</em>, not of a capture, and the setting is what is stored.
      </p>
      <p>
        <strong>Left</strong> and <strong>Right</strong> take a channel's haze away with its trace,
        and leave the other channel's where it is. A picture of a channel can never be left behind
        on a chart that is no longer drawing it.
      </p>
    </div>

    <h2>The residual</h2>
    <p>
      Tick <strong>Residual</strong> under Display and each drawn channel gets a second,
      dashed trace: the window with <strong>one fitted sine subtracted</strong>. What is left is the
      distortion, the noise and anything else the fundamental does not explain — the same view the
      FFT screen's waveform panel offers, on a window you can set.
    </p>
    <p>
      The fit is least-squares and four-parameter, so the <strong>DC term goes with the tone</strong>
      and the <strong>frequency is refined rather than taken</strong>. That second part is what makes
      it work at all: a tone that is not a whole number of samples per period drifts in phase across
      the record, and subtracting a sine at the nearest round frequency leaves a residual that is the
      drift rather than the DUT — half a cycle's worth of it, at the fundamental's own size.
    </p>
    <p>
      The <strong>Residual</strong> rows under the measurements quote the fundamental that was taken
      out, the RMS of what is left, and that as a percentage of the fundamental. The percentage is a
      THD+N figure <em>over this window</em>, and it is not the one
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>
      gives: that one integrates a measurement bandwidth, while this is simply everything the fit did
      not explain.
    </p>
    <p>
      <strong>Wind the V/div down to see it.</strong> The residual is as small as the distortion is
      — a clean amplifier's is a thousandth of its output, which at the trace's own V/div is a flat
      line along the centre. The ladder reaches 10 µV/div for exactly this; the waveform goes off
      the screen while you look, which is the normal way to read one.
    </p>

    <div class="manual-note">
      <p>
        <strong>A window with no fundamental has none to remove</strong>, and nothing is drawn — no
        period measured means no sine to fit, and a fit started from a guess would subtract an
        invented tone and call the difference distortion. Zoom in past about one cycle and the
        residual disappears for exactly that reason; zoom back out and it returns.
      </p>
    </div>

    <h2>Cursors</h2>
    <p>
      Two pairs of measuring lines, switched on with the two buttons under Display and
      <strong>dragged by the lettered grips on the chart</strong> — time along the bottom edge,
      level down the left. The number boxes beside each are the precise fallback. Switching a pair
      on places it a quarter and three quarters across the window, so it is never stacked somewhere
      you cannot find it.
    </p>
    <p>
      The <strong>B</strong> box takes either a position or a <strong>span from A</strong> — the
      small <strong>abs</strong> / <strong>Δ</strong> button beside its label switches it, and the
      label follows. A pair is placed either to mark two <em>places</em> or to mark one
      <em>interval</em>, and in the second case the figure you have in mind is the interval: typing
      400 µs beats working out what 400 µs after −65 µs comes to. Only the box changes — B is always
      an absolute position underneath, so nothing else has to know which way you typed it.
    </p>
    <p>
      <strong>Mode</strong> decides whether the level pair is placed by hand or follows the trace,
      and it is the difference between measuring against a level you already know and measuring
      what the signal did:
    </p>
    <ul>
      <li>
        <strong>Manual</strong> — the two pairs are independent, each dragged where you put it. For
        measuring against a rail, a threshold or a specified limit, where the whole point is that
        the line does <em>not</em> move with the trace.
      </li>
      <li>
        <strong>Track</strong> — only the time cursors are dragged, and the level cursors go
        wherever the trace is at those two times, with a <strong>small square drawn where each one
        sits</strong>. ΔV is then what the signal did between A and B and ΔV/Δt is its average slope
        over that stretch, with nothing to line up by eye. <strong>Follows</strong> picks which
        trace — with two on screen the reading means nothing until it says which one it is of, and
        the one being measured is routinely not the first in the list. The level grips go away,
        because the levels are a reading there rather than a setting; the level button still draws
        their two lines, and the figures are printed whether or not you do.
      </li>
    </ul>
    <p>
      <strong>Style</strong> decides where the figures are written, and the two answers are the
      ones a bench scope offers:
    </p>
    <ul>
      <li>
        <strong>Fixed</strong> — every reading in one box on the plot, which you can
        <strong>drag anywhere</strong>. One place to look, and it only covers the trace if you put
        it there. Where you leave it is forgotten when you close the app; the choice of style is
        not.
      </li>
      <li>
        <strong>Following</strong> — each line carries its own value, with a double-headed arrow
        between the pair carrying the difference. The figures are where the lines are, at the cost
        of text that moves as you drag. <strong>The arrows and their figures are red</strong>, in
        neither cursor's own colour: an arrow is a reading of the <em>span</em> rather than of
        either line, and drawn in the lines' colour the two readings read as one. An arrow is drawn
        only when both of its cursors are on screen: one pinned to the edge would read as a
        measurement to the edge.
      </li>
    </ul>
    <ul>
      <li>
        <strong>Time cursors</strong> read where each sits, the time between them, and
        <strong>1/Δt</strong> — the frequency of whatever you have put them a cycle apart on. That
        is a different claim from the measured <strong>Frequency</strong> above, which is taken
        between crossings of the settled middle: the two agreeing is a check, and the two
        disagreeing is itself a reading.
      </li>
      <li>
        <strong>Level cursors</strong> read each level and <strong>ΔV</strong>. They do not gate
        anything — a pair of levels names no stretch of the record.
      </li>
      <li>
        With <strong>both</strong> pairs on there is one more reading: <strong>ΔV/Δt</strong>, the
        level difference over the time between them. Put them either side of the straight part of
        an edge and it is a slew rate; put them anywhere else and it is the average slope of
        whatever is between them, which is a different claim. It is written with the denominator
        scaled — 20.3 V/ms rather than 20 300 V/s — the way a datasheet quotes one.
      </li>
    </ul>
    <p>
      <strong>While the time pair is on, the readings under the chart are of the stretch between
      them</strong> instead of the whole window, and the table says so above them. The window travels to the analyzer
      and it measures those samples afresh: gating on the drawn picture would be a reading of the
      min/max columns rather than a measurement. A pair with no span, or one dragged entirely off
      the record, gates nothing and the panel goes back to the window's own figures rather than
      quoting them under a heading that says otherwise.
    </p>
    <p>
      Cursors belong to the session and not to the measurement: they are not saved with it, they do
      not come back when you reopen it, and they are not in a report. A note you want to keep is an
      <strong>annotation</strong> — see
      <button type="button" class="manual-link" @click="showPage('charts')">Charts</button>.
    </p>

    <h2>Keeping a capture</h2>
    <p>
      <strong>Save waveform</strong> in the toolbar stores the record on screen as a result in
      <strong>History</strong> — <em>every sample of it</em>, not the decimated trace the chart is
      drawing. That is the difference from <strong>Save</strong> beside it, which stores the
      <em>settings</em>: a measurement you can run again. A saved waveform is ticked as a reference behind
      a live one, exports every sample as CSV, and carries its own notes; it is not loaded back as
      the record.
    </p>
    <p>
      <strong>Clear</strong> throws the captured record away and leaves the settings alone; it
      deletes nothing from History. <strong>Screenshot</strong> is the chart as a PNG in the light
      colour scheme, whichever view is showing, and <strong>Report…</strong> is the same picture
      with the settings, notes and readings as a PDF.
    </p>

    <h2>Two flags on the header</h2>
    <ul>
      <li>
        <strong>Untriggered</strong> — Auto's timeout took this record; nothing crossed the level,
        so the trace is aligned to nothing. Drag the line onto the trace, or lower the level.
      </li>
      <li>
        <strong>Spliced</strong> — a chunk or block was dropped while this record was filling, so
        two non-adjacent pieces of the stream sit side by side in it. An edge in the middle may be
        the splice rather than the signal. See
        <button type="button" class="manual-link" @click="showPage('reporting-issues')">
          Reporting a problem
        </button>.
      </li>
    </ul>

    <h2>What it cannot show you</h2>
    <p>
      <strong>Nothing faster than about 4 µs on an edge this analyzer produced.</strong> The DAC's
      reconstruction filter corners near 86 kHz, so the fastest edge it can make rises in about
      4 µs — and at 192 kS/s a sample arrives every 5.2 µs, so that edge is about one sample wide. A
      rise time read off it is the analyzer's own unless the DUT is slower than roughly 1 V/µs at
      the test amplitude. For a real slew-rate figure, drive a tone and watch distortion climb with
      frequency at constant amplitude on
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>; where it takes off bounds the slew rate at 2·π·f·V<sub>peak</sub>.
    </p>

    <h2>Against the simulator</h2>
    <p>
      Every DUT model is in the path, so the scope is the quickest way to see what each one actually
      does: <strong>SE triode</strong> clipping one half of a sine before the other,
      <strong>Class AB</strong> with its crossover notch at the zero crossings,
      <strong>Oscillating</strong> singing on its own with the generator off. Pick a model in the
      status bar, play a tone from this screen's own generator, and press
      <strong>Single</strong> — see
      <button type="button" class="manual-link" @click="showPage('simulator')">Simulator</button>.
    </p>
  </div>
</template>
