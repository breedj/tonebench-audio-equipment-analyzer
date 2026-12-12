<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>FFT analysis</h1>

    <p>
      One capture, transformed into a spectrum. This is the screen that answers "what is actually
      in this signal": the fundamental and its harmonics, mains hum, intermodulation products, the
      broadband noise floor, and the summary numbers computed from all of them — THD, THD+N, SNR,
      RMS level, output power.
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
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">
        loopback
      </button>
    </p>
    <p>
      It is also the screen to reach for when something is wrong and you do not yet know what. The
      three sweep screens each reduce a whole capture to one number per point; this one shows the
      capture itself.
    </p>

    <h2>What it measures</h2>
    <p>
      The analyzer plays a stimulus of your choosing, captures both inputs continuously, and
      transforms one record at a time. Distortion figures are referred to the fundamental you asked
      the generator for. Noise-based figures — THD+N, SNR, the noise floor, the band RMS and the
      noise density — are integrated over the <strong>Bandwidth</strong> chosen behind the
      <strong>+</strong> on the chart's toolbar, which also keeps DC out of the sum, and optionally through a
      <strong>Weighting</strong> curve (A, C, ITU-R 468, CCIR/ARM, RIAA, or your own table). A weighting changes what "noise"
      means and nothing else: the fundamental, the harmonics, THD, gain and peak are always measured
      flat, and THD+N and SNR keep the unweighted fundamental as their reference.
    </p>
    <p>
      Levels are in <strong>dBV</strong> (0 dBV = 1 V rms) throughout. Watts appear wherever a load
      has been entered, computed from the measured voltage and that load — the app has no idea what
      your amplifier is really driving, so a wrong load figure makes every power reading wrong with
      it. With an <strong>Ext. gain</strong> declared on the status bar, every level is the DUT's
      output — what reached the analyzer through the divider, corrected by that gain — and that
      badge turns amber to say so.
    </p>

    <h2>The panel rail</h2>
    <p>
      This screen keeps its settings on a narrow <strong>rail</strong> left of the chart rather than
      in two columns beside it, so the chart has the window's width. The rail has two groups.
      <strong>Setup</strong> decides what is measured — <strong>Generator</strong>,
      <strong>FFT</strong>, <strong>Weighting</strong> and <strong>Filters</strong>.
      <strong>View</strong> decides only what is drawn — <strong>Level</strong>,
      <strong>Freq.</strong> and <strong>Display</strong>. Annotations, Notes and History are in the
      results drawer under the chart — see <em>The results drawer</em> below.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Press an item</td>
          <td>
            Opens its panel as a <em>fly-out</em> over the left of the chart. The chart does not
            move or resize. Press the item again, press <strong>Esc</strong>, click anywhere outside
            the panel or use its <strong>×</strong> to close it. Opening another item swaps the
            fly-out. A dialog opened from the panel, such as the stimulus picker, leaves it open.
          </td>
        </tr>
        <tr>
          <td>Pin</td>
          <td>
            The pin in a panel's header docks it in a column beside the rail, and the chart narrows
            to make room. Several panels can be pinned; they stack in the order you pinned them, and
            dragging one by its grip reorders them. Each pinned panel collapses with its chevron like
            any other. Unpinning turns it back into the fly-out. Pressing the item of a pinned panel
            scrolls to it. Which panels are pinned, and in what order, is remembered for every FFT
            measurement on this machine.
          </td>
        </tr>
        <tr>
          <td>Right side and windows</td>
          <td>
            A pinned panel's <strong>⇄</strong> button moves it to a second column on the right of
            the chart and back; dragging it by its grip onto a panel in the other column does the
            same. Generator, FFT, Weighting, Level, Freq. and Display also have a
            <strong>window</strong> button, which puts the panel in a browser window of its own — for a
            second monitor — and in that window brings it back. It is the same panel either way:
            what you change there is changed here. Closing the window puts the panel back in the
            left column; a reload closes it, and the chart column then offers <strong>Reopen</strong>.
            The side and the window are remembered with the pins.
          </td>
        </tr>
        <tr>
          <td>Alt+1 … Alt+9</td>
          <td>
            Open the rail's items in order, top to bottom, the same as pressing them. The key held
            with the digit is <strong>Alt</strong> unless Configuration ▸ General ▸
            <strong>Panel shortcuts</strong> says <strong>Ctrl</strong>; the rail's foot and each
            button's tooltip show whichever is in force.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A closed or floating panel keeps everything typed into it. Closing a fly-out hides it but
      throws nothing away. The View group's panels have shortcuts on the chart itself:
      <strong>Set axis</strong> and <strong>View</strong> on its toolbar, and the trace switches on
      its legend row — see <em>The chart card</em> below. They change the same settings as the
      panels, so it does not matter which you use.
    </p>

    <h2>Running it</h2>
    <p>
      <strong>Run</strong>, <strong>Single</strong> and <strong>Stop</strong> are in the bar above
      the chart, right after the measurement's name and before Save.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Run</td>
          <td>
            Starts the generator and measures continuously, updating about twenty times a second,
            until STOP.
          </td>
        </tr>
        <tr>
          <td>Single</td>
          <td>
            Captures one settled spectrum — the configured number of averages, or one record if
            averaging is off or the count is 1 — and stops by itself. This is what you want before
            saving a result. It measures exactly what RUN measures, capture delay included.
            Each average after the first waits for half a record of new signal, so eight averages
            take four and a half records rather than eight records' worth of nearly the same
            samples: at 65536 points that is about 1.9 s at 192 kHz and 6.5 s at 48 kHz, capture
            delay included. The FFT settings panel shows that figure as
            <strong>SINGLE ≈ …</strong> before you press it, and the status strip counts down
            while it runs. RUN is not paced that way: it redraws as fast as the display allows.
          </td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Ends acquisition and silences both generator channels.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Edits made while a measurement is running are applied live, so you can walk the generator
      level up and watch the harmonics grow without stopping.
    </p>

    <h2>Generator panel</h2>
    <p>
      Left and right play the <em>same</em> stimulus; the two checkboxes at the top only decide
      which outputs are actually driven. The <strong>Load</strong> in ohms is what the power figures
      divide by, and it is saved with the measurement: two measurements of the same amplifier into
      4 Ω and into 8 Ω each keep their own. The field is shared with every other screen while it is
      on screen, so a sweep opened next shows whatever the last measurement set, and then its own
      once it is selected. The DUT's own gain is not set here — it lives under the
      <strong>Units</strong> dropdown in the display panel, described under Level range below.
    </p>
    <p>
      At a sample rate this analyzer can capture at but not play — 384 kHz on a QA403, if you have
      enabled it in Configuration ▸ Acquisition — the whole panel steps aside and says so. Nothing is
      lost: the stimulus you had set up is still there and comes back the moment you choose a lower
      rate, and both outputs stay silent meanwhile, which is what that rate is for.
    </p>
    <p>
      <strong>Level mode</strong> is how the generator level is arrived at. On
      <strong>Generator voltage</strong> you type it yourself, which is what this screen has always
      done. The other two — <strong>DUT output voltage</strong> and <strong>DUT output power</strong>
      — name what you want <em>out of the DUT</em> instead, and the <strong>Set level</strong>
      button beside them works out the generator level that gets there: it plays your stimulus,
      reads what comes back, corrects, and repeats until it lands within half a decibel.
    </p>
    <p>
      It is a button and not something Run does, and that is worth knowing. On the sweep screens an
      output-referred level is solved inside the run, because a sweep owns the generator from start
      to finish. Here the generator is live — it follows every edit you make — so the mode on its
      own changes nothing: pressing <strong>Set level</strong> is what moves the level boxes, and
      afterwards they show the real level going out. So the stimulus on screen is always what is
      being played, and you can always see what the button did. Change the tone frequency afterwards
      and the settled level no longer applies to the new frequency, because a DUT's gain varies with
      frequency: press it again.
    </p>
    <p>
      What counts as “the DUT's output” depends on the stimulus, and the line under the button says
      which it is. A <em>single</em> sine tone is measured at that tone. Everything else — two tones,
      a multitone comb, noise, any of the shapes, a burst, a .wav — is measured as the
      <strong>RMS of the whole measurement band</strong>, which is a figure you can check against a
      meter but which also counts the DUT's own hum and noise, so a hum-heavy DUT ends up driven
      slightly soft. A <strong>DC level</strong> cannot be set this way at all and the button says
      so: both analyzer inputs are AC-coupled, so a DC reading is the analyzer's own offset and
      never the DUT's. Nor can a pass-through, which plays no stimulus of its own.
    </p>
    <p>
      Two refusals are worth recognising. If the DUT comes back more than a decibel or two short
      with the generator already at its ceiling, the run stops and says what it reached against what
      was asked for — that is a DUT that is off, muted, or patched to the wrong socket, and the
      alternative would be a perfectly plausible measurement of the analyzer's own noise floor. At
      the other end, a target so low that the generator would have to go below −40 dBV means the DUT
      has too much gain for this to work; the answer is to set the level at the DUT's <em>input</em>
      instead, on <strong>Generator voltage</strong>. Turning the DUT's own gain down does not help,
      because the limit falls with the target rather than following the DUT.
    </p>
    <p>
      Setting the level needs the analyzer to itself, so it is refused while a measurement is
      running — it plays its own stimulus and takes the input range over. Stop first. A power target
      also needs the <strong>Load</strong> above to be right, since watts into 4 Ω and into 8 Ω are
      different voltages.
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
          <td>Level mode</td>
          <td>
            <strong>Generator voltage</strong> — you type the generator level, as before.
            <strong>DUT output voltage</strong> / <strong>DUT output power</strong> — you type what
            you want out of the DUT, and <strong>Set level</strong> solves for the generator level
            that reaches it. The mode and its target are saved with the measurement; each mode
            remembers its own figure and unit, so switching between them never reinterprets the
            previous one's number.
          </td>
        </tr>
        <tr>
          <td>Set level</td>
          <td>
            Plays the staged stimulus, reads what the DUT puts out, and shifts every level box until
            it reaches the target — then reports the level it settled on and what the DUT actually
            read. Greyed out, with the reason on its tooltip, while a measurement is running and for
            a stimulus that has no level to measure. While a measurement runs, the line under it
            keeps showing the last result — the level being played — rather than the reason.
          </td>
        </tr>
        <tr>
          <td>Stimulus</td>
          <td>
            <strong>Sine tones</strong> — one or more tones, each with its own frequency and level.
            <strong>Multitone</strong> — a comb of tones across 5 Hz–20 kHz.
            <strong>White noise</strong> — flat noise at a set level.
            <strong>Square</strong>, <strong>Triangle</strong>, <strong>Sawtooth</strong> and
            <strong>Pulse</strong> — one hard-switched waveform at a set frequency and level, for
            looking at edges rather than at a spectrum (see <em>The shapes</em> below).
            <strong>Tone burst</strong> — a sine gated on for a few cycles and off for a few more,
            which is how an amplifier's recovery, rail sag and thermal behaviour show themselves.
            <strong>DC level</strong> — a constant voltage, for offset and bias checks.
            <strong>Arbitrary (.wav)</strong> — a file played on a loop, for everything the rest
            cannot describe.
          </td>
        </tr>
        <tr>
          <td>IMD preset</td>
          <td>
            Sine tones only. A button carrying the chosen test's own <strong>FFT footprint</strong>,
            opening a picker of all of them: what separates most of these is not what they look like
            — five of the six are two sine tones — but <em>where in the band</em> they put their
            energy and their products, which is exactly what a picture of the spectrum shows and a
            name cannot. They are in three groups by method: <strong>Modulation</strong>
            (<strong>SMPTE 60 Hz + 7 kHz</strong> and <strong>DIN 250 Hz + 8 kHz</strong>, both 4:1,
            a low tone modulating a high one so the sidebands around the high tone are read),
            <strong>Twin tone</strong>
            (<strong>CCIF/ITU-R 19 + 20 kHz</strong> and <strong>CCIF 18.5 + 19.5 kHz</strong>, both
            1:1, two close equal tones whose difference product lands far down the band) and
            <strong>Transient</strong> (<strong>DIM 3.15 kHz square + 15 kHz</strong>, the one whose
            low tone is not a sine — see <em>The DIM test</em> below). A preset
            sets both tones up
            from one <strong>Level</strong>: the <em>sine-equivalent</em> level, i.e. the level
            of a single sine whose peak equals the pair's peak (a 4:1 pair sits 1.94 and 13.98 dB
            below it, a 1:1 pair 6.02 dB below). Picking a preset also turns the IMD reading on and
            adds the <strong>IMD %</strong> and <strong>IMD dB</strong> chips. <strong>Custom</strong>
            frees the tone rows again; any two tones still get a reading. <strong>Clear</strong>,
            beside the caption, is the way back out: one 1 kHz tone at −6 dBV, which is where the
            panel starts. It leaves the IMD method and the chips alone — with one tone there is no
            reading to take, so there is nothing to tidy away — and it is greyed when there is
            nothing to clear.
          </td>
        </tr>
        <tr>
          <td>IMD method, Max order</td>
          <td>
            Shown whenever exactly two tones are staged, and whenever <strong>IMD analysis</strong> is
            Manual. <strong>SMPTE / DIN</strong> counts the
            sidebands f2 ± n·f1 relative to the HF carrier; <strong>CCIF / ITU-R</strong> counts the
            difference products |m·f1 − n·f2| relative to the RMS sum of both tones. Max order is the
            highest product order counted (SMPTE 5, CCIF 3 by default).
            <br /><br />
            <strong>What it changes is which bins are measured and what they are measured
            against — never the trace</strong>, which is why it can look inert: the spectrum is the
            same capture either way, and the answer is in the <em>Intermodulation</em> table under
            the chart (a collapsed section until you open it) and in the <em>IMD %</em> and
            <em>IMD dB</em> chips. At DIM's own 3.15 + 15 kHz, SMPTE counts <strong>eight</strong>
            products — 2.4, 5.55, 8.7, 11.85, 18.15, 21.3, 24.45 and 27.6 kHz — against the 15 kHz
            sine; CCIF at its own default order counts <strong>three</strong> — 8.7, 11.85 and
            26.85 kHz — against the RMS sum of both tones, which on a DIM pair sits 12.9 dB above
            that sine. Only two frequencies are in both lists, and the product they share reads
            12.9 dB apart purely because the reference moved. Measured on one capture of the
            simulator's Class AB crossover model at −6 dBV, the same record reads
            <strong>0.0121 % (−78.3 dB) as SMPTE and 0.0017 % (−95.3 dB) as CCIF</strong>. Picking a
            method also resets <strong>Max order</strong> to that method's own default, which is why
            the number of products moves as well as the reference. Neither convention is more
            correct than the other and a figure quoted without its method means nothing; see
            <button type="button" class="manual-link" @click="showPage('imd-vs-amplitude')">IMD vs amplitude</button>
            for them in full.
          </td>
        </tr>
        <tr>
          <td>IMD analysis, f1, f2</td>
          <td>
            Where the two frequencies measured come from. <strong>Auto</strong>, the default, derives
            them from the stimulus: exactly two sine tones make a reading and anything else — one
            tone, three, a square, noise — switches it off, because an intermodulation figure taken
            against a stimulus that is not two tones is usually meaningless.
            <strong>Manual</strong> measures at <strong>f1</strong> and <strong>f2</strong> whatever
            the generator is playing. Two things need that: the DIM preset, whose stimulus is six
            tones, and a pair summed <em>outside</em> the app, whose stimulus this app cannot see at
            all. Picking a preset sets all of it for you, and switching to Manual with nothing pinned
            yet fills the pair in — from the preset in force, or from a two-tone stimulus, which is
            what Auto was measuring a moment earlier. <strong>Clear</strong> puts the mode and the
            pair back to Auto and empty, because a pinned pair left behind would go on reading an
            intermodulation figure off a single tone.
            <strong>Auto never hides this dropdown</strong>: it is the only way back to Manual, so it
            stays on screen whatever the stimulus is, even where the method and the order beside it
            do not.
          </td>
        </tr>
        <tr>
          <td>Tone rows</td>
          <td>
            Frequency in Hz and level per tone. <strong>+ Tone</strong> adds another; the bin icon
            removes one. Read-only while a preset is active. Two tones is the usual intermodulation
            test.
          </td>
        </tr>
        <tr>
          <td>Level unit</td>
          <td>
            The dropdown beside each level box — <strong>dBV</strong>, <strong>V</strong> or
            <strong>mV</strong> — sets what every level on the panel is typed in: the tone rows, the
            preset's sine-equivalent level, the multitone comb's total RMS and the noise level. One
            choice for all of them, saved with the measurement. <strong>Rolloff per
            octave</strong> stays in dB — it is a ratio, not a level. It is a display choice only:
            the generator is always told dBV, so switching units never changes what is playing.
          </td>
        </tr>
        <tr>
          <td>Snap to bin</td>
          <td>
            A lit icon button under the tones — two bin edges with the tone between them and arrows
            pushing it to the centre. Moves each tone to the nearest exact FFT bin so it lands on one
            bin with no leakage into
            its neighbours. <strong>On by default</strong> for a new measurement, and leave it on for
            distortion work. The frequency you typed stays in the field; the grey figure beneath it
            is what is really playing, which depends on the FFT size. Sine tones and the multitone
            comb (snapped tone by tone); noise and the chirp have nothing to snap, and a square or
            triangle has its own rounding instead (below). Switching to a stimulus that can snap
            turns it back on; selecting a saved measurement restores whatever that one was saved
            with.
          </td>
        </tr>
        <tr>
          <td>Frequency, Level (rms), Duty (%)</td>
          <td>
            The four shapes. The level is the waveform's <em>rms</em>, like every other stimulus
            here, so one level means different peaks: a square's and a pulse's peak equal their rms,
            a triangle's and a sawtooth's are 1.73 times it, a sine's 1.41. <strong>Duty</strong> is
            the pulse's alone — how much of each cycle sits at the top — and 50 % makes a pulse
            exactly a square. The grey lines beneath report what is really playing: the frequency
            after rounding, the samples per cycle, how many harmonics fit below Nyquist, the width
            and DC for a pulse, the peak volts, and the levels an ideal shape's first harmonics sit
            at, to compare the Harmonics table against.
          </td>
        </tr>
        <tr>
          <td>Cycles on, Cycles off, Carrier level</td>
          <td>
            Tone burst only. Whole cycles of carrier, then whole cycles of silence, repeating — whole
            so that both edges of the gate fall on a zero crossing of the carrier and there is no
            step to ring on. <strong>Carrier level</strong> is the level <em>while the burst
            plays</em>, not the stimulus's average, so a burst and a continuous tone at the same
            setting drive the DUT to the same amplitude: that is the comparison the test is. The
            lines beneath give the repetition rate, which is what to set the oscilloscope's timebase
            from, and the overall rms, which is lower by the square root of the duty.
          </td>
        </tr>
        <tr>
          <td>Level (V)</td>
          <td>
            DC level only, and the one level on this panel that is in volts rather than dBV — a DC
            level has a sign, and dBV cannot carry one. Nothing in this app reads it back: both
            analyzer inputs are AC-coupled, so measure it at the DUT with a meter. A sound card's
            output is AC-coupled too and will not pass it at all.
          </td>
        </tr>
        <tr>
          <td>File, Channel, Level (rms)</td>
          <td>
            Arbitrary only. <strong>Choose…</strong> picks a <code>.wav</code> on the machine the
            analyzer runs on — not an upload, which a browser cannot do and which would be megabytes
            on every change. <strong>Channel</strong> takes one channel of a multi-channel file, or
            mixes them; one channel is the default because summing is the choice that can be
            silently wrong. The level is the loop's rms like everything else here, so swapping files
            does not change how hard the DUT is driven. The grey lines appear once the file has been
            read, which is when you press Run.
          </td>
        </tr>
        <tr>
          <td>Tones per octave, Total RMS level, Rolloff per octave</td>
          <td>
            Multitone only: density of the comb, its total level, and a tilt in dB per octave for
            testing with a spectrum shaped more like programme material. Mind the crest factor: the
            comb's tones add in phase, so 60 tones at −20 dBV total peak near 1.5 V — keep the total
            low enough that the peaks stay clear of the analyzer's range and the DUT's rails, or the
            TD+N reading is your own clipping.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The shapes</h2>
    <p>
      These are transient tests rather than spectral ones. A square's edge excites everything at
      once, so overshoot, ringing, tilt and asymmetry on the oscilloscope say in one glance what a
      frequency sweep says in a minute: a flat top with a clean corner is a wide, well damped
      amplifier; a rounded corner is a limited high end; a few cycles of ringing on the step is a
      resonance, and its period is where; a sagging top is a limited low end; different behaviour on
      the rising and falling edges is an asymmetry in the output stage. A triangle has the same odd
      harmonics falling away far faster (1/n² instead of 1/n), so it asks much less of the high end
      and is the gentler probe when the square's own edge is what you keep measuring.
    </p>
    <p>
      <strong>A sawtooth is the one that has even harmonics.</strong> A square and a triangle are
      symmetric about the half cycle — the second half is the first upside down — and that symmetry
      is exactly what kills every even harmonic, so neither of them can tell you anything about a
      DUT's second-order behaviour: there is no H2 in the stimulus to distort. A sawtooth is not
      symmetric that way, so it carries every harmonic, falling as 1/n: −6.0 dBc at H2, −9.5 at H3,
      −12.0 at H4. That makes it the shape to reach for on a single-ended stage, where the
      second-order term is most of the character.
    </p>
    <p>
      <strong>A pulse is a square with a width.</strong> At 50 % it <em>is</em> a square; narrow it
      and the DUT gets time to come to rest between edges, which is what you want for rise time,
      overshoot and settling — a square asks for the next edge half a period later, so a slow
      recovery and a slow edge are hard to tell apart. Two things follow from the width. Its
      spectrum gains nulls at every 1/duty-th harmonic (a quarter-duty pulse has no H4, H8 or H12),
      which is a quick confirmation that the width is what you set. And it gains <strong>DC</strong>:
      the waveform swings between the same two levels at any width, so at a 25 % duty it sits at
      −0.5 of peak on average and at 10 % at −0.8. Nothing in this app reads that back — both inputs
      are AC-coupled — but the DUT feels it. The level, the peak and the output range do <em>not</em>
      move with the duty, which is what makes the control safe to turn.
    </p>
    <p>
      <strong>The frequency is rounded, on purpose.</strong> One cycle is built from a whole, even
      number of samples, which is what keeps the waveform exactly periodic: every harmonic above
      Nyquist then folds back onto an odd harmonic of the fundamental instead of landing at some
      unrelated frequency, so the spectrum holds the shape's own lines and nothing else. The cost is
      that only a sample period is available: 1 kHz is exact at every rate, but 10 kHz at 192 kHz
      becomes 9.6 kHz (20 samples a cycle) and at 48 kHz becomes 12 kHz (4 samples). The panel says
      what it settled on. The ceiling is a quarter of the sample rate, where a cycle is four samples
      and a square has become a sine.
    </p>
    <p>
      <strong>The harmonics are known, which is what makes the reading useful.</strong> An ideal
      square has only odd harmonics, each 1/n of the fundamental: −9.5 dBc at H3, −14.0 at H5, −16.9
      at H7. A triangle has 1/n²: −19.1, −28.0, −33.8. A sawtooth has 1/n at every harmonic: −6.0,
      −9.5, −12.0. A pulse's ladder moves with its width, and the panel prints the first three it
      actually has. Whatever your DUT does to those levels is its
      own high-frequency response, read straight off the harmonics table. Two caveats. The folding
      above lifts the top of the series slightly — 0.17 dB by H7 at 20 samples a cycle, more as the
      harmonic approaches Nyquist — so compare the lower harmonics, not the last ones. And THD+N,
      SNR, N+D, N−D and the noise chips read <code>n/a</code>: the stimulus <em>is</em> harmonics, so
      an ideal square reads THD+N around 48 % and SNR around 6 dB however clean the amplifier is, a
      triangle 12 %, a sawtooth 80 % (a little less in a narrower measurement bandwidth, which
      leaves the top of the series out).
      The <strong>THD</strong> chip is a different sum again — only the harmonics the analyzer
      tracks, a dozen by default — so it reads lower still, around 44 % on an ideal square. Compare
      the harmonics line by line rather than reading one number.
    </p>
    <p>
      <strong>What a square cannot measure here is slew rate.</strong> The stimulus edge is not a
      step: the DAC's own reconstruction filter rolls off above about 86 kHz, so the fastest edge the
      analyzer can produce rises in roughly 4 µs — and at 192 kHz the captured record carries one
      sample every 5.2 µs, so the edge is about one sample wide on screen. A rise time you read off
      it is the analyzer's, not the DUT's, unless the DUT is slower than about 1 V/µs at the
      amplitude you are driving; the 384 kHz input rate would halve the sampling interval but the
      generator cannot be used there at all. Any overshoot and ringing on the first cycle of the step
      is partly the reconstruction filter's too, which is why the honest way to run this test is to
      loop the generator straight into the <strong>right</strong> input while the DUT drives the
      left: the right trace is then the stimulus as it really leaves the analyzer, and the difference
      between the two traces is the amplifier.
    </p>
    <p>
      For slew rate, use
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>
      instead, at the full output level you care about. Slew limiting shows up as distortion climbing
      steeply with frequency at constant amplitude — roughly as f² once it starts — and the frequency
      where it takes off bounds the slew rate at 2·π·f·V<sub>peak</sub>. That is the classical
      power-bandwidth measurement, and it is a real number from this analyzer rather than a reading
      of its own DAC.
    </p>

    <h2>Tone burst</h2>
    <p>
      A steady tone tells you what an amplifier does once it has settled. A burst tells you what it
      does on the way there and on the way back, which is where several faults live that no
      steady-state measurement can see: a power supply whose rails sag under a few cycles of load
      and recover between bursts, a thermal shift in the bias that follows the envelope, a
      protection circuit that engages and lets go, and recovery from clipping — how long the output
      takes to come back after it has been driven into the rails.
    </p>
    <p>
      <strong>Set it in cycles, read it on the oscilloscope.</strong> Cycles rather than
      milliseconds because the gate has to open and close on a whole cycle: the carrier starts at
      zero and rises, so at a whole number of cycles both edges of the gate fall on a zero crossing
      and the burst has no step of its own to ring on. The panel converts that to a repetition rate
      — set the scope's timebase from it, or pick <strong>Stimulus</strong> as the trigger source on
      the oscilloscope screen, which locks to the generator's own repeat and needs no level at all.
    </p>
    <p>
      <strong>The level is the carrier's, and there are three numbers.</strong> What you type is the
      level the carrier reaches while it is playing, so a burst and a continuous tone at the same
      setting drive the DUT to the same amplitude — which is the whole point, since the comparison
      between the two is the measurement. The stimulus's <em>overall</em> rms is lower by the square
      root of the duty (5 cycles on, 20 off is a fifth, i.e. 7 dB down) and the panel says so. And
      the <em>carrier line</em> in a spectrum is lower again, by the duty itself (14 dB for that same
      burst), because the gating moves the rest of the energy into sidebands at multiples of the
      repetition rate either side of the carrier. Those sidebands are the burst, not a fault — which
      is why THD+N, SNR and the noise chips read <code>n/a</code> on this stimulus too.
    </p>

    <h2>DC level</h2>
    <p>
      A constant voltage, in volts and signed. It is here for offset and bias checks — what a
      coupling capacitor is blocking, what sits across an output before anything is connected to
      it, whether a bias supply is where it should be.
    </p>
    <p>
      <strong>You cannot read it back through the analyzer.</strong> Both inputs are AC-coupled with
      a corner near 0.2 Hz, so a DC level applied to one moves the trace for about a second and it
      returns to where it was; what is left is the front end's own offset, a few millivolts, which
      is not the DUT's. Measure DC at the DUT with a meter. And a <strong>sound card cannot play it
      at all</strong>: its output is AC-coupled in hardware, so the level decays to nothing within a
      second of being set, with nothing on screen to say why.
    </p>

    <h2>Arbitrary waveform</h2>
    <p>
      A <code>.wav</code> file played on a loop: a recorded transient, a measured impulse, a piece
      of programme material, a waveform built somewhere else. It is the stimulus for everything the
      other kinds cannot describe — and, since a recorded waveform may have no clean crossing to
      trigger on at all, it is the one that most wants the oscilloscope's <strong>Stimulus</strong>
      trigger, which locks to the generator's own repeat and needs no level.
    </p>
    <p>
      <strong>Uncompressed PCM or float, any rate, any channel count.</strong> 8-, 16-, 24- or
      32-bit PCM and 32- or 64-bit float, mono or multi-channel, with or without the
      <code>WAVE_FORMAT_EXTENSIBLE</code> wrapper that most 24-bit files from a DAW use. Anything
      compressed — ADPCM, A-law, an MP3 in a WAV container — is refused by name rather than guessed
      at, because such a file's header parses perfectly and its data is not samples: read as if it
      were, it would play a plausible waveform that is not the one in the file.
    </p>
    <p>
      <strong>The file is read when you press Run, and is not stored in the measurement.</strong>
      What the measurement keeps is the path. So a waveform can be edited in place and re-run
      without touching the app, and a project does not quietly carry a year-old copy of a file that
      has since changed — but a measurement whose file has moved cannot be run, and says which file
      it could not find. It still opens, so the path is on screen to be corrected.
    </p>
    <p>
      <strong>And that path is relative when the waveform lives with the project</strong> — in the
      project's own folder, or under it. Keep your waveforms there and the whole folder is portable:
      copy it to another machine or another drive and the measurements still find their files. A
      waveform kept somewhere else is stored by its full path, which is right for a shared library
      of test signals and is the thing to be aware of when sending a project to somebody else. If a
      relative file cannot be found, the message names both what the measurement stores and where
      it looked.
    </p>
    <p>
      <strong>It is resampled to the analyzer's rate and looped.</strong> The loop is a whole number
      of samples, which is what keeps the stimulus exactly periodic: every line of whatever is in
      the file lands on a multiple of the loop rate, so the spectrum holds the file's own content
      and nothing the playback added. A 44.1 kHz file at 192 kHz is the same waveform over a longer
      loop; the panel reports both lengths. The resampling is circular, so there is no artefact at
      the joint — but if the file's last sample does not run into its first there is a step there
      once per loop, and that one is the file's. Sometimes it is the point: a step is a stimulus.
      Where it is not, use a file whose ends match, or one holding a whole number of cycles.
    </p>
    <p>
      <strong>A long file is cut to the longest loop the analyzer will build, and the panel says
      so.</strong> That is five minutes at 192 kHz, ten at 96 and twenty at 48 — the limit is a
      number of samples rather than a length of time, because samples are what it costs: the whole
      loop is held in memory for as long as the file is selected, since the generator reads it one
      sample at a time while the stream is running and there is nowhere in that path to read from a
      disk. What plays is the opening stretch of the file; to use a different part of it, cut the
      excerpt you want before choosing it.
    </p>
    <p>
      <strong>A long file takes a noticeable moment to load, and a file already at the analyzer's
      rate takes none.</strong> The resampling is a windowed sinc with a couple of hundred taps per
      output sample, so a five-minute loop built from a 48 kHz file is of the order of ten seconds'
      work the first time it is played — once per file and rate, after which it is cached. A file
      whose rate already matches the one you are measuring at skips that step entirely, so for a
      long loop it is worth converting the file to the analyzer's rate first.
    </p>
    <p>
      <strong>The status bar says so while it happens</strong> — <em>Reading amp.wav · 42 %</em> in
      blue, beside the drop counters. It appears only where there is really a wait: a cached
      waveform, and every other stimulus here, report nothing and show nothing. Without it, pressing
      Run on a long file looked exactly like a wedged app for as long as the build took, and then
      suddenly played.
    </p>
    <p>
      <strong>A filter chain can be applied to it, and that is a second pass over the loop.</strong>
      The filtered stimulus is computed once and played from its own table, like every other
      periodic kind — but here the period is the whole file, so a 4½-minute loop at 192 kHz is some
      50 million samples through the chain and another table that size in memory. It is reported the
      same way (<em>Filtering the stimulus</em>), and it happens again whenever the chain changes:
      the editor's sliders wait for the drag to settle before the stimulus is rebuilt. For
      iterating on a filter, a short loop is a great deal more comfortable than a long one.
    </p>
    <p>
      <strong>The level is the loop's rms, and the crest factor is measured.</strong> Every other
      stimulus here has a crest factor the app knows in advance; a file's has to be read off the
      samples, and it is — the panel shows it, and the output range is chosen from it. That matters:
      programme material runs 10–15 dB where a sine is 3, so a range picked for a sine would clip it
      and one picked for music would bury a sine in DAC noise. Because the level is an rms, two files
      at one setting deliver the same power into the same load.
    </p>
    <p>
      Note that THD+N, SNR and the noise chips read <code>n/a</code> here as they do for the shapes
      and the burst: the analyzer takes the loudest line as the fundamental and counts the rest as
      noise and distortion, which on a file describes nothing in particular. Read it on the
      oscilloscope screen.
    </p>

    <h2>The DIM test</h2>
    <p>
      <strong>DIM</strong> — dynamic intermodulation, IEC 60268-3, and the test Matti Otala argued
      for — drives the DUT with a <strong>3.15 kHz square plus a 15 kHz sine</strong> at 4:1 and
      reads the products at 15 kHz ± n × 3.15 kHz. The square's edges ask the amplifier for slew rate
      that the two gentle sines of an SMPTE or CCIF test never do, which is the whole point of it: a
      transient test wearing an intermodulation test's clothes.
    </p>
    <p>
      Picking it from the <strong>Transient</strong> group sets everything up — the tone list, the
      method, the order, and <strong>IMD analysis</strong> to Manual at 3.15 and 15 kHz. Four things
      about it are worth knowing.
    </p>
    <ul>
      <li>
        <strong>The square is built as a tone list</strong> rather than as the square-wave stimulus:
        its own odd harmonics at 3.15, 9.45, 15.75, 22.05 and 28.35 kHz, each a quarter-cycle behind
        the others — which is what makes them a square instead of a spike train with the same
        spectrum. Stopping at 28.35 kHz is the band limit the standard itself puts on the square. The
        tone rows show all six, read-only, and the <strong>Level</strong> box above them is still the
        sine-equivalent level of the whole thing.
      </li>
      <li>
        <strong>It needs 96 kHz or more.</strong> The highest product sits at 27.6 kHz, which at a
        48 kHz sample rate is above Nyquist and was never sampled at all — the figure would quietly
        be the sum of five products rather than eight. The panel says so in amber when that is the
        case, and names what is missing.
      </li>
      <li>
        <strong>Three of its products fall outside the default measurement band</strong>, and the
        preset handles that by carrying a product limit of 30 kHz. Left to the 20 Hz – 20 kHz band,
        the products at 21.3, 24.45 and 27.6 kHz would be left out of the sum rather than counted as
        zero. Set a pair by hand instead and the amber line names the bandwidth to raise.
      </li>
      <li>
        <strong>The conventions here are stated, not certified.</strong> This app reads DIM by the
        SMPTE rule — the products referred to the 15 kHz sine — and splits the level so the square's
        peak is four times the sine's. Those are the conventions the figures are taken under. If you
        are comparing against a published DIM number, check which edition of the standard it was
        measured to first: this is not a conformance-tested implementation.
      </li>
    </ul>
    <p>
      If you already sum a square and a sine in a box of your own you do not need the preset at all.
      Set <strong>IMD analysis</strong> to Manual with f1 3150 and f2 15000, and the product table fills
      in against whatever reaches the input.
    </p>

    <h2>FFT settings panel</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Left / Right</td>
          <td>
            Which inputs are processed and drawn. The ADC always samples both; this decides what is
            analysed, and processing one channel instead of two costs half the work.
          </td>
        </tr>
        <tr>
          <td>Sample rate</td>
          <td>
            Sets the top of the analysed band to half of it — 48 kHz reaches 24 kHz, 192 kHz reaches
            96 kHz. Take the higher rates when you need to see high-order harmonics of a high
            fundamental; take a lower one when you do not, since the record covers more time for the
            same number of points. The experimental 384 kHz appears here once it is enabled in
            Configuration ▸ Acquisition, and always on a split whose capturing half is a QA40x or
            the simulator. It is capture-only on a single device: picking it takes the Generator
            panel out of service for as long as it is selected.
          </td>
        </tr>
        <tr>
          <td>FFT size</td>
          <td>
            Points per record. Bin width is sample rate ÷ FFT size, so a bigger FFT resolves finer
            detail — separating hum sidebands from a tone, or reaching down to a few hertz — and
            takes proportionally longer per record. 65536 at 192 kHz is about 0.34 s and 2.9 Hz per
            bin.
          </td>
        </tr>
        <tr>
          <td>Window</td>
          <td>
            How each record is tapered before transforming. <strong>Hann</strong> is the sensible
            default. <strong>Blackman-Harris</strong>, <strong>Kaiser 5</strong> and
            <strong>Kaiser 7</strong> are three rungs of the same trade — each one widens the
            mainlobe a little further to push the skirts a long way down, which is what you want
            when a small harmonic sits close to a large fundamental. <strong>Flat Top</strong>
            gives the most accurate amplitude for a tone that is not on an exact bin.
            <strong>Rectangular</strong> is only correct when the tone is exactly coherent — which
            is what Snap to bin arranges.
          </td>
        </tr>
        <tr>
          <td>Averaging</td>
          <td>
            <strong>Off</strong> shows each record raw. <strong>Linear</strong> averages a fixed
            number of records and then holds. <strong>Exponential</strong> averages continuously
            with the given time constant, so the display keeps tracking a changing signal. Averaging
            lowers the visible noise floor; it does not change the level of a steady tone.
          </td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            Beside Averaging, once it is on: how many records a Linear average takes before it holds,
            or the time constant of an Exponential one, in records.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      The windows in order of that trade. <em>Noise bandwidth</em> is how many bins wide a single
      bin really is, so it is both the resolution cost and the factor a noise reading is divided
      by; <em>skirt suppression</em> is how far the highest sidelobe sits below the tone. The
      Kaiser numbers are the <em>α</em> of the classic Kaiser–Bessel family (β = πα), the same
      naming ARTA uses — not the bare β that scipy and MATLAB take, which would mean something
      much weaker.
    </p>
    <table>
      <thead>
        <tr>
          <th>Window</th>
          <th>Noise bandwidth</th>
          <th>Skirt suppression</th>
          <th>Use it for</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Rectangular</td>
          <td>1.00 bins</td>
          <td>13 dB</td>
          <td>A record that already holds whole cycles — a snapped tone, a periodic chirp.</td>
        </tr>
        <tr>
          <td>Hamming</td>
          <td>1.36 bins</td>
          <td>43 dB</td>
          <td>Resolving two tones close together, when nothing far below them matters.</td>
        </tr>
        <tr>
          <td>Hann</td>
          <td>1.50 bins</td>
          <td>32 dB</td>
          <td>The default, and the right answer for noise.</td>
        </tr>
        <tr>
          <td>Blackman-Harris</td>
          <td>2.00 bins</td>
          <td>92 dB</td>
          <td>A harmonic close to a large fundamental.</td>
        </tr>
        <tr>
          <td>Kaiser 5</td>
          <td>2.28 bins</td>
          <td>120 dB</td>
          <td>Distortion measurement where the skirts of the fundamental would otherwise sit above the harmonics.</td>
        </tr>
        <tr>
          <td>Kaiser 7</td>
          <td>2.68 bins</td>
          <td>171 dB</td>
          <td>The same, down to the floor of a 24-bit converter. Nothing here resolves better than this, and nothing needs to.</td>
        </tr>
        <tr>
          <td>Flat Top</td>
          <td>3.77 bins</td>
          <td>93 dB</td>
          <td>Reading a tone's amplitude when it is not on an exact bin — calibration, not distortion.</td>
        </tr>
      </tbody>
    </table>
    <p>
      One caveat on the two Kaisers: a harmonic's amplitude is summed over a fixed ±3 bins, and a
      Kaiser's main lobe is wider than that (about ±5 bins at α = 5 and ±7 at α = 7). The energy
      left outside is small — 0.00004 dB and 0.002 dB — so it does not change a reading, but it is
      the reason to reach for Kaiser 7 for <em>separation</em> rather than for absolute level.
    </p>

    <h2>Weighting panel</h2>
    <p>
      Below FFT settings, and separate from it on purpose: the FFT size, window and averaging decide
      how a record is <em>transformed</em>, while this decides what the numbers read from it
      <em>mean</em>. It applies live, like the FFT settings, and is saved with the measurement. The
      measurement band is the other half of that and lives behind the <strong>+</strong> on the
      chart's toolbar, with the readouts it governs — see Readout chips below.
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
          <td>Weighting</td>
          <td>
            <strong>None</strong>, or a curve applied to the noise figures and the displayed
            spectrum: <strong>A</strong> and <strong>C</strong> (IEC 61672), <strong>ITU-R 468</strong>
            (the broadcast noise curve, +12.2 dB at 6.3 kHz), <strong>CCIR/ARM</strong> (468 re-zeroed
            to 0 dB at 2 kHz, the Dolby convention: 5.6 dB more than 468 everywhere),
            <strong>RIAA playback</strong> and <strong>RIAA record</strong> (its inverse — weighting
            a phono stage's output by the record curve reports its noise as a flat chain would).
            Every curve is 0 dB at 1 kHz except CCIR/ARM. Weighted readouts carry a small amber tag
            naming the curve, and the chart's status strip shows the same name beside the run state.
          </td>
        </tr>
        <tr>
          <td>User 1, User 2</td>
          <td>
            Two slots for your own weighting tables, each loaded from a text file with one
            <code>frequency, dB</code> pair per line — the QA40x's format, where a <em>positive</em>
            value is attenuation and a negative one is gain (the tutorial's ITU-R 468 file says
            <code>6300, -12.2</code> for the curve's peak). Comma or whitespace separated; blank lines,
            a header line and lines starting with <code>#</code> are ignored. Values are interpolated
            linearly in dB over log frequency and held constant outside the table. The
            <strong>…</strong> button picks a <code>.txt</code> file with the in-app file dialog,
            <strong>✕</strong> clears the slot; the tables live in the configuration database, so
            they survive a restart and are shared by every project. Ticking a slot combines it with
            the standard curve (the two multiply), and a ticked slot with no table weighs nothing.
          </td>
        </tr>
        <tr>
          <td>Exclude mains hum</td>
          <td>
            Leaves the mains fundamental and <em>every</em> harmonic of it out of
            <strong>THD+N</strong>, <strong>SNR</strong>, <strong>RMS dBV(bw)</strong> and the two
            noise densities, so a hum peak you cannot get rid of stops dominating the figure you are
            trying to quote. The frequency is the one set in Configuration ▸ Acquisition ▸
            <strong>Mains frequency</strong> — a property of the wall socket, not of the
            measurement — and is named on the checkbox so it is on screen. Off by default.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What excluding the hum does and does not do</h3>
    <p>
      <strong>When to reach for it.</strong> You have done what can be done about the hum — floated
      the bench, run the laptop on battery, shielded or shortened the leads — and a line is still
      sitting above the floor you are trying to quote. Then the figure you want is the DUT's noise,
      and the hum is the room. The signs that it is worth ticking are a visible line at the mains
      frequency and its multiples, and noise figures that get better when you unplug things rather
      than when you change the DUT.
    </p>
    <p>
      <strong>When not to.</strong> If the hum is what you are chasing — a ground loop, a failing
      supply, a heater running into a cathode — leave it in: it is the measurement. Leave it in
      too for any number you are going to compare against someone else's, unless they excluded it
      as well. And there is no point ticking it for a figure the hum was not setting anyway: on a
      bench whose lines sit a long way under the floor it moves the figures by hundredths, which is
      the honest answer rather than a disappointment.
    </p>
    <p>
      It is ordinary practice and perfectly defensible, <strong>as long as you say you did it</strong>.
      A hum-excluded THD+N is not a THD+N: every chip it applies to carries a
      <strong>hum excl.</strong> tag, and a report prints the same tag on those rows, so the figure
      cannot leave the app claiming to be the standard one. Put it in the datasheet the same way.
    </p>
    <p>
      <strong>The hum is still measured.</strong> Only the integrals change — the trace still draws
      it, the <strong>Other peaks</strong> table still lists it, and THD, the harmonics, gain, peak
      and RMS are untouched. So you can see what you have chosen to leave out, which is the whole
      reason the exclusion is safe to offer.
    </p>
    <p>
      The two kinds of figure pay differently, and it is worth knowing which you are quoting. The
      <strong>noise density</strong> is a mean over the bins that were included, so excluding the hum
      costs nothing at all: what comes back is the density of the floor the hum was sitting on. The
      <strong>band RMS</strong>, <strong>THD+N</strong> and <strong>SNR</strong> are total power over
      the band, so removing bins also removes the broadband noise that was sitting underneath them —
      and there are a great many: at 1.46 Hz bins, 50 Hz lines eleven bins wide take about
      <strong>a third of the whole band</strong>, against the 1.7 % the half-octave notch around the
      fundamental takes. Left at that the band RMS would read some
      <strong>1.7 dB low</strong>, so the analyzer puts the missing noise back at the density it has
      just measured on the bins that were kept. That is why the exclusion costs the band figures
      almost nothing in practice, and why the density is the figure to prefer when you have a choice.
    </p>
    <p>
      <strong>The tone you are measuring is never removed</strong>, however exactly it lands on a
      mains line — and on a 50 Hz bench that is the usual case rather than a curiosity, since 100,
      200, 500 Hz, 1, 2, 5 and 10 kHz are all multiples of 50. A 1 kHz tone is the twentieth mains
      harmonic. The analyzer spares the measured fundamental and the whole of its lobe, so
      <strong>RMS dBV(bw)</strong> still carries it; the noise figures are unchanged by that, because
      they take the fundamental out by their own notch in any case.
    </p>
    <p>
      Ticking it does not need a new measurement. The figures for the capture on screen are worked
      out again from the record you already have, so the chips and the <strong>hum excl.</strong> tag
      change the moment you tick the box, with the analyzer stopped. The same is true of
      <strong>Weighting</strong> and of the two <strong>Bandwidth</strong> boxes.
    </p>
    <p>
      Each line is removed along with its own width, which follows the <strong>window</strong>: ±5
      bins under Hann, ±7 under Kaiser 7. Two consequences. A <strong>rectangular</strong> window
      spreads a line across the whole band instead of confining it to a lobe, so there is little left
      in the bins being excluded — the panel says so, and Hann or better is the answer. And at a
      <strong>short FFT</strong> the harmonics end up closer together than one line's own width, at
      which point there is nothing to exclude; the analyzer refuses rather than deleting the whole
      band, and the panel tells you to use a longer record. At 1.46 Hz bins (131072 points at
      192 kHz) 50 Hz lines are 34 bins apart, which is comfortable.
    </p>

    <h2>Filter patch panel</h2>

    <p>
      Four lines, one per position, each saying what that patch comes to, and a button that opens
      the canvas. <strong>The summary is the point of the panel.</strong> A filter nobody remembers
      switching on is this feature’s one real hazard, so the rail says in amber how many blocks
      are in the path and which side they are on — and <em>Nothing filtered</em> when they are
      not. Every position gets a line whether or not it holds anything, so you can see that three of
      the four are empty rather than having to infer it from their absence.
    </p>

    <p>
      When both sides are live the <strong>analysis</strong> line is the one shown, because it is
      the one you could otherwise be wrong about: every level, THD, SNR and noise figure on this
      screen is then a figure of the filtered trace rather than of what the analyzer captured. A
      block is counted only if something reaches the output, so a patch with its last wire pulled
      reads as nothing filtered.
    </p>

    <p>
      <button type="button" class="manual-link" @click="showPage('filter-chain')">
        Filter patches
      </button>
      is the whole of it — the canvas, the blocks, what a junction does, and what an analysis
      filter does to a distortion figure.
    </p>

    <h2>What the views show</h2>

    <h3>The chart card</h3>
    <p>
      This screen has no separate status bar. Three rows sit at the top of the chart card, above the
      plot.
    </p>
    <table>
      <thead>
        <tr><th>Row</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            A coloured dot and a word (<strong>Idle</strong>, <strong>Acquiring</strong>,
            <strong>Single capture</strong>, <strong>Stopped</strong>), how far the averaging has
            got (<em>7/8 avg</em>, with the averaging mode and the record length on its tooltip),
            the weighting tag if a curve is in force, a thin progress bar — blue while a capture
            runs, green once there is a spectrum — and, at the right in mono, the record length, the
            bin width and the sample rate the next RUN will use.
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            The readout chips on the left (see below), and on the right <strong>Autofit</strong>,
            <strong>Set axis</strong>, the zoom buttons while zoomed, <strong>View</strong> and
            expand.
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            <strong>SHOW</strong>, then <strong>L</strong> and <strong>R</strong>, then a pill for
            each trace the chart can draw — <strong>FFT data</strong>, <strong>Min/max</strong>,
            <strong>Mean</strong>, <strong>Peak-hold</strong> — each with the line it is drawn in,
            and a pill for each stored result ticked in History. Press a pill to show or hide that
            trace. While Peak-hold is on, the ↺ beside it resets it. A channel the FFT panel does
            not process is greyed out. At the far right, in grey, the unit and the frequency window;
            while the pointer is over the plot, the cursor's reading takes its place.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Set axis</strong> opens a small form: the level <strong>Units</strong>,
      <strong>Top</strong> and <strong>Bottom</strong>, and the frequency <strong>From</strong> and
      <strong>To</strong>. A frequency may be typed as <code>50000</code>, <code>50 000</code> or
      <code>50k</code>. <strong>Apply</strong> (or Enter) sets all four together, or none: a window
      the wrong way round is refused with the reason under the boxes. It opens on the window on
      screen, so to keep a zoom, zoom and then press Set axis and Apply. The chips under the
      frequency boxes fill in 20 Hz – 20 kHz, fit the frequency axis to the whole capture, or fit
      the level axis. Changing the unit applies at once and refits the level window, as it does in
      the Level panel.
    </p>
    <p>
      <strong>View</strong> is a menu of switches: <strong>Thick lines</strong> and
      <strong>Show data points</strong>; <strong>Harmonic markers</strong> (with dBc or dBV for their
      labels) and <strong>Weighting curve</strong>; whether the <strong>Spectrogram</strong>,
      <strong>Oscilloscope</strong>, <strong>Harmonics</strong> and <strong>Other peaks</strong>
      have a tab in the results drawer (turning one on opens the drawer on it); and
      <strong>Autofit when measurement done</strong>. Esc or a click
      elsewhere closes it, and a rail panel that is open stays open.
    </p>
    <p>
      Set axis, View and the legend row are shortcuts to the rail's Level, Freq. and Display panels:
      a change in one shows in the other at once.
    </p>
    <h3>The results drawer</h3>
    <p>
      Everything that used to be listed under the chart is in a drawer at the foot of the chart
      column, one tab at a time. It opens downward: the chart keeps its size, and the column grows a
      scrollbar on the right to reach the drawer. Open, it is as tall as what the tab holds — a short
      list of annotations is a short drawer, the oscilloscope its chart's height — and never taller
      than the window, a longer list scrolling inside it; there is nothing to drag. Closed, the drawer
      is just its strip of tabs and the whole screen fits without scrolling.
    </p>
    <table>
      <thead>
        <tr><th>Tab</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Readouts</td>
          <td>
            Large tiles of the readings, for reading from across the bench — see <em>The Readouts tab</em>
            below. Always offered, and the first tab.
          </td>
        </tr>
        <tr>
          <td>Spectrogram, Oscilloscope, Harmonics, Other peaks</td>
          <td>
            The four extra views, each a tab only while the View menu (or the Display panel) has it on.
            A view turned off keeps what it collected — the spectrogram's history is still there when
            it comes back. Harmonics also carries the IMD products table and, while a Multitone comb
            plays, the Multitone table.
          </td>
        </tr>
        <tr>
          <td>Annotations</td>
          <td>
            One table of every note on the charts on screen: its number, <strong>Name</strong>,
            <strong>Kind</strong>, where it is (one figure for a point, two for a box) and the
            channel it was read off. Every figure can be retyped. In a row above the table:
            the style (<strong>Point</strong>, <strong>Box</strong>, and <strong>Rule</strong> while
            the spectrogram is on), <strong>+ Add on chart</strong>, <strong>Show</strong> and
            <strong>Remove all</strong>. Hovering a row rings its label on the chart, and hovering a
            label lights its row. The number on the tab is how many are on the charts.
          </td>
        </tr>
        <tr>
          <td>Notes</td>
          <td>The measurement's notes. A green dot on the tab means there is text.</td>
        </tr>
        <tr>
          <td>History</td>
          <td>
            The stored results, one row each: the <strong>eye</strong> at the left draws it on the chart
            or takes it off, the line beside it is the colour it is drawn in, then its name, date and THD,
            its own annotations, and a <strong>⋯</strong> menu with Edit, Re-analyse (an imported
            simulation only), CSV, Report and Delete. Delete asks once more and moves the result to the
            trash. <strong>From</strong> and <strong>To</strong> above the list filter it by date;
            <strong>Import sim…</strong> and the plotted count are at the right of the strip. The number
            on the tab is how many results there are.
          </td>
        </tr>
      </tbody>
    </table>
    <table>
      <tbody>
        <tr>
          <td>Open or close</td>
          <td>
            Press a tab to open the drawer on it; press the open tab, or the chevron at the right, to
            close it to its strip. Closed, it remembers the tab for next time.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The tab and whether the drawer is open are remembered for every FFT measurement,
      the way pinned panels are, and kept in the app's own settings rather than in the project file.
    </p>
    <h3>Moving a tab out of the drawer</h3>
    <p>
      <strong>Drag a tab along the strip</strong> to change the order of the tabs: a blue mark shows
      where it will land. The order is remembered for every FFT measurement.
    </p>
    <p>
      <strong>Drag it off the strip</strong> and a small map of the page appears, in page order:
      <strong>Above the chart</strong>, the chart itself (a fixed block, not a target),
      <strong>Between chart and tabs</strong>, <strong>In the tabs</strong> and
      <strong>Below the tabs</strong>, then <strong>Own window</strong> below a line. Where the panel is
      now is shown in green as <em>here now</em>; the row under the pointer grows and says what
      dropping there will do. Drop on a row, or — while still dragging — press the number printed on
      it, <strong>W</strong> for its own window, or <strong>Esc</strong> to call the drag off. Dropped
      on a place in the chart column, the panel becomes a card of its own there, its tab gone from
      the strip. A card has a grip to drag it again (onto the strip to bring it back at that place),
      a <strong>⋯</strong> menu with the same places, and <strong>×</strong> to put it back on the
      tabs. A panel moved keeps everything in it — a note half typed, an open dialog, the
      spectrogram's history. A card above the chart takes its height from the chart, down to the
      chart's smallest; one below it leaves the chart as it is and the column scrolls.
    </p>
    <p>
      Readouts, the Spectrogram, the Oscilloscope, Harmonics, Other peaks, Annotations, Notes and
      History can also go into <strong>a window of their own</strong>, for a second monitor: drop
      on that target, drag the
      tab off the edge of the page, or choose it from the card's ⋯ menu. The browser has to allow
      pop-ups for the page; if it does not, the strip says so. The window is part of this page, not
      a second copy of the app: it shows the measurement that is open, and when you open a
      measurement that has no such panel it says so until you come back to one that does. Closing
      the window puts the panel back on the tabs. Reloading or closing the main window closes its
      windows too; after a reload the strip offers <strong>Reopen</strong>, one window per click,
      which is all a browser allows. A chart in a window fills it and follows it as you resize it;
      dragging to zoom and <strong>Esc</strong> work there as they do on the page. Switching the
      view off in the View menu empties its window, with a line saying why, until you switch it on
      again. On a monitor whose display scaling differs from the main window's, a chart is drawn at
      the main window's sharpness: the right size, a little soft if the second monitor's scaling is
      higher.
    </p>
    <p>
      Where each panel is, is remembered for every FFT measurement on this bench, like the drawer's
      tab.
    </p>
    <h3>The Readouts tab</h3>
    <p>
      The readings set large, for a bench where the screen is a step away: a THD+N figure to watch
      while a bias trimmer is turned, a level to watch while a gain is set. Each tile is one reading
      from the same list the readout chips offer, on one input, at a size you choose, and every
      figure is the chip's own — the same <em>n/a</em> on a two-tone stimulus, the same weighting
      and band, the same amber warning when the fundamental is not the tone you are playing. A
      tile's figure and bar are green on the left input and orange on the right; its coloured left
      edge is the reading's own colour, the one its curve and chip have on the sweep chart — THD
      dark, THD+N violet, a frequency cyan, a level orange — so a tile can be matched to its line.
    </p>
    <table>
      <tbody>
        <tr>
          <td>Add measurement</td>
          <td>
            At the right of the tab strip. Pick the <strong>Reading</strong>, the <strong>Input</strong>,
            an optional <strong>Second line</strong> printed small under the figure (a percentage
            suggests its dB figure, a voltage its dBV), whether it shows a <strong>bar</strong> and its
            <strong>Bottom</strong> and <strong>Top</strong>, and its <strong>Width</strong> in twelfths
            of the row and <strong>Height</strong> in rows.
          </td>
        </tr>
        <tr>
          <td>The bar</td>
          <td>
            A level, so a percentage is drawn at its dB figure: THD+N 0.001 % fills a −140 … 0 dB bar
            to −100. Readings that are not levels — a frequency, a note, a power — have no bar. A
            figure off either end pins the bar to that end.
          </td>
        </tr>
        <tr>
          <td>Sparkline</td>
          <td>
            <strong>Show a sparkline</strong> in a tile's settings draws a small line of the reading
            between its second line and its bar, on its own scale — a level or percentage at its dB
            figure, a frequency on a log scale, and never stretched so far that a reading steady to a
            hundredth of a dB reads as a swing. Here it is the last half minute of readings, the ring
            on the newest; on a sweep it is one dot per sweep point, the ring on the point the tile is
            reading. A reading that was n/a leaves a gap.
          </td>
        </tr>
        <tr>
          <td>⚙ and ×</td>
          <td>On a tile, shown when the pointer is over it: edit the tile, or remove it.</td>
        </tr>
        <tr>
          <td>Move and resize</td>
          <td>
            Drag a tile by its title bar (or the dots at its top left) to put it anywhere on the grid: it snaps to whole
            columns and rows, and a gap beside it is kept, so the tiles can stand in one column
            however wide the window is. A tile it lands on is pushed down, never sideways; Esc during
            the drag puts everything back. With the dots focused, the arrow keys move it one cell.
            Drag its bottom right corner to make it wider or taller, in whole columns and rows. The
            figure grows with the tile.
          </td>
        </tr>
        <tr>
          <td>A narrow panel</td>
          <td>
            A column is 100 px wide, so a tile keeps its size whatever the width of the panel or its
            window. When the arrangement no longer fits, the tiles are drawn one after another along
            the rows, each at its own size, moving down to the next row where one does not fit; widen
            the panel and the arrangement comes back. Moving or resizing a tile while it is narrow
            keeps the arrangement you see. A tile wider than the whole panel is drawn as wide as the
            panel.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A new FFT measurement opens on four tiles: THD+N % and the RMS level with bars, the frequency and
      SINAD. The tiles are kept for every FFT measurement on this bench, with the pinned panels, and
      not in the project file; remove them all and the tab offers to put the default tiles back.
    </p>
    <h3>Readout chips</h3>
    <p>
      One violet <strong>Gen</strong> chip summarising what the generator is playing, then the
      selected readings for each processed channel. The <strong>+</strong> at the end of the row
      chooses which appear and carries the measurement <strong>Bandwidth</strong> with them; the ✕
      on a chip removes it. A chip is one line, so a summary of several — the Gen chip with more
      than one tone — shows its first line and a <em>+n</em>, with the whole of it on the chip's
      tooltip. Pick more readings than the row can hold and they continue on a second row beneath,
      which the chart gives up the height for; folding a rail, or a wider window, brings them back
      onto one. The choices
      include level in several conventions (<code>dBV</code>, <code>dBu</code>, <code>Vrms</code>,
      watts), distortion as a percentage or in dB, THD+N, SNR, peak and RMS, the measured
      fundamental frequency and its nearest musical note, and gain relative to the generator.
      <strong>IMD %</strong> and <strong>IMD dB</strong> read while an intermodulation analysis is
      configured: two sine tones under <strong>IMD analysis</strong> Auto, or any stimulus at all under
      Manual. No reading is not a reading, so otherwise the chips are simply absent.
      <strong>TD+N %</strong> and <strong>TD+N dB</strong> likewise appear only while a Multitone
      comb plays: total distortion plus noise, everything found between the comb's tones over the
      comb's own RMS (see the Multitone table below).
    </p>
    <p>
      <strong>SINAD dB</strong> is THD+N turned over, <code>−20·log10(THD+N)</code>: signal over
      noise and distortion, counting upward, so 0.1 % THD+N reads 60 dB. It is the same integral as
      THD+N, so it carries the same weighting tag and reads <code>n/a</code> wherever THD+N does,
      and it is the same arithmetic as the SINAD unit on the THD sweep screens.
    </p>
    <p>
      Three chips are for noise work. <strong>RMS dBV(bw)</strong> is the RMS of everything inside
      the measurement band (the plain <strong>RMS dBV</strong> is the whole record, time domain, no
      band and no weighting). <strong>Noise dBV/√Hz</strong> is the noise density: the mean over the
      band with the fundamental's notch and the harmonics taken out, so it reads the same at every
      FFT size — a −150 dBV/√Hz floor over 20 Hz – 20 kHz is −107 dBV of noise.
      <strong>Noise in nV/√Hz</strong> is the same density referred to the DUT's input through the
      DUT gain in the display panel: −150 dBV/√Hz is 31.6 nV/√Hz at 0 dB and 3.16 nV/√Hz through
      20 dB. All three exist with the generator off, when there is no fundamental to report. When a
      weighting is selected, the chips it applies to — THD+N, SINAD, N+D, N-D, SNR and these three — carry
      an amber tag naming it (<code>A</code>, <code>468</code>, <code>A+U1</code>); the fundamental,
      THD, gain, peak and RMS chips never do, because nothing weights them.
    </p>
    <p>
      <strong>Bandwidth</strong>, in the same dialog, is the band all of those figures are
      integrated over, and what keeps DC out of the sum: <strong>20 Hz – 20 kHz</strong>,
      <strong>20 Hz – 80 kHz</strong> (only meaningful at 192 kHz, where Nyquist is 96 kHz), or
      <strong>Custom</strong>, which shows two boxes for the edges — 20 Hz and 20 kHz until you
      change them. The upper edge also bounds which harmonics count toward THD and which
      intermodulation products are "in band", so 80 kHz counts more of both. It is the open
      measurement's own setting, saved and restored with it rather than with the bench, and it
      applies when you press <strong>Apply</strong>. Its lower edge is held a few bins clear of DC,
      because a window spreads the input's DC offset across its own main lobe and a band that
      reached into it would report that offset as noise; at 4096 points and 192 kHz that floor is
      about 235 Hz, so a short record cannot give you a band starting at 20 Hz however you set it. Every
      chip it governs carries it on its tooltip — the band that figure was actually read with, which
      is not necessarily the one the dialog shows now — and a report states it once per channel.
    </p>
    <p>
      A band can also hold nothing to integrate: a Custom band that lies wholly inside the
      fundamental's notch, or one above Nyquist at the sample rate in use (30 – 40 kHz at 48 kHz).
      THD+N, SNR and the other noise chips then read <code>n/a</code> with that reason on the
      tooltip, rather than an SNR of +∞, and a saved result simply has no row for them.
    </p>
    <p>
      Those same chips read <code>n/a</code> whenever the stimulus is more than one tone — an IMD
      preset, any Sine tones stimulus with two or more tones, or a Multitone comb — and for a square
      or a triangle, whose own harmonic series fills the noise band. Every one of them
      is defined against a single fundamental: the loudest tone is treated as the signal and
      everything else in the band as noise and distortion. Play a second tone and the figure is
      still arithmetically correct and completely meaningless — SMPTE's 7 kHz tone sits 12.04 dB
      under its 60 Hz one, which reads as THD+N 399.8 % and SNR −12.04 dB on a perfectly healthy
      analyzer. Hovering an <code>n/a</code> chip says why. THD, the harmonics table, the IMD figure
      and its products table are unaffected and keep their numbers — those are what a two-tone test
      is for, and TD+N is the multitone equivalent. A report of such a measurement prints
      <code>n/a</code> for the same rows and gives the reason once per channel.
    </p>

    <h3>Spectrum</h3>
    <p>
      Level against frequency, log frequency axis, blue left and red right. Harmonic markers label
      the fundamental and its harmonics. With <strong>Min/max</strong> on, each screen column is
      drawn as a band between the loudest and quietest bin it covers — see
      <button type="button" class="manual-link" @click="showPage('charts')">Reading the charts</button>
      for why that band, and not the line above it, is the true noise floor, and why it opens out
      into a pale haze towards the right of the plot without the noise having changed at all.
      <strong>Peak-hold</strong> keeps the highest level seen per bin since it was last reset, which
      is how you catch an intermittent spur.
    </p>

    <h4>Mean — the curve to publish a noise figure from</h4>
    <p>
      The solid trace is each column's <em>loudest</em> bin. That is the right choice for finding a
      spur and the wrong one for reading a noise floor: the maximum of a few hundred random bins
      sits above their average, so the drawn floor reads <strong>2 to 4 dB worse</strong> than the
      <strong>Noise dBV/√Hz</strong> chip reports for the same capture — and by more towards the
      right of the plot, where one column covers more bins. Nothing is wrong with either number;
      they are answering different questions.
    </p>
    <p>
      <strong>Mean</strong> draws the other answer: each column's bins averaged in power, which is
      the level the density figure reports. Switch to the <strong>dBV/√Hz</strong> unit and the mean
      curve lands <em>on</em> that chip's value; in plain dBV it sits the window's noise bandwidth
      above it. That is the curve to put in a datasheet, and it is what a published analyser graph
      drawn as a single row of pixels is showing.
    </p>
    <p>
      <strong>When to turn it on.</strong> Whenever the picture is about the <em>floor</em>: quoting
      a noise figure, putting a graph in a datasheet or a report, or comparing a trace against one
      published by somebody else, where reading the maxima would make your DUT look several decibels
      worse than it is. It is also the curve to point at when a reader asks why the drawn floor and
      the <strong>Noise dBV/√Hz</strong> chip disagree — they never did; they were two statistics of
      one capture, and now both are on the screen.
    </p>
    <p>
      <strong>When to leave it off.</strong> Whenever the picture is about <em>something standing
      out of</em> the floor: hunting a spur, reading a harmonic, checking whether an interferer is
      still there. The mean is the wrong tool for that, and the next two paragraphs are why.
    </p>
    <p>
      While it is on, the max line dims rather than disappearing — a mean erases a single-bin spur
      into the floor around it, which is exactly what the maximum is kept for. <strong>The
      fundamental and every harmonic read lower on the mean than on the max</strong>, and that is
      arithmetic rather than a fault.
    </p>
    <p>
      The reason is worth a sentence, because it is the whole of what separates the two curves. One
      drawn column stands for a <em>run of bins</em> — at the right-hand end of a log axis, tens of
      them. A tone is not spread across that run: it lives in its own main lobe, three or four bins
      wide, and every other bin in the column holds noise. The maximum reports the loudest of them,
      which <em>is</em> the tone. The mean adds them all up and divides by how many there are, so the
      tone's power is shared out over the whole column — and a quantity divided by <em>N</em> reads
      <strong>10·log₁₀(N)</strong> lower. Thirty-three bins in the column, and the tone reads some
      15 dB under its own peak. Nothing has been lost; it has been averaged with its neighbours,
      which is exactly what you want for a floor and exactly what you do not want for a tone.
    </p>
    <p>
      So read tone and harmonic levels off the solid line, the harmonics table or the cursor, as
      before. Zoom in until each column is one bin and the two curves meet, because then there is
      nothing left to average — which is also the quickest way to check that a harmonic the mean
      flattened is really there.
    </p>
    <p>
      <strong>How much that costs a spur grows across the plot</strong>, which is the part that
      catches people out. The dilution follows the number of bins in the column, and on a log
      frequency axis a column at the right-hand end covers tens of times more of them than one at
      the left. So a 1 kHz tone's mean sits a couple of decibels under its peak and still looks like
      a tone, while that tone's third, fifth and seventh harmonics — the same few bins wide, sitting
      in columns many times wider — are pressed down towards the floor and can disappear into it,
      although they stand clearly on the max trace. Mains hum and other low-frequency spurs survive
      on the mean for the same reason in reverse: down there a column is barely wider than a bin.
      The two curves are not disagreeing about whether a harmonic is present — only the solid one is
      answering that question.
    </p>
    <p>
      The size of it is worth knowing if you are reading a picture rather than a number. A spur
      confined to its own main lobe loses roughly ten times the logarithm of <em>bins per column</em>
      — at 262144 points and 192 kHz a column near 5 kHz covers about 33 bins against a lobe of
      three or four, which is some 15 dB — so a harmonic 25 dB above the floor still lifts the mean
      by about 10 dB, and one 15 dB above it is gone. The same spur at 100 Hz, where the column is a
      single bin, is untouched. Zooming in shrinks the column and brings the spur back, which is the
      quickest way to check that a bump you lost to the mean is really there.
    </p>
    <p>
      A history item gets the same band, <em>when it is the only one ticked</em>, drawn in its own
      run colour. That is the case where it matters: a saved run is otherwise plotted as its column
      maxima alone, which puts its noise floor several dB above where the live trace's band sits
      for the very same measurement — so comparing one against the other would read as a change in
      the DUT that is really an artefact of how the picture is drawn. Tick a second history item
      and every overlay goes back to its line, because four bands over each other is not a picture
      anyone can read.
    </p>
    <p>
      <strong>FFT data</strong> is the live capture — the trace and the min/max band under it, which
      is the same data — and it is the one to uncheck once peak-hold has caught what you were waiting
      for. Unchecking it clears <strong>Min/max</strong> with it and leaves the peak-hold curve on
      its own: the worst case so far, with nothing redrawn over the top of it twenty times a second.
      Peak-hold keeps collecting while the trace is hidden, <strong>Reset peak-hold</strong> starts
      it again, and ticking FFT data back on brings the band back with it.
    </p>
    <p>
      <strong>Harmonic markers</strong> are the vertical lines at the fundamental and each harmonic,
      labelled with that order's level. Unticking it leaves the trace clean: at the low end of
      a log axis the first few orders land within a handful of pixels of one another, and over a
      dense trace or a two-channel capture the lines can hide more than they point at. The
      <strong>Harmonics</strong> tab of the results drawer reads the same figures either way, and so does
      a report. It does not affect the gap markers a multitone stimulus draws, which belong to the
      multitone table rather than to any one fundamental.
    </p>
    <p>
      The <strong>dBc / dBV</strong> toggle under it picks which of the harmonics table's two
      columns the labels print. <strong>dBc</strong> is each order's level relative to the
      fundamental — the figure a distortion number is quoted in, and what the markers have always
      shown. <strong>dBV</strong> is its own absolute level, which is the one to read when the
      question is whether H3 is above the noise floor beside it rather than how large it is against
      the tone. The lines do not move; only the text does, and a dBV label needs a fundamental to
      have been measured. The choice is saved with the measurement. Note the label stays in dBV
      under the density units above, exactly as the harmonics table does: a harmonic is a tone and
      has a level, not a density.
    </p>
    <p>
      With a weighting selected the trace itself is weighted — the A curve's roll-off below 1 kHz is
      visible on a flat noise floor — and an amber <strong>A-weighted</strong> (or
      <strong>ITU-R 468</strong>, <strong>User 1 (name)</strong> …) tag sits beside the chart's title
      so a weighted trace is never mistaken for a flat one. The harmonic markers are still placed at
      the harmonics' unweighted levels, so on a weighted trace they can sit off the line by the
      curve's value at that frequency. Peak-hold and the spectrogram are cleared whenever the
      weighting or the unit changes, since their history would otherwise mix two scales.
      <strong>Weighting curve</strong> in the Display panel draws the curve in effect (the standard
      one combined with any ticked user table) as a dashed amber line — its shape, not a level: a
      weighting is a gain, so the line is hung with its 0 dB mark 20 dB below the top of the level
      range, labelled at the left edge. Raise or lower the range's Top to move it. Nothing is drawn
      while the weighting is None, and a saved result's report never draws it, since the curve is
      whatever is selected now rather than what the result was captured under.
    </p>

    <h3>Spectrogram</h3>
    <p>
      The last several seconds of spectra stacked downward in time, with level as colour — one
      channel at a time, chosen with the L/R buttons, because the colour axis is already spent on
      level. <strong>Auto levels</strong> tracks the colour range to what is on screen; turning it
      off lets you pin the two dBV bounds so two recordings can be compared. It is the quickest way
      to see something that comes and goes: hum that drifts, a burst of noise, an oscillation that
      starts only under drive.
    </p>

    <h3>Oscilloscope</h3>
    <p>
      The captured waveform, triggered on a zero crossing of the left channel, showing the number of
      generator periods you ask for. Both channels are drawn from the same instant, so a phase
      difference between them is real. If the captured record is too short for the requested number
      of periods, it shows fewer and says so. <strong>Residual</strong> shows the same window with
      the fundamental removed: a sine is fitted to the end of the captured record (frequency,
      amplitude, phase and offset — the frequency refined, so an unsnapped tone cancels too) and
      subtracted,
      leaving the DUT's distortion in the time domain. Crossover distortion shows as spikes at the
      zero crossings, a soft clip as bumps at the peaks, and a harmonic residue as a periodic ripple
      whose order you can count against the raw trace. The trigger still comes from the raw left
      channel, so the residual lines up with the waveform it came from; the axis autoscales to the
      residual, which is typically tens of dB below the tone. It needs a fundamental — with a
      multitone or noise stimulus the box says so and shows nothing. The setting is saved with the
      measurement type and follows the FFT screen's report.
    </p>
    <p>
      The fit is the most expensive thing the analyzer does for each update, so it is only done
      while the oscilloscope is on screen — in this window or any other one open on the app. Hide
      the oscilloscope with the box ticked and the fit stops; show it again during a run and the
      residual is back on the next update. Show it again <em>after</em> stopping, and the capture
      on screen has no residual: the box then says <em>not computed while hidden</em>, and running
      again brings it back.
    </p>

    <h3>Harmonics, Intermodulation and Other peaks</h3>
    <p>
      <strong>Harmonics</strong> lists the fundamental and each harmonic with its frequency, level
      in dBV and level relative to the fundamental in dBc. How each of those levels is arrived at —
      the peak search, the skirt sum, the noise-floor subtraction — and how they are combined into
      the THD chips is set out under
      <button type="button" class="manual-link" @click="showPage('thd-vs-frequency')">
        THD vs frequency
      </button>.
      <strong>Intermodulation</strong> appears next to it while two sine tones are staged: both
      tones, then every counted product (labelled IM2, IM3 … with its combination, e.g. f2 − 2·f1)
      with frequency, level and dBc against the method's reference, and underneath the IMD total,
      each order's figure, the pair's sine-equivalent level and its true RMS. If the FFT is too
      small to separate the tones (they need to be at least 8 bins apart), the table says so
      instead of showing a number.
      <strong>Other peaks</strong> lists everything that is neither — mains hum and its harmonics,
      intermodulation products, spurs — largest first, as many as you ask for. A peak there is a
      local maximum of the spectrum, and each one claims the window's main lobe around it, so a
      single spur is one line whatever the window: under Flat Top or Kaiser 7, whose lobes are
      several bins wide, it used to come back as the spur and its own shoulders, and the slope just
      past a harmonic could be listed as a peak of its own. Both tables need a
      single fundamental to refer to, so neither appears for Multitone or White noise. A square or
      triangle keeps them both: those shapes have one unmistakable fundamental, and the harmonics
      table against their known series is most of what the measurement is for. Both tables open
      with the panel and share one column layout, so a line in Other peaks can be read straight
      across against the harmonic above it. Both are drawn per channel, and only for the channels the
      legend row's <strong>L</strong> and <strong>R</strong> show: with one channel the single column
      sits in the middle of the page rather than beside an empty card for the one you are not
      measuring.
    </p>
    <h3>When a harmonic is not where it should be</h3>
    <p>
      The Frequency column of the Harmonics table is where the peak was <em>found</em>, not the
      frequency the order should be at — the analyzer searches a couple of bins either side of each
      harmonic and reports the strongest line it finds there. Normally the two are the same and the
      column reads as confirmation. When they differ, the row's frequency turns amber and gains a
      <strong>*</strong>; hovering it gives the arithmetic, and a line under the table names every
      order affected.
    </p>
    <p>
      <strong>It means one of two things, and they need telling apart.</strong> Either the
      fundamental is not coherent with the record — then each harmonic drifts by its own order
      times the fundamental's error, and the marks grow with order — or something that is not a
      harmonic is sitting near those frequencies and the search has locked onto it instead. In the
      second case the distortion figures taken from those rows are not distortion at all.
      <strong>Other peaks</strong> is what separates them: if the extra lines turn out to be evenly
      spaced at some rate of their own rather than at multiples of your tone, they are
      interference, not the DUT.
    </p>
    <p>
      <strong>The difference is always a whole number of bins</strong> — both frequencies are
      multiples of the bin size, so there is no tolerance to argue about and the hover reads "1 bin
      away" or "2 bins away" exactly. Two bins is as far as it can go, because that is how wide the
      search is. A harmonic that is only noise is not marked: the analyzer puts such a peak back on
      its expected bin rather than letting the search pick the loudest of several noise bins, so a
      mark means a line that was really there.
    </p>
    <p>
      <strong>One mark on its own gets no note, and that is deliberate.</strong> A single displaced
      order is usually the search finding a neighbouring spur, and a sentence every time would be
      furniture. From two marked orders in one reading the note appears, because two is a pattern
      and a pattern is what a comb of interference looks like.
    </p>
    <p>
      The case this was added for is worth knowing, because it is easy to meet and hard to see.
      A USB DAC that damages one sample per USB frame puts a comb of lines at exactly 1 kHz
      intervals into everything it plays. Test at a round 1 kHz and those lines land within a bin
      or two of every harmonic of your tone, and the Harmonics table reports a flat row of
      distortion out to 19 kHz that is nothing of the kind. <strong>Testing a little off a round
      kilohertz — 1234.5 Hz rather than 1000 — separates the two in one measurement</strong>, because
      interference clocked to something else stays where it was while the harmonics move with the
      tone.
    </p>
    <h3>When the fundamental itself is not the tone you are playing</h3>
    <p>
      The same question one level up, and it is marked the same way. The analyzer does not take the
      fundamental from the generator: it looks for <em>the loudest thing in the spectrum above
      200 Hz</em> — or above half the tone being played, whichever is lower, so that a tone under
      200 Hz is still found — and calls that the fundamental. That is the right default, because the analyzer
      also has to measure signals it did not produce — a noise floor with the generator off, a CD
      player, someone else's DAC, a DUT that is oscillating — and because a measured frequency that
      is free to disagree with the one you asked for is a useful fault detector in its own right.
    </p>
    <p>
      But it can pick the wrong peak. When the <strong>Freq Hz</strong> reading is more than about a
      per cent from the frequency the generator is set to, it turns amber and gains a
      <strong>*</strong>, and hovering it names both frequencies. Three things cause it: mains hum
      beating a very quiet signal, a strong interferer, or a fundamental that has been removed
      ahead of the analyzer by an external notch filter or a distortion magnifier.
    </p>
    <p>
      <strong>It matters more than it looks</strong>, because everything else on the screen is
      referred to that peak — the harmonics are counted at multiples of it, so a wrong fundamental
      does not merely make one reading wrong, it makes the whole table a measurement of something
      else. That is the difference between this mark and the harmonic one: a displaced harmonic is a
      row to distrust, a displaced fundamental is a screen to distrust.
    </p>
    <p>
      <strong>Snap to bin does not trigger it</strong>, nor does a split bench's clock offset. A
      "1 kHz" tone really is played and measured at 999.02 Hz at many settings, which is a tenth of a
      per cent — nowhere near the allowance. The mark is for peaks that are a long way off, not near
      misses; the allowance is one per cent of the frequency, or two bins where that is wider, which
      is what keeps a coarse FFT from marking a tone that is merely rounded to the nearest bin.
    </p>
    <p>
      <strong>It only appears for a single plain sine.</strong> Every other stimulus leaves it off,
      because there is nothing unambiguous to compare against: a two-tone pair has two candidates, a
      multitone comb has none, and a chirp, noise or DC has no fundamental at all. It is checked
      against the generator settings on screen rather than against what the generator is doing at
      this instant, so the mark survives <strong>Stop</strong> — which is when you are reading the
      capture, and so when you most need it.
    </p>
    <p>
      <strong>Click a column heading</strong> — Frequency, Level or dBc — to sort either table by
      it. The first click puts the loudest first on the two level columns and the lowest frequency
      first on Frequency; clicking the same heading again reverses it, and a third click returns the
      table to its own natural order: the harmonics by order, the peaks by the strongest-first
      ranking the <strong>Show top</strong> count selects on. That ranking is what the
      <strong>#</strong> column keeps printing however the rows are arranged, so a peak can still be
      identified after a sort. The two tables sort independently, each sort applies to both channels
      at once, and both are saved with the measurement.
    </p>
    <p>
      <strong>Multitone</strong> takes the Harmonics table's place while a Multitone comb plays. With
      every tone's own bins set aside, whatever is left <em>between</em> adjacent tones is the DUT's
      distortion products plus the noise floor, and the table reads it per gap: one row per tone,
      with the tone's level, then the highest line between it and the next tone (frequency, level,
      and dBr — relative to the comb's total RMS, √ΣV², the same reference for every row and for the
      total) and the gap's D+N, the RMS of everything in it. Underneath, <strong>TD+N</strong> is the
      power sum of every resolved gap over the comb, in percent and dB, with how many gaps were
      resolved. The chart marks each resolved gap's highest line with a tick and its dBr. A gap whose
      two tones sit closer than 8 bins at the current FFT size reads <em>unresolved</em>: nothing
      between them can be separated from their own window lobes — at 5 tones per octave the
      bottom of the comb is under 1 Hz apart, which no practical FFT resolves, so the low rows merge
      and are reported as such; a larger FFT resolves lower. Nothing below the first tone or above
      the last is counted, and the analysis band's upper limit bounds the gaps like THD+N's. The
      tones are measured like harmonics (skirt-summed, floor-subtracted); the highest line in a gap
      the same way, with its skirt kept inside the gap; the gap's D+N is the plain integral — it is
      distortion <em>plus noise</em> by definition. Keep <strong>Snap to bin</strong> on: the comb
      is snapped tone by tone, and an unsnapped comb reads its own window sidelobes in every gap —
      about −60 dBr under Hann on a straight wire — as if they were distortion. Saved with the
      result and printed in its report.
    </p>

    <h2>Display panel</h2>
    <p>
      <strong>Level range</strong> and <strong>Frequency range</strong> (the rail's <strong>Level</strong> and <strong>Freq.</strong>) set the spectrum's window.
      One <strong>Autofit</strong>, on the chart's toolbar, fits both: the frequency axis to 10 Hz and
      just past Nyquist for the current sample rate, and the level axis to the highest and lowest
      point plotted with 10 dB of headroom. <strong>From (Hz)</strong> and <strong>To (Hz)</strong>
      are typed, in whole hertz, so any window can be set — 5 to 10 kHz for a tweeter's breakup, 37
      to 250 Hz around a hum — and <code>2k5</code> reads as 2500. A From at or above To is refused
      with a red line naming the other end, and the boxes keep what they had. <strong>Units</strong> picks what the level axis reads:
      <strong>dBV</strong> per bin; <strong>dBV/√Hz</strong>, a noise density, which is the bin's
      power spread over the window's equivalent noise bandwidth (dBV − 10·log₁₀ ENBW, about
      −6.4 dB for Hann at 65536 points and 192 kHz) so a noise floor sits at the same height
      whatever the FFT size — and a tone, which has no density, reads lower on a coarser grid;
      or <strong>dBV/√Hz (input-referred)</strong>, the same less the DUT gain. Switching units
      refits the range. Picking the input-referred unit reveals a <strong>DUT gain</strong> field
      under the dropdown: the DUT's gain in dB from its own input to the analyzer's input, so a
      preamp's output floor reads as the noise at its input. It also divides the
      <strong>Noise in nV/√Hz</strong> chip, which is why the field stays visible once it is
      non-zero even if the axis is switched back to dBV — a hidden field always means 0 dB, and
      nothing on screen is changed by a value you cannot see. Leave it at 0 for a loopback. It is
      saved with the measurement, unlike the load. Note it is not the same as the
      <strong>Ext. gain</strong> on the status bar, which describes an attenuator or probe
      <em>between</em> the DUT's output and the analyzer and corrects every measured level. A history overlay converts with its own window, so two results taken at
      different FFT sizes compare correctly on the density axis. The rail's
      <strong>Display</strong> panel holds the switches — in the rail a checkbox is drawn as an
      on/off switch — that the chart's View menu and legend row also reach: <strong>Thick lines</strong>,
      <strong>Show data points</strong>, <strong>Autofit when measurement done</strong> (off
      unless you turn it on), the <strong>Channels</strong> row, the FFT data, Min/max,
      <strong>Mean</strong>, Peak-hold, Harmonic markers and Weighting curve toggles, and finally four switches that give the
      Spectrogram, Oscilloscope, Harmonics and Other peaks a tab in the results drawer or take it
      away. A new measurement starts with the Oscilloscope and Harmonics on and the Spectrogram and
      Other peaks off; turn them on where you want them, and the choice is saved with the measurement.
      A view turned off is only hidden: what it showed is still there when it is turned back on.
    </p>

    <h2>Annotations</h2>
    <p>
      Notes drawn on a chart work the same way everywhere in the app, and the
      <button type="button" class="manual-link" @click="showPage('charts')">Charts</button> page
      describes them: the styles, the per-chart lists, and what a saved result keeps. Three things
      are this screen's own.
    </p>
    <p>
      A click on the <strong>spectrum</strong> snaps to the nearest peak, so clicking near the third
      harmonic marks exactly it, and the note records the level the cursor readout was showing at
      that moment. No other chart snaps, and a box's edges never do — they are where you put them.
    </p>
    <p>
      This screen has up to three charts, and each keeps its own notes. The results drawer's
      <strong>Annotations</strong> tab lists them in one table, the spectrum's first and, while those
      views are on, the <strong>Spectrogram</strong>'s and the <strong>Oscilloscope</strong>'s under
      their own headings. <strong>+ Add on chart</strong> arms all three: the next click (or, for a
      Box, drag) places the note on whichever chart it lands on. The spectrogram takes only a
      <strong>Rule</strong> down the plot at one frequency; the oscilloscope takes points and regions,
      with the caveat that it refits its axes to every incoming frame, so a note there is worth more
      on a saved capture than on a live one.
    </p>
    <p>
      Measurements annotated with an earlier version may carry a dashed rule down the plot at one
      frequency on the spectrum itself. Those are still drawn, still listed, still editable and
      still printed — the spectrum's own style picker simply no longer offers to add new ones.
    </p>

    <h2>Zooming</h2>
    <p>
      One exception to everything below: while the Annotations tab has armed the chart for a
      <strong>Box</strong>, a drag draws a region instead of zooming. Press <strong>Cancel</strong>
      (where <strong>+ Add on chart</strong> was) or Escape and dragging zooms again. Nothing else about annotations touches the
      zoom — with the chart unarmed, or armed for a Point, a drag zooms exactly as it always did.
    </p>
    <p>
      Drag a rectangle across the spectrum to zoom both axes; a drag that is nearly flat zooms the
      frequency axis alone, and one that is nearly upright the level axis alone. Double-click, or
      press <strong>Reset zoom</strong> on the chart's toolbar, to go back to the full span. To type
      a window instead, use <strong>Set axis</strong>.
    </p>
    <p>
      <strong>A zoom resolves more of the measurement, it does not magnify the picture.</strong>
      Every bin of the analysis is kept — all 32 769 of them at a 65 536-point FFT — and the chart
      only ever draws about 1600 columns of it, so each column stands for however many bins fell
      inside it. That is what the <strong>Min/max</strong> band shows, and why it is widest at the
      top of the band, where a log axis puts hundreds of bins in one column. Zoom in and the same
      1600 columns are spread over the smaller range instead, so the band narrows into separate
      points. Keep going and you reach one bin per column: the band disappears entirely and what
      is left is the raw FFT.
    </p>
    <p>
      This works on a capture that is <strong>stopped</strong> as well as a running one — the full
      trace is kept after Stop — and on a saved result drawn from the History checklist, whose
      stored spectrum is re-read at the window you zoom to. Reloading the page is fine too: the
      stopped capture comes back with its readings, so you can leave a measurement on screen,
      reopen the app later and go on zooming into it. Only the oscilloscope stays empty until the
      next RUN, since no time-domain samples are kept.
    </p>

    <h2>Saving a result</h2>
    <p>
      Stop acquisition first, then press <strong>Save measurement result</strong>: what is on screen
      is what gets stored, together with the metrics, the settings that produced it and a preview.
      <strong>Clear</strong> empties the chart, scope and meters without touching anything saved.
    </p>
    <p>
      The settings stored are the ones the capture was <em>taken</em> with, not the bench as it is
      when you press Save. STOP silences the generator and closes the stream, so a save that read
      the bench afterwards would record a silent generator, the output range a silent generator
      gets and the default sample rate — and a result taken at 48 kHz would then be reported, and
      its bins labelled, as 192 kHz. The sample rate, FFT size and averaging, the generator and its
      filter, both ranges and the drop counters are stamped on the capture as it is analysed and
      saved from there. The load, the averages actually taken and the Other peaks are stored too,
      so a report of the result prints the same power figures and the same tables as the screen.
    </p>
    <p>
      A capture that cannot be fully trusted is <strong>marked</strong> when it is saved: one that
      had dropped audio while it filled, a generator that clipped, fewer averages than were asked
      for, or an input that reached its range's full scale. The history list shows a
      <strong>suspect</strong> chip on such a result, with the reasons on its tooltip; the CSV
      carries them in its header and the report prints them as a line of their own. The capture is
      kept as it is — the mark says what to doubt about it.
    </p>

    <div class="manual-note">
      <p>
        If the status bar shows <strong>dropped</strong> chunks or blocks, the noise floor and THD+N
        on screen are not trustworthy — a dropped chunk splices the sample stream, which smears
        tones and lifts the floor. Re-run the measurement rather than reading through it.
      </p>
      <p>
        A red <strong>input over range</strong> badge in the status bar means the capture on screen
        reached within half a decibel of the input range's full scale, so the analyzer's own input
        may have clipped it — and the distortion of a clipped input lands on exactly the harmonics
        being measured. It is judged on the capture, not the live signal, so it stays while you
        read a stopped capture and goes with the next one that fits. With Ranging on Auto a QA40x
        steps the range up and throws that record away, so it is seen mostly under Manual ranging
        and on a sound card, which has no range to step. It sits beside the
        <strong>generator clipped</strong> badge, which is about the output side.
      </p>
    </div>
  </div>
</template>
