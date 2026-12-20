<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One run, from the two channels to the curve on the chart.
const runFlow = `flowchart TD
  A["Play the stimulus through the reference resistor"] --> B["Capture both inputs together"]
  B --> C["Divide: H = DUT voltage / reference voltage"]
  C --> D["Remove the open standard's channel mismatch"]
  D --> E["Invert the divider: Z = R times H / (1 - H)"]
  E --> F["Subtract the short standard, the leads"]
  F --> G["Average as a vector, then take |Z| and phase"]
  G --> H["Draw the curve and read the figures"]`

// What to do with the two calibration standards.
const calFlow = `flowchart TD
  A["Open: nothing on the DUT terminals"] --> B["Press Measure on the Open line"]
  B --> C["Short: wire across the DUT terminals"]
  C --> D["Press Measure on the Short line"]
  D --> E["Set Subtract for the leads to Measured short"]
  E --> F["Connect the DUT and measure"]`
</script>

<template>
  <div>
    <h1>Impedance</h1>

    <p>
      This measurement shows how strongly a device resists an alternating current. It gives the answer in ohms
      (Ω) at every frequency in the audio band. It also gives the phase shift. Use it for a loudspeaker's
      resonance, a crossover, an output transformer's leakage inductance and an amplifier's input impedance.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-impedance')">
        the fixture wiring diagram
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Impedance, Z</td>
          <td>How strongly a device opposes an alternating current. It is measured in ohms. |Z| means its size only.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>
            How far the voltage runs ahead of the current, in degrees. A resistor gives 0°. A coil gives up to +90°.
            A capacitor gives down to −90°.
          </td>
        </tr>
        <tr>
          <td>Resistance R, reactance X</td>
          <td>
            The two parts of an impedance. R turns power into heat. X stores power in a coil (positive X) or a
            capacitor (negative X).
          </td>
        </tr>
        <tr><td>DUT</td><td>Device under test. It is the thing you connect to the fixture.</td></tr>
        <tr>
          <td>Reference resistor</td>
          <td>A known resistor in series between the generator and the DUT. The measurement is built on it.</td>
        </tr>
        <tr>
          <td>Fixture</td>
          <td>The reference resistor, the leads and the connectors together.</td>
        </tr>
        <tr>
          <td>Standard</td>
          <td>
            A known state of the fixture that you measure once, to learn its errors. There are two: <strong>open</strong>
            (nothing on the DUT terminals) and <strong>short</strong> (a wire across them).
          </td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>
            A number from 0 to 1. It says how much of the measured signal the stimulus explains. Trust a point
            only when it is near 1.
          </td>
        </tr>
        <tr>
          <td>Stimulus</td>
          <td>The signal the generator plays: pink noise, a chirp sweep or stepped sine tones.</td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>
            Averaging each point with its neighbours. "1/3 octave" averages over a band a third of an octave wide.
          </td>
        </tr>
        <tr>
          <td>Resonance, fs</td>
          <td>The frequency where a device swings most freely. For a loudspeaker it is the peak in the bass.</td>
        </tr>
        <tr>
          <td>Thiele-Small parameters</td>
          <td>The standard set of figures that describe a loudspeaker driver, such as fs, Qts and Vas.</td>
        </tr>
        <tr>
          <td>ESR, ESL, DCR, SRF</td>
          <td>
            ESR and ESL are the equivalent series resistance and inductance of a capacitor. DCR is the DC resistance of a
            coil. SRF is the frequency where either part resonates by itself.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The quick way</h2>
    <ol>
      <li>Wire the fixture as the <button type="button" class="manual-link" @click="showPage('wiring-impedance')">wiring diagram</button> shows.</li>
      <li>
        Open the <strong>Fixture</strong> panel. Type the reference resistor's real value in
        <strong>Reference resistor (Ω)</strong>. Check <strong>Reference channel</strong>.
      </li>
      <li>
        Open the <strong>Calibrate</strong> panel. Take the DUT off and press <strong>Measure</strong> on the
        <strong>Open</strong> line. Short the DUT terminals and press <strong>Measure</strong> on the
        <strong>Short</strong> line. Set <strong>Subtract for the leads</strong> to <em>Measured short</em>.
      </li>
      <li>Connect the DUT.</li>
      <li>Press <strong>Single</strong> in the bar above the chart. The run takes about ten seconds.</li>
      <li>Read the curve. Open the <strong>Readings</strong> tab and set <strong>Device under test</strong>.</li>
      <li>Press <strong>Save impedance result</strong> to keep the curve.</li>
    </ol>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of one run: play the stimulus through the reference resistor, capture both inputs, divide, remove the open standard's mismatch, invert the divider, subtract the short standard, average as a vector, and draw the curve."
      caption="What the app does with one run."
    />

    <h2>The screen</h2>
    <p>
      Settings live on the <strong>icon rail</strong> at the left of the chart. Press an icon and its panel opens
      over the chart. Press Esc or click elsewhere to close it. Press the pin to keep it open beside the chart.
      <strong>Alt+1</strong> to <strong>Alt+6</strong> open the six icons in order.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Group</th><th>Icon</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr><td>Setup</td><td>Stimulus</td><td>The measurement settings: stimulus, drive level, span, smoothing and averages.</td></tr>
        <tr><td>Setup</td><td>Fixture</td><td>The reference resistor and the reference channel.</td></tr>
        <tr><td>Setup</td><td>Calibrate</td><td>The open and short standards, the global calibration and the lead subtraction.</td></tr>
        <tr><td>Setup</td><td>Advanced</td><td>The sweep gate and the analyzer input impedance.</td></tr>
        <tr>
          <td>View</td>
          <td>Range</td>
          <td>
            The frequency, impedance and phase windows. The frequency window comes first, because both chart views
            have it.
          </td>
        </tr>
        <tr><td>View</td><td>Display</td><td>The chart view, Phase, Coherence, Short calibration, Thick lines and Data points.</td></tr>
      </tbody>
    </table>
    <p>
      <strong>Run</strong>, <strong>Single</strong> and <strong>Stop</strong> sit in the bar above the chart, after
      the measurement's name. On a stepped sine the bar shows <strong>Run sweep</strong> and <strong>Stop</strong>
      instead. There is also <strong>Clear</strong> and <strong>Save impedance result</strong>.
    </p>
    <p>The chart card has three rows above the plot:</p>
    <ul>
      <li>
        <strong>The status line.</strong> It shows the run's progress, the generator level and the bin width.
      </li>
      <li>
        <strong>The toolbar.</strong> It holds the <strong>Min |Z|</strong>, <strong>Median</strong> and
        <strong>Peak |Z|</strong> chips. These are the same figures as in Readings. It also holds the
        <strong>|Z| + phase</strong> and <strong>Complex plane</strong> switch, <strong>Autofit</strong>,
        <strong>Set axis</strong> and the zoom buttons. The last item is a <strong>View</strong> menu. It holds the
        |Z| scale, <strong>Short calibration</strong>, <strong>Thick lines</strong>, <strong>Show data points</strong>
        and <strong>Autofit each measurement</strong>.
      </li>
      <li>
        <strong>The legend row.</strong> Chips show or hide <strong>Phase</strong>, <strong>Coherence</strong>,
        <strong>Short cal.</strong> and each stored result. Each chip starts with a sample of its line; see
        <em>Line colours</em> below.
      </li>
    </ul>
    <p>
      Under the chart is the <strong>results drawer</strong>. It has five tabs: <strong>Readings</strong>,
      <strong>Readouts</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and <strong>History</strong>.
      Only one tab is open at a time. The drawer is as tall as the tab needs. The Notes tab holds your own notes.
      The History tab lists every saved result, with a <strong>⋯</strong> menu on each row.
    </p>

    <h2>The fixture</h2>
    <p>
      An analyzer measures voltages. It cannot read impedance directly. So you put a known
      <strong>reference resistor</strong> in series between the generator and the DUT. The two form a voltage
      divider. One input measures the generator side of the resistor. The other input measures the junction between
      the resistor and the DUT. The ratio of the two voltages gives the impedance:
      <code>Z = R · H / (1 − H)</code>. Here H is the junction voltage divided by the generator-side voltage.
    </p>
    <p>
      Wire the fixture like this. Connect <strong>SOURCE</strong> and one input to the top of the resistor.
      Connect the other input to the bottom of the resistor. Connect the DUT from there to ground. Tell the app
      which input is on the generator side with <strong>Reference channel</strong>. Then type the resistor's real,
      measured value. The answer is directly proportional to it. A 5 % resistor gives a 5 % error.
    </p>

    <h3>The Fixture panel</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Reference resistor (Ω)</td>
          <td>
            The series resistor. The limit is 0.1 Ω to 10 MΩ. The box is locked while the global calibration is in
            use. The standards only fit the resistor they were captured with.
          </td>
        </tr>
        <tr>
          <td>Reference channel</td>
          <td>
            <em>Left (generator side)</em> or <em>Right (generator side)</em>. It names the input that taps the
            generator side of the resistor. The default is Left.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The panel also says how far an 8 Ω load sits below the drive at the measurement node. That tells you whether
      the resistor is a good size. If you get the channel wrong, the run ends with an amber warning. See "Setup
      mistakes the app catches" below.
    </p>

    <h3>Choosing the resistor</h3>
    <p>
      Both input channels share one input range on this hardware. Whatever the divider throws away is
      signal-to-noise that the DUT channel does not get. A 100 Ω reference measuring an 8 Ω loudspeaker puts the
      measured node 22.6 dB below the drive. That works well enough, but 27 Ω would be better. The rule of thumb is
      to pick a reference near the impedance you expect.
    </p>
    <p>
      For a valve amplifier's grid input, which is hundreds of kilohms, use a reference in the same range. Read
      "Analyzer input impedance" under the Advanced panel below.
    </p>
    <p>
      A reactive part's |Z| sweeps over decades, so one resistor covers about one or two decades. Measure a band
      around the frequency you care about, not the whole span at once.
    </p>

    <h2>The Stimulus panel</h2>
    <p>
      The <strong>Stimulus</strong> panel is titled <strong>Measurement settings</strong>. Some controls appear only
      for some stimuli.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th><th>Default</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Stimulus</td>
          <td><em>Chirp sweep</em>, <em>Stepped sine</em> or <em>Pink noise</em>. The next section explains each one.</td>
          <td>Pink noise</td>
        </tr>
        <tr>
          <td>Drive level, Unit</td>
          <td>
            The generator level, in mV, V or dBV. A one-port has no output to aim a level at, so you give the
            generator level directly. Lower is gentler on a driver. Higher buys signal-to-noise.
          </td>
          <td>6 dBV (noise and chirp), −20 dBV (stepped sine)</td>
        </tr>
        <tr>
          <td>Frequency span</td>
          <td>
            24, 48, 96 or 192 kHz. The span is analysed up to its top. It sets the sample rate. Shown when the
            measurement is a chirp or pink noise. The analyzer must be able to play at the rate.
          </td>
          <td>24 kHz</td>
        </tr>
        <tr>
          <td>Pink noise cut-off (Hz)</td>
          <td>
            Where the pink slope begins. Below it the stimulus is flat. Shown when either the measurement or the
            calibration plays noise.
          </td>
          <td>5 Hz</td>
        </tr>
        <tr>
          <td>Resolution</td>
          <td>The bin width in Hz: 1.46, 0.73 or 0.37. A finer bin means a longer record.</td>
          <td>1.46</td>
        </tr>
        <tr>
          <td>Chirp start (Hz)</td>
          <td>
            Where the chirp starts, from 0.5 to 1000 Hz. It must be at least a decade below the end. 10 Hz is below
            any driver resonance. A lower start costs signal-to-noise. Shown when the measurement or the calibration
            plays a chirp.
          </td>
          <td>10 Hz</td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>
            None, 1/69 (min), 1/48, 1/24, 1/12, 1/6 or 1/3 (max) octave. It applies to chirp and noise
            measurements.
          </td>
          <td>1/3 (max) octave (1/48 for a stepped sine)</td>
        </tr>
        <tr>
          <td>Sweep from (Hz), To (Hz)</td>
          <td>The band of a stepped sine. "From" must be below "To". The same boxes set a stepped calibration's band.</td>
          <td>20 Hz to 20 kHz</td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>How densely the band is sampled, from 1 to 48. Every point is a separate capture, so this sets the run length.</td>
          <td>5</td>
        </tr>
        <tr>
          <td>Adaptive resolution</td>
          <td>
            Sizes each point's record for its own frequency, not for the bottom of the band. This keeps the top of a
            sweep quick.
          </td>
          <td>On</td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            How many records one result averages, from 1 to 20. A stepped sine pays the count at every
            point.
          </td>
          <td>10 (noise and chirp), 2 (stepped sine)</td>
        </tr>
      </tbody>
    </table>
    <p>
      The panel's footer shows the analysis bin and record length, and an estimate of the run time. A stepped run shows
      the point count and the time. If an end frequency lies above what the sample rate allows, an amber note says so. The points above it are
      dropped.
    </p>
    <p>
      <strong>Each stimulus remembers its own level,</strong> <em>Averages</em> and <em>Smoothing</em>. Change the
      stimulus and the boxes show what that stimulus was last set to. The level's unit is remembered too.
    </p>

    <h2>Choosing a stimulus</h2>

    <h3>Pink noise</h3>
    <p>
      Pink noise is the default. It is a periodic multisine, which ARTA calls "PN Pink". One component sits on every
      analysis bin. Its size is flat below the <em>Pink noise cut-off</em>. Above it, the size falls by 3 dB per
      octave. The whole sequence repeats exactly once per record.
    </p>
    <p>
      The repeat is the point. Every bin gets the same size every time. A continuous random noise does not. Its bins
      vary from record to record, and one in ten lands 9 dB down by luck.
    </p>
    <ul>
      <li>
        <strong>Raise the cut-off</strong> to stop the bottom of the band using up the generator's headroom. LIMP
        suggests putting it near the impedance maximum. That is 20 to 100 Hz for a loudspeaker.
      </li>
      <li>
        <strong>It is still noise.</strong> The distribution is close to normal. The phases are optimised to bring the
        crest factor (peak against rms) down to 8.5 dB. ARTA does the same. It is worth about 4 dB of drive at the same
        peak.
      </li>
      <li>
        <strong>Why pink:</strong> the divider is noise-limited at the bottom of the band. A white stimulus puts the
        least energy per octave exactly there.
      </li>
      <li>
        <strong>It is blocked below 2 Hz.</strong> A 1/f filter integrates its input. The offset that results wastes
        drive. It also puts DC through the DUT, which for a driver means a voice coil sitting off centre.
      </li>
    </ul>

    <h3>Chirp sweep</h3>
    <p>
      A chirp plays one exponential sweep that excites the whole band at once. A run takes seconds. It is the quickest
      stimulus. A chirp carries one risk that noise does not: a nonlinear DUT leaves ripple behind. The
      <strong>Gate the sweep's harmonic packets</strong> control in the Advanced panel handles that.
    </p>

    <h3>Stepped sine</h3>
    <p>
      A stepped sine plays one tone at a time and measures each on its own. It takes minutes, not seconds. It buys
      one thing: level.
    </p>
    <ul>
      <li>
        A chirp spreads its energy over thousands of frequency bins. So any single bin sits far below the sweep's own
        amplitude. A tone puts the whole drive on the one frequency being read.
      </li>
      <li>
        That matters where the two channels get close together and their difference gets small. Examples are a
        high-impedance DUT such as a valve grid input, the bottom of the band, and a shorted fixture.
      </li>
      <li>
        It is a second opinion. If chirp and stepped sine disagree on the same DUT, something in the calibration chain
        is wrong.
      </li>
      <li>
        A stepped sweep is measured <strong>once</strong>. The Run button is replaced by a single
        <strong>Run sweep</strong>. Repeating a run that lasts minutes until you press Stop is not useful.
      </li>
    </ul>
    <p>
      Each point averages <em>Averages</em> independent records and reports how much of the measured channel the
      stimulus explains. With one average there is nothing to compare, and coherence reads 1. With two or more, a
      coherence that sags is an honest sign that a reading is noise. A shorted fixture's bottom end looks like that when
      the drive is too low.
    </p>
    <p>
      The time estimate counts the record thrown away after each tone change, and one whole record per average. Every
      average sits behind its own flush, which is what makes the coherence meaningful. It also counts the range probe. A
      chirp or noise estimate counts the capture delay, the range probe, the thrown-away record and the averages. Once
      a run is under way, the status bar adds the time left. It is measured from the points or records as they land. A
      continuous run has no end and shows none.
    </p>

    <h3>How accurate each one is</h3>
    <p>
      The figures below come from the simulator's <em>resistive</em> fixture. It is a flat 8.000&nbsp;Ω load on a
      100&nbsp;Ω reference with no reactance at all. The right answer is 8.000&nbsp;Ω at every frequency. Noise, hum
      and harmonics were switched off. With nothing noisy in the path, what is left is the <em>method's</em> own error.
      These figures separate the deconvolution and the divider inversion from the analyzer's noise floor. The error is on
      |Z| over 30&nbsp;Hz to 15&nbsp;kHz, as a percentage of 8&nbsp;Ω.
    </p>
    <table class="manual-table">
      <thead>
        <tr><th>Stimulus</th><th>Smoothing</th><th>Mean error</th><th>Worst</th></tr>
      </thead>
      <tbody>
        <tr><td>Stepped sine</td><td>—</td><td>0.000 %</td><td>0.000 %</td></tr>
        <tr><td>Pink noise</td><td>1/3 or 1/12 octave</td><td>0.000 %</td><td>0.000 %</td></tr>
        <tr><td>Chirp</td><td>1/3, 1/12 or 1/48 octave</td><td>0.018 %</td><td>0.107 %</td></tr>
      </tbody>
    </table>
    <p>
      So on a fixture you can check against arithmetic, <strong>all three agree to about a tenth of a
      percent</strong>. The choice between them is not an accuracy question.
    </p>
    <p>
      <strong>The smoothing setting changes nothing here.</strong> A band of a flat curve is that curve, whatever
      average you take over it. Smoothing costs accuracy only where the impedance is <em>steep</em>. A driver's
      resonance is steep. So is the coil in an amplifier's output impedance, which the
      <button type="button" class="manual-link" @click="showPage('output-impedance')">output impedance</button> page
      measures.
    </p>
    <p>
      <strong>On a resonance, smoothing costs a great deal. Know this before you read Thiele-Small figures off a
      broadband run.</strong> The smoothing band is a fixed fraction of an octave. Against a peak only a fraction of
      an octave wide, it averages the peak away. The figures below are computed against the simulator's loudspeaker. It
      has a 45&nbsp;Hz resonance peaking at 60&nbsp;&Omega; with a Q of 2.5.
    </p>
    <ul>
      <li>The peak reads <strong>0.7&nbsp;% low at 1/12 octave and 8&nbsp;% low at 1/3 octave</strong>.</li>
      <li>A ported box has two sharper peaks. They read <strong>1.6&nbsp;% and 15&nbsp;%</strong> low.</li>
      <li>An impedance <em>minimum</em> is barely touched either way. A flat curve is not touched at all.</li>
    </ul>
    <p>
      The 1/3-octave default was chosen for a sub-ohm fixture, where too little signal per bin is the whole problem.
      <strong>For a driver, set Smoothing to None</strong> when you read Thiele-Small figures. Use 1/12 or 1/48 octave
      if you only want a readable curve. Or measure with the stepped sine, which smooths nothing.
    </p>
    <p class="manual-note">
      These are the method's figures, not a bench's. On real hardware a chirp or pink-noise run is limited by how much
      signal lands in each bin. So the stepped sine still reads better on a sub-ohm DUT. It also reads better at the bottom of the band, and on a
      shorted standard.
    </p>

    <h2>Calibration</h2>
    <p>
      You measure two standards, in this order. Both are stored with the measurement, so they survive a restart.
    </p>
    <ManualDiagram
      :chart="calFlow"
      label="Flowchart of the calibration: leave the DUT terminals open and press Measure on the Open line, short the terminals and press Measure on the Short line, set Subtract for the leads to Measured short, then connect the DUT and measure."
      caption="The calibration, in order."
    />

    <h3>The Calibrate panel</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Calibration stimulus</td>
          <td>
            What the two Measure buttons play. It is separate from the measurement's stimulus. The chirp is normally
            the right answer.
          </td>
        </tr>
        <tr>
          <td>Use the global calibration</td>
          <td>Take the reference resistor and both standards from the machine's stored fixture. See below.</td>
        </tr>
        <tr>
          <td>Open: captured / not captured</td>
          <td><strong>Measure</strong> captures the open standard. <strong>Clear</strong> removes it.</td>
        </tr>
        <tr>
          <td>Short: captured / not captured</td>
          <td><strong>Measure</strong> captures the short standard. <strong>Clear</strong> removes it.</td>
        </tr>
        <tr>
          <td>Store as global calibration</td>
          <td>
            Saves these standards and this resistor for every impedance measurement. The button reads
            <strong>Replace global calibration</strong> once one is stored. It disappears when the stored copy already
            matches.
          </td>
        </tr>
        <tr>
          <td>Calibration drive level</td>
          <td>The level the standards are captured at. It has its own box, because it must be louder. See below.</td>
        </tr>
        <tr>
          <td>Subtract for the leads</td>
          <td>
            <em>Nothing</em>, <em>Measured short</em> or <em>Fixed value</em>. With a fixed value, two boxes appear:
            <strong>Resistance (Ω)</strong> and <strong>Inductance (mH)</strong>.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The <strong>calibration stimulus</strong> is chosen separately because a standard is stored as a curve in
      <em>frequency</em>. A fixture is a linear passive network, so what it presents does not depend on how you excited
      it. A chirp-captured open corrects a stepped-sine measurement unchanged. It does so in seconds, not minutes.
    </p>
    <p>
      A chirp or noise calibration always runs at the <strong>widest span</strong>. It ignores the
      <em>Frequency span</em> of the measurement. So one capture of a fixture serves every span you measure at later.
      The standards cover roughly 12 Hz to 91 kHz.
    </p>
    <p>
      That is the one setting the calibration ignores, and it matters. Outside the captured band a standard is held
      flat, not measured. A standard captured at a 24 kHz span would silently stop correcting anything above 22.8 kHz.
      A <strong>stepped</strong> calibration walks its own grid. There, <em>Sweep from</em> and <em>To</em> decide the
      band.
    </p>
    <p>
      A standard on the chart is not a result. <strong>Save impedance result</strong> is greyed while only a standard is on screen.
      The calibration is kept with the measurement instead. Measure the DUT, then save that.
    </p>

    <h3>Open</h3>
    <p>
      With <strong>nothing</strong> on the DUT terminals, both channels see the same voltage. So the ratio should be
      exactly 1. Whatever it is instead is the gain and phase difference between the analyzer's two input channels. The
      app divides it out of every later measurement. This makes the phase trace believable. A mismatch of 0.3 dB and 4°
      is well inside what two ADC channels can differ by. It turns an 8.000 Ω resistor into 8.303 Ω at 4.3°, a
      reactance that is not there at all. The capture takes one run of a few seconds. Do it.
    </p>

    <h3>Short</h3>
    <p>
      With the DUT terminals <strong>shorted</strong>, what is left is the resistance and inductance of the leads and
      connectors. They sit in series with everything you measure. Capture the short and set
      <strong>Subtract for the leads</strong> to <em>Measured short</em>. Or type a known value under
      <em>Fixed value</em>. On a 4 Ω driver, a tenth of an ohm of lead is a 2.5 % error. So it is worth one more run.
      A new measurement starts on <em>Measured short</em> when the global calibration holds a short. It starts on
      <em>Nothing</em> when it does not.
    </p>

    <h3>Calibration drive level</h3>
    <p>
      Calibration runs drive harder than measurements, so they have their own level. A shorted fixture is the hardest
      thing this measurement ever has to see. The measured channel sits about 60 dB below the reference channel. The
      QA403 has one input range shared by both channels, and it is set from the loud one. The drive is the only lever
      left.
    </p>
    <p>
      This was measured on a real 100 &Omega; fixture with croc-clip leads. At &minus;20 dBV the short read
      <strong>0.21 &Omega; at &minus;22&deg;</strong> with coherence 0.80. The phase wandered &plusmn;20&deg; across the
      bottom of the band, which is noise sitting on a small signal. The same leads at <strong>0 dBV</strong> read a flat
      <strong>0.127 &Omega; at +0.8&deg;</strong> with coherence 0.998. Above 5 kHz the two runs agreed to within a
      percent. The leads' own inductance had already lifted the signal clear of the noise there.
    </p>
    <p>
      A higher level costs nothing in accuracy. The open and short are properties of the <em>fixture</em>. The fixture
      is linear and passive, so its standard does not depend on the level you measure it at. A driver may well want
      measuring gently. That is why the two levels are separate. If a captured short looks noisy at the bottom of the
      band, raise this level.
    </p>

    <h3>The global calibration</h3>
    <p>
      The <strong>global calibration</strong> is one fixture calibration for the whole machine. It is stored in the
      configuration database, not with your measurements.
    </p>
    <ol>
      <li>Capture an open, and ideally a short, in any impedance measurement.</li>
      <li>Press <strong>Store as global calibration</strong>.</li>
      <li>In any other impedance measurement, tick <strong>Use the global calibration</strong>.</li>
    </ol>
    <ul>
      <li>
        A green line shows what is stored. It names the reference resistor, whether there is an open and a short, the
        band and the date.
      </li>
      <li>
        <strong>The resistor comes with it.</strong> Both standards depend on the resistor. Using the curves with another
        resistor would mis-correct every reading, with nothing on screen to show it. So the Reference resistor box is
        locked while the global calibration is in use.
      </li>
      <li>
        An amber line warns you when your span reaches above the band the calibration was captured over. Above that
        band the curve is held flat. Capture it again at this span, or lower the span.
      </li>
      <li>
        With the box ticked, the panel hides the Calibration stimulus, the Open and Short lines and the Calibration
        drive level. They are not used.
      </li>
      <li>
        If you tick the box when nothing is stored, the panel shows <em>There is no global fixture
        calibration stored yet.</em> Run will not start. Untick the box, or capture and store a calibration.
      </li>
    </ul>

    <h3>Setup mistakes the app catches</h3>
    <p>
      Some mistakes leave a curve that looks plausible. The app tests for the common ones and puts one amber line above
      the chart card.
    </p>
    <ul>
      <li>
        <strong>A swapped reference channel.</strong> If the "DUT" input is the louder one, the divider inverts to a
        <em>negative</em> impedance. The chart shows a flat line at the wrong value with the phase pinned at ±180°. The
        8 Ω fixture reads 108 Ω that way. A passive load cannot do that. So the run finishes with a warning that names
        the other channel.
      </li>
      <li>
        <strong>A standard in the wrong state.</strong> An open reads |H| close to <strong>1</strong>. It is only the
        two channels' gain mismatch. A short reads close to <strong>0</strong>, typically 60 dB down. Capture one with the
        fixture in the other state. The capture then ends with a warning that says which standard it really is. Take it
        again.
      </li>
      <li>
        <strong>A stored standard that is wrong.</strong> The same test runs on the <em>stored</em> standards every time a
        measurement starts. A bad standard is captured once and then spoils every measurement corrected with it. An "open"
        that is really a short is the worst case. The correction divides by the near-zero difference between two
        standards that should be a thousand apart. That inflates the ratio by about 60 dB. <em>Every</em> impedance then
        comes out flat at roughly minus the reference resistor, with the phase at ±180° and coherence 1.0. That looks
        exactly like the swapped-channel fault. So the standards are named first when both warnings appear.
        <strong>Fix the calibration before you believe anything else on the screen.</strong>
      </li>
    </ul>

    <h3>A break in the audio stream</h3>
    <p>
      The app checks every point or record for audio lost while it was captured. A dropped transfer that the analyzer
      could not recover splices the record, and every figure still looks plausible. A record that broke is measured again,
      once. This costs nothing when nothing breaks. If the retake breaks too, the app keeps it. The amber line above the
      chart names it. So a curve with a point you should not lean on says which one.
    </p>
    <p>
      The short captures made before the run are checked the same way. They choose the input range and, where the run
      solves one, the generator level. A spliced one is a wrong level, not a noisy one.
    </p>

    <h3>A stepped tone that is not there</h3>
    <p>
      A stepped point also checks that its tone came back on the reference side of the fixture. That is the input that
      carries the generator's tone whatever the fixture holds: open, short or DUT. The tone's bin has to stand 10 dB
      clear of the bins beside it. With nothing there, the analyzer's output is not reaching the fixture.
    </p>
    <ul>
      <li>A point with no tone is measured once more and named on the amber line.</li>
      <li>
        Once three points have had none, and they outnumber the points that had one, the run stops and says so. It is
        not simply "the first three". An unplugged input still carries hum, and the default grid's first point, 100 Hz,
        is a mains harmonic.
      </li>
    </ul>

    <h3>The amber line above the chart</h3>
    <p>
      Anything the run needs you to know before you believe it is one amber line above the chart card. It can name:
    </p>
    <ul>
      <li>a chirp's start, or the bottom of a pink noise band, raised to the analyzer's own floor (a sound card's corner; a QA403 has none);</li>
      <li>a record that broke on its retake;</li>
      <li>a standard that reads as the other one;</li>
      <li>a stepped point with no tone;</li>
      <li>a stepped point where the input reached its range's full scale. The line names the frequencies.</li>
    </ul>
    <p>
      The line appears while the run is still going, not only after Stop. It belongs to that run, and a new run clears
      it. <strong>Saving keeps it.</strong> A stored result carries its run's line. The CSV writes it as a
      <code># warning:</code> line at the top. A report prints it as a <em>Run warning</em> callout between the settings
      and the readings. So a curve measured with a caveat never prints or exports as a clean one.
    </p>

    <h2>The Advanced panel</h2>
    <h3>Gate the sweep's harmonic packets</h3>
    <p>
      This box appears only for the chirp. It cuts distortion ripple out of the measurement. Turn it on for an amplifier
      input, or anything nonlinear. Use it when the trace shows a fine ripple that averaging does not settle.
    </p>
    <ul>
      <li>
        The chirp measurement works by <em>deconvolution</em>. The record of what came back is divided by the sweep that
        was played. In the time domain that gives the fixture's impulse response. Ideally it is one sharp spike, plus
        whatever ringing follows it.
      </li>
      <li>
        An exponential sweep has a peculiar property. If the DUT distorts, each harmonic it makes comes back as
        <strong>its own small impulse</strong>. It sits a fixed time <em>ahead</em> of the main one. At this screen's
        defaults that is about 60 ms for the second harmonic and 100 ms for the third. The offset grows with the record
        length and shrinks as the sweep covers more octaves.
      </li>
      <li>
        The chirp is periodic and the record is circular. So "ahead" does not mean before the recording started. The
        packets wrap round and land at the far end of the record, still inside the data.
      </li>
      <li>
        |Z| and phase are the spectrum of the whole record. Nothing in the frequency domain separates a packet from the
        main impulse. Two impulses a time <em>&Delta;t</em> apart add into a spectrum with a fine comb ripple of spacing
        1/<em>&Delta;t</em>. A DUT that distorts over part of the band shows ripple over exactly that part, and looks
        clean everywhere else.
      </li>
      <li>
        Averaging does not remove the ripple. The packets are deterministic and average to themselves. Smoothing does
        not remove it either. It only blurs it into a gentle tilt.
      </li>
      <li>
        <strong>Gating</strong> sets everything outside a window around the main impulse to zero. The window reaches back
        half way to where the second-harmonic packet sits. The ripple goes with the packets.
      </li>
      <li>
        <strong>The cost:</strong> about half the record is discarded. Frequency resolution is one over the record's length,
        so every bin becomes twice as coarse. That is why gating is a choice. A passive load distorts far too little to
        produce visible packets, and would pay the resolution for nothing.
      </li>
      <li>
        It is hidden for pink noise and the stepped sine, and the server ignores it there. Noise has no such packets, and a
        stepped sine measures one tone at a time. A gate would delete part of a good impulse response and call it
        distortion. The same gate is always on, invisibly, on the
        <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a> and
        <a href="#" @click.prevent="showPage('impulse-response')">impulse response</a> screens.
      </li>
    </ul>

    <h3>Analyzer input impedance</h3>
    <p>
      The divider arithmetic assumes that only the DUT hangs off the measurement node. That is not quite true. The
      analyzer input that reads the node is itself a load. It is a resistance of about 100 kΩ from the node to ground,
      per the QA403 datasheet. It sits in <strong>parallel</strong> with the DUT. So the divider actually measures
      <code>Z_dut ∥ Z_in</code>.
    </p>
    <figure class="manual-figure">
      <svg viewBox="0 0 520 190" role="img" aria-label="The fixture: generator, series reference resistor, measurement node with the DUT to ground and the analyzer input impedance in parallel with it; the left input reads the generator side of the resistor, the right input the node.">
        <!-- ground rail -->
        <line x1="40" y1="160" x2="440" y2="160" />
        <!-- generator -->
        <circle cx="40" cy="105" r="16" />
        <text x="40" y="110" text-anchor="middle" font-size="16">~</text>
        <line x1="40" y1="121" x2="40" y2="160" />
        <line x1="40" y1="89" x2="40" y2="60" />
        <text x="40" y="48" text-anchor="middle" class="label">SOURCE</text>
        <!-- top rail to the resistor -->
        <line x1="40" y1="60" x2="150" y2="60" />
        <rect x="150" y="50" width="70" height="20" />
        <text x="185" y="44" text-anchor="middle" class="label">R (reference)</text>
        <line x1="220" y1="60" x2="270" y2="60" />
        <!-- node -->
        <circle cx="270" cy="60" r="3.5" class="node" />
        <!-- DUT down to ground -->
        <line x1="270" y1="60" x2="270" y2="90" />
        <rect x="260" y="90" width="20" height="45" />
        <text x="250" y="117" text-anchor="end" class="label">DUT</text>
        <line x1="270" y1="135" x2="270" y2="160" />
        <!-- analyzer input in parallel, dashed -->
        <line x1="270" y1="60" x2="370" y2="60" class="dashed" />
        <line x1="370" y1="60" x2="370" y2="90" class="dashed" />
        <rect x="360" y="90" width="20" height="45" class="dashed" />
        <line x1="370" y1="135" x2="370" y2="160" class="dashed" />
        <text x="388" y="110" class="label">Z_in</text>
        <text x="388" y="124" class="label muted">analyzer input,</text>
        <text x="388" y="138" class="label muted">≈100 kΩ, in parallel</text>
        <!-- input taps -->
        <line x1="120" y1="60" x2="120" y2="22" class="tap" />
        <circle cx="120" cy="22" r="2.5" class="node" />
        <text x="126" y="18" class="label">Left in — V_ref</text>
        <line x1="270" y1="60" x2="270" y2="22" class="tap" />
        <circle cx="270" cy="22" r="2.5" class="node" />
        <text x="276" y="18" class="label">Right in — V_dut</text>
        <!-- ground symbol -->
        <line x1="440" y1="160" x2="440" y2="168" />
        <line x1="430" y1="168" x2="450" y2="168" />
        <line x1="434" y1="173" x2="446" y2="173" />
        <line x1="438" y1="178" x2="442" y2="178" />
      </svg>
      <figcaption>
        The divider the formula solves is R against everything from the node to ground. The analyzer's own input is part
        of that.
      </figcaption>
    </figure>
    <p>
      A much larger impedance in parallel barely changes anything. The relative error is roughly
      <code>Z_dut / Z_in</code>. Against a 100 kΩ input:
    </p>
    <table>
      <thead>
        <tr>
          <th>DUT</th>
          <th>Node reads</th>
          <th>Error</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>8 Ω driver</td>
          <td>7.9994 Ω</td>
          <td>0.008 % &mdash; invisible</td>
        </tr>
        <tr>
          <td>1 kΩ</td>
          <td>990 Ω</td>
          <td>1 % &mdash; under the noise</td>
        </tr>
        <tr>
          <td>47 kΩ</td>
          <td>32 kΩ</td>
          <td>32 %</td>
        </tr>
        <tr>
          <td>100 kΩ (a valve grid, a 100 k pot)</td>
          <td>50 kΩ</td>
          <td>a factor of two</td>
        </tr>
      </tbody>
    </table>
    <p>
      For every ordinary passive load, leave the field blank. A driver, a crossover, a capacitor and an inductor are
      all fine. The error matters only when the DUT's impedance approaches the analyzer's own. In practice that means the
      <strong>input</strong> of an amplifier stage. Examples are a valve grid with a 100 k to 1 M grid leak, or a
      high-impedance instrument input. There you will also have chosen a large reference resistor, to keep the divider
      ratio readable. A large reference makes the second effect below bite.
    </p>
    <p>
      With a figure entered, the app solves the divider as before to get the parallel value. Then it takes the
      analyzer's share back out by admittance: <code>Z_dut = 1 / (1/Z_p − 1/Z_in)</code>. It uses the same figure in a
      second, less obvious place. The <strong>open calibration</strong> is meant to capture the mismatch between the two
      input channels. But an open fixture is not really open. The analyzer's input is still there. So the open reads the
      mismatch times <code>Z_in / (R + Z_in)</code>. Dividing a measurement by that over-corrects by exactly that factor.
    </p>
    <ul>
      <li>For a 100 Ω reference the factor is 0.009 dB and nothing.</li>
      <li>For a 100 kΩ reference it is a <em>factor of two</em>.</li>
      <li>
        So an uncorrected high-impedance reading with an open calibration applied comes out roughly <em>twice</em> the
        true value. The parallel loading alone would make it read half. The two errors stack the other way.
      </li>
    </ul>
    <p>
      The app recovers the true mismatch from the open using the same <code>Z_in</code> it de-embeds with. Both
      corrections agree.
    </p>
    <p>
      <strong>Blank means infinite, so there is no correction.</strong> That is right for nearly every measurement. There
      is deliberately no default. A preset 100 kΩ would shift every high-impedance reading by the gap between the guess
      and the true figure. Nothing on screen would say a correction was applied. Take the figure from the datasheet, at
      the moment you know you need it. The value is a pure resistance. The input's few tens of picofarads of
      capacitance are not modelled. So a high-impedance reading still tilts a little at the top of the band. That tilt is
      real, not a fault in the measurement.
    </p>

    <h2>Reading the result</h2>

    <h3>The |Z| and phase view</h3>
    <p>
      <strong>|Z| + phase</strong> is the usual view. It shows impedance in ohms against frequency, with phase in degrees
      on the right. A passive one-port stays between −90° and +90°. Positive means inductive. Negative means capacitive.
    </p>
    <p>
      The <strong>phase axis takes the top half of the plot</strong>. It starts at the top and ends half way down. The
      |Z| curve keeps the full height underneath it. So the two curves sit in their own halves and are not read for one
      another where they cross.
    </p>
    <ul>
      <li>
        The phase window starts at <strong>+90° and −90°</strong>. That is the whole of what a passive one-port can
        produce. A curve that leaves it is a fixture or a calibration that is wrong. The axis shows it.
      </li>
      <li>
        Change both ends under <strong>Phase axis</strong> in the Range panel. The panel shows it when
        <strong>Phase</strong> is on. Autofit narrows the window to whatever was measured.
      </li>
      <li>
        The only rule is that Bottom stays below Top. So a window inside one quadrant is yours to set. A capacitor
        spends its whole curve near −90°, and a coil near +90°.
      </li>
    </ul>
    <p>
      The ohms axis has a <strong>Scale</strong> selector under <strong>Impedance axis</strong> in the Range panel. The
      View menu has the same choice, called <strong>Log</strong> there.
    </p>
    <ul>
      <li>
        <strong>Linear</strong> is the default. It is how an impedance curve is usually drawn. A flat load reads as a flat
        line. A driver's rest impedance and resonance peak sit in one picture against zero.
      </li>
      <li>
        <strong>Logarithmic</strong> is the one scale that fits a fixture's milliohms and a 60 Ω peak in one window. Pick
        it when the short calibration trace is showing.
      </li>
      <li>The choice is saved with the measurement.</li>
    </ul>
    <p>
      The <strong>legend row</strong> above the plot lists every curve that is drawn. Each has the colour, thickness and
      dash it is drawn in. Hover the plot and the row gains each curve's value at that frequency. The dash pattern matters when
      history overlays are showing. They share the live curve's colour on purpose, so the measurement you are making stays
      the one you read first. The dash tells them apart. A ticked history entry brings both its curves. Its |Z| uses the
      impedance colour. While <strong>Phase</strong> is on, its phase uses the phase colour. Both use that entry's own
      dash.
    </p>

    <h3>Line colours</h3>
    <p>
      Each line has a small sample at the start of its chip on the legend row. Click it to change that line for this
      measurement only.
    </p>
    <ul>
      <li>
        <strong>|Z|</strong> (<strong>Locus</strong> on the complex plane), <strong>Phase</strong>,
        <strong>Coherence</strong> and <strong>Short cal.</strong>: colour and style. The |Z| chip appears once
        something is measured.
      </li>
      <li>
        A stored result: its <strong>style</strong> only. Its |Z| and phase keep their colours and share that dash.
        The style stays with the result when you tick others on or off.
      </li>
      <li>
        <strong>Reset</strong> puts the line back to the bench's own, set in Configuration &#9656;
        <strong>Chart lines</strong>, in the <em>Impedance and output impedance</em> group. The output impedance
        screen uses the same group.
      </li>
      <li>History, the Readings tab, reports and screenshots use the same lines.</li>
    </ul>
    <p>
      <strong>Coherence</strong> is the trust metric, as on the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a>. It falls wherever the divider
      output has got too small to measure. The usual cause is a reference resistor far from the impedance at that
      frequency.
    </p>

    <h3>The complex plane</h3>
    <p>
      <strong>Complex plane</strong> draws the same data as resistance across and reactance up. This is the Nyquist
      locus. A driver's resonance is a circle there. The axes use true equal aspect, so a circle looks like one. One ohm
      is drawn the same length on both axes.
    </p>
    <ul>
      <li>
        This is the audio-standard view of a complex impedance. There is deliberately no Smith chart. A Smith chart plots
        a reflection coefficient against a transmission line that does not exist at these frequencies.
      </li>
      <li>
        It is <em>not</em> the response screens'
        <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>. That one plots a
        dimensionless gain against the critical point −1. This one plots an impedance in ohms. Here −1 means nothing and
        the origin is a short circuit.
      </li>
      <li>
        <strong>Hover</strong> the locus. The readout names the curve (when there is more than one), the frequency, R, X
        and |Z|. It adds the word inductive, capacitive or resistive.
      </li>
      <li>
        <strong>Drag a box</strong> to zoom. Back and Reset work as on |Z| + phase. A double-click resets. The window you
        type is always in view. It is widened on one axis to fill the plot, never stretched.
      </li>
      <li>
        <strong>Set axis</strong> on the plane takes <strong>Resistance R</strong> from and to. It takes
        <strong>Reactance X</strong> top and bottom, beside the frequency window.
      </li>
      <li>
        Ticked history entries draw their own loci in their own dash. The hover names the one it hit. The component fit
        reads every curve on the plane.
      </li>
    </ul>

    <h3>Zooming, Set axis and Autofit</h3>
    <ul>
      <li>
        <strong>From</strong> and <strong>To</strong> under <strong>Frequency axis</strong> in the Range panel set the band
        the chart shows. The chart follows them at once. They are the window, not a suggestion. They are typed boxes in
        whole hertz, and "2k5" means 2500 Hz.
      </li>
      <li>
        Drag a box across the plot to zoom both axes. While you are zoomed, a <strong>Reset zoom</strong> button appears.
        A double-click on the plot, or changing either box, also returns you to the window the Range panel names.
      </li>
      <li>
        <strong>Set axis</strong> on the toolbar opens on the window on screen. Zoom first, then press it to keep the
        zoom. The frequencies are rounded outward to the Range panel's steps. The ohms are kept to three figures.
      </li>
      <li>
        <strong>Autofit</strong> on the toolbar is the chart's only one. It sets the frequency window to the measured band.
        Then it sets the ohms and phase windows from everything the chart draws. It rounds them outward to a readable
        1/2/5 step, and uses only the frequencies in view.
      </li>
      <li>
        On the linear scale the bottom is always zero. Fitting it to the data's own minimum would stretch a resistor's
        milliohms of noise to full height. The logarithmic scale fits both ends.
      </li>
      <li>
        Autofit includes the <strong>short calibration</strong> trace whenever it is ticked. Expect a much taller window,
        because a short is a fraction of an ohm. Untick it and fit again for a window around the DUT alone.
      </li>
      <li>
        <strong>Autofit each measurement</strong> does the same at the end of a run, not during it. Refitting in the middle
        of an average makes the trace crawl. It also fits once early, so a live sweep is not measured against a window left
        over from another DUT. That first fit leaves the frequency axis alone. Two points of a stepped sweep are not the
        band it is about to draw.
      </li>
    </ul>

    <h3>The Display panel</h3>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><td>Chart</td><td><em>|Z| and phase</em> or <em>Complex plane (R vs X)</em>.</td></tr>
        <tr><td>Phase</td><td>Draws the phase curve on the top half of the plot.</td></tr>
        <tr>
          <td>Coherence</td>
          <td>Draws the coherence. Below about 0.99 the impedance there is not to be trusted.</td>
        </tr>
        <tr>
          <td>Short calibration</td>
          <td>
            Draws the stored short standard as an impedance, on the same ohms axis as the DUT. See "The short floor"
            below.
          </td>
        </tr>
        <tr><td>Thick lines</td><td>Draws every line thicker.</td></tr>
        <tr><td>Data points</td><td>Marks each measured point on the |Z| + phase view.</td></tr>
      </tbody>
    </table>

    <h3>The short floor</h3>
    <p>
      <strong>Short calibration</strong> draws the stored short standard as the impedance it stands for. It uses the same
      ohms axis as the DUT. That is the quickest way to see whether a measurement is trustworthy at a given frequency. The
      short is the <em>floor</em> every reading sits on top of. A DUT curve that comes down to meet it is a DUT this
      fixture cannot measure there. A smaller reference resistor fixes that. The trace is off unless you turn it on.
    </p>
    <p>
      There is no equivalent for the open standard. An open circuit inverts to an enormous impedance. It can only sit far
      above the top of a useful ohms window. Coherence is the better warning at the high-impedance end.
    </p>
    <p>
      With <strong>Phase</strong> ticked as well, the short standard's own phase is drawn on the degrees axis. It uses the
      same orange and the phase curve's dash. A test lead is a small resistance in series with a little inductance. So its
      angle is nothing at the bottom of the band. It climbs steeply once the reactance overtakes the resistance. The
      leads this fixture was characterised with are 0.117 &Omega; + 0.58 &micro;H. Their phase passes 1.8&deg; at 1 kHz,
      17&deg; at 10 kHz and 32&deg; at 20 kHz. That is the error under every reading at the top of the band. A magnitude trace alone
      does not show it. Both Autofit fits take these curves into account whenever they are on screen.
    </p>

    <h3>The Readings tab</h3>
    <p>
      <strong>Readings</strong> is the first tab of the drawer. Every number this screen produces is read here. At the top
      of the tab are two controls, and they are always there, even before the first run. They are
      <strong>Device under test</strong> and <strong>Equivalent circuit at</strong>.
    </p>
    <p>
      Below them is one <strong>card</strong> for every curve on screen. The current measurement comes first when there is
      one. Then come the stored results you ticked in History. Each card starts with a line swatch in the colour and dash
      of that curve, and the curve's name. Press the header to open or close a card. The first card starts open. A card
      says <em>identical to</em> another card's name when every reading on it equals that card's. That is usually the same
      capture saved twice.
    </p>
    <p>An open card has two columns.</p>
    <ul>
      <li>
        <strong>Over the sweep</strong> has a small sparkline of |Z| against frequency, then three figures:
        <strong>Minimum |Z|</strong> and where it is, <strong>Median |Z|</strong>, and <strong>Peak |Z|</strong> and
        where it is. The blue dot on the sparkline is the minimum. The red dot is the peak. The dashed line is the
        equivalent-circuit frequency. A frequency tagged <strong>edge</strong> is the first or last point of the sweep. The
        curve was still going there, so it is where the sweep stopped, not a resonance or a dip.
      </li>
      <li>
        <strong>At the chosen frequency</strong> has the equivalent circuit. A small drawing shows R in series with an L or a
        C. Beside it are <strong>|Z|</strong>, <strong>Phase</strong>, <strong>Series R</strong> and
        <strong>Series X</strong>. A badge shows <strong>coherence</strong> at that point. It is a check from 0.99, amber
        below that and red below 0.9.
      </li>
    </ul>
    <p>
      Every value has its own unit in small grey type beside it. A milliohm figure can sit above a kilohm one without
      losing digits. The sparklines of all cards share one pair of axes, so two cards compare by height.
    </p>
    <p>
      <strong>The equivalent circuit</strong> turns a frequency into components. It gives the series resistance and
      reactance, and the inductance or capacitance that the reactance stands for there. "8.5 &Omega; at 45&deg;" is a
      measurement. "6 &Omega; in series with 1 mH" is something you can reason about. Every card is read at the one
      frequency in the <strong>Equivalent circuit at</strong> box. The chips beside it set it to <strong>100 Hz</strong>,
      <strong>1 kHz</strong> or <strong>10 kHz</strong>. The <strong>Min |Z|</strong> chip sets it to where the first
      card's |Z| is lowest.
    </p>
    <p>
      Nothing extra is stored for the history cards. The peak, the fit and the equivalent circuit are all functions of a curve. A saved result keeps its curve. So a
      history item is read through exactly the same arithmetic as the live measurement. An older result can be compared with today's without having been measured any differently. Headers
      that are symbols, such as ESR, DCR and Q<sub>ms</sub>, say what they mean when you hover them.
    </p>

    <h3>The Readouts tab</h3>
    <p>
      <strong>Readouts</strong> is the FFT screen's tab of large tiles (see
      <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>). This screen has its own
      tiles. Each takes its figure from the same function as the Readings tab, so the two cannot disagree. The tab opens on four tiles:
      <strong>Min |Z| Ω</strong>, <strong>Peak |Z| Ω</strong>, <strong>|Z| @ cursor Ω</strong> and
      <strong>Phase @ cursor °</strong>.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Tiles</th><th>What they read</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Min |Z| Ω, Min at Hz, Median |Z| Ω, Peak |Z| Ω, Peak at Hz</td>
          <td>The same figures as the three chips on the chart card.</td>
        </tr>
        <tr>
          <td>Cursor Hz, |Z| @ cursor Ω, Phase @ cursor °, R @ cursor Ω, X @ cursor Ω, L or C @ cursor, Coherence @ cursor</td>
          <td>
            The curve at one frequency. The "@ cursor" tiles read the frequency under the pointer while it is over the
            chart. Otherwise they read the Readings tab's <strong>Equivalent circuit at</strong> frequency.
          </td>
        </tr>
        <tr>
          <td>fs Hz, Re Ω, Zmax Ω, Qms, Qes, Qts</td>
          <td>The loudspeaker fit. They need <strong>Device under test</strong> set to Loudspeaker.</td>
        </tr>
        <tr>
          <td>Capacitance, ESR Ω</td>
          <td>The capacitor fit. They need Device under test set to Capacitor.</td>
        </tr>
        <tr>
          <td>Inductance, DCR Ω, Inductor Q</td>
          <td>The inductor fit. They need Device under test set to Inductor.</td>
        </tr>
        <tr>
          <td>SRF Hz</td>
          <td>The self-resonant frequency of a capacitor or an inductor.</td>
        </tr>
      </tbody>
    </table>
    <p>
      A component tile reads <em>n/a</em> until Device under test is set to its part. The tile then says
      <em>set Device under test to … on the Readings tab</em>. Before anything is measured, every tile says
      <em>nothing measured yet</em>.
    </p>

    <h3>Annotations, Notes and History</h3>
    <ul>
      <li><strong>Annotations</strong> lists the notes you drew on the chart that is on screen.</li>
      <li><strong>Notes</strong> holds free text for the measurement.</li>
      <li>
        <strong>History</strong> lists the saved results. The eye on a row draws that result on the chart. The
        <strong>⋯</strong> menu holds Edit, Re-analyse, CSV, Report and Delete. For an imported simulation, Re-analyse
        changes the current direction. See "Compare with a simulation" below.
      </li>
    </ul>

    <h2>Device under test</h2>
    <p>
      The <strong>Device under test</strong> selector, at the top of the Readings tab, decides which model the app fits.
      The glyph beside it shows the part you chose. It has four choices: <em>None</em>, <em>Capacitor</em>,
      <em>Inductor</em> and <em>Loudspeaker</em>.
    </p>
    <p>
      <strong>None</strong> is the default. It shows only what is true of any impedance: the peak, the minimum and the
      median. <strong>Minimum |Z|</strong> is worth a look on its own. It is the worst-case load, where the DUT asks the
      most current of whatever drives it. A nominal 8 Ω driver routinely dips below 6.
    </p>
    <p>
      The app asks, and does not guess, because nothing in the curve can answer. A choke's self-resonance and a driver's motional resonance have the same shape. Both are a peak in |Z| with the
      phase swinging through zero. Only you know which one is on the terminals.
    </p>
    <p>
      With a part chosen, each open card gains a tinted <strong>model</strong> section. It is headed by the part's
      equivalent circuit. It shows the fitted values, and a bar that shows the band each was fitted over. The bar has one
      axis shared by every card, with the self-resonance (or fs) as an amber tick on it. A self-resonance the sweep never
      reached reads <em>none in band</em>. Anything a fit withheld, and why, is said in an amber strip at the foot of the
      section.
    </p>

    <h3>Loudspeaker</h3>
    <p>
      The model is the classic one. The voice coil's resistance <strong>Re</strong> and inductance <strong>Le</strong> sit
      in series with a <em>motional</em> part. The motional part is the cone, seen from the terminals. As the cone moves,
      the coil generates a back-EMF. So the cone's mass, its suspension and its losses show up electrically as a parallel
      resonant circuit. The mass is a capacitance (Mms/Bl²). The suspension is an inductance (Cms·Bl²). The mechanical
      losses are a resistance (Bl²/Rms). That resonance is the peak in the bass, and every figure below is read off it. Le
      is drawn but not reported. It is the rise towards the treble, and a driver's coil is not a clean inductance there.
    </p>
    <table class="manual-table manual-wrap">
      <thead>
        <tr><th>Figure</th><th>What it is</th><th>How it is read here</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>fs</td>
          <td>
            The free-air resonance. The moving mass and the stiffness of the suspension balance. The cone moves most
            freely and its back-EMF is largest. Typically 20–60&nbsp;Hz for a woofer.
          </td>
          <td>The peak of |Z|, interpolated between points (see below).</td>
        </tr>
        <tr>
          <td>Zmax</td>
          <td>
            |Z| at fs: Re plus the motional resistance. It is how tall the peak is. A tall peak means low mechanical losses
            or a strong motor.
          </td>
          <td>The height of the same interpolated peak.</td>
        </tr>
        <tr>
          <td>Re</td>
          <td>
            The voice coil's DC resistance. It is why an "8&nbsp;Ω" driver reads about 6&nbsp;Ω on a multimeter.
          </td>
          <td>
            The lowest |Z| above fs. It is a little above a DC ohmmeter's reading, because the coil's inductance has
            started to add by then.
          </td>
        </tr>
        <tr>
          <td>f₁ / f₂</td>
          <td>The two frequencies either side of fs where the peak has fallen to √(Re·Zmax).</td>
          <td>Interpolated between points in log frequency. The bar under the figures draws them.</td>
        </tr>
        <tr>
          <td>Qms</td>
          <td>
            Mechanical Q: how lightly the suspension's own losses damp the resonance. High means little loss. 2–10 is
            ordinary.
          </td>
          <td>fs·√(Zmax/Re) / (f₂ − f₁)</td>
        </tr>
        <tr>
          <td>Qes</td>
          <td>
            Electrical Q: the damping the motor provides. The back-EMF drives current through Re and the amplifier. Low
            means a strong motor. 0.2–1 is ordinary.
          </td>
          <td>Qms / (Zmax/Re − 1)</td>
        </tr>
        <tr>
          <td>Qts</td>
          <td>
            Total Q, the two together. Box design starts from it. Roughly, a low Qts (about 0.2–0.4) suits a ported box
            and 0.4–0.7 a sealed one.
          </td>
          <td>Qms·Qes / (Qms + Qes)</td>
        </tr>
        <tr>
          <td>Mms</td>
          <td>
            Moving mass. It includes the cone, dust cap, coil and former. It also includes part of the surround and spider, and the air the
            cone carries.
          </td>
          <td>Needs a second run, the added-mass method below.</td>
        </tr>
        <tr>
          <td>Cms</td>
          <td>
            Suspension compliance: how far the surround and spider give per newton of force. It is the reciprocal of their
            stiffness.
          </td>
          <td>From Mms and fs.</td>
        </tr>
        <tr>
          <td>Vas</td>
          <td>
            The volume of air that is exactly as springy as the suspension. With fs and Qts it decides how big a box the
            driver wants. In a box much smaller than Vas, the air does most of the springing.
          </td>
          <td>From Cms and Sd.</td>
        </tr>
        <tr>
          <td>Bl</td>
          <td>
            Force factor: the magnet's flux density times the length of coil wire in the gap. It is the force on the coil
            per ampere (N/A). It is also the back-EMF per metre per second of cone speed.
          </td>
          <td>From Mms, fs, Re and Qes.</td>
        </tr>
        <tr>
          <td>Sd</td>
          <td>The cone's effective radiating area, including about half the surround.</td>
          <td>Measured with a ruler and typed in. See the method below.</td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>fs and Zmax are read between the measured points</strong>, not off the highest one. A parabola is fitted
      through the top three points, in 1/|Z|² against log frequency. That is the shape a resonance really has there. On the
      simulator's driver this puts fs within 0.013&nbsp;% at 12 points an octave. The highest point alone can be 3&nbsp;%
      off. So fs no longer depends on how finely the band was sampled. So fs can differ by a fraction of a step
      from the frequency of <strong>Peak |Z|</strong>. That one is simply the highest point.
    </p>
    <p>
      If the sweep does not reach far enough past resonance to find a skirt, the Qs show as dashes. The app does not
      compute them from a clamped width. A Q from a truncated skirt is a lower bound dressed up as a measurement.
      <em>Smoothing blunts Zmax and widens the skirts</em>, so measure with none if these numbers matter. Mms, Cms, Vas
      and Bl need a second run, which the next section describes.
    </p>
    <p>
      <strong>A curve with two peaks gets no Thiele-Small block at all.</strong> You get only a note that names the two
      peaks and the minimum between them. Two comparable peaks in the bass with a clear minimum between them are what a
      <em>ported (bass-reflex) enclosure</em> looks like. The box splits the driver's resonance in two
      and tunes the minimum between them. Neither peak is the driver's free-air fs. Every figure read off either one would
      describe the driver and the box together. A measured Jamo 504 gives a Qts of 2.76 that way, which no driver has.
      Take the driver out of the box, or block the port, to measure it. A sealed box and a driver in free air both have one
      peak, and both are read normally.
    </p>

    <h3>Mms, Cms, Vas and Bl: the added-mass method</h3>
    <p>
      One sweep fixes fs, the Qs and Re. It does not fix the moving mass or the suspension's compliance on their own. The two set fs
      <em>together</em>: fs&nbsp;=&nbsp;1/(2π√(Mms·Cms)). A heavy cone on a soft suspension and a light cone
      on a stiff one draw the same curve. Measure the driver a second time with a known mass <strong>m</strong> stuck to its
      cone. That changes only the mass. How far fs falls separates the two. Everything else follows from the free-air run.
    </p>
    <p>
      The <strong>Added mass</strong> section is at the foot of the Readings tab. It does the arithmetic once both runs
      are on the chart. It appears whenever Device under test is Loudspeaker.
    </p>

    <p><strong>Settings</strong> for both runs. They must be the same:</p>
    <table class="manual-table manual-wrap">
      <thead>
        <tr><th>Control</th><th>Setting</th><th>Why</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Stimulus</td>
          <td>Pink noise, Chirp or Stepped sine</td>
          <td>
            All three work. Pink noise keeps improving with every average. A chirp is the quickest. The stepped sine needs
            no smoothing setting at all but takes minutes.
          </td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td><strong>None</strong></td>
          <td>
            This setting matters most. Smoothing lowers the peak and widens it. Every figure here comes from the peak and
            its width. 1/3 octave reads Zmax 8&nbsp;% low on the simulator's driver.
          </td>
        </tr>
        <tr>
          <td>Resolution</td>
          <td>0.37 (or 0.73)</td>
          <td>
            The finest bins put the most points across the resonance. With fs interpolated, 0.73&nbsp;Hz is already
            accurate. 0.37 also helps the skirts on a sharp, high-Qms driver.
          </td>
        </tr>
        <tr>
          <td>Steps per octave</td>
          <td>24 or more</td>
          <td>Stepped sine only. Sweep from 10&nbsp;Hz to at least 1&nbsp;kHz, so the curve comes back down to Re above fs.</td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>4–8</td>
          <td>Without smoothing, each bin carries its own noise. Averaging takes it out.</td>
        </tr>
        <tr>
          <td>Drive level</td>
          <td>The stimulus's default, or lower</td>
          <td>
            Thiele-Small parameters are small-signal figures. A driver near resonance is nonlinear when pushed. On a
            100&nbsp;Ω reference the defaults put a few tens of milliamps through the coil.
          </td>
        </tr>
        <tr>
          <td>Device under test</td>
          <td>Loudspeaker</td>
          <td>It makes the Readings tab fit a driver and show the Added mass section.</td>
        </tr>
      </tbody>
    </table>

    <p><strong>Steps</strong></p>
    <ol>
      <li>
        Calibrate the fixture (open and short) as for any impedance measurement. Take the driver out of its cabinet. Lay
        it <strong>face up</strong>, so the mass stays where you put it. Keep it clear of the bench and of walls by a hand's
        width or more. Leave it in exactly that position for both runs.
      </li>
      <li>
        Play a low tone through it at a moderate level for a few minutes first. A suspension that has sat still is stiffer
        than one that has been moving, and fs drifts while it loosens.
      </li>
      <li>
        <strong>Run 1, free air.</strong> Run, then save the result with a name that says so. "Free air" is enough.
      </li>
      <li>
        <strong>Weigh the added mass to 0.1&nbsp;g</strong> and stick it to the cone. Spread it evenly around the dust cap.
        Never put it on the surround. Coins and Blu-Tack, or a ring of plasticine, are the usual choice. Aim for a mass that
        pulls fs down by <strong>25–50&nbsp;%</strong>. That is roughly the cone's own moving mass: 10–20&nbsp;g for a
        6.5-inch woofer and 30–60&nbsp;g for a 10–12-inch one.
      </li>
      <li>
        <strong>Run 2, with the mass</strong>, straight away and with nothing else changed. Save it too, with the mass in
        its name.
      </li>
      <li>
        Put both on the chart. Show the free-air result from History and leave the loaded run as the measurement on screen,
        or tick both. Set <strong>Device under test</strong> to Loudspeaker.
      </li>
      <li>
        In <strong>Added mass</strong>, type the mass in grams and <strong>Sd</strong>, the cone's effective area. Sd is
        π·(D/2)². Measure D from the middle of the surround on one side to the middle on the other. Type that diameter
        into the <strong>Ø</strong> box and it fills Sd in for you. You need Sd only for Vas.
      </li>
      <li>
        Check the two runs it picked. By default the curve with the highest fs is the free-air run. The one with the
        lowest fs is the loaded one. That is right whenever exactly those two are on the chart. With more, choose them in
        the <strong>Free-air run</strong> and <strong>Mass-loaded run</strong> dropdowns. Then read <strong>Mms</strong>,
        <strong>Cms</strong>, <strong>Vas</strong> and <strong>Bl</strong>, and read any amber note under them.
      </li>
    </ol>

    <p><strong>What it computes</strong>, with fs, Re and Qes from the free-air run and fs′ from the loaded one:</p>
    <table class="manual-table">
      <thead>
        <tr><th>Figure</th><th>Formula</th><th>Shown in</th></tr>
      </thead>
      <tbody>
        <tr><td>Mms</td><td>m / ((fs/fs′)² − 1)</td><td>g, including the air load on the cone</td></tr>
        <tr><td>Cms</td><td>1 / ((2π·fs)²·Mms)</td><td>mm/N</td></tr>
        <tr><td>Vas</td><td>ρc²·Sd²·Cms</td><td>litres, for dry air at 20&nbsp;°C (ρ&nbsp;=&nbsp;1.204&nbsp;kg/m³, c&nbsp;=&nbsp;343.2&nbsp;m/s)</td></tr>
        <tr><td>Bl</td><td>√(2π·fs·Mms·Re / Qes)</td><td>T·m</td></tr>
      </tbody>
    </table>
    <p>
      <strong>Everything rests on the two values of fs, and a small mass makes that fragile.</strong> An error in either fs
      reaches Mms multiplied by 2k²/(k²&nbsp;−&nbsp;1), where k&nbsp;=&nbsp;fs/fs′. That is 4.6 at a 25&nbsp;% drop, 2.7 at
      50&nbsp;%, and without limit as the drop shrinks.
    </p>
    <ul>
      <li>
        Below a 15&nbsp;% drop, the section says so and tells you by how much.
      </li>
      <li>
        Below 5&nbsp;% it shows no figures at all. Every 1&nbsp;% of error in fs is then 20&nbsp;% or more of Mms. A drop of
        nothing is usually the same run picked twice.
      </li>
      <li>
        With fs interpolated between points, the grid is rarely the fault now. What is left is the driver itself. The
        suspension may have drifted between the runs, or the mass may not be rigidly stuck.
      </li>
    </ul>
    <p>
      Two more checks are made for you. If <strong>Re</strong> differs by more than 3&nbsp;% between the runs, the coil
      warmed or something else changed. The method assumes that nothing but the mass changed. And <strong>Bl</strong> needs
      the free-air run's Qes. A sweep that did not reach both skirts gives Mms, Cms and Vas but no Bl. Re here is the
      curve's minimum above fs. It is a little above a DC ohmmeter's reading, because of the coil's inductance. It is the
      figure the Qs were read with, and Bl moves with only its square root.
    </p>
    <p class="manual-note">
      The section works from whatever two curves are on the chart. So it stores only the mass and Sd with the
      measurement.
      A PDF report prints the block with <b>Component values</b> ticked. It is worked out from the runs <i>in the
      report</i>, so tick both of them in the report dialog. It uses the pair chosen in the panel when both are there.
      Otherwise it takes the highest fs as free air and the lowest as loaded. It lands in the free-air run's chapter, or at
      the end of a combined one. The sealed-box method, which uses a box of known volume instead of a mass, is not offered.
    </p>

    <h3>Capacitor</h3>
    <p>
      The capacitor model reports <strong>C</strong>. It is fitted across every sample that is clearly capacitive and below
      self-resonance. It names the band it used, because a fitted value quoted without one is not a measurement. Above
      self-resonance it also reports <strong>SRF</strong>, <strong>ESR</strong> and <strong>ESL</strong>. It shows the
      dissipation factor <strong>D</strong> as well.
    </p>
    <p>
      <strong>ESR is only honest at self-resonance</strong>, which is where it is taken from. Away from it, ESR is |Z|·cos φ
      with φ within a hair of −90°. For a 100 nF film capacitor at 1 kHz, |Z| is 1.6 kΩ and the ESR might be 20 mΩ. That is
      cos φ = 1.2 × 10⁻⁵. A tenth of a degree of residual channel phase is about the best a two-channel fixture holds. That is after
      an open calibration. That much phase invents 2.8 Ω of ESR there, more than a hundred times the real value. The app tags
      <strong>D</strong> as <strong>uncertain</strong> whenever it falls below what the fixture can resolve. Believe the tag.
    </p>
    <p>
      What this does measure well is <strong>capacitance itself</strong>, which is the dominant term. It also measures ESR
      when that is <em>already large</em>. That is the useful case: deciding whether an old electrolytic has gone high-ESR.
      The leads are the floor for small impedances. A typical lead set is over 100 mΩ. So measuring a 50 mΩ ESR means the
      short calibration is doing all the work.
    </p>

    <h3>Inductor</h3>
    <p>
      The inductor model reports <strong>L</strong> and its band. It also reports <strong>DCR</strong> (the real part where
      |Z| is lowest), <strong>SRF</strong>, the impedance at self-resonance, and <strong>Q</strong>. At self-resonance an
      inductor shows a <em>peak</em>, because the winding's own capacitance parallels it. The app tags DCR
      <strong>uncertain</strong> when the sweep never gets down to where the resistance dominates. The real part of a large
      reactance is where any residual phase lands.
    </p>
    <p>
      For an output transformer, two readings are worth taking. One is the primary inductance with the secondary open. The
      other is the leakage inductance with the secondary shorted. Both are just L at a chosen band, measured twice.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      Every example below uses the simulator's impedance fixtures. Choose them in the status bar's DUT list, in the
      <em>Impedance fixtures</em> group. You can repeat each one and get the same figures. A random noise draw changes the
      last digit of some of them, so the figures are rounded.
    </p>
    <p>These settings are common to all of them:</p>
    <ul>
      <li>The simulator is on, with <strong>Noise</strong> on, <strong>Hum</strong> off and the reference resistor at 100 Ω.</li>
      <li>
        The Stimulus panel is at its defaults: <em>Pink noise</em>, <em>Drive level</em> 6 dBV, <em>Frequency span</em>
        24 kHz, <em>Resolution</em> 1.46, <em>Smoothing</em> 1/3 (max) and <em>Averages</em> 10. One run takes about 11
        seconds.
      </li>
      <li>
        In the Calibrate panel, <strong>Use the global calibration</strong> is off. <strong>Subtract for the leads</strong> is
        <em>Nothing</em>, unless an example says otherwise.
      </li>
    </ul>

    <h3>Example 1: a flat 8 Ω resistor</h3>
    <p><strong>DUT:</strong> <em>Fixture: 8 Ω</em>. <strong>Calibration:</strong> none. Press <strong>Single</strong>, then switch <strong>Coherence</strong> on.</p>
    <ManualShot
      shot="impedance-resistor"
      :width="1246"
      :height="810"
      alt="The |Z| plus phase view of the 8 ohm fixture. A flat black line at 8 ohms, a flat dashed phase line at 0 degrees and a flat green coherence line at 1.0, from 4 hertz to 23 kilohertz."
      caption="The 8 Ω fixture with no calibration. All three lines are flat."
    />
    <ul>
      <li><strong>The black line</strong> is |Z|. It sits at 8 Ω from the left edge to the right edge.</li>
      <li><strong>The dashed violet line</strong> is the phase. It sits at 0°, as a resistor should.</li>
      <li><strong>The green line</strong> is the coherence. It sits at 1.0 on the right-hand axis.</li>
      <li>
        <strong>The chips</strong> read <em>Min |Z| 8.000 Ω</em>, <em>Median 8.000 Ω</em> and <em>Peak |Z| 8.000 Ω</em>.
        The frequencies beside Min and Peak mean nothing here. They only show where a noise ripple in the fourth decimal
        happened to land.
      </li>
    </ul>
    <p>
      How to judge it: a resistor must read flat in |Z|, 0° in phase, and 1.0 in coherence. This is the screen's own sanity
      check. If a real resistor does not give this, check the wiring before you trust any other curve.
    </p>

    <h3>Example 2: capturing the two standards</h3>
    <p>
      <strong>Calibrate panel</strong> at its defaults: <em>Calibration stimulus</em> <em>Chirp sweep</em> and
      <em>Calibration drive level</em> 0 dBV. Each capture takes about 10 seconds.
    </p>
    <p>First, make the classic mistake. Select <em>Fixture: short (leads)</em> and press <strong>Measure</strong> on the Open line.</p>
    <ManualShot
      shot="impedance-wrong-open"
      :width="1354"
      :height="330"
      alt="The top of the impedance screen after an open standard was captured with the fixture shorted. An amber line above the chart says the capture reads a short, not an open."
      caption="An open captured with the fixture still shorted. The amber line says so."
    />
    <ul>
      <li>
        <strong>The amber line</strong> above the chart says <em>This capture reads |H| = 0.0012 across the band, which is a
        short, not an open</em>. It adds that an open reads close to 1. It tells you to take everything off the terminals.
      </li>
      <li>The chart stays empty. A standard is a correction, not a curve you read.</li>
    </ul>
    <p>
      Now do it properly. Select <em>Fixture: open</em> and press <strong>Measure</strong> on the Open line. Select
      <em>Fixture: short (leads)</em> and press <strong>Measure</strong> on the Short line. The second capture replaces the
      wrong one. Then set <strong>Subtract for the leads</strong> to <em>Measured short</em>.
    </p>
    <ManualShot
      shot="impedance-calibrate-panel"
      :width="1354"
      :height="892"
      alt="The Calibrate panel open over the chart. It shows Open: captured and Short: captured in green, each with Measure and Clear buttons, the calibration drive level 0, and Subtract for the leads set to Measured short."
      caption="The Calibrate panel after both standards are captured."
    />
    <ul>
      <li><strong>Open: captured</strong> and <strong>Short: captured</strong> are green. Both standards are stored with the measurement.</li>
      <li><strong>Measure</strong> captures again. <strong>Clear</strong> removes the standard.</li>
      <li>
        <strong>The button under them</strong> reads <em>Replace global calibration</em>. This bench already holds a global
        calibration. Do not press it unless you mean to overwrite that one.
      </li>
      <li>The <strong>Calibration drive level</strong> is 0 dBV. It is a setting of its own and does not follow the Drive level.</li>
    </ul>

    <h3>Example 3: the short is the floor</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: 8 Ω</em>, with both standards captured and <strong>Subtract for the leads</strong> on
      <em>Measured short</em>. Press <strong>Single</strong>. Choose <strong>Logarithmic</strong> under
      <strong>Impedance axis</strong> in the Range panel. Switch <strong>Short cal.</strong> on, then press
      <strong>Autofit</strong>.
    </p>
    <ManualShot
      shot="impedance-short-floor"
      :width="1246"
      :height="810"
      alt="A log impedance axis. A flat black line near 8 ohms, and below it a dotted orange curve at about 0.12 ohms that rises to about 0.15 ohms at the top of the band. A dashed orange phase curve for the short rises to the upper right."
      caption="The 8 Ω fixture on a log axis, with the stored short standard drawn as the floor."
    />
    <ul>
      <li>
        <strong>The chips</strong> read <em>Min |Z| 7.880 Ω</em>, <em>Median 7.881 Ω</em> and <em>Peak |Z| 7.892 Ω</em>. The
        peak is on the last point, so it is tagged <em>edge</em>.
      </li>
      <li>
        <strong>Why not 8.000 Ω?</strong> The simulator's loads have no leads of their own. The 0.12 Ω of the stored
        short is subtracted from a resistor that never had it. The arithmetic is right. The fixture is idealised.
      </li>
      <li>
        <strong>The dotted orange curve</strong> is the stored short, drawn as an impedance. It sits at about 0.12 Ω and
        rises to about 0.15 Ω at the top of the band. This is the floor: the impedance of the leads, under every reading.
      </li>
      <li>
        <strong>The dashed orange curve</strong> on the degrees axis is the short's phase. It is flat at the bottom of the
        band and climbs towards the top. That is the leads' inductance.
      </li>
      <li>
        <strong>How to read it:</strong> the 8 Ω curve is about 65 times above the floor. This fixture measures it well.
        A DUT curve that came down to meet the orange one could not be trusted there.
      </li>
    </ul>

    <h3>Example 4: the reference channel the wrong way round</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: 8 Ω</em>, standards as in Example 3. In the Fixture panel, set
      <strong>Reference channel</strong> to <em>Right (generator side)</em> and press <strong>Single</strong>.
    </p>
    <ManualShot
      shot="impedance-swapped"
      :width="1354"
      :height="855"
      alt="The impedance screen with an amber warning above the chart. A flat black line at 108 ohms, and a dashed phase curve pinned at minus 180 degrees."
      caption="The 8 Ω fixture with the wrong reference channel."
    />
    <ul>
      <li>
        <strong>The amber line</strong> reads <em>The measured node is louder than the generator side over 100% of the
        band</em>. It explains that a series-resistor fixture cannot do that. The reference channel is almost certainly the
        other input, and it says <em>try Left</em>.
      </li>
      <li>The chips read <em>108.1 Ω</em> at all three places. The true value is 8 Ω.</li>
      <li>
        The phase sits at −180°. It jumps to +180° for a few points near 15 Hz. That is the phase wrapping, because a
        negative impedance sits right on the edge.
      </li>
      <li>The coherence stays at 1.0, so it gives no warning. Only the amber line does.</li>
    </ul>
    <p>Put <strong>Reference channel</strong> back to <em>Left (generator side)</em> and run again.</p>

    <h3>Example 5: smoothing blunts a resonance</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: loudspeaker</em>. No calibration. Press <strong>Single</strong> with
      <em>Smoothing</em> at 1/3 (max). Press <strong>Save impedance result</strong> and name it
      <em>1/3 octave smoothing</em>. Set <em>Smoothing</em> to <em>None</em> in the Stimulus panel and press
      <strong>Single</strong> again. In the History tab, press the eye on the saved row. Press <strong>Autofit</strong>.
    </p>
    <ManualShot
      shot="impedance-speaker-smoothing"
      :width="1246"
      :height="810"
      alt="A loudspeaker impedance curve on a linear axis. A solid line peaks at 60 ohms near 45 hertz. A dashed line peaks lower, at about 55 ohms, and is wider. The phase curves above them swing from plus 45 degrees to minus 45 degrees."
      caption="The loudspeaker with no smoothing (solid) and with 1/3 octave smoothing (dashed)."
    />
    <ul>
      <li>
        <strong>The solid line</strong> is the current measurement, with no smoothing. Its chip reads
        <em>Peak |Z| 59.939 Ω</em> at 45.41 Hz. The simulator's driver peaks at 60 Ω at 45 Hz, so this is right to 0.1 %.
      </li>
      <li>
        <strong>The dashed line</strong> is the saved run at 1/3 octave. Its peak reads 55.205 Ω. That is 8 % low. It is
        also wider.
      </li>
      <li>
        Away from the peak the two lines lie on top of each other. The <em>Min |Z|</em> of 6.400 Ω and the
        <em>Median</em> of 6.465 Ω are the same either way.
      </li>
      <li>
        The legend row names the saved result. Its dash is what tells it from the current measurement.
      </li>
    </ul>
    <p>
      The lesson: <strong>smoothing costs accuracy only where the curve is steep.</strong> This is the 8 % the page
      quoted earlier. Measure with <em>None</em> when you want Thiele-Small figures.
    </p>

    <h3>Example 6: Thiele-Small figures from the Readings tab</h3>
    <p>
      Continue from Example 5. Open the <strong>Readings</strong> tab and set <strong>Device under test</strong> to
      <em>Loudspeaker</em>. The tab opens on the current measurement (the unsmoothed one).
    </p>
    <ManualShot
      shot="impedance-speaker-readings"
      :width="1354"
      :height="892"
      alt="The Readings tab. A card for the current measurement shows a sparkline with its peak at 45.41 hertz, the minimum, median and peak, and the equivalent circuit at 1 kilohertz. Under it a Loudspeaker model section lists fs, Zmax, Re, Qms, Qes and Qts, and an Added mass section follows."
      caption="The Readings tab for the unsmoothed loudspeaker run."
    />
    <ul>
      <li>
        <strong>Over the sweep:</strong> the sparkline has its red peak dot at 45.41 Hz. Its blue minimum dot sits at the top of
        the band. The figures are <em>Minimum |Z| 6.400 Ω</em> at 18.66 kHz and <em>Median |Z| 6.465 Ω</em>. The third is
        <em>Peak |Z| 59.939 Ω</em> at 45.41 Hz.
      </li>
      <li>
        <strong>At 1 kHz</strong> (the <em>1 kHz</em> chip is lit): |Z| is 6.489 Ω and the phase is −8.5°. Series R is 6.417 Ω
        and series X is −964.6 mΩ. The drawing says 6.417 Ω in series with 164.908 µF, <em>capacitive</em>. The coherence badge reads 1.000.
      </li>
      <li>
        <strong>The Loudspeaker model</strong> reads <em>fs 45.00 Hz</em>, <em>Zmax 60.000 Ω</em> and <em>Re 6.400 Ω</em>.
        It also reads <em>Qms 2.50</em>, <em>Qes 0.30</em> and <em>Qts 0.27</em>. The bar shows <em>f1 – f2</em> as 25.19 Hz to
        80.33 Hz, with the amber tick at fs.
      </li>
      <li>
        These figures are the simulator's own. It has a 45 Hz resonance, a 60 Ω peak, a Q of 2.5 and 6.4 Ω of coil resistance.
        The fit returns them to the digits shown. A fit on the 1/3 octave run gives fs 45.47 Hz instead. The Added mass section shows that beside the run's name.
      </li>
      <li>
        <strong>The amber strip</strong> says that Mms, Cms, Vas and Bl need a second run with a mass on the cone. It also
        warns that smoothing blunts Zmax.
      </li>
      <li>
        <strong>The Added mass section</strong> lists the two runs it picked. It asks for the mass in grams.
      </li>
    </ul>

    <h3>Example 7: the loudspeaker as a circle</h3>
    <p>Continue from Example 5. Press <strong>Complex plane</strong> in the toolbar, then <strong>Autofit</strong>.</p>
    <ManualShot
      shot="impedance-plane-speaker"
      :width="1246"
      :height="834"
      alt="The complex plane. A near-circular solid locus runs from the left edge at 6.4 ohms resistance up over reactance plus 27 ohms, back to the axis at 60 ohms and down below the axis. A smaller dashed locus lies inside it."
      caption="The loudspeaker on the complex plane. The solid circle is the unsmoothed run."
    />
    <ul>
      <li>
        <strong>The circle</strong> starts at R = 6.4 Ω on the horizontal axis. That is the coil resistance Re at the lowest
        and highest frequencies. It reaches R = 60 Ω on the axis. That is the resonance peak, where the reactance is zero.
      </li>
      <li>
        <strong>The diameter</strong> is the motional resistance, 60 − 6.4 = 53.6 Ω. The top of the circle, at about
        +27 Ω of reactance, is the inductive side of the resonance. The bottom is the capacitive side.
      </li>
      <li>
        <strong>The dashed curve</strong> is the 1/3 octave run. Its circle is smaller and slightly squashed. Its right-hand
        end falls short of 60 Ω. That is the same blunting as in Example 5.
      </li>
      <li>
        <strong>The plot</strong> uses equal aspect. One ohm is the same length across and up. That is why it is a circle.
      </li>
    </ul>

    <h3>Example 8: a coil is a straight line</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: 6 Ω + 1 mH</em>. Set <em>Smoothing</em> to 1/12 and press <strong>Single</strong>.
      In the Readings tab, set <strong>Device under test</strong> to <em>Inductor</em>. In the Range panel, set the
      frequency <strong>To</strong> box to 3000. Press <strong>Complex plane</strong>.
    </p>
    <ManualShot
      shot="impedance-plane-coil"
      :width="1246"
      :height="834"
      alt="The complex plane for a coil. A single vertical line stands at a resistance of 6 ohms and rises from the horizontal axis to a reactance of about 19 ohms."
      caption="A 6 Ω resistor in series with 1 mH, on the complex plane up to 3 kHz."
    />
    <ul>
      <li>
        <strong>The line</strong> is vertical, at R = 6 Ω. A coil in series with a resistor adds reactance and leaves the
        resistance alone. So the locus climbs straight up.
      </li>
      <li>
        <strong>The top of the line</strong> is at about 19 Ω of reactance, which is the coil's reactance at 3 kHz.
      </li>
      <li>
        <strong>The Readings tab at 1 kHz</strong> says <em>6.000 Ω in series with 1.002 mH</em>. It calls it inductive. |Z| is
        8.700 Ω at +46.4°. Series R is 6.000 Ω and series X is 6.300 Ω.
      </li>
      <li>
        <strong>The Inductor model</strong> reads <em>L 1.007 mH</em>, <em>DCR 6.000 Ω</em> and <em>Q 1.887</em>. It was
        fitted over 953.6 Hz to 22.7 kHz. <em>SRF</em> reads <em>none in band</em>, and a strip says there is no
        self-resonance below 22.7 kHz.
      </li>
      <li>
        <strong>The chips</strong> read <em>Min |Z| 6.000 Ω</em> at 4.39 Hz and <em>Median 9.531 Ω</em>. They read
        <em>Peak |Z| 973.2 Ω</em> at 22.8 kHz. Both end points are tagged <em>edge</em>. That is correct for a curve that
        only rises.
      </li>
    </ul>

    <h3>Example 9: a capacitor and its limits</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: 47 µF</em>, which is 47 µF with 0.3 Ω of ESR. Smoothing 1/12. Press
      <strong>Single</strong>. Choose <strong>Logarithmic</strong> under <strong>Impedance axis</strong> in the Range
      panel, then press <strong>Autofit</strong>. In the Readings tab, set <strong>Device under test</strong> to
      <em>Capacitor</em>.
    </p>
    <ManualShot
      shot="impedance-capacitor"
      :width="1246"
      :height="834"
      alt="A log impedance axis. The black line falls steadily from about 770 ohms at 4 hertz to about 0.3 ohms near 20 kilohertz, where it flattens. The dashed phase curve sits at minus 90 degrees at the bottom of the band and rises to about minus 5 degrees at the top."
      caption="The 47 µF fixture on a log axis."
    />
    <ul>
      <li>
        <strong>The black line</strong> falls by a factor of ten for each decade of frequency. That is the signature of a
        capacitor: |Z| = 1/(2πfC).
      </li>
      <li>
        <strong>The line flattens</strong> at the top. It stops falling at 300.9 mΩ, which is the 0.3 Ω of ESR. The phase
        climbs from −90° towards 0° there, because the resistance takes over from the reactance.
      </li>
      <li>
        <strong>The chips</strong> read <em>Min |Z| 300.9 mΩ</em> at 22.7 kHz and <em>Median 2.890 Ω</em>. They read
        <em>Peak |Z| 770.6 Ω</em> at 4.39 Hz.
      </li>
    </ul>
    <ManualShot
      shot="impedance-capacitor-readings"
      :width="1246"
      :height="618"
      alt="The Readings tab for the capacitor. The equivalent circuit at 1 kilohertz is 300 milliohms in series with 47.089 microfarads. The Capacitor model shows C 47.090 microfarads, ESR and ESL as dashes, SRF none in band, and D 0.094. An amber strip says the sweep never reaches self-resonance."
      caption="The Readings tab for the capacitor."
    />
    <ul>
      <li>
        <strong>At 1 kHz</strong> the card says <em>300.0 mΩ in series with 47.089 µF</em>. It calls it capacitive. |Z| is
        3.392 Ω at −84.9°.
      </li>
      <li>
        <strong>The Capacitor model</strong> reads <em>C 47.090 µF</em>, fitted over 4.39 Hz to 9.72 kHz. The true value is
        47 µF. <em>D</em> reads 0.094.
      </li>
      <li>
        <strong>ESR, SRF and ESL are dashes.</strong> The amber strip says why: the sweep never reaches self-resonance. This
        capacitor has no inductance, so it never resonates. A real one would, and the sweep would have to reach it.
      </li>
      <li>
        <strong>The lesson:</strong> the card's 300.0 mΩ at 1 kHz is a series resistance read off the curve. It is not the
        part's ESR. The Capacitor model leaves ESR blank until it can read it where the reactances cancel.
      </li>
    </ul>

    <h3>Example 10: the loudspeaker by stepped sine</h3>
    <p>
      <strong>DUT:</strong> <em>Fixture: loudspeaker</em>. In the Stimulus panel, set <strong>Stimulus</strong> to
      <em>Stepped sine</em>. Set <strong>Sweep from (Hz)</strong> to 10, <strong>To (Hz)</strong> to 1000 and
      <strong>Steps per octave</strong> to 8. <em>Drive level</em>, <em>Averages</em> and <em>Adaptive resolution</em> stay
      at their stepped defaults: −20 dBV, 2 and on. The panel estimated 1 minute 51 seconds. Press
      <strong>Run sweep</strong>. The run took 94 seconds and measured 48 points.
    </p>
    <ManualShot
      shot="impedance-speaker-stepped"
      :width="1246"
      :height="834"
      alt="The loudspeaker impedance by stepped sine, from 10 hertz to 1 kilohertz. A black line made of straight segments between 48 points peaks at about 58 ohms near 42 hertz. A dashed phase curve crosses zero near the peak."
      caption="The loudspeaker measured one tone at a time."
    />
    <ul>
      <li>
        <strong>The line</strong> is drawn straight from point to point. Every point is a measurement, so nothing is
        smoothed. The curve has corners where the grid is coarse.
      </li>
      <li>
        <strong>The chips</strong> read <em>Peak |Z| 57.680 Ω</em> at 42.48 Hz. That is the highest of 8 points an octave.
        It sits on the grid, so it is below the true peak. <em>Min |Z|</em> reads 6.490 Ω at 996.1 Hz, the last
        point, tagged <em>edge</em>.
      </li>
      <li>
        <strong>The Loudspeaker model</strong> reads between the points. It gives <em>fs 45.00 Hz</em> and
        <em>Zmax 60.002 Ω</em>. It also gives <em>Qms 2.50</em>, <em>Qes 0.30</em> and <em>Qts 0.27</em>. The figure
        <em>f1 – f2</em> reads 25.27 Hz to 80.02 Hz. The true values are 45 Hz and 60 Ω.
      </li>
      <li>
        <strong>Re reads 6.490 Ω</strong> and not 6.400 Ω. The sweep stops at 1 kHz, and the curve is still falling there.
        Sweep higher to read Re properly.
      </li>
      <li>
        <strong>How to read it:</strong> the stepped sine agrees with the unsmoothed noise run of Example 6. It takes about
        eight times as long.
      </li>
    </ul>

    <h2>Compare with a simulation</h2>
    <p>
      You can draw a circuit simulation under the measured curve. A modelled driver, crossover or output transformer then
      sits next to the real one. The Readings tab, the resonance figures and the component fit read the imported curve
      like a measured one. The full story, for every measurement, is on the
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Importing a simulation</button> page.
      This section covers what an impedance measurement needs.
    </p>

    <h3>What the simulation must contain</h3>
    <ul>
      <li>
        An <strong>AC analysis</strong> (<code>.ac</code>) of a one-port. The port is driven by one source. Use a sweep like
        <code>.ac dec 100 1 1Meg</code>.
      </li>
      <li>
        The <strong>voltage</strong> at the node the source drives, and the <strong>current through that source</strong>. The
        app divides one by the other.
      </li>
      <li>
        A binary <code>.raw</code> file from LTspice, or a <code>.qraw</code> file from QSpice. A text file ("Values:" in
        the header) is refused. So is a transient (<code>.tran</code>) run, an operating-point file and an FFT export.
      </li>
      <li>
        If your schematic has a <code>.save</code> line, add the source's current to it, for example
        <code>.save V(in) I(V1)</code>. LTspice saves everything otherwise.
      </li>
    </ul>
    <p>
      A simple recipe is a 1 V AC source <code>V1</code> across the part. A 1 A current source works as well. Then the voltage
      reads as ohms.
    </p>

    <h3>How to import it</h3>
    <ol>
      <li>Open the <strong>History</strong> tab of the results drawer.</li>
      <li>Press <strong>Import sim…</strong>. A file browser opens.</li>
      <li>Choose the <code>.raw</code> or <code>.qraw</code> file. The <strong>Import simulated impedance</strong> dialog opens.</li>
      <li>Check the traces, as the table below says.</li>
      <li>Press <strong>Import</strong>.</li>
    </ol>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Sweeps to import</td>
          <td>
            Appears for a <code>.step</code>ped file. Tick the sweeps you want. Each one becomes its own result, named after
            its step.
          </td>
        </tr>
        <tr>
          <td>Voltage across it</td>
          <td>The node the source drives, which is the top of the thing being measured.</td>
        </tr>
        <tr>
          <td>Current through it</td>
          <td>Normally the source's own current, <code>I(V1)</code>.</td>
        </tr>
        <tr>
          <td>Current direction</td>
          <td>
            <em>Automatic</em>, <em>As the simulator stored it</em> or <em>Inverted</em>. A source's current flows into its
            own + terminal, so V/I comes out half a turn round. Automatic flips it when most of the curve has a negative real
            part. No passive part can have that. The dialog says so when it flips.
          </td>
        </tr>
        <tr>
          <td>Name, Notes</td>
          <td>A blank name uses the file name and the two traces.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The dialog warns you when the file has no current trace. Add the source's current to what the simulation saves.
    </p>

    <h3>What the imported curve is</h3>
    <ul>
      <li>
        The curve is stored as it was solved, at every point. Its coherence is 1, because exact arithmetic has no second
        estimate to disagree with.
      </li>
      <li>
        <strong>There is no fixture.</strong> The stored settings carry zeros for the reference resistor and the drive level,
        and no standards. A division of two solved quantities needs none of them.
      </li>
      <li>
        <strong>An AC analysis is a small-signal result.</strong> A driver's impedance rise with excursion is not in it. Neither is a core's
        saturation, or a crossover coil going nonlinear at power.
      </li>
      <li>
        An imported result shows a <strong>sim</strong> chip in History. Nothing is ticked after the import. Press the eye on
        the row to draw it.
      </li>
      <li>
        The row's <strong>⋯</strong> menu has <strong>Re-analyse</strong>. It changes the current direction and nothing else. It
        turns the stored curve over without the file. If you picked the wrong traces, import again.
      </li>
    </ul>

    <h3>Example: a modelled driver over the measured one</h3>
    <p>
      The model is a voice coil and a cone. It has the same figures as the simulator's loudspeaker: 6.4 Ω of coil resistance
      and a 45 Hz resonance peaking at 60 Ω with a Q of 2.5. This is the netlist:
    </p>
    <ul>
      <li><code>V1 in 0 AC 1</code></li>
      <li><code>Re in a 6.4</code></li>
      <li><code>Rm a 0 53.6</code></li>
      <li><code>Lm a 0 75.83m</code></li>
      <li><code>Cm a 0 164.96u</code></li>
      <li><code>.ac dec 100 1 1Meg</code></li>
    </ul>
    <p>
      The example file holds the exact AC solution of this netlist. A simulator computes the same for a linear
      circuit. It has 601 points from 1 Hz to 1 MHz.
    </p>
    <p>
      <strong>DUT:</strong> <em>Fixture: loudspeaker</em>, <em>Smoothing</em> <em>None</em>, no calibration. Press
      <strong>Single</strong>. Open the History tab and press <strong>Import sim…</strong>. In the file browser, type the
      folder in the path box and press Enter. Click the file, then press <strong>Open</strong>.
    </p>
    <ManualShot
      shot="impedance-import-dialog"
      :width="1100"
      :height="690"
      alt="The Import simulated impedance dialog. It shows the file path, Run AC Analysis, 601 points, a sweep from 1 hertz to 1 megahertz, one voltage and one current. The voltage is V(in), the current is I(V1), the direction is Automatic."
      caption="The import dialog, with the traces it picked for itself."
    />
    <ul>
      <li>
        <strong>The grey box</strong> shows what the file holds. <em>Run</em> is <em>AC Analysis</em>, there are
        <em>601</em> points, and the sweep runs <em>1.00 Hz–1.00 MHz</em>. It lists one voltage and one current.
      </li>
      <li>
        <strong>Voltage across it</strong> is <em>V(in)</em> and <strong>Current through it</strong> is <em>I(V1)</em>. The
        dialog picked both, because they are the only candidates.
      </li>
      <li><strong>Current direction</strong> is <em>Automatic</em>. Leave it.</li>
      <li>
        The <strong>Name</strong> box is empty. The grey text in it is only a hint. An empty name gives
        <em>Modelled driver - V(in)/I(V1)</em>.
      </li>
      <li><strong>What this can and cannot tell you</strong> opens the limits listed above.</li>
    </ul>
    <p>
      Press <strong>Import</strong>. Press the eye on the new History row, then <strong>Autofit</strong>.
    </p>
    <ManualShot
      shot="impedance-import-overlay"
      :width="1246"
      :height="810"
      alt="The measured loudspeaker curve and the imported model curve drawn on top of each other on a log frequency axis from 1 hertz to 1 megahertz. Both peak at 60 ohms near 45 hertz."
      caption="The measured loudspeaker and the imported model, on one chart."
    />
    <ul>
      <li>
        <strong>The two curves lie on each other.</strong> The measured one runs from 4 Hz to 23 kHz. The model runs from 1 Hz
        to 1 MHz, so Autofit widens the window to hold it.
      </li>
      <li>
        <strong>The Readings tab</strong> reads <em>fs 45.00 Hz</em> for both the measurement and the imported row. It
        fits the model exactly as it fits a measured curve.
      </li>
      <li>
        <strong>How to read it:</strong> where the two lines part, the real driver differs from your model. Here nothing
        parts, because the model was built to match.
      </li>
    </ul>


    <h2>Drive level</h2>
    <p>
      The generator level is given directly. There is no "output voltage" mode, because a one-port has no output to aim a
      level at. Keep it gentle for a driver. A voice coil heats up, and a hot one has a higher resistance.
    </p>
    <p>
      <strong>Each stimulus remembers its own level</strong>, alongside its own <em>Averages</em> and
      <em>Smoothing</em>. Turn the stimulus dropdown and the <em>Drive level</em> box shows what that stimulus was last set
      to. New measurements start at <strong>6 dBV</strong> for the chirp and for pink noise. They start at
      <strong>−20 dBV</strong> for the stepped sine. That gap is measured, not a preference. A stepped sine puts all its
      energy on one bin at a time. So it reads cleanly about 30 dB quieter than a broadband stimulus. Take a sub-ohm
      fixture over a 100 &Omega; reference. The worst percent of in-band coherence read <strong>0.95 at −20 dBV</strong>
      stepped. A chirp read 0.02 at −30, 0.56 at −10, 0.94 at 0 and 0.98 at 6 dBV. Pink noise was within a few hundredths of
      the chirp at every level.
    </p>
    <p>Two limits are worth knowing, in both directions.</p>
    <ul>
      <li>
        <strong>Too little drive</strong> costs coherence and adds scatter. It used to read <strong>high</strong> as well.
        The same fixture measured 1.07 &Omega; at −30 dBV against a settled 1.02 from −20 dBV upward.
        <strong>That part was this app's own arithmetic, not the fixture.</strong> The broadband curve was averaged over the
        smoothing band as a <em>magnitude</em>, after the divider had been inverted. A magnitude keeps the distance that
        noise moved a bin in any direction. So every bin was pushed up, and averaging more of them could not take it back
        out. It is averaged as a vector now, with the magnitude taken last. Take the simulator's shorted-leads fixture
        (0.12 &Omega; + 0.6 µH on 100 &Omega;, its noise and hum on). The vector average takes the band median at −30 dBV
        from <strong>+2.1 % to −0.1 %</strong>. It takes the share of columns reading high from 73 % to 53 %. A share of
        50 % would be no bias at all. Drive it properly even so. What is left at low drive is real scatter, and the coherence figures above are
        unchanged.
      </li>
      <li>
        <strong>Too much drive.</strong> Pink noise cannot be driven quite as hard as a chirp. Its crest factor is 8.5 dB
        against the chirp's 3 dB. So it clips the generator about 5 dB lower. That is above roughly
        <strong>12.5 dBV</strong> at the default span. A chirp is clean all the way to the 18 dBV maximum. (It was 8.5 dBV
        until the phases were optimised.) A clipped stimulus leaves no mark on the measurement. Driven into the rail, the
        <em>coherence still reads 0.996</em>. Only the status bar's <strong>generator clipped</strong> badge says anything
        is wrong. The 6 dBV default sits 6 dB clear of it.
      </li>
    </ul>
    <p>
      A loudspeaker is the case for turning all of this down. Use the stepped sine, and remember that Thiele-Small
      parameters are small-signal figures.
    </p>

    <h2>Against the simulator</h2>
    <p>
      The simulator offers six impedance fixtures, all through a <strong>100 Ω</strong> reference. They are in the
      <em>Impedance fixtures</em> group of the status bar's DUT list, named <em>Fixture: 8 Ω</em>,
      <em>Fixture: 6 Ω + 1 mH</em>, <em>Fixture: 47 µF</em>, <em>Fixture: loudspeaker</em>, <em>Fixture: short (leads)</em>
      and <em>Fixture: open</em>.
    </p>
    <ul>
      <li>A flat 8 Ω resistor.</li>
      <li>A 6 Ω + 1 mH series pair.</li>
      <li>A 47 µF capacitor with 0.3 Ω of ESR.</li>
      <li>A loudspeaker with a 45 Hz resonance peaking at 60 Ω.</li>
      <li>
        Two calibration standards. The <strong>short</strong> is 0.12 Ω and 0.6 µH, which is what a real lead set measured
        on the bench. The <strong>open</strong> is 100 pF of stray capacitance.
      </li>
    </ul>
    <p>
      Enter <strong>100</strong> as the reference resistor. A different value scales every reading by the ratio.
    </p>
    <p>
      You can walk through the full calibration flow. Select <em>Fixture: open</em> and run the open calibration. Select
      <em>Fixture: short</em> and run the short calibration. Then pick a load and measure with
      <strong>Subtract for the leads</strong> set to <em>Measured short</em>. The simulator's loads have no leads of their
      own. So a short calibration applied to the 8 Ω fixture subtracts leads that are not there. It reads 7.88 Ω. The
      arithmetic is right. The fixture is idealised. A straight wire also works as the open standard. The explicit open
      exists because a straight wire's ratio is exactly one. Inverting exactly one divides by zero on a noise-free
      measurement.
    </p>
    <p>
      The fixtures are wired the way a bench fixture is. The <strong>left</strong> input taps the generator side of the
      reference resistor. The <strong>right</strong> input taps the junction with the load. So the default reference
      channel, <strong>Left</strong>, is correct for them. The simulator's <em>DUT</em> models sit on the left input
      instead, with the generator on the right as the reference. That is the wiring the response and impulse screens
      assume.
    </p>
    <p>
      The 8 Ω resistor is the one number on this screen that you can check against arithmetic. A flat load has the same
      impedance at every frequency and no reactance at all. So a correct run reads <strong>8.000 Ω at 0.00°</strong> from
      end to end. That tests the stimulus, the two-channel ratio, the open calibration and the divider inversion. Either
      stimulus should give it.
    </p>
    <p>
      <strong>The bench may hold a global calibration.</strong> If it does, a new measurement starts with
      <strong>Use the global calibration</strong> ticked. The 8 Ω fixture then reads a little off 8 Ω. Untick it to
      reproduce the examples. The examples were taken with it unticked and <strong>Subtract for the leads</strong> set
      to <em>Nothing</em>.
    </p>

    <h2>An amplifier's output impedance</h2>
    <p>
      This screen measures impedance through a series reference resistor. That covers passive loads and an amplifier's
      <em>input</em> impedance. It can also back-drive an amplifier's <em>output</em> from the generator. Use a 100 Ω
      reference resistor, with the amplifier on and its input shorted. That is the tutorial's manual method. The
      measurement built for that job is
      <button type="button" class="manual-link" @click="showPage('output-impedance')">Output impedance and damping factor</button>.
      It has the damping factor and the load-step method the QA40x automates.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run a measurement. Where a
      convention is the app's own, the text says so.
    </p>

    <h3>1. The divider</h3>
    <p>
      The generator drives a reference resistor <ManualMath tex="R" /> in series with the DUT. One input reads the
      generator side, <ManualMath tex="V_{\mathrm{ref}}" />. The other reads the junction,
      <ManualMath tex="V_{\mathrm{dut}}" />. With <ManualMath tex="H=V_{\mathrm{dut}}/V_{\mathrm{ref}}" />, the junction is
      a voltage divider:
    </p>
    <ManualMath display tex="H=\frac{Z}{R+Z}\quad\Longrightarrow\quad Z=\frac{R\,H}{1-H}" />
    <p>
      <ManualMath tex="H" /> is complex, so <ManualMath tex="Z" /> is too. The magnitude and phase of
      <ManualMath tex="Z" /> are what the chart draws. In the code, a divider ratio within
      <ManualMath tex="10^{-12}" /> of 1 counts as an open circuit and returns 1 GΩ. Every impedance is clamped to
      1 GΩ, so no infinity reaches an axis or a stored array. The stored trace holds magnitudes in dB relative to 1 Ω:
      <ManualMath tex="L=20\log_{10}|Z|" />.
    </p>

    <h3>2. The estimate of H</h3>
    <p>
      Both channels come from the <em>same</em> capture. The reference spectrum <ManualMath tex="X_k" /> and the DUT
      spectrum <ManualMath tex="Y_k" /> are transformed together. The estimate over <ManualMath tex="n" /> records is the H1
      estimator with a small regulariser <ManualMath tex="\lambda" />:
    </p>
    <ManualMath display tex="H_k=\frac{\sum_{r} Y_k^{(r)}\,X_k^{(r)*}}{\sum_{r}\left|X_k^{(r)}\right|^{2}+\lambda},\qquad \lambda=\varepsilon\cdot\max_k S_{xx}" />
    <p>
      The constant <ManualMath tex="\varepsilon" /> is <ManualMath tex="10^{-6}" /> for a chirp and
      <ManualMath tex="10^{-9}" /> for noise. A chirp has whole decades with no energy and needs the larger value to bound
      them. Noise reaches every bin, and the larger value would only bias the quiet top of the band low.
    </p>
    <p>
      The stimulus is periodic over one analysis record. The record starts at an arbitrary point in it, so each channel
      carries the same arbitrary rotation. That rotation is common to both channels and cancels in
      <ManualMath tex="Y/X" />. For this reason the estimator runs with latency removal off. Half a sample of removed latency
      is 75° of invented phase on a 20 kHz bin of a 48 kHz record. The coherence is
    </p>
    <ManualMath display tex="\gamma^{2}_k=\frac{\left|S_{xy}\right|^{2}}{S_{xx}\,S_{yy}}\in[0,1]" />
    <p>
      With one record this expression is an identity and equals 1. The app reports it as 1 and says nothing more. A stepped
      sine uses the same arithmetic at the single bin of the tone, in an accumulator
      <ManualMath tex="H=S_{xy}/S_{xx}" />. The record sizes are the app's own choices: a chirp's period and a pink-noise
      sequence's period both equal the FFT size.
    </p>
    <p>
      The analysed band is where the stimulus put energy. A chirp starts at 1.25 times its start frequency, with a floor of
      4 Hz, and ends at 0.95 of Nyquist. The chirp itself plays up to 0.98 of Nyquist. Noise starts three bins up, with the same 4 Hz floor. A stepped
      sine covers its own sweep band. The app does not smooth, search or draw outside this band. A bin outside it would be a
      noise ratio over nothing, and <ManualMath tex="R\,H/(1-H)" /> of a noise ratio that wanders near 1 is clamped at
      1 GΩ.
    </p>

    <h3>3. The calibration chain</h3>
    <p>
      The two input channels are not identical. Write their gain and phase mismatch as a complex factor
      <ManualMath tex="a" />. The analyzer input has an impedance <ManualMath tex="Z_{\mathrm{in}}" /> to ground, which sits
      in parallel with the DUT. The open standard reads
    </p>
    <ManualMath display tex="H_{\mathrm{open}}=a\,\frac{Z_{\mathrm{in}}}{R+Z_{\mathrm{in}}}\quad\Longrightarrow\quad a=H_{\mathrm{open}}\,\frac{R+Z_{\mathrm{in}}}{Z_{\mathrm{in}}}" />
    <p>
      With <ManualMath tex="Z_{\mathrm{in}}" /> blank (infinite) this is just <ManualMath tex="a=H_{\mathrm{open}}" />. With no
      open captured, <ManualMath tex="a=1" />. For any measured ratio <ManualMath tex="H" />, the app computes a
      <em>branch</em> impedance in three steps:
    </p>
    <ManualMath display tex="h=\frac{H}{a},\qquad Z_p=\frac{R\,h}{1-h},\qquad B(H)=\left(\frac{1}{Z_p}-\frac{1}{Z_{\mathrm{in}}}\right)^{-1}" />
    <p>
      The last step takes the analyzer's own input back out by admittance. It is skipped when
      <ManualMath tex="Z_{\mathrm{in}}" /> is blank. The leads sit in series with the DUT, so they are subtracted. With a
      measured short, the same chain is run over the short's own ratio:
    </p>
    <ManualMath display tex="Z_{\mathrm{dut}}=B(H)-B(H_{\mathrm{short}})\qquad\text{or}\qquad Z_{\mathrm{dut}}=B(H)-\left(R_c+j\,2\pi f\,L_c\right)" />
    <p>
      The second form is the <em>Fixed value</em> choice. <ManualMath tex="R_c" /> is its Resistance and
      <ManualMath tex="L_c" /> is its Inductance. Running the same chain over the short is preferred to a typed-in value,
      because it is the same path measured the same way. It includes the connectors.
    </p>
    <p>
      A stored standard is the measured complex ratio. A chirp or noise capture is reduced to 256 log-spaced points between
      the analysis band's ends. A stepped capture is stored exactly as measured. The app resamples a standard onto the
      measurement's grid by linear interpolation in log frequency, in real and imaginary parts. Outside the captured band it
      holds the nearest end value. It never extrapolates. One interpolation path serves both grids, so a chirp-captured
      standard corrects a stepped run unchanged.
    </p>
    <p>
      A standard identifies itself. The median of <ManualMath tex="|H|" /> over the stored curve is near 1 for an open and
      near 0 for a short, about 60 dB down for ordinary leads on 100 Ω. The app's threshold is
      <ManualMath tex="|H|\ge 0.5" /> for an open. That is the test behind the "standard in the wrong state" warnings.
    </p>

    <h3>4. Smoothing as a vector mean</h3>
    <p>
      A broadband curve has one value per bin. The Smoothing setting averages it over a band
      <ManualMath tex="1/N" /> octave wide. The app averages the <em>complex</em> <ManualMath tex="Z" /> as a vector, and
      takes the magnitude last:
    </p>
    <ManualMath display tex="\bar Z_k=\frac{1}{M}\sum_{j\in\text{band}(k)}\left(\operatorname{Re}Z_j+j\,\operatorname{Im}Z_j\right),\qquad |Z|=\left|\bar Z_k\right|" />
    <p>
      This is an arithmetic mean of the real and imaginary parts, where most other smoothers in the app take an RMS. The
      reason is a bias. <ManualMath tex="|Z|" /> is a magnitude. Noise that moves a bin in any direction can only push it up,
      because <ManualMath tex="\mathbb E\,|Z+n|\ge|Z|" />. An RMS over a band of values that are already rectified keeps the
      whole bias. Averaging more bins cannot undo a rectification. Averaging the complex value first removes the noise while it
      is still additive and has zero mean.
    </p>
    <p>
      Measured on the simulator's shorted-leads fixture (0.12 Ω and 0.6 µH on 100 Ω, so
      <ManualMath tex="|H|\approx0.0012" />, noise and hum on) at −30 dBV, 1/12 octave and eight records: the band median
      went from 0.1340 Ω to 0.1311 Ω against a true 0.1313 Ω. The share of columns reading high fell from 72.6 % to
      53.5 %. Widening the band to 1/3 octave moved the mean error only to +0.48 %. That says it is a bias, not scatter. The
      8 Ω fixture is unmoved, because it has 36 dB more signal per bin.
    </p>
    <p>
      The smoothing happens <em>after</em> the solve. The solve subtracts the short standard as a complex value, so
      averaging afterwards averages the standard's own noise too. <ManualMath tex="Z=R\,H/(1-H)" /> is also nearly linear
      for a DUT well below the reference resistor, so the two orders agree there.
    </p>
    <p>
      The price of a vector mean is peak height. Averaging phasors loses amplitude wherever the phase rotates, and on an
      impedance that is a resonance. At 1/3 octave a single resonance reads −8.14 % with the vector mean. An RMS reads
      −4.61 %. On a dip the RMS is worse, and on a flat curve they are identical. The RMS's advantage on a peak is two errors
      partly cancelling, not a better estimator. So do not read Thiele-Small parameters off a 1/3-octave broadband run.
    </p>
    <p>
      The smoothing band may not reach past the analysed band. A 1/3-octave window centred on the top analysed bin reaches
      12 % past it. The app clamps every window to the analysed band. Without the clamp, the last columns read 4.37 Ω against
      a true 1.06 Ω on a 1 Ω fixture at 1/3 octave. The same fixture read 1.07 Ω at 1/48 octave and 1.14 Ω with no smoothing.
    </p>

    <h3>5. The stimuli</h3>
    <p>
      <strong>Chirp.</strong> An exponential sweep whose period equals the FFT size, so every record holds exactly one
      whole sweep. The record is analysed with a rectangular window, which transforms a whole period exactly. For an
      exponential sweep from <ManualMath tex="f_1" /> to <ManualMath tex="f_2" /> over a period <ManualMath tex="T" />, the
      <ManualMath tex="k" />th harmonic of a distorting DUT returns as an impulse ahead of the linear one by
    </p>
    <ManualMath display tex="\Delta t_k=\frac{T\,\ln k}{\ln\left(f_2/f_1\right)}" />
    <p>
      At the page's defaults, <ManualMath tex="T=0.68\,\mathrm{s}" /> and <ManualMath tex="f_2/f_1\approx 2350" />. That
      gives about 61 ms for <ManualMath tex="k=2" /> and about 97 ms for <ManualMath tex="k=3" />. Those are the "60 ms" and
      "100 ms" quoted in the Advanced panel text. The gate keeps a window around the main impulse that reaches back half way
      to the second-harmonic packet, and sets the rest to zero.
    </p>
    <p>
      <strong>Pink noise.</strong> A random-phase multisine with one component per analysis bin. The sequence is a pure
      function of the frame index, and its period equals the record. Below the cut-off <ManualMath tex="f_c" /> every
      component has the same amplitude. Above it, the amplitude follows
    </p>
    <ManualMath display tex="|X_k|\propto\sqrt{f_c/f_k}\qquad(f_k\gt f_c)" />
    <p>
      which is −3.01 dB per octave. The phases are optimised by iterative clipping, with the spectrum restored after each
      pass. What comes out has exactly the spectrum that went in. The crest factor settles at 8.50 dB at every period, rate
      and shape, where random phases gave 11.4 to 14.5 dB. The stimulus is DC-blocked at 2 Hz. A 1/f filter integrates, and
      the DC bin of an unblocked stimulus towers about 41 dB over the 10 kHz bin of the same record. That biases the whole top
      of the band low through the regulariser: 0.20 dB low at 10 kHz unblocked against 0.11 dB blocked at a 24 kHz span, and 0.002 dB blocked with the noise
      regulariser.
    </p>
    <p>
      <strong>Stepped sine.</strong> One coherent tone per point, snapped to a bin of its own record, analysed with a Hann
      window. Each point's average is taken in the complex domain. The pipeline's own averager works on magnitudes and would
      throw away the phase that this measurement is about. Every average sits behind its own flush, so the coherence is a
      real figure.
    </p>

    <h3>6. Reading a component off the curve</h3>
    <p>
      At one frequency <ManualMath tex="f" /> the equivalent circuit is the series pair
    </p>
    <ManualMath display tex="R=|Z|\cos\varphi,\qquad X=|Z|\sin\varphi,\qquad L=\frac{X}{2\pi f}\ (X\gt0),\qquad C=\frac{-1}{2\pi f\,X}\ (X\lt0)" />
    <p>
      The same functions feed the toolbar chips, the Readings tab, the Readouts tab and the report.
    </p>
    <p>
      <strong>Loudspeaker.</strong> The app takes the largest interior peak of <ManualMath tex="|Z|" /> and refines it. It
      fits a parabola through the top three points, in <ManualMath tex="y=-1/|Z|^2" /> against <ManualMath tex="\ln f" />, and
      takes the vertex. That gives <ManualMath tex="f_s" /> and <ManualMath tex="Z_{\max}" />. The coil resistance
      <ManualMath tex="R_e" /> is the lowest <ManualMath tex="|Z|" /> above the peak. A resonance counts only when
      <ManualMath tex="r_0=Z_{\max}/R_e\ge1.5" /> and there are at least three samples above the peak. The two frequencies
      <ManualMath tex="f_1" /> and <ManualMath tex="f_2" /> are where the curve crosses
      <ManualMath tex="\sqrt{R_e Z_{\max}}" />, interpolated in log frequency. Then
    </p>
    <ManualMath display tex="Q_{ms}=\frac{f_s\sqrt{r_0}}{f_2-f_1},\qquad Q_{es}=\frac{Q_{ms}}{r_0-1},\qquad Q_{ts}=\frac{Q_{ms}Q_{es}}{Q_{ms}+Q_{es}}" />
    <p>
      The app refuses to compute the Qs when a skirt is missing. A curve with a rival peak gets no block. The rival must be a
      local maximum below 300 Hz, within 6 dB of the chosen peak, and separated from it by a minimum at least 3 dB below the
      lower of the two. On the Jamo 504 curve there are 81 interior maxima, and six are within 6 dB. The real pair clears
      the dip gate by 5.74 dB. The five noise maxima manage 0.04 to 1.73 dB.
    </p>
    <p>
      <strong>Added mass.</strong> With <ManualMath tex="k=f_s/f_s'" /> and an added mass <ManualMath tex="m" />:
    </p>
    <ManualMath display tex="M_{ms}=\frac{m}{k^{2}-1},\quad C_{ms}=\frac{1}{(2\pi f_s)^{2}M_{ms}},\quad V_{as}=\rho c^{2}S_d^{2}C_{ms},\quad Bl=\sqrt{\frac{2\pi f_s M_{ms} R_e}{Q_{es}}}" />
    <p>
      An error <ManualMath tex="\delta f_s" /> in either frequency reaches <ManualMath tex="M_{ms}" /> multiplied by
    </p>
    <ManualMath display tex="\frac{2k^{2}}{k^{2}-1}" />
    <p>
      The constants are <ManualMath tex="\rho=1.204\ \mathrm{kg/m^3}" /> and <ManualMath tex="c=343.2\ \mathrm{m/s}" />. The
      app shows no figures for a drop under 5 %, and warns under 15 %.
    </p>
    <p>
      <strong>Capacitor and inductor.</strong> A sample is "clearly reactive" when its phase is beyond 45°. The value of
      <ManualMath tex="C" /> or <ManualMath tex="L" /> is the <em>median</em> of the per-sample values over that band, below
      self-resonance. A median is not dragged by one bad sample at the edge of a band. The self-resonance is where the phase
      crosses zero, interpolated in log frequency. The curve must reach 20° on both sides before a crossing is believed. ESR
      is <ManualMath tex="|Z|" /> at the capacitor's SRF. The ESL is fitted above the SRF with the capacitive term taken back
      out, using the fitted <ManualMath tex="C" />:
    </p>
    <ManualMath display tex="L_{\mathrm{ESL}}=\frac{X+\dfrac{1}{2\pi f\,C}}{2\pi f}" />
    <p>
      The dissipation factor is the median of <ManualMath tex="R/|X|" /> in the capacitive band. The app marks it uncertain
      when it falls below <ManualMath tex="\tan 0.1^\circ" />, which is about the best phase a two-channel fixture holds. The
      inductor's DCR is the real part <ManualMath tex="|Z|\cos\varphi" /> at the lowest <ManualMath tex="|Z|" />, and is
      trusted only when the phase there is within 45° of zero. Its Q is the median of <ManualMath tex="|X|/R" /> over the
      inductance band.
    </p>

    <h3>7. Importing a simulation</h3>
    <p>
      An imported AC sweep is not measured. It is divided. For a source voltage trace <ManualMath tex="V(f)" /> and the
      current trace <ManualMath tex="I(f)" /> of the source that drives it, the app stores
    </p>
    <ManualMath display tex="Z(f)=\frac{V(f)}{I(f)}" />
    <p>
      The current of a voltage source flows into its own + terminal, so for a load the quotient comes out negated. The
      Automatic direction negates the current when more than half of the points have a negative real part, which no passive
      one-port can have. Zero current gives 0 Ω and never infinity. The stored curve has coherence 1, because exact
      arithmetic has no second estimate to disagree with. It carries no reference resistor, no standards and no drive
      level.
    </p>

    <h3>8. The analyzer's own input, in numbers</h3>
    <p>
      An open fixture still has <ManualMath tex="Z_{\mathrm{in}}" /> across it, so for a 100 Ω reference against a 100 kΩ
      input the open reads
      <ManualMath tex="Z_{\mathrm{in}}/(R+Z_{\mathrm{in}})" /> times the mismatch. That is 0.009 dB. For a 100 kΩ reference
      the same factor is one half, 6 dB. The relative error of ignoring the input on a DUT of impedance
      <ManualMath tex="Z" /> is about <ManualMath tex="Z/Z_{\mathrm{in}}" />, as the table in the Advanced panel section
      shows.
    </p>
  </div>
</template>
