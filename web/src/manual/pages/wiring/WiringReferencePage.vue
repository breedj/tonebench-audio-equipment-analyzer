<script setup lang="ts">
import ReferenceLoopScene from '../../../wiring/scenes/ReferenceLoopScene.vue'
import ReferenceTeeScene from '../../../wiring/scenes/ReferenceTeeScene.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: the reference channel</h1>

    <p>
      Add one extra cable: <strong>left output to right input</strong>. The right input then carries
      the signal that really drives the DUT (device under test, the gear you measure). The analyzer
      measures the left input <em>relative to</em> that signal.
    </p>
    <p>
      Use this wiring for
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        Frequency response
      </button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">
        Stepped sine response
      </button>
      with <strong>Right channel is reference</strong> ticked. That setting turns a level curve into a
      transfer function (the gain of the DUT at each frequency). It also gives the phase a meaning.
    </p>
    <p>
      Everything else is the ordinary
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        line-level
      </button>
      or
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        power amplifier
      </button>
      wiring. The reference is an addition to it. It is not a different wiring.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Reference channel</td><td>The input that carries the signal driving the DUT. Here it is the right input.</td></tr>
        <tr><td>Transfer function</td><td>The ratio of the DUT's output to its input, at every frequency.</td></tr>
        <tr><td>Phase</td><td>How far the output wave is shifted in time against the input wave, measured as an angle.</td></tr>
        <tr><td>Coherence</td><td>A number from 0 to 1. It says how well the two inputs agree. Near 1 is good.</td></tr>
        <tr><td>T-piece</td><td>A BNC connector that splits one cable into two.</td></tr>
        <tr><td>Shorting plug</td><td>A BNC plug that ties a connector's centre pin to its shell.</td></tr>
      </tbody>
    </table>

    <h2>Why a second input</h2>
    <p>
      Without a reference, the analyzer measures the left input against the sweep the app
      <em>generated</em>. That sweep is the set of numbers it asked the DAC (digital-to-analog
      converter) to play. Several things sit between those numbers and the DUT's input:
    </p>
    <ul>
      <li>the output stage's own response;</li>
      <li>the output attenuator;</li>
      <li>the cable;</li>
      <li>whatever the DUT's input impedance does to the source that drives it.</li>
    </ul>
    <p>All of that ends up in your answer, and none of it is the DUT.</p>
    <p>
      With a reference, the measurement is a <strong>ratio of two inputs taken from the same
      capture</strong>. All of that divides out. You get three things you cannot get any other way:
    </p>
    <ul>
      <li>
        <strong>Gain as a real transfer function.</strong> The <em>Gain</em> trace exists only in
        this mode. Without the reference, you get the left channel's own output level. It is shifted
        by the drive level the app commanded.
      </li>
      <li>
        <strong>Phase that belongs to the DUT.</strong> With the reference, the phase is
        <code>arg(L/R)</code>. That is the phase difference between two measured signals. Without it,
        a chirp's phase is only excess phase against the synthesised sweep. A stepped sine has no
        phase at all. One tone has no capture trigger, so one channel's absolute phase is wherever
        the record happened to land.
      </li>
      <li>
        <strong>Everything built on phase.</strong> Group delay and phase delay work. The Nyquist,
        Nichols, pole–zero and |H(s)| views mean what they claim. Without a reference, they describe
        the analyzer's own path as well as the DUT's.
      </li>
    </ul>

    <h2>The wiring</h2>

    <ReferenceTeeScene />

    <ol>
      <li>
        Put a BNC T-piece on the DUT's input. Run a cable from <strong>OUT L+</strong> to the
        T-piece.
      </li>
      <li>Run one leg of the T-piece on to the DUT's input.</li>
      <li>Run the other leg of the T-piece across to <strong>IN R+</strong>.</li>
      <li>Run the <strong>DUT output</strong> to <strong>IN L+</strong>, as on any other measurement.</li>
      <li>
        Fit <strong>shorting plugs on IN L− and IN R−</strong>. The analyzer reads both inputs
        single-ended, so only the + connectors carry a cable.
      </li>
      <li>Leave <strong>OUT R+</strong> empty.</li>
    </ol>

    <div class="manual-warning">
      <p>
        <strong>Never plug a cable into an output you do not use.</strong> The right output does play
        (see below). Here it plays into nothing, which is harmless.
      </p>
    </div>
    <div class="manual-warning">
      <p>
        <strong>Do not leave IN L− or IN R− open.</strong> An open − leg raises the reference channel's noise floor by about 33 dB. It does the same to the measuring channel.
      </p>
    </div>

    <p>
      <strong>Put the T-piece at the DUT's end of the cable.</strong> This is the whole point of this
      wiring. The reference is then taken at the node the DUT is really driven from. The drive cable
      and the DUT's own input loading are both inside what divides out.
    </p>

    <h2>Turning it on</h2>

    <SettingsTable
      :headings="['Screen', 'What to set']"
      :rows="[
        [
          'Frequency response',
          'Tick Right channel is reference. Nothing else is needed. The chirp plays on both output channels whatever you do. Both wirings therefore feed the right input the same stimulus.',
        ],
        [
          'Stepped sine response',
          'Tick Right channel is reference. This locks Generator channels ▸ Right on. The app assumes the right output feeds the reference. It will not let you ask for a reference with no stimulus on it.',
        ],
        [
          'Impulse response',
          'In the Reference section, set Divide by to Right input channel. It is the same wiring, used the same way.',
        ],
      ]"
    />

    <div class="manual-note">
      <p>
        <strong>The Stepped sine screen locks the right generator on. On this wiring that output goes
        nowhere.</strong> That is not a conflict. The lock exists so you cannot divide the left
        channel by an input that sits on nothing. It can only see whether the <em>generator</em> is
        voiced. The right <em>input</em> is fed from the left output through the T-piece. That is what
        matters. A right output that plays into an unconnected socket costs nothing.
      </p>
    </div>

    <h2>The alternative: right output to right input</h2>
    <p>
      Both output channels play the same stimulus on both of these measurements. So you can also loop
      <strong>OUT R+</strong> straight to <strong>IN R+</strong>. The right input then gets the signal
      it needs. You need no T-piece and no stub.
    </p>

    <ReferenceLoopScene />

    <p>
      The Stepped sine screen's own tooltip describes this wiring.
      <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
        Output impedance
      </button>
      uses it too. That measurement has both channels playing anyway. Its two passes differ by a few
      hundredths of a decibel. A spare cable is worth more than a T-piece there.
    </p>
    <p>
      <strong>This wiring cancels less.</strong> The reference now travels through the <em>right</em>
      output stage and the right input. It does not travel through the cable that drives the DUT. So
      the difference between the two output channels stays in the answer. So does anything the DUT's
      input does to the source.
    </p>
    <p>Choose between the two wirings like this:</p>
    <ul>
      <li>Use the T-piece wherever you can.</li>
      <li>Use the loop where a T-piece would mean a long stub.</li>
      <li>Use the loop where the DUT's input is already a loop-through.</li>
      <li>Use the loop where you have a cable and no T-piece.</li>
    </ul>

    <h2>One input range serves both inputs</h2>
    <p>
      The analyzer has a single input range. The app sets it from whichever channel shows the larger
      peak. With no reference, this does not matter, because only one input carries a signal. With a
      reference, the two inputs carry <em>different</em> levels. The quiet one gets whatever range
      the loud one chose.
    </p>
    <ul>
      <li>
        <strong>A DUT with gain.</strong> The DUT's output sets the range. The reference sits that
        much further down it. A preamplifier with 30 dB of gain leaves the reference 30 dB into the
        range.
      </li>
      <li>
        <strong>A DUT that attenuates</strong> (a passive filter, an L-pad, a crossover network, or
        an amplifier measured through a
        <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
          divider
        </button>). It is the other way about. The drive sets the range. The DUT's output is then the
        channel that runs close to the floor.
      </li>
    </ul>
    <p>
      A gap of 30 or 40 decibels either way is comfortable. Past that, the quiet channel measures the
      analyzer's own noise instead of a signal. The <em>Gain</em> trace's coherence then falls. It
      falls at the band edges first, because the DUT is quietest there anyway.
    </p>
    <p>
      To fix it, attenuate the <em>loud</em> side with a divider. Then enter that attenuation as
      <strong>Ext. gain</strong> for that input. The setting is per input for exactly this reason.
      Lowering the drive moves both channels together and buys nothing.
    </p>

    <h2>What the reference does not cancel</h2>
    <p>
      A reference divides out everything <em>ahead</em> of the two taps. It divides out nothing behind
      them. The analyzer's two input channels are still two different channels. Their difference is
      the floor under every measurement made this way.
    </p>
    <p>
      On this bench the floor is small. A loopback chirp with the reference on reads flat to about
      <strong>0.01 dB</strong>. That is the mismatch measured directly. Both inputs sit behind the
      same converters and the same analog filters. See
      <button type="button" class="manual-link" @click="showPage('analyzer-specs')">
        the analyzer's own figures
      </button>.
    </p>
    <p>
      This is also the standing sanity check for this wiring. Run the measurement with the DUT out of
      the path. Use a
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">loopback</button>
      with both cables fitted. The Gain trace then <em>is</em> the mismatch of the two input channels.
      Anything you see there will be in your next result too.
    </p>
    <p>
      For an impulse measurement's band edges, use a stored loopback calibration. It is the proper
      tool, not a reference channel.
    </p>

    <h2>Reading the result</h2>
    <ul>
      <li>
        <strong>The Right channel checkbox is not offered in this mode.</strong> The right input's
        dBV trace would show the drive, not a measurement of anything. So the Display panel hides it.
        The curve to read is <em>Gain</em>.
      </li>
      <li>
        <strong>“Removed N sample delay” appears only with a measured reference.</strong> Only then is
        it a delay. The chirp is periodic and there is no trigger. A record therefore starts at an
        arbitrary point in the sweep. Measured against the synthesised sweep, that rotation is only
        where the capture landed. It means nothing. With the reference, both spectra come from one
        capture. The rotation is common to both and cancels. What is left is the DUT's own
        propagation delay.
      </li>
      <li>
        <strong>The delay is restored on the Gain trace and not on the Left one.</strong> Left is
        excess phase against the synthesised sweep. Gain carries the physical delay. That is why you
        read group delay and phase delay off it.
      </li>
      <li>
        <strong>Coherence is the reference's own health check.</strong> The Gain trace has a coherence
        of its own. The analyzer estimates left against right directly. It does not divide two
        separate results. Near 1.0 across the band means the two inputs agree. A band where it
        collapses is a band where one input has nothing in it.
      </li>
    </ul>

    <h2>Common mistakes</h2>
    <ul>
      <li>
        <strong>Reference ticked with nothing on IN R+.</strong> The analyzer divides the left
        channel by whatever noise that input sits on. That gives a full, plausible-looking curve of
        nothing, with coherence on the floor. The app refuses the one case it can see: a reference
        with the right generator switched off. It cannot see a missing cable.
      </li>
      <li>
        <strong>The T-piece at the panel instead of at the DUT.</strong> A long stub on to the DUT
        then sits outside what divides out. The measurement includes the cable. This wiring exists to
        remove exactly that.
      </li>
      <li>
        <strong>A missing shorting plug on IN R−.</strong> It is easy to fit plugs for a one-channel measurement. You then forget that the reference makes the right input a working input.
        The floor rises about 33 dB and the coherence goes with it.
      </li>
      <li>
        <strong>A divider on one side only, with Ext. gain set for both inputs or for neither.</strong>
        With a reference, the two inputs are no longer symmetrical. The app cannot guess which input
        the divider is on.
      </li>
      <li>
        <strong>Expecting the reference to fix a level problem.</strong> It divides out the source,
        not the range. If the DUT's output is 40 dB from the drive, one channel still sits near the
        analyzer's floor. That is true whichever way you take the ratio.
      </li>
    </ul>
  </div>
</template>
