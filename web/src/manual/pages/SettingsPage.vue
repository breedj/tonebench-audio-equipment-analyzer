<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Configuration and status bar</h1>

    <h2>Configuration dialog</h2>
    <p>
      The gear button at the top right. Everything in it is global — it applies whichever
      measurement is selected, whichever analyzer is attached, and is not part of any measurement's
      saved settings. The settings that belong to one <em>analyzer</em> are not here: each has its own
      gear on the status bar, beside the Analyzer picker — <strong>QA40x settings</strong> below, and
      <button type="button" class="manual-link" @click="showPage('sound-card')">Using a sound card</button>
      for a card. The measurement band is not here either: it belongs to one measurement, so it sits
      behind the FFT screen's <strong>Metrics</strong> button with the tiles it governs — see
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT spectrum</button>.
    </p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Style</td>
          <td>
            Light, Dark, or Auto to follow the operating system. The charts repaint with it, since
            they are drawn on a canvas rather than styled by the page.
          </td>
        </tr>
        <tr>
          <td>Decay surfaces</td>
          <td>
            How the cumulative spectral decay and the burst decay are drawn. <strong>The 3D
            surface</strong> can be turned and zoomed freely; <strong>Always the flat
            projection</strong> draws the stacked curves instead. The sonogram is drawn flat either
            way, being a colour map. A report carries whichever of the two this picks. Like
            <em>Style</em> above, it is kept for this browser rather than with the bench's settings,
            since it is a choice about how to look at a chart rather than about the measurement.
          </td>
        </tr>
        <tr>
          <td>Capture delay (ms)</td>
          <td>
            How long the device under test is given to settle after <em>every</em> generator change
            before the analysis window starts filling — each point of a THD, stepped-sine or
            stepped-impedance sweep, every stimulus change on the FFT screen, and Run itself. It is
            applied on top of the audio already committed to the DAC when the change was made, which
            the analyzer always discards, and it costs that many milliseconds per point. Raise it for
            a DUT that rings or drifts after a tone step: an output transformer or coupling capacitors
            ring for tens of milliseconds, and without a settle time that ringing sits at the front of
            the first averaged record and shows as a shelf below the tone in the spectrum, reading
            like DC. Around 300 ms clears it on a tube amplifier; 0 disables it. Stored with the
            analyzer's configuration, so every browser tab sees the same value, and recorded with each
            saved result.
          </td>
        </tr>
        <tr>
          <td>Mains frequency</td>
          <td>
            The grid frequency where this bench is — <strong>50 Hz</strong> in most of the world,
            <strong>60 Hz</strong> in North America and parts of Asia. Read by one setting:
            <em>Exclude mains hum</em> on the FFT screen's Weighting panel, which leaves this
            frequency and every harmonic of it out of THD+N, SNR, the band RMS and the noise
            density. It is here rather than with each measurement because it belongs to the wall
            socket: a project file taken from a 60 Hz bench to a 50 Hz one then re-measures on
            50 Hz instead of carrying the sender's grid. Whether a given measurement excludes the
            hum <em>is</em> stored with that measurement, because it changes what its figures mean.
          </td>
        </tr>
        <tr>
          <td>Programmable load</td>
          <td>
            Whether this bench has a <strong>QA451</strong>, and the switch for the whole feature:
            at <strong>None</strong> — the default, because most benches have no such device —
            nothing about a load appears anywhere, and the app never asks the hardware anything.
            Choose <strong>QA451 / QA451B</strong> for a real one or <strong>Simulated</strong> to
            try the screens with nothing attached, and a box appears at the right-hand end of the
            status bar with the controls behind it. See
            <button type="button" @click="showPage('programmable-load')">The programmable load</button>.
          </td>
        </tr>
        <tr>
          <td>Date and time format</td>
          <td>
            How a date and time are written wherever the app puts one on paper: the Screenshot
            dialog's <strong>Add date</strong> line, and a report's <strong>Taken</strong> row and
            <strong>Generated</strong> line. <strong>System</strong> follows this PC's region settings,
            as the app always did; the fixed formats (ISO <code>2026-09-20 14:05</code>,
            day-month-year, month/day/year with AM/PM, and two with the month spelt) read the same
            wherever the document ends up, which is the point of choosing one — a report sent
            abroad should not need its reader to guess whether 09/10 is September or October. Each
            row of the dropdown shows the current time in that format.
          </td>
        </tr>
        <tr>
          <td>Panel shortcuts</td>
          <td>
            The key held with a digit, 1 to 9, to open the buttons of a measurement screen's panel
            rail in order — <strong>Alt</strong> (the default) or <strong>Ctrl</strong>. Alt+digit
            sits under the hand on most keyboard layouts, including those whose top row types
            accents rather than digits; Ctrl+digit is also the browser's own switch-to-tab shortcut,
            and on Linux Firefox so is Alt+digit, so pick whichever one your browser leaves free.
          </td>
        </tr>
        <tr>
          <td>Check for updates</td>
          <td>
            Periodically checks for a newer release and shows a dismissible banner. It never
            installs anything, and fails silently on a machine with no internet access.
          </td>
        </tr>
        <tr>
          <td>Show welcome page on startup</td>
          <td>
            Ticked, the app starts on the welcome screen with its list of recent projects. Unticked,
            it opens the project that was open last time — if that file still exists; otherwise the
            welcome screen. The same setting is on the welcome screen itself.
          </td>
        </tr>
        <tr>
          <td>Autosave measurement settings</td>
          <td>
            Ticked, every change to the selected measurement's settings — a generator level, an axis
            range, a note — is written into it a moment after it is made, so the measurement's
            <strong>Save</strong> button never needs pressing and switching measurements never asks
            about unsaved changes. It is ticked by default; unticked, changes wait for Save and the red
            dot says so. Either way <strong>Save as…</strong> still makes a copy, and saving a
            <em>result</em> is always a separate, deliberate step.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>QA40x settings</h2>
    <p>
      The gear beside the status bar's <strong>Analyzer</strong> picker, in the same place the sound
      card's settings live. Both of these were on Configuration's Acquisition tab until October 2026
      and moved here for one reason: neither is global. The experimental rate is a statement about
      what <em>this</em> converter does, and the step-down delay is a register in this device's own
      ranger — on a sound-card bench there is no ranger at all, and the field used to appear and
      disappear with the hardware inside a dialog whose first line says nothing in it depends on the
      device. Both are stored with the bench and survive a restart; neither is part of a
      measurement's saved settings. The simulator shows this dialog too,
      because it mirrors the QA403's rate limits; its own ranging is done by the app rather than by
      a register, and it takes the same step-down delay this field sets.
    </p>
    <p>
      The <strong>Connected analyzer</strong> card at the top names the open device, its serial
      number and its firmware version, which are read once when it is connected. The sound card's
      own settings dialog carries the same card: a card has no serial number, so that row is left
      out, and what it shows as <strong>Audio library</strong> is the version of PortAudio, the
      library the app reaches the card through.
    </p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Allow 384 kHz sample rate</td>
          <td>
            Adds <strong>384 kHz</strong> to the FFT screen's <strong>Sample rate</strong> list, and
            with it a 200 kHz entry in that screen's frequency <strong>To</strong> list, since the
            spectrum now reaches 192 kHz. Off by default — and <strong>only for an analyzer that is
            also the generator</strong>: a QA40x used as half of a
            <strong>Split (two devices)</strong> bench offers 384 kHz whether or not this is
            ticked, because there the stimulus comes from the other device and the DAC this setting
            protects is not in the path.
            <strong>What it is for:</strong> capturing a signal something <em>else</em> is driving —
            an ultrasonic source, a switching supply's residue, a transmitter, anything whose content
            runs past the 96 kHz a 192 kHz capture can show. Everything the FFT screen measures from
            an input works normally at it: the spectrum, the spectrogram, the noise figures, the
            harmonics table.
            <strong>What it is not for:</strong> anything that needs this analyzer's own generator.
            <strong>The generator cannot be used at 384 kHz</strong>, so there is no loopback, no THD
            of your own tone, and no sweep — the sweep screens never offer the rate in the first
            place. Select it on the FFT screen and the Generator panel steps aside and says so,
            keeping whatever you had set up: both outputs stay silent until you choose a lower rate,
            when the stimulus comes back exactly as it was. Drive the DUT from an external generator
            and measure its output here.
            <strong>Why the generator is refused</strong> — measured on a QA403 here rather than
            assumed, since QuantAsylum does not document this rate at all. The ADC really does run at
            it: frames arrive at 382.7 kHz against the 384 kHz asked for, the input stage's own
            1–20 kHz noise reads within 0.05 dB of its 192 kHz figure, and two minutes of capture
            drops nothing — these are samples from that converter running faster, not padded or
            repeated. The DAC does not. A −6 dBV tone comes back at −18.7 dBV with about 44 %
            distortion, against −6.6 dBV and 0.0005 % at 192 kHz over the same cable, and the near-DC
            rubbish in it cycles the analyzer's own output protection relay — which a software stop
            does not clear; the device needs a power cycle. That is why playing a tone here is
            refused outright rather than allowed with a warning.
            <strong>The extra reach is real.</strong> Measured with an external generator driving the
            input, the analyzer's input path is flat to within about 1.2 dB out to 180 kHz and falls
            through −3 dB at about 189 kHz, which is the ADC's digital brick wall just under the
            192 kHz Nyquist of this rate — there is no analog corner in the way. A loopback says
            otherwise (32 dB down at 120 kHz) only because a loopback includes the generator, whose
            reconstruction filter accounts for essentially all of that. So at 384 kHz you really can
            look at content up to about 180 kHz, which is exactly what this rate is for; see
            <button type="button" class="manual-link" @click="showPage('analyzer-specs')">
              The analyzer’s own figures</button>
            for the three curves side by side. What it does <em>not</em> buy is reach on an ordinary
            measurement, because those are driven by the generator that cannot go there.
            A measurement saved at 384 kHz cannot be re-run with this unticked — it is refused, with a
            message saying so, rather than quietly measured at another rate.
          </td>
        </tr>
        <tr>
          <td>Auto-range step-down delay (ms)</td>
          <td>
            How long a peak must stay under-range before the input range steps down to a more
            sensitive setting. Higher values ride out an amplitude-modulated signal — two close
            tones beating, for instance — without chasing every dip; lower values react faster to a
            genuinely quieter signal. 1000 ms by default. It is written straight into the
            analyzer's own ranger <em>and</em> stored with the bench, so it is applied again to
            whichever analyzer opens next — on a restart or after switching analyzers. (It was not
            stored until October 2026, and went back to 1000 ms every time the app started.) Shown
            only while an analyzer with a ranger of its own is selected: a sound card has none, and
            on the simulator the ranging is done by the browser.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Diagnostics</h2>
    <p>
      The last tab of the Configuration dialog, and what to reach for when something looks wrong.
      All three write into folders under the app's own data directory
      (<code>%LOCALAPPDATA%\Tonebench</code> on Windows, <code>~/.local/share/Tonebench</code> on Linux,
      <code>~/Library/Application Support/Tonebench</code> on macOS),
      and each has a button that opens its folder in the file manager — so "send me the files"
      needs no path typed.
    </p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Detailed logging</td>
          <td>
            The app always keeps a log, one file per day, in the folder shown under the checkbox.
            Ticked, that log also records every request the app handles with its outcome and timing,
            and the device layer's own debug lines — the record needed to work out what went wrong
            from the file alone. <strong>It is ticked by default</strong>, because the faults worth
            reporting here are intermittent: a dropped USB chunk or a stalled transfer pump is
            noticed <em>after</em> the run that showed it, and an ordinary log cannot answer for one
            that has already happened. Untick it on a bench that would rather not have a line per
            request; the setting survives a restart either way. When you report a problem, send the
            day's file from this folder.
          </td>
        </tr>
        <tr>
          <td>Record every acquisition to WAV</td>
          <td>
            Writes each acquisition — one Run, or one whole sweep — as two 32-bit float WAV files in
            volts, plus a small JSON file naming the analyzer, the settings and everything that
            happened during the run. The <code>-in</code> file is what the analyzer digitized; the
            <code>-out</code> file is the stimulus the generator was asked to play. Unticked by
            default, because at 192 kHz stereo each direction grows 1.5 MB per second: each file
            stops at the cap beside the checkbox (256 MB, about 2.8 minutes, and the log says when a
            file was cut short) and only the newest ten recordings are kept. Float and unnormalised,
            so an audio editor's own amplitude readout is directly comparable to this app's dBV.
            <strong>At 384 kHz that cap is only 83 seconds</strong>, so raise it before a long
            capture. If the JSON reports <em>dropped buffers</em>, that recording's file has a splice
            in it — audio missing, with the two sides joined — and the figure is for that recording
            alone; the measurement itself is unaffected, because what is recorded is a copy.
          </td>
        </tr>
        <tr>
          <td>Capture suspect records</td>
          <td>
            Logs one row per analysed record to a CSV, and saves the <em>samples</em> of any record
            whose noise floor jumps clear of its own recent baseline (6 dB by default, beside the
            checkbox) or that contains a held-constant span — a gap in the generator output.
            It is the waveform that tells a splice, a single bad sample and a genuinely noisy DUT
            apart; in a spectrum all three look the same. Unticked, and unlike the other two it
            resets when the app restarts, since it writes a row for every record analysed.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      One thing the recording cannot show, and it is worth knowing before reading one: the
      <code>-out</code> file holds what the generator was <em>asked</em> to play, which is always
      continuous. A gap in what the DAC actually played — a USB transfer that arrived late — is
      absent from that file by construction. It shows up in the log instead, as a
      <code>generator output gap</code> line and in the transfer summary at the end of each stream,
      and on the way back in as a held-constant span that <strong>Capture suspect records</strong>
      catches.
    </p>
    <p>
      The log also carries <code>transfer ran late</code> lines, at information level, and those are
      the ordinary case rather than a fault: a USB transfer arrived a few milliseconds late and the
      queue of audio held ahead of the DAC — 128 ms of it — covered the delay, so the generator
      output was not interrupted and nothing was lost. Each line says so in words. Only a
      <code>generator output gap</code> means audio really failed to reach the DAC, and only that is
      logged as a warning.
    </p>

    <h2>Status bar</h2>
    <p>Along the bottom of the window, left to right.</p>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th>Means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Green dot + name</td>
          <td>A QA403 is open and ready. Its serial number and firmware version are in the <strong>QA40x settings</strong> dialog, behind the gear beside the analyzer picker.</td>
        </tr>
        <tr>
          <td>Rail voltage, current, temperature</td>
          <td>
            <p>
              The analyzer's own housekeeping sensors, read from the unit: its USB supply rail in
              volts, what it is drawing from that rail, and its internal temperature. Nothing here
              measures anything on the bench — a rail sagging well below 5&nbsp;V points at the
              cable or the port rather than at the DUT. QuantAsylum's own software shows a fourth
              figure, <strong>ISO Current</strong>, as <code>---</code> on a QA403; the register
              behind it answers a fixed number rather than a measurement on this model, so it is
              left out here instead of being printed.
            </p>
            <p>
              Reading them needs the same control channel the samples do not use, so they are
              refreshed about once a second while the analyzer is idle and <strong>left alone for
              the length of an acquisition</strong> — during a measurement the row dims and holds
              the last reading. A QA403 that is offline keeps the row and shows a dash in each
              place, so nothing on the bar moves while a cable is out; an analyzer that has no
              sensors at all — the simulator, a sound card — shows none, only its name.
            </p>
          </td>
        </tr>
        <tr>
          <td>offline</td>
          <td>
            No device found. The app starts fine without one, so this is a normal state; press
            <strong>Connect</strong> after plugging one in.
          </td>
        </tr>
        <tr>
          <td>removed</td>
          <td>
            The QA403 stopped responding — unplugged or powered off mid-session. Plug it back in and
            press Connect; no restart is needed.
          </td>
        </tr>
        <tr>
          <td>Analyzer</td>
          <td>
            <p>
              Which analyzer to use: the real <strong>QA40x</strong> over USB — a QA403 or a QA402,
              whichever answers — or the
              <strong>Simulator</strong>. This is a live switch, not a restart —
              <code>--simulate</code> now only picks which one the app <em>starts</em> on.
            </p>
            <p>
              Switching brings the current analyzer all the way down before standing the other up:
              the transfer pump is joined, streaming is stopped and the USB handle released, in that
              order. Skipping any of it is what leaves a QA403 needing a power cycle, so the selector
              is <strong>unavailable while a measurement is running</strong> — stop it first. The
              generator is silenced by the switch either way.
            </p>
            <p>
              The simulator's own controls beside it — <strong>Noise</strong>, <strong>Hum</strong>,
              <strong>Harmonics</strong> and <strong>DUT</strong> — stay live throughout,
              deliberately: changing the DUT while a live spectrum is running shows the difference
              immediately, which is the clearest thing the simulator can demonstrate. Changing one
              part-way through a <em>sweep</em> will quietly give you a result measured under two
              different conditions, so don't. <strong>Noise</strong> (a −150 dBV/√Hz white floor with
              a little 1/f rise) and <strong>Harmonics</strong> (a fixed 0.51 % stack on every
              generator tone, level-independent) start <strong>checked</strong>;
              <strong>Hum</strong> (50 Hz and two harmonics) starts unchecked, being a fault to
              demonstrate rather than a property of a working bench. Noise is on because a bench with
              <em>no</em> noise is not a clean one but an impossible one: a stopband bin then comes
              out exactly zero, with a coherence of 1.0 and a meaningless phase, and the complex-plane
              views spend their floors cleaning up after it. <strong>Harmonics</strong> is greyed out
              under a nonlinear amplifier model, which drops the stack whatever the box says.
            </p>
            <p>
              Selecting the QA40x with none attached is not an error: the session simply ends up
              disconnected, exactly as it does when the app starts with nothing plugged in, and
              <strong>Connect</strong> picks it up when you attach one.
            </p>
          </td>
        </tr>
        <tr>
          <td>Gear, beside Analyzer</td>
          <td>
            That analyzer's own settings: <strong>QA40x settings</strong> under the QA40x and the
            simulator, and the sound card's card picker and calibration under a card. It follows the
            analyzer that is <em>selected</em> rather than one that is connected, so a setting can be
            made before the hardware is up — and under the QA40x one of them (the sample rate)
            decides what the FFT screen offers in the first place.
          </td>
        </tr>
        <tr>
          <td>Simulated</td>
          <td>
            No hardware in the loop: signals are synthesized with a known amplitude, distortion and
            noise floor. The two checkboxes beside it add a simulated noise floor and simulated
            50 Hz mains hum to the synthetic DUT.
          </td>
        </tr>
        <tr>
          <td>DUT (simulator only)</td>
          <td>
            <p>
              What the simulator pretends is patched between its generator and its input. The
              default, <strong>Straight wire</strong>, has no frequency response and no memory —
              which is fine for a spectrum and shows nothing at all on the measurements whose whole
              subject is what a device does over <em>time</em>: the impulse response is a single
              spike, the gated magnitude is a straight line, and both decay surfaces are empty.
            </p>
            <p>
              <strong>Tube amp</strong> is a push-pull valve amplifier with an output transformer:
              flat through the audio band, rolled off at both ends, with the transformer's own
              resonance about 4 dB up at 38 kHz. That sits above 24 kHz, so it only appears in its
              true place with the frequency span set to 96 kHz — which is the argument for measuring
              an amplifier at 192 kHz, in one picture. Its own page under <em>Simulator</em> gives
              the settings and expected result of every measurement against it.
            </p>
            <p>
              <strong>Loudspeaker</strong> is a two-way speaker in a room: a sealed-box roll-off, a
              cabinet panel resonance at 230 Hz that rings for a long time, a cone breakup peak at
              4.2 kHz, and a wall reflection 3 ms behind the direct sound. It is the model to use
              when demonstrating the impulse-response screen — the reflection is what the display
              gate removes, and the two resonances are what the decay surfaces show.
            </p>
            <p>
              <strong>Bandpass</strong> is a single second-order bandpass at 1 kHz with a Q of 20 —
              50 Hz wide, unity at the centre, and nothing else in the path. It is the one model
              whose decay you can work out on paper: a second-order resonance loses 27.29 / Q dB per
              period of its own centre frequency, which here is 1.36 dB. Point a burst decay at it
              and that is the slope it must draw; measured through the app it reads 1.369. Use it to
              check the analysis, not to demonstrate a device.
            </p>
            <p>
              <strong>Marginally stable</strong> is an amplifier that has almost run out of phase
              margin: flat, with a single Q-500 resonance at 1 kHz that rings for about a third of a
              second. Nothing about it is unstable — but a thirty-period burst decay falls barely
              1.6 dB, so the ridge simply refuses to die. On a magnitude plot it is a peak like any
              other, which is the whole argument for having decay charts.
            </p>
            <p>
              <strong>Oscillating</strong> has gone the rest of the way: its poles sit outside the
              unit circle and it sings on its own, clipping against a ±0.5 V rail at about 1010 Hz.
              It takes a second or so to wind up from rest, as a real oscillator does. This is the
              only model whose output is <em>not</em> a response to its input, and that is what it is
              for: sweep deconvolution smears a free-running tone across the whole record, coherence
              collapses, and the output-level probe chases a signal the generator is not producing.
              Expect every measurement to be wrong — that is the demonstration.
            </p>
            <p>
              <strong>Phono stage (RIAA)</strong> is a phono preamplifier: the RIAA playback curve,
              0 dB at 1 kHz, +19.3 dB at 20 Hz and −19.6 dB at 20 kHz. It is the one DUT that is
              <em>not</em> unity across the band — the curve is only recognisable referenced to
              1 kHz — so a loud tone at the bottom of the band comes back nearly ten times larger
              than it went in and can meet the input range's clip; the frequency-response and
              stepped-sine screens range for it, the spectrum screen does not. It is the model for
              the two Bode screens.
            </p>
            <p>
              <strong>DSP processor (12 ms)</strong> is a digital processor: a fourth-order low-pass
              at 20 kHz and 12 ms of latency, 576 samples at 48 kHz. It is the only model with a
              real delay. Every other one answers within a sample, so the frequency-response
              screen's <em>removed N sample delay</em> readout was never more than the chirp's
              arbitrary rotation and the impulse response's peak was always at zero; this one puts
              the impulse 12 ms in.
            </p>
            <p>
              The next four are the <strong>nonlinear amplifiers</strong>, and they exist for the
              two THD sweeps. Every model above is linear, so it reads 0.000 % THD — or, with the
              status bar's <strong>Harmonics</strong> box ticked, the fixed harmonic stack that box
              adds to the <em>generator</em>: the same −46 dBc second harmonic at 1 mV and at 1 V,
              on both channels, under which a THD-vs-amplitude sweep is a flat line whatever the
              DUT. Selecting any nonlinear model switches that stack off whatever the box says: the
              left channel carries only what the model does to the signal, and the right channel is
              the clean generator tap a real bench has. (The box's setting comes back into force
              when you select a linear model again.) It also
              gives the chirp's <em>gate the sweep's harmonic packets</em> option something to
              remove, which no linear model can.
            </p>
            <p>
              <strong>SE triode</strong> is a single-ended triode stage: a soft asymmetric transfer
              curve whose second harmonic climbs exactly 1 dB per dB of drive — 0.5 % at 1 V peak.
              On a THD-vs-amplitude sweep from 1 mV to 1 V that is a straight line, which is the
              single-ended signature. It is also the nonlinear model whose answer is on paper:
              H2 = k2·A/2 and H3 = k3·A²/4 with k2 = 0.01 and k3 = 0.002 and A the peak drive.
            </p>
            <p>
              <strong>Class AB (crossover)</strong> is an output stage biased a little cold: a
              20 mV-wide gain notch at zero that every half-cycle passes through twice. Its
              signature is that distortion gets <em>worse</em> as the level falls — the notch is a
              fixed width, so a smaller signal spends more of its cycle inside it — peaking at
              a few percent near −33 dBV. Below that the whole signal fits inside the notch,
              where the stage is merely linear at reduced gain, and THD falls again: the amplitude
              sweep draws a hump. Odd harmonics only, and unity gain at any ordinary level.
            </p>
            <p>
              <strong>Solid state (clips at −3 dBV)</strong> is nearly distortionless — a cubic
              term at about −100 dBc at 1 V — until it meets a ±1 V supply rail and clips with a
              short knee. That is the classic THD-versus-power plot: a flat floor and then a wall,
              placed so the default 1 mV–1 V amplitude sweep reaches it exactly at its top.
            </p>
            <p>
              <strong>Output transformer (saturating)</strong> has a flat response and a core that
              saturates: the flux — the signal integrated below 30 Hz — is limited, so third-harmonic
              distortion rises 18 dB per octave towards the bottom of the band, about 3 % at 20 Hz
              for 1 V peak and gone by 200 Hz. It is the model for a THD-vs-<em>frequency</em>
              sweep, and the curve every transformer-coupled amplifier draws in real life.
            </p>
            <p>
              The DUT is on the <strong>left input only</strong>, as you would wire the bench: left
              measures the device, right taps the generator as a reference. That is what keeps the
              impulse response's <em>right input channel</em> reference mode meaningful in
              simulation. Every model but the phono stage is unity gain in its passband, so
              switching one on changes the shape of what comes back and not its level. The
              <strong>Impedance fixtures</strong> group at the bottom of the list is described on the
              impedance screen's own page.
            </p>
          </td>
        </tr>
        <tr>
          <td>Database damaged</td>
          <td>
            A database file failed its integrity check — the project file when it was opened, or the
            configuration database at startup. The app keeps running, and the line underneath says
            which file it is and what is in it.
            <br /><br />
            <strong>The configuration database</strong> —
            <code>tonebench-config.db</code> in the app's data folder (see above) — holds your
            settings, the recent-projects list and the loopback and impedance-fixture calibrations.
            Your projects are separate files and are not affected. The line carries a
            <strong>Repair</strong> button: it copies everything that still reads into a fresh file,
            keeps the damaged one beside it as <code>corrupt-&lt;date&gt;-tonebench-config.db</code>,
            and checks the result. Nothing is deleted. It reports how many rows it recovered and how
            many could not be read, and you then <strong>restart Tonebench</strong>, because the
            settings in use were loaded from the damaged file when the app started.
            <br /><br />
            <strong>A project file</strong> holds measurements and has no repair here. Every result
            outside the damaged pages still opens and new saves usually still work, but a result
            whose data sits on a damaged page does not — so close the project rather than carrying
            on, and keep a copy of the file before anything else. Rebuilding it is the same
            procedure by hand: every readable row copied into a fresh database, only the damaged
            rows lost.
          </td>
        </tr>
        <tr>
          <td>Acquiring</td>
          <td>A measurement is running.</td>
        </tr>
        <tr>
          <td>n dropped / n blocks dropped</td>
          <td>
            This PC fell behind the analyzer. <strong>n dropped</strong> counts USB transfers it did
            not collect in time; <strong>n blocks dropped</strong> counts samples it collected and
            then could not analyse in time. Neither is a fault in the analyzer, and the usual cause
            is other load competing for CPU — a build, a test run, other applications, several open
            views of this app. Each dropped chunk or block is a hole in the sample stream, which
            splices the record being analysed: it smears tones into skirts and lifts the broadband
            floor, so the noise floor, THD+N and SNR are the readings it ruins first. These appear
            only when it happens, because it should not: treat any non-zero count as "the numbers on
            screen are wrong" and re-run the measurement with the machine otherwise idle. The log
            records both counts at the end of every acquisition, in seconds of audio lost as well as
            blocks.
          </td>
        </tr>
        <tr>
          <td>generator clipped</td>
          <td>
            At some point during this run the generator asked for more than the output range could
            deliver, so part of what reached the DUT was clipped — and a clipped stimulus carries
            distortion of its own, which on the distortion screens is the very quantity being
            plotted. Lower the generator level, bypass a filter chain that is raising the peak, or
            widen the output range if you have pinned it. The output range readout itself turns red
            while a clipping stimulus is actually playing.
            <p>
              <strong>How long it stays depends on what is on screen.</strong> On a live FFT
              display it goes as soon as the stimulus stops clipping: changing the generator
              flushes the analysis window, so within a record nothing being drawn came from before
              the change. After a <strong>sweep</strong>, or a run you have stopped, it stays until
              the next run starts — a sweep sets a level per point, so the loud ones can overrun the
              DAC and be gone again long before the curve is finished, and the curve on screen is
              still the one they were measured into.
            </p>
          </td>
        </tr>
        <tr>
          <td>Load</td>
          <td>
            <p>
              The programmable load, and the only item on this bar that is not about the analyzer.
              <strong>It is not there at all</strong> unless a load has been chosen in
              Configuration ▸ Acquisition. The pill reads the model, the engaged load, the DUT
              supply, both heatsink temperatures and the DUT current, and clicking it opens the
              controls.
            </p>
            <p>
              Its border says how things stand: grey with nothing engaged, green with a load across
              the amplifier, amber for a hot heatsink or firmware behind what the vendor's own
              application expects, and red when it is not connected or an over-current has latched —
              which no command can clear, only unplugging its USB. Full details in
              <button type="button" @click="showPage('programmable-load')">The programmable load</button>.
            </p>
          </td>
        </tr>
        <tr>
          <td>Ranging</td>
          <td>
            Who picks the two analog ranges. <strong>Auto</strong> is the default and is what a
            measurement wants: the input range tracks the signal and the output range follows the
            generator amplitude. <strong>Manual</strong> pins both to whatever the two dropdowns
            beside it say, and nothing moves them — not Run, not a stimulus change, not the
            device's own ranger. One mode for both ranges because they are the two ends of the same
            analog path and the reasons to pin either are the same reason. It is not saved: every
            launch starts on Auto, because an app that came up pinned would silently clip or
            under-range the first thing plugged into it.
          </td>
        </tr>
        <tr>
          <td>Attenuation</td>
          <td>
            The input range in use — a readout under Auto, a dropdown under Manual. It sets both the
            clipping point and the input-referred noise floor, and a range the signal sits closer to
            full scale on also distorts more: measured on a QA403 in loopback, an 8.6 dBV tone reads
            H3 at −122 dBc on the 12 dBV range and −127 dBc on the 18 dBV one, with the noise floor
            1.7 dB the other way (−144.3 against −142.6 dBV/√Hz). Auto keeps 5 dB of headroom, which
            for that tone chooses 18 dBV; QuantAsylum's own software keeps about 3 and chooses 12.
            Neither is wrong, but they do not read the same — so pin the range when you are
            comparing this app against another analyzer, or against your own earlier measurement.
            The clip backstop that can override a chosen range sits 2 dB above that headroom, so a
            steady signal Auto has parked is never sitting on the boundary: an Attenuation readout
            that steps up during a measurement means the signal genuinely got louder.
          </td>
        </tr>
        <tr>
          <td>Output range</td>
          <td>
            The output attenuator in use — again a readout under Auto and a dropdown under Manual.
            It is an analog attenuator whose setting sets the DAC's noise floor, so Auto picks the
            lowest range with enough headroom rather than parking on the widest. This is also why
            the measured noise floor can step when you change the generator level across one of its
            boundaries — that is the attenuator changing, not the DSP. Pinned, a level the range
            cannot carry turns the readout red and adds <strong>clipping</strong>: the DAC is being
            asked for more than full scale, so what reaches the DUT is a clipped tone. Nothing else
            on screen says so — the generator panel still reads the level you asked for.
          </td>
        </tr>
        <tr>
          <td>unbal / bal</td>
          <td>
            The chip at the end of the Output range box: how the DUT is cabled to the generator.
            <strong>Unbalanced</strong>, the default, means the DUT is driven from OUT+ and every
            generator level is the voltage on OUT+. <strong>Balanced</strong> means the DUT is driven
            from both OUT+ and OUT−: the − connector carries the same signal inverted, so the DUT sees
            twice the voltage, 6.02 dB more. With Balanced set, every level you type is the voltage
            between the two legs and the analyzer plays half of it on each, so the level box, the Gain
            tile and every sweep's level axis stay true to what the DUT receives, and the ceiling rises
            from +18 to +24 dBV. One switch for both channels, remembered across restarts and saved
            with each result. Click the chip to change it; it is refused while the generator is
            playing (the change would step the DUT's drive by 6 dB) and while a measurement runs. A
            sound card has no − outputs and shows no chip.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Keyboard and window</h2>
    <ul>
      <li><strong>Escape</strong> closes any dialog, including this manual.</li>
      <li>
        The app is an ordinary browser tab: it can be reloaded, bookmarked and zoomed with the
        browser's own controls, and closing it does not stop the server or the device.
      </li>
      <li>
        Closing the console window the app was started from does shut everything down cleanly — wait
        for it rather than killing the process, which is what leaves a QA403 needing a power cycle.
      </li>
    </ul>
  </div>
</template>
