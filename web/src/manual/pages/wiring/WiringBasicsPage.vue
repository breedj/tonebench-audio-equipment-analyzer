<script setup lang="ts">
import WiringDiagram from '../../../wiring/WiringDiagram.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Connections and cables</h1>

    <p>
      The analyzer has eight BNC connectors: two outputs and two inputs. Each one is a
      <strong>balanced pair</strong> (two connectors that work together) with a <strong>+</strong>
      connector and a <strong>−</strong> connector. The outer shell of every connector is chassis
      ground. The centre pins carry the two legs of the pair.
    </p>
    <p>
      The analyzer measures the difference between a pair's + and − pins. So the − connector of every
      input must be shorted to ground, whether you use that input or not. If you leave one open, the
      analyzer subtracts whatever that open pin picks up from your measurement.
    </p>

    <WiringDiagram
      :terminate="['in-l+', 'in-l-', 'in-r+', 'in-r-']"
      :height="196"
      alt="The QA403 front panel with shorting plugs fitted to all four input BNCs."
      caption="The baseline before a session: four shorting plugs and nothing else connected."
    >
      <template #default>
        <text x="320" y="180" text-anchor="middle" class="w-note">
          Shorting plugs on all four inputs — never on an output.
        </text>
      </template>
    </WiringDiagram>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Single-ended</td>
          <td>A connection that uses only the + connector. The cable shell carries the ground.</td>
        </tr>
        <tr>
          <td>Balanced</td>
          <td>A connection that uses both the + and the − connector. The signal is the difference between them.</td>
        </tr>
        <tr>
          <td>Shorting plug</td>
          <td>A BNC terminator of 0, 50 or 75 Ω. It ties a connector's centre pin to its shell.</td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test. It is the gear you are measuring.</td>
        </tr>
        <tr>
          <td>dBV</td>
          <td>A level in decibels against 1 volt rms (the steady voltage that carries the same power).</td>
        </tr>
        <tr>
          <td>Ground loop</td>
          <td>A ring of cable and ground paths that picks up hum from its surroundings.</td>
        </tr>
        <tr>
          <td>Noise density</td>
          <td>How much noise sits in each hertz of bandwidth, in dBV/√Hz.</td>
        </tr>
      </tbody>
    </table>

    <h2>Everything here is wired single-ended</h2>
    <p>
      An ordinary coaxial cable carries one signal and a ground. A single-ended connection uses the
      <strong>+</strong> connector of a pair and nothing else. The DUT's ground arrives through the
      shell.
    </p>
    <p>
      <strong>No measurement in this app is made differentially.</strong> So every page that follows
      wires it this way, and no diagram ever puts a cable on a − input.
    </p>
    <p>
      There is one exception: a DUT with a <strong>balanced input</strong> that you want to drive from
      both output legs. OUT− carries the OUT+ signal inverted. The DUT then sees twice the voltage,
      which is 6.02 dB more than the level box says.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          Set the status bar's output connection chip to bal for that wiring. Then every generator
          level is the voltage between the two legs. Leave it at unbal and the DUT receives 6.02 dB
          more than the level box says.
        </strong>
      </p>
    </div>
    <p>See <em>Status bar</em> in the Settings chapter.</p>

    <h3>The three rules for connectors</h3>
    <ul>
      <li>
        <strong>On an output</strong>, drive from <strong>+</strong> and leave <strong>−</strong>
        open.
      </li>
      <li>
        <strong>On an input</strong>, measure on <strong>+</strong> and fit a
        <strong>shorting plug</strong> to <strong>−</strong>. Use a 0, 50 or 75 Ω BNC terminator.
        <strong>Do this on every input, whether or not you use that input.</strong> It is not
        optional. It is the most expensive mistake on this bench.
      </li>
      <li>
        <strong>Never fit a shorting plug to an output.</strong> It is a short across the analyzer's
        output stage.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>Never fit a shorting plug to an output. It shorts the analyzer's output stage.</strong>
      </p>
    </div>

    <h3>What an unterminated − input costs</h3>
    <p>
      An open − input is an aerial on the inverting leg of a differential amplifier. The analyzer
      subtracts everything it picks up from the measurement. These figures come from this bench: a
      1 kHz loopback at −20 dBV.
    </p>
    <table>
      <thead>
        <tr>
          <th></th>
          <th>− inputs open</th>
          <th>− inputs plugged</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>THD</td>
          <td>−87 dB</td>
          <td>−119 dB</td>
        </tr>
        <tr>
          <td>Noise density</td>
          <td>−126 dBV/√Hz</td>
          <td>−159 dBV/√Hz</td>
        </tr>
      </tbody>
    </table>
    <p>That is a loss of 33 decibels. The fault is easy to miss, for these reasons:</p>
    <ul>
      <li>The floor is flat and white, with no mains structure.</li>
      <li>It does not move when you switch the generator off.</li>
      <li>
        It matches the <em>24 dBV range's</em> published floor while the analyzer is on the 0 dBV
        range. That mismatch is what finally gave it away.
      </li>
    </ul>
    <p>
      A plug can also work loose in mid-session. Then one channel gets worse and the other does not.
      That is the quickest proof that the fault is physical and not in the app.
    </p>

    <h3>The baseline check</h3>
    <p>Run this at the start of a session, before you connect anything to the DUT.</p>
    <ol>
      <li>Fit shorting plugs to all four inputs.</li>
      <li>Set the input range to 0 dBV.</li>
      <li>Set the sample rate to 48 kHz.</li>
      <li>Set the FFT size to 64k or more.</li>
      <li>Look at the noise.</li>
    </ol>
    <p>
      You should see about <strong>−117 dBV</strong> rms on both channels. You should see
      <strong>no mains lines at all</strong>. Mains components here are environmental: a transformer, a
      switching supply or an LED lamp. The DUT will not explain them later.
    </p>

    <h2>The +32 dBV ceiling</h2>
    <div class="manual-warning">
      <p>
        <strong>
          +32 dBV is 40 V rms, and it is the maximum the inputs will take. Into 8 Ω that is 200 W.
          Going above it damages the analyzer. No setting protects you.
        </strong>
      </p>
    </div>
    <p>
      The input range list goes up to 42 dBV. That is an internal attenuator ahead of the ADC. It is
      <strong>not</strong> a higher ceiling.
    </p>
    <p>
      Anything that can swing past 40 V rms needs an
      <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
        external divider
      </button>.
      Leave some margin as well. Clean readings want the signal a few decibels below the range.
    </p>

    <h2>Hum, ground loops and the shells</h2>
    <p>
      Every BNC shell is the same ground. Each extra cable between the analyzer and the DUT is another
      path in parallel with the last. The loop they enclose picks up whatever is around it. An FFT of a
      few hundred nanovolts per bin shows this clearly.
    </p>
    <ul>
      <li>
        <strong>Keep the drive cable short and away from the DUT's output stage.</strong> Say an
        amplifier has a gain of 20. Pickup in the input cable then reaches the analyzer twenty times
        larger than the same pickup in the output cable.
      </li>
      <li>
        <strong>Use as few cables as the measurement needs.</strong> Driving and measuring one channel
        joins the two chassis twice. The measurement fixes that loop, and the wiring cannot remove it.
        So keep both cables short. Run them alongside each other, not around opposite sides of the
        bench. That keeps the loop small.
      </li>
      <li>
        <strong>Unplug the cables a measurement is not using.</strong> See the
        <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
          power amplifier
        </button>
        page, where the loop matters most.
      </li>
      <li>
        <strong>Put the computer and the DUT on the same outlet.</strong> A laptop on its battery is
        better still. A powered USB hub often improves a desktop. It also gives the analyzer a solid
        supply.
      </li>
      <li><strong>Switch off CFL and LED lighting</strong> for noise work.</li>
    </ul>

    <h2>How to read these diagrams</h2>
    <p>
      Each page draws the analyzer's front panel with the cables a measurement needs. The colours mean
      this:
    </p>
    <ul>
      <li>
        <strong class="manual-wire-drive">Blue</strong> — the analyzer driving the DUT, from a
        generator output.
      </li>
      <li>
        <strong class="manual-wire-measure">Orange</strong> — what you measure, going back into an
        input.
      </li>
      <li>
        <strong class="manual-wire-reference">Purple, dashed</strong> — a reference. It is a second
        input that the measurement is taken relative to, not against the generated signal.
      </li>
    </ul>
    <p>
      A dark cap on a connector is a shorting plug. A dot where two lines meet is a junction. Lines
      that cross without a dot are not connected.
    </p>
    <p>
      <strong>A ground symbol is a BNC shell.</strong> The analyzer has no separate earth terminal. The
      shell of each of its eight connectors is its chassis ground. That is its only ground connection.
    </p>
    <p>
      So when a diagram draws a ground, the wire that gets there is a cable shell already in the
      picture. Some examples:
    </p>
    <ul>
      <li>the return of the coax that measures the amplifier's output;</li>
      <li>the reference resistor's end of the impedance fixture;</li>
      <li>the amplifier's own chassis, reached back through those same shells.</li>
    </ul>
    <p>
      You need no separate ground lead. Adding one only makes the loop bigger, and a bigger loop picks
      up more hum.
    </p>

    <h2>The wiring for each measurement</h2>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-loopback')">loopback</button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
          a line-level DUT
        </button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-reference')">
          the reference channel
        </button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-power-amp')">
          a power amplifier
        </button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-impedance')">
          the impedance fixture
        </button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-crosstalk')">crosstalk</button>
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
          output impedance
        </button>
      </li>
    </ul>
  </div>
</template>

<style>
/* The three cable colours, so the legend above can name them in the same ink the diagrams use. */
.manual-prose .manual-wire-drive {
  color: #2563eb;
}
.manual-prose .manual-wire-measure {
  color: #ea580c;
}
.manual-prose .manual-wire-reference {
  color: #7c3aed;
}
.dark .manual-prose .manual-wire-drive {
  color: #60a5fa;
}
.dark .manual-prose .manual-wire-measure {
  color: #fb923c;
}
.dark .manual-prose .manual-wire-reference {
  color: #a78bfa;
}
</style>
