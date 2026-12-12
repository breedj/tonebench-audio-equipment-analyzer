<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Impedance</h1>

    <p>
      Measures how much a thing resists an alternating current, and how much it shifts the phase
      while doing it — across the whole audio band, in ohms. A loudspeaker's resonance, a
      crossover's behaviour, an output transformer's leakage inductance and an amplifier's input
      impedance are all this measurement.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-impedance')">
        the fixture wiring diagram
      </button>
    </p>

    <h2>The screen</h2>
    <p>
      The icon rail on the left opens the settings. Under <strong>Setup</strong>:
      <strong>Stimulus</strong> (the measurement settings), <strong>Fixture</strong>,
      <strong>Calibrate</strong> and <strong>Advanced</strong>, the sections this page describes in
      that order. Under <strong>View</strong>: <strong>Range</strong> — the frequency, impedance and
      phase windows, the frequency window first because both chart views have it — and
      <strong>Display</strong>. Each opens over the chart and closes with Esc or a click elsewhere,
      or can be pinned beside the chart with its pin. <strong>Run</strong>, <strong>Single</strong>
      and <strong>Stop</strong> (<strong>Run sweep</strong> and <strong>Stop</strong> on a stepped
      sine) are in the bar above the chart, right after the measurement's name. The chart card opens
      with three rows: a status line with the run's progress; a toolbar with the curve's
      <strong>Min |Z|</strong>, <strong>Median</strong> and <strong>Peak |Z|</strong> (the same
      figures as Readings), the <strong>|Z| + phase</strong> / <strong>Complex plane</strong> switch,
      <strong>Autofit</strong>, <strong>Set axis</strong>, the zoom buttons and a
      <strong>View</strong> menu (the |Z| scale, the short calibration, line style and
      <strong>Autofit each measurement</strong>); and a row of chips that show or hide
      <strong>Phase</strong>, <strong>Coherence</strong>, <strong>Short cal.</strong> and each stored
      result on the chart. <strong>Set axis</strong> opens on the window on screen, so zoom with a
      drag and press it to keep the zoom: the frequencies are rounded outward to the Range panel's
      steps and the ohms kept to three figures. On the <strong>Complex plane</strong> you can drag a
      box to zoom as well (Back and Reset as on |Z|, a double-click to reset), and Set axis there
      takes <strong>Resistance R</strong> from/to and <strong>Reactance X</strong> top/bottom beside
      the frequency window. One ohm is drawn the same length on both axes, so a circle stays a
      circle: the window you type is always in view, widened on one axis to fill the plot. The
      frequency window says which stretch of the curve is drawn; changing it lets go of the zoom,
      and so does Autofit. Under the chart is the results drawer:
      <strong>Readings</strong> first, then <strong>Readouts</strong>, <strong>Annotations</strong>,
      <strong>Notes</strong> and <strong>History</strong>, one tab at a time, each as tall as what it
      holds.
    </p>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles (see that page) with this
      screen's own figures: the minimum, median and peak |Z| the chart card shows, the curve at a
      frequency — |Z|, phase, series R and X, the equivalent L or C and the coherence — and the
      component fit the Readings tab makes (fs, Re, Zmax and the three Qs of a loudspeaker; C, ESR,
      L, DCR, SRF and Q of a capacitor or an inductor). The "@ cursor" tiles read the frequency under
      the pointer while it is over the chart, and the Readings tab's <strong>At frequency</strong>
      otherwise; a component tile reads n/a, naming the part it needs, until <strong>Device under
      test</strong> on the Readings tab is set to it. The tab opens on Min |Z|, Peak |Z|, |Z| at the
      cursor and the phase there.
    </p>

    <h2>The fixture</h2>
    <p>
      Impedance is not something the analyzer can read directly: it measures voltages. So a known
      <strong>reference resistor</strong> is put in series between the generator and the device
      under test, and the two together form a voltage divider. One input channel measures the
      generator side of the resistor, the other measures the junction where the resistor meets the
      DUT. From the ratio of those two voltages the impedance falls out as
      <code>Z = R · H / (1 − H)</code>.
    </p>

    <p>
      Wire it as: <strong>SOURCE</strong> and one input to the top of the resistor, the other input
      to the bottom of it, and the DUT from there to ground. Tell the app which channel is on the
      generator side with <strong>Reference channel</strong>, and enter the resistor's actual
      measured value — the answer is directly proportional to it, so a 5% resistor is a 5% error.
    </p>

    <h3>Choosing the resistor</h3>
    <p>
      Both input channels share one input range on this hardware, so whatever the divider throws
      away is signal-to-noise the DUT channel does not get. A 100 Ω reference measuring an 8 Ω
      loudspeaker puts the measured node 22.6 dB below the drive; that is perfectly workable, but
      27 Ω would be better. The rule of thumb is to pick a reference near the impedance you expect.
      The panel shows what an 8 Ω load would sit at for whatever value you enter.
    </p>
    <p>
      For a valve amplifier's grid input, which is hundreds of kilohms, use a reference in the same
      range — and see <em>Analyzer input impedance</em> below.
    </p>

    <h2>Stimulus</h2>
    <p>
      <strong>Chirp sweep</strong> plays one exponential sweep that excites the whole band at once,
      and a measurement takes seconds. It is the right choice for almost everything.
    </p>
    <p>
      <strong>Stepped sine</strong> plays one tone at a time and measures each on its own. It takes
      minutes instead of seconds, and it buys one thing: level. A chirp spreads its energy over
      thousands of frequency bins, so any single bin sits far below the sweep's own amplitude. A tone
      puts the whole drive on the one frequency being read. That matters wherever the two channels
      get close together and their difference gets small — a high-impedance DUT such as a valve grid
      input, the bottom of the band, and a shorted fixture. It is also a second opinion: chirp and
      stepped sine disagreeing on the same DUT is the tell that something in the calibration chain
      is wrong.
    </p>
    <p>
      A stepped sweep is measured <strong>once</strong>. The RUN button is replaced by a single
      <strong>Run sweep</strong>, because repeating a run that is minutes long until you press Stop
      is not useful.
    </p>
    <p>
      <strong>Pink noise</strong> is a periodic multisine — ARTA's "PN Pink". One component sits on
      every analysis bin, its magnitude flat below the <em>Pink noise cut-off</em> and falling at
      &minus;3 dB per octave above it, and the whole sequence repeats exactly once per record. That
      last part is the point: every bin is excited by the same deterministic amplitude every time,
      where a continuous random noise's bins vary record to record and one in ten lands 9 dB down by
      luck. Raise the cut-off to stop the bottom of the band eating the generator's headroom — LIMP
      suggests putting it near the impedance maximum, 20 to 100 Hz for a loudspeaker. It is still
      noise: the distribution is close to normal, and its phases are optimised to bring the crest
      factor down to 8.5 dB &mdash; which is what ARTA does too, and is worth about 4 dB of drive at
      the same peak.</p>
    <p>
      Pink rather than white because the divider this measurement inverts is noise-limited at the
      bottom of the band, which is exactly where a white stimulus puts the least energy per octave.
      The stimulus is DC-blocked below 2 Hz: a 1/f filter integrates its input, and the offset that
      produces is both wasted drive and DC through the DUT &mdash; which for a driver means a voice
      coil sitting off centre.
    </p>
    <p>
      Its settings are a start and end frequency, how many points per octave, and
      <em>adaptive resolution</em>, which sizes each point's record for its own frequency rather than
      for the bottom of the band — that is most of what keeps the top of a sweep quick. The panel
      shows the point count and an estimate of how long the run will take before you start it. Every
      point is a measurement rather than a bin, so there is no smoothing to apply and the chart draws
      the points as they are.
    </p>
    <p>
      That estimate counts the record thrown away after each tone change and one whole record per
      average — every average sits behind its own flush, which is what makes the coherence mean
      anything — plus the range probe. A chirp or noise run's estimate counts the capture delay, the
      range probe, the thrown-away record and the averages. Either way, once a run is under way the
      status bar adds how long is left, measured from the points or records as they land; a
      continuous run has no end and shows none.
    </p>
    <p>
      Coherence means something here that it does not on a stepped Bode plot: each point takes
      <em>Averages</em> independent records and reports how much of the measured channel the stimulus
      actually explains. With one average there is nothing to compare and it reads 1. With two or
      more, a coherence that sags is the honest signal that a reading is noise — which is exactly
      what a shorted fixture's bottom end looks like when the drive is too low.
    </p>

    <h3>How accurate each one is</h3>
    <p>
      Measured against the simulator's <em>resistive</em> fixture — a flat 8.000&nbsp;Ω load on a
      100&nbsp;Ω reference, with no reactance at all, so the right answer is 8.000&nbsp;Ω at every
      frequency — with noise, hum and harmonics switched off. With nothing noisy in the path what is
      left is the <em>method's</em> own error, so these figures separate the deconvolution and the
      divider inversion from the analyzer's noise floor. The error is on |Z| over 30&nbsp;Hz –
      15&nbsp;kHz, as a percentage of 8&nbsp;Ω.
    </p>
    <table class="manual-table">
      <thead>
        <tr><th>Stimulus</th><th>Smoothing</th><th>Mean error</th><th>Worst</th></tr>
      </thead>
      <tbody>
        <tr><td>Stepped sine</td><td>—</td><td>0.000 %</td><td>0.000 %</td></tr>
        <tr><td>Pink noise</td><td>1/3 or 1/12 octave</td><td>0.000 %</td><td>0.000 %</td></tr>
        <tr><td>Chirp</td><td>1/3, 1/12 or 1/48 octave</td><td>0.018 %</td><td>0.107 %</td></tr>
      </tbody>
    </table>
    <p>
      So on a fixture this measurement can actually be checked against, <strong>all three agree to
      about a tenth of a percent</strong> and the choice between them is not an accuracy question.
      Note that <strong>the smoothing setting changes nothing here</strong>, which is worth
      understanding rather than assuming: a band of a flat curve is that curve, whatever average is
      taken over it. It only costs accuracy where the impedance is <em>steep</em> — a driver's
      resonance, or the coil in an amplifier's output impedance, which is the case the
      <button type="button" class="manual-link" @click="showPage('output-impedance')">output
      impedance</button> page measures.
    </p>
    <p>
      <strong>On a resonance it costs a great deal, and that is worth knowing before reading
      Thiele-Small figures off a broadband run.</strong> The smoothing band is a fixed fraction of
      an octave, so against a peak only a fraction of an octave wide it averages the peak away.
      Computed against the simulator's loudspeaker — a 45&nbsp;Hz resonance peaking at 60&nbsp;&Omega;
      with a Q of 2.5 — the peak reads <strong>0.7&nbsp;% low at 1/12 octave and 8&nbsp;% low at
      1/3 octave</strong>; on a ported box, whose two peaks are sharper, <strong>1.6&nbsp;% and
      15&nbsp;%</strong>. An impedance <em>minimum</em> is barely touched either way, and a flat
      curve not at all — it is the sharp peak that suffers, which is exactly the feature every
      driver parameter is derived from.
    </p>
    <p>
      The 1/3-octave default was chosen for a sub-ohm fixture, where too little signal per bin is
      the whole problem. <strong>For a driver, set it to None</strong> if you are reading
      Thiele-Small figures (see the added-mass method below), and to 1/12 or 1/48 octave if you only
      want a readable curve — or measure it with the stepped sine, which smooths nothing at all.
    </p>
    <p class="manual-note">
      These are the method's figures, not a bench's. On real hardware a chirp or pink-noise run is
      limited by how much signal lands in each bin, which is why the stepped sine still reads better
      on a sub-ohm DUT, at the bottom of the band, and on a shorted standard.
    </p>

    <h2>Calibration</h2>
    <p>
      Two standards, measured in this order, and both stored with the measurement so they survive a
      restart.
    </p>
    <p>
      The <strong>calibration stimulus</strong> is chosen separately from the measurement's, and the
      chirp is normally the right answer for it whichever way the DUT is measured. A standard is
      stored as a curve in <em>frequency</em>, and a fixture is a linear passive network, so what it
      presents does not depend on how it was excited — a chirp-captured open corrects a stepped-sine
      measurement unchanged, and does it in seconds rather than minutes.
    </p>
    <p>
      A chirp or noise calibration always runs at the <strong>widest span</strong>, whatever
      <em>Frequency span</em> is set to for the measurement, so one capture of a fixture serves every
      span it is later measured at — the standards come out covering roughly 12 Hz to 91 kHz. That is
      worth knowing because it is the one setting the calibration ignores: outside the band a
      standard was captured over its curve is held flat rather than measured, and a standard captured
      at a 24 kHz span would silently stop correcting anything above 22.8 kHz. A
      <strong>stepped</strong> calibration walks its own grid instead, so there it is <em>Sweep
      from</em> and <em>To</em> that decide the band.
    </p>
    <p>
      A standard on the chart is not a result: <strong>Save</strong> is greyed while only a standard
      is on screen, and a calibration is kept with the measurement instead. Measure the DUT, then
      save that.
    </p>

    <h3>Open</h3>
    <p>
      With <strong>nothing</strong> on the DUT terminals, both channels see the same voltage, so the
      ratio should be exactly 1. Whatever it is instead is the gain and phase difference between the
      analyzer's two input channels, and it is divided out of every later measurement. This is what
      makes the phase trace believable: a mismatch of 0.3 dB and 4° — well inside what two ADC
      channels can differ by — turns an 8.000 Ω resistor into 8.303 Ω at 4.3°, a reactance that is
      not there at all. It takes one run of a few seconds. Do it.
    </p>

    <h3>Calibration drive level</h3>
    <p>
      Calibration runs drive harder than measurements, and have their own level for that reason. A
      shorted fixture is the hardest thing this measurement ever has to see: the measured channel
      sits about 60 dB below the reference one, and the QA403 has a single input range shared by both
      channels which is set from the loud one. The drive is the only lever left.
    </p>
    <p>
      Measured on a real 100 &Omega; fixture with croc-clip leads: at &minus;20 dBV the short read
      <strong>0.21 &Omega; at &minus;22&deg;</strong> with coherence 0.80, and the phase wandered
      &plusmn;20&deg; across the bottom of the band &mdash; noise sitting on top of a small signal. The
      same leads at <strong>0 dBV</strong> read a flat <strong>0.127 &Omega; at +0.8&deg;</strong> with
      coherence 0.998. Above 5 kHz the two runs agreed to within a percent, because the leads' own
      inductance had already lifted the signal clear of the noise there.
    </p>
    <p>
      Raising it costs nothing in accuracy. The open and short are properties of the <em>fixture</em>,
      which is linear and passive, so the standard it presents does not depend on the level you
      measure it at &mdash; while a driver may well want measuring gently. That is exactly why the two
      levels are separate. If a captured short looks noisy at the bottom of the band, raise this.
    </p>

    <h3>Short</h3>
    <p>
      With the DUT terminals <strong>shorted</strong>, what is left is the resistance and inductance
      of the leads and connectors, in series with everything you go on to measure. Capture it and set
      <strong>Subtract for the leads</strong> to <em>Measured short</em>, or type a known value in
      under <em>Fixed value</em> instead. On a 4 Ω driver a tenth of an ohm of lead is a 2.5% error,
      so it is worth one more run — which is why a new measurement starts on <em>Measured short</em>
      whenever the global calibration holds one, and on <em>Nothing</em> when it does not.
    </p>

    <h3>A break in the audio stream</h3>
    <p>
      Every point or record is checked for audio lost while it was being captured — a dropped transfer the
      analyzer could not recover, which splices the record and leaves every figure plausible. One
      that broke is measured again, once, which costs nothing when nothing breaks. If the retake
      breaks too it is kept, and the amber line under the chart names it, so a curve with a point
      somebody should not lean on says which one.
      The short captures made before the run to choose the input range — and the generator
      level, where the run solves one — are checked the same way, a spliced one being a wrong
      level rather than a noisy one.
    </p>

    <h3>A stepped tone that is not there</h3>
    <p>
      A stepped point also checks that its tone came back on the reference side of the fixture —
      the input that carries the generator's tone whatever the fixture holds, open, short or DUT. Its
      bin has to stand 10 dB clear of the bins beside it; with nothing there the analyzer's output is
      not reaching the fixture at all. A point with no tone is measured once more and named on the
      amber line, and once three points have had none, and they outnumber the points that had one,
      the run stops and says so. Not simply "the first three": an unplugged input still carries hum,
      and the default grid's first point, 100 Hz, is a mains harmonic.
    </p>

    <h3>The amber line under the chart</h3>
    <p>
      Anything the run needs you to know before believing it is one amber line under the chart —
      a start frequency raised to the analyzer's own floor, a record that broke on its retake, a standard that reads as the other one, a stepped point with no tone, or a stepped point where the input reached its range's full scale, which names the frequencies.
      It appears while the run is still going, not only after STOP, and it belongs to that run: a new
      run clears it. <strong>Saving keeps it.</strong> A stored result carries its run's line, the
      CSV writes it as a <code># warning:</code> line at the top, and a report prints it as a
      <em>Run warning</em> callout between the settings and the readings, so a curve measured with a
      caveat does not print or export as a clean one.
    </p>

    <h2>Reading the result</h2>
    <p>
      <strong>|Z| and phase</strong> is the usual view: impedance in ohms against frequency, with
      phase in degrees on the right. A passive one-port stays between −90° and +90°; positive is
      inductive, negative capacitive.
    </p>
    <p>
      The <strong>phase axis occupies the top half of the plot</strong>, starting at the top and
      ending half way down, while |Z| keeps the full height underneath it — so the two curves sit in
      their own halves rather than crossing and being read for one another. Its window starts at
      <strong>+90° and −90°</strong>, which is the whole of what a passive one-port can produce:
      a curve that leaves it is a fixture or a calibration that is wrong, and the axis showing it is
      how you see that. Both ends are yours to change under <strong>Phase axis</strong>, and Autofit
      narrows them to whatever was measured. The only rule is that Bottom stays below Top, so a
      window inside one quadrant is yours to set — which is where a capacitor (near −90°) or a
      coil (near +90°) spends its whole curve.
    </p>
    <p>
      The ohms axis has a <strong>Scale</strong> selector under <strong>Impedance axis</strong>.
      <strong>Linear</strong>, the default, is how an impedance curve is usually drawn: a flat load
      reads as a flat line and a driver's rest impedance and resonance peak are one picture against
      zero. <strong>Logarithmic</strong> is the one scale that fits a fixture's milliohms and a
      60 Ω peak in a single window, and is the one to pick when the short calibration trace is
      showing. The choice is saved with the measurement.
    </p>
    <p>
      <strong>Complex plane</strong> plots the same data as resistance across against reactance up —
      the Nyquist locus. A driver's resonance is a circle there, and the axes are drawn to true equal
      aspect so a circle looks like one. This is the audio-standard view of a complex impedance;
      there is deliberately no Smith chart, which plots reflection coefficient against a
      transmission line that does not exist at these frequencies. Note that this is <em>not</em> the
      response screens'
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>:
      that one plots a dimensionless gain against the critical point −1, this one plots an impedance
      in ohms, where −1 means nothing and the origin is a short circuit.
    </p>
    <p>
      <strong>Readings</strong>, the first tab of the drawer under the chart, is where every number this screen produces is read.
      It is one table with a row for <em>every</em> curve on screen &mdash; the current measurement
      first when there is one, then each stored result drawn from History &mdash; each row led by
      a swatch and a small <strong>|Z| vs f</strong> sparkline in the colour and dash that curve wears
      on the chart. The sparklines share one pair of axes, so two rows compare by height; the blue dot
      is the minimum, the red one the peak, and the dashed line the equivalent-circuit frequency.
    </p>
    <p>
      The columns come in two groups. <strong>Over the sweep</strong> holds the minimum |Z| and where
      it is, the median and the peak and where it is. A frequency tagged <strong>edge</strong> is the
      first or last point of the sweep: the curve was still going there, so it is where the sweep
      stopped rather than a resonance or a dip. <strong>Equivalent circuit at</strong> the chosen
      frequency holds |Z|, phase, the series R and X, the inductance or capacitance that X makes
      there, and the coherence at that point as a badge &mdash; a check from 0.99, amber below it and
      red below 0.9. Every value carries its own unit, in small grey type beside it, so a milliohm
      figure can sit above a kilohm one without either losing its digits. A row whose every reading
      equals an earlier row's is dimmed and names that row (<strong>= run 1</strong>) &mdash; usually
      the same capture saved twice.
    </p>
    <p>
      With a <strong>Device under test</strong> chosen, a framed <strong>model</strong> table follows,
      tinted in that component's colour and headed by its equivalent circuit: L and its DCR for an
      inductor, C with its ESR and ESL for a capacitor, Re in series with the motional resonance for
      a loudspeaker. One row per curve again, with the fitted values beside a bar showing the band
      each was fitted over &mdash; for a loudspeaker, the f₁&ndash;f₂ skirts &mdash; on one axis
      shared by every row, and the self-resonance (or fs) as an amber tick on it. A self-resonance
      the sweep never reached reads <em>none in band</em>, and anything a fit withheld, and why, is
      said in the amber strip at the foot of the frame.
    </p>
    <p>
      The equivalent circuit is the one worth explaining: it turns a frequency into components, the
      series resistance and reactance and the inductance or capacitance that reactance corresponds
      to there. "8.5 &Omega; at 45&deg;" is a measurement; "6 &Omega; in series with 1 mH" is
      something you can reason about. Every row is read at the one frequency in the
      <strong>Equivalent circuit at</strong> box, and the chips beside it set it to 100 Hz, 1 kHz or
      10 kHz, or &mdash; <strong>Min |Z|</strong> &mdash; to where the first row's |Z| is lowest.
    </p>
    <p>
      Nothing extra is stored for the history rows. The peak, the fit and the equivalent circuit are
      all functions of a curve, and a saved result keeps its curve, so a history item is read through
      exactly the arithmetic the live measurement is &mdash; which is why an older result can be
      compared against today's without having been measured any differently. Column headers that
      are symbols rather than words &mdash; ESR, DCR, Q<sub>ms</sub> &mdash; say what they mean when
      hovered.
    </p>
    <p>
      <strong>Short calibration</strong> in the Display panel draws the stored short standard as the
      impedance it represents, on the same ohms axis as the DUT. That is the quickest way to see
      whether a measurement is trustworthy at a given frequency: the short is the <em>floor</em>
      every reading sits on top of, and a DUT curve that comes down to meet it is a DUT this fixture
      cannot measure there &mdash; which is what choosing a smaller reference resistor fixes. It is
      off unless you turn it on. There is no equivalent for the open standard: an open circuit
      inverts to an enormous impedance, so it can only ever sit far above the top of a useful ohms
      window, and coherence is the better warning at the high-impedance end.
    </p>
    <p>
      With <strong>Phase</strong> ticked as well, the short standard's own phase is drawn on the
      degrees axis beside it, in the same orange and the phase curve's dash. It is worth a look: a
      test lead is a small resistance in series with a little inductance, so its angle is nothing at
      the bottom of the band and climbs steeply once the reactance overtakes the resistance &mdash;
      on the leads this fixture was characterised with (0.117 &Omega; + 0.58 &micro;H) it passes 1.8&deg;
      at 1 kHz, 17&deg; at 10 kHz and 32&deg; at 20 kHz. That is the error sitting underneath every
      reading at the top of the band, and a magnitude trace alone does not show it. Both Autofit
      buttons take these curves into account whenever they are on screen.
    </p>
    <p>
      <strong>Coherence</strong> is the trust metric, as on the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a>. It falls
      wherever the divider output has got too small to measure properly — usually because the
      reference resistor is far from the impedance at that frequency.
    </p>

    <p>
      The row above the chart is its <strong>legend</strong>: every curve currently drawn, with the
      colour, thickness and dash pattern it is drawn in. Hover the plot and the same row gains each
      curve's value at that frequency. The dash pattern is what matters when history overlays are
      showing &mdash; they share the live curve's colour on purpose, so that the measurement you are
      making stays the one you read first, and the pattern is what tells them apart. A ticked history
      entry brings both of its curves: its |Z| in the impedance colour and, while <strong>Phase</strong>
      is on, its phase in the phase colour, both in that entry's own dash pattern.
    </p>

    <h2>Device under test</h2>
    <p>
      The <strong>Device under test</strong> selector, at the top of the Readings panel, decides
      which device model it fits; the glyph beside it shows the kind chosen. It defaults to
      <strong>None</strong>, which shows only what is true of any impedance —
      peak, minimum, median. <strong>Minimum |Z|</strong> is worth a look on its own: it is the
      worst-case load, where the DUT asks the most current of whatever is driving it, and a nominal
      8 Ω driver routinely dips below 6.
    </p>
    <p>
      It asks rather than guesses because nothing in the curve can answer it. A choke's
      self-resonance and a driver's motional resonance are the same shape — a peak in |Z| with the
      phase swinging through zero — and only you know which is on the terminals.
    </p>

    <h3>Loudspeaker</h3>
    <p>
      The model the card draws is the classic one: the voice coil's resistance <strong>Re</strong>
      and inductance <strong>Le</strong> in series with a <em>motional</em> part. The motional part
      is the cone, seen from the terminals: as the cone moves, the coil generates a back-EMF, so the
      cone's mass, its suspension and its losses show up electrically as a parallel resonant circuit
      — the mass as a capacitance (Mms/Bl²), the suspension as an inductance (Cms·Bl²) and the
      mechanical losses as a resistance (Bl²/Rms). That resonance is the peak in the bass, and every
      figure below is read off it. Le is drawn but not reported: it is the rise towards the treble,
      and a driver's coil is not a clean inductance there.
    </p>
    <table class="manual-table manual-wrap">
      <thead>
        <tr><th>Figure</th><th>What it is</th><th>How it is read here</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>fs</td>
          <td>
            The free-air resonance: the frequency at which the moving mass and the stiffness of the
            suspension balance, so the cone moves most freely and its back-EMF is largest. Typically
            20–60&nbsp;Hz for a woofer.
          </td>
          <td>The peak of |Z|, interpolated between points (see below).</td>
        </tr>
        <tr>
          <td>Zmax</td>
          <td>
            |Z| at fs: Re plus the motional resistance, i.e. how tall the peak is. A tall peak means
            low mechanical losses or a strong motor.
          </td>
          <td>The height of the same interpolated peak.</td>
        </tr>
        <tr>
          <td>Re</td>
          <td>
            The voice coil's DC resistance — why an "8&nbsp;Ω" driver reads about 6&nbsp;Ω on a
            multimeter.
          </td>
          <td>
            The lowest |Z| above fs. A little above a DC ohmmeter's reading, because the coil's
            inductance has started to add by then.
          </td>
        </tr>
        <tr>
          <td>f₁ / f₂</td>
          <td>The two frequencies either side of fs where the peak has fallen to √(Re·Zmax).</td>
          <td>Interpolated between points in log frequency; the bar under the figures draws them.</td>
        </tr>
        <tr>
          <td>Qms</td>
          <td>
            Mechanical Q: how lightly the suspension's own losses damp the resonance. High means
            little loss; 2–10 is ordinary.
          </td>
          <td>fs·√(Zmax/Re) / (f₂ − f₁)</td>
        </tr>
        <tr>
          <td>Qes</td>
          <td>
            Electrical Q: the damping the motor provides — the back-EMF driving current through Re and
            the amplifier. Low means a strong motor; 0.2–1 is ordinary.
          </td>
          <td>Qms / (Zmax/Re − 1)</td>
        </tr>
        <tr>
          <td>Qts</td>
          <td>
            Total Q, the two together, and the figure box design starts from: roughly, a low Qts
            (about 0.2–0.4) suits a ported box, 0.4–0.7 a sealed one.
          </td>
          <td>Qms·Qes / (Qms + Qes)</td>
        </tr>
        <tr>
          <td>Mms</td>
          <td>
            Moving mass: cone, dust cap, coil and former, part of the surround and spider, and the
            air the cone carries with it.
          </td>
          <td>Needs a second run — the added-mass method below.</td>
        </tr>
        <tr>
          <td>Cms</td>
          <td>
            Suspension compliance: how far the surround and spider give per newton of force — the
            reciprocal of their stiffness.
          </td>
          <td>From Mms and fs.</td>
        </tr>
        <tr>
          <td>Vas</td>
          <td>
            The volume of air that is exactly as springy as the suspension. With fs and Qts it decides
            how big a box the driver wants: a box much smaller than Vas is mostly the air doing the
            springing.
          </td>
          <td>From Cms and Sd.</td>
        </tr>
        <tr>
          <td>Bl</td>
          <td>
            Force factor: the magnet's flux density times the length of coil wire in the gap. It is
            the force on the coil per ampere (N/A), and equally the back-EMF per metre per second of
            cone speed.
          </td>
          <td>From Mms, fs, Re and Qes.</td>
        </tr>
        <tr>
          <td>Sd</td>
          <td>The cone's effective radiating area, including about half the surround.</td>
          <td>Measured with a ruler and typed in — see the method below.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>fs and Zmax are read between the measured points</strong>, not off the highest one: a
      parabola is fitted through the top three points, in 1/|Z|² against log frequency, the shape
      a resonance actually has there. On the simulator's driver that puts fs within 0.013&nbsp;% at
      12 points an octave, where the highest point alone can be 3&nbsp;% off, so fs no longer
      depends on how finely the band was sampled. That is why fs can differ by a fraction of a
      step from the frequency of <strong>Peak |Z|</strong> above it, which is the highest point.
    </p>
    <p>
      If the sweep does not reach far enough past resonance to find a skirt, the Qs are shown as
      dashes rather than computed from a clamped width — a Q from a truncated skirt is a lower bound
      dressed up as a measurement. And note <em>smoothing blunts Zmax and widens the skirts</em>, so
      measure with none if these numbers matter. Mms, Cms, Vas and Bl need a second run, which the
      next section describes.
    </p>
    <p>
      <strong>A curve with two peaks gets no Thiele-Small block at all</strong>, only a note naming
      the two peaks and the minimum between them. Two comparable peaks in the bass straddling a
      clear minimum is what a <em>ported (bass-reflex) enclosure</em> looks like from the terminals:
      the box splits the driver's resonance in two and tunes the minimum between them. Neither peak
      is the driver's free-air fs, so every figure read off either one would describe the driver and
      the box together — a measured Jamo 504 gives a Qts of 2.76 that way, which no driver has.
      Take the driver out of the box, or block the port, to measure it. A sealed box and a driver in
      free air both have one peak, and both are read normally.
    </p>

    <h3>Mms, Cms, Vas and Bl: the added-mass method</h3>
    <p>
      One sweep fixes fs, the Qs and Re, but not the moving mass or the suspension's compliance on
      their own: fs is set by the two <em>together</em>, fs&nbsp;=&nbsp;1/(2π√(Mms·Cms)), so a heavy
      cone on a soft suspension and a light cone on a stiff one draw the same curve. Measuring the
      driver a second time with a known mass <strong>m</strong> stuck to its cone changes only the
      mass, and how far fs falls separates the two. Everything else follows from the free-air run.
      The <strong>Added mass</strong> section at the foot of the Readings panel does the arithmetic
      once both runs are on the chart; it appears whenever Device under test is Loudspeaker.
    </p>

    <p><strong>Settings</strong> — the same for both runs:</p>
    <table class="manual-table manual-wrap">
      <thead>
        <tr><th>Control</th><th>Setting</th><th>Why</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Stimulus</td>
          <td>Pink noise, Chirp or Stepped sine</td>
          <td>
            All three work. Pink noise keeps improving with every average; a chirp is the quickest;
            the stepped sine needs no smoothing setting at all but takes minutes.
          </td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td><strong>None</strong></td>
          <td>
            The setting that matters most. Smoothing lowers the peak and widens it, and every figure
            here comes from the peak and its width: 1/3 octave reads Zmax 8&nbsp;% low on the
            simulator's driver.
          </td>
        </tr>
        <tr>
          <td>Resolution</td>
          <td>0.37 (or 0.73)</td>
          <td>
            The finest bins put the most points across the resonance. With fs interpolated, 0.73&nbsp;Hz
            is already accurate; 0.37 also helps the skirts on a sharp, high-Qms driver.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>24 or more</td>
          <td>Stepped sine only. Sweep from 10&nbsp;Hz to at least 1&nbsp;kHz, so the curve comes back down to Re above fs.</td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>4–8</td>
          <td>Without smoothing each bin carries its own noise; averaging is what takes it out.</td>
        </tr>
        <tr>
          <td>Drive level</td>
          <td>The stimulus's default, or lower</td>
          <td>
            Thiele-Small parameters are small-signal figures, and a driver near resonance is
            nonlinear when pushed. On a 100&nbsp;Ω reference the defaults put a few tens of
            milliamps through the coil.
          </td>
        </tr>
        <tr>
          <td>Device under test</td>
          <td>Loudspeaker</td>
          <td>What makes the Readings panel fit a driver and show the Added mass section.</td>
        </tr>
      </tbody>
    </table>

    <p><strong>Steps</strong></p>
    <ol>
      <li>
        Calibrate the fixture (open and short) as for any impedance measurement, and take the driver
        out of its cabinet. Lay it <strong>face up</strong>, so the mass will stay where it is put,
        clear of the bench and of walls by a hand's width or more, and leave it in exactly that
        position for both runs.
      </li>
      <li>
        Play a low tone through it at a moderate level for a few minutes first. A suspension that has
        sat still is stiffer than one that has been moving, and fs drifts while it loosens.
      </li>
      <li>
        <strong>Run 1, free air.</strong> Run, then save the result with a name that says so —
        "free air" is enough.
      </li>
      <li>
        <strong>Weigh the added mass to 0.1&nbsp;g</strong> and stick it to the cone, spread evenly
        around the dust cap and never on the surround. Coins and Blu-Tack, or a ring of plasticine,
        are the usual choice. Aim for a mass that pulls fs down by <strong>25–50&nbsp;%</strong>:
        roughly the cone's own moving mass, 10–20&nbsp;g for a 6.5-inch woofer and 30–60&nbsp;g for
        a 10–12-inch one.
      </li>
      <li>
        <strong>Run 2, with the mass</strong>, straight away and with nothing else changed. Save it
        too, with the mass in its name.
      </li>
      <li>
        Put both on the chart: show the free-air result from History and leave the loaded run as the
        measurement on screen, or tick both. Set <strong>Device under test</strong> to Loudspeaker.
      </li>
      <li>
        In <strong>Added mass</strong>, type the mass in grams and <strong>Sd</strong>, the cone's
        effective area. Sd is π·(D/2)² with D measured from the middle of the surround on one side to
        the middle on the other; type that diameter into the <strong>Ø</strong> box and it fills Sd
        in for you. Sd is only needed for Vas.
      </li>
      <li>
        Check the two runs it picked. By default the curve with the highest fs is the free-air run
        and the one with the lowest fs is the loaded one, which is right whenever exactly those two
        are on the chart; with more, choose them in the two dropdowns. Then read
        <strong>Mms</strong>, <strong>Cms</strong>, <strong>Vas</strong> and <strong>Bl</strong>,
        and read any amber note under them.
      </li>
    </ol>

    <p><strong>What it computes</strong>, with fs, Re and Qes from the free-air run and fs′ from the loaded one:</p>
    <table class="manual-table">
      <thead>
        <tr><th>Figure</th><th>Formula</th><th>Shown in</th></tr>
      </thead>
      <tbody>
        <tr><td>Mms</td><td>m / ((fs/fs′)² − 1)</td><td>g, including the air load on the cone</td></tr>
        <tr><td>Cms</td><td>1 / ((2π·fs)²·Mms)</td><td>mm/N</td></tr>
        <tr><td>Vas</td><td>ρc²·Sd²·Cms</td><td>litres, for dry air at 20&nbsp;°C (ρ&nbsp;=&nbsp;1.204&nbsp;kg/m³, c&nbsp;=&nbsp;343.2&nbsp;m/s)</td></tr>
        <tr><td>Bl</td><td>√(2π·fs·Mms·Re / Qes)</td><td>T·m</td></tr>
      </tbody>
    </table>
    <p>
      <strong>Everything rests on the two values of fs, and a small mass makes that fragile.</strong>
      An error in either fs reaches Mms multiplied by 2k²/(k²&nbsp;−&nbsp;1), where k&nbsp;=&nbsp;fs/fs′:
      4.6 at a 25&nbsp;% drop, 2.7 at 50&nbsp;%, and without limit as the drop shrinks. Below a
      15&nbsp;% drop the section says so and tells you by how much; below 5&nbsp;% it shows no
      figures at all, since every 1&nbsp;% of error in fs is then 20&nbsp;% or more of Mms — and a
      drop of nothing is usually the same run picked twice. With fs interpolated between
      points this is rarely the grid's fault any more; what is left is the driver itself — a
      suspension that drifted between the runs, or a mass that is not rigidly stuck.
    </p>
    <p>
      Two more checks are made for you. If <strong>Re</strong> differs by more than 3&nbsp;%
      between the runs, the coil warmed or something else changed, and the method assumes nothing
      but the mass did. And <strong>Bl</strong> needs the free-air run's Qes, so a sweep that did not
      reach both skirts gives Mms, Cms and Vas but no Bl. Re here is the curve's minimum above fs,
      a little above a DC ohmmeter's reading because of the coil's inductance; it is the figure the Qs
      were read with, and Bl moves with only its square root.
    </p>
    <p class="manual-note">
      The section works from whatever two curves are on the chart, so it stores only the mass and
      Sd with the measurement. A PDF report prints the block with <b>Component values</b> ticked,
      worked out from the runs <i>in the report</i>, so tick both of them in the report dialog: it
      uses the pair chosen in the panel when both are there, and otherwise takes the highest fs as
      free air and the lowest as loaded. It lands in the free-air run's chapter, or at the end of a
      combined one. The sealed-box method, which uses a box of known volume instead of a mass, is not offered.
    </p>

    <h3>Capacitor</h3>
    <p>
      Reports <strong>C</strong>, fitted across every sample that is clearly capacitive and below
      self-resonance — with the band it used, because a fitted value quoted without one is not a
      measurement. Above self-resonance it also reports <strong>SRF</strong>, <strong>ESR</strong>
      and <strong>ESL</strong>.
    </p>
    <p>
      <strong>ESR is only honest at self-resonance</strong>, which is where it is taken from. Away
      from it, ESR is |Z|·cos φ with φ within a hair of −90°: for a 100 nF film capacitor at 1 kHz,
      |Z| is 1.6 kΩ and the ESR might be 20 mΩ, which is cos φ = 1.2 × 10⁻⁵. A tenth of a degree of
      residual channel phase — about the best a two-channel fixture holds after an open calibration —
      invents 2.8 Ω of ESR there, more than a hundred times the real value. The dissipation factor
      <strong>D</strong> is tagged <strong>uncertain</strong> whenever it falls below what the
      fixture can resolve, and you should believe the tag.
    </p>
    <p>
      What this does measure well: <strong>capacitance itself</strong>, which is the dominant term;
      and ESR when it is <em>already large</em>, which is the useful case — deciding whether an old
      electrolytic has gone high-ESR. Note also that the leads are the floor for small impedances: a
      typical lead set is over 100 mΩ, so measuring a 50 mΩ ESR means the short calibration is doing
      all the work.
    </p>

    <h3>Inductor</h3>
    <p>
      Reports <strong>L</strong> and its band, <strong>DCR</strong> (the real part where |Z| is
      lowest), <strong>SRF</strong>, the impedance at self-resonance — a <em>peak</em> for an
      inductor, where the winding's own capacitance parallels it — and <strong>Q</strong>. DCR is
      tagged <strong>uncertain</strong> when the sweep never gets down to where the resistance dominates, since
      the real part of a large reactance is where any residual phase lands.
    </p>
    <p>
      For an output transformer the two readings worth taking are the primary inductance with the
      secondary open, and the leakage inductance with the secondary shorted — both are just L at a
      chosen band, measured twice.
    </p>
    <p>
      Whatever the part, pick a reference resistor near the impedance you expect. A reactive part's
      |Z| sweeps over decades, so one resistor covers about one or two: measure a band around the
      frequency you care about rather than the whole span at once.
    </p>

    <h2>Fitting the axes</h2>
    <p>
      <strong>Autofit</strong> on the chart's toolbar is the chart's only one — it sets the
      frequency window to the measured band and then the ohms and phase windows from everything the
      chart is currently drawing, rounded outward to a readable 1/2/5 step and taken only over the
      frequencies in view. On the linear scale the bottom is always zero — fitting it to the data's
      own minimum would stretch a resistor's milliohms of noise to full height — while the
      logarithmic scale fits both ends. That includes the <strong>short calibration</strong> trace whenever it is
      ticked, so switching it on and pressing Autofit brings both it and the DUT into one window —
      expect a much taller window than the DUT alone would give, since a short is a fraction of an
      ohm. Untick it and fit again for a window around the DUT by itself. The phase axis is fitted
      by the same press, from the measured curve.
    </p>
    <p>
      <strong>Autofit each measurement</strong> does the same automatically at the end of a run
      rather than during it, since refitting mid-average makes the trace crawl. It fits once early
      as well, so a live sweep is not measured against a window left over from another DUT; that
      first fit leaves the frequency axis alone, because two points of a stepped sweep are not the
      band it is about to draw.
    </p>

    <h2>Zooming and the frequency axis</h2>
    <p>
      <strong>From</strong> and <strong>To</strong> under Frequency axis in the Display panel set the
      band the chart shows, and the chart follows them immediately — they are the window, not a
      starting suggestion. Drag a box across the plot to zoom both axes instead; while you are zoomed
      a <strong>Reset zoom</strong> button appears in the chart header, and that button, a
      double-click on the plot, or simply changing either box all return you to the window the
      Display panel names.
    </p>

    <h2>Drive level</h2>
    <p>
      The generator level is given directly rather than solved for; there is no "output voltage"
      mode, because a one-port has no output to aim a level at. Keep it gentle for a driver: a voice
      coil heats up, and a hot one has a higher resistance.
    </p>
    <p>
      <strong>Each stimulus remembers its own level</strong>, alongside its own
      <em>Averages</em> and <em>Smoothing</em>: turn the stimulus dropdown and the
      <em>Drive level</em> box shows what that stimulus was last set to, not what the previous one
      was. New measurements start at <strong>6 dBV</strong> for the chirp and for pink noise and
      <strong>−20 dBV</strong> for the stepped sine, and that gap is measured rather than a
      preference. A stepped sine puts all of its energy on one bin at a time, so it reads cleanly
      about 30 dB quieter than a broadband stimulus: on a sub-ohm fixture over a 100 &Omega;
      reference, the worst percent of in-band coherence read <strong>0.95 at −20 dBV</strong>
      stepped, against 0.02 for a chirp at −30, 0.56 at −10, 0.94 at 0 and 0.98 at 6 dBV —
      with pink noise within a few hundredths of the chirp at every level.
    </p>
    <p>
      Two limits are worth knowing, in both directions. Too <em>little</em> drive costs coherence
      and adds scatter — and it used to read <strong>high</strong> as well: the same fixture
      measured 1.07 &Omega; at −30 dBV against a settled 1.02 from −20 dBV upward. <strong>That
      part was this app's own arithmetic rather than the fixture.</strong> The broadband curve was
      averaged over the smoothing band as a <em>magnitude</em>, after the divider had been inverted,
      and a magnitude keeps the distance noise moved a bin in any direction — so every bin was
      pushed up, and averaging more of them could not take it back out. It is averaged as a vector
      now, with the magnitude taken last, which on the simulator's shorted-leads fixture
      (0.12 &Omega; + 0.6 µH on 100 &Omega;, its noise and hum on) takes the band median at
      −30 dBV from <strong>+2.1 % to −0.1 %</strong> and the share of columns reading high from
      73 % to 53 % — 50 % being none at all. Drive it properly even so: what is left at low drive
      is real scatter, and the coherence figures above are unchanged. And pink noise still
      cannot be driven quite as
      hard as a chirp: its crest factor is 8.5 dB against the chirp's 3 dB, so it clips the generator
      about 5 dB lower — above roughly <strong>12.5 dBV</strong> at the default span, where a chirp
      is clean all the way to the 18 dBV maximum. (It was 8.5 dBV until the phases were optimised.)
      What makes that worth watching is that a clipped stimulus leaves no mark on the measurement:
      driven into the rail the <em>coherence still reads 0.996</em>, so nothing but the status bar's
      <strong>generator clipped</strong> badge says anything is wrong. The 6 dBV default now sits
      6 dB clear of it. A loudspeaker is the case for turning all
      of this down: use the stepped sine, and remember that Thiele-Small parameters are
      small-signal figures.
    </p>

    <h2>Against the simulator</h2>
    <p>
      <code>--simulate</code> offers six impedance fixtures, all through a <strong>100 Ω</strong>
      reference, in the <strong>Impedance fixtures</strong> group of the status bar's DUT list:
      a flat 8 Ω resistor, a 6 Ω + 1 mH series pair, a 47 µF capacitor with 0.3 Ω of ESR, a
      loudspeaker with a 45 Hz resonance peaking at 60 Ω, and the two calibration standards — a
      <strong>short</strong> (0.12 Ω and 0.6 µH, what a real lead set measured on the bench) and an
      <strong>open</strong> (100 pF of stray capacitance). Enter <strong>100</strong> as the
      reference resistor; a different value scales every reading by the ratio.
    </p>
    <p>
      The full calibration flow can be walked through: select <em>Fixture: open</em> and run the
      open calibration, <em>Fixture: short</em> and run the short calibration, then pick a load and
      measure with <strong>Subtract for the leads</strong> set to <em>Measured short</em>. Note that
      the simulator's loads have no leads of their own, so a short calibration applied to the 8 Ω
      fixture subtracts leads that are not there and reads 7.88 Ω — the arithmetic is right, the
      fixture is idealised. A straight wire
      also works as the open standard; the explicit open exists because a straight wire's ratio is
      exactly one, and inverting exactly one is a division by zero on a noise-free measurement.
    </p>
    <p>
      The fixtures are wired the way a bench fixture is: the <strong>left</strong> input taps the
      generator side of the reference resistor and the <strong>right</strong> input the junction with
      the load, so the default reference channel, <strong>Left</strong>, is correct for them. (The
      simulator's <em>DUT</em> models sit on the left input instead, with the generator on the right
      as the reference — that is the wiring the response and impulse screens assume.)
    </p>
    <p>
      Get the reference channel wrong and the numbers say so: the "DUT" input is then the louder
      one, the divider inverts to a <em>negative</em> impedance, and the chart shows a flat line at
      the wrong value with the phase pinned at ±180° — the 8 Ω fixture reads 108 Ω that way. A
      passive load cannot do that, so the run finishes with an amber <strong>warning</strong> under
      the status line naming the other channel.
    </p>
    <p>
      A <strong>calibration standard is self-identifying</strong> in the same way, and the app checks
      it. An open reads |H| close to <strong>1</strong> — it is only the two input channels' gain
      mismatch — while a short reads close to <strong>0</strong>, typically 60 dB down. Capture one
      with the fixture in the other state and the capture finishes with a warning saying which it
      actually is, so you can take it again.
    </p>
    <p>
      The same test runs on the <em>stored</em> standards every time a measurement starts, and that
      is the one worth knowing about: a bad standard is captured once and then quietly spoils every
      measurement corrected with it afterwards. An "open" that is really a short is the damaging
      case — the correction then divides by the near-zero difference between two standards that
      should be a thousand apart, inflating the ratio by about 60 dB, and <em>every</em> impedance
      comes out flat at roughly minus the reference resistor with the phase at ±180° and coherence
      1.0. That looks exactly like the swapped-channel fault above, so the standards are named first
      when both warnings appear: fix the calibration before believing anything else on the screen.
    </p>
    <p>
      The 8 Ω resistor is the one number in this screen that can be checked against arithmetic rather
      than against itself: a flat load has the same impedance at every frequency and no reactance at
      all, so a correct run reads <strong>8.000 Ω at 0.00°</strong> from end to end — through the
      stimulus, the two-channel ratio, the open calibration and the divider inversion. Either
      stimulus should give it.
    </p>

    <h2>Advanced</h2>
    <h3>Analyzer input impedance</h3>
    <p>
      The divider arithmetic assumes the only thing hanging off the measurement node is the DUT.
      It is not: the analyzer's input that reads that node is itself a load &mdash; a resistance of
      about 100 kΩ from the node to ground, per the QA403 datasheet &mdash; and it sits in
      <strong>parallel</strong> with the DUT. What the divider actually measures is
      <code>Z_dut ∥ Z_in</code>.
    </p>
    <figure class="manual-figure">
      <svg viewBox="0 0 520 190" role="img" aria-label="The fixture: generator, series reference resistor, measurement node with the DUT to ground and the analyzer input impedance in parallel with it; the left input reads the generator side of the resistor, the right input the node.">
        <!-- ground rail -->
        <line x1="40" y1="160" x2="440" y2="160" />
        <!-- generator -->
        <circle cx="40" cy="105" r="16" />
        <text x="40" y="110" text-anchor="middle" font-size="16">~</text>
        <line x1="40" y1="121" x2="40" y2="160" />
        <line x1="40" y1="89" x2="40" y2="60" />
        <text x="40" y="48" text-anchor="middle" class="label">SOURCE</text>
        <!-- top rail to the resistor -->
        <line x1="40" y1="60" x2="150" y2="60" />
        <rect x="150" y="50" width="70" height="20" />
        <text x="185" y="44" text-anchor="middle" class="label">R (reference)</text>
        <line x1="220" y1="60" x2="270" y2="60" />
        <!-- node -->
        <circle cx="270" cy="60" r="3.5" class="node" />
        <!-- DUT down to ground -->
        <line x1="270" y1="60" x2="270" y2="90" />
        <rect x="260" y="90" width="20" height="45" />
        <text x="250" y="117" text-anchor="end" class="label">DUT</text>
        <line x1="270" y1="135" x2="270" y2="160" />
        <!-- analyzer input in parallel, dashed -->
        <line x1="270" y1="60" x2="370" y2="60" class="dashed" />
        <line x1="370" y1="60" x2="370" y2="90" class="dashed" />
        <rect x="360" y="90" width="20" height="45" class="dashed" />
        <line x1="370" y1="135" x2="370" y2="160" class="dashed" />
        <text x="388" y="110" class="label">Z_in</text>
        <text x="388" y="124" class="label muted">analyzer input,</text>
        <text x="388" y="138" class="label muted">≈100 kΩ, in parallel</text>
        <!-- input taps -->
        <line x1="120" y1="60" x2="120" y2="22" class="tap" />
        <circle cx="120" cy="22" r="2.5" class="node" />
        <text x="126" y="18" class="label">Left in — V_ref</text>
        <line x1="270" y1="60" x2="270" y2="22" class="tap" />
        <circle cx="270" cy="22" r="2.5" class="node" />
        <text x="276" y="18" class="label">Right in — V_dut</text>
        <!-- ground symbol -->
        <line x1="440" y1="160" x2="440" y2="168" />
        <line x1="430" y1="168" x2="450" y2="168" />
        <line x1="434" y1="173" x2="446" y2="173" />
        <line x1="438" y1="178" x2="442" y2="178" />
      </svg>
      <figcaption>
        The divider the formula solves is R against everything from the node to ground &mdash; and
        the analyzer's own input is part of that.
      </figcaption>
    </figure>
    <p>
      Putting a much larger impedance in parallel barely changes anything: the relative error is
      roughly <code>Z_dut / Z_in</code>. Against a 100 kΩ input:
    </p>
    <table>
      <thead>
        <tr>
          <th>DUT</th>
          <th>Node reads</th>
          <th>Error</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>8 Ω driver</td>
          <td>7.9994 Ω</td>
          <td>0.008 % &mdash; invisible</td>
        </tr>
        <tr>
          <td>1 kΩ</td>
          <td>990 Ω</td>
          <td>1 % &mdash; under the noise</td>
        </tr>
        <tr>
          <td>47 kΩ</td>
          <td>32 kΩ</td>
          <td>32 %</td>
        </tr>
        <tr>
          <td>100 kΩ (a valve grid, a 100 k pot)</td>
          <td>50 kΩ</td>
          <td>a factor of two</td>
        </tr>
      </tbody>
    </table>
    <p>
      So for every ordinary passive load &mdash; a driver, a crossover, a capacitor, an inductor
      &mdash; leave the field blank. It starts to matter only when the DUT's impedance approaches
      the analyzer's own, which in practice means the <strong>input</strong> of an amplifier stage:
      a valve grid with a 100 k&ndash;1 M grid leak, a high-impedance instrument input. That is
      also the case where you will have chosen a large reference resistor to keep the divider ratio
      readable, and a large reference is what makes the second effect below bite.
    </p>
    <p>
      With a figure entered, the app solves the divider as before to get the parallel value and then
      takes the analyzer's share back out by admittance, <code>Z_dut = 1 / (1/Z_p − 1/Z_in)</code>
      &mdash; ordinary un-paralleling. It uses the same figure in a second, less obvious place. The
      <strong>open calibration</strong> is meant to capture the gain and phase mismatch between the
      two input channels, but an open fixture is not actually open: the analyzer's input is still
      there, so the open reads the mismatch times <code>Z_in / (R + Z_in)</code>. Dividing a
      measurement by that over-corrects by exactly that factor. For a 100 Ω reference it is
      0.009 dB and nothing; for a 100 kΩ reference it is a <em>factor of two</em>. That is why an
      uncorrected high-impedance reading with an open calibration applied comes out roughly
      <em>twice</em> the true value, even though the parallel loading on its own would make it read
      half &mdash; the two errors stack the other way. The app recovers the true mismatch from the
      open using the same <code>Z_in</code> it de-embeds with, so both corrections agree.
    </p>
    <p>
      Blank means infinite, i.e. no correction &mdash; right for nearly every measurement. There is
      deliberately no default: a preset 100 kΩ would shift every high-impedance reading by whatever
      the true figure differs from the guess, with nothing on screen to say a correction had been
      applied. Leaving it empty makes the correction an explicit choice, taken from the datasheet,
      at the moment you know you need it. The value is a pure resistance; the input's few tens of
      picofarads of capacitance are not modelled, so a high-impedance reading will still tilt a
      little at the top of the band. That tilt is real, not a fault in the measurement.
    </p>

    <h3>Gate the sweep's harmonic packets</h3>
    <p>
      The chirp measurement works by <em>deconvolution</em>: the record of what came back is divided
      by the sweep that was played, and transformed to the time domain that is the fixture's impulse
      response &mdash; ideally one sharp spike, plus whatever ringing follows it. An exponential sweep
      has a peculiar property on top of that. If the DUT distorts, each harmonic it produces comes
      back as <strong>its own small impulse</strong>, sitting a fixed time <em>ahead</em> of the main
      one &mdash; the offset depends only on the sweep's geometry, and at this screen's defaults it is
      about 60 ms for the second harmonic and 100 ms for the third, growing with the record length
      and shrinking as the sweep covers more octaves. Because the chirp is periodic
      and the record circular, &ldquo;ahead&rdquo; does not mean before the recording started: the
      packets wrap round and land at the far end of the record, still inside the data.
    </p>
    <p>
      That matters because |Z| and phase are the spectrum of the whole record, and nothing in the
      frequency domain separates a packet from the main impulse: two impulses a time <em>&Delta;t</em>
      apart add into a spectrum with a fine comb ripple of spacing 1/<em>&Delta;t</em>. So a DUT
      that distorts over part of the band shows a ripple over exactly that part and looks clean
      everywhere else. Averaging does not remove it &mdash; the packets are deterministic and average
      to themselves &mdash; and neither does smoothing, which only blurs it into a gentle tilt.
    </p>
    <p>
      Gating cuts the packets out of the impulse response before the spectrum is taken: everything
      outside a window around the main impulse, reaching back half way to where the second-harmonic
      packet sits, is set to zero. The ripple goes with them. The cost is that about half the record
      is discarded, and frequency resolution is one over the record's length, so every bin becomes
      twice as coarse. That is why it is a choice here rather than always on: a passive load &mdash; a
      driver, a capacitor, an inductor &mdash; distorts far too little to produce visible packets, and
      would pay the resolution for nothing. Turn it on for an amplifier input or anything else
      nonlinear whose trace shows a fine ripple that averaging does not settle.
    </p>
    <p>
      It appears only for the chirp. The packets are a product of <em>sweep</em> deconvolution
      &mdash; the mapping from harmonic order to time offset comes from the chirp's frequency-against-
      time law &mdash; and a stepped sine measures one tone at a time while noise has no such
      structure. For those a gate would delete part of a perfectly good impulse response and call it
      distortion, so the setting is hidden and the server ignores it. The same gate is always applied,
      invisibly, on the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a> and
      <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a> screens, where
      an amplifier is the usual DUT and the ripple was first measured.
    </p>

    <h2>An amplifier's output impedance</h2>
    <p>
      This screen measures impedance through a series reference resistor, which covers passive loads
      and an amplifier's <em>input</em> impedance. It can also back-drive an amplifier's
      <em>output</em> from the generator through a 100 Ω reference resistor, with the amplifier on
      and its input shorted — the tutorial's manual method. The measurement built for that job,
      with the damping factor and the load-step method the QA40x automates, is
      <button type="button" class="manual-link" @click="showPage('output-impedance')">Output impedance and damping factor</button>.
    </p>
  </div>
</template>
