<script setup lang="ts">
import LineLevelScene from '../../../wiring/scenes/LineLevelScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: a line-level DUT</h1>

    <p>
      This is one channel in and one channel out. It is the wiring for almost everything the app
      measures, whenever the device under test works at line level. Examples are a preamplifier, a
      filter, a phono stage, an equaliser, a crossover board or a DAC's analogue output.
    </p>
    <p>With this wiring you can measure:</p>
    <ul>
      <li>FFT spectrum;</li>
      <li>both THD sweeps;</li>
      <li>IMD;</li>
      <li>frequency response;</li>
      <li>stepped sine response;</li>
      <li>impulse response.</li>
    </ul>
    <p>
      A <em>power</em> amplifier uses the same signal path, but the levels are very different. See
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        Wiring: a power amplifier
      </button>
      for the load, the divider and the ceiling.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. It is the gear you are measuring.</td></tr>
        <tr>
          <td>Line level</td>
          <td>The normal signal level between audio gear. It is a volt or so, not amplifier power.</td>
        </tr>
        <tr>
          <td>Shorting plug</td>
          <td>A BNC terminator that ties a connector's centre pin to its shell.</td>
        </tr>
        <tr>
          <td>Input range</td>
          <td>The largest level the analyzer's input accepts, in dBV. Choose one a step above the signal.</td>
        </tr>
        <tr>
          <td>Reference</td>
          <td>A second input that records what goes into the DUT. The measurement is the ratio of the two inputs.</td>
        </tr>
        <tr>
          <td>Balanced</td>
          <td>A connection that uses a + and a − leg. The signal is the difference between them.</td>
        </tr>
        <tr>
          <td>Floating or bridged</td>
          <td>An output with neither leg at ground.</td>
        </tr>
      </tbody>
    </table>

    <h2>The basic connection</h2>
    <ol>
      <li>Connect <strong>OUT L+</strong> to the DUT's input.</li>
      <li>Connect the <strong>DUT's output</strong> to <strong>IN L+</strong>.</li>
      <li>
        Fit shorting plugs to <strong>IN L−</strong>, <strong>IN R+</strong> and
        <strong>IN R−</strong>. Fit all three, even though only one input is in use. An open − leg
        costs 33 dB of noise floor.
      </li>
      <li>Leave the unused <strong>OUT R</strong> empty.</li>
    </ol>

    <LineLevelScene />

    <div class="manual-warning">
      <p>
        <strong>Never plug an output. Never fit a shorting plug to OUT L or OUT R.</strong>
      </p>
    </div>

    <h3>Setting the levels</h3>
    <p>
      The generator's amplitude is what the DUT sees. Start low and work up. A preamplifier with 30 dB
      of gain turns −20 dBV into +10 dBV.
    </p>
    <ol>
      <li>Set the generator level low.</li>
      <li>
        Set the input range one step above the level you expect back from the DUT.
      </li>
      <li>
        Stay below the 24 dBV range if you can. There the analyzer's own noise floor jumps about 20 dB,
        because an internal relay comes in.
      </li>
    </ol>
    <p>
      You may prefer to name the level at the <em>DUT's output</em> and not at the generator. The chirp
      and stepped-sine screens have an output-referred drive mode for that. It measures the DUT's gain
      first and then sets the generator itself. It is on the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">
        Frequency response
      </button>
      page.
    </p>

    <h2>With the right input as a reference</h2>
    <p>
      Phase needs a second input that measures what actually went <em>into</em> the DUT. The same is
      true of everything built on phase: group delay, Nyquist, Nichols, margins and a pole–zero fit.
    </p>
    <p>
      The measurement is then the ratio of the two inputs. It is no longer the left input against the
      sweep the app generated. The generator, the cabling and the analyzer's own output stage divide
      out.
    </p>
    <p>You need two things:</p>
    <ol>
      <li>One extra cable, from the left output across to the right input.</li>
      <li>
        <strong>Right channel is reference</strong> turned on, on the chirp or stepped-sine screen.
      </li>
    </ol>
    <p>
      The reference has a page of its own. It covers both ways of running it and what the shared input
      range then costs:
      <button type="button" class="manual-link" @click="showPage('wiring-reference')">
        Wiring: the reference channel
      </button>.
    </p>

    <h2>A balanced DUT</h2>
    <p>
      Measure it single-ended anyway:
    </p>
    <ol>
      <li>Connect <strong>IN L+</strong> to the DUT's hot output leg.</li>
      <li>Connect the cable's shell to the DUT's ground.</li>
      <li>Leave the shorting plug on <strong>IN L−</strong>.</li>
    </ol>
    <p>
      A balanced output with both legs referenced to ground reads 6 dB lower this way. That is
      arithmetic, not a fault. You measure half the signal. The DUT's distortion and noise figures stay
      the same.
    </p>
    <p>This does not work in two cases.</p>
    <ul>
      <li>
        <strong>A floating or bridged output.</strong> Neither leg is at ground, so the shell would
        ground one of them. Measure it through an external differential probe or transformer instead.
        Enter whatever attenuation that adds as the external input gain.
      </li>
      <li>
        <strong>A balanced <em>input</em> on the DUT.</strong> Its cold leg must go somewhere. You have
        two choices. First, drive from <strong>OUT L+</strong> and tie the DUT's cold input to its own
        ground, as a single-ended source would. Second, drive from both legs: <strong>OUT L+</strong>
        to hot and <strong>OUT L−</strong> to cold. Then set the status bar's output connection to
        <strong>bal</strong>. Every generator level is then the voltage across the pair.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>
          Driving from both legs with the connection left at unbal is wrong. The DUT then receives
          6.02 dB more than the level box says.
        </strong>
      </p>
    </div>

    <h2>Common mistakes</h2>
    <ul>
      <li>
        <strong>A missing shorting plug.</strong> The floor rises about 33 dB. It stays flat and white,
        and it does not move when you switch the generator off.
      </li>
      <li>
        <strong>An input range left over from the previous measurement.</strong> Every sweep probes and
        sets the range itself. The live FFT screen does not. Check the status bar if a spectrum looks
        clipped or buried.
      </li>
    </ul>
  </div>
</template>
