<script setup lang="ts">
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>When something looks wrong</h1>

    <p>
      Almost every surprise on this bench is one of the things below, and most of them are wiring rather
      than anything electronic. Work down the list in order; it is roughly ordered by how often each one
      is the answer.
    </p>

    <h2>The rule that solves half of them</h2>
    <p>
      <strong>Measure a loopback and see whether the problem is still there.</strong> Pull the device out
      of the circuit, put a cable from <strong>OUT L+</strong> straight to <strong>IN L+</strong>, and
      measure. If the fault survives that, it is the analyzer, the cables, the plugs or the room — and
      not the thing you were blaming.
    </p>

    <h2>Nothing happens</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>What you see</th>
          <th>What to do</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Status bar says <strong>offline</strong></td>
          <td>
            No analyzer found. Plug it in, then press <strong>Connect</strong>. The app starts happily
            without one, so this is a normal state and not a crash.
          </td>
        </tr>
        <tr>
          <td>Status bar says <strong>removed</strong></td>
          <td>
            It was unplugged or switched off mid-session. Plug it back in and press Connect; you do not
            need to restart anything.
          </td>
        </tr>
        <tr>
          <td>RUN does nothing visible</td>
          <td>
            Check the generator's <strong>Left</strong> / <strong>Right</strong> tick boxes, and that the
            channel you are measuring is the one you cabled. Driving left and measuring right shows
            nothing but crosstalk.
          </td>
        </tr>
        <tr>
          <td>The chart is empty and the page looks half-loaded</td>
          <td>
            The app was updated while the window was open. Reload the page.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The noise floor is far too high</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>
            Flat and featureless, and it <strong>does not change when the generator is switched off</strong>
          </td>
          <td>
            A missing or loose shorting plug, nine times out of ten. It costs about 33 dB. Check all four,
            including the ones on inputs you are not using, and push them home firmly.
          </td>
        </tr>
        <tr>
          <td>Sharp spikes at 50, 100, 150 Hz</td>
          <td>
            Hum, not noise. Fewer and shorter cables, computer and amplifier on the same socket, laptop on
            battery, lights off. See
            <button type="button" class="manual-link" @click="showPage('guide-noise')">
              Noise, hum and the floor
            </button>.
          </td>
        </tr>
        <tr>
          <td>One channel is much worse than the other, and was not before</td>
          <td>That channel's plug. This is the classic sign that the fault is physical.</td>
        </tr>
        <tr>
          <td>The floor flickers up and down several dB</td>
          <td>
            Nothing is wrong — that is what an unaveraged spectrum does. Turn <strong>Averaging</strong> on.
          </td>
        </tr>
        <tr>
          <td>The floor jumps up 10–20 dB now and then, with no pattern to it</td>
          <td>
            <strong>Look at the shape before you call it noise.</strong> If what appeared is a row of
            evenly spaced spikes — at twice your test frequency, three times, four times, and on up to
            the top of the chart — those are harmonics, not noise, and the thing being measured really
            is distorting. Noise is a ragged carpet with no pattern in it; harmonics march.
          </td>
        </tr>
        <tr>
          <td>…and those spikes are all about the same height, right up to the top</td>
          <td>
            That narrows it a long way. Ordinary analogue trouble — an output stage clipping, a bad
            op-amp, crossover distortion — always makes harmonics that get <em>weaker</em> as you go up,
            and usually favours either the even or the odd ones. A flat row of them, even and odd alike,
            that does not fade out means something is going wrong with the <em>samples</em> rather than
            with the analogue signal: on a sound-card bench, look at the computer's audio path first.
            Tick <strong>Record every acquisition to WAV</strong> in Configuration ▸ Diagnostics, catch
            it once, and look at the recording — the waveform will say in seconds what the spectrum can
            only hint at.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The distortion reading is not believable</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>Enormous — several percent — on something that should be clean</td>
          <td>
            You are clipping something. Either the device is being driven too hard, or its output is
            bigger than the analyzer's input range and the analyzer is clipping. Turn the generator down
            20 dB and see whether the figure improves; if it does, that was it.
          </td>
        </tr>
        <tr>
          <td>Suspiciously good — the same as your loopback figure</td>
          <td>
            You cannot measure distortion below your own floor. If the device reads the same as a plain
            cable, the honest answer is "too low to measure here", not the number on screen.
          </td>
        </tr>
        <tr>
          <td>Gets <em>worse</em> as you turn the level down</td>
          <td>
            Real, and interesting: that is crossover distortion, a bias problem in a transistor output
            stage. Nothing to fix in the app.
          </td>
        </tr>
        <tr>
          <td>THD+N is much worse than THD</td>
          <td>Also normal. The difference is noise; chase the noise, not the distortion.</td>
        </tr>
        <tr>
          <td>THD+N reads hundreds of percent and SNR is negative</td>
          <td>
            You are playing more than one tone — an IMD preset or a multitone. Those figures assume a
            single tone, so the app now marks them <code>n/a</code> instead. The THD and IMD figures beside
            them are still valid.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The levels are wrong by a fixed amount</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>Everything is exactly 20 dB (or 10×) out</td>
          <td>
            A divider in the cable that the app has not been told about, or an
            <strong>Ext. gain</strong> still declared on the status bar from a previous session.
            Those two cancel each other, and one without the other is exactly this symptom. The
            badge is amber whenever a gain is declared, so a glance at the bottom right says which
            of the two it is.
          </td>
        </tr>
        <tr>
          <td>Watts are wrong but volts are right</td>
          <td>
            The <strong>Load (Ω)</strong> box. The app cannot know what your amplifier is driving; it only
            knows what you typed.
          </td>
        </tr>
        <tr>
          <td>The response is upside down, or phase says 180°</td>
          <td>
            The device inverts. Most amplifiers do, it is inaudible, and no measurement here is harmed by
            it.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>A sweep misbehaves</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>It says it will take ten minutes</td>
          <td>
            Too many points, too many averages, or too fine a resolution. The estimate under the settings
            updates as you change them, so adjust until it says something you can live with.
          </td>
        </tr>
        <tr>
          <td>Coherence dips well below 1 in places</td>
          <td>
            Not enough signal there, or too much noise. Drive a little harder, or average more. Where
            coherence is low the curve at that frequency is not to be trusted.
          </td>
        </tr>
        <tr>
          <td>A curve is spiky and hard to read</td>
          <td>Turn <strong>Smoothing</strong> up to 1/12 or 1/6 octave.</td>
        </tr>
        <tr>
          <td>The bandwidth figures look absurd — a few kHz wide</td>
          <td>
            Usually a resonance above the audio band being used as the reference. The app measures the
            corners down from the flat middle by default, which is what you want; check the
            <strong>Reference</strong> setting has not been changed to <strong>Peak</strong>.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>An impedance measurement looks impossible</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>Negative ohms, or a flat line at 180°</td>
          <td>
            <strong>Reference channel</strong> is set to the wrong input — swap it. The app detects this
            and names the other channel in a warning.
          </td>
        </tr>
        <tr>
          <td>Every load reads about minus the reference resistor's value</td>
          <td>
            A calibration standard captured in the wrong fixture state — an "open" that was really a
            short. Recapture both standards, or clear them and measure without.
          </td>
        </tr>
        <tr>
          <td>A resistor reads a few percent off</td>
          <td>
            The value you typed for the reference resistor. Measure it with a meter and use that number.
          </td>
        </tr>
        <tr>
          <td>The bottom of the band is noisy and the phase wanders</td>
          <td>Raise the <strong>calibration level</strong> to 0 dBV and recapture the short.</td>
        </tr>
      </tbody>
    </table>

    <h2>Something to do with the computer</h2>
    <table class="manual-wrap">
      <tbody>
        <tr>
          <td>The status bar shows a non-zero <strong>dropped</strong> count</td>
          <td>
            Samples went missing, so that measurement is not trustworthy — particularly any noise figure.
            Close whatever else is busy on the machine, try another USB port or a powered hub, and measure
            again. If the generator is playing a multitone with a very large number of tones, use fewer
            or a lower sample rate: past a few hundred tones the computer cannot build the signal as
            fast as the analyzer plays it. The count resets at the start of every run, so a fresh zero
            means a clean run.
          </td>
        </tr>
        <tr>
          <td>The status bar says <strong>Database damaged</strong></td>
          <td>
            One of the app's two kinds of file failed its check. If it is the
            <em>configuration</em> database — settings, the recent list, your calibrations — press
            <strong>Repair</strong> on that line: it rebuilds the file from whatever still reads,
            keeps the damaged one beside it, and tells you what it recovered. Restart Tonebench
            afterwards. Your projects are separate files and are untouched. If it is a
            <em>project</em> file instead, there is no Repair button: close the project rather than
            carrying on measuring into it, and keep a copy of the file.
          </td>
        </tr>
        <tr>
          <td>Two browser windows open on the app and they disagree</td>
          <td>
            Some settings are staged in the window you are typing in and pushed to the analyzer from there.
            Use one window.
          </td>
        </tr>
        <tr>
          <td>The analyzer will not open at all until it is power-cycled</td>
          <td>
            Something ended the app abruptly while it was streaming. Unplug the analyzer, plug it back in,
            and close the app with its window's close button or Ctrl+C in future rather than killing it.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>If you need to report it</h2>
    <p>
      <strong>Press the bug button at the top right, while the problem is still on screen.</strong>
      It asks you six questions — what happened, what you expected, what you were doing — and then
      writes a single <code>.zip</code> holding your answers, a picture of the chart, the log file
      and every setting and calibration of your bench. Send that one file. There is nothing to
      collect by hand and nothing to switch on first, and it is worth pressing <em>before</em> you
      stop the measurement: half of what it collects is what the analyzer is doing at that moment,
      and that is gone as soon as you press Stop.
    </p>
    <p>
      If the problem is one that has to be seen to be believed — a trace that jumps, a tone that is
      not the one you asked for — tick <strong>Record every acquisition to WAV</strong> in
      Configuration ▸ Diagnostics, run the measurement again, and tick
      <strong>Recorded audio</strong> in the report as well. Those files are the samples the analyzer
      actually measured and the stimulus it actually played. Untick the recording afterwards: they
      are large.
    </p>
    <p>
      The log on its own is still useful if that is all you want to send: the app keeps one per day
      and records the details as it goes, so the run that went wrong is already in there.
      Configuration ▸ Diagnostics has an <strong>Open log folder</strong> button. (The
      <strong>Detailed logging</strong> tick box above it is what makes the log that detailed. Leave
      it on.)
    </p>
    <p>
      And when a measurement has you stuck, it is often quicker to reproduce it against the
      <strong>Simulator</strong>, where you know exactly what the answer should be. If the simulator does
      it too, it is the settings; if it does not, it is the bench.
    </p>
  </div>
</template>
