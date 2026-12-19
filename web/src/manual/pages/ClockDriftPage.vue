<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../components/ManualChart.vue'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

// What two clocks do to a chirp measurement, and what the correction does about it. A drawing: the
// simulator has one clock, so it cannot show drift and no screenshot of this exists.
const driftFlow = `flowchart TD
  A["The output device plays a chirp<br/>on its own clock"] --> B["The input device records it<br/>on a slightly different clock"]
  B --> C["The recording is a time-stretched copy<br/>of what was played"]
  C --> D["Each frequency arrives a little early or late<br/>Low notes: almost on time. High notes: the most off"]
  D --> E["The analyzer divides the recording<br/>by the chirp it expected"]
  E --> F["Result: a delay that grows with frequency"]
  F --> G["Uncorrected: shown as the DUT's own<br/>phase, group delay and impulse smear"]
  F --> H["Corrected: the stored drift figure<br/>takes that delay back out"]`

// The delay ramp, computed from the formula in the Advanced section for a 20 Hz to 20 kHz sweep over
// the 0.683 s record the frequency-response chirp uses at 48 kHz (32768 points), at the -104 ppm
// this project's own two-card bench measured. A computed illustration, not a measurement.
const RECORD_S = 32768 / 48000
const DRIFT_PPM = 104
const START_HZ = 20
const END_HZ = 20000

function rampMicroseconds(freqHz: number, fraction: number): number {
  const t = (RECORD_S * Math.log(freqHz / START_HZ)) / Math.log(END_HZ / START_HZ)
  return DRIFT_PPM * 1e-6 * t * 1e6 * fraction
}

const FREQS = Array.from({ length: 41 }, (_, i) => START_HZ * Math.pow(END_HZ / START_HZ, i / 40))

const rampSeries = computed<ManualSeries[]>(() => [
  {
    name: 'Uncorrected',
    points: FREQS.map((f) => [f, rampMicroseconds(f, 1)] as const),
    color: 'amber',
  },
  {
    name: 'Corrected by a figure 40 % out',
    points: FREQS.map((f) => [f, rampMicroseconds(f, 0.4)] as const),
    color: 'phase',
    dashed: true,
  },
  {
    name: 'Corrected by the exact figure',
    points: FREQS.map((f) => [f, 0] as const),
    color: 'coherence',
  },
])

const rampMarkers: ManualMarker[] = [{ y: 71, label: '71 µs', color: 'grey', dashed: true }]
</script>

<template>
  <div>
    <h1>Clock drift</h1>

    <p>
      When the input and the output are <strong>two different cards</strong>, they run on two <strong>crystals</strong>. Both are told the same sample rate, but neither
      has to produce it exactly. So one runs a little fast against the other.
      <strong>Clock drift</strong> is how far apart they run, in parts per million (ppm). This test
      measures it.
    </p>
    <p>
      The figure matters only for measurements made from a chirp. The app can then take its effect off the
      phase, the group delay and the impulse response.
    </p>

    <div class="manual-warning">
      <p>
        <strong>The test plays a tone for as long as it runs. It plays a tone for as long as it runs, at the level you set.</strong>
        <strong>Take headphones off, and turn a monitoring amplifier down, before you press Measure.</strong>
      </p>
    </div>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Crystal, clock</td><td>The quartz part that times a sound device. Its tick sets the sample rate.</td></tr>
        <tr>
          <td>ppm</td>
          <td>Parts per million. 100 ppm on a 1 kHz tone is 0.1 Hz. 1 ppm is 0.0001 %.</td>
        </tr>
        <tr>
          <td>Chirp</td>
          <td>
            A tone that sweeps from low to high frequency in one record. The frequency response and impulse
            response use it.
          </td>
        </tr>
        <tr><td>Record</td><td>One captured stretch of signal that becomes one spectrum.</td></tr>
        <tr>
          <td>Group delay</td>
          <td>How much a device delays each frequency. A delay that grows with frequency shows up here.</td>
        </tr>
        <tr><td>Median</td><td>The middle value of a sorted list. A few wild values do not move it.</td></tr>
        <tr>
          <td>Split</td>
          <td>
            A bench where one device plays and another captures. See
            <button type="button" class="manual-link" @click="showPage('split-device')">Two devices, one analyzer</button>.
          </td>
        </tr>
        <tr><td>DUT</td><td>Device under test: the gear you measure.</td></tr>
        <tr>
          <td>Spectrum, bin</td>
          <td>
            A spectrum splits a record into frequencies. A bin is one narrow slot of it. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>
        Connect the output back to the input, the same loopback the calibration steps use. A DUT in the path
        is also fine.
      </li>
      <li>Take headphones off. Turn a monitoring amplifier down.</li>
      <li>
        Click the cog beside the status bar's analyzer picker (named <strong>Split device settings</strong>).
        The <strong>Split devices</strong> dialog opens.
      </li>
      <li>
        At the foot of that dialog, find the <strong>Clock drift</strong> panel. Press
        <strong>Measure the drift</strong>. Once a figure exists, the button reads
        <strong>Measure again</strong>.
      </li>
      <li>In the <strong>Clock drift</strong> dialog, check <strong>Tone</strong>, <strong>Level</strong> and <strong>For</strong>. Press <strong>Measure</strong>.</li>
      <li>
        Wait for at least 30 readings. The status line counts them: <em>reading 14 of at least 30</em>.
      </li>
      <li>Read the verdict. The app keeps the figure by itself. Press <strong>Close</strong>.</li>
    </ol>

    <h2>Where to find it</h2>
    <p>
      The test lives in one place: the <strong>Split devices</strong> dialog. Its <strong>Clock drift</strong>
      panel has a <strong>Measure the drift</strong> button.
    </p>
    <p>
      Every bench with two clocks is a split. Two examples are a QA40x capturing while a USB DAC plays, or a
      card on each half. The analyzer picker calls it <strong>Split (two devices)</strong>.
    </p>
    <p>
      A <strong>Sound card</strong> bench is a single interface, so it has a single clock. Where one device
      both plays and captures, there is nothing to compare. The panel does not appear at all.
    </p>
    <p>
      The button waits while the dialog has a bench that is not applied yet. The test measures the bench the
      app has open, not the one you are still staging.
    </p>
    <p>
      The figure is kept <strong>against the two devices it was measured between</strong>. Suppose you swap a
      card for an afternoon and swap back. You do not have to measure again. The old reading is still there
      under its own pairing. Change either device, and the panel says the pairing has not been measured yet.
      It does not quote a figure for devices that are no longer in the path.
    </p>
    <p>
      After a run, the panel keeps the last reading: the <strong>Drift</strong>, <strong>Spread</strong>,
      <strong>σ</strong> and <strong>Tone margin</strong>. It also keeps when it was taken and between
      which two devices. No one figure can be read alone. And the figure changes every chirp measurement on
      the bench. A bare ppm number with no scatter beside it cannot be judged a week later.
    </p>

    <h2>What the test does</h2>
    <p>
      It plays a tone on the device that generates. It reads that tone's frequency on the device that
      captures. What comes back is the played frequency multiplied by the ratio of the two clocks. So the
      difference between played and captured <em>is</em> the difference between the clocks.
    </p>
    <p>
      You cannot know either card's own error against true time from one cable. You do not need to. Only the
      difference reaches a measurement.
    </p>
    <p>
      It measures <strong>through whatever is connected</strong>. A DUT in the path is fine. An amplifier
      changes a tone's level and its phase, not its frequency. So you need not re-wire a measuring bench into
      a loopback. The test does need two things:
    </p>
    <ul>
      <li>the output must reach the input;</li>
      <li>the tone must be loud enough to stand clear of the input's own hum.</li>
    </ul>

    <h3>The Clock drift dialog</h3>
    <p>The dialog opens with an amber note. It repeats the two warnings that matter before you press anything:</p>
    <ul>
      <li>Connect the output back to the input. A loopback gives the cleanest tone, and so the best reading.</li>
      <li>The test plays the tone for as long as it runs, at the level you set.</li>
    </ul>
    <p>
      A folded section named <strong>How this works</strong> holds a short version of this page. Open it with
      its arrow.
    </p>

    <h3>Settings</h3>
    <table>
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Tone</td>
          <td>
            The frequency to play, in Hz. 1 kHz is the default. The range is 20 Hz to 20 kHz. The app snaps it
            to an analysis bin like any other tone. The dialog reports what it really played. The measurement
            is against that snapped figure, not the one you typed.
          </td>
        </tr>
        <tr>
          <td>Level</td>
          <td>
            How loud. The unit follows the card: <strong>dBV</strong> once the output has been calibrated,
            <strong>dBFS</strong> before that. In dBFS, 0 is the clipping point. The default is −20.
            The range is −80 to 20. Raise it if the tone margin below is small.
          </td>
        </tr>
        <tr>
          <td>For</td>
          <td>
            How long to measure, in seconds. The default is 60. A reading lands about every 0.7 seconds at
            48 kHz. Zero runs until you stop it. The range is 0 to 3600. See <strong>How long to run
            it</strong> below. The short answer: 30 seconds is enough, and the default minute is comfortable.
          </td>
        </tr>
        <tr>
          <td>Measure / Stop</td>
          <td>
            <strong>Measure</strong> starts the test. While it runs the same button reads
            <strong>Stop</strong>. A progress bar shows how much of <strong>For</strong> has passed.
          </td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>Empties the chart and the readings. It is greyed out while a run is going.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Next to the buttons, a status line shows the phase. The phases are <em>Settling</em>, <em>Measuring</em>,
      <em>Finished</em>, <em>Cancelled</em> and <em>Failed</em>. It also shows the reading count and the
      tone being played, for example <em>playing 1000.000 Hz on Left</em>. The app reads both inputs and
      uses the one that carries the tone best. So a cable on either input works.
    </p>
    <p>
      <strong>Closing the dialog stops a running test and silences the tone.</strong> You cannot leave the
      tone playing by walking away.
    </p>

    <h3>The chart</h3>
    <p>
      The chart plots one dot per reading. The x axis is <strong>Time (s)</strong>, from the start of the
      run. The y axis is <strong>Drift (ppm)</strong>. The dots are joined by a line. There is no fitted
      line.
    </p>
    <ul>
      <li>
        <strong>A flat line of dots</strong> is a settled clock. The height of the line is the drift.
      </li>
      <li>
        <strong>A line that creeps or curves</strong> is a clock that has not settled. A QA403 re-locks over 15
        to 30 seconds after a sample-rate change. A sound card can do the same after its stream reopens.
        The same run that drifted 1.8 ppm from its first third to its last was a bench warming up.
      </li>
      <li>
        <strong>One dot far from the rest</strong> is a bad record. Such dots are rare (0.5 % of readings on
        this project's bench). The median ignores them.
      </li>
    </ul>

    <h3>Readings</h3>
    <table>
      <thead>
        <tr><th>Reading</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Drift</td>
          <td>
            The figure, in parts per million. It is the <em>median</em> of every reading, not their mean.
            Negative means the input card's clock runs slow against the output card's.
          </td>
        </tr>
        <tr>
          <td>Spread</td>
          <td>
            Largest reading minus smallest. It is not robust, and that is why it is shown. It is the one
            number here that reveals a single bad record. Read it against σ.
          </td>
        </tr>
        <tr>
          <td>σ</td>
          <td>
            What an <em>ordinary</em> reading scatters by. A stray record does not inflate it. A large Spread
            beside a small σ means one bad record, which is harmless. A large σ means the clock has not
            settled, and the verdict says so.
          </td>
        </tr>
        <tr>
          <td>Tone margin</td>
          <td>
            The <em>weakest</em> point's tone against everything else in its own record. This one reading
            says whether to believe the rest. See <strong>When not to believe it</strong>.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>What the figure means</h3>
    <p>The dialog colours the verdict card: green for good, amber for fair, red for poor.</p>
    <table>
      <thead>
        <tr><th>Drift</th><th>Verdict</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>under 0.05 ppm</td>
          <td>
            <strong>Nothing to correct.</strong> This is below the figure the chirp screens act on. So the app
            offers no correction, and the two-clocks warning does not apply to that bench. This is usually one
            device used both ways, or two devices locked to the same word clock. (A word clock is a shared
            timing signal.)
          </td>
        </tr>
        <tr>
          <td>0.05 to 1 ppm</td>
          <td>
            <strong>Two clocks, unusually close.</strong> This is closer than two consumer crystals have to
            be, so they may share a clock. They need not. A Topping D50 III against a QA403 reads about
            this, and those are two free-running crystals in two boxes.
            <strong>The app corrects it like any other figure.</strong> The verdict quotes what the
            correction is worth. For example, 0.85 ppm is still 4° of phase at 20 kHz over a 0.68 s record.
            It is 17° over the frequency-response chirp's 2.73 s record.
          </td>
        </tr>
        <tr>
          <td>1 to 200 ppm</td>
          <td>
            <strong>Two ordinary crystals.</strong> This is normal, and says nothing bad about either card. A
            consumer audio crystal is specified at ±50 to ±100 ppm. This is the difference between two of
            them.
          </td>
        </tr>
        <tr>
          <td>above 200 ppm</td>
          <td>
            <strong>Larger than two crystals explain.</strong> Most likely one card is not running at the rate
            it was asked for. Or something in the path is resampling. Check that neither card is set to
            another rate in its own control panel. DirectSound and MME always resample. WASAPI does too,
            unless it has the device exclusively.
          </td>
        </tr>
        <tr>
          <td>still moving</td>
          <td>
            A clock that has not settled. The app says this when σ is more than a quarter of the figure and
            more than 1 ppm. A QA403 re-locks over 15 to 30 seconds after a sample-rate change. A sound
            card can do the same after its stream is reopened. Leave the test running. Or start it again once
            the bench has been playing for a minute. If it never settles, something in the path is
            resampling.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What drift costs a measurement</h2>
    <p>
      <strong>Tone measurements are unaffected.</strong> THD, IMD and the stepped sweeps read one frequency
      at a time. 100 ppm on a 1 kHz tone is a tenth of a hertz. No level or distortion figure cares about
      that.
    </p>
    <p>
      <strong>Anything measured from a chirp is affected.</strong> The two clocks separate steadily. So
      across one analysis record, the far end has slipped against the near end. A chirp measurement reads
      that slip as a delay. A delay that grows with frequency is exactly what phase and group delay report. They report it as the DUT's own. The dialog puts a number on it. It gives the slip in samples over one
      record. It also gives what that is in degrees at 20 kHz, where it is worst.
    </p>

    <ManualDiagram
      :chart="driftFlow"
      label="Flowchart: a chirp is played on one clock and recorded on another. The recording is a time-stretched copy, so each frequency arrives early or late, and the result is a delay that grows with frequency. Uncorrected, it is shown as the DUT's own phase. Corrected, the stored drift figure takes it back out."
      caption="Illustration, not a measurement: how two clocks turn into a fake delay, and where the correction acts."
    />

    <ManualChart
      :series="rampSeries"
      :markers="rampMarkers"
      :x-min="20"
      :x-max="20000"
      :y-min="0"
      :y-max="80"
      x-label="Hz"
      y-label="Fake delay (µs)"
      :height="260"
      caption="Illustration, computed from the formula in the Advanced section, not measured: the fake delay a −104 ppm drift puts on a 20 Hz to 20 kHz chirp over a 0.683 s record. Nothing at the bottom of the band, 71 µs at the top. A correction by a figure 40 % out still removes 60 % of it."
    />

    <p>There are three ways round it. Two avoid the drift. The third removes it, and is what this test is for.</p>
    <ul>
      <li>
        Use the <strong>right input as a reference</strong>. Both channels then come from one capture on one
        clock, and the drift divides out.
      </li>
      <li>
        Use the <strong>stepped sine</strong>. It measures one settled tone at a time and never compares across
        a record.
      </li>
      <li>Correct for it with the figure this test measures (next section).</li>
    </ul>

    <h3>A dip the app avoids for you</h3>
    <p>
      Drift has a second effect, and the app handles it without a setting. A chirp record is meant to hold
      exactly one sweep. On two clocks it holds slightly more or slightly less: at −83 ppm and 192 kHz, 11
      samples. That leaves a small join where the record starts.
    </p>
    <p>
      If the join falls in the middle of the sweep, the curve shows a narrow dip at the frequency the sweep had
      there. It can be a few decibels or 20, and it lands somewhere different on every run. The drift
      correction cannot remove it, because it is a jump, not a ramp. A right-input reference hides it, because
      both channels share the join.
    </p>
    <p>
      So on a bench of two devices, the app starts each chirp record exactly where the sweep starts. The join
      then falls in the short fade at each end of the sweep, where the signal is almost silent, and does no
      harm. The cost is a short wait before each record, half a record on average, which the time estimate
      includes. Noise stimuli do not need it, and a bench of one device never has the problem.
    </p>

    <h2>Correct for it</h2>
    <p>
      Once the test has run, <strong>Frequency response</strong> and <strong>Impulse response</strong> each
      offer <strong>Correct for clock drift</strong>. You find it in their measurement settings: the
      <strong>Generator</strong> item on Frequency response, and the <strong>Stimulus</strong> item on
      Impulse response. The figure is printed in the label, as <em>Correct for clock drift (−104.4 ppm)</em>.
    </p>
    <p>
      It is on by default. It appears only where it can do something: a sweep, on the pair of devices the
      figure was measured between.
    </p>

    <h3>What it does</h3>
    <p>
      A chirp maps frequency to time. The sweep reaches each frequency at a known moment. So a clock ratio is
      a delay of <em>ε&nbsp;×&nbsp;(time into the sweep)</em>. It is nothing at the bottom of the band, and
      the whole slip at the top. The correction multiplies that delay back out of the measured response.
    </p>
    <ul>
      <li>Phase and both delay curves lose the ramp.</li>
      <li>The impulse response, which is that same response turned back into time, stops being smeared.</li>
      <li>
        <strong>Magnitudes are untouched.</strong> The correction is a unit-modulus factor: it has size 1, so
        it cannot change a level. A measurement whose levels you already trust is not at risk.
      </li>
    </ul>

    <h3>Which traces it reaches</h3>
    <p>
      It corrects whatever was measured against the <em>generated</em> sweep. That means the Left and Right
      traces. It also means the impulse response under reference <em>None</em> or a stored loopback.
    </p>
    <p>
      <strong>It deliberately does not touch the Gain trace.</strong> That trace is one captured channel
      measured against the other. Both come from the same record on the same clock, so the drift has already
      divided out. "Correcting" it would put an error in.
    </p>
    <p>
      If you work with <strong>Right channel is reference</strong> on, clock drift never affected your gain
      curve. That is the same fact as the advice above.
    </p>

    <h3>Only on a bench of two devices</h3>
    <p>
      It applies only to a split. One interface has one clock, so there is nothing to measure or correct. The
      checkbox does not appear on a <strong>Sound card</strong> bench at all. The app works out which case
      you are in from the two devices selected, not from their endpoint names. <em>In 3-4</em> and
      <em>Out 3-4</em> of one interface are one card.
    </p>

    <h3>What it is worth</h3>
    <p>
      This is measured on this project's own bench. A MOTU M4 played into a Sound BlasterX G6 at −104 ppm. The
      runs went off, on, on, off, so the conditions could not explain the result.
    </p>
    <ul>
      <li>The gated impulse sharpened from 3 samples half-width to 2.</li>
      <li>Its peak rose 14.5 % (1.18 dB). That is energy coming back out of the smear.</li>
      <li>Group delay at 20 kHz fell from about 90 µs to 35 µs.</li>
      <li>It does not quite reach a one-clock measurement, which reads 1 sample.</li>
    </ul>

    <h3>It is only as good as ε</h3>
    <p>
      ε (epsilon) is the drift figure as a plain ratio, in place of ppm. This bench's figure was measured twice,
      five hours apart, by two different estimators. They agreed to 0.33 ppm. So about a hundredfold reduction
      is available.
    </p>
    <p>
      A reading the dialog calls <em>still moving</em> is a clock that has not settled. Correcting with it
      corrects by the wrong amount. Leave the test running, or run it again once the bench has played for a
      minute. And nothing here touches jitter, which is not a constant ratio and has no ramp to remove.
    </p>

    <h3>When it is applied</h3>
    <p>
      <strong>The app applies it once, when the measurement is taken.</strong> It does not apply it each time
      a curve is drawn. What is stored is the corrected response. So a result in History opens exactly as it
      was measured and costs nothing to redraw. Changing the stored drift figure afterwards does not alter it.
    </p>
    <p>
      Every corrected result records the figure it was corrected by. So a measurement can always say which ε
      produced it. A run taken with the box clear records nothing. That is how you tell a corrected and an
      uncorrected measurement of the same DUT apart.
    </p>

    <h2>Keep the figure current</h2>
    <p>
      <strong>A crystal's frequency moves with temperature</strong>, a few ppm per degree on ordinary parts.
      So the difference between two crystals moves too. A bench measured cold and used warm is not working
      from the same number. Warm-up matters more than the calendar. An hour of the bench being on moves the
      figure further than a month of it sitting switched off.
    </p>
    <p>
      <strong>This degrades gently, so the app nudges and does not refuse.</strong> A correction made with a
      figure wrong by Δ removes all but Δ/ε of the error. A figure 40 % stale still takes 60 % of the ramp
      off. It can only be worse than leaving the box clear if the stored figure has the <em>wrong sign</em>.
      That needs it to be more than twice out. A pair of crystals that far apart would not have been reported as two
      ordinary crystals when you measured it.
      <strong>An old figure is better than none.</strong>
    </p>
    <p>
      The checkbox prints how old its figure is. It says so in amber past a month (30 days). Run the test
      again when it suits you:
    </p>
    <ul>
      <li>after the bench has been on for a while;</li>
      <li>if the room has changed temperature noticeably;</li>
      <li>when the line under the correction says the figure looks out.</li>
    </ul>
    <p>
      You do not have to take the DUT out to do it. The test only needs the tone to reach the input. What the app cannot do is run the test <em>automatically</em>. It plays a tone for as long as it runs. The
      app never starts that under a measurement without being asked.
    </p>
    <p>
      A good habit is to run it as the last step of a calibration session. The cable is already in the right
      place. It takes under a minute. The figure is then as fresh as the full scales beside it.
    </p>

    <h2>How the app checks the figure is still current</h2>
    <p>
      <strong>It reads the leftover drift off the measurement you have just taken.</strong> Correct a sweep by
      exactly the right figure, and no delay ramp is left on it. Correct it by a figure that has drifted, and
      what is left is the <em>error in that figure</em>. So every chirp measurement also checks the number that
      corrected it. This costs nothing and happens on the bench as it stands, at every sweep.
    </p>
    <p>
      The result is one line under the correction on <strong>Frequency response</strong> and
      <strong>Impulse response</strong>. It says one of three things. Otherwise it says nothing at all:
    </p>

    <table>
      <thead>
        <tr><th>Line</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr class="manual-wrap">
          <td>The stored figure is still current…</td>
          <td>
            The correction is doing its job. This also retires the "this figure is N days old" warning. A
            measurement beats a date.
          </td>
        </tr>
        <tr class="manual-wrap">
          <td>…so the stored figure looks about N ppm out</td>
          <td>
            Run the Clock drift test again. The bench can stay wired as it is. The new figure should land
            about that far from the stored one. Leave the box ticked meanwhile: a stale figure still removes
            most of the error.
          </td>
        </tr>
        <tr class="manual-wrap">
          <td>This run is carrying N ppm of clock drift</td>
          <td>
            Nothing corrected it. Either the box is clear, or this bench has never measured its drift. The
            ramp is on the phase and the impulse of the run on screen.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      On a bench that has two clocks but no figure yet, a grey line says so. It tells you to tick
      <strong>Right channel is reference</strong>, or to run the Clock drift test.
    </p>
    <p>
      The line says nothing on an ordinary single-clock analyzer, which has no drift to report. It also says
      nothing about a residual too small to matter. The line turns amber only when all three tests are
      exceeded:
    </p>
    <ul>
      <li>the leftover is 5 ppm or more;</li>
      <li>the leftover is a tenth or more of what was corrected;</li>
      <li>the leftover costs a tenth of a sample or more across the record being analysed.</li>
    </ul>

    <p>
      <strong>It needs a reference input that is actually fed</strong>, and the app checks. A run whose right
      input carries almost nothing makes no reading, and says so under the checkbox instead. The first reading
      on a real bench was a false alarm of exactly that kind. One channel was wired and the reference box was ticked by default. The app then confidently called a drift figure a fifth out. Three independent
      measurements had agreed on that figure.
    </p>

    <p>
      <strong>It needs <em>Right channel is reference</em> ticked, and that is not a detail.</strong> The app
      reads the drift off the reference channel. That channel carries the generator and not the DUT's output.
      So the ramp is in it and the DUT is not. Read off the measured channel instead, a DUT's own phase curve
      can pass for drift that is not there. A bare one-pole low-pass at 2 kHz, with no clock error at all,
      reads as 133 ppm. That is more fake drift than this project's bench has real drift. So the app makes no
      reading without a reference.
    </p>

    <p>
      <strong>What is left is the bench's own signature.</strong> Even with a clean reference, the analyzer's
      own path adds a little. Its converter filters and its DC coupling contribute about 2.5 ppm on a
      realistic one. That is why the threshold is 5 ppm rather than a tenth of one. It is also why this line
      is a prompt to re-measure and not a measurement. The Clock drift test uses a known tone and has no DUT in
      the answer. It is a hundred times finer.
    </p>

    <h2>How long to run it</h2>
    <p>
      <strong>Thirty readings is the minimum, and the app will not report a figure below it.</strong> That is
      some 20 to 30 seconds. The default minute leaves a comfortable margin. Until there are enough readings,
      the status line reads <em>reading 14 of at least 30</em>. The app draws no verdict and stores nothing
      until then.
    </p>
    <p>
      A reading is one whole record, so the time per reading depends on the sample rate. Thirty readings take
      about 21 s at 48 kHz and 5 s at 192 kHz. The app adds half again for the stream to fill. If your
      <strong>For</strong> is too short, an amber warning says so before the run: <em>It will probably stop
      before there is a figure to report.</em>
    </p>
    <p>
      The figure is measured, not estimated. A 418-reading run on this project's own bench was cut into every
      possible window of <em>N</em> consecutive readings. Each window's figure was compared with the whole
      run's.
    </p>

    <table>
      <thead>
        <tr><th>Readings</th><th>About</th><th>Worst error</th><th>Ramp left uncorrected</th></tr>
      </thead>
      <tbody>
        <tr><td>10</td><td>7 s</td><td>2.1 ppm</td><td>2 %</td></tr>
        <tr><td>20</td><td>14 s</td><td>1.7 ppm</td><td>1.6 %</td></tr>
        <tr><td>30</td><td>21 s</td><td>1.5 ppm</td><td>1.5 %</td></tr>
        <tr><td>60</td><td>43 s</td><td>0.6 ppm</td><td>0.6 %</td></tr>
        <tr><td>120</td><td>86 s</td><td>0.4 ppm</td><td>0.4 %</td></tr>
      </tbody>
    </table>

    <p>
      So precision stops being the limit almost at once. That is why the floor sits at thirty. Thirty readings
      already leave about one microsecond of the seventy-one this bench's drift puts on a record. That is a
      hundredth of what the correction removes. Running four times as long improves it by a factor of three,
      on a quantity that no longer matters. Below thirty, the estimate depends on whether a bad record happened
      to land in the run. The next paragraph explains that.
    </p>
    <p>
      <strong>Why the figure is a median.</strong> Over those 418 readings, two came back wild: half a per
      cent. One was at +157 ppm against a true −104. Both came from the records with the weakest tone of the
      run. The tone-margin gate does not catch them. It exists to catch a tone buried in hum, not a one-off bad
      record. A mean carries them. On the same windows, a <em>mean</em> of 30 readings is out by up to 8.6 ppm. The median is out by 1.5. A mean needs more than 120 readings to match what a median gives with
      10.
    </p>
    <p>
      <strong>What the extra time buys is stability, not precision.</strong> A clock that is still settling
      looks perfectly steady over five readings. The QA403 re-locks over 15 to 30 seconds after a sample-rate
      change. A sound card can do the same after its stream reopens. The same 418-reading run drifted 1.8 ppm
      from its first third to its last as the bench warmed. Only a longer run shows that.
    </p>

    <h2>When not to believe it</h2>
    <p>
      One thing ruins this measurement quietly. If the tone is buried in the input's own hum, the app reads the
      loudest thing and not the tone. The answer comes back <em>steady and wrong</em>. Nothing on the chart says
      so. On this project's own bench, a tone 36 dB under a 50 Hz hum ladder gave a wrong drift figure. It was
      out by a factor of ten.
    </p>
    <p>
      <strong>Tone margin</strong> exists for this. It reports the weakest point and not the best. A cable
      knocked half out part way through is exactly what a single check at the start would miss. Under about
      6 dB, the app takes no reading. After ten refused readings in a row, the dialog warns you. It says the tone is
      not arriving or is buried in noise. A run that never sees the tone says so, instead of reporting
      nothing.
    </p>

    <h2>Calibration</h2>
    <p>
      <strong>This test needs none.</strong> The answer is a ratio of two frequencies, so the volts scale never
      enters it. An uncalibrated card gives the same drift figure as a calibrated one. Even a badly wrong
      level would not bias it, because clipping adds harmonics without moving the fundamental. Calibration
      changes only what the <strong>Level</strong> box is called. See
      <button type="button" class="manual-link" @click="showPage('sound-card')">Using a sound card</button>
      for what the two calibration steps are worth.
    </p>

    <h2>Where the figure is kept</h2>
    <p>
      <strong>In the app's configuration, stamped with the two devices it was measured between.</strong> It is
      not in a project. The figure belongs to the <em>bench</em>, meaning which two devices are plugged in, and
      not to a DUT. The app keeps it the moment the run ends, without being asked, because this test has no
      other purpose. The dialog says so when it has happened: <em>Kept with this card's settings.</em>
    </p>
    <p>
      A run you stop still keeps its figure, if it has at least 30 readings. Two clocks separate at a constant
      rate. So a run stopped at forty seconds gives the same answer as the full minute. A run that fails, or has
      too few readings, keeps nothing.
    </p>
    <p>
      Changing either device retires the figure. Changing a host API does too. A figure measured between one
      pair says nothing about another, and this one is used to <em>change</em> a measurement. The correction
      checkbox then disappears until you run the test again.
    </p>
    <p>
      Moving to another <em>channel pair</em> of the same card does not retire it. A crystal belongs to the
      whole device. A full scale belongs to one channel pair. That is why the two are stamped differently. A
      QA40x is stamped without a serial number, since two of them cannot share one bench.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the test. Each formula
      comes from <code>Tonebench.Dsp</code> (<code>ToneFrequency</code>, <code>ChirpClockDrift</code>,
      <code>ChirpTimeMap</code>, <code>ChirpDriftResidual</code>) or from the clock drift runner.
    </p>

    <h3>1. The drift figure</h3>
    <p>
      Both devices are told the same nominal rate. Each runs at its own error against true time, <ManualMath tex="a" />
      for the output and <ManualMath tex="b" /> for the input. A tone played at <ManualMath tex="f_{\mathrm{play}}" />
      comes back as
    </p>
    <ManualMath display tex="f_{\mathrm{cap}}=f_{\mathrm{play}}\,\frac{1+a}{1+b}\;\approx\;f_{\mathrm{play}}\,(1+\varepsilon),\qquad \varepsilon\approx a-b" />
    <p>The app reports the ratio in parts per million, with the sign of the captured tone against the played one:</p>
    <ManualMath display tex="\mathrm{drift}_{\mathrm{ppm}}=\frac{f_{\mathrm{cap}}-f_{\mathrm{play}}}{f_{\mathrm{play}}}\times 10^{6}" />
    <p>
      Here <ManualMath tex="f_{\mathrm{play}}" /> is the frequency the generator really plays after the bin snap,
      read back from the session. Using the typed frequency would put the snap error, up to half a bin, straight
      into the answer.
    </p>

    <h3>2. Reading a tone to a thousandth of a bin</h3>
    <p>
      Each reading is one record of 32768 points, Hann-windowed, with no averaging. The app looks for the tone
      within 40 bins of the played frequency. For a Hann window, the magnitudes at the peak bin
      <ManualMath tex="a_0" /> and at its two neighbours <ManualMath tex="a_-" /> and <ManualMath tex="a_+" /> give the
      offset of the true peak from the peak bin, in bins, exactly:
    </p>
    <ManualMath display tex="\delta=\frac{2\,(a_{+}-a_{-})}{a_{-}+2a_{0}+a_{+}},\qquad f=(k+\delta)\,\Delta f,\quad \Delta f=\frac{f_s}{N}" />
    <p>
      Measured against synthetic tones the error is about <ManualMath tex="10^{-13}" /> bins. With noise it grows
      as the reciprocal of the amplitude signal-to-noise ratio: <ManualMath tex="2.9\times10^{-5}" /> bins at
      40 dB. On a 32768-point record at 48 kHz that is about 0.02 ppm. The formula is specific to the Hann window.
      Jacobsen's estimator, which is derived for a rectangular window, was measured 0.165 bins out here at
      <ManualMath tex="\delta=0.33" />.
    </p>
    <p>The tone margin is the tone's power against everything else, with the tone's own seven bins left out and DC ignored:</p>
    <ManualMath display tex="M=10\log_{10}\frac{\sum_{|j-k|\le 3}|X_j|^{2}}{\sum_{j\ge1}|X_j|^{2}-\sum_{|j-k|\le 3}|X_j|^{2}}" />
    <p>
      A reading counts only if <ManualMath tex="M\ge 6\ \mathrm{dB}" />. Consecutive readings are at least one whole
      record apart, because records that overlap would make a wandering clock look steadier than it is.
    </p>

    <h3>3. From readings to the figure</h3>
    <p>
      The reported drift is the median of the readings <ManualMath tex="r_i" />. The scatter is the robust sigma,
      from the median absolute deviation, scaled so that it matches a normal distribution's sigma:
    </p>
    <ManualMath display tex="\tilde r=\operatorname{median}(r_i),\qquad \sigma=1.4826\;\operatorname{median}\bigl(\lvert r_i-\tilde r\rvert\bigr)" />
    <p>
      The app draws a verdict only from 30 readings. The "still moving" rule fires when
      <ManualMath tex="\sigma\gt\max(0.25\,\lvert\tilde r\rvert,\ 1\ \mathrm{ppm})" /> and
      <ManualMath tex="\lvert\tilde r\rvert\gt 0.05\ \mathrm{ppm}" />.
    </p>
    <p>
      The verdict also quotes the cost. Over a record of length <ManualMath tex="T=N/f_s" />, the slip and its phase
      at 20 kHz are
    </p>
    <ManualMath display tex="\text{slip}=\lvert\varepsilon\rvert\,T,\qquad \varphi_{20\,\mathrm{kHz}}=360^{\circ}\times 20000\ \mathrm{Hz}\times\text{slip}" />
    <p>
      For <ManualMath tex="\varepsilon=-104\ \mathrm{ppm}" /> and <ManualMath tex="T=0.683\ \mathrm{s}" />, that is
      71 µs and 511° (computed).
    </p>

    <h3>4. The chirp's time map</h3>
    <p>
      The exponential chirp runs from <ManualMath tex="f_1" /> to <ManualMath tex="f_2" /> over one period
      <ManualMath tex="T" />, which is the analysis record. It reaches frequency <ManualMath tex="f" /> at
    </p>
    <ManualMath display tex="t(f)=T\,\frac{\ln(f/f_1)}{\ln(f_2/f_1)},\qquad 0\le t\le T" />
    <p>
      The app clamps <ManualMath tex="t" /> to <ManualMath tex="[0,T]" /> and does not extrapolate. A time-scaled
      capture <ManualMath tex="y(\tau)=x(\tau(1+\varepsilon))" /> reaches each frequency early or late by
      <ManualMath tex="\tau(f)=-\varepsilon\,t(f)" />. That is nothing at <ManualMath tex="f_1" /> and the full
      <ManualMath tex="\varepsilon T" /> at <ManualMath tex="f_2" />. A delay <ManualMath tex="\tau" /> multiplies the
      response by <ManualMath tex="e^{-j2\pi f\tau}" />.
    </p>

    <h3>5. The correction</h3>
    <p>
      Define the ramp shape <ManualMath tex="R(f)=2\pi f\,t(f)" />. This is the one definition both the
      correction and the staleness detector use. The correction multiplies each bin of the deconvolved transfer
      function <ManualMath tex="H(f)" /> by a unit-modulus factor:
    </p>
    <ManualMath display tex="H_{\mathrm{corr}}(f)=H(f)\,e^{-j\,\varepsilon\,R(f)}" />
    <p>
      So <ManualMath tex="\lvert H_{\mathrm{corr}}\rvert=\lvert H\rvert" />: magnitudes cannot change. The app makes
      no correction below 0.05 ppm. It does not apply it to the Gain trace, which is a ratio of two captured
      channels with the clock already divided out.
    </p>

    <h3>6. The staleness detector</h3>
    <p>
      A run corrected by <ManualMath tex="\varepsilon_{\mathrm{stored}}" /> keeps a ramp of
      <ManualMath tex="\varepsilon_{\mathrm{true}}-\varepsilon_{\mathrm{stored}}" />. The app reads it from the
      reference channel's unwrapped phase <ManualMath tex="\varphi(f)" /> by weighted least squares on three terms:
    </p>
    <ManualMath display tex="\varphi(f)\approx c_0+c_1\,f+c_2\,R(f),\qquad \varepsilon_{\mathrm{residual}}=c_2" />
    <p>
      The constant <ManualMath tex="c_0" /> absorbs the phase anchor. The linear term <ManualMath tex="c_1" />
      absorbs any bulk delay. Without it, a DUT's delay would pass for drift, because over a few decades
      <ManualMath tex="f\ln f" /> and <ManualMath tex="f" /> look alike. The weights drop bins the stimulus never
      reached. The fit needs at least 64 usable bins. If the fit misses the phase by more than 5° rms, the
      server reports nothing, because the ppm that came out would be a projection of something else onto the ramp.
    </p>
    <p>
      This works because the ramp (511° at 20 kHz for 104 ppm on this bench) is several times larger than one
      filter corner's whole 90° swing. It answers "is the stored figure tens of ppm out?". It cannot answer
      "what is ε to a tenth of a ppm?". The test with a known tone and no DUT does that.
    </p>
  </div>
</template>
