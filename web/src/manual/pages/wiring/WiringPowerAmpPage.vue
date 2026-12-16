<script setup lang="ts">
import PowerAmpScene from '../../../wiring/scenes/PowerAmpScene.vue'
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Wiring: a power amplifier</h1>

    <p>
      The signal path is the same as for any
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        line-level DUT
      </button>
      (device under test, the gear you measure). You drive the input and measure the output. Three
      things change:
    </p>
    <ul>
      <li>the output needs a load;</li>
      <li>the level can exceed what the analyzer will survive;</li>
      <li>the ground between the two boxes decides your noise floor.</li>
    </ul>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Load</td><td>A resistor, or a speaker, that the amplifier drives. It draws power from the output.</td></tr>
        <tr><td>dBV</td><td>A level in decibels against 1 volt rms. Rms (root mean square) is the steady voltage that carries the same power.</td></tr>
        <tr><td>Divider</td><td>Two resistors in series that cut a voltage by a fixed ratio.</td></tr>
        <tr><td>Kelvin connection</td><td>Two separate connections to one point: one carries the load current, one measures the voltage.</td></tr>
        <tr><td>Bridged (BTL)</td><td>An amplifier that drives both speaker terminals. Neither terminal is at ground.</td></tr>
        <tr><td>Shorting plug</td><td>A BNC plug that ties a connector's centre pin to its shell.</td></tr>
        <tr><td>Ext. gain</td><td>The attenuation you put in front of an input. You tell the app about it so its levels stay true.</td></tr>
      </tbody>
    </table>

    <h2>Before anything is switched on</h2>
    <div class="manual-warning">
      <p>
        <strong>+32 dBV is 40 V rms, and it is a limit, not a range.</strong> Into 8 Ω that is 200 W.
        The input range list goes up to 42 dBV. That setting is an internal attenuator ahead of the
        ADC (analog-to-digital converter). It does not raise the ceiling. <strong>Anything that can
        swing past 40 V rms needs the divider below.</strong>
      </p>
    </div>
    <div class="manual-warning">
      <p>
        <strong>Never run a valve amplifier without a load.</strong> An output transformer driven into
        an open circuit can arc over. It can take the transformer or the valves with it.
        <strong>Fit the load first. Switch on second.</strong>
      </p>
    </div>
    <p>
      <strong>Work out the drive level before you apply it.</strong> An amplifier with 26 dB of gain
      reaches 1 W into 8 Ω (+9 dBV) from about −17 dBV in. Start below that.
    </p>

    <h2>The connection</h2>

    <PowerAmpScene />

    <ol>
      <li>
        Run <strong>OUT L+</strong> to the amplifier's input. Use an ordinary single-ended cable. Keep
        it short and away from the output stage. With 26 dB of gain, this cable's pickup arrives twenty times larger
        than the same pickup on the output cable.
      </li>
      <li>
        Run the amplifier's + terminal to <strong>IN L+</strong>. Put the same cable's shell on the
        amplifier's − terminal. This is one ordinary coaxial cable, as on the line-level page. The
        centre conductor carries the signal. The shell is the ground the analyzer measures it
        against.
      </li>
      <li>
        Keep a <strong>shorting plug on IN L−</strong>, as on every measurement. Nothing here is
        measured differentially. An open − input costs 33 dB of noise floor, whatever is on the +
        one.
      </li>
      <li>
        Fit <strong>shorting plugs on IN R+ and IN R−</strong> while the right channel is idle.
      </li>
      <li>
        Fit the load beyond the measurement tap. Take the measuring cable from the terminals
        themselves. Fit the load resistor on top of it. This is a Kelvin connection. Load current
        then does not show up as a voltage in what you measure.
      </li>
    </ol>
    <p>
      The Kelvin connection matters most for
      <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
        output impedance
      </button>, where the whole answer is a fraction of an ohm.
    </p>
    <p>
      <strong>The load must be non-inductive, and it must sit within a few tens of centimetres.</strong>
      One microhenry is 0.13 Ω at 20 kHz. That is more than a good amplifier's entire output
      impedance up there. An ordinary wirewound resistor is worse than its value suggests.
    </p>

    <h3>Never ground one side of a bridged output</h3>
    <div class="manual-warning">
      <p>
        <strong>A bridged or BTL amplifier drives both of its speaker terminals. Neither is at
        ground. The measuring cable's shell puts one of them on the analyzer's chassis. That shorts
        half the amplifier and can destroy it.</strong> The same is true of most class-D modules.
      </p>
    </div>
    <p>
      If the output is bridged, use one of these:
    </p>
    <ul>
      <li>an external differential probe;</li>
      <li>an isolating transformer that presents a ground-referenced signal to the analyzer.</li>
    </ul>
    <p>Set any attenuation it adds as the external gain (see below).</p>

    <h3>Two cables means two ground paths</h3>
    <p>
      The drive cable's shell and the measuring cable's shell both join the two chassis. The loop
      they enclose is where mains hum gets in. Nothing about the wiring can remove the second path.
      So manage the loop instead:
    </p>
    <ul>
      <li>Keep both cables short.</li>
      <li>Run them together. Do not run them around opposite sides of the bench.</li>
      <li>Keep the drive cable away from the output stage.</li>
      <li>Put the computer and the amplifier on the same outlet.</li>
    </ul>
    <p>
      Run a laptop on its battery. It is the quickest way to split the floor into mains and
      amplifier.
    </p>

    <h2>When the amplifier is bigger than the analyzer</h2>
    <p>
      Past 40 V rms, attenuate outside the analyzer. A resistive divider is enough, as long as its
      source impedance stays low. Keep it near a kilohm. With cable and input capacitance, the
      bandwidth then stays above a megahertz.
    </p>

    <figure class="manual-figure">
      <svg
        viewBox="0 0 560 200"
        role="img"
        aria-label="A resistive divider: 14.85 kilohm in series from the amplifier's output, 1 kilohm shunt to ground, with the junction going to the analyzer's left input."
      >
        <rect x="20" y="40" width="70" height="90" rx="3" />
        <text x="55" y="80" text-anchor="middle" class="label">Power</text>
        <text x="55" y="96" text-anchor="middle" class="label">amp</text>

        <line x1="90" y1="60" x2="130" y2="60" />
        <rect x="130" y="50" width="60" height="20" />
        <text x="160" y="44" text-anchor="middle" class="label">14.85 kΩ</text>
        <line x1="190" y1="60" x2="400" y2="60" />
        <circle cx="280" cy="60" r="3.5" class="node" />

        <line x1="280" y1="60" x2="280" y2="86" />
        <rect x="270" y="86" width="20" height="48" />
        <text x="298" y="114" class="label">1 kΩ</text>
        <line x1="280" y1="134" x2="280" y2="160" />

        <line x1="90" y1="110" x2="110" y2="110" />
        <line x1="110" y1="110" x2="110" y2="160" />
        <line x1="110" y1="160" x2="400" y2="160" />

        <circle cx="400" cy="60" r="3.5" class="node" />
        <text x="410" y="56" class="label">Input L+</text>
        <text x="410" y="70" class="label muted">(and its shell)</text>

        <line x1="400" y1="160" x2="400" y2="168" />
        <line x1="390" y1="168" x2="410" y2="168" />
        <line x1="394" y1="173" x2="406" y2="173" />
        <line x1="398" y1="178" x2="402" y2="178" />
      </svg>
      <figcaption>
        A 24 dB divider. The ratio is 15.85:1. So 56.6 V rms (400 W into 8 Ω) arrives as 3.57 V rms.
        Tell the app about it with an external gain of −24 dB.
      </figcaption>
    </figure>

    <div class="manual-warning">
      <p>
        <strong>Enter the attenuation as a negative number, in dB.</strong> A 10:1 divider is −20 dB.
        <strong>If you type +20, every level in the app reads twenty decibels too high.</strong>
        Nothing on screen will contradict it.
      </p>
    </div>

    <ol>
      <li>
        Click the <strong>Ext. gain</strong> badge in the status bar. It carries a pencil.
      </li>
      <li>
        Enter the attenuation for each input as a negative number: −24 for the divider above, −20 for
        a plain 10:1.
      </li>
      <li>
        <strong>Set both channels if both go through a divider.</strong> A measurement that references
        the right input has a divider on one side only. Examples are output impedance with the
        complex method, and an impedance fixture. The app cannot guess which side has the divider.
      </li>
    </ol>
    <p>
      Every level the app reports is then the amplifier's, not the analyzer's. This covers the
      spectrum, meters, sweeps and output-referred drive targets. The input range the app chooses
      still refers to what the analyzer actually sees.
    </p>

    <div class="manual-warning">
      <p>
        <strong>Use resistors rated at ten times the working dissipation.</strong> 400 W into 8 Ω
        puts about 3.6 mA through a 15.85 kΩ divider, so 200 mW in total. A 1 W shunt and a 2 W
        series resistor keep them cool. They then do not drift, and they add no low-frequency
        thermal distortion.
      </p>
    </div>
    <p>
      <strong>Take the divider out for noise measurements.</strong> Its own thermal noise is around
      4 nV/√Hz. With the amplifier idling, there is nothing to attenuate.
    </p>

    <h2>Related</h2>
    <p>Two amplifier measurements have their own wiring:</p>
    <ul>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-output-impedance')">
          Output impedance and damping factor
        </button>
        needs two loads and a pause in the middle.
      </li>
      <li>
        <button type="button" class="manual-link" @click="showPage('wiring-crosstalk')">Crosstalk</button>
        needs both channels loaded at once.
      </li>
    </ul>
  </div>
</template>
