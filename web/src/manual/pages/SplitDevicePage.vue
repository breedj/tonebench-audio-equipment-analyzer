<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// The signal path of a split. The two clocks are the whole point of the page.
const benchFlow = `flowchart TD
  A["Output card<br/>(the generating half, clock 1)"] --> B["DUT"]
  B --> C["Input card<br/>(the capturing half, clock 2)"]
    C --> D["Analysis"]`

// Whether the two rates share a family decides which stimuli can run.
const rateFlow = `flowchart TD
  A["Generator rate and capture rate"] --> B{"Is one an exact whole-number<br/>multiple of the other?"}
    B -->|"Yes: same family"| C["Every measurement runs"]
  B -->|"No: different families"| D["Tones, IMD, multitone, square, triangle<br/>and stepped sines run"]
  D --> E["Chirp and periodic noise are refused"]`
</script>

<template>
  <div>
    <h1>Two devices, one analyzer</h1>

    <p>
      <strong>Split (two devices)</strong> lets one device supply the generator and another the
      input. It is made for two benches in particular:
    </p>
    <ul>
      <li>Measuring a USB DAC. You play through the DAC and capture with the QA403.</li>
      <li>
        Driving a capture-only converter. That is an ADC with no output of its own. You use the
        QA403's generator.
      </li>
    </ul>

    <p class="manual-callout">
      <strong>It is not a better analyzer than either device alone.</strong> It is a different one.
      It reaches a measurement that neither device can make by itself. It costs you a second clock.
      The rest of this page says what that costs, and what it does not.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Half</td>
          <td>One of the two devices of a split. A half can be a QA40x, a sound card or the simulator.</td>
        </tr>
        <tr>
          <td>Generating half</td>
          <td>The half that plays the stimulus. The dialog calls it <strong>Output card</strong>.</td>
        </tr>
        <tr>
          <td>Capturing half</td>
          <td>The half that measures. The dialog calls it <strong>Input card</strong>.</td>
        </tr>
        <tr>
          <td>DAC, ADC</td>
          <td>
            A DAC (digital-to-analog converter) plays sound. An ADC (analog-to-digital converter)
            records it.
          </td>
        </tr>
        <tr>
          <td>Clock</td>
          <td>The crystal that times a device's converters.</td>
        </tr>
        <tr>
          <td>ppm</td>
          <td>Parts per million. A clock that is 100 ppm off is wrong by 0.01 %.</td>
        </tr>
        <tr>
          <td>Sample rate</td>
          <td>How many samples per second a converter runs at. 48 kHz is 48 000 per second.</td>
        </tr>
        <tr>
          <td>Rate family</td>
          <td>
            A set of rates that are doublings of 48 kHz or of 44.1 kHz. The two families do not
            mix.
          </td>
        </tr>
        <tr>
          <td>Tone</td>
          <td>A pure sine wave at one frequency.</td>
        </tr>
        <tr>
          <td>Chirp</td>
          <td>A sweep that glides through all frequencies once per record.</td>
        </tr>
        <tr>
          <td>Stepped sine</td>
          <td>One tone at a time, stepped across the band.</td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. It is the highest frequency a device can handle.</td>
        </tr>
        <tr>
          <td>Full scale</td>
          <td>The voltage that equals the largest digital value. A sound card needs it calibrated.</td>
        </tr>
        <tr>
          <td>Host API</td>
          <td>The driver family a card is reached through, such as ASIO or WASAPI.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick start</h2>
    <ol>
      <li>
        Set the <strong>Analyzer</strong> dropdown in the status bar to <strong>Split (two
        devices)</strong>.
      </li>
      <li>Press the cogwheel beside it. <strong>Split devices</strong> opens.</li>
      <li>
        Pick the <strong>Input card</strong>. This is the device that measures.
      </li>
      <li>
        Pick the <strong>Output card</strong>. This is the device that plays.
      </li>
      <li>
        Leave <strong>Generator rate</strong> on <strong>Follow the capture rate</strong>. Change it
        only if you need the two halves at different rates.
      </li>
      <li>Calibrate each card half. A QA40x half needs nothing.</li>
      <li>
        If you want phase or impulse measurements, measure the clock drift in the
        <strong>Clock drift</strong> section.
      </li>
    </ol>

    <ManualDiagram
      :chart="benchFlow"
      label="The signal path of a split: the output card plays into the DUT, the DUT feeds the input card, and the input card feeds the analysis. The two cards have separate clocks."
      caption="A split has two clocks, one per half."
    />

    <h2>Setting it up</h2>
    <p>
      The <strong>Analyzer</strong> dropdown in the status bar offers <strong>Split (two
      devices)</strong> beside the QA40x, the sound card and the simulator. Choose it. A
      <strong>cogwheel</strong> appears next to the dropdown. It opens <strong>Split devices</strong>.
      That one dialog holds everything the bench is made of.
    </p>
    <ManualShot
      shot="ui-status-bar"
      :width="1600"
      :height="78"
      alt="The status bar along the bottom with the Analyzer picker, the cogwheel beside it, Ext. gain, Ranging, Attenuation and the output range."
      caption="The status bar, shown here with the simulator selected. With a split selected, the Analyzer picker reads Split (two devices) and the cogwheel opens Split devices."
    />
    <p>
      The dialog is the same one that is titled <strong>Sound card</strong> on a plain card bench.
      On a split it has a few more sections. The first section, <strong>Device</strong>, names the
      two devices:
    </p>
    <table>
      <thead>
        <tr><th>Control</th><th>What it is</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Input card</td>
          <td>
            The device the measurement is taken with. The list shows the <strong>QA40x</strong>
            first. Then it lists every sound card that has an input. Then it shows the
            <strong>Simulator</strong>. One pick chooses the half <em>and</em>, where it is a card,
            which card. Each card line reads like <em>MOTU M Series — ASIO (full duplex)</em>. The
            input range, the ranging, the drop counters and any telemetry of this device are the
            bench's.
          </td>
        </tr>
        <tr>
          <td>Output card</td>
          <td>
            The device the stimulus plays from. The list is the same kind. Its output range and its
            generator ceiling are the bench's.
          </td>
        </tr>
        <tr>
          <td>Generator rate</td>
          <td>
            The rate the generating half runs at. <strong>Follow the capture rate</strong> makes a
            split behave exactly like a single device. A different rate has its own section below.
            The list holds the rates <em>that</em> half offers, so it follows the Output card. If
            you pick a card that cannot play your chosen rate, the dropdown goes back to following the
            capture rate. It never keeps a figure the card would refuse.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Under each dropdown are the rows that half needs, and no others. Pick a card and you get its
      channel pair. Further down you get its calibration step. Pick the QA40x or the simulator and
      both disappear. There is nothing there to choose or calibrate. A half that is not a card
      <strong>leaves that direction's stored card alone</strong>. There is one card document. A
      split simply uses one direction of it.
    </p>
    <p>
      The <strong>Device</strong> section also holds these rows when a half is a card:
    </p>
    <ul>
      <li>
        <strong>Input</strong>, <strong>Output</strong>, <strong>Input channels</strong> and
        <strong>Output channels</strong>. They work as on the
        <button type="button" class="manual-link" @click="showPage('sound-card')">Sound card</button>
        page.
      </li>
      <li>
        <strong>Advanced</strong> and <strong>Refresh</strong>, in the section header.
      </li>
      <li>
        <strong>Input rates</strong> and <strong>Output rates</strong>. Each card is asked on its
        own for the rates it accepts.
      </li>
      <li><strong>Lowest usable frequency</strong>, 20 Hz by default.</li>
      <li><strong>Settle after opening</strong>, 2000 ms by default.</li>
      <li>
        A line under them that says the bench in one sentence. For example: <em>Topping D50 III
        generates at 48 kHz; QA403 captures.</em> It stops you reading the two dropdowns the wrong
        way round.
      </li>
    </ul>
    <p>
      If the capture rate is one that the generating half cannot run, the generator stays silent.
      The capture still runs, and the screen says so. Give the generator a rate of its own to fix
      it.
    </p>
    <p class="manual-callout">
      <strong>A card half writes into that same document. A split can leave the Sound card analyzer's own bench naming two interfaces.</strong> Play through a second card here. That
      card is stored as the output, beside whatever card the
      <button type="button" class="manual-link" @click="showPage('sound-card')">Sound card</button>
      bench captures with. That bench is one interface. Switch the analyzer back and its dialog
      opens with no card selected. A line names the two stored cards. Pick one and both directions
      follow it. Nothing is lost but the pick. The calibration figures stay with their own
      interface. They come back when that card does.
    </p>
    <p class="manual-callout">
      <strong>There is no Save button.</strong> Every change applies itself. The calibration steps
      need that, because they drive the device that is actually open. A pairing the app would refuse
      is not written. A red line says why instead.
    </p>

    <h3>Calibrating a capture-only converter</h3>
    <p>
      An ADC with no output of its own cannot be calibrated the usual way. The patch-cable step plays
      a known voltage out of the card and measures what comes back. There is nothing to play out of.
      A split answers that. It is the reason the pairing exists.
    </p>
    <p>
      Put the <strong>QA40x generating</strong> and the card capturing. The patch-cable step then
      uses the QA40x as its known source. So <strong>Full scale input</strong> needs no output
      calibration at all. The QA40x's output level is a factory figure. That makes this the better of
      the two routes, not the fallback. On an ordinary card bench the input figures inherit whatever
      error the output calibration carries. Here there is no such figure to inherit from.
    </p>
    <ol>
      <li>Patch both QA40x outputs to the card's two inputs.</li>
      <li>
        In <strong>Full scale input</strong>, leave <strong>Known source</strong> on the patch-cable
        route. It is named after the generator, for example <strong>The QA40x's output, through a
        patch cable</strong>.
      </li>
      <li>Pick a <strong>Play at</strong> level.</li>
      <li>Press <strong>Estimate peak input</strong>.</li>
    </ol>

    <h3>Calibrating a DAC's output without a voltmeter</h3>
    <p>
      The same trick runs the other way. Most people will meet this one. Put the
      <strong>card generating</strong> and the QA40x capturing. The analyzer's own input is the known
      quantity. So <strong>Full scale output</strong> needs no meter.
    </p>
    <ol>
      <li>
        In <strong>Full scale output</strong>, set <strong>Measured by</strong> to <strong>The
        QA40x's input, through a cable</strong>. The other choice is <strong>A voltmeter on the
        output</strong>.
      </li>
      <li>Connect the card's output straight to the analyzer's input. Connect both channels.</li>
      <li>Choose an <strong>Output level</strong>.</li>
      <li>
        Press <strong>Measure peak output</strong>. It plays the tone, reads it back and stores the
        figure in one press.
      </li>
    </ol>
    <p>
      There is no <strong>Generate sine</strong> button on this route. That is deliberate. A tone
      started by hand counts as a measurement in progress. The app would refuse it with the very
      button it sits beside. <strong>Output level</strong> still chooses what gets played.
    </p>
    <p>
      The app reads both channels and stores their <em>mean</em>. A card has one output full scale,
      not one per channel. A pair that differs by more than 1 dB is reported, not averaged quietly.
      On one interface that means a cable or a channel pair, not the card.
    </p>
    <div class="manual-warning">
      <p>
        <strong>Put nothing between the card's output and the analyzer's input. An attenuator is
        measured as if it were the card.</strong>
      </p>
    </div>
    <p>
      The exception is an attenuator declared as the external input gain. The app divides it back
      out. The figure is then the card's own output either way.
    </p>
    <div class="manual-warning">
      <p>
        <strong>The tone plays at the level you chose, up to −3 dBFS. Check what is connected to the
        card's output first. Do not leave an amplifier, headphones or speakers on it.</strong>
      </p>
    </div>
    <p class="manual-callout">
      <strong>Neither route exists on a plain sound-card bench.</strong> That is the point of both.
      There, the only other end of the cable is the same uncalibrated card. One unknown would be
      measuring another. That is what the voltmeter is for. A split puts a known device on the other
      half.
    </p>
    <p>
      The dialog narrows to match. A bench that plays through the card shows <strong>Full scale
      output</strong> and not the input step. A bench that captures with the card shows the input
      step and not the output one. It does not complain about an output calibration it is not
      using.
    </p>
    <p>
      The amber notices above the steps follow the same rule. A stored full scale that was measured
      on other hardware is flagged only for a direction this bench uses.
    </p>

    <h3>A card on each half</h3>
    <p>
      <strong>A sound card on both sides is what this feature is for.</strong> Each card gets a
      stream of its own on a transfer thread of its own. The two clocks never share a buffer. That is the whole difference from the old way. A two-card bench was opened as one duplex stream across both cards. That shape added up the difference between the two clocks until it ate the
      buffer. It glitched on a schedule that no buffer size could push out. Two streams do not.
    </p>
    <p>
      It also means <strong>each card may run at its own sample rate</strong>. And one card may be on
      ASIO while the other is on WASAPI.
    </p>
    <p>
      Choose both cards in <strong>Split devices</strong>. Each direction has its own dropdown. The
      same two dropdowns choose the halves.
    </p>
    <p>
      <strong>Each card has its own sample rates.</strong> The app asks each card on its own for the
      rates it accepts. The dialog shows <em>Input rates</em> and <em>Output rates</em> separately.
      It does not intersect them. The analysis rate is the capturing card's. The generating card
      keeps a list of its own. Measured on this bench: a MOTU M Series under ASIO reports 44.1 to
      192 kHz. A Topping D50 III under WASAPI reports 44.1 to 768 kHz. Both work at once.
    </p>
    <p>
      If the two cards share no rate, an amber line says so. The generator cannot follow the
      capture rate then. Give it a rate of its own.
    </p>
    <p>
      <strong>Each keeps its own best host API.</strong> On a one-interface bench, the picker quietly
      moves one side to match the other. A single stream cannot span two host APIs. On a two-card
      split it does not, because there are two streams. A MOTU with an ASIO driver stays on ASIO. A
      DAC with none sits on WASAPI. That is the point: the better converter keeps the better driver.
      Measured on this bench: an ASIO capture against a WASAPI generator, and the reverse, both
      stream with nothing dropped.
    </p>
    <p class="manual-callout">
      <strong>If your bench used to be two cards under <em>Sound card</em>, it is a split now.</strong>
      Earlier versions let you set up a two-card pairing as the sound-card analyzer. That opened both
      directions in one stream across both cards. Its clocks drift into one another. The app moved
      such a bench here once, automatically, the first time this version started. The analyzer
      became <strong>Split (two devices)</strong> with a card on each half. The two cards, their
      channel pairs, both calibrations and any measured clock drift came with it. A one-card bench
      was left exactly as it was.
    </p>

    <h3>Pairings that are refused</h3>
    <p>
      A <strong>QA40x on both sides</strong> is refused. That is one device opened twice. A QA40x
      already generates and captures on its own clock. The red line reads <strong>A split cannot
      have a QA40x on both sides</strong>.
    </p>
    <p>
      A half that is a card with no card chosen is refused. The red line says <strong>Choose the card that captures</strong> or <strong>Choose the card that generates</strong>. It also tells you to pick the QA40x or the simulator instead.
    </p>
    <p>
      A split inside a split cannot be set up. The dropdowns offer no such entry. Two
      <em>simulators</em> are deliberately allowed. That is how the two-device paths are exercised
      with no hardware at all.
    </p>
    <p>
      And <strong>at most one half may be an ASIO card</strong>. This looks like a rate problem. It
      is not. The ASIO SDK has no notion of more than one driver open per process. The audio library
      carries that as a single global driver. So the second card cannot be opened at any rate. Move
      one of them to <strong>WASAPI</strong>. The app always opens WASAPI in exclusive mode, so
      nothing is mixed or resampled. Leave the better converter on ASIO. What you give up is
      latency. No measurement here depends on latency.
    </p>
    <p>
      With a card on both halves, the two dropdowns offer each ASIO card under WASAPI as well. The
      move is one pick. You do not hunt through <strong>Advanced</strong>.
    </p>
    <p>
      A pair that is still two ASIO cards is refused in red. The message names both cards. Every
      other reading on the dialog looks healthy. The app probes each card on a stream of its own,
      and both answer. The settings are then not applied and the calibration steps are turned off.
    </p>

    <h2>Two devices are two clocks</h2>
    <p>
      Neither device has to produce exactly the rate it was asked for. So what comes back is a
      slightly time-scaled copy of what was played. The difference is measured in parts per million.
      It reaches different measurements very differently. The dialog says so in a section called
      <strong>Two devices are two clocks</strong>.
    </p>
    <table>
      <thead>
        <tr><th>Measurement</th><th>Affected?</th><th>Why</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Level, THD, THD+N, SNR, IMD</td>
          <td><strong>No</strong></td>
          <td>Each one finds its tone by searching for it. A 100 ppm error moves a 1 kHz tone by 0.1 Hz.</td>
        </tr>
        <tr>
          <td>Stepped sine response, THD vs frequency, THD vs amplitude</td>
          <td><strong>No</strong></td>
          <td>One tone at a time, with the same peak search.</td>
        </tr>
        <tr>
          <td>Chirp response — magnitude</td>
          <td>Barely</td>
          <td>A clock ratio is a time scaling. It costs a few ten-thousandths of a decibel.</td>
        </tr>
        <tr>
          <td>Chirp response — phase, group delay, phase delay</td>
          <td><strong>Yes</strong></td>
          <td>The error is a delay that grows with frequency. It reads as the DUT's own.</td>
        </tr>
        <tr>
          <td>Impulse response, CSD, burst decay</td>
          <td><strong>Yes</strong></td>
          <td>The impulse smears. The gating and both decay surfaces are built on it.</td>
        </tr>
      </tbody>
    </table>
    <p>
      There are two ways round the bottom half of that table. The second is the better one.
    </p>
    <p>
      <strong>Measure the drift and correct for it.</strong> <strong>Split devices</strong> has a
      <strong>Clock drift</strong> section below the calibration steps. It shows only when the bench
      really has two clocks. Its button reads <strong>Measure the drift</strong>, and
      <strong>Measure again</strong> once a figure exists. It shows four figures: <strong>Drift</strong>,
      <strong>Spread</strong>, <strong>σ</strong> and <strong>Tone margin</strong>. See
      <button type="button" class="manual-link" @click="showPage('clock-drift')">Clock drift</button>
      for what each figure means and how to read the verdict.
    </p>
    <p>
      The test measures through whatever is connected. A DUT changes a tone's level and phase but not
      its frequency. So you do not re-wire the bench. Once a figure is stored, the two chirp screens
      offer to take the clock's delay ramp off the measurement.
    </p>
    <p>
      <strong>The section follows the two dropdowns</strong>, not the bench the app currently has
      open. Turn the two devices round and it reads the figure for <em>that</em> pairing, or says
      there is none. It follows a change of <em>card</em> too. With a card on each half, the figure
      is stored per card. The two directions are really two pairings. A drift figure's sign depends
      on which clock is the reference. A reading taken one way round is not offered the other way
      round.
    </p>
    <p>
      <strong>Measure the drift</strong> is held for the moment a change takes to apply. The test
      measures the bench the app has open, so it cannot follow a change in progress.
    </p>
    <p>
      <strong>Or use the right input as a reference.</strong> This escapes the problem rather than
      correcting it. Feed the generator's second channel straight back to the right input. Tick
      <strong>Right channel is reference</strong>. The gain trace is then one captured channel
      divided by another from the <em>same</em> capture. The clock ratio cancels exactly. So do the
      converters' own filters and their delay. Here is a measurement of a QA403 fed by a USB DAC, with both channels wired straight. Across 200 Hz–20 kHz the gain trace reads <strong>−0.03 dB flat with 0.11° of phase</strong>. The same capture's left trace alone shows 17° of phase.
    </p>
    <p class="manual-callout">
      <strong>The catch is what that makes the measurement <em>of</em>.</strong> Dividing by the
      reference removes everything the two channels share. So it measures the DUT and nothing else.
      That is exactly right for an amplifier fed by the DAC. It is no use at all when the DAC
      <em>is</em> the DUT. For that, measure the drift.
    </p>

    <h2>Running the two halves at different rates</h2>
    <p>
      The generator does not have to run at the rate you capture at. Three measurements want that:
    </p>
    <ul>
      <li>
        <strong>A DAC under test wants its own rate.</strong> The canonical measurement plays the
        content the DAC is built for. It captures wideband, to see the reconstruction images and the
        ultrasonic noise <em>above</em> the playback Nyquist.
      </li>
      <li>
        <strong>Ultrasonic residue needs a fast ADC and only a slow DAC.</strong> Class-D switching
        sits at 300–600 kHz. The stimulus for it is a 1 kHz tone that any card can produce.
      </li>
      <li>
        <strong>It makes the QA403's 384 kHz input usable.</strong> That rate is capture-only. The
        QA403's own DAC produces garbage there. A stimulus from somewhere else is the only way it
        becomes a real measurement. So a QA40x half of a split offers 384 kHz
        <strong>without being asked</strong>. A standalone QA403 has an opt-in for it. The opt-in
        exists because that DAC is what a sweep would play through. On a split it is not.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>What plays is still capped at the generating half's own fastest rate. A QA40x never
        plays above 192 kHz.</strong>
      </p>
    </div>
    <p>
      The cap protects the hardware. A QA403's DAC at 384 kHz cycled its own output protection relay
      and needed a power cycle. The app refuses a voiced generator above the cap. It does not clamp
      it. Silence is always allowed.
    </p>

    <h3>The two rate families</h3>
    <p>
      Sample rates here come in two families. A stimulus that repeats cannot cross between them.
      Within a family every pairing is a doubling. So the two sides always line up:
    </p>
    <table>
      <thead>
        <tr><th>Family</th><th>Rates</th><th>Typically</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>48 kHz</td>
          <td>48, 96, 192, 384, 768 kHz</td>
          <td>Every analyzer this app drives, and most interfaces</td>
        </tr>
        <tr>
          <td>44.1 kHz</td>
          <td>44.1, 88.2, 176.4 kHz</td>
          <td>A DAC playing CD-rate material. Nearly all recorded music is at this rate.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Now pair <em>across</em> the families. A 44.1 kHz DAC may generate into a QA403 capturing at
      192 kHz. That is the commonest reason to want this. The ratio is 147:640. It is never a whole
      number at any record length. So anything that has to repeat exactly once per record is refused.
      The app says so before you press Run, not after. The dialog shows an amber note too. It says
      that the generator is in a different rate family from every rate this analyzer captures at.
    </p>

    <ManualDiagram
      :chart="rateFlow"
      label="Flowchart. If the two rates are exact multiples of each other, every measurement runs. If they come from different families, only tones, IMD, the multitone comb, square and triangle waves and every stepped sine run, and the chirp and periodic noise are refused."
      caption="What the rate pairing decides."
    />

    <table class="manual-wrap">
      <thead>
        <tr><th>Still works</th><th>Refused across the families</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>
            Tones, so THD, THD+N, SNR and linearity. IMD. The multitone comb. Square and triangle
            waves. And <strong>every stepped-sine sweep</strong>: frequency response, crosstalk,
            output impedance and stepped impedance.
          </td>
          <td>
            The chirp and periodic noise. So the frequency-response, impulse-response and broadband
            impedance screens are refused.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      That is most of what a converter is judged by. Frequency response has a working alternative.
      Measure it with <strong>Stepped sine</strong>. It plays one tone at a time and does not care
      about the ratio. It is slower, and it is correct.
    </p>
    <p>
      The limit is arithmetic. It is not waiting to be fixed. The chirp's period has to be a whole
      number of frames at <em>both</em> rates at once. 147:640 never is, whatever record length you
      choose.
    </p>
    <p>
      The 44.1 kHz family is offered as a <strong>generator</strong> rate. On the FFT screen it is
      also a capture rate. It is not a frequency <em>span</em>. The response screens derive their
      transform length from the span, and only the 48 kHz family gives a usable one. That costs
      nothing in practice. Capturing a 44.1 kHz DAC at 192 kHz is the better measurement anyway. It
      is the only one that sees the reconstruction images above 22 kHz.
    </p>

    <h3>What a slower generator costs</h3>
    <p>
      A sweep has to stop inside the generator's own Nyquist, or it aliases at the top. So the
      stimulus reaches about <strong>0.4 of the generator's rate</strong>. That is 19.2 kHz on a
      48 kHz DAC. The analysed band stops there too. It does not trail off into a region where nothing
      was played. A noise stimulus reaches 0.475 of the generator's rate, because it has no sweep to
      alias. Above that, nothing was played. The dialog warns about this in amber when the generator
      runs slower than the fastest capture rate. Losing that band is not a loss when the DAC is what
      you are testing. It is the measurement.
    </p>
    <p>
      A <em>faster</em> generator narrows nothing, and gains nothing either. Whatever it does above
      the capture's Nyquist is invisible. Worse, it aliases into the measurement. The dialog says so
      in amber. For that case the answer is a faster ADC and nothing else.
    </p>

    <h2>What the status bar shows</h2>
    <p>
      The analyzer pill names both devices in signal order. It reads <em>what plays → what
      measures</em>, for example <em>Topping D50 III → QA403</em>. Before the bench is open, it reads
      <strong>Split (two devices)</strong>.
    </p>
    <p>
      The <em>Connected analyzer</em> card sits at the top of the <strong>Split devices</strong> dialog. It shows both halves' names, serial numbers and firmware, in signal order.
    </p>
    <p>
      One cogwheel opens the whole dialog. A QA40x in either half keeps its three sensor rows on the
      bar, because they are its own. The QA40x's own setting, <strong>Auto-range step-down
      delay</strong>, is in a <strong>QA40x</strong> section of the same dialog. It is in ms, from 0
      to 10000. A QA40x half has no separate 384 kHz opt-in, because a split always offers the rate.
    </p>
    <p>
      <strong>Gen rate</strong> appears beside the cogwheel whenever the generator is pinned to a rate
      of its own. The figure is then on screen once the dialog is closed. It is the <em>generating</em>
      half's rate and nothing else. The capture rate belongs to the measurement. The FFT screen has
      its own <strong>Sample rate</strong>. The response screens derive theirs from the span. That is
      why the bar does not quote one. With the generator set to <em>Follow the capture rate</em>,
      there is one clock and one number. Nothing is shown.
    </p>
    <p>
      The <strong>Uncalibrated</strong> badge shows on a split too, while a card half has not been
      calibrated.
    </p>

    <h2>What is not supported</h2>
    <ul>
      <li>
        <strong>Two ASIO cards</strong>, for the reason above. There is one driver per process. Put
        one of them on WASAPI.
      </li>
      <li>
        <strong>A chirp or noise run across the two rate families.</strong> See <em>The two rate
        families</em> above. The app offers 44.1 kHz and its multiples, and a DAC can be driven at
        them. Paired with a 48 kHz family capture, only the tone-based measurements and the stepped
        sine run. That is arithmetic, not a limitation to engineer around.
      </li>
      <li>
        <strong>44.1 kHz as a frequency span.</strong> The response screens derive their transform
        length from the span. Only the 48 kHz family gives a usable one. So there is no 22.05 kHz
        span. Nothing wants one. A 44.1 kHz DAC is the <em>generating</em> half, captured wideband.
      </li>
      <li>
        <strong>Nothing else about the rates.</strong> The app asks a card about 44.1, 48, 88.2, 96,
        176.4, 192, 384 and 768 kHz. It offers whichever the driver accepts. So a fast DAC can be
        driven at its own rate. A QA40x reaches 384 kHz for capture. It always does on a split. On a
        standalone QA403 it needs the experimental setting. Verified on this bench: a Topping D50 III
        accepts the five rates of the 48 kHz family in exclusive mode. Another split had that DAC generating at 384 kHz into a QA403 capturing at 384 kHz. It ran with no dropped chunks or blocks.
      </li>
    </ul>
  </div>
</template>
