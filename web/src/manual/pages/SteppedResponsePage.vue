<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Stepped sine response</h1>

    <p>
      The same level, gain and phase curves as the chirp measurement, acquired one tone at a time.
      It takes minutes rather than seconds, and in exchange nothing else is playing while each point
      is measured — one steady sine, settled, captured, recorded, and only then the next.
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

    <h2>When to prefer it over the chirp</h2>
    <ul>
      <li>
        <strong>The DUT behaves differently under a wideband signal.</strong> Anything with a
        limiter, a compressor, a protection circuit, or a transformer near saturation responds to
        the whole sweep at once; a stepped sine asks it one question at a time.
      </li>
      <li>
        <strong>You want a result with no deconvolution in it.</strong> Each point is a plain
        single-tone measurement, so the distortion artefacts that a deconvolved sweep folds back
        into the record cannot occur here at all.
      </li>
      <li>
        <strong>You need one specific frequency measured properly</strong> rather than a bin near
        it — every point is a tone placed exactly where you asked.
      </li>
    </ul>
    <p>
      For everything else the chirp is faster and finer, and its results are stored and drawn by the
      same code, so the two are directly comparable and can be overlaid on one chart.
    </p>

    <h2>Running it</h2>
    <p>
      One button, in the bar above the chart right after the measurement's name: <strong>Run sweep</strong>, which walks
      the points once and stops.
      <strong>Stop</strong> ends it early and keeps what was measured. There is no repeat-until-stopped
      mode, because a run of minutes is not something anyone wants looping.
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
      Every point also checks that the tone it played came back on the left input, the DUT's output:
      its bin has to stand 10 dB clear of the bins beside it. Without that check a DUT that is not
      connected draws a smooth, believable curve of the analyzer's own noise floor. A point with no
      tone is measured once more, and not again while the tone stays missing, then kept and named on
      the amber line — the reading there is the floor, so either nothing is connected or the DUT's
      response is below the floor at that frequency. This measurement never stops on it: a high-pass
      swept from inside its stopband reads the floor at its first points exactly as an unplugged DUT
      does.
    </p>

    <h3>How long it takes</h3>
    <p>
      The estimate under the settings counts what a point does: the capture delay and the audio
      still queued for the DAC, the record the tone change arms (thrown away, because it still holds
      part of the previous tone), the averages, and the probe at 1 kHz before the first point. Once
      two points have been measured, the chart's status strip adds how long is left — "about 2 min left" —
      from how long the points so far have actually taken. With <strong>Adaptive resolution</strong>
      on, a point at 20 Hz takes many times as long as one at 20 kHz, so the points are weighed by
      their own predicted length rather than counted alike: otherwise the slow bottom of the band
      would make the rest of the run look twice as long as it is. On the simulator a ten-point
      run took 19.1 s against an estimate of 18.9 s.
    </p>

    <h3>The amber line</h3>
    <p>
      The line under the chart appears the moment something is worth saying, not when the run ends,
      and it is saved with the result — so it is on the CSV's <code># warning:</code> line and in the
      report too. Besides the points named above it says when the output-level probe could not reach
      the level asked for (out of passes, or with the generator at its ceiling), and when the
      generator clipped at any point of the run.
    </p>

    <h2>Stepped sweep settings</h2>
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
          <td>
            The frequency range, stepped upward. Anything above 98% of Nyquist is dropped, and the
            panel warns when that will truncate the run.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>
            Point density. Every point is its own capture, so this is the dominant cost of the
            measurement — the estimate underneath is worth reading before pressing Run sweep.
          </td>
        </tr>
        <tr>
          <td>Level mode</td>
          <td>
            <strong>Generator voltage</strong> holds the drive constant. The two output modes probe
            at 1 kHz first and solve for the generator level that reaches the target at the DUT's
            output. A generator level above what your bench can play is refused before the run starts.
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
          <td>Generator channels</td>
          <td>
            Which outputs play the tone. Both inputs are always analysed, because the gain trace is
            a ratio between them and the two have to come from one capture. The right box locks on
            while the right input is the reference — it has to be fed the signal it is compared
            against.
          </td>
        </tr>
        <tr>
          <td>Right channel is reference</td>
          <td>
            Loop the right output back to the right input and compare the two. This is what makes
            gain a real transfer function and gives it a phase; without it, gain is the left
            channel's own level shifted by the drive, and there is no phase to report at all.
          </td>
        </tr>
        <tr>
          <td>Averages per point</td>
          <td>How many records are averaged before a point is recorded, at a proportional cost in time.</td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            Sizes the FFT per point and picks the sample rate from the top of the range. This
            measurement reads only the tone and no harmonics, so a 20 kHz run needs 48 kHz rather
            than 192 kHz — a quarter of the work. The rates it chooses among are
            <strong>your bench's</strong>: the ones your analyzer can both capture and play, so a
            split reaching 384 kHz sweeps up to 188 kHz where one stopping at 192 kHz stops at
            94 kHz. Note it is both halves that decide — a QA403 captures at 384 kHz but only plays
            to 192, so on its own it keeps the lower ceiling however it is configured. Turn it off
            for a fixed record comparable with a THD sweep: 192 kHz and 131072 points where your
            bench has 192 kHz, otherwise the same 1.465 Hz bin at a rate it does have. The line
            underneath states what will be used, and <strong>End (Hz)</strong> warns when it is
            above what the bench can reach.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      What the ±1 dB and −3 dB corners are measured down from is set at the top of the
      <strong>Measurements</strong> panel, not here: the same control, the same default and the
      same reasoning as the chirp measurement's, and changed after the sweep it re-finds the corners
      of the points already on screen — see
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        Frequency response
      </button>.
    </p>

    <h2>What the views show</h2>
    <p>
      Exactly the chirp measurement's views, since both produce the same curves: the Bode chart with
      its FR (dBV) and Gain (dB) views, phase, the ±1 dB and −3 dB bandwidth markers, the
      Measurements panel with the corners and bandwidth, and — when the right channel is the
      reference — the Nyquist and Nichols projections with their Stability and Poles-and-zeros
      panels. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        Frequency response
      </button>
      for what each of those means, and
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">the Nyquist view</button>,
      <button type="button" class="manual-link" @click="showPage('view-nichols')">the Nichols view</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">the pole–zero map</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">the |H(s)| surface</button>
      for the four projections in detail. One difference there: a stepped run removes no bulk
      delay, so <strong>Restore removed delay</strong> is not offered and the phase it plots is
      already the physical one.
    </p>
    <p>Two differences:</p>
    <ul>
      <li>
        <strong>No coherence trace.</strong> A stepped point's coherence is 1 by construction, so
        drawing it would be a flat line claiming a measurement nobody made. The checkbox is not
        offered.
      </li>
      <li>
        <strong>No delay figure in the status strip, and no delay removed.</strong> Nothing is
        deconvolved, so there is no bulk rotation to recover or restore — which is why the
        <strong>Delay</strong> trace (group delay, phase delay) and the Measurements panel's delay
        rows are the DUT's <em>physical</em> delay here, with nothing put back, whenever the right
        channel is the reference. Group delay is a plain difference between neighbouring points, so
        it is only right while the tone spacing keeps each phase step under half a turn: at
        <em>n</em> steps per octave a DUT with delay τ is readable up to about
        <em>f</em> = 1 / (2 · τ · (2<sup>1/n</sup> − 1)). A 12 ms digital processor at 4 steps per
        octave runs out at ~220 Hz; step density is the lever.
      </li>
    </ul>
    <p>
      The <strong>Target curve</strong> works here exactly as on the chirp — RIAA, de-emphasis or
      your own time constants, read as a deviation with a Pass / Fail against a tolerance — and this
      is the screen to use it on for a phono stage: one tone at a time has the dynamic range for the
      40 dB the RIAA curve spans. See
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        Frequency response
      </button>, under <em>Reading it against a target curve</em>.
    </p>
    <p>
      <strong>Show data points</strong> in the display panel is worth turning on here: it marks
      where readings were actually taken, which on a stepped run is genuine information rather than
      decoration.
    </p>

    <h3>The point previews</h3>
    <p>
      In the results drawer's <strong>Live sweep</strong> tab, the <strong>spectrum</strong> and the
      <strong>waveform</strong> of one measured point, left blue and right red — the point being
      measured while the sweep runs, and afterwards the nearest point to the pointer as it moves
      over the chart, or the pinned one once a point is pinned. They are the capture
      behind a reading, which is what makes a surprising point answerable: a level that sits low is
      either the DUT, a clipped waveform, or hum that wandered into the tone's own bin, and the
      preview says which. Only the stepped sine has these; a chirp excites the whole band at once,
      so there is no "the capture at 1 kHz" to show.
    </p>
    <p>
      <strong>Hovering the chart moves the previews</strong> to the point nearest the pointer, so
      running along the curve runs through the captures behind it; take the pointer off the chart
      and they fall back to the last point measured. <strong>Click the chart to pin a point.</strong>
      A dashed line marks it, the cursor readout (the card beside the line, or the docked column —
      see <em>Cursor readout</em> on the Frequency response page) says <strong>pinned</strong>, and
      from then on both previews and that readout stay on that point however the pointer
      moves — which is what lets you take the pointer off the chart to expand a preview and study
      it. Click another point
      to move the pin, and click the pinned line again, or the readout's pin, to release it. The pin is
      dropped when the curves are cleared and when you leave the measurement; it is kept across a
      re-run, so one frequency can be watched before and after a change to the DUT.
    </p>
    <p>
      <strong>Fit all</strong>, in each preview's header, holds its axis still instead of scaling it
      to the point on screen: one window covering every point of this run and of every history run
      checked on, which is what makes two points comparable by eye. Each checked history run gets
      its own preview pair underneath, fed its own capture at the same frequency the live pair is
      showing — the two runs' spectra at one tone, side by side. A result saved before this existed has no captures
      stored and draws no pair.
    </p>

    <h2>Zooming</h2>
    <p>
      As on every response chart: drag a box to zoom, double-click or press
      <strong>Reset zoom</strong> to return to the display panel's window. A click that does not
      drag pins the cursor instead — see the point previews above.
    </p>

    <div class="manual-note">
      <p>
        Steps per octave times averages per point is the run time. A 20 Hz–20 kHz run at 12 steps
        per octave is about 120 points; at four averages each, that is a long time to hold a valve
        amplifier at full drive. Survey with the chirp, then step only the region that matters.
      </p>
    </div>
  </div>
</template>
