<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The simulated bench, in the order a sample passes through it. The right input is described in the text.
const wiring = `flowchart TD
  G["Generator<br/>the same stimulus on both channels<br/>hard-clipped at the output range"] --> H["Harmonic stack on each tone<br/>(the Harmonics box)"]
  H --> D["DUT model<br/>left input only"]
  D --> Z["Zout and Load divider<br/>left channel"]
  Z --> X["Crosstalk<br/>(the Crosstalk box)"]
  X --> N["Hum and noise added"]
  N --> A["ADC soft clip<br/>at the input range"]
  A --> I["Left and right inputs"]`

// Which of the knobs a measurement shows, by the rules in simulator/knobs.ts.
const knobRules = `flowchart TD
  A["Open a measurement"] --> B{"Is the knob engaged?<br/>Not at None, Open or unticked"}
  B -->|Yes| C["Show it, on every screen"]
  B -->|No| D{"Can this measurement read it?"}
  D -->|Yes| E["Show it"]
  D -->|No| F["Hide it<br/>The ⋯ button brings it back"]`
</script>

<template>
  <div>
    <h1>Using the simulator</h1>

    <p>
      The simulator is a second analyzer built into the app. It is a QA403 that does not exist. It has
      a generator, two inputs and a device under test (DUT) already patched between them. It does
      everything a real QA403 does: ranges, sample rates, the generator and both channels. Its signals
      come from known numbers, not from a cable.
    </p>
    <p>Use it to:</p>
    <ul>
      <li>learn a measurement screen before you wire a bench;</li>
      <li>check that the analysis reads a known device correctly;</li>
      <li>work on a laptop when the QA403 is at home.</li>
    </ul>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>DUT</td><td>Device under test. In the simulator it is a model of a device.</td></tr>
        <tr>
          <td>Knob</td>
          <td>One of the simulator controls in the status bar: a tick box or a dropdown.</td>
        </tr>
        <tr>
          <td>Model</td>
          <td>A small circuit with numbers you can check. It stands in for a real device.</td>
        </tr>
        <tr>
          <td>Harmonic stack</td>
          <td>
            A fixed set of extra tones added to each generator tone. They sit at 2, 3, 4 … times its
            frequency.
          </td>
        </tr>
        <tr>
          <td>dBc</td>
          <td>A level in decibels against the main tone. −46 dBc is a small fraction of that tone.</td>
        </tr>
        <tr>
          <td>Zout</td>
          <td>Output impedance: how much the amplifier's output resists current.</td>
        </tr>
        <tr>
          <td>Load</td>
          <td>What hangs on the amplifier's output, such as a resistor that stands in for a loudspeaker.</td>
        </tr>
        <tr>
          <td>Nonlinear</td>
          <td>A device that distorts. Its output is not a scaled copy of its input.</td>
        </tr>
        <tr>
          <td>Fixture</td>
          <td>
            A reference resistor with a load across it, wired for the impedance screen. It is a test
            circuit, not an amplifier.
          </td>
        </tr>
        <tr>
          <td>Pass-through</td>
          <td>Using the analyzer as an insert: audio comes in, goes through a filter chain and goes out.</td>
        </tr>
      </tbody>
    </table>

    <h2>Select the simulator</h2>
    <ol>
      <li>Stop any running measurement. The switch does not work while one runs.</li>
      <li>
        Open the <strong>Analyzer</strong> dropdown in the status bar. Choose <strong>Simulator</strong>.
        Choose <strong>QA40x</strong> to switch back. The switch is live, with no restart.
      </li>
    </ol>
    <p>
      Starting the app with <code>--simulate</code> (or <code>run-simulator.bat</code>) only picks the
      analyzer it <em>starts</em> on. With the simulator selected, the status bar shows
      <strong>Simulated</strong>. A row of controls sits beside it.
    </p>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom: a green connected pill with a Simulated tag, the Analyzer picker, the simulator switches, the DUT picker, Ext. gain, Ranging, Attenuation and the output range with an unbalanced chip."
      caption="The status bar while the simulator is selected, on the FFT screen: Noise, Hum, Harmonics, Crosstalk, In and DUT."
    />

    <h2>The simulator controls</h2>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Noise</td>
          <td>
            <p>
              Adds a white noise floor of −150 dBV/√Hz. It has a little 1/f texture below a few hundred
              hertz. It is added after the DUT. It is on by default.
            </p>
            <ul>
              <li>
                Take an FFT screen at 192 kHz with 65536 points and a Hann window. The floor reads near
                −144 dBV per bin.
              </li>
              <li>
                It reads as −150 on the <strong>Noise dBV/√Hz</strong> tile at any FFT size.
              </li>
              <li>Turn it off for a noise-free run. That makes a simulated result exactly reproducible.</li>
              <li>
                To watch a weighting at work, turn the generator off, leave Noise on and Hum off.
                A-weighting takes the flat floor down by about 2 dB over 20 Hz – 20 kHz. It takes the hum
                stack down by about 22 dB.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Hum</td>
          <td>
            Adds mains hum: 50 Hz at −90 dBV, then 100 and 150 Hz, each 6 dB lower. It is also added
            after the DUT. A DUT's own roll-off never removes it. A real bench works the same way, because hum is picked
            up on the input side. It is off by default.
          </td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>
            <p>
              Which device or fixture the simulator pretends is in the path. The default,
              <strong>Straight wire</strong>, is nothing at all. The dropdown has eight groups. They are
              listed below, and every model has a page of its own.
            </p>
            <p>
              A DUT model is the device's <em>open-circuit</em> behaviour: its response or its
              distortion. It has no output impedance of its own. That is what the next two controls add.
            </p>
          </td>
        </tr>
        <tr>
          <td>Harmonics</td>
          <td>
            Gives every generator tone a fixed harmonic stack. H2 is at −46 dBc, H3 at −60 dBc, and each
            order after that is 12 dB lower. The stack stands in for a distorting source. It is on by
            default, so a linear model has a THD to show. The nine distorting models grey the box out and
            switch the stack off. See <em>How it is wired</em> below.
          </td>
        </tr>
        <tr>
          <td>Crosstalk</td>
          <td>
            Couples each channel into the other at −70 dB through the audio band. The coupling rises
            above 6 kHz. With the box off, the channels are perfectly separate. See below.
          </td>
        </tr>
        <tr>
          <td>Zout</td>
          <td>
            <p>
              The output impedance that the simulated amplifier presents at its terminals. Choose one:
            </p>
            <ul>
              <li><strong>None</strong>: an ideal source. This is the default.</li>
              <li><strong>0.03 Ω + 1.5 µH</strong>: a solid-state output with its coil.</li>
              <li>
                <strong>2 Ω + 0.3 mH</strong>: a tube amplifier's output-transformer leakage.
              </li>
            </ul>
            <p>
              Zout is a property of the amplifier, separate from the DUT model. It only does anything
              once a load is connected.
            </p>
          </td>
        </tr>
        <tr>
          <td>Load</td>
          <td>
            What hangs on the amplifier's terminals: <strong>Open</strong> (the default), 8 Ω or 4 Ω.
            With a Zout set, the two form a voltage divider that every measurement sees. Swap the load
            between the two passes of an output-impedance run, as you would swap the resistor on a
            bench.
          </td>
        </tr>
        <tr>
          <td>In</td>
          <td>
            <p>
              What is plugged into the simulated analyzer's <em>input</em>. It is the stand-in for a CD
              player, so a
              <a class="manual-link" href="#" @click.prevent="showPage('passthrough')">pass-through</a>
              has something to pass through. Choose one:
            </p>
            <ul>
              <li><strong>None</strong>: the default.</li>
              <li><strong>1 kHz</strong>: a 1 kHz tone at −20 dBV.</li>
              <li><strong>Pink</strong>: pink noise at −20 dBV.</li>
              <li>
                <strong>Tape 3150</strong>: a 3150 Hz wow and flutter test tone at −20 dBV. See
                <button type="button" class="manual-link" @click="showPage('sim-tape-transport')">Tape 3150</button>.
              </li>
            </ul>
            <p>
              The source <em>replaces</em> what the simulator's own generator puts on the input. It does
              not add to it. The simulator wires its generator to its own input. Adding would patch an
              insert straight back into itself.
            </p>
          </td>
        </tr>
        <tr>
          <td>⋯</td>
          <td>
            Shows every simulator control, including the ones this measurement cannot read. Press it
            again to go back. It lasts as long as the window and is not remembered.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      All of them take effect immediately, even mid-run. Change the DUT while a live spectrum is on
      screen and you see the difference at once. That is the clearest thing the simulator can show.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Do not change a control part-way through a sweep.</strong> You would get a result that was
        measured under two different conditions.
      </p>
    </div>

    <h2>Which controls the row shows</h2>
    <ManualShot
      shot="ui-status-knobs-few"
      :width="1600"
      :height="78"
      alt="The status bar on the THD vs frequency screen. It shows only the Noise, Hum and Harmonics boxes and the DUT list, with a small more button after them."
      caption="THD vs frequency: only the controls this measurement reads."
    />
    <ManualShot
      shot="ui-status-knobs-all"
      :width="1600"
      :height="78"
      alt="The same status bar after pressing the more button. It now also shows the Crosstalk box and the Zout, Load and In lists."
      caption="The same bar with the more button pressed: every control."
    />
    <p>
      <strong>The row shows only the controls that the open measurement can read.</strong> The rules are
      in the table. <strong>Noise</strong>, <strong>Hum</strong> and <strong>DUT</strong> are always there.
    </p>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>Shown on</th>
          <th>Why</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Harmonics</td>
          <td>
            FFT analysis, THD vs frequency, THD vs amplitude, IMD vs amplitude, Oscilloscope and Monitor
            (warm-up and drift).
          </td>
          <td>
            The harmonic stack reaches the analyzer through a sine tone and nothing else. A chirp carries
            no stack at all. A stepped sine is read one bin at a time, and the stack never lands in that
            bin. The oscilloscope shows the stack as a sine that is not quite a sine.
          </td>
        </tr>
        <tr>
          <td>Crosstalk</td>
          <td>
            FFT analysis, Frequency response, Stepped sine response, Impulse response, Impedance,
            Crosstalk, Output impedance / damping factor, Oscilloscope and Potentiometer tracking.
          </td>
          <td>
            These read both channels against each other. The three per-channel distortion sweeps read
            one channel's tone and its harmonics, and the leak is the same tone again.
          </td>
        </tr>
        <tr>
          <td>Zout and Load</td>
          <td>Output impedance / damping factor.</td>
          <td>It is the one measurement whose subject they are. They are shown and hidden together.</td>
        </tr>
        <tr>
          <td>In</td>
          <td>FFT analysis and Wow &amp; flutter.</td>
          <td>
            The FFT screen is where a pass-through is composed. Wow and flutter reads the tape source,
            the only simulated source whose speed wanders.
          </td>
        </tr>
        <tr>
          <td>Noise and Hum</td>
          <td>Every measurement.</td>
          <td>
            Both are added to both channels after everything else. They set the floor of every
            measurement there is.
          </td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Every measurement.</td>
          <td>
            The list is never narrowed. A model that does not suit the screen is what prompts the amber
            line that explains why.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      With no measurement open (the welcome screen or the trash), the row shows every control.
    </p>
    <p>Two details matter here:</p>
    <ol>
      <li>
        <strong>A control that is doing something is never hidden.</strong> This is the second tier of
        the rule. An output stage with a load on it divides the left channel on every measurement, not
        only the load-step one. So once Zout and Load are set, they stay on screen everywhere. They stay until you
        put them back to <em>None</em> and <em>Open</em>. The two are shown and hidden together. If one
        were hidden, setting the other would hide the box you need. A ticked <strong>Crosstalk</strong>
        box and an <strong>In</strong> source that is not None are the same.
      </li>
      <li>
        <strong>Harmonics</strong> is the only control the first tier hides. It is hidden because it
        provably cannot change what those screens read.
      </li>
    </ol>
    <ManualDiagram
      :chart="knobRules"
      label="How the status bar decides which simulator controls to show"
      caption="Harmonics is the only one that is hidden for good on a screen that cannot read it."
    />
    <p>
      The <strong>⋯</strong> button at the end of the row brings the whole set back. Use it to switch
      something on from a screen that does not use it. It appears only while something is hidden.
    </p>

    <h2>How it is wired</h2>
    <p>The simulated bench is patched the way a real one is. To read its results, you need to know how.</p>
    <ManualDiagram
      :chart="wiring"
      label="The path of a signal through the simulated bench"
      caption="The right input is a clean tap of the generator, except for the impedance fixtures and the stereo pot."
    />
    <ul>
      <li>
        <strong>Both generator channels play the same stimulus</strong>, exactly as on the hardware. With
        <strong>Harmonics</strong> ticked, each generator tone carries a fixed harmonic stack. H2 is at
        −46 dBc, H3 at −60 dBc, and every order above that is 12 dB lower. The stack is the same at 1 mV
        and at 1 V. That is why every <em>linear</em> model reads 0.51 % THD at any level. It is also why
        the distorting models switch the stack off. The box starts <em>checked</em>, and so does
        <strong>Noise</strong>. Only <strong>Hum</strong> starts unchecked. So an untouched simulator is a
        <em>plausible</em> bench, not an impossible one. See
        <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>
        for what each box adds. That page also says why a noise floor is a default and not an impairment.
      </li>
      <li>
        <strong>A DUT model sits on the left input only.</strong> The left input measures the device. The
        right input taps the generator as a clean reference, as you would wire a bench. That keeps
        <em>Right channel is reference</em> meaningful in simulation. Filtering both channels would divide
        the DUT straight back out of any two-channel ratio.
      </li>
      <li>
        <strong>An impedance fixture sits on the right input only.</strong> It is the other way round for
        the same reason. A series-resistor fixture has the generator side on the left. That is the
        impedance screen's default reference. The junction with the load is on the right.
      </li>
      <li>
        <strong>Every DUT is unity gain in its passband.</strong> Switching a model on changes the
        <em>shape</em> of what comes back, not its level. There are two exceptions. The phono stage reaches
        +19 dB at 20 Hz. Its RIAA curve is only recognisable when it is referenced to 1 kHz. The
        fixtures attenuate, because a voltage divider never reads unity.
      </li>
      <li>
        <p>
          <strong>The amplifier is an ideal source until Zout says otherwise.</strong> Every DUT model
          describes an amplifier's <em>open-circuit</em> behaviour: what its terminals do with nothing
          connected. None of them has an output impedance. On its own, a DUT model drives any load exactly
          as it drives none.
        </p>
        <p>
          The status bar's <strong>Zout</strong> dropdown is a separate property of the same amplifier. It
          sets the impedance of the terminals:
        </p>
        <ul>
          <li><strong>None</strong>.</li>
          <li>
            <strong>0.03 Ω + 1.5 µH</strong>: a solid-state output with its coil. It is the BC-1 of the
            QuantAsylum tutorial, with a damping factor (DF) of 286.
          </li>
          <li>
            <strong>2 Ω + 0.3 mH</strong>: a tube amplifier's output-transformer leakage, with a damping
            factor of 4.
          </li>
        </ul>
        <p>
          <strong>Load</strong> is what hangs on the terminals: Open, 8 Ω or 4 Ω. The two form a voltage
          divider. The app applies it to the left channel right after the DUT model and before the
          crosstalk and the noise. So the three compose. Take <em>DUT: Tube amp, Zout: 2 Ω + 0.3 mH,
          Load: 8 Ω</em>. You get the transformer's response <em>and</em> the 2 Ω + 0.3 mH into 8 Ω. That
          is about 1.9 dB of loss with a pole near 4 kHz. A real tube amplifier behaves the same way into
          a real speaker.
        </p>
        <p>
          The divider is only there while <em>both</em> knobs say so. At None or Open, the stream is
          exactly what it was without it. It is not tied to the output-impedance screen. Once it is on,
          every measurement sees it: an FFT, a THD sweep, a frequency response. That makes it a model and
          not a demonstration. Set Zout back to None when you do not want it in other measurements. Swap
          the load between the two passes of an output-impedance run (8 Ω, then 4 Ω) to demonstrate that
          measurement.
        </p>
      </li>
      <li>
        <strong>The channels are perfectly separate until Crosstalk is ticked.</strong> With it on, each
        channel leaks into the other at −70 dB through the audio band. The leak rises 6 dB per octave above
        6 kHz. That is about −59 dB at 20 kHz sampled at 192 kHz. It is −53 dB at 48 kHz, because the
        filters are not pre-warped. It is a capacitive coupling, the same both ways. The app applies it to
        what leaves the DUT, before hum and noise. So a crosstalk sweep against the simulator draws the
        model and nothing else. With the box off, it draws the noise floor.
      </li>
      <li>
        <p>
          <strong>Hum and noise are added after the DUT.</strong> The whole signal then meets the ADC's
          soft clip at the selected input range.
        </p>
        <p>
          The simulated device has <strong>no autoranging inside it</strong>, unlike a QA403, which ranges
          in the device. The app supplies the ranging for the simulator instead, from the session. So the input range tracks the signal on the live FFT
          screen as it does on hardware. The measurement screens that range for themselves still do:
          frequency response, stepped sine, impedance and the sweeps. A step <em>up</em> stays available
          under them as the clip backstop.
        </p>
        <p>
          Set <strong>Ranging</strong> to Manual on the status bar and nothing moves. A loud low tone
          through the phono stage then clips on whatever range is pinned, as the hardware would.
        </p>
      </li>
      <li>
        <strong>The generator's output is hard-clipped at the output range</strong> before the DUT, as a
        DAC's is. Ask for a level above the selected output range and the waveform is truncated. The app
        derives the output range from the amplitude on every screen. So this only happens when a stimulus
        changes faster than the range can follow.
      </li>
    </ul>

    <h2>The models</h2>
    <p>
      Every model is a small circuit with numbers you can check. It is not a recording. The linear
      models are cascades of second-order filter sections. The nonlinear ones are a memoryless transfer
      curve. The fixtures are a reference resistor with a load. Each page gives, for each measurement, one
      example set of settings and the result it should produce. The app computes that result from the
      model's own transfer function. What you see on screen adds only the simulated noise floor and the
      chart's own decimation.
    </p>
    <p>
      Which model a measurement needs is not obvious from its name. So the DUT dropdown has eight groups.
      Each group name says what its models are for:
    </p>
    <ol>
      <li><strong>Linear — response, no distortion</strong></li>
      <li><strong>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</strong></li>
      <li><strong>Distorting — for THD and IMD</strong></li>
      <li><strong>Impedance fixtures — for the impedance screen</strong></li>
      <li><strong>Stereo — both channels at once</strong></li>
      <li><strong>Over time — for the monitor</strong></li>
      <li><strong>Balanced input — for CMRR</strong></li>
      <li><strong>Supply — for the Ripple tab</strong></li>
    </ol>
    <p>The dropdown holds 32 models. Each one has a row and a link below.</p>

    <h3>The amber line above the chart</h3>
    <p>
      A measurement screen says so above its chart whenever the simulator's setup makes its result
      trivial. The line disappears as soon as the status bar is set to something the measurement can
      show. It never appears with the real analyzer. Press <strong>More</strong> at its end to read the
      rest of it.
    </p>
    <table>
      <thead>
        <tr>
          <th>Measurement</th>
          <th>The line appears when</th>
          <th>What to change</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>THD vs frequency, THD vs amplitude</td>
          <td>The DUT is linear and Harmonics is off, so every point reads 0 %.</td>
          <td>Tick Harmonics, or pick a distorting model.</td>
        </tr>
        <tr>
          <td>THD vs frequency, THD vs amplitude</td>
          <td>The DUT is linear and Harmonics is on. You read the flat 0.51 % stack.</td>
          <td>Pick SE triode, Class AB, Solid state, Output transformer, Slew limited or 12-bit.</td>
        </tr>
        <tr>
          <td>THD vs frequency, THD vs amplitude</td>
          <td>The DUT is Sample and hold or Compressor. Neither draws a distortion curve.</td>
          <td>Read THD+N and the FFT screen, or the Gain trace. The hint says which.</td>
        </tr>
        <tr>
          <td>IMD vs amplitude</td>
          <td>The DUT is linear. Every point reads 0 % and nothing draws on a log axis.</td>
          <td>Pick a distorting model.</td>
        </tr>
        <tr>
          <td>Impedance</td>
          <td>The DUT is not a fixture. The divider that the screen inverts is not there.</td>
          <td>Pick a Fixture model.</td>
        </tr>
        <tr>
          <td>Crosstalk</td>
          <td>The Crosstalk box is off, so every point reads the −200 dB floor.</td>
          <td>Tick Crosstalk.</td>
        </tr>
        <tr>
          <td>Output impedance / damping factor</td>
          <td>Zout is None, or Load is Open.</td>
          <td>Pick a Zout and set Load to the first load.</td>
        </tr>
        <tr>
          <td>Frequency response, Stepped sine response, Impulse response</td>
          <td>The DUT is a straight wire or an impedance fixture.</td>
          <td>Pick Tube amp, Loudspeaker, Phono stage (RIAA) or DSP processor.</td>
        </tr>
        <tr>
          <td>Potentiometer tracking</td>
          <td>The DUT is not the stereo pot.</td>
          <td>Pick Stereo pot (turns itself).</td>
        </tr>
        <tr>
          <td>Monitor (warm-up and drift)</td>
          <td>The DUT does not change with time.</td>
          <td>Pick Warming amplifier (τ 60 s).</td>
        </tr>
        <tr>
          <td>Input-referred noise</td>
          <td>The DUT is not the phono stage, so the gain is flat.</td>
          <td>Pick Phono stage (RIAA).</td>
        </tr>
        <tr>
          <td>Common-mode rejection (CMRR)</td>
          <td>The DUT is not Straight wire (first pass) or Balanced input, common mode (second pass).</td>
          <td>Pick them in that order, switching at the CONTINUE pause.</td>
        </tr>
        <tr>
          <td>Wow &amp; flutter</td>
          <td>The In source is not Tape 3150. The generator plays a perfectly steady frequency.</td>
          <td>Set In to Tape 3150.</td>
        </tr>
      </tbody>
    </table>

    <h3>Linear — response, no distortion</h3>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Best shown by</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-straight-wire')">Straight wire</button>
          </td>
          <td>
            Nothing in the path. The generator reaches both inputs unaltered. Its harmonic stack, hum and
            noise are added if you switched them on.
          </td>
          <td>Learning the FFT screen. A loopback check of the analysis itself.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-tube-amp')">Tube amp</button>
          </td>
          <td>
            A push-pull valve amplifier with an output transformer. It is −3 dB at 11 Hz and 52 kHz. It
            has a small lift at 45 Hz. The transformer's resonance is 4 dB up at 38 kHz.
          </td>
          <td>Frequency response at a 96 kHz span. The bandwidth reference setting.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-loudspeaker')">Loudspeaker</button>
          </td>
          <td>
            A two-way speaker in a room. It has a sealed-box roll-off and a 230 Hz cabinet panel that rings. It also has a crossover dip and a 4.2 kHz breakup peak. A wall reflection arrives 3 ms behind the direct
            sound.
          </td>
          <td>Impulse response and its gate. Both decay surfaces.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-bandpass')">Bandpass</button>
          </td>
          <td>
            One second-order band-pass at 1 kHz, Q 20. It is 50 Hz wide and unity at the centre. Its decay
            is 27.29/Q = 1.36 dB per period, on paper.
          </td>
          <td>Checking the burst decay and CSD against arithmetic.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-marginally-stable')">Marginally stable</button>
          </td>
          <td>Flat, with one Q-500 resonance at 1 kHz that rings for a third of a second. It is stable, but only just.</td>
          <td>Decay surfaces: a ridge that will not die.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-oscillating')">Oscillating</button>
          </td>
          <td>
            An amplifier that sings on its own at about 1010 Hz, clipping against a ±0.5 V rail. Its
            output is not a response to its input.
          </td>
          <td>What every measurement looks like when its assumptions fail.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-phono-riaa')">Phono stage (RIAA)</button>
          </td>
          <td>
            The RIAA playback curve: 0 dB at 1 kHz, +19.3 dB at 20 Hz and −19.6 dB at 20 kHz. It is the
            one DUT with gain.
          </td>
          <td>Frequency response and stepped sine. The input ranging. Input-referred noise.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-dsp-processor')">DSP processor (12 ms)</button>
          </td>
          <td>A fourth-order 20 kHz low-pass with 12 ms of latency. It is the only model with a real delay.</td>
          <td>The DUT delay readout. The impulse response's position.</td>
        </tr>
        <tr>
          <td>Inverting stage</td>
          <td>
            Gain −1 across the band, behind a 5 Hz input coupling. Otherwise a straight wire. It is the
            only model that inverts.
          </td>
          <td>
            The impulse screen's
            <button type="button" class="manual-link" @click="showPage('impulse-response')">Polarity</button>
            reading, which reads Inverted on it. Phase near ±180° on the frequency response.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Filters — low-pass at 2 kHz, from first order to the four classic 5th-order alignments</h3>
    <p>
      These six low-pass filters share one 2 kHz corner. All six are unity at DC and none distorts.
    </p>
    <ul>
      <li>
        <strong>The first two are for checking against.</strong> A first-order and a second-order section
        have answers written down in advance. Suppose a pole–zero fit, a Q reading or an s-plane view
        disagrees with one of them. Then the analysis is wrong, not the DUT.
      </li>
      <li>
        <strong>The four below them are the classic fifth-order alignments.</strong> Each is the textbook
        answer to a different question. A frequency-response run of each shows exactly the trade it made.
      </li>
    </ul>
    <p>
      The
      <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth</button>
      page draws the four alignments on one axis. The
      <button type="button" class="manual-link" @click="showPage('sim-second-order')">second order</button>
      page compares the three Butterworth orders.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Best shown by</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-first-order')">First order LP (2 kHz)</button>
          </td>
          <td>One real pole: −3 dB at 2 kHz, 20 dB per decade, −45° at the corner and no overshoot anywhere.</td>
          <td>A pole–zero fit, which must return one pole and no zeros. It is the simplest check that an analysis reads a DUT and not itself.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-second-order')">Second order LP (2 kHz)</button>
          </td>
          <td>One pole pair at Q = 0.707 (a second-order Butterworth): 40 dB per decade, −90° at the corner.</td>
          <td>The Q and ζ columns. The 45° line on the s-plane map. The damping was chosen, not measured.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth LP (2 kHz)</button>
          </td>
          <td>Maximally flat: −3 dB at 2 kHz, then 100 dB per decade. The other three are read against it.</td>
          <td>Frequency response. The ±1 dB and −3 dB rows. A group delay that peaks at the corner.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-chebyshev')">Chebyshev LP (2 kHz)</button>
          </td>
          <td>1 dB of passband ripple for a transition twice as steep. The corner is the −1 dB ripple edge.</td>
          <td>The ripple on a stepped sweep. The ring on the impulse response. The reference level landing in the ripple.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-bessel')">Bessel LP (2 kHz)</button>
          </td>
          <td>A flat 193 µs group delay across the passband. The price is the gentlest roll-off of the four.</td>
          <td>The Group delay and Phase delay columns. They draw a straight line here and a peak on every other filter.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-elliptic')">Elliptic LP (2 kHz)</button>
          </td>
          <td>Two stopband nulls, at 3.48 and 5.31 kHz. It has the steepest skirt of the four. The stopband levels off at −60 dB.</td>
          <td>Frequency response with smoothing off. What a stopband figure means against a noise floor.</td>
        </tr>
      </tbody>
    </table>

    <h3>Distorting — for THD and IMD</h3>
    <p>
      Selecting any model in this group switches the generator's harmonic stack <em>off</em>, whatever the
      <strong>Harmonics</strong> box says. The same is true of the warming amplifier. On the screens that
      show the box, it is greyed out and not hidden. The reason "off because this DUT distorts on its own"
      is worth reading. The left channel then carries only what the model does to the signal. The right
      channel is a clean generator tap. The box's own setting comes back into force when you select a
      linear model again.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Best shown by</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-triode')">SE triode</button>
          </td>
          <td>A single-ended triode: H2 = 0.5 % at 1 V peak, climbing exactly 1 dB per dB of drive.</td>
          <td>THD vs amplitude: a straight line.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-class-ab')">Class AB (crossover)</button>
          </td>
          <td>A cold-biased output stage. A 20 mV-wide gain notch at zero makes distortion <em>rise</em> as the level falls. It peaks near −33 dBV.</td>
          <td>THD vs amplitude: a hump.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-solid-state')">Solid state (clips at −3 dBV)</button>
          </td>
          <td>Nearly distortionless until a ±1 V rail, where it clips with a short knee.</td>
          <td>THD vs amplitude: a floor and then a wall.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-output-transformer')">Output transformer (saturating)</button>
          </td>
          <td>A core whose flux is limited. The third harmonic rises 18 dB per octave below 200 Hz. It is about 3 % at 20 Hz for 1 V peak.</td>
          <td>THD vs frequency.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-slew-limited')">Slew limited (2 kHz at 1 V)</button>
          </td>
          <td>
            A stage that cannot follow a fast edge. Its output moves at most 0.0125 V/µs. Distortion
            depends on the slope, so it rises towards the top of the band. At 1 V peak the onset is
            1.99 kHz. At a quarter of the level it is four times higher. Below the onset it is exactly
            unity.
          </td>
          <td>THD vs frequency, as the mirror of the saturating transformer.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-quantised')">12-bit (undithered)</button>
          </td>
          <td>
            A 12-bit converter with no dither. Full scale is the same ±1 V rail as the solid-state model.
            Its distortion gets <em>better</em> as the level rises. At the bottom the error is a comb of
            harmonics and not a floor.
          </td>
          <td>THD vs amplitude: the straight line the others are read against.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-compressor')">Compressor (4:1 above −20 dBV)</button>
          </td>
          <td>
            A 4:1 compressor above −20 dBV with an RMS detector, a 10 ms attack and a 100 ms release. Its
            gain depends on the level. Its output depends on how long the signal has been there. Its own
            distortion is envelope ripple: 0.45 % at 25 Hz and gone by 1 kHz. It makes the two IMD
            standards disagree: SMPTE 0.095 %, CCIF nothing.
          </td>
          <td>
            The Gain trace of a level sweep. It is flat to a knee at −20 dBV, then climbs a quarter of a dB per dB.
          </td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-sample-hold')">Sample and hold (9.6 kHz)</button>
          </td>
          <td>
            A sample-and-hold at 9.6 kHz with no anti-alias filter either side. It is exactly <em>linear</em>.
            A 1 kHz tone comes back with company at 8.6 and 10.6 kHz. THD reads 0.000 % while 18.7 % of the
            output is not the tone. The RMS is unchanged.
          </td>
          <td>
            What separates THD from THD+N. Type 1200 Hz (9600/8) and the same error moves onto the
            harmonics.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Impedance fixtures — for the impedance screen</h3>
    <p>
      Each fixture is a <strong>100 Ω</strong> reference resistor with a load across it, wired as the
      impedance screen expects. The screen's own reference-resistor field must read 100 Ω for a simulated
      run to read true. Any other value scales every reading by the ratio.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>The load</th>
          <th>Should read</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-8-ohm')">Fixture: 8 Ω</button>
          </td>
          <td>A plain resistor.</td>
          <td>8.000 Ω at 0.00° at every frequency. It is the calibration target.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-rl')">Fixture: 6 Ω + 1 mH</button>
          </td>
          <td>A series RL.</td>
          <td>6 Ω at DC, 45° at 955 Hz, then rising 6 dB per octave.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-loudspeaker')">Fixture: loudspeaker</button>
          </td>
          <td>6.4 Ω of voice coil with a 45 Hz resonance peaking at 60 Ω, Q 2.5.</td>
          <td>The classic driver curve, with the peak exactly 60 Ω.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-capacitor')">Fixture: 47 µF</button>
          </td>
          <td>A capacitor with 0.3 Ω of ESR.</td>
          <td>|Z| falling 6 dB per octave towards −90°. It is the mirror of the reactive fixture.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-standards')">Fixture: short (leads)</button>
          </td>
          <td>Shorted leads: 0.12 Ω and 0.6 µH.</td>
          <td>The short calibration standard.</td>
        </tr>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-fixture-standards')">Fixture: open</button>
          </td>
          <td>Nothing but 100 pF of stray capacitance.</td>
          <td>The open calibration standard.</td>
        </tr>
      </tbody>
    </table>

    <h3>Stereo — both channels at once</h3>
    <p>
      Every model above sits on one input, so that a ratio of the two inputs can divide it back out. This
      model is on both inputs, because there the ratio of the two <em>is</em> the measurement.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Should read</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-stereo-pot')">Stereo pot (turns itself)</button>
          </td>
          <td>A dual-gang volume control. It turns itself from full volume to −96 dB and back, every 56 s.</td>
          <td>A tracking error that grows as the cube of the depth. It is 1 dB at −50 dB, so the default tolerance reads Fail.</td>
        </tr>
      </tbody>
    </table>

    <h3>Over time — for the monitor</h3>
    <p>
      This model changes while a run goes on, so the measurement whose subject is drift has something to
      show. It sits on the left input.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Should read</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-warming-amplifier')">Warming amplifier (τ 60 s)</button>
          </td>
          <td>
            An amplifier that warms up. Its gain starts 1 dB low and its second harmonic starts at 2 %
            (0.2 % settled). Both close on their final values with a one-minute time constant. The clock
            restarts at the start of every acquisition.
          </td>
          <td>
            A settling time that matches a closed formula: τ·ln(initial error / tolerance). The Monitor
            measurement is checked against it.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Balanced input — for CMRR</h3>
    <p>
      The simulator cannot see a cable. So the re-cabling of a CMRR run is a model switch. Run the first
      pass on Straight wire. At the CONTINUE pause, pick this model, as you would move the cables.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Should read</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-common-mode')">Balanced input, common mode</button>
          </td>
          <td>
            A balanced input with its hot and cold tied together, on the left input. It is 70 dB down at
            low frequencies. It rises 6 dB an octave above 1 kHz, as a real input's rejection falls with
            frequency.
          </td>
          <td>CMRR of 70 dB at low frequencies, 65 dB at 1.5 kHz and about 35 dB at 20 kHz.</td>
        </tr>
      </tbody>
    </table>

    <h3>Supply — for the Ripple tab</h3>
    <p>
      This model puts a supply rail on the right input, through a probe, and the amplifier it feeds on the left. It
      replaces whatever the right input would have read.
    </p>
    <table>
      <thead>
        <tr>
          <th>Model</th>
          <th>What it is</th>
          <th>Should read</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-supply-ripple')">Supply ripple (probe on the rail)</button>
          </td>
          <td>
            A 2 V peak-to-peak sawtooth at twice the mains frequency on the rail, read through 10:1. It reaches the
            output 30 dB down, improving 6 dB an octave above a 20 Hz decoupling corner.
          </td>
          <td>PSRR of 44.2 dB at 100 Hz and 50.0 dB at 200 Hz on a 50 Hz bench.</td>
        </tr>
      </tbody>
    </table>

    <h3>Sources for the In dropdown</h3>
    <p>
      One of the <strong>In</strong> sources has a page of its own, as the models do.
    </p>
    <table>
      <thead>
        <tr>
          <th>Source</th>
          <th>What it is</th>
          <th>Best shown by</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <button type="button" class="manual-link" @click="showPage('sim-tape-transport')">Tape 3150</button>
          </td>
          <td>
            A 3150 Hz wow and flutter test tone at −20 dBV from a deck running 0.3 % fast. It has 0.10 %
            of wow at 0.556 Hz and 0.05 % of flutter at 9.6 Hz.
          </td>
          <td>Wow &amp; flutter. Leave that screen's own Source setting at Record.</td>
        </tr>
      </tbody>
    </table>

    <div class="manual-note">
      <p>
        <strong>What the simulator cannot show.</strong> Three things need the QA403:
      </p>
      <ul>
        <li>
          Its noise floor does not move with either attenuator. The noise-floor step that a real QA403
          shows when the generator level crosses an output-range boundary never appears.
        </li>
        <li>It has no USB transfer pump, so it never drops a block.</li>
        <li>
          Its stimulus latency is one block. A QA403's is the audio still queued for its DAC. One block is
          enough to show the stale-block faults of a stimulus change. It cannot show the DAC queue.
        </li>
      </ul>
      <p>Anything about timing between the host and the device needs the QA403.</p>
    </div>
  </div>
</template>
