<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// One run, from pressing Run to the verdict. The setup steps happen once, while the pot sits at full
// volume. The loop is one record per turn, until you press Stop.
const runFlow = `flowchart TD
  A["Press Run, pot at full volume"] --> B["Find the input range and hold it"]
  B --> C["Measure the floor, generator off"]
  C --> D["Take the reference: 0 dB on each channel"]
  D --> E["Read one record: both channels at the tone"]
  E --> F{"Do both channels clear the floor margin?"}
  F -->|Yes| G["Put the reading in its bin on the curve"]
  F -->|No| H["Count it, keep it off the curve"]
  G --> I{"Did you press Stop?"}
  H --> I
  I -->|No| E
  I -->|Yes| J["Judge the curve: Pass, Fail or Not reached"]`

// What one record turns into: two levels, then the two numbers that are plotted.
const readFlow = `flowchart TD
  A["Left level and right level at the tone"] --> B["Subtract each channel's reference"]
  B --> C["Left and right attenuation"]
  C --> D["Position x = mean of the two"]
  C --> E["Error e = left minus right"]
  D --> F["Bin by x"]
  E --> F
  F --> G["Curve = mean error of each bin"]`
</script>

<template>
  <div>
    <h1>Potentiometer tracking</h1>

    <p>
      A stereo volume control has two tracks, one for each channel. They are called
      <strong>gangs</strong>. At every position both gangs should lower their channel by the same
      amount. This measurement shows how well they do that.
    </p>
    <p>
      You play one tone on both outputs. Then you turn the pot by hand. The screen plots the
      <strong>tracking error</strong> against how far down the pot is turned. The tracking error is the
      left level minus the right level, in dB.
    </p>
    <p>
      A good pot stays within 1 dB down to about −60 dB. Below that it wanders further. A worn or
      mismatched pot shows up first as a balance that shifts with the volume.
    </p>
    <p>
      The pot has no shaft sensor. The analyzer reads the position from the signal itself. It calls
      this the <strong>attenuation</strong>: how far below its full-volume level the tone has fallen. So
      the chart plots error against attenuation, not against angle. A pot turned fast, slow, back and
      forth or in two strokes draws the same curve.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-pot-tracking')">
        the wiring diagram
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Pot</td><td>A potentiometer: the volume control you turn.</td></tr>
        <tr><td>Gang</td><td>One of the two tracks of a stereo pot, one for each channel.</td></tr>
        <tr>
          <td>Attenuation</td>
          <td>How many dB quieter a channel is than at full volume. It is 0 dB at full volume and negative below that.</td>
        </tr>
        <tr>
          <td>Tracking error</td>
          <td>Left attenuation minus right attenuation, in dB. It is positive where the left channel is the louder.</td>
        </tr>
        <tr>
          <td>Reference</td>
          <td>What 0 dB is on each channel. Every attenuation is measured down from it.</td>
        </tr>
        <tr>
          <td>Record</td>
          <td>One captured stretch of signal. Each record gives one reading, which is one point on the curve.</td>
        </tr>
        <tr>
          <td>FFT bin</td>
          <td>
            One narrow slot of the spectrum. The tone is snapped so that it fills exactly one FFT bin. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Floor</td>
          <td>The faint noise that every circuit makes, the analyzer included. It is the level a channel has with no tone in it.</td>
        </tr>
        <tr>
          <td>Bin</td>
          <td>
            A slot on the chart's attenuation axis, <strong>Bin width (dB)</strong> wide. Do not mix it up with
            the FFT bin. The records that land in one bin are averaged into one point of the curve.
          </td>
        </tr>
        <tr>
          <td>dB, dBV</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms. Rms (root mean
            square) is the steady voltage that carries the same power.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>
        Wire the pot between the analyzer's outputs and inputs. Use
        <button type="button" class="manual-link" @click="showPage('wiring-pot-tracking')">the wiring diagram</button>.
      </li>
      <li>Open <strong>Tracking</strong> in the icon rail. Check the tone, the level and the speed.</li>
      <li><strong>Turn the pot to full volume.</strong></li>
      <li>Press <strong>Run</strong> in the bar above the chart. Wait for the status to read <strong>Tracking · turn the pot</strong>.</li>
      <li>Turn the pot slowly down to its end stop. Then turn it back up.</li>
      <li>Watch the orange curve grow. Press <strong>Stop</strong> when the curve is drawn.</li>
      <li>Read the verdict in the chip at the top right of the card. It says <strong>Pass</strong>, <strong>Fail</strong> or <strong>Not reached</strong>.</li>
      <li>Press <strong>Save tracking result</strong> to keep the run.</li>
    </ol>

    <h2>What it measures</h2>
    <p>Before the first point the run does three setup steps. The pot stays where you left it.</p>
    <ol>
      <li>It finds the input range and holds it for the whole run.</li>
      <li>It measures the floor with the generator off.</li>
      <li>It takes the reference.</li>
    </ol>
    <p>Then it reads one record after another until you press <strong>Stop</strong>.</p>

    <ManualDiagram
      :chart="runFlow"
      label="Flowchart of a run: set up the range, the floor and the reference, then read records one at a time, keep each valid reading on the curve, and judge the curve when you press Stop."
      caption="One run, from Run to the verdict."
    />

    <ul>
      <li>
        <strong>Each channel is read at the tone's own FFT bin.</strong> It is not a broadband level. So hum and
        noise elsewhere in the band do not move the reading.
      </li>
      <li>
        <strong>Both channels of a record are captured together.</strong> They share one window. A pot that
        moves <em>during</em> a record smears the attenuation a little. It cancels out of the difference.
      </li>
      <li>
        <strong>The input range is held for the whole run.</strong> It is set to what full volume needs. A range
        change would put a relay step into the middle of a record. Holding the range costs nothing, because the
        pot only makes the signal quieter.
      </li>
      <li>
        <strong>Only a louder pot moves the range.</strong> If you turn the pot <em>louder</em> than it was at the
        start, the clip backstop steps the range up. The record across the step is thrown away and counted. The
        amber line above the chart says so.
      </li>
      <li>
        <strong>A record that broke is discarded and counted.</strong> A break is audio lost while the record was
        captured, or the range step above. The run never measures it again. The pot has moved on, so a retake
        would be a different position.
      </li>
      <li>
        <strong>The floor decides where the curve stops.</strong> One silent record measures what sits in the
        tone's own FFT bin with the generator off. That catches a hum harmonic that sits right on the tone. The
        bins beside the tone cannot show it.
      </li>
      <li>
        Every record compares each channel with the <strong>larger</strong> of that figure and the floor round
        the tone. A channel closer to its floor than <strong>Floor margin (dB)</strong> is counted but kept off
        the curve. Near the floor, the difference of two levels is noise. It looks exactly like tracking error.
        At the default 30 dB that noise is about 0.2 dB.
      </li>
    </ul>

    <h2>The screen</h2>
    <p>The screen is laid out like the other measurement screens.</p>
    <ul>
      <li>
        The <strong>icon rail</strong> at the left holds the settings. <strong>Tracking</strong> sits under
        Setup. <strong>Tolerance</strong>, <strong>Range</strong> and <strong>Display</strong> sit under View.
        <strong>Alt+1</strong> to <strong>Alt+4</strong> open them in that order. Each panel opens over the
        chart. Press <strong>Esc</strong> or click elsewhere to close it, or use its pin to keep it beside the chart.
      </li>
      <li>
        The <strong>measurement bar</strong> above the chart has <strong>Run</strong> and <strong>Stop</strong>.
        Then come <strong>Save tracking result</strong>, <strong>Clear</strong>, <strong>Screenshot</strong> and
        <strong>Report…</strong>.
      </li>
      <li>
        The <strong>chart card</strong> has three rows above the plot. They are the status strip, the toolbar and
        the legend row. See <em>What the chart shows</em>.
      </li>
      <li>
        The <strong>results drawer</strong> is under the chart. Its tabs are <strong>Measurements</strong>,
        <strong>Readouts</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
        <strong>History</strong>.
      </li>
    </ul>

    <ManualShot
      shot="pot-tracking-panel"
      :width="1354"
      :height="718"
      alt="The Tracking panel open over the empty chart. It shows Tone 1000 Hz, Level -20 dBV, Speed Normal, and the Reference section with a stored reference."
      caption="The Tracking panel. Its two sections are Tracking and Reference. A reference has just been captured, so the figures show beside the button."
    />

    <h2>Settings</h2>
    <p>
      The <strong>Tracking</strong> item has two sections, <strong>Tracking</strong> and
      <strong>Reference</strong>. You cannot change any of them while a run is going. A setting the run cannot
      use shows a red line under the section. Then <strong>Run</strong> is disabled, and its tooltip repeats the
      reason.
    </p>
    <table>
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Tone (Hz)</td>
          <td>
            <ul>
              <li>The tone played on both outputs. The default is 1000 Hz.</li>
              <li>1 kHz is where a volume control is normally judged.</li>
              <li>It must lie between 20 Hz and 20 kHz.</li>
              <li>It is snapped onto an FFT bin, so the whole tone fills one bin.</li>
              <li>You may type <code>2k5</code> for 2500 Hz.</li>
              <li>A tone that is too low for the record length is refused. Use a longer record or a higher tone.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Level, Unit</td>
          <td>
            <ul>
              <li>The generator level, the same on both outputs. The default is −20 dBV. Choose dBV, V or mV.</li>
              <li>It must be at least −60 dBV. It may not be above what this bench can play.</li>
              <li>
                Louder reaches further down before the floor stops the trace. The input range is held at what
                full volume needs. So the depth the curve reaches is set by the level at the top.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Speed</td>
          <td>
            <p>The record length at 48 kHz. It sets how many points you get each second.</p>
            <ul>
              <li><strong>Fast</strong> (4096 points) gives about ten points a second. Use it for turning briskly. The floor sits 3 dB higher than at Normal.</li>
              <li><strong>Normal</strong> (8192 points) gives about five a second. It is the default.</li>
              <li><strong>Deep</strong> (16384 points) gives about three a second. The floor is 3 dB lower than at Normal. So the trace reaches a little further down.</li>
            </ul>
            <p>
              A line at the foot of the section states the analysis: 48 kHz, the points, and how often a point
              arrives. On a bench without 48 kHz, the run uses the nearest rate it has. It changes the record
              length to keep the same FFT bin width.
            </p>
          </td>
        </tr>
        <tr>
          <td>Measured from, Capture reference</td>
          <td>
            The reference. See <em>The reference</em> below. The stored figures show beside the button, each
            channel against the generator.
          </td>
        </tr>
        <tr>
          <td>Floor margin (dB)</td>
          <td>
            <ul>
              <li>How far above its floor each channel must be for a record to count. The default is 30 dB. It must be 6 to 60 dB.</li>
              <li>A lower margin reaches further down. It also lets more noise onto the curve.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Bin width (dB)</td>
          <td>
            <ul>
              <li>How finely the attenuation axis is divided. The default is 0.5 dB. It must be 0.1 to 5 dB.</li>
              <li>Every valid record in a bin is averaged into one point. The band round it is their spread.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>± (dB), Down to (dB) in <strong>Tolerance</strong></td>
          <td>
            What the curve is judged against. See <em>The tolerance and the verdict</em> below.
          </td>
        </tr>
        <tr>
          <td>From, To in <strong>Range</strong> (Attenuation range)</td>
          <td>
            The left and right edge of the attenuation axis. The defaults are 0 and −90 dB. From is the left edge,
            normally 0 dB, which is full volume. To is the deeper right edge.
          </td>
        </tr>
        <tr>
          <td>Top, Bottom in <strong>Range</strong> (Error range)</td>
          <td>The top and bottom of the error axis. The defaults are +3 and −3 dB.</td>
        </tr>
        <tr>
          <td>Spread band, Tolerance lines, Thick lines in <strong>Display</strong></td>
          <td>
            Spread band draws the spread of the records in each bin. Tolerance lines draw the tolerance box. Thick
            lines make the curve heavier. The card's <strong>View</strong> menu holds the same three.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The reference</h2>
    <p>
      An amplifier and the analyzer have a left/right difference of their own. It may be a tenth of a dB or a
      few tenths. It is not the pot's, but it would be added to every point. The reference is what 0 dB is on
      each channel. It is taken out of everything after it.
    </p>
    <p>
      <strong>Measured from</strong> in the <strong>Reference</strong> section has three settings:
    </p>
    <table>
      <thead>
        <tr>
          <th>Measured from</th>
          <th>What 0 dB is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>At Run</td>
          <td>
            <ul>
              <li>Both channels as they are when you press <strong>Run</strong>. Four records are averaged, before tracking starts.</li>
              <li><strong>Turn the pot to full volume first.</strong></li>
              <li>It is the default. It is right for a pot in circuit. The amplifier around the pot is then part of what you must take out.</li>
              <li>If either channel brings back no tone at that moment, the setup stops. A message names the channel.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Stored</td>
          <td>
            <ul>
              <li>A reference captured earlier with <strong>Capture reference</strong>. It is kept with the measurement.</li>
              <li>You normally capture it with the pot bypassed or out of the circuit.</li>
              <li>It is kept as each channel's level against the generator. So it survives a change of level.</li>
              <li>A run can then start with the pot anywhere.</li>
              <li>A run set to Stored with nothing stored is refused.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>None</td>
          <td>
            No reference. Each channel is measured against the generator level. The amplifier's and the
            analyzer's own mismatch is then part of the error. The curve starts wherever that mismatch puts it,
            not at 0 dB.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>Capture reference</strong> does the three setup steps with the generator on, and stops there. It
      takes a second or two. The button reads <strong>Capturing…</strong> meanwhile. Afterwards it selects
      <strong>Stored</strong> for you. The figures show as <code>Stored: L … dB, R … dB re the generator</code>.
      Until you capture one, the panel says <strong>None stored yet.</strong>
    </p>

    <h2>Running it</h2>
    <p>
      <strong>Run</strong> starts the run. It goes on until you press <strong>Stop</strong>. The pot is the sweep,
      and only you know when it has been turned enough.
    </p>
    <ol>
      <li>Turn the pot to full volume. Press <strong>Run</strong>.</li>
      <li>Wait while the status reads <strong>Setting up · range, floor and reference</strong>.</li>
      <li>The status then reads <strong>Tracking · turn the pot</strong>. Turn the pot slowly down to the end stop and back up.</li>
      <li>Every record is a point. You get about five a second at the default speed.</li>
      <li>A second stroke lands on the first. It fills in the bins the first stroke crossed too fast.</li>
      <li>Press <strong>Stop</strong>. Stop keeps everything measured.</li>
    </ol>
    <p>These buttons are in the bar:</p>
    <table>
      <tbody>
        <tr>
          <td>Run</td>
          <td>Sets up, takes the reference, then follows both channels until you stop it.</td>
        </tr>
        <tr>
          <td>Stop</td>
          <td>Stops tracking and silences the generator. The curve stays on screen to be saved.</td>
        </tr>
        <tr>
          <td>Save tracking result</td>
          <td>Saves the run on screen as a new result. It keeps every record, with the reference it was measured from.</td>
        </tr>
        <tr>
          <td>Clear</td>
          <td>
            Empties the chart for a fresh run. It is disabled while a run goes. It does not delete anything saved
            in History, and it leaves the settings alone.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A run that reaches 20 000 records ends itself and says so. That is about an hour at the default speed.
      A list of measurements in <strong>Run list</strong> never offers this measurement. A run that never ends
      cannot be sequenced.
    </p>

    <h2>What the chart shows</h2>
    <p>
      The attenuation axis runs from 0 dB at the left to the deepest at the right. The error is up the side. It
      is positive where the left channel is the louder.
    </p>
    <ul>
      <li>The <strong>orange line</strong> is each bin's <strong>mean</strong> error.</li>
      <li>
        The <strong>pale orange band</strong> round it is the spread of the records in that bin. It shows how far
        the strokes disagreed there. That is backlash and wiper noise. It is worth seeing. It is not the gang
        error a pot is specified by.
      </li>
      <li>
        The <strong>green dashed box</strong> is the tolerance. It is drawn from 0 dB down to the depth it applies at.
        You want the curve inside it.
      </li>
      <li>
        A <strong>grey dotted line</strong> marks the deepest attenuation the curve reached. The trace stops
        where the floor stopped it.
      </li>
      <li>
        A <strong>dark amber dot</strong> shows where the pot is now. It is filled when the newest record counts.
        It is a hollow grey ring when the record is under the floor margin.
      </li>
      <li>A <strong>blue line</strong> with a ring is your pinned cursor. See <em>The chart's cursor</em> below.</li>
    </ul>

    <h3>The three rows above the plot</h3>
    <table>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            <ul>
              <li>
                The state, one of:
                <strong>Idle</strong>, <strong>Setting up · range, floor and reference</strong>,
                <strong>Tracking · n records, m on the curve</strong>, <strong>Finished</strong>,
                <strong>Cancelled</strong> and <strong>Failed</strong>.
              </li>
              <li>A progress bar. It pulses while the run goes, because a run that never ends has no fraction to fill. It is full when the run is over.</li>
              <li>At the right, the run's tone, level, record length and held input range. For example <code>1002 Hz · −20.0 dBV · 8192 pts · range 0 dBV</code>.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            <ul>
              <li><strong>Left</strong> and <strong>Right</strong>: how far each channel is below its reference now. Left is blue and Right is orange.</li>
              <li><strong>Error</strong>: left minus right now. A grey <em>floor</em> tag means the record is under the floor margin and is not on the curve.</li>
              <li><strong>Max</strong>: the largest mean error of any bin from 0 dB down to the tolerance depth, and where.</li>
              <li>The verdict, for example <strong>±1 dB Fail</strong>. The word is green for Pass, red for Fail and amber for Not reached.</li>
              <li><strong>Autofit</strong>, <strong>Set axis</strong>, the zoom buttons, <strong>View</strong> and full screen.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            <ul>
              <li><strong>This run</strong> in orange, once there is a curve.</li>
              <li><strong>Tolerance</strong> shows or hides the green tolerance lines.</li>
              <li>Click the small sample at the start of a chip to change that line for this measurement only. A stored run keeps the curve's colour and changes its style only. The bench's own are set in <button type="button" class="manual-link" @click="showPage('settings')">Configuration ▸ Chart lines</button>.</li>
              <li>A chip for every stored run, drawn in its own dash. Click a chip to show or hide that run.</li>
              <li>At the right: <em>Turn the pot slowly, down and back · drag to zoom</em>.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h3>Autofit, Set axis and zoom</h3>
    <ul>
      <li>
        <strong>Autofit</strong> fits the error axis to the curve. It is symmetric about zero and never tighter
        than twice the tolerance. It fits the attenuation axis from 0 dB to a little past where the curve stops.
      </li>
      <li>
        <strong>Set axis</strong> opens a small panel. It has <strong>Top</strong> and <strong>Bottom</strong> for
        the tracking error, and <strong>From</strong> and <strong>To</strong> for the attenuation. It opens on the
        window on screen. So drag-zoom first, then open it and press <strong>Apply</strong> to keep the zoom.
      </li>
      <li>The <strong>0 to −90 dB</strong> button in that panel sets the full attenuation range. <strong>Fit all</strong> runs Autofit.</li>
      <li>The panel applies all four boxes together, or none. It refuses a window that cannot be drawn and says why.</li>
      <li>Drag a box on the plot to zoom both axes. Double-click, or press <strong>Reset zoom</strong>, to return to the window the Range item sets. <strong>Back</strong> steps out one zoom at a time.</li>
      <li>The Range item sets the same windows. Its limits are 20 to −200 dB for attenuation and ±60 dB for error.</li>
    </ul>

    <h3>The chart's cursor</h3>
    <ul>
      <li>
        <strong>Click the chart to pin the cursor.</strong> A blue line marks the bin. The Readouts tab then shows
        that bin. Click the same place again to release it.
      </li>
      <li>A press that travels more than a few pixels is a drag-zoom, not a click.</li>
      <li>With an annotation tool armed, the click places the note instead.</li>
      <li>The chart's readouts follow the pointer only while the run is stopped. See the Readouts tab below.</li>
    </ul>

    <h2>The tolerance and the verdict</h2>
    <p>
      The <strong>Tolerance</strong> item sets <strong>± (dB)</strong> and <strong>Down to (dB)</strong>. The
      defaults are ±1 dB, from 0 down to −60 dB. The <strong>± (dB)</strong> box takes 0.1 to 20 dB. The
      <strong>Down to (dB)</strong> box takes −120 to −1 dB.
    </p>
    <p>
      The tolerance is a judgement of the curve, not a setting of the measurement. So change it after a run
      and the curve on screen is judged again at once. Nothing is measured again. A stored result is judged
      again too. Each bin is judged on its <strong>mean</strong>.
    </p>
    <ul>
      <li><strong>Pass:</strong> every bin from 0 dB down to the depth is inside the tolerance.</li>
      <li><strong>Fail:</strong> at least one bin inside that range is outside the tolerance.</li>
      <li>
        <strong>Not reached:</strong> the curve is inside the tolerance so far. But it does not get down to the
        depth. It must come within one bin width of it. Turn the pot further, or the floor stopped the trace first.
      </li>
      <li>A dash <strong>—</strong> means nothing is measured inside the range yet.</li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>Not reached is not a pass.</strong> The range you asked to judge has not been measured.
      </p>
    </div>

    <h2>The drawer</h2>

    <h3>Measurements tab</h3>
    <p>
      The tab opens with the verdict as a banner, then the curve, then the run's facts. It quotes the same figures as the
      chart's chips and the report.
    </p>
    <table>
      <thead>
        <tr><th>Part</th><th>What it says</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>The banner</td>
          <td>
            <strong>Pass</strong>, <strong>Fail</strong> or <strong>Not reached</strong>, and the reason in words. For a fail:
            <em>Tracks within ±1 dB down to ≈ −50.4 dB — the target was −60.0 dB</em>. The ≈ figure is where the curve leaves
            the tolerance, worked out between the bin before it and the bin after. The second line gives the largest error
            and which channel ends up louder. <strong>Change tolerance</strong> opens the Tolerance item.
          </td>
        </tr>
        <tr>
          <td>Tracking error · L − R</td>
          <td>
            The error against the attenuation, from 0 dB down. The green band is the tolerance, down to the target. A dashed red
            line and a ring mark where the curve leaves it. The hatched stretch beyond the target, labelled <em>followed, not
            judged</em>, is how far the curve went past it. A positive error means the left is louder.
          </td>
        </tr>
        <tr>
          <td>Seven chips</td>
          <td>
            The error at 0, −10 … −60 dB, in the curve's order. It reads the nearest bin within 1 dB and shows
            <strong>—</strong> where the curve has none. A chip is red where the error is outside the tolerance and inside the range
            it judges. It is green within half the tolerance.
          </td>
        </tr>
        <tr>
          <td>Tolerance</td>
          <td>The tolerance and the depth it is judged down to.</td>
        </tr>
        <tr>
          <td>Followed to</td>
          <td>The deepest attenuation any record on the curve reached. Below it the tone is too near the floor to read. The line under it says whether the curve went past the target or stopped short of it.</td>
        </tr>
        <tr>
          <td>Records</td>
          <td>
            <code>valid / total</code>, with a bar, then how many are missing and how many were discarded. Valid records are
            on the curve. The tooltip splits the total in three: on the curve, under the floor margin, and thrown away.
            Thrown away means a stream break or a range step.
          </td>
        </tr>
        <tr>
          <td>Reference</td>
          <td>Each channel's gain against the generator, and how the reference was taken (<em>measured at Run</em>, <em>a stored reference</em> or <em>no reference</em>).</td>
        </tr>
        <tr>
          <td>Tone</td>
          <td>The tone as it played, snapped to an FFT bin, and the generator level.</td>
        </tr>
      </tbody>
    </table>
    <p>
      Before any run the tab says <em>Nothing tracked yet</em>. With a stored run on the chart and no live
      run, it quotes the stored run by name. It shows the banner, the curve and the chips, and the tolerance and the depth.
      A stored run carries no records, reference or tone. An amber line under the banner repeats the run's warning.
    </p>

    <h3>Readouts tab</h3>
    <p>
      The Readouts tab puts the same figures on large tiles. You can read them from the bench with a hand on the
      knob. The line above the tiles says which curve and which cursor they read. <strong>Add measurement</strong>
      offers the whole list. The tab opens with three tiles: <strong>Error dB</strong>, <strong>Verdict</strong> and <strong>Max error dB</strong>. The first is the <strong>error the pot is on now</strong>, drawn as a bar over ±3 dB with the attenuation under it.
    </p>
    <table>
      <thead>
        <tr><th>Tile</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Error dB, Attenuation dB</td>
          <td>The error and the attenuation of the newest record. The error tile has a bar over ±3 dB.</td>
        </tr>
        <tr><td>Left dBV, Right dBV</td><td>The two channel levels at the tone, with a level bar.</td></tr>
        <tr><td>Left attenuation dB, Right attenuation dB</td><td>Each channel's attenuation of the newest record.</td></tr>
        <tr><td>Verdict</td><td>Pass, Fail or Not reached, for the curve.</td></tr>
        <tr><td>Max error dB, Max error at dB</td><td>The largest mean error inside the tolerance range, and where.</td></tr>
        <tr><td>Max error anywhere dB, Max error anywhere at dB</td><td>The same on the whole curve, with the tolerance range not applied.</td></tr>
        <tr><td>Followed down to dB</td><td>The deepest bin on the curve.</td></tr>
        <tr><td>Error @ 0 dB … Error @ −60 dB</td><td>Seven tiles. Each is the error at that attenuation, as in the Measurements tab.</td></tr>
        <tr><td>Valid readings</td><td>Records on the curve, as <code>x of y</code>.</td></tr>
        <tr><td>Under the floor</td><td>How many records were under the floor margin. They are counted and kept off the curve.</td></tr>
      </tbody>
    </table>
    <ul>
      <li>
        The first six tiles are the pot's position <strong>now</strong>. They read only while the run is going. A
        record left over from before Stop is not where the pot is. Their tooltip says so.
      </li>
      <li>A tile that is under the floor margin is marked, not hidden.</li>
      <li>The other tiles belong to the curve. They agree with the Measurements tab.</li>
      <li>A tile with no figure reads <strong>n/a</strong>. Its tooltip gives the reason. For example <em>not reached: no bin within 1 dB of it</em>.</li>
    </ul>
    <p>
      <strong>The chart's cursor reads the curve onto the tiles.</strong>
    </p>
    <ul>
      <li>Stopped, move the pointer over the chart. The <strong>Error</strong> and <strong>Attenuation</strong> tiles show the bin under it.</li>
      <li>A click pins the cursor there. It then holds while the pointer goes to the tiles. A click on the same place releases it.</li>
      <li>While the run goes, only a pinned cursor takes the tiles over. A pointer left on the chart cannot freeze the figure you are watching.</li>
      <li>A bin holds the error alone. At the cursor the two levels and the two attenuations read <strong>n/a</strong>, not a figure from another moment.</li>
      <li>A cursor column that has no bin on this curve reads <strong>n/a</strong> for the error.</li>
    </ul>

    <h3>Annotations, Notes and History</h3>
    <ul>
      <li>
        <strong>Annotations</strong> are notes on the chart, either a point or a box. You place them from that
        tab. They are kept with the measurement, as on every other chart. A saved result keeps the ones that were
        on the chart when you saved it. A report prints them as a numbered table.
      </li>
      <li><strong>Notes</strong> holds free text for the measurement.</li>
      <li>
        <strong>History</strong> has one row per saved result. The eye on a row draws that run on the chart, in its
        own dash and swatch. Each row has a <strong>⋯</strong> menu with <strong>Edit…</strong>, the CSV,
        <strong>Report…</strong> and <strong>Delete</strong>. Re-analyse is not offered. This measurement has no
        simulation import.
      </li>
    </ul>

    <h2>The amber line</h2>
    <p>
      A line above the chart appears the moment something is worth saying. It is repeated in the Measurements
      tab. It is saved with the result, on the CSV's <code># warning:</code> line and in the report. It says
      when:
    </p>
    <ul>
      <li>the input range stepped up during the run;</li>
      <li>the reference was captured across a break in the audio stream;</li>
      <li>the generator clipped;</li>
      <li>the run ended itself at 20 000 records.</li>
    </ul>

    <h2>Saved results, CSV and report</h2>
    <ul>
      <li>
        A saved result keeps <strong>every record</strong>, not the curve. Opened again, it is binned afresh with
        its own reference and bin width. It is judged against the tolerance on screen.
      </li>
      <li>Stored runs overlay on the chart, one dash each, from <strong>History</strong>.</li>
      <li>
        The CSV has one row per record. The columns are the time, both levels, both floors and both attenuations. Then come the attenuation, the error and whether the record was valid. Above them are <code>#</code> lines. They
        carry the settings, the two reference levels, the floor margin, the bin width and any warning.
      </li>
      <li>
        The report prints the chart with its annotations, the settings and the Measurements figures. The verdict
        is written out in full.
      </li>
    </ul>
    <p>
      See
      <button type="button" class="manual-link" @click="showPage('saving')">Saving results</button>.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      You can repeat every example without a pot. The simulator has a DUT that is a stereo pot. It turns
      itself. Pick <strong>Stereo pot (turns itself)</strong> in the status bar. Its own page says what it does:
      <button type="button" class="manual-link" @click="showPage('sim-stereo-pot')">Stereo pot (turns itself)</button>.
    </p>
    <ul>
      <li>The shaft starts at full volume and rests there for 6 s. That is long enough for the setup.</li>
      <li>It then turns down at 4 dB a second to −96 dB, rests for 2 s and comes back up. One cycle takes 56 s.</li>
      <li>The right gang is the left gang plus a constant 0.3 dB, less a tracking error that grows with depth.</li>
      <li>The error is designed to pass 1 dB near −50 dB. So the default tolerance reads <strong>Fail</strong>.</li>
    </ul>
    <p>
      Every run below starts from the defaults. The tone is 1 kHz at −20 dBV. Speed is Normal and Reference is At Run.
      Floor margin is 30 dB and Bin width is 0.5 dB. The tolerance is ±1 dB down to −60 dB. The simulator's Noise is on. Press
      <strong>Run</strong>. Press <strong>Stop</strong> about 57 s later, when the shaft is back at the top. The
      run plays the tone at 1002 Hz, because the tone snaps to an FFT bin.
    </p>

    <h3>Example 1: the default run, halfway down</h3>
    <ManualShot
      shot="pot-midrun"
      :width="1240"
      :height="632"
      alt="The chart card 21 seconds into a run. The orange curve rises from 0 dB at the left to 1.7 dB at minus 60 dB, where a dark dot marks the newest record. A grey dotted line stands just right of it."
      caption="21 s into the run. Status strip: Tracking, 108 records, 108 on the curve."
    />
    <p>This is the card while the pot is still going down. Read it from left to right.</p>
    <ul>
      <li>The chips say <strong>Left −60.0 dB</strong>, <strong>Right −61.7 dB</strong> and <strong>Error +1.73 dB</strong>. The error is −60.0 minus −61.7, which is +1.7.</li>
      <li>The dark dot sits at about −60.9 dB. That is the mean of −60.0 and −61.7. The dot is filled, so this record counts.</li>
      <li>The grey dotted line is the deepest record so far. Here it sits under the dot.</li>
      <li><strong>Max +1.67 dB at −60.0 dB</strong> is the largest mean error inside the tolerance range. The verdict already reads <strong>Fail</strong>.</li>
      <li>The curve left the green box near −50 dB. It cannot go back in, so a later reading cannot turn this Fail into a Pass.</li>
    </ul>

    <h3>Example 2: the finished run</h3>
    <ManualShot
      shot="pot-default-run"
      :width="1240"
      :height="632"
      alt="The chart card after one full cycle. The orange curve rises from 0 dB, leaves the green tolerance box near minus 50 dB and runs off the top of the chart near minus 73 dB. A grey dotted line marks minus 80 dB. The verdict reads Fail."
      caption="One full cycle, stopped at 57 s. Finished, 317 records, 254 on the curve."
    />
    <p>The shaft has gone down and come back. The strip reads <strong>Finished · 317 records, 254 on the curve</strong>.</p>
    <ul>
      <li>317 records came in. 254 cleared the floor margin and are on the curve. 63 were under it. None were discarded.</li>
      <li>The grey dotted line is at −80 dB. The tone sank to within 30 dB of the floor there, and the trace stopped.</li>
      <li>The curve runs off the top of the chart near −73 dB. The error axis is ±3 dB. Press <strong>Autofit</strong> to see all of it.</li>
      <li>The chips <strong>Left 0.0 dB</strong>, <strong>Right 0.0 dB</strong> and <strong>Error 0.00 dB</strong> are the last record. The shaft is back at the top.</li>
      <li>A second stroke, up, lands on the first. Many bins hold only one or two records here, because the simulated shaft moves 0.7 dB in one record. A real pot turned by hand is slower. The spread band then has more to show.</li>
    </ul>
    <p>The same setup, read in the Measurements tab. This picture is a second run, so its figures differ from the chart above in the last digit.</p>
    <ManualShot
      shot="pot-measurements"
      :width="1292"
      :height="544"
      alt="The Measurements tab. A red banner reads Fail: Tracks within plus or minus 1 dB down to about minus 50.4 dB, the target was minus 60 dB. Below it a chart of the error against attenuation shows the curve leaving the green tolerance band near minus 50 dB, then a hatched stretch to minus 78.5 dB. Seven chips give the error at each 10 dB step. A panel on the right lists the tolerance, how far it was followed, the records, the reference and the tone."
      caption="The Measurements tab for the same setup."
    />
    <ul>
      <li>The banner reads <strong>Fail</strong>. The curve leaves ±1 dB at ≈ −50.4 dB. The target was −60 dB.</li>
      <li>The largest error inside the tolerance range is <strong>+1.65 dB at −60.0 dB</strong>. A positive error means the left gang is louder.</li>
      <li>The seven chips read 0.00, +0.01, +0.06, +0.21, +0.51, +0.97 and +1.65 dB. The last is red.</li>
      <li><strong>Followed to −78.5 dB</strong>: the curve went past the target, and the hatched stretch is not judged.</li>
      <li><strong>Records 253 / 320</strong>, 67 missing. The Reference row reads <em>L 0.00 dB, R +0.30 dB</em>, measured at Run. That is the 0.3 dB the simulator adds to the right gang. The run took it out.</li>
      <li>The tone row reads <em>1002.0 Hz at −20.0 dBV</em>.</li>
      <li>The error crosses 1 dB just past −50 dB. That is the simulator's design, so the verdict is Fail.</li>
      <li>The depth varies by a few dB from run to run, because the noise changes. The error figures at −10 to −60 dB vary in the last digit only.</li>
    </ul>

    <h3>Example 3: judge the same run again</h3>
    <p>
      The tolerance judges the curve. It does not change what was measured. Open <strong>Tolerance</strong> and
      type new figures. The chips and tabs follow at once. Both pictures below are the run from example 2.
    </p>
    <ManualShot
      shot="pot-tol2"
      :width="1240"
      :height="632"
      alt="The same finished run with the tolerance box widened to plus and minus 2 dB down to minus 60 dB. The verdict chip reads plus or minus 2 dB Pass."
      caption="± (dB) 2, Down to (dB) −60: Pass."
    />
    <p>
      With <strong>± (dB)</strong> at 2, the largest error inside the range is +1.67 dB at −60 dB. That is inside
      ±2 dB. The curve reaches −60 dB. So the verdict is <strong>Pass</strong>.
    </p>
    <ManualShot
      shot="pot-tol5-90"
      :width="1240"
      :height="632"
      alt="The same run with the tolerance set to plus and minus 5 dB down to minus 90 dB. The box fills the whole plot. The verdict chip reads plus or minus 5 dB Not reached."
      caption="± (dB) 5, Down to (dB) −90: Not reached."
    />
    <p>
      With <strong>± (dB)</strong> at 5 and <strong>Down to (dB)</strong> at −90, the biggest error is +3.77 dB at
      −80.0 dB. That is inside ±5 dB. But the curve stops at −80 dB, 10 dB short of the depth. The verdict is
      <strong>Not reached</strong>. It is not a Pass. Put the tolerance back to 1 and −60 when you finish.
    </p>

    <h3>Example 4: pin the cursor and read it on the tiles</h3>
    <ManualShot
      shot="pot-pinned-card"
      :width="1240"
      :height="632"
      alt="The finished run with a blue vertical line at minus 50 dB and a blue ring on the curve where it crosses plus 0.98 dB."
      caption="The chart after a click at −50 dB. The blue line is the pinned cursor."
    />
    <p>Stop the run. Click the chart at −50 dB. A blue line and a ring mark the bin. Open the <strong>Readouts</strong> tab.</p>
    <ManualShot
      shot="pot-readouts-pinned"
      :width="1242"
      :height="705"
      alt="The Readouts tab with a pinned cursor. The Error tile reads plus 0.98 dB with the attenuation minus 50.0 dB under it. The Verdict tile reads Fail with a star. The Max error tile reads plus 1.67 dB at minus 60.0 dB."
      caption="The Readouts tab with the cursor pinned at −50 dB."
    />
    <ul>
      <li>The line above the tiles says <em>Error and Attenuation: the pinned cursor, −50.0 dB</em>. It tells you to click again to release it.</li>
      <li>The <strong>Error dB</strong> tile reads +0.98 dB, with −50.0 dB under it. This is the bin at the cursor. It matches the Measurements tab.</li>
      <li>The bar under the error runs over ±3 dB.</li>
      <li>The <strong>Verdict</strong> tile reads <strong>Fail</strong>. Its star means the tile has a warning. The tooltip gives the sentence. The −80.0 dB under it is where the curve stops.</li>
      <li>The <strong>Max error dB</strong> tile reads +1.67 dB, with −60.0 dB under it.</li>
      <li>The tab opens with these three tiles. <strong>Add measurement</strong> offers the others.</li>
    </ul>

    <h3>Example 5: the live tiles while the pot turns</h3>
    <ManualShot
      shot="pot-readouts-live"
      :width="1242"
      :height="705"
      alt="The Readouts tab during a run. The Error tile reads plus 1.61 dB with minus 62.8 dB under it. The Verdict tile reads Fail with a star. The Max error tile reads plus 1.37 dB."
      caption="The Readouts tab 21 s into a run with Reference set to None."
    />
    <p>
      During a run, with nothing pinned, the <strong>Error dB</strong> tile is the newest record. It shows the
      error with the attenuation under it. Here it reads +1.61 dB at −62.8 dB. The curve tiles still read the run so
      far. <strong>Max error dB</strong> is +1.37 dB at −60.0 dB, which is the biggest inside the tolerance range.
      The line above the tiles reads <em>Live tiles: the newest record · curve tiles: this run</em>. Look at the
      Error tile while you turn the pot. It is the figure to watch with a hand on the knob.
    </p>

    <h3>Example 6: the same pot with no reference</h3>
    <p>
      Set <strong>Measured from</strong> to <strong>None</strong> and run again. Save the first run first with
      <strong>Save tracking result</strong>. Then open <strong>History</strong> and click the eye on the saved run.
      It draws under the new one.
    </p>
    <ManualShot
      shot="pot-none-overlay"
      :width="1240"
      :height="632"
      alt="Two curves. The dashed curve is the saved run with its reference, starting at 0 dB. The solid curve is the new run with no reference, starting at minus 0.3 dB and lying below the dashed one all the way down."
      caption="Solid: Reference None. Dashed: the saved run, At Run reference."
    />
    <ul>
      <li>The solid curve is the new run. The dashed curve is the saved <strong>At Run reference</strong> run, as its chip shows in the legend row.</li>
      <li>With no reference the curve starts at <strong>−0.30 dB</strong> at 0 dB, not at 0. The chips say <strong>Right +0.3 dB</strong> and <strong>Error −0.30 dB</strong> for the last record, at the top.</li>
      <li>That 0.30 dB is the right gang's constant offset in the simulator. On a real bench it is the pot, the amplifier and the analyzer together.</li>
      <li>The two curves stay 0.30 dB apart down the whole depth. At −50 dB the figures are +0.68 dB and +0.98 dB. At −60 dB they are +1.37 dB and +1.67 dB.</li>
      <li>The run with no reference reads <strong>Max +1.37 dB at −60.0 dB</strong>. Its error crosses 1 dB near −55 dB, not near −50 dB. The standing difference masks part of the pot's own error. That is the whole case for taking a reference.</li>
      <li>This run's trace stopped at about −84 dB. The first stopped at about −80 dB. A different noise draw moves the end by a few dB.</li>
    </ul>

    <h3>Example 7: a quiet tone cannot judge a deep pot</h3>
    <p>
      Set <strong>Level</strong> to −50 dBV and <strong>± (dB)</strong> in Tolerance to 3. Leave the rest at the
      defaults and run one cycle.
    </p>
    <ManualShot
      shot="pot-quiet-tone"
      :width="1240"
      :height="632"
      alt="The chart card for a tone at minus 50 dBV. The orange curve stops at about minus 56.5 dB, where a grey dotted line stands. The green tolerance box reaches minus 60 dB. The verdict chip reads plus or minus 3 dB Not reached."
      caption="Level −50 dBV, tolerance ±3 dB down to −60 dB: Not reached."
    />
    <ul>
      <li>The strip reads <strong>Finished · 317 records, 187 on the curve</strong>. 130 records were under the floor margin.</li>
      <li>The curve stops at −56.5 dB. The tone was 30 dB over the floor there, and no deeper.</li>
      <li>The green box reaches −60 dB, but the curve does not. The error is inside ±3 dB all the way, with <strong>Max +1.38 dB at −56.5 dB</strong>.</li>
      <li>The verdict is <strong>Not reached</strong>. The pot may be fine down to −60 dB. This run cannot say.</li>
      <li>The fix is on the Tracking panel. Raise the <strong>Level</strong>, or lower the <strong>Floor margin (dB)</strong>.</li>
    </ul>
    <p>
      A lower margin has a cost. Run the −20 dBV tone again with <strong>Floor margin (dB)</strong> at 12. Now
      312 of 317 records are on the curve, against 254 before. The curve reaches −100.1 dB. That is past the −96 dB end
      stop, because the error pulls the mean of the two attenuations deeper. The bins near the end scatter more. At
      −90 dB the spread band runs from +4.97 to +5.73 dB over three records. With the 30 dB margin the same run
      stopped at −79.8 dB.
    </p>

    <h3>How to read a curve</h3>
    <ul>
      <li>
        <strong>Inside the green box, all the way down:</strong> a pass. The two gangs track within the
        tolerance. Check that the curve really reaches the depth. If not, you have <strong>Not reached</strong>.
      </li>
      <li>
        <strong>A smooth rise at the deep end:</strong> the two tracks differ a little in resistance law. The
        simulator draws this shape. The error grows with the cube of the depth.
      </li>
      <li>
        <strong>A wide spread band:</strong> the strokes disagree. A worn track or a loose wiper does this. It
        is not the same fault as a gang error. A gang error moves the mean. A wide band shows scatter round it.
      </li>
      <li>
        <strong>A curve that ends early:</strong> the floor stopped it, not the pot. Raise the level, choose
        <strong>Deep</strong>, or lower the floor margin. The depth the curve reaches is not a property of the pot.
      </li>
      <li>
        <strong>A curve that starts away from 0 dB with Reference None.</strong> The cause is the left/right
        difference of the amplifier and the analyzer. Take a reference to remove it.
      </li>
    </ul>

    <div class="manual-note">
      <p>
        A tracking error that stays put when the tone level changes is the pot's. One that moves with the tone
        level comes from something in the circuit around it. A stage near clipping at full volume is the usual
        cause. The reference then makes that stage part of 0 dB.
      </p>
    </div>

    <h3>Import</h3>
    <p>
      This measurement has no <strong>Import sim…</strong> button. A circuit simulation has no shaft to turn. So an
      LTspice or QSPICE file has nothing to supply here.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to run the measurement.
      The formulas come from the app's own code. Where a convention is the app's own, the text says so.
    </p>

    <ManualDiagram
      :chart="readFlow"
      label="What one record becomes: the left and right levels at the tone, each minus its reference, give two attenuations. Their mean is the position on the x axis. Their difference is the error on the y axis. Records are then binned by position and each bin's mean error is the curve."
      caption="From one record to a point on the curve."
    />

    <h3>1. The level at the tone's bin</h3>
    <p>
      A record has <ManualMath tex="N" /> samples <ManualMath tex="x[n]" /> at sample rate
      <ManualMath tex="f_s" />. The run windows it with a Hann window <ManualMath tex="w[n]" /> and takes the
      FFT. The tone is snapped to the centre of one FFT bin <ManualMath tex="k_0" />, so all of its energy lands
      there. The two window sums and the bin spacing are
    </p>
    <ManualMath display tex="S_1=\sum_n w[n],\qquad \Delta f=\frac{f_s}{N},\qquad f_{\mathrm{tone}}=k_0\,\Delta f" />
    <p>
      The level of a coherent tone is the spectrum's own dBV figure at that bin. This is the same number the FFT
      screen shows:
    </p>
    <ManualMath display tex="A=\frac{2\,|X_{k_0}|}{S_1},\qquad L=20\log_{10}\frac{A}{\sqrt 2}\ \ [\mathrm{dBV}]" />
    <p>
      Both channels come from one capture under one window. Write <ManualMath tex="L_L" /> and
      <ManualMath tex="L_R" /> for their levels. At the default 8192 points and 48 kHz,
      <ManualMath tex="\Delta f=48\,000/8192=5.86\ \mathrm{Hz}" />.
    </p>

    <h3>2. The reference</h3>
    <p>
      Call the generator level <ManualMath tex="G" /> in dBV. The reference is one level for each channel,
      <ManualMath tex="R_c" /> with <ManualMath tex="c\in\{L,R\}" />. The three settings give
    </p>
    <ManualMath display tex="R_c=\begin{cases}\text{tone-bin level of the 4-record linear average at Run}&amp;\text{At Run}\\ G+g_c&amp;\text{Stored}\\ G&amp;\text{None}\end{cases}" />
    <p>
      <ManualMath tex="g_c" /> is the stored gain: the channel's reference level minus the generator level at the
      time of the capture. The app keeps the gain, not the level, so a stored reference holds when you change the
      generator level. At Run, the same gain <ManualMath tex="R_c-G" /> is what the Measurements tab prints as the
      reference.
    </p>

    <h3>3. Attenuation, position and error</h3>
    <p>Each record is read against the reference:</p>
    <ManualMath display tex="a_c=L_c-R_c,\qquad x=\frac{a_L+a_R}{2},\qquad e=a_L-a_R=(L_L-L_R)-(R_L-R_R)" />
    <p>
      The last form shows what the reference does. It removes the standing left/right difference
      <ManualMath tex="R_L-R_R" /> of the amplifier and the analyzer, which is the same at every position. With
      <strong>None</strong> that difference stays in <ManualMath tex="e" />.
    </p>
    <p>
      The x axis is the <strong>mean</strong> of the two attenuations. This is the app's own convention. There is
      no shaft sensor, so the position is known only by what the pot does to the signal. Taking one channel as the
      axis would bend the curve by that channel's share of the error. The mean splits the error evenly:
    </p>
    <ManualMath display tex="a_L=x+\frac{e}{2},\qquad a_R=x-\frac{e}{2}" />
    <p>
      The error is left minus right. It is positive where the left channel is the louder. It is the figure a pot's
      datasheet quotes as gang error.
    </p>

    <h3>4. When a record is valid</h3>
    <p>
      For each channel the run finds a floor <ManualMath tex="F_c" /> in dBV. It is the larger of two numbers.
      The first is the median level of the FFT bins around the tone, outside the window's main lobe. The second
      is the level the tone's own bin read with the generator off, <ManualMath tex="Z_c" />. If the input range
      steps up during the run, <ManualMath tex="Z_c" /> is no longer used. It was measured on the old range.
    </p>
    <ManualMath display tex="F_c=\max\big(\operatorname{median}_{\text{beside the tone}},\ Z_c\big),\qquad \text{valid}\iff L_c\ge F_c+M\ \text{ for both } c" />
    <p>
      <ManualMath tex="M" /> is <strong>Floor margin (dB)</strong>. A level that is not a number is never valid.
      A reference that is not finite makes every record invalid. An invalid record stays in the CSV. It is never
      binned.
    </p>
    <p>
      Why a margin helps: near the floor a level reads the tone plus noise. For noise that sits <ManualMath tex="M" />
      dB under the tone, one bin's level wanders by about the amount below. This is an estimate, not something the
      app computes. It matches the app's own rule of thumb of 0.2 dB at 30 dB and 0.6 dB at 20 dB.
    </p>
    <ManualMath display tex="\sigma_L\approx\frac{20\log_{10}(e)}{\sqrt 2}\,10^{-M/20}\approx 6.1\times 10^{-M/20}\ \mathrm{dB}" />
    <p>
      The error is the difference of two such levels, so its noise is <ManualMath tex="\sqrt 2" /> larger. At
      <ManualMath tex="M=30" /> dB that is <ManualMath tex="6.1\times 0.0316\approx 0.19" /> dB per level and
      about 0.27 dB in the error, against a tolerance of 1 dB.
    </p>

    <h3>5. Binning</h3>
    <p>
      The curve is binned along the attenuation axis. Let <ManualMath tex="w" /> be the <strong>Bin width (dB)</strong>.
      A valid record with position <ManualMath tex="x" /> goes into bin
    </p>
    <ManualMath display tex="j=\operatorname{round}\!\left(\frac{x}{w}\right),\qquad x_j=j\,w" />
    <p>
      The rounding takes a half away from zero. So 0 dB is always a bin centre. The first records at full volume
      land on it whichever way their noise leans. For each bin the run keeps the count <ManualMath tex="n_j" />,
      the mean, the least and the greatest error:
    </p>
    <ManualMath display tex="\bar e_j=\frac{1}{n_j}\sum_{x\in j} e,\qquad e_j^{\min}=\min_{x\in j}e,\qquad e_j^{\max}=\max_{x\in j}e" />
    <p>
      The orange line joins <ManualMath tex="(x_j,\bar e_j)" />. The pale band runs from
      <ManualMath tex="e_j^{\min}" /> to <ManualMath tex="e_j^{\max}" />. Binning, rather than joining records in
      time order, is what lets a second stroke refine the curve. The pot is turned by hand and turned more than once.
      The grey dotted line marks the deepest single valid position. <strong>Followed down to</strong> reads the
      deepest bin centre.
    </p>

    <h3>6. The verdict</h3>
    <p>
      Let <ManualMath tex="T" /> be <strong>± (dB)</strong> and <ManualMath tex="D" /> be <strong>Down to (dB)</strong>,
      a negative number. The bins that count are the ones at or above the depth:
    </p>
    <ManualMath display tex="\mathcal B=\{\,j:\ x_j\ge D\,\},\qquad \mathcal O=\{\,j\in\mathcal B:\ |\bar e_j|\gt T\,\}" />
    <ManualMath display tex="\text{verdict}=\begin{cases}\text{none}&amp;\mathcal B=\varnothing\\ \text{Fail}&amp;\mathcal O\ne\varnothing\\ \text{Not reached}&amp;\min_j x_j\gt D+w\\ \text{Pass}&amp;\text{otherwise}\end{cases}" />
    <p>
      The test is on each bin's mean, never on its band. The band is how far the strokes disagreed. It is not the
      gang error. The <strong>Largest error</strong> is the bin of <ManualMath tex="\mathcal B" /> with the greatest
      <ManualMath tex="|\bar e_j|" />. The <strong>Error @ a dB</strong> figures read the nearest bin within 1 dB of
      <ManualMath tex="a" />. The verdict is worked out in the browser from the stored bins, so a changed tolerance
      needs no new measurement.
    </p>

    <h3>7. Speed, position smear and the record count</h3>
    <p>
      A record lasts <ManualMath tex="T_N=N/f_s" />. The points per second are about <ManualMath tex="f_s/N" />:
    </p>
    <ManualMath display tex="\frac{48\,000}{4096}=11.7,\qquad \frac{48\,000}{8192}=5.86,\qquad \frac{48\,000}{16\,384}=2.93\ \ \text{records per second}" />
    <p>
      The app quotes about ten, five and three a second. Each record is a fresh capture, so records
      do not overlap. A pot that turns at <ManualMath tex="r" /> dB per second moves by <ManualMath tex="r\,T_N" />
      during one record. At 4 dB/s and 8192 points that is 0.68 dB. Both channels share one window, so that motion
      blurs <ManualMath tex="x" /> a little and cancels out of <ManualMath tex="e" /> to first order.
    </p>
    <p>
      Doubling the record halves the FFT bin width. The noise in one bin falls by
      <ManualMath tex="10\log_{10}2=3.01" /> dB. That is why Deep has a floor 3 dB lower than Normal, and Fast 3 dB higher.
    </p>
    <p>
      The run ends itself at 20 000 records. At 5.86 records a second that is
      <ManualMath tex="20\,000/5.86\approx 57" /> minutes.
    </p>

    <h3>8. The setup, step by step</h3>
    <ol>
      <li>
        <strong>The range.</strong> The run probes the input range at the level it will play. Then it holds that
        range. Stepping down is suppressed for the whole run. A step up, the clip backstop, throws away the record
        across it.
      </li>
      <li>
        <strong>The floor.</strong> One record is captured with the generator off. Its level at the tone's bin is
        <ManualMath tex="Z_c" />.
      </li>
      <li>
        <strong>The reference.</strong> At Run, four records are averaged with the generator on. Each channel must
        show a tone there, or the run stops with a message naming the channel. A reference captured across a stream
        break adds an amber warning.
      </li>
    </ol>
  </div>
</template>
