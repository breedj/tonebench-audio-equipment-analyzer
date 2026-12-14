<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Impulse response</h1>

    <p>
      Plays the same exponential chirp the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a> uses, and
      deconvolves it into the DUT's impulse response — its output for an infinitely short input.
      From that one capture come five things: the impulse itself, a <em>gated</em> magnitude and
      phase read off it, the DUT's harmonic distortion against frequency, and two views of how it
      stops — a cumulative spectral decay and a burst decay.
    </p>

    <p>
      <strong>Single</strong> and <strong>Stop</strong> are the only two buttons, where every other
      measurement screen also offers <strong>Run</strong>. That is deliberate: one pass here is a
      sweep of a second or more, a deconvolution and — if a decay view is open — a whole surface
      recomputed, and what each pass replaces is the picture you were reading. Both sit in the bar
      at the top, beside the measurement's name.
    </p>

    <p>
      The settings are on the icon rail at the left. Under <strong>Setup</strong>:
      <strong>Stimulus</strong> (the sweep or noise, its level and length, and the Harmonics
      section when the stimulus can extract them), <strong>Gate</strong> and
      <strong>Reference</strong>. Under <strong>View</strong>: <strong>Decay</strong> (the analysis
      behind the two decay surfaces; on the other views it just says so), <strong>Range</strong>
      (every axis window of the view on screen) and <strong>Display</strong> (which view, and how
      it is drawn). Each opens over the chart, or pins beside it. Under the chart, the results
      drawer holds <strong>Measurement</strong>, <strong>Acoustics</strong>,
      <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.
    </p>

    <p>
      The chart card has three rows above the plot. The <strong>status strip</strong> says which
      record is being taken and how long is left, with the bin width, the generator level and what
      the gate resolves at the right. The <strong>toolbar</strong> starts with chips for the run on
      screen &mdash; <strong>Gate</strong>, <strong>Resolved</strong> (amber on the gated response,
      where it decides how far down the curve means anything), the <strong>CSD</strong> transform or
      the <strong>Burst</strong> resolution and its <strong>Full depth</strong> limit on the decay
      views, and the <strong>DUT delay</strong> when the reference was measured &mdash; then the view
      select, and on the curve views <strong>Autofit</strong>, <strong>Set axis</strong> and the zoom
      buttons, or on a decay surface the <strong>3D view</strong> popover; then
      <strong>View</strong> (line style and what the view draws) and the expand button. The
      <strong>legend row</strong> shows Phase and Coherence on the gated response, one chip per order
      on Harmonics, Normalised on the impulse, and a <strong>Draw</strong> row on the decay surfaces
      &mdash; the chart type and the mesh lines &mdash; with a chip per stored result after them.
    </p>

    <p>
      The estimate under the settings counts the capture delay, the probes before the first record,
      the record thrown away after the stimulus change and one record per average. Once two records
      have been taken the status bar adds how long is left, measured from how long they actually
      took.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">
        loopback
      </button>
    </p>

    <p>
      One setting here is not about the sweep or the gate at all. On a bench built from
      <em>two</em> sound cards, <strong>Correct for clock drift</strong> removes the delay ramp the
      two crystals put on a deconvolved chirp — which smears the impulse and tilts its phase. It
      appears once the
      <a href="#" @click.prevent="showPage('clock-drift')">clock drift</a> test has run, and that
      page says what it does and what it is worth. The line under it also reports whether the run
      on screen still shows any drift, which is how a stored figure that has gone out of date with
      the bench's temperature announces itself.
    </p>

    <h2>Why gate an impulse response</h2>
    <p>
      Everything a DUT does arrives at a different time. Direct sound comes first; a reflection off a
      wall, a cabinet edge or a cable mismatch arrives later, as a second smaller impulse. Cutting
      the impulse response to a window around the first arrival throws the later ones away, and the
      magnitude computed from what remains is the DUT without them — an anechoic measurement made in
      an ordinary room.
    </p>

    <h3>What it costs, and the one number to read</h3>
    <p>
      A gate of <em>T</em> seconds cannot resolve anything narrower than 1/<em>T</em> hertz. A 5 ms
      gate says <strong>nothing below about 200 Hz</strong>, however smooth and convincing the curve
      looks down there. The <strong>Gate</strong> panel prints that limit as you change the window,
      and it is repeated under the gated response chart, because it is the difference between a
      measurement and a picture.
    </p>
    <p>
      So the gate is a trade, and both ends of it are real: long enough to reach the frequencies you
      care about, short enough to exclude the first reflection. For a loudspeaker, the reflection
      usually decides. The panel prints how far a reflection can travel and still fall inside the
      gate — sound covers about 34 cm per millisecond.
    </p>

    <h3>The other gate, which is not this one</h3>
    <p>
      There is a second gate you never set. Deconvolving a sweep recovers the DUT's harmonic
      distortion as separate packets sitting <em>ahead</em> of the impulse, and one fixed by the
      sweep's own geometry deletes them. Your gate is always a subset of it — the widest values
      allowed are printed beside the fields, and a run asking for more is refused rather than
      quietly clamped, because a clamped run would report settings you did not choose.
    </p>
    <p>
      A <strong>noise</strong> stimulus makes no packets, so there is nothing for that gate to delete
      and your gate may reach back as far as half the record — at the usual settings more than ten
      times what a sweep allows. The widest values beside the fields follow the stimulus you pick.
    </p>

    <h2>Reference</h2>
    <p><strong>None</strong> measures against the generated sweep. The result includes the analyzer's own converters and filters.</p>
    <p>
      <strong>Right input channel</strong> feeds the same signal back to the right input and measures
      left relative to it. The generator and the cabling divide out, and the reported delay becomes
      the DUT's own — but nothing on the analyzer's input side is cancelled.
    </p>
    <p class="manual-callout">
      Under this mode the app checks that the right input <em>is</em> carrying something, and says
      underneath how much signal is arriving against that channel's own noise. Dividing by an
      unconnected input produces a gated response, a phase, a group delay and a delay reading that
      all look plausible and mean nothing, so a reading below about 20 dB turns amber and names both
      ways out. A real reference tap reads 60 dB and better. The frequency-response page explains
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        how that is measured
      </button>
      and what it cannot catch.
    </p>
    <p>
      <strong>Stored loopback calibration</strong> divides out a previously captured impulse response
      of the analyzer itself. Capture one with <em>Capture new loopback…</em>: patch the generator
      output straight to the analyzer input, with the DUT out of the path. This matters most at the
      band edges, where the analyzer's anti-alias filter would otherwise read as DUT roll-off. A
      calibration is tied to the sample rate it was taken at and cannot be used at another one, and
      the app refuses to store one that does not look like a straight wire — a calibration captured
      through the DUT would divide the DUT out of every later measurement. Capturing one leaves the
      measurement on screen where it was: the loopback is stored as a calibration, never as this
      measurement's result.
    </p>

    <h2>Harmonic distortion</h2>
    <p>
      <strong>Only a sweep can measure this</strong>, and the Harmonics section is not offered for
      any of the PN signals: noise excites every bin at once, so its distortion comes back spread
      evenly over the record as a raised floor rather than as packets at known places.
    </p>
    <p>
      So on a run made with any PN signal the <strong>Harmonics</strong> view has nothing to draw
      and its <strong>Autofit</strong> button is disabled. Both the view and the line above the chart
      say which signal the run played and what to measure instead; it is not a
      fault, and nothing is missing from the measurement itself.
    </p>
    <p>
      The distortion packets the gate discards are a measurement in their own right, and reading them
      costs nothing extra — the sweep is already made. Each curve shows one harmonic order against
      the <strong>fundamental</strong> that produced it, in dB relative to the response at that same
      fundamental.
    </p>
    <p>
      Each order stops at its own frequency, which is not an omission: the stimulus has no energy
      above the sweep's top, so the k-th harmonic can only be observed for fundamentals up to that
      top divided by k. The fifth-harmonic curve therefore ends at a fifth of the span. The legend
      prints where each one stops.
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

    <h2>Views</h2>
    <p>
      <strong>Impulse response</strong> draws the gated impulse on a linear time axis with the
      impulse at t = 0 — the only chart in the app whose x axis is not frequency. A reflection reads
      as a second spike; its distance from the origin is the extra path it travelled. In volts you
      can see polarity; <em>Normalised</em> switches to dB below the peak, which is easier for
      reading a decay.
    </p>
    <p>
      <strong>Gated response</strong> is the magnitude and phase computed from the window, drawn by
      the same chart the frequency response uses. Its display block offers the same
      <strong>Delay</strong> selector (None, Group delay, Phase delay) on a right-hand axis, with a
      <strong>Delay top</strong> / <strong>bottom</strong> window in µs or ms that Autofit sizes
      along with the level and phase windows. The curves are the physical delay only with
      <strong>Right channel</strong> as the reference; against the generated sweep the bulk delay
      went out with the record's arbitrary start point and what remains is the excess delay. See
      the frequency-response page for what the two delays mean.
    </p>
    <p><strong>Harmonics</strong> is the distortion curves described above.</p>
    <p>
      Under it, <strong>Curves</strong> has a checkbox per order, <strong>H2</strong> to
      <strong>H5</strong>, each carrying the colour its line is drawn in. Switching one off takes
      it off the chart entirely — off the legend, and out of a report's picture — which is how you
      read one order against the noise floor, or compare the same order across several checked
      runs without the other three crossing it. The choice is a display setting like the windows
      beside it, so it is saved with the measurement. All four are offered whatever the run
      extracted: a measurement whose <strong>Max harmonic order</strong> was lower simply has no
      curve for the orders above it, and the chart's legend says which orders it holds.
    </p>
    <p>
      The drawer's <strong>Measurement</strong> tab describes the data on screen rather
      than the settings in the panel, which after an edit are not the same thing. It is five cards:
      the <strong>Reference</strong> the run divided by, the <strong>Gate</strong> (drawn around the
      peak) and what it <strong>resolves above</strong> (a bar whose shaded end is the part the gate
      is too short for), how many <strong>records</strong> of the requested average have arrived, and
      the <strong>generator</strong> level. Only when the reference was measured, the Reference card
      also gives the <strong>DUT delay</strong> the deconvolution removed, in samples. A report of the
      measurement prints that block, with the impulse's peak and record length beside it, and the
      harmonic orders' levels at 100 Hz, 1 kHz and 10 kHz. It deliberately quotes no ±1 dB or −3 dB
      corners: this response is gated, so below the resolution limit the curve is the window's and a
      corner read from there would not be the DUT's.
    </p>
    <p>
      Checking a saved run in <strong>History</strong> overlays it on all three curve views: the
      waveform on <strong>Impulse response</strong>, the stored gated magnitude and phase on
      <strong>Gated response</strong>, and the stored distortion curves on
      <strong>Harmonics</strong>. Overlays are drawn with a dash pattern per run — on the waveform
      and the gated response in the trace colour, and on Harmonics keeping each order's own colour,
      so H3 is the same colour in every run and the dash says which run. The waveform's overlays
      carry no min/max band; that stays with the measurement you are reading.
    </p>
    <p>
      The two <strong>decay surfaces</strong> are heatmaps and cannot show two runs at once, so they
      have one subject: the live measurement when there is one, and otherwise the first checked
      history item — which is what lets you open a saved result and look at its decay without
      re-measuring. <strong>Autofit</strong> is the one button for the chart in every other view: it
      sizes the level axis to everything drawn, overlays included — which matters on the gated
      response, where a stored amplifier run sits tens of dB above a window left at 0 dB and would
      otherwise be off the top of the plot — and it sets the horizontal window with it, to the
      measured gate on the impulse and to the band the curves cover on Harmonics. It is on the chart's
      toolbar, beside <strong>Set axis</strong>, which types the same windows: time in milliseconds
      on the impulse (negative is before it), frequency on the other two, and decibels where the
      view has a typed level &mdash; not the impulse in volts, which fits its own.
    </p>
    <p>
      On the waveform the overlay is put on the measurement's own time columns, so checking one on
      never changes the live curve; a stored run gated <em>wider</em> than the current one keeps its
      extra span, and the live trace is simply absent there. In <em>Normalised</em> each curve is dB
      below <em>its own</em> peak, which is what lets two decays be compared without the louder run
      merely sitting above the quieter one.
    </p>
    <p>
      <strong>Cumulative spectral decay</strong> and <strong>Burst decay</strong> are the two decay
      surfaces, described below. Both are computed from the impulse response already on screen, so
      every one of their settings redraws rather than re-measures — which is why they sit under
      View (the <strong>Decay</strong> item, with their window under <strong>Range</strong> and the
      drawing under <strong>Display</strong>) and not with the sweep settings. A new measurement
      draws them in the <strong>Viridis</strong> palette.
    </p>

    <h2>Step response and energy decay</h2>
    <p>
      Two more views read the measured impulse a different way: <strong>Step response</strong> and
      <strong>Energy decay (RT60)</strong>. Both are computed by the analyzer from the full-resolution
      impulse — never from the drawn columns — on demand, so neither re-measures, and both are drawn
      as curves: the live run solid, every ticked <strong>History</strong> item in its own dash, each
      from its own stored impulse. Their figures are on the chart card and in the drawer's
      <strong>Acoustics</strong> tab, and a report prints the same figures in the same words.
    </p>

    <h3>Step response</h3>
    <p>
      The running sum of the impulse: what the DUT's output does when its input steps from zero to
      one. Scaled as output per unit input, so a unity-gain DUT settles at <strong>1</strong> and an
      inverting one at <strong>−1</strong> (an <em>Ext. gain</em> in the status bar scales it like
      every other level). The card and the tab read four things off it: the <strong>settled
      level</strong> (marked <em>inverting</em> when it is negative), the 10–90 % <strong>rise
      time</strong>, the <strong>overshoot</strong> past the settled level, and the <strong>settling
      time</strong> from the 50 % crossing to within ±2 %. Beside them the Acoustics tab draws the step
      normalised to its settled level, around its edge, with the rise, the overshoot and the ±2 % band
      marked — the analyzer's own trace, so the plot shows exactly what the figures were read from.
      A figure the step cannot support is a dash with the reason under it, such as a step that
      <em>does not settle within</em> the stretch it was read over.
    </p>
    <p>
      <strong>The figures are read only near the impulse, and that is not a choice.</strong> The
      stimulus never reaches DC, so below its lowest frequency the measurement knows nothing, and the
      step droops back towards zero on that time scale whatever the DUT does — a DC-coupled amplifier
      included. The readings are taken only as far as <em>Read over</em> says, where that droop is
      under 5 %: 4 ms for a chirp starting at 2 Hz, 1.6 ms for a pink noise cut off at 5 Hz. Rise,
      overshoot and settling are fast events and are well inside it; the slow tail of the curve is
      drawn so you can see the droop, and is not a reading of the DUT. On the simulator's fifth-order
      Butterworth the overshoot reads 12.9 %, the textbook 12.8 %.
    </p>

    <h3>Energy decay (RT60)</h3>
    <p>
      Schroeder's backward integral of the squared impulse: at each moment, how much of the energy is
      still to come, in dB from the onset. A clean exponential decay is a straight line on it, and the
      reverberation times are straight-line fits to stretches of it, extrapolated to 60 dB:
      <strong>EDT</strong> (the first 10 dB, what the ear hears as reverberance), <strong>T20</strong>
      (−5 to −25 dB) and <strong>T30</strong> (−5 to −35 dB, drawn dashed over the curve). Beside them,
      <strong>C50</strong> and <strong>C80</strong> (the first 50 or 80 ms against the rest, for speech
      and music), <strong>D50</strong> and the <strong>centre time</strong>. The onset is where the
      impulse first comes within 20 dB of its peak, as ISO 3382 has it.
    </p>
    <p>
      <strong>Noise decides every figure</strong>, so it is handled before anything is fitted: the
      record's own floor is estimated from its last tenth and subtracted from every sample, and the
      curve stops where it meets that floor (<em>Decay range</em> says how far down that is). A fit is
      reported only where the curve really reaches its lower end with 10 dB to spare — EDT needs 20 dB
      of range, T20 35 dB and T30 45 dB — and is a dash otherwise, never extrapolated from a stretch
      the record does not hold. A fit whose line is not straight carries its <em>r</em> as an amber
      pill. On the Acoustics tab every dash says why under it — the range it lacks, a first 10 dB
      too fast to fit, or <em>no energy after 80 ms</em> for a C80 — and the small plot beside the
      figures is the broadband curve with the T20 and T30 ranges shaded and the noise floor dashed.
      Where all the energy arrives within a few milliseconds, as it does from an amplifier or a
      filter, <strong>C50</strong> and <strong>D50</strong> are drawn grey: they describe how a
      room's early sound arrives, and here they are near 100 % by definition.
    </p>
    <p>
      The legend row switches the curve between <strong>Broadband</strong> and each
      <strong>octave</strong> from 63 Hz to 8 kHz that the stimulus reached, and the Acoustics tab's
      <strong>By octave</strong> table puts them all side by side, one column a band with broadband
      first, so a figure reads across the spectrum; its <em>Decay range</em> row has a bar with the
      35 and 45 dB that T20 and T30 need marked on it. <strong>Copy</strong> and
      <strong>CSV</strong> at the right of the tab strip take every figure on the tab. <strong>An octave can only measure a decay longer than its own filter
      rings</strong> — bandwidth × time above 16 — so a fit shorter than that is printed as
      “&lt; the limit” on a hatched pill: what the band read there is the filter.
      <strong>Show filter-limited values</strong> turns those pills into plain dashes. A loudspeaker or an amplifier decays in
      milliseconds, which puts the bottom octaves well inside that limit; a room is what the octave
      figures are for. On the simulator's band-pass model (1 kHz, Q 20) the T30 reads 44.0 ms, which is
      exactly what that resonance's pole implies.
    </p>
    <p>
      A stored result keeps at most 131 072 samples around its impulse — about 1.4 s of tail at
      48 kHz, a third of that at 192 kHz — so a long reverberation measured at a high rate can be
      longer than its stored record supports, and its fits are then dashes.
    </p>

    <h2>How a DUT stops</h2>
    <p>
      A frequency response says how loud each frequency comes out. It says nothing about how long it
      keeps coming out for — and a cabinet panel, a driver breakup mode or a badly damped transformer
      is a thing that rings after the signal has gone. The two decay views are two ways of showing
      that, from the same impulse response, and they answer different questions.
    </p>

    <h3>Cumulative spectral decay</h3>
    <p>
      A window is slid along the impulse response and its spectrum taken at each step. Slice 0 is the
      impulse itself; every slice behind it is what is still there that many milliseconds later. A
      resonance shows up as a ridge that outlives the band around it.
    </p>
    <p>
      <strong>0 dB is the loudest point of the whole surface</strong>, once, so the front slice still
      carries the DUT's frequency response: a resonance reads as a ridge that is both tall and slow.
    </p>
    <p>
      <strong>FFT length</strong> is the whole frequency resolution — the panel prints what it means
      in milliseconds and hertz at the current sample rate, because a length in samples means
      different things at 48 and 192 kHz. It is the one real trade here: a longer transform reaches
      lower and blurs the decay it is being used to look at over its own length. <strong>Decay
      span</strong> is how far past the impulse the surface reaches and <strong>Slices</strong> is
      how many spectra it is cut into. The span is in milliseconds rather than samples on purpose,
      so the same setting is the same measurement at every sample rate, and it is honoured to the
      sample whatever the slice count — the slices are spread across it rather than stepped by a
      fixed amount, so changing how many there are never changes how long the axis is. The panel
      prints the span you get and the average gap between slices. Ask for more decay than the record holds and the run is refused rather than
      answered — past the record there is nothing but the gate, and the gate decays perfectly.
    </p>
    <p>
      <strong>Start before peak</strong> begins the surface ahead of the impulse instead of at it, so
      the first slices show the run-up rather than the decay. Zero — the default — starts at the
      impulse. It exists for comparing with ARTA, whose time zero is its cursor; see below. The time
      axis goes <em>negative</em> rather than re-zeroing, so the impulse stays at 0 ms wherever the
      surface begins, and asking to start further back than the gate kept is refused with the figure
      it has.
    </p>
    <p>
      <strong>Analysis</strong> picks the window. The CSD window is a rectangle with a short taper
      at each end: everything from the slice's own time to the end of the block counts at full
      weight, which is what a cumulative spectrum is the transform of, and the tapers are only there
      to stop either edge being a step, whose leakage would bury the decay being looked for.
      <strong>Rise time</strong> sets how long each taper lasts. A plain Hann window is an ordinary
      short-time transform, centred on its own slice time — it reads a resonance building up as well
      as dying away, at the cost of smearing the impulse across half a window.
    </p>
    <p>
      <strong>Signal</strong> picks what is played: the sweep, or one of five periodic-noise
      sequences — ARTA's own list, and the same one the frequency-response screen offers. See that
      page's settings table for what each of them is for. The one thing to know here is that a noise
      measurement has no harmonic curves and no sweep gate: there are no distortion packets to read
      or to delete, so the whole record is kept, which costs none of the resolution gating a sweep
      costs. <strong>Chirp start</strong> is replaced by <strong>Noise cut-off</strong> for the pink
      and speech signals, and neither is shown for White PN.
    </p>
    <p>
      The <strong>accuracy table</strong> on that page applies here unchanged, because this screen
      deconvolves the same way: every signal is exact below 3 kHz, and at the top of the band each
      one is only as good as the energy it puts there. The short version is to measure with the
      sweep, White PN or Pink PN, and to treat the three speech shapes as drive signals rather than
      as measurement signals — the male 2011 spectrum is more than 8 dB adrift above 8 kHz.
    </p>
    <p>
      <strong>Comparing with ARTA.</strong> The window is ARTA's, to the letter, and so is what a
      new measurement opens on — a 5.33 ms window resolving 188 Hz over 2.46 ms of decay, which is
      what ARTA's own 256 / 2 / 60 come to off a 48 kHz sound card. The numbers in the boxes differ
      because two of ARTA's are in <em>samples</em> and a sample is four times shorter at 192 kHz:
      its shift of 2 is this screen's 2.5 ms span, and its 256-point transform is 1024 here. Type
      ARTA's own figures in at 192 kHz and you get a 1.3 ms window resolving 750 Hz — a quarter of
      the picture at the wrong end of the band.
    </p>
    <p>
      The other difference is where time zero is. Ours is the impulse peak unless you say otherwise;
      ARTA's is the cursor, which its manual has you set some way before the peak — so the flat
      stretch at the front of an ARTA surface is largely the run-up to the impulse rather than any
      decay. That is not a quirk of its drawing: the window is a flat-topped rectangle starting at
      each slice's own time, so a slice placed early still holds the whole impulse at full weight and
      reads 0 dB. Set <strong>Start before peak</strong> to the same offset and ours does the same —
      measured on the simulator's loudspeaker at ARTA's own analysis, a 2.5 ms head start holds 1 kHz
      within a decibel across all sixty slices where starting at the peak falls 12 dB over the same
      span.
    </p>

    <h3>Burst decay</h3>
    <p>
      The same decay, measured in <strong>periods of each frequency</strong> rather than in
      milliseconds. That is the entire difference, and it is not a presentation choice: a 40 Hz
      resonance and a 4 kHz one that both ring for ten cycles are the same defect, and on a
      millisecond axis one of them is 250 ms long and the other 2.5 ms. Read off a common time axis
      every low-frequency ridge looks alarming and every high-frequency one looks clean, whatever
      the DUT is actually doing.
    </p>
    <p>
      <strong>Every frequency is normalised to its own maximum</strong>, which deletes the frequency
      response from the picture on purpose. This view answers "how long", and leaving "how loud" in
      would let a bass hump bury the ringing three octaves up. It is the opposite of what the
      cumulative spectral decay does, and neither picture can be converted into the other.
    </p>
    <p>
      <strong>Time-frequency resolution</strong> is how wide the analysis filter is, and there is no
      setting that avoids the trade: a filter narrow enough to separate two close resonances rings
      for longer than either of them. Preferring frequency gives about a third of an octave —
      filter-bank resolution — and takes twice as many periods to open up, so the first cycles of
      every decay are the analysis rather than the DUT. Preferring time follows a fast decay honestly
      and merges resonances that sit close together. Either way the <em>rate</em> of decay is
      reported correctly; what changes is how much of the start is the measurement.
    </p>
    <p>
      The deep slices stop short at the low-frequency end, and that is deliberate: thirty periods of
      40 Hz is three quarters of a second, which a shorter record simply does not contain. What sits
      there instead is the zeros the gate left, and drawing them would report a perfect decay at
      exactly the frequencies least likely to have one. Measure at a finer resolution — which
      lengthens the record — to reach further down.
    </p>
    <p>
      <strong>Max periods</strong> is how far down that axis the surface reaches, and it is also what
      decides where the low end stops. A column needs that many periods, plus the five or so the
      analysis wavelet takes to open and close, inside whatever is left of the record after the
      impulse — so the lowest frequency drawn is roughly
      <em>(periods + 5) ÷ the time available</em>. On a 131&nbsp;072-point record at 192 kHz the
      sweep gate leaves about 330 ms, which puts thirty periods at <strong>106 Hz</strong>, twenty at
      76 Hz and ten at 46 Hz; halving the measurement's <strong>Resolution (Hz)</strong> doubles the
      record and takes thirty periods down to 53 Hz. The frequency span does not help, since the
      record and the sample rate grow together.
    </p>
    <p>
      <strong>The wall at the top of the band is the band edge, not the DUT.</strong> A measurement
      stops dead just below its own Nyquist — the analyzer's anti-alias filter and the end of the
      stimulus between them — and a sharp cut-off like that leaves the impulse response ringing at the
      corner for a long time. Counted in periods of <em>that</em> frequency, which is what this view
      counts in, the ringing barely decays at all, so the top of the band draws as a raised sheet
      standing along the whole depth of the surface while everything below it has fallen to the floor.
    </p>
    <p>
      It is the edge that does it and not the frequency, which is worth knowing because it moves with
      the measurement. Taken on a band-limited impulse: 23.8 kHz reads &minus;15 dB five periods in and
      &minus;30 dB at thirty when it <em>is</em> the edge, on a 24 kHz span &mdash; and &minus;46 dB and
      &minus;125 dB at the same frequency on a 96 kHz span, where it is a quarter of Nyquist. The
      affected stretch is roughly the top sixth below Nyquist either way: about 20 kHz up on a 24 kHz
      span, about 78 kHz up on a 96 kHz one.
    </p>
    <p>
      <strong>So the two decay views open at four fifths of Nyquist</strong> — 19.2 kHz on a 24 kHz
      span, 76.8 kHz on a 96 kHz one — which puts the edge off the chart with a little room to spare.
      It is derived from the span the measurement was taken at rather than being a fixed figure, so it
      follows the measurement; set <strong>To (Hz)</strong> on a decay view and that choice is stored
      with it as usual. Raise it to Nyquist to look at the edge itself.
    </p>
    <p>
      <strong>From (Hz)</strong> and <strong>To (Hz)</strong> are the frequency axis of whichever view
      is on screen, and they only choose the window drawn — nothing is re-measured by moving them.
      <strong>To</strong> is the one setting on this screen that is not shared between the views: the
      decay surfaces keep their own, for the reason above, while the Bode and harmonics views open on
      everything that was measured — there the band edge is an honest roll-off, and the input path is
      flat to about 0.94 of Nyquist, so narrowing those would throw real measurement away.
      <strong>From</strong> is shared, the bottom of the band having no such asymmetry; the decay views
      will not take it below 10 Hz, and neither view can go above the measurement's own Nyquist.
    </p>

    <h3>Reading either one</h3>
    <p>
      <strong>Waterfall (f)</strong> stacks the slices in a receding projection, time zero at the
      back. Each one is a solid surface, not a line: everything under a curve is filled, so a nearer
      slice hides what is behind it, which is what makes the shape readable. It shows where in the
      band something rings, and how far it falls.
    </p>
    <p>
      <strong>Waterfall (p)</strong> is the same surface read the other way round — time runs across
      the curves and the stack recedes in frequency, so every curve is one frequency's decay
      envelope. It answers the other question: not where the ringing is, but how long it lasts and
      whether it dies smoothly. A curve that stops partway has run out of record at that frequency,
      the low ones first.
    </p>
    <p>
      <strong>Sonogram</strong> draws the same surface flat, frequency across and time down, and
      shows exactly where in frequency something is.
    </p>
    <p>
      Both report the point under the cursor — frequency, time and level — with a ring marking it. In
      the waterfall the whole solid reports, not just the curves: point anywhere inside the body and
      you get the level of the slice that owns that pixel, which is the nearest one drawn over it.
    </p>
    <p>
      The colour key runs up the left-hand edge of the waterfall's box, and it is the box's own dB
      axis — a level is drawn at the height its number is printed at, so a colour on the surface can
      be carried across to a figure by eye. The back wall is ruled at the same steps, which is what
      the empty part of it above the surface is for. Time runs down the right-hand edge, in
      milliseconds for a cumulative spectral decay and in periods for a burst decay. In
      <strong>Waterfall (p)</strong> the two swap over: time is along the curves and the receding
      axis is frequency. All three axes are titled with their unit, whichever way round they are.
      While a surface is being computed an <em>Analysing…</em> box sits in the middle of the chart,
      over the previous surface if there is one.
    </p>
    <p>
      The band running down the right-hand edge is the cut face of the solid, not decoration. Each
      slice is drawn a little further right than the one behind it, so a strip of every one of them
      is never covered; coloured by level, those strips read as a ramp down through the palette and
      are the quickest way to see how far the whole surface has fallen by the time it reaches the
      front. <strong>Coloured curves</strong> turns it off along with the curve colouring, and a
      <strong>Filled surface</strong> always draws it.
    </p>
    <p>
      <strong>Filled surface</strong> paints the strip between each curve and the one behind it from
      the palette, so the stack reads as a lit solid rather than as a set of lines with the page
      showing between them; the curves themselves are then drawn in white, the level being carried
      by the fill. It is the clearer picture of a ridge and its surroundings, where the unfilled
      stack is the clearer picture of one curve's shape — which is why both are offered rather than
      one replacing the other.
    </p>
    <p>
      <strong>Rotation</strong> and <strong>Tilt</strong>, in the toolbar's <strong>3D view</strong>
      popover, are the projection. Rotation is which way
      the stack recedes, in degrees from straight down: positive leans it to the left, as ARTA draws
      it, zero stacks the curves straight down the chart, and a negative angle sends them to the
      right. Tilt is how far the view leans back. On this projection that is how much of the chart's
      height the depth axis takes, so a deep-looking surface is one with a squashed dB scale — the
      two share the box, and neither can be had for nothing.
    </p>
    <p>
      On the flat projection both can also be <strong>dragged on the chart itself</strong>: hold
      the left button on the surface and move the pointer, sideways to lean the stack and up or
      down to set its depth. The
      fields follow the drag, so what you set by hand and what you set by dragging are the same two
      numbers &mdash; which is also why a screenshot or a report drawn afterwards shows exactly the
      view you left on screen. The stack is drawn at a coarser slice spacing while the button is
      down and fills back in when it is released, and the readout is suspended for the length of the
      drag, since what is under the pointer is moving with it.
    </p>
    <h3>The 3D view</h3>
    <p>
      By default the two waterfalls are drawn as a <strong>3D surface</strong> that can be turned
      and zoomed freely: drag to turn it, and use the wheel to move the camera in and out. It is
      the same measurement, the same palette and the same dB range as the flat projection
      &mdash; only the drawing differs, and a report carries whichever of the two is on screen.
    </p>
    <p>
      <strong>Configuration &rarr; General &rarr; Decay surfaces</strong> chooses between the two.
      The choice is kept for this browser rather than with the bench's settings, since it is a
      choice about how to look at a chart rather than about the measurement. Nothing else decides:
      the surface needs no particular browser or graphics card, and the <strong>Sonogram</strong>
      is drawn flat either way.
    </p>
    <p>
      <strong>Rotation</strong> and <strong>Tilt</strong> set the 3D view, and from the first drag
      the chart's own camera takes over: it turns through a whole circle, which those two fields
      cannot describe, so they stop following it rather than springing the surface back part way
      through a turn. Changing either field puts the view where it says again. A screenshot taken
      after a drag is the picture on screen, not the one the fields describe.
    </p>
    <p>
      The same popover holds four more on the 3D surface. <strong>Move
      horizontally</strong> and <strong>Move vertically</strong> slide the surface within the plot
      and <strong>Magnification</strong> sets how large it is drawn, as a percentage of the view the
      chart opens on. Every step of it moves the picture, and it does not stop at the edge of the
      plot, which is the point: magnifying to read detail means the surface no longer fits, and the
      two Move sliders are what pan it then. The mouse wheel zooms the camera as well; the camera is
      the wheel's from the first turn, and moving any of these sliders puts it back. All four are
      stored with the measurement, so a view that took some turning is kept.
    </p>
    <p>
      There is no light to position. The surface is shaded by the angle each face is seen at, which
      is what makes a decay's steps read as steps; how dark the darkest colour reads is the palette.
      Two sliders that turned a light around the box went with the drawing engine on
      2026-10-30, and a measurement saved with them keeps the two figures, ignored.
    </p>
    <p>
      <strong>Explode Z axis</strong> sets the shape of the box: how tall it is drawn against its own
      floor. The floor's two axes are frequency and time, which have no common unit and so no
      proportion that is right &mdash; so they are drawn square and the only thing worth stretching is
      the level, which is the axis a decay is actually read along. Raise it to pull a shallow decay
      apart; lower it to see the whole band at once. It is a proportion rather than a size, so what it
      sets is the shape of the box and <strong>Magnification</strong> how large that box is drawn,
      which is why the two sit together.
    </p>
    <p>
      It replaced three sliders &mdash; one per axis &mdash; on 2026-10-29, and the default reproduces
      the box they were last set to, so nothing opens on a different picture. A measurement that
      stored those three keeps its shape: what it had chosen was the height against the floor, and
      that is what carries over.
    </p>
    <p>
      <strong>Reset view</strong>, at the foot of the popover, puts all six back where a new
      measurement starts &mdash; the four position sliders, and Rotation and Tilt above them, which
      are the camera and so belong to the same view. It is a change like any other slider's: it marks
      the measurement unsaved and is kept when you save it. Nothing already saved is touched by it,
      or by a later change to what the defaults are.
    </p>
    <p>
      A <strong>colour key</strong> stands to the left of the box, labelled in dB, showing the
      palette as it is actually mapped &mdash; including the part of the ramp the foot of the scale
      is lifted off, so a colour read off the surface can be carried to it directly. It is hidden
      along with the axes when <strong>Show axes</strong> is cleared.
    </p>
    <p>
      <strong>Viridis</strong>, the default, runs from dark violet through blue and green to
      yellow. It is perceptually even &mdash; a step in level looks the same size anywhere on the
      ramp &mdash; and stays in order when printed in grey. <strong>Jet</strong> is the classic
      analyzer ramp: dark blue through cyan, green and yellow to dark red; its bright cyan and yellow
      bands make some levels stand out more than others. A measurement keeps the palette it was
      saved with. All four palettes are lifted off their own feet, so the bottom of the dB scale is a
      colour with some shape in it rather than a near-black that paints the quiet half of a surface
      in nothing. <strong>Hot</strong> and <strong>Grey</strong> are lifted furthest, their feet
      being a near-black red and a near-black grey; Viridis and Jet are lifted by a seventh, which is enough to
      start the scale on a readable blue and little enough to keep the blue end &mdash; most of the
      picture &mdash; on the chart.
    </p>
    <p>
      Two more differences. <strong>Sonogram</strong> is always drawn flat, because it is a colour
      map and there is no surface to turn &mdash; but its colours are now blended across each cell
      rather than filled flat, so it carries the same smooth gradient the surface does and a
      resonance reads as a ridge instead of a staircase. And <strong>Filled</strong> and <strong>Coloured
      curves</strong> (in the <strong>View</strong> menu and the Display panel) describe how a stack of
      curves is drawn, so they are not shown at all on the 3D surface. Its own counterpart is a pair
      of mesh settings, <strong>Frequency mesh</strong> and <strong>Time mesh</strong> on the legend
      row's <strong>Draw</strong> chips &mdash; <strong>Period mesh</strong> on a burst decay,
      following that surface&rsquo;s own axis.
    </p>
    <p>
      <strong>The two rule different pictures, which is why they are two boxes.</strong> The
      frequency lines run along the frequency axis, one per slice: each is the spectrum at that
      moment, which is the curve a waterfall is read for. The time lines run the other way, one per
      frequency column: each traces how that frequency decays. Both at once is a mesh, and on a
      cumulative spectral decay&rsquo;s twenty-odd thousand cells that is a wash rather than a mesh
      &mdash; which is why a new measurement starts with the frequency lines alone, and why ruling
      one direction is usually the most readable of the three. On a coarser analysis, or magnified
      into a corner of one, the lines are what show the shape.
    </p>
    <p>
      Each names the quantity its lines run along, not one of the chart&rsquo;s axes, so the boxes
      keep their meaning in the by-period projection, which swaps the two floor axes over. The lines
      are white in either theme and on a light export: they are drawn on the palette rather than on
      the page, so they do not follow it the way a tick label does. Like every other setting here,
      both are stored with the measurement.
    </p>
    <p>
      <strong>A decay surface cannot be overlaid.</strong> Curves can share a chart and a colour map
      cannot, so checking history items on these two views stacks a chart each instead: the
      measured run first, then one per checked item, each under its own name. At most four, since
      the history list plots three at a time. Unchecking removes that chart again. Every other view
      on this screen draws its runs as curves on one chart, as before.
    </p>
    <p>
      <strong>Points per period</strong> is how finely the burst decay is sampled in time, and so how
      many curves the waterfall has to draw — the slice count is the maximum depth times this, plus
      one. Three is the default, which over thirty periods is ninety-one curves: three is enough to
      follow a decay, and more is mostly more curves. Raise it where a ring dies away inside a period
      or two and you want that shape resolved. At any ordinary chart size every curve is drawn
      whatever the setting — what separates adjacent ones is the level between them, not the depth
      offset, so even the densest stack stays legible.
    </p>
    <p>
      Where a slice's curve begins part-way across, the analysis has no answer for the frequencies to
      its left: a cumulative spectral decay cannot resolve below what its transform length allows,
      and a burst decay runs out of record at the low end first, sooner the deeper the slice. The
      staircase that leaves along the left of the surface is that limit receding, not a measurement.
    </p>
    <p>
      The two views do not resolve frequency the same way, which is worth knowing before comparing
      them. A burst decay runs <em>its own</em> wavelet at every frequency the chart draws, so it has
      a measurement per column however wide the band is. A cumulative spectral decay has one
      transform per slice, and its bins are the sample rate over the
      <strong>FFT length</strong> — 188 Hz at 1024 samples and 192 kHz, which the caption under that
      control states. Over a 20 Hz – 1 kHz band that is five bins, so below a few hundred hertz the
      curve is a straight line drawn between measured points rather than detail. Lengthening the
      transform is the only thing that buys resolution there, and it costs time: the window has to
      fit inside the gated impulse response.
    </p>
    <p>
      <strong>Range</strong> is how far below 0 dB the chart reaches — 30 dB is a good place to
      start. <strong>Coloured curves</strong> colours each curve by level; off draws them in one
      colour, which reads the shape rather than the level. The <strong>From</strong> and
      <strong>To</strong> frequencies are shared with the Harmonics view.
    </p>
    <p>
      Neither view uses the display gate. A gate tapers the impulse response to nothing over a few
      milliseconds, and a decay analysis run on that would measure the window — decaying on schedule,
      at every frequency at once, however good or bad the DUT is.
    </p>

    <h2>Settings that behave as they do elsewhere</h2>
    <p>
      The drive level, the frequency span, the chirp start and the averaging work exactly as on the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a> screen, and
      that page describes them. One thing behaves differently here: the resolution setting also sets
      the sweep's length, and a longer sweep pushes the distortion packets further apart — which is
      what allows a wider gate.
    </p>
  </div>
</template>
