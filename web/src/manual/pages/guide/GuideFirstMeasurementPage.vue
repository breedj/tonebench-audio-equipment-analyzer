<script setup lang="ts">
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Your first measurement</h1>

    <p>
      We are going to measure the analyzer with the analyzer — output straight back to input, with
      nothing in between. It is called a <strong>loopback</strong>, it takes ten minutes, and it is
      the most useful measurement you will ever make, because it tells you what "perfect" looks like
      on your bench. Everything you measure afterwards is compared against it.
    </p>
    <p>
      If your analyzer is not here yet, switch <strong>Analyzer</strong> in the status bar to
      <strong>Simulator</strong>, leave <strong>DUT</strong> on <strong>Straight wire</strong>, and
      follow exactly the same steps. Skip step 1.
    </p>

    <h2>1. Wire it</h2>
    <ul>
      <li>One BNC cable from <strong>OUT L+</strong> to <strong>IN L+</strong>.</li>
      <li>Shorting plugs on <strong>IN L−</strong>, <strong>IN R+</strong> and <strong>IN R−</strong>.</li>
      <li>Nothing else connected. Nothing in any output except that one cable.</li>
    </ul>

    <h2>2. Make a project</h2>
    <p>
      On the welcome screen press <strong>New project…</strong>, give it a name such as
      <em>Bench checks</em>, and choose where to keep it. A project is one file on your disk that
      holds everything you do from now on. It is yours — back it up, copy it, e-mail it.
    </p>

    <h2>3. Make a measurement</h2>
    <p>
      Press <strong>+ New measurement</strong> in the list on the left. What opens is a card for
      each kind of measurement the app can make, in four groups; the one you want is
      <strong>FFT analysis</strong>, first under <strong>Distortion</strong>. Pick it, and call it
      <em>Loopback 1 kHz</em>.
    </p>
    <p>
      A "measurement" here is a <em>saved setup</em>, not a reading. Think of it as an instrument you
      have set up on the bench and labelled, ready to use again next month under exactly the same
      conditions.
    </p>

    <h2>4. Set it up</h2>
    <p>In the settings column on the left:</p>
    <table>
      <thead>
        <tr>
          <th>Setting</th>
          <th>Set it to</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Stimulus</td>
          <td>Sine tones</td>
        </tr>
        <tr>
          <td>Frequency</td>
          <td>1000 Hz</td>
        </tr>
        <tr>
          <td>Level</td>
          <td>−20 dBV (that is 0.1 V — small and safe)</td>
        </tr>
        <tr>
          <td>Left / Right outputs</td>
          <td>Left ticked</td>
        </tr>
        <tr>
          <td>Sample rate</td>
          <td>48 kHz</td>
        </tr>
        <tr>
          <td>FFT size</td>
          <td>32768</td>
        </tr>
        <tr>
          <td>Window</td>
          <td>Hann</td>
        </tr>
        <tr>
          <td>Averaging</td>
          <td>Linear, 8 averages</td>
        </tr>
      </tbody>
    </table>
    <p>
      Do not worry about what "window" or "FFT size" mean yet — those are the sensible defaults and
      you can leave them alone for months. Nothing you type reaches the hardware until you press Run.
    </p>

    <h2>5. Press Run</h2>
    <p>The green button at the top of the settings column. Straight away you should see:</p>
    <ul>
      <li>
        <strong>One tall spike</strong> at 1 kHz, reaching up to about −20 dBV. That is your tone,
        come back home.
      </li>
      <li>
        <strong>A low, flat band of "grass"</strong> along the bottom, somewhere around −140 dBV.
        That is noise — the analyzer's own, since there is nothing else in the circuit.
      </li>
      <li>
        <strong>Numbers in small chips along the chart's top row</strong>: the level, the
        distortion, the signal-to-noise ratio.
      </li>
      <li>Possibly some very small spikes at 2 kHz, 3 kHz and so on. Those are distortion.</li>
    </ul>

    <h2>6. Read the two numbers that matter</h2>
    <p>On this bench, that setup gives roughly:</p>
    <table>
      <thead>
        <tr>
          <th>Reading</th>
          <th>Good loopback value</th>
          <th>What it means</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>THD</td>
          <td>about −115 dB, or 0.0002 %</td>
          <td>How much distortion the analyzer itself adds. Almost none.</td>
        </tr>
        <tr>
          <td>THD+N</td>
          <td>about 0.0015 %</td>
          <td>The same, plus the noise.</td>
        </tr>
        <tr>
          <td>SNR</td>
          <td>about 96 dB</td>
          <td>How far the tone stands above the noise.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Write yours down. If a real amplifier later reads −60 dB of distortion, you know that is the
      amplifier, because your analyzer can see down to −115. And if a loopback ever reads much worse
      than what you wrote down today, something on the bench has changed — usually a plug that has
      worked loose.
    </p>

    <h2>7. Keep it</h2>
    <p>
      Press <strong>Single</strong>. That measures once, properly settled, and stops on its own —
      which is what you want before saving, because what gets saved is what is on screen. Then press
      <strong>Save measurement result</strong>, give it a name such as <em>loopback, day one</em>, and
      it is stored in your project file for good.
    </p>
    <p>
      It now appears in the <strong>History</strong> list on the right. Tick it and it is drawn on top
      of whatever you measure next, so you can compare directly instead of remembering numbers.
    </p>

    <h2>Then have a play</h2>
    <p>
      Press Run again and, while it is running, change things. Everything applies live:
    </p>
    <ul>
      <li>Walk the <strong>Level</strong> up to 0 dBV and watch the distortion spikes grow.</li>
      <li>Change the <strong>Frequency</strong> to 100 Hz, then 10 kHz.</li>
      <li>
        Switch <strong>Averaging</strong> off and back on, and watch the grass go from flickering to
        steady.
      </li>
      <li>
        Switch <strong>Analyzer</strong> to <strong>Simulator</strong> and try the
        <strong>DUT</strong> models — <em>Class AB</em>, <em>SE triode</em>, <em>Solid state</em> —
        to see what different kinds of distortion look like.
      </li>
    </ul>
    <p>
      Nothing here can hurt anything: there is no amplifier in the circuit and the levels are tiny.
    </p>
    <p>
      Next:
      <button type="button" class="manual-link" @click="showPage('guide-screen')">
        Finding your way around
      </button>, then
      <button type="button" class="manual-link" @click="showPage('guide-distortion')">
        Distortion in plain words
      </button>.
    </p>
  </div>
</template>
