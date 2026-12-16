<script setup lang="ts">
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'
import { useManual } from '../useManual'

const { showPage } = useManual()

/**
 * The analyzer used as an insert. The page exists for three paragraphs a reader can be wrong about
 * with nothing on screen contradicting them: that the delay is the DAC queue and not a fault, that
 * autoranging is held so every level is fixed for the length of it, and that nothing here is a
 * measurement.
 */

// The path the audio takes. The filter patch sits in the middle, and the delay is the queue at the end.
const path = `flowchart TD
  S["Your source<br/>a CD player, for example"] --> I["Analyzer input"]
  I --> G["Gain, then the Pass-through filter patch"]
  G --> Q["DAC queue<br/>128 ms on a QA403"]
  Q --> O["Analyzer output"]
  O --> A["Your amplifier"]`
</script>

<template>
  <div>
    <h1>Pass-through</h1>

    <p>
      <strong>Pass-through</strong> plays what the analyzer's own input just captured back out of its
      output. The audio goes through a filter patch of your own on the way. This is the analyzer used as an
      <em>insert</em> rather than as an instrument.
    </p>
    <p>
      A typical chain is a CD player into the input, then the output into an amplifier. In between sits
      whatever you wire on the canvas.
    </p>
    <p>
      Pass-through is a <strong>stimulus</strong>. You choose it in the Generator panel, like a tone or a
      chirp. It is the only stimulus with no level of its own: what comes out is what went in.
    </p>
    <p>
      You set one thing, which is how much louder or quieter it plays. The filter patch that shapes it is the
      <strong>Pass-through</strong> position in
      <a class="manual-link" href="#" @click.prevent="showPage('filter-chain')">Filter patches</a>.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Insert</td>
          <td>A box wired into the middle of a signal path. The audio goes in one side and out the other.</td>
        </tr>
        <tr>
          <td>Stimulus</td>
          <td>The signal the generator plays.</td>
        </tr>
        <tr>
          <td>ADC, DAC</td>
          <td>
            The ADC (analog-to-digital converter) is the input. The DAC (digital-to-analog converter) is the
            output.
          </td>
        </tr>
        <tr>
          <td>Queue</td>
          <td>Audio that is already handed to the DAC, a little ahead of real time.</td>
        </tr>
        <tr>
          <td>Autoranging</td>
          <td>The analyzer changes its own input range to suit the signal.</td>
        </tr>
        <tr>
          <td>Clock</td>
          <td>The timer that sets the sample rate. A DAC and an ADC on one clock never drift apart.</td>
        </tr>
      </tbody>
    </table>

    <h2>The path the audio takes</h2>
    <ManualDiagram
      :chart="path"
      label="Your source goes into the analyzer input. The audio then passes through the gain and the Pass-through filter patch. It waits in the DAC queue, then leaves through the analyzer output to your amplifier."
      caption="The insert, from the source to the amplifier."
    />

    <h2>How to set it up</h2>
    <ol>
      <li>Open the <strong>FFT analysis</strong> screen. Pass-through is offered there.</li>
      <li>
        Open <strong>Generator</strong> in the icon rail. Press the stimulus button. Choose
        <strong>Pass-through</strong> in the <strong>Insert</strong> section.
      </li>
      <li>Under <strong>Play on</strong>, choose the channels to pass through.</li>
      <li>
        Set <strong>Gain (dB)</strong>. It runs from −60 dB to +60 dB in 0.5 dB steps. 0 dB passes the signal
        through at the level it arrived.
      </li>
      <li>
        Open <strong>Filters</strong> in the icon rail. Press <strong>Edit filter patch</strong>. Choose the
        <strong>Pass-through L</strong> or <strong>Pass-through R</strong> position and build the patch.
      </li>
      <li>
        <strong>Set the input range before you start</strong>, with the signal playing. Autoranging is held
        while the pass-through plays.
      </li>
      <li>
        Press <strong>Run</strong>. The analyzer already holds your Pass-through patch, so the first block of
        audio is filtered.
      </li>
    </ol>
    <ManualShot
      shot="passthrough-generator"
      :width="1100"
      :height="760"
      alt="The Generator panel on the FFT analysis screen with the stimulus set to Pass-through. Play on shows the left channel lit. Below the stimulus are a Gain box set to 0 dB and a Low latency switch that is off, with a note that you shape the sound in Filters, Pass-through."
      caption="The Generator panel with Pass-through chosen. There is only Gain and Low latency."
    />
    <p>The oscilloscope has no pass-through position. Its filter patch offers the generator positions only.</p>

    <h2>The two controls</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Gain (dB)</td>
          <td>
            How much louder or quieter the audio plays. The analyzer applies it <em>ahead</em> of the filter
            patch. The figure therefore means the same thing whatever the patch does.
          </td>
        </tr>
        <tr>
          <td>Low latency (may click)</td>
          <td>
            Shortens the queue from 128 ms to about 20 ms. The audio may click. The setting belongs to this
            bench, so a measurement does not save it.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>What it costs</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Cost</th><th>What to know</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Delay</td>
          <td>
            <p>
              The analyzer has already handed some audio to its DAC, ahead of real time. On a QA403 that is
              128 ms.
            </p>
            <p>
              The queue keeps a late USB transfer from becoming a hole in the music. A pass-through cannot
              come out sooner than the queue is deep. That depth is its delay.
            </p>
            <p>
              Add one block of the analysis stream on top. That is 21 ms at 192 kS/s with the default block
              of 4096 frames. The status bar shows the total.
            </p>
          </td>
        </tr>
        <tr>
          <td>Low latency</td>
          <td>
            <p>It shortens the queue to about 20 ms, and it says so on the control.</p>
            <p>
              The pump stalls measured on this analyzer reach 125 ms. The margin you give up is exactly what
              that margin buys.
            </p>
            <p>Use it for playing along to something. Leave it off for listening.</p>
          </td>
        </tr>
        <tr>
          <td>Input autoranging</td>
          <td>
            <p>It is held for as long as a pass-through plays. The status bar says so.</p>
            <p>
              A range step drains and refills the DAC queue. That leaves a gap of over a tenth of a second.
              On the 24 dB rung the attenuator relay then takes about a second more to settle.
            </p>
            <p>
              <strong>Set the input range before you start, with the signal playing, so it is right for the
              whole session.</strong>
            </p>
          </td>
        </tr>
        <tr>
          <td>Output range</td>
          <td>
            <p>
              The analyzer works it out from three figures together. They are the input range's full scale,
              the pass-through gain and the patch's own peak gain.
            </p>
            <p>
              A patch with a resonance is therefore allowed for before the first sample. It is not found out
              by clipping.
            </p>
            <p>The range is a bound, not a measurement. It comes out wide, and it cannot clip.</p>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The status bar while it plays</h2>
    <ManualShot
      shot="passthrough-status"
      :width="1600"
      :height="78"
      alt="The status bar while a pass-through plays. A green Acquiring badge and a blue badge reading pass-through 21 ms sit between the DUT picker and the external gain box. The In picker shows 1 kHz."
      caption="The status bar on the simulator, with its 1 kHz source standing in for a CD player. The simulator reports 21 ms. A QA403 reports more, because of its 128 ms queue."
    />
    <ManualShot
      shot="passthrough-screen"
      :width="1600"
      :height="900"
      alt="The FFT analysis screen while a pass-through plays. The spectrum shows one sharp peak at 1 kHz at minus 19.99 dBV over a noise floor near minus 130 dBV. The Run button is greyed and Stop is red."
      caption="The whole screen. The 1 kHz source goes in, through the empty filter patch, and out again. The analyzer measures its own input as usual."
    />
    <table class="manual-wrap">
      <thead>
        <tr><th>Badge</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>pass-through … ms (blue)</td>
          <td>
            A pass-through is playing, and this is its delay. It is not a fault. Every level on screen is then
            the source's, not this analyzer's.
          </td>
        </tr>
        <tr>
          <td>… frames late (red)</td>
          <td>
            The DAC asked for audio this PC had not supplied yet, and got silence. You hear a gap, not a buzz.
            Other load on the CPU is almost always the cause. Turn Low latency off, or run with the machine
            otherwise idle.
          </td>
        </tr>
        <tr>
          <td>… frames dropped (amber)</td>
          <td>
            The buffer filled and the analyzer threw frames away. See <em>Two clocks</em> below.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      If the DAC clips, the badge's tooltip counts the clipped samples. Widen the output range, or lower the
      pass-through gain.
    </p>

    <h2>When the app refuses</h2>
    <ul>
      <li>
        <strong>The analyzer cannot play one.</strong> Its DAC must accept live samples. Choose another
        stimulus, or switch to an analyzer that does.
      </li>
      <li>
        <strong>The generator and the capture run at different rates.</strong> The analyzer hands one captured
        frame to one played frame. At another rate the audio would play at the wrong pitch and run out at the
        wrong speed. Set the generator to follow the capture rate. This matters most on a split bench, where
        the two rates are set separately and must be equal.
      </li>
      <li>
        <strong>A measurement is running.</strong> The app refuses to start a pass-through then. It does not
        let one silently replace the other.
      </li>
    </ul>

    <h3>Two clocks</h3>
    <p>
      One clock runs the DAC and the ADC on a QA403, a duplex sound card and the simulator. The queue stays
      full and nothing drifts.
    </p>
    <p>
      A split bench with two cards has two clocks. The queue then slowly fills or empties, and nothing here
      resamples. With 256 ms of slack, 10 ppm lasts about seven hours. 100 ppm lasts about forty minutes. Then
      the audio breaks up.
    </p>

    <h2>What it is not</h2>

    <p>
      <strong>No measurement is ever a pass-through.</strong> Every sweep, response, impedance and impulse
      run builds its own stimulus, so none of them plays one. A pass-through changes what reaches the
      amplifier. It changes no reading.
    </p>

    <p>
      <strong>Nothing here measures the chain.</strong> The response drawn above the canvas is the filter's own
      arithmetic, not a measurement of it. To measure what the insert really does, run a frequency-response
      measurement into the analyzer's output while the pass-through plays. That is what you would do with a
      hardware insert.
    </p>

    <h2>Another program as the source</h2>

    <p>
      The honest answer today is analog, and it may well be the better one. Play Spotify, or anything else,
      out of the PC's own sound card. Cable that into the analyzer's input. Let the pass-through take it from
      there.
    </p>
    <p>
      Everything between the two is analog. That means there is no second clock and nothing to resample. The
      only cost is one extra conversion each way.
    </p>

    <p>
      Tonebench cannot present itself as an audio output device for other programs to play into. That is an
      audio driver. It needs an administrator install and a signing identity. This app installs per user with
      neither.
    </p>
    <p>
      A virtual cable does the same job. It lands the audio on a capture device the analyzer can already see.
    </p>
    <ul>
      <li><strong>VB-CABLE</strong> on Windows</li>
      <li><strong>BlackHole</strong> on macOS</li>
      <li><code>module-null-sink</code> on Linux</li>
    </ul>

    <h2>On the simulator</h2>

    <p>
      The status bar's <strong>In</strong> box stands in for whatever is plugged into the input. It offers
      <strong>None</strong>, a <strong>1 kHz</strong> tone, <strong>Pink</strong> noise and
      <strong>Tape 3150</strong>. The tone and the noise are at −20 dBV.
    </p>
    <p>
      The In box <em>replaces</em> the simulator's own generator at the input. It does not add to it. That
      stops a simulated insert feeding its own output back into itself.
    </p>
    <ol>
      <li>Pick a source in the <strong>In</strong> box.</li>
      <li>Choose Pass-through.</li>
      <li>Add a filter block.</li>
    </ol>
    <p>The spectrum then shows what the chain is doing.</p>
  </div>
</template>
