<script setup lang="ts">
import ImpedanceFixtureScene from '../../../wiring/scenes/ImpedanceFixtureScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: the impedance fixture</h1>

    <p>
      The analyzer measures voltages, not impedance. So you put a known <strong>reference
      resistor</strong> in series between the generator and the DUT. The DUT (device under test) is
      the part you measure. The resistor and the DUT form a divider. The impedance falls out of the ratio of the
      two voltages:
      <code>Z = R · H / (1 − H)</code>.
    </p>
    <p>
      Here R is the reference resistor and H is the ratio of the two voltages. One input measures the
      generator side of the resistor. The other input measures the junction where the resistor meets
      the DUT.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Impedance (Z)</td><td>How much a part resists an AC signal, in ohms (Ω). It can also shift the phase.</td></tr>
        <tr><td>Reference resistor</td><td>The known resistor in series with the DUT.</td></tr>
        <tr><td>Reference channel</td><td>The input that measures the generator side of the resistor.</td></tr>
        <tr><td>Open standard</td><td>A calibration capture with the DUT's terminals unconnected.</td></tr>
        <tr><td>Short standard</td><td>A calibration capture with the DUT's position joined by a wire.</td></tr>
        <tr><td>|H|</td><td>The size of the voltage ratio. It is 1 when both inputs read the same.</td></tr>
        <tr><td>Shorting plug</td><td>A BNC plug that ties a connector's centre pin to its shell.</td></tr>
      </tbody>
    </table>

    <h2>The connection</h2>

    <ImpedanceFixtureScene />

    <ol>
      <li>Connect <strong>OUT L+</strong> to one end of the reference resistor.</li>
      <li>
        Connect <strong>IN L+</strong> to the same end, the generator side. This is the
        <strong>reference channel</strong>. Left is the app's default.
      </li>
      <li>Connect <strong>IN R+</strong> to the other end, where the resistor meets the DUT.</li>
      <li>
        Connect the <strong>DUT from there to ground</strong>. Ground is the cable shells. The DUT
        can be a loudspeaker, a crossover, a capacitor or an inductor. It has two terminals, and
        neither is special.
      </li>
      <li>Fit <strong>shorting plugs on IN L− and IN R−</strong>.</li>
      <li>
        Enter the resistor's <em>measured</em> value in the panel. The answer is directly
        proportional to it. A 5 % resistor gives a 5 % error. Measure the resistor. Do not read the
        colour bands.
      </li>
    </ol>

    <h3>Choosing the resistor</h3>
    <p>
      Both inputs share one input range. Whatever the divider throws away is signal-to-noise that the
      DUT channel never gets. So pick a reference near the impedance you expect.
    </p>
    <ul>
      <li>
        100 Ω measuring an 8 Ω driver puts the measured node 22.6 dB below the drive. This works.
      </li>
      <li>27 Ω works better.</li>
    </ul>
    <p>The panel shows where an 8 Ω load would sit for whatever value you enter.</p>

    <h3>Getting the reference channel the wrong way round</h3>
    <p>
      Suppose IN R+ ends up on the generator side and IN L+ on the junction. The divider then
      inverts. The chart shows a flat <em>negative</em> impedance with the phase pinned at ±180°. An
      8 Ω load reads about −108 Ω.
    </p>
    <div class="manual-warning">
      <p>
        <strong>A passive load cannot read a negative impedance.</strong> If you see one, the
        reference channel is the wrong way round. The run then finishes with an amber warning that
        names the other channel. Either move the cables, or change
        <strong>Reference channel</strong>.
      </p>
    </div>

    <h2>The calibration standards</h2>
    <p>
      You capture two standards. Change the DUT position and touch nothing else:
    </p>

    <figure class="manual-figure">
      <svg
        viewBox="0 0 520 170"
        role="img"
        aria-label="Two fixtures side by side: the short standard replaces the device under test with a wire to ground, the open standard leaves its terminals unconnected."
      >
        <!-- Short -->
        <text x="120" y="22" text-anchor="middle" class="label">Short</text>
        <line x1="20" y1="60" x2="60" y2="60" />
        <text x="20" y="52" class="label muted">from OUT</text>
        <rect x="60" y="50" width="50" height="20" />
        <text x="85" y="44" text-anchor="middle" class="label">R</text>
        <line x1="110" y1="60" x2="160" y2="60" />
        <circle cx="160" cy="60" r="3.5" class="node" />
        <line x1="160" y1="60" x2="160" y2="130" />
        <line x1="120" y1="130" x2="200" y2="130" />
        <line x1="160" y1="130" x2="160" y2="138" />
        <line x1="150" y1="138" x2="170" y2="138" />
        <line x1="154" y1="143" x2="166" y2="143" />
        <text x="172" y="100" class="label muted">a wire</text>

        <!-- Open -->
        <text x="380" y="22" text-anchor="middle" class="label">Open</text>
        <line x1="280" y1="60" x2="320" y2="60" />
        <text x="280" y="52" class="label muted">from OUT</text>
        <rect x="320" y="50" width="50" height="20" />
        <text x="345" y="44" text-anchor="middle" class="label">R</text>
        <line x1="370" y1="60" x2="420" y2="60" />
        <circle cx="420" cy="60" r="3.5" class="node" />
        <line x1="420" y1="60" x2="420" y2="88" />
        <line x1="410" y1="88" x2="430" y2="88" />
        <text x="438" y="92" class="label muted">nothing</text>
        <text x="438" y="106" class="label muted">connected</text>
        <line x1="380" y1="130" x2="460" y2="130" />
        <line x1="420" y1="130" x2="420" y2="138" />
        <line x1="410" y1="138" x2="430" y2="138" />
        <line x1="414" y1="143" x2="426" y2="143" />
      </svg>
      <figcaption>
        Both standards are the same fixture with the DUT position changed. The leads stay where they
        are. Their own resistance and inductance is exactly what the short measures.
      </figcaption>
    </figure>

    <ul>
      <li>
        <strong>Open:</strong> leave the DUT's terminals unconnected, leads and all. It reads |H|
        close to 1. The two input channels then differ only by their gain mismatch.
      </li>
      <li>
        <strong>Short:</strong> join the leads at the point where the DUT would connect. It reads |H|
        near zero, typically 60 dB down. What it captures is the leads.
      </li>
      <li>
        <strong>Drive the short harder.</strong> A shorted fixture is the quietest thing this
        measurement ever sees. So the calibration has its own level. Here is a real lead set. At −20 dBV, the short read 0.207 Ω at −22.5°. The phase wandered ±20°.
        The same leads at 0 dBV read a flat 0.127 Ω at +0.8°. The standards are linear. A louder capture is not a less
        accurate one.
      </li>
    </ul>

    <div class="manual-warning">
      <p>
        <strong>Capture each standard in the right state.</strong> The app says so if you do not. It
        warns when you capture the standard, and again at the start of every run it will correct.
        <strong>An "open" that is really a short inflates every later reading by about 60 dB.</strong>
        Each reading then shows as minus the reference resistor, flat, at ±180°.
      </p>
    </div>

    <p>
      The full treatment is on the
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      page. It covers what the standards do to the arithmetic. It covers the analyzer's own 100 kΩ
      input impedance in parallel with the DUT. It also says which stimulus to use.
    </p>

    <h2>A driver still connected to an amplifier</h2>
    <div class="manual-warning">
      <p>
        <strong>Do not measure a driver that is still connected to an amplifier.</strong> The fixture
        drives the DUT from the analyzer's own output. An amplifier's output stage across it is a low
        impedance in parallel with the driver. The generator then drives the amplifier's output
        backwards. <strong>Disconnect the loudspeaker from everything first.</strong>
      </p>
    </div>
  </div>
</template>
