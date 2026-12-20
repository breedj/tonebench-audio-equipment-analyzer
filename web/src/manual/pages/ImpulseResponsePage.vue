<script setup lang="ts">
import { useManual } from '../useManual'
import ManualDiagram from '../components/ManualDiagram.vue'
import ManualMath from '../components/ManualMath.vue'
import ManualShot from '../components/ManualShot.vue'

const { showPage } = useManual()

// From the test signal to the seven views. The impulse response is the one thing every view reads.
const measureFlow = `flowchart TD
  A["Play a test signal<br/>(a sweep or noise)"] --> B["Capture what the DUT outputs"]
  B --> C["Deconvolve: divide the output spectrum<br/>by the input spectrum"]
  C --> D["Inverse FFT gives the<br/>impulse response"]
  D --> E["Sweep gate: delete the<br/>harmonic packets"]
  D --> H["Harmonics view reads<br/>the packets"]
  E --> F["Your gate keeps a window<br/>around the peak"]
  E --> G["Decay views, step response<br/>and energy decay read it"]`

// The two gates, and what each one feeds.
const gateFlow = `flowchart TD
  R["The whole record<br/>one period of the test signal"] --> S["Sweep gate<br/>fixed by the sweep, never set by you"]
  S --> U["Your gate: Before and After<br/>always inside the sweep gate"]
  U --> V["Impulse response view<br/>and the Resolved figure"]
  S --> W["Decay surfaces, step response,<br/>energy decay"]`

// How the energy decay is read, step by step.
const energyFlow = `flowchart TD
  A["Square the impulse<br/>to get energy"] --> B["Estimate the noise floor<br/>from the last tenth of the record"]
  B --> C["Subtract the floor<br/>from every sample"]
  C --> D["Add up the energy backwards<br/>from the end (Schroeder)"]
  D --> E["Fit straight lines<br/>to stretches of the curve"]
  E --> F["EDT, T20, T30"]`

// The arithmetic in the Advanced section, in the order it is derived.
const maths = `flowchart TD
  A["Records x and y<br/>FFT"] --> B["H = Sxy / (Sxx + lambda)"]
  B --> C["Inverse FFT: h[n]<br/>peak = linear impulse"]
  C --> D["Sweep gate"]
  D --> E["Display gate<br/>resolution 1/T"]
  D --> F["Step: running sum<br/>of h"]
  D --> G["Energy decay:<br/>backward sum of h squared"]
  D --> H["CSD and burst decay"]
  C --> I["Harmonic packets<br/>at N ln k / L samples"]`
</script>

<template>
  <div>
    <h1>Impulse response</h1>

    <p>
      This measurement shows how a DUT (device under test) reacts to one sharp click. The DUT's
      reaction is its <strong>impulse response</strong>. It holds everything about the DUT. That includes its frequency response, its distortion and how long it rings after a sound stops.
    </p>
    <p>
      The analyzer does not play a real click. It plays a long test signal instead. It then
      calculates the click response from what the DUT did to that signal. This calculation is called
      <strong>deconvolution</strong>. The
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a>
      screen plays the same signal and uses the same calculation.
    </p>
    <p>From one capture you get seven views:</p>
    <ul>
      <li><strong>Impulse response:</strong> the click response itself, drawn against time.</li>
      <li>
        <strong>Gated response:</strong> level and phase against frequency, read from the impulse.
      </li>
      <li>
        <strong>Harmonics:</strong> the DUT's harmonic distortion against frequency. Only a sweep can
        measure it.
      </li>
      <li>
        <strong>Cumulative spectral decay:</strong> how each frequency fades after the click, against
        milliseconds.
      </li>
      <li>
        <strong>Burst decay:</strong> the same fade, counted in periods of each frequency.
      </li>
      <li>
        <strong>Step response:</strong> what the output does when the input jumps from zero to one.
      </li>
      <li>
        <strong>Energy decay (RT60):</strong> how fast the energy dies away. It gives reverberation
        times and clarity figures.
      </li>
    </ul>

    <ManualDiagram
      :chart="measureFlow"
      label="Flowchart: play a test signal, capture the output, deconvolve, inverse FFT to get the impulse response. The sweep gate deletes the harmonic packets. The harmonics view reads those packets. Your gate keeps a window around the peak. The decay views, step response and energy decay read the sweep-gated impulse."
      caption="From the test signal to the seven views."
    />

    <p>
      <strong>Single</strong> and <strong>Stop</strong> are the only two run buttons. Every other
      measurement screen also offers <strong>Run</strong>. The impulse screen does not, on purpose. One
      pass is a sweep of a second or more. It also includes a deconvolution. If a decay view is open,
      it recomputes a whole surface too. Each new pass replaces the picture you were reading. Both
      buttons sit in the bar at the top, beside the measurement's name.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-line-level')">
        a line-level DUT
      </button>
      ·
      <button type="button" class="manual-link" @click="showPage('wiring-loopback')">
        loopback
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>Impulse</td><td>A very short, sharp signal. Think of a click.</td></tr>
        <tr>
          <td>Impulse response</td>
          <td>What the DUT outputs after one impulse. Its shape tells you how the DUT behaves.</td>
        </tr>
        <tr>
          <td>Deconvolution</td>
          <td>A calculation that works out the impulse response from a long test signal and the DUT's output.</td>
        </tr>
        <tr>
          <td>Sweep (chirp)</td>
          <td>A tone that glides from a low frequency to a high one.</td>
        </tr>
        <tr>
          <td>PN</td>
          <td>Periodic noise. Noise that repeats exactly once per record.</td>
        </tr>
        <tr>
          <td>Record</td>
          <td>One captured stretch of signal. Here one record holds exactly one sweep or one noise period.</td>
        </tr>
        <tr>
          <td>FFT, bin</td>
          <td>
            An FFT splits a record into the frequencies it contains. A bin is one narrow slot of the
            result. Its width is the sample rate divided by the record length. See
            <button type="button" class="manual-link" @click="showPage('fft-spectrum')">FFT analysis</button>.
          </td>
        </tr>
        <tr>
          <td>Sample rate, Nyquist</td>
          <td>
            The sample rate is how many samples per second the analyzer takes. Nyquist is half of it.
            It is the highest frequency the analyzer can capture.
          </td>
        </tr>
        <tr>
          <td>Gate</td>
          <td>A window that keeps one part of the impulse response and cuts the rest.</td>
        </tr>
        <tr>
          <td>Reflection</td>
          <td>A late, weaker copy of the sound. It comes, for example, off a wall or a cabinet edge.</td>
        </tr>
        <tr>
          <td>Resonance</td>
          <td>A frequency at which the DUT rings. It keeps sounding after the signal has stopped.</td>
        </tr>
        <tr>
          <td>Decay</td>
          <td>How a sound fades away after the signal stops.</td>
        </tr>
        <tr>
          <td>Harmonic</td>
          <td>A tone the DUT adds at exactly 2, 3, 4 … times the frequency you played.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>A score from 0 to 1. It says how well the output follows the input. 1 is perfect.</td>
        </tr>
        <tr>
          <td>dB, dBV, dBc</td>
          <td>
            A decibel (dB) is a ratio on a log scale. dBV is a level in dB against 1 volt rms.
            dBc is a level in dB against the fundamental, the tone you played.
          </td>
        </tr>
        <tr>
          <td>Window</td>
          <td>A taper that fades a record in and out. It keeps an FFT tidy.</td>
        </tr>
        <tr>
          <td>Octave band</td>
          <td>A slice of the spectrum one octave wide. The next band starts at twice the frequency.</td>
        </tr>
        <tr>
          <td>RT60</td>
          <td>Reverberation time. How long a sound takes to fall by 60 dB.</td>
        </tr>
      </tbody>
    </table>

    <h2>Measure an impulse response</h2>
    <ol>
      <li>Wire the DUT. Use the wiring pages linked above.</li>
      <li>
        Select an impulse response measurement in the sidebar. Or press <strong>New measurement</strong>
        and pick <strong>Impulse response</strong>.
      </li>
      <li>
        Open <strong>Setup</strong> then <strong>Stimulus</strong>. Set the level, the
        <strong>Frequency span (Hz)</strong>, the <strong>Resolution (Hz)</strong> and the
        <strong>Signal</strong>.
      </li>
      <li>
        Open <strong>Gate</strong>. Set how much of the impulse to keep before and after the peak.
        Watch the figure at the foot of the panel. It says the lowest frequency the gate can describe.
      </li>
      <li>Press <strong>Single</strong>. The status strip counts the records as they arrive.</li>
      <li>
        Pick a view in the <strong>View</strong> list on the chart's toolbar. Start with
        <strong>Impulse response</strong>.
      </li>
      <li>
        Read the figures in the drawer under the chart. Open the <strong>Measurement</strong> and
        <strong>Acoustics</strong> tabs.
      </li>
      <li>Press <strong>Save impulse result</strong> to keep the run.</li>
    </ol>
    <p>
      A new measurement opens on <strong>Pink PN</strong>, not on the sweep. Pink PN is ARTA's
      choice for acoustic work. To read harmonic distortion, change <strong>Signal</strong> to
      <strong>Sweep (chirp)</strong>. The <strong>Harmonics</strong> section then appears.
    </p>

    <h2>The screen</h2>
    <p>
      The settings are on the icon rail at the left of the chart. Each button opens a panel over the
      chart. You can also pin a panel beside the chart. <strong>Alt+1</strong> to <strong>Alt+6</strong>
      open the six buttons in order. (Configuration lets you switch the modifier to Ctrl.)
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Group</th><th>Button</th><th>What it holds</th></tr>
      </thead>
      <tbody>
        <tr>
          <td rowspan="3">Setup</td>
          <td>Stimulus</td>
          <td>
            The sweep or the noise, its level and its length. The <strong>Harmonics</strong> section
            sits under it when the signal can extract harmonics.
          </td>
        </tr>
        <tr><td>Gate</td><td>How much of the impulse to keep. Also the smoothing.</td></tr>
        <tr><td>Reference</td><td>What the output is divided by.</td></tr>
        <tr>
          <td rowspan="3">View</td>
          <td>Decay</td>
          <td>
            The analysis behind the two decay surfaces. On the other views it only says where it
            applies.
          </td>
        </tr>
        <tr><td>Range</td><td>Every axis window of the view on screen.</td></tr>
        <tr><td>Display</td><td>Which view, and how it is drawn.</td></tr>
      </tbody>
    </table>

    <ManualShot
      shot="impulse-panel-stimulus"
      :width="1300"
      :height="820"
      alt="The impulse response screen on a new measurement, with the Stimulus panel open over the chart."
      caption="The Stimulus panel on a new measurement. It opens on Pink PN."
    />

    <h3>The chart card</h3>
    <p>The chart card has three rows above the plot.</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Row</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Status strip</td>
          <td>
            <ul>
              <li>Which record is being taken, and how long is left.</li>
              <li>At the right: the bin width, the generator level and what the gate resolves.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Toolbar</td>
          <td>
            <ul>
              <li>
                Chips for the run on screen: <strong>Gate</strong> and <strong>Resolved</strong>
                (amber on the gated response, where it decides how far down the curve means anything).
              </li>
              <li>
                <strong>Polarity</strong>: Normal (green), Inverted (red) or Unclear (grey). See
                <em>Polarity check</em> below.
              </li>
              <li>
                On a decay view: the <strong>CSD</strong> transform or the <strong>Burst</strong>
                resolution, and the <strong>Full depth</strong> limit.
              </li>
              <li>
                On the step response and the energy decay: the main readings, as chips.
              </li>
              <li><strong>DUT delay</strong>, when the reference was measured.</li>
              <li>The view list.</li>
              <li>
                On the curve views: <strong>Autofit</strong>, <strong>Set axis</strong> and the zoom
                buttons. On a decay surface: the <strong>3D view</strong> popover instead.
              </li>
              <li>
                <strong>View</strong> (line style, and what the view draws) and the expand button.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Legend row</td>
          <td>
            <ul>
              <li>Gated response: <strong>Gated response</strong>, <strong>Phase</strong> and <strong>Coherence</strong>.</li>
              <li>Harmonics: one chip per order, <strong>H2</strong> to <strong>H5</strong>.</li>
              <li>Impulse response: <strong>Impulse</strong> and <strong>Normalised (dB re peak)</strong>.</li>
              <li>Step response: <strong>Step response</strong>.</li>
              <li>Energy decay: <strong>Decay</strong>, <strong>Fit</strong>, <strong>Broadband</strong> and one chip per octave.</li>
              <li>Decay surfaces: a <strong>Draw</strong> row with the chart type and the mesh lines.</li>
              <li>After them, one chip per stored result. A cursor note sits at the far right.</li>
              <li>
                On every view but the decay surfaces, click the small line sample at the start of a chip to
                change that line for this measurement only. The gated response, its phase and coherence, the
                impulse, step and decay line and the fit take a colour and a style. A harmonic order takes a
                colour. A stored result takes a colour on the gated response, as on the frequency response
                screen, and a style on the other views, keeping its line's colour there. The bench's own are set in <a href="#" @click.prevent="showPage('settings')">Configuration ▸ Chart lines</a>.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The estimate under the settings counts four things: the capture delay, the probes before the
      first record, the record thrown away after the stimulus change and one record per average. Once
      two records have been taken, the status bar adds how long is left. It measures that from how long
      the records really took.
    </p>

    <h3>The results drawer</h3>
    <p>
      Under the chart sits the results drawer. It has five tabs: <strong>Measurement</strong>,
      <strong>Acoustics</strong>, <strong>Annotations</strong>, <strong>Notes</strong> and
      <strong>History</strong>. Each is described below.
    </p>

    <h2>Stimulus panel (Measurement settings)</h2>
    <p>
      This panel is titled <strong>Measurement settings</strong>. The first figure under each control
      is the default for a new measurement.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Set generator by</td>
          <td>
            <p>Chooses how you state the level:</p>
            <ul>
              <li><strong>Input voltage</strong> plays the level you type.</li>
              <li>
                <strong>Output voltage</strong> and <strong>Output power</strong> probe the DUT first.
                They then set the generator so that much comes out of the DUT.
              </li>
            </ul>
            <p>Default: Output voltage.</p>
          </td>
        </tr>
        <tr>
          <td>Amplitude (Power)</td>
          <td>
            The level. The label reads <strong>Power</strong> in Output power mode. Default: 0 dBV.
          </td>
        </tr>
        <tr>
          <td>Unit</td>
          <td>
            The voltage modes offer <strong>dBV</strong>, <strong>V</strong> and <strong>mV</strong>.
            The power mode offers <strong>W</strong> and <strong>mW</strong>. Each mode remembers its own
            value and unit.
          </td>
        </tr>
        <tr>
          <td>Load (Ω)</td>
          <td>
            Only in Output power mode. The analyzer works out the voltage from the power and the
            load. The footer then shows the target, for example "Target 0.894 V rms into 8 Ω".
          </td>
        </tr>
        <tr>
          <td>Frequency span (Hz)</td>
          <td>
            <p>The highest frequency measured. The sample rate is twice this.</p>
            <ul>
              <li>A wider span costs no extra time. Only the resolution does.</li>
              <li>The list holds only the spans your analyzer can run.</li>
              <li>The options are 24000, 48000, 96000 and 192000. Default: 96000.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Resolution (Hz)</td>
          <td>
            <p>
              The bin width: <strong>1.46</strong>, <strong>0.73</strong> or <strong>0.37</strong>. It
              also sets the length of the sweep.
            </p>
            <ul>
              <li>A longer sweep pushes the distortion packets further apart.</li>
              <li>That allows a wider gate.</li>
            </ul>
            <p>Default: 0.73.</p>
          </td>
        </tr>
        <tr>
          <td>Signal</td>
          <td>
            <p>What to play:</p>
            <ul>
              <li><strong>Sweep (chirp)</strong></li>
              <li><strong>Pink PN</strong> (the default)</li>
              <li><strong>White PN</strong></li>
              <li><strong>Male PN [2011]</strong>, <strong>Female PN [2011]</strong> and <strong>Male PN [2020]</strong></li>
            </ul>
            <p>
              A line under the list says what the choice costs. Only the sweep can separate the
              DUT's distortion. The
              <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a>
              page lists what each signal is for.
            </p>
          </td>
        </tr>
        <tr>
          <td>Chirp start (Hz)</td>
          <td>
            <p>Shown for the sweep only. Where the sweep starts.</p>
            <ul>
              <li>Allowed: 0.5 to 1000 Hz. Default: 2 Hz.</li>
              <li>It must be at least a decade below where the sweep ends.</li>
              <li>The reported band starts 25 % above this value.</li>
              <li>
                An AC-coupled analyzer cannot play very low tones. The panel then says the server
                raises the start.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Noise cut-off (Hz)</td>
          <td>
            <p>Shown for Pink PN and the three speech signals. Not shown for White PN.</p>
            <ul>
              <li>Below this frequency the noise is flat. Above it, the noise follows its own slope.</li>
              <li>
                Pure 1/f noise keeps rising towards DC. That wastes DAC headroom and sends DC into
                the DUT.
              </li>
              <li>Allowed: 1 to 1000 Hz. Default: 5 Hz.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Averages</td>
          <td>
            How many sweeps to average, from 1 to 20. Default: 4. Coherence only means something from
            two upward.
          </td>
        </tr>
        <tr>
          <td>Correct for clock drift</td>
          <td>
            <p>
              Shown only for the sweep, on a bench with a stored
              <a href="#" @click.prevent="showPage('clock-drift')">clock drift</a> figure.
            </p>
            <ul>
              <li>
                On a bench built from <em>two</em> sound cards, the two crystals put a delay ramp on a
                deconvolved chirp. It smears the impulse and tilts its phase.
              </li>
              <li>This setting removes that ramp. It leaves the magnitude alone.</li>
              <li>
                The line under it also says whether the run on screen still shows any drift. That is how
                a stored figure that has gone out of date announces itself.
              </li>
              <li>The clock drift page says what it does and what it is worth.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      The footer of the panel prints the analysis. An example:
      <code>Analysis 192 kHz · 262144 pts · 0.73 Hz/bin · 1.37 s/record</code>. It also shows a time
      estimate for one pass, for example 8.9 s. A red line names anything that stops the run. Examples are a level above the generator's ceiling, a bad average count and a start frequency out of range.
    </p>
    <p>
      An output-referred run stops if the DUT comes back well short of the level you asked for. The
      frequency response page explains
      <button type="button" class="manual-link" @click="showPage('frequency-response')">how that works</button>.
    </p>

    <h3>Harmonics section</h3>
    <p>
      This section appears under <strong>Sweep (chirp)</strong> only. No noise signal offers it. The
      <em>Harmonic distortion</em> section below says why.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Extract harmonic distortion</td>
          <td>
            Tick it to read the distortion from the same sweep. It costs nothing extra. The measurement
            is already made.
          </td>
        </tr>
        <tr>
          <td>Up to</td>
          <td>
            The highest order to read: <strong>H2</strong> to <strong>H5</strong>. Default: H5. A line
            under it says where the last curve ends. For example, H5 ends at a fifth of the highest
            usable frequency.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Why gate an impulse response</h2>
    <p>
      Everything a DUT does arrives at a different time. The direct sound comes first. A reflection off a
      wall, a cabinet edge or a cable mismatch arrives later, as a second, smaller impulse. Cut the impulse
      response to a window around the first arrival and you throw the later ones away. What remains is the
      DUT without them. That is an anechoic measurement made in an ordinary room.
    </p>

    <h3>What it costs, and the one number to read</h3>
    <p>
      A gate of <em>T</em> seconds cannot resolve anything narrower than 1/<em>T</em> hertz. A 5 ms gate
      says <strong>nothing below about 200 Hz</strong>, however smooth and convincing the curve looks down
      there.
    </p>
    <ul>
      <li>
        The <strong>Gate</strong> panel prints that limit as you change the window. The same figure
        appears as the <strong>Resolved</strong> chip on the toolbar.
      </li>
      <li>
        On the <strong>Gated response</strong> view the <strong>Resolved</strong> chip turns amber. It is
        the difference between a measurement and a picture.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>
          Your gate does not change the curves on the Gated response view. It shapes the Impulse response
          view and the Resolved figure.
        </strong>
      </p>
    </div>
    <p>
      The Gated response curves come out of the estimator with the sweep gate applied. That gate keeps a far
      longer stretch of the record. So those curves still include a reflection. On the simulator's
      loudspeaker, gates of +20 ms and +2.5 ms gave the same magnitude to three decimals. At 1 kHz
      both read −15.171 dBV. The Smoothing setting does change those curves. The Gated response example
      below shows the two runs lying on top of each other. The limit above is a fact about the gated impulse.
      Cut an impulse to <em>T</em> seconds and take its spectrum yourself. You cannot resolve anything below
      1/<em>T</em> hertz.
    </p>
    <p>
      So the gate is a trade, and both ends of it are real. It must be long enough to reach the frequencies
      you care about. It must be short enough to exclude the first reflection. For a loudspeaker, the
      reflection usually decides. The panel prints how far a reflection can travel and still fall inside
      the gate. Sound covers about 34 cm per millisecond.
    </p>

    <h3>The other gate, which is not this one</h3>
    <p>
      There is a second gate that you never set. Deconvolving a sweep recovers the DUT's harmonic
      distortion as separate packets that sit <em>ahead</em> of the impulse. A gate fixed by the sweep's own
      geometry deletes them. Your gate is always a subset of it.
    </p>
    <ul>
      <li>The widest values allowed are printed beside the fields.</li>
      <li>
        A run that asks for more is refused. It is not quietly clamped. A clamped run would report settings
        you did not choose.
      </li>
    </ul>
    <p>
      A <strong>noise</strong> stimulus makes no packets. So there is nothing for that gate to delete. Your
      gate may reach back as far as half the record. At the usual settings that is more than ten times what a
      sweep allows. The widest values beside the fields follow the stimulus you pick.
    </p>

    <ManualDiagram
      :chart="gateFlow"
      label="Flowchart: the whole record goes through the sweep gate, which is fixed by the sweep. Your gate sits inside it and feeds the impulse response view and the Resolved figure. The decay surfaces, the step response and the energy decay read the sweep-gated impulse."
      caption="The two gates, and what each one feeds."
    />

    <h2>Gate panel</h2>
    <p>
      The panel says what it does: how much of the impulse response to keep either side of the peak.
      Everything outside the gate is cut. So is every frequency the remaining window is too short to
      resolve.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Before (ms)</td>
          <td>
            <p>Kept before the impulse. Default: 1 ms. The minimum is 0.05.</p>
            <p>A band-limited impulse rings before itself. So this is not zero.</p>
          </td>
        </tr>
        <tr>
          <td>After (ms)</td>
          <td>
            <p>Kept after the impulse. Default: 20 ms.</p>
            <p>This decides the lowest frequency that the gated impulse can describe.</p>
          </td>
        </tr>
        <tr>
          <td>Gate window</td>
          <td>
            <p>How the gate's edges are tapered:</p>
            <ul>
              <li><strong>Rectangular (bare cut)</strong></li>
              <li><strong>Hann</strong> (the default)</li>
              <li><strong>Blackman-Harris</strong></li>
              <li><strong>Kaiser 5</strong> and <strong>Kaiser 7</strong></li>
            </ul>
            <p>
              Rectangular is a bare cut. Use it to isolate a reflection exactly. The tapered windows trade a
              little time resolution for less ringing across the spectrum.
            </p>
          </td>
        </tr>
        <tr>
          <td>Smoothing</td>
          <td>
            <p>Smoothing applied to the gated magnitude curve.</p>
            <ul>
              <li>The choices are <strong>None</strong>, <strong>1/69 (min)</strong>, 1/48, 1/24, 1/12, 1/6 and <strong>1/3 (max)</strong>.</li>
              <li>The number is the width as a fraction of an octave. Default: 1/24.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p>The foot of the panel prints two lines:</p>
    <ul>
      <li>
        <em>Reflections out to … m of extra path are inside the gate · widest here: … / … ms.</em> The widest
        figures follow the stimulus.
      </li>
      <li>
        An amber line: <strong>Nothing below ≈ … Hz is real at this gate length.</strong> That is the number
        this whole panel exists to make visible.
      </li>
    </ul>
        <p>
      A red line appears if the gate is not allowed. It says the gate must keep something before or after the
      impulse. It also says when the gate is wider than the sweep gate allows, and quotes the widest values.
    </p>
    <ManualShot
      shot="impulse-panel-gate"
      :width="1300"
      :height="820"
      alt="The Gate panel with Before 1 ms, After 20 ms, Hann window and 1/24 smoothing, and the amber line saying nothing below about 48 Hz is real."
      caption="The Gate panel on a new measurement."
    />

    <h2>Reference panel</h2>
    <p>
      The <strong>Divide by</strong> list decides what the captured response is divided by. That decides
      what the result is a response <em>of</em>.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Choice</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>None (the generated sweep)</td>
          <td>
            <p>
              Measures against the generated sweep. The result includes the analyzer's own converters
              and filters.
            </p>
            <p>This is the default.</p>
          </td>
        </tr>
        <tr>
          <td>Right input channel</td>
          <td>
            <ul>
              <li>
                Feed the same signal back to the right input. The app measures the left input relative
                to it.
              </li>
              <li>The generator and the cabling divide out.</li>
              <li>The reported delay becomes the DUT's own delay.</li>
              <li>Nothing on the analyzer's input side is cancelled.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Stored loopback calibration</td>
          <td>
            <p>
              Divides out a stored impulse response of the analyzer itself. It matters most at the band
              edges. There the analyzer's anti-alias filter would otherwise read as DUT roll-off.
            </p>
            <ul>
              <li>Pick one in the <strong>Calibration</strong> list, or capture a new one (see below).</li>
              <li>
                A calibration is tied to the sample rate it was taken at. You cannot use it at another
                rate.
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="manual-note">
      <p>
        Under <strong>Right input channel</strong>, the app checks that the right input
        <em>is</em> carrying something. It says underneath how much signal arrives against that
        channel's own noise.
      </p>
      <ul>
        <li>
          Dividing by an unconnected input gives a response, a phase and a delay that look plausible and
          mean nothing.
        </li>
        <li>
          A reading below about 20 dB turns amber. The message names both ways out.
        </li>
        <li>A real reference tap reads 60 dB and better.</li>
      </ul>
      <p>
        The frequency response page explains
        <button type="button" class="manual-link" @click="showPage('frequency-response')">
          how that is measured
        </button>
        and what it cannot catch.
      </p>
    </div>

        <ManualShot
      shot="impulse-panel-reference"
      :width="1300"
      :height="820"
      alt="The Reference panel with Divide by set to None (the generated sweep)."
      caption="The Reference panel. Divide by opens on None."
    />

    <h3>Capture new loopback…</h3>
    <p>
      This button appears under <strong>Stored loopback calibration</strong>. It opens the dialog
      <strong>Capture a loopback calibration</strong>.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          Patch the generator output straight to the analyzer input, with the DUT out of the path.
          Captured through a DUT, the calibration would divide the DUT out of every later measurement.
        </strong>
      </p>
    </div>
    <ol>
      <li>Patch the generator output straight to the analyzer input. Leave the DUT out.</li>
      <li>
        Press <strong>Capture new loopback…</strong>. Fill in the dialog. It opens with the span,
        resolution and chirp start of the run you set up.
        <ul>
          <li><strong>Name:</strong> the default is "Bench loopback".</li>
          <li><strong>Frequency span (Hz)</strong> and <strong>Resolution (Hz)</strong>.</li>
          <li>
            <strong>Generator (dBV):</strong> the default is −20. Pick a level low enough not to clip
            the input and high enough to sit well above the noise.
          </li>
          <li>
            <strong>Averages:</strong> at least 4, at most 10. The calibration is divided into every
            measurement that uses it. Its own noise therefore lands in all of them.
          </li>
        </ul>
      </li>
      <li>
        Press <strong>Capture</strong>. The button reads <strong>Capturing…</strong> until it finishes.
      </li>
    </ol>
    <p>
      The dialog also lists your <strong>Stored calibrations</strong>, with their sample rate and length.
      The <strong>✕</strong> beside each one deletes it.
    </p>
    <ul>
      <li>
        The app refuses a capture that does not look like a straight wire. The median gain must be
        within 3 dB of unity. The worst coherence must reach 0.99. A calibration captured through the DUT
        would divide the DUT out.
      </li>
      <li>
        A successful capture selects the new calibration and switches <strong>Divide by</strong> to it.
        You went to the trouble of patching the cables. Leaving the list on None would make the next
        run ignore it.
      </li>
      <li>
        Capturing leaves the measurement on screen where it was. The loopback is stored as a
        calibration. It is never stored as this measurement's result.
      </li>
      <li>
        A calibration belongs to the analyzer that took it. If you import a measurement from another
        bench, the panel says the calibration is not on this bench. Stored results are already
        corrected. To run it again, pick or capture a calibration here.
      </li>
    </ul>

    <h2>Harmonic distortion</h2>
    <p>
      <strong>Only a sweep can measure this.</strong> No noise signal offers the Harmonics section.
      Noise excites every bin at once. Its distortion comes back spread evenly over the record as a
      raised floor, not as packets at known places.
    </p>
    <p>
      On a run made with any PN signal, the <strong>Harmonics</strong> view has nothing to draw. Its
      <strong>Autofit</strong> button is disabled. The view and the line above the chart say which signal
      the run played and what to measure instead. This is not a fault. Nothing is missing from the
      measurement itself.
    </p>
    <p>
      The distortion packets that the gate discards are a measurement in their own right. Reading them
      costs nothing extra. The sweep is already made. Each curve shows one harmonic order against the
      <strong>fundamental</strong> that produced it. The level is in dB relative to the response at that
      same fundamental.
    </p>
    <p>
      Each order stops at its own frequency. That is not an omission. The stimulus has no energy above
      the sweep's top. So the k-th harmonic can only be seen for fundamentals up to that top divided by
      k. The fifth-harmonic curve therefore ends at a fifth of the span. The legend prints where each
      one stops.
    </p>

    <h2>Warnings while a run is going</h2>
    <h3>A break in the audio stream</h3>
    <ul>
      <li>
        The app checks every record for audio lost while it was captured. A dropped transfer that the
        analyzer could not recover splices the record. Every figure then looks plausible but is wrong.
      </li>
      <li>
        A record that broke is measured again, once. That costs nothing when nothing breaks.
      </li>
      <li>
        If the retake breaks too, the app keeps the record. The amber line under the chart names it. So
        a curve with a point you should not lean on says which one.
      </li>
      <li>
        The short captures made before the run are checked the same way. They choose the input range
        and, where the run solves one, the generator level. A spliced capture gives a wrong level, not
        a noisy one.
      </li>
    </ul>

    <h3>The amber line under the chart</h3>
    <p>
      Anything you must know before believing the run is one amber line under the chart. Examples: a
      start frequency raised to the analyzer's own floor, or a record that broke on its retake.
    </p>
    <ul>
      <li>It appears while the run is still going, not only after you press Stop.</li>
      <li>It belongs to that run. A new run clears it.</li>
      <li><strong>Saving keeps it.</strong> A stored result carries its run's line.</li>
      <li>
        The CSV writes it as a <code># warning:</code> line at the top. A report prints it as a
        <em>Run warning</em> callout between the settings and the readings.
      </li>
    </ul>
    <p>
      So a curve measured with a caveat never prints or exports as a clean one.
    </p>

    <h2>The views</h2>
    <p>
      Choose the view in the <strong>View</strong> list on the chart toolbar. The
      <strong>Display</strong> panel has the same list. Which controls the Display panel shows depends on
      the view.
    </p>

    <h3>Impulse response</h3>
    <ul>
      <li>
        It draws the gated impulse on a linear time axis. The impulse sits at t = 0. It is the only chart
        in the app whose x axis is not frequency.
      </li>
      <li>
        A reflection reads as a second spike. Its distance from the origin is the extra path it
        travelled.
      </li>
      <li>
        In volts you can see polarity. A reflection that flips sign shows up as a spike that points down.
      </li>
      <li>
        The vertical axis is labelled <strong>Volts</strong> (or <strong>Millivolts</strong>). The values
        are really the DUT's gain per sample: output per unit input. For a linear DUT they do not
        change with the generator level.
      </li>
      <li>
        <strong>Normalised (dB re peak)</strong> switches to dB below the peak. That is easier for
        reading a decay.
      </li>
      <li>
        Checking a saved run in History draws its waveform in its own dash pattern. The overlay uses the
        measurement's own time columns. So checking one on never changes the live curve.
      </li>
      <li>
        A stored run gated <em>wider</em> than the current one keeps its extra span. The live trace is
        simply absent there.
      </li>
      <li>
        In <strong>Normalised</strong>, each curve is dB below <em>its own</em> peak. That lets you
        compare two decays. The louder run does not just sit above the quieter one.
      </li>
      <li>The waveform's overlays carry no min/max band. That stays with the measurement you are reading.</li>
    </ul>

    <h3>Gated response</h3>
    <p>
      This view draws the magnitude and phase of the impulse. It uses the same chart as the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a>.
    </p>
    <ul>
      <li>
        The curves are cut with the sweep gate, not with your gate. Changing <strong>Before</strong>,
        <strong>After</strong> or <strong>Gate window</strong> does not change them. <strong>Smoothing</strong>
        does.
      </li>
      <li>
        The <strong>Delay</strong> list offers <strong>None</strong>, <strong>Group delay</strong> and
        <strong>Phase delay</strong>. The delay curve sits on a right-hand axis.
      </li>
      <li>
        <strong>Delay top</strong> and <strong>Delay bottom</strong> set that axis, in µs or ms.
        <strong>Autofit</strong> sizes them along with the level and phase windows.
      </li>
      <li>
        The curves show the physical delay only with <strong>Right input channel</strong> as the
        reference.
      </li>
      <li>
        Against the generated sweep, the bulk delay went out with the record's arbitrary start point.
        What remains is the excess delay.
      </li>
      <li>
        The <strong>Phase</strong> and <strong>Coherence</strong> boxes (and legend chips) switch those
        curves on. Both start off. Coherence only means something from two averages upward. A single
        record always reads 1.
      </li>
    </ul>
    <p>
      The frequency response page explains what group delay and phase delay mean.
    </p>

    <h3>Harmonics</h3>
    <p>This view draws the distortion curves described above.</p>
    <ul>
      <li>
        <strong>Curves</strong> has a checkbox per order, <strong>H2</strong> to <strong>H5</strong>.
        Each carries the colour its line is drawn in.
      </li>
      <li>
        Switching one off takes it off the chart. It leaves the legend and a report's picture too. That
        is how you read one order against the noise floor. It is also how you compare the same order
        across several checked runs.
      </li>
      <li>The choice is a display setting. It is saved with the measurement.</li>
      <li>
        All four are offered whatever the run extracted. A run whose <strong>Up to</strong> was lower
        has no curve for the higher orders. The chart's legend says which orders it holds.
      </li>
      <li><strong>Data points</strong> marks the measured points on each curve.</li>
      <li>
        Checking a saved run draws its distortion curves too. Each order keeps its own colour, so H3 is
        the same colour in every run. The dash pattern says which run it is.
      </li>
    </ul>

    <h3>Overlays on the three curve views</h3>
    <p>
      Checking a saved run in <strong>History</strong> overlays it on <strong>Impulse response</strong>,
      <strong>Gated response</strong> and <strong>Harmonics</strong>. The stored gated magnitude and
      phase appear on the gated response. On the waveform each run gets its own dash pattern and keeps the
      trace colour. On the gated response each run gets a colour of its own, as on the frequency response
      screen; its chip on the legend row shows that colour.
    </p>
    <p>
      The two decay surfaces cannot show two runs at once. The step response and the energy decay can.
      Both are described below.
    </p>

    <h3>Autofit and Set axis</h3>
    <p>
      <strong>Autofit</strong> is the one button for the chart in every other view. It sizes the level
      axis to everything drawn, overlays included.
    </p>
    <ul>
      <li>
        This matters on the gated response. A stored amplifier run can sit tens of dB above a window
        left at 0 dB. It would otherwise be off the top of the plot.
      </li>
      <li>
        It also sets the horizontal window. On the impulse it sets the measured gate. On
        Harmonics it sets the band the curves cover.
      </li>
      <li>
        It sits on the chart toolbar, beside <strong>Set axis</strong>.
      </li>
    </ul>
    <p>
      <strong>Set axis</strong> types the same windows in a popover.
    </p>
    <ul>
      <li>It takes time in milliseconds on the impulse. A negative time is before the peak.</li>
      <li>It takes frequency on the gated response and on Harmonics. It rounds out to whole hertz.</li>
      <li>
        It takes a level (<strong>Top</strong> and <strong>Bottom</strong>) where the view has a typed
        level. The impulse in volts does not. It fits its own.
      </li>
      <li><strong>Fit all</strong> fits the window to everything drawn.</li>
      <li>
        The popover opens on the window on screen. So zoom first, then press <strong>Apply</strong> to
        keep the zoom.
      </li>
    </ul>
    <p>
      On the step response and the energy decay, Set axis zooms the chart.
    </p>

    <h2>Polarity check</h2>
    <p>
      The polarity check answers one question: does the DUT pass a push as a push, or turn it into a
      pull? A DUT that inverts flips every waveform upside down. You cannot hear that on one speaker
      alone. But two speakers wired in opposite polarity cancel each other's bass, and a tweeter wired
      the wrong way round against its woofer leaves a hole at the crossover.
    </p>
    <p>
      Every impulse measurement reads it. You do not need a separate test signal. The reading is on the
      chart card as a <strong>Polarity</strong> chip, on the <strong>Measurement</strong> tab and in a
      report.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Normal</td>
          <td>The impulse's largest swing is positive. A positive-going input comes out positive-going.</td>
        </tr>
        <tr>
          <td>Inverted</td>
          <td>The largest swing is negative. A positive-going input comes out negative-going.</td>
        </tr>
        <tr>
          <td>Unclear</td>
          <td>
            The impulse swings both ways by nearly as much: the smaller swing is 70 % or more of the larger.
            A ringing DUT does this, for example a sharp band-pass or a tweeter on its own. Which swing comes
            out largest then depends on the gate and the noise, so the app does not quote a sign.
          </td>
        </tr>
      </tbody>
    </table>
    <p>Things to know:</p>
    <ul>
      <li>
        The reading is of the left input, the one the chart draws. Measure each channel of a stereo DUT
        in turn.
      </li>
      <li>
        It is read from the impulse in volts, before any dB view. The dB view hides the sign, so look at
        the volts view to see the spike itself.
      </li>
      <li>
        A delay does not matter. A DSP with 12 ms of latency still reads its polarity, because the app
        finds the impulse wherever it lands.
      </li>
      <li>
        With <strong>Reference</strong> set to the generated sweep, the result includes the analyzer's
        own path. A QA403's path does not invert, so the reading is the DUT's. With a sound card, measure
        a loopback first: if the loopback reads Inverted, the card itself inverts.
      </li>
      <li>
        A loudspeaker measured with a microphone often reads Unclear. The tweeter, the woofer and the room
        each add a swing of their own. Measure close to one driver for a clear reading.
      </li>
    </ul>
    <p>
      On the simulator, with the level set as <strong>Generator voltage</strong>:
    </p>
    <ul>
      <li><strong>Inverting stage</strong> reads <strong>Inverted</strong>, its opposite swing under 1 %.</li>
      <li>
        <strong>Bandpass</strong> (Q 20) reads <strong>Unclear</strong>. Its ring swings back 90 % as
        far as it swung out.
      </li>
      <li>
        Every other linear model reads <strong>Normal</strong>. The opposite swing ranges from under 1 %
        (Straight wire, Phono stage, and Marginally stable, whose flat path outweighs its resonance) to
        41 % (Elliptic LP, the filter that rings most).
      </li>
    </ul>

    <h2>Step response and energy decay</h2>
    <p>
      Two more views read the measured impulse a different way: <strong>Step response</strong> and
      <strong>Energy decay (RT60)</strong>.
    </p>
    <ul>
      <li>
        The analyzer computes both from the full-resolution impulse. It never uses the drawn columns.
      </li>
      <li>It computes them on demand. So neither one measures again.</li>
      <li>
        Both draw as curves. The live run is solid. Every ticked <strong>History</strong> item gets its
        own dash and uses its own stored impulse.
      </li>
      <li>
        The figures are on the chart card and in the drawer's <strong>Acoustics</strong> tab. A report
        prints the same figures in the same words.
      </li>
    </ul>

    <h3>Step response</h3>
    <p>
      The step response is the running sum of the impulse. It shows what the DUT's output does when its
      input steps from zero to one. It is scaled as output per unit input. A unity-gain DUT settles at
      <strong>1</strong>. An inverting DUT settles at <strong>−1</strong>. An <em>Ext. gain</em> in the
      status bar scales it, like every other level.
    </p>
    <p>The card and the tab read four things off it:</p>
    <ul>
      <li>
        <strong>Settled level.</strong> It is marked <em>inverting</em> when it is negative.
      </li>
      <li>
        <strong>Rise time · 10–90 %.</strong> How long the step takes to go from 10 % to 90 % of the
        settled level.
      </li>
      <li><strong>Overshoot.</strong> How far the step goes past the settled level.</li>
      <li>
        <strong>Settling · ±2 %.</strong> The time from the 50 % crossing until the step stays within
        ±2 % of the settled level.
      </li>
    </ul>
    <p>
      The Acoustics tab draws the step next to these figures. The step is normalised to its settled
      level, around its edge. The rise, the overshoot and the ±2 % band are marked. The plot is the
      analyzer's own trace. So it shows exactly what the figures were read from.
    </p>
    <p>
      A figure the step cannot support shows as a dash. The reason sits under it. One reason reads <em>does not settle within</em> the stretch it was read over.
    </p>

    <h4>The figures are read only near the impulse</h4>
    <p>
      This is not a choice. The stimulus never reaches DC. Below its lowest frequency, the measurement
      knows nothing. So the step droops back towards zero on that time scale, whatever the DUT does. A
      DC-coupled amplifier droops too.
    </p>
    <ul>
      <li>
        The readings are taken only as far as <em>Read over</em> says. There the droop is under 5 %.
      </li>
      <li>That is 4 ms for a chirp starting at 2 Hz. It is 1.6 ms for a pink noise cut off at 5 Hz.</li>
      <li>
        Rise, overshoot and settling are fast events. They sit well inside that window.
      </li>
      <li>
        The slow tail of the curve is drawn so you can see the droop. It is not a reading of the DUT.
      </li>
    </ul>
    <p>
      On the simulator's fifth-order Butterworth, the overshoot reads 12.9 %. The textbook figure is
      12.8 %.
    </p>

    <h3>Energy decay (RT60)</h3>
    <p>
      This view uses Schroeder's backward integral of the squared impulse. At each moment it shows how
      much of the energy is still to come, in dB from the onset. A clean exponential decay is a straight
      line on it.
    </p>
    <p>
      The reverberation times are straight-line fits to stretches of that curve. Each fit is extended
      to 60 dB:
    </p>
    <ul>
      <li><strong>EDT</strong> (early decay time): the first 10 dB. It is what the ear hears as reverberance.</li>
      <li><strong>T20</strong>: the stretch from −5 to −25 dB.</li>
      <li><strong>T30</strong>: the stretch from −5 to −35 dB. It is drawn dashed over the curve.</li>
    </ul>
    <p>Beside them are four more figures:</p>
    <ul>
      <li><strong>C50</strong> and <strong>C80</strong>: the first 50 or 80 ms against the rest. They suit speech and music.</li>
      <li><strong>D50</strong>: the first 50 ms as a share of all the energy.</li>
      <li><strong>Centre time</strong>: the energy's centre of gravity in time.</li>
    </ul>
    <p>
      The onset is where the impulse first comes within 20 dB of its peak. ISO 3382, the standard for
      room acoustic measurement, defines it that way.
    </p>

    <ManualDiagram
      :chart="energyFlow"
      label="Flowchart of the energy decay: square the impulse, estimate the noise floor from the last tenth of the record, subtract it from every sample, add up the energy backwards from the end, fit straight lines to stretches of the curve, giving EDT, T20 and T30."
      caption="How the energy decay figures are made."
    />

    <h4>Noise decides every figure</h4>
    <p>The analyzer handles noise before it fits anything:</p>
    <ul>
      <li>It estimates the record's own floor from the last tenth of the record.</li>
      <li>It subtracts that floor from every sample.</li>
      <li>
        The curve stops where it meets the floor. <em>Decay range</em> says how far down that is.
      </li>
      <li>
        A fit is reported only where the curve really reaches its lower end with 10 dB to spare. EDT
        needs 20 dB of range, T20 35 dB and T30 45 dB.
      </li>
      <li>Otherwise the fit is a dash. The app never extrapolates from a stretch the record does not hold.</li>
      <li>A fit whose line is not straight carries its <em>r</em> as an amber pill.</li>
    </ul>
    <p>
      On the Acoustics tab, every dash says why under it. The reason may be the range it lacks. It may be
      a first 10 dB too fast to fit. For a C80 it may be <em>no energy after 80 ms</em>. The small plot
      beside the figures shows the broadband curve. The T20 and T30 ranges are shaded. The noise floor
      is dashed.
    </p>
    <p>
      Where all the energy arrives within a few milliseconds, <strong>C50</strong> and
      <strong>D50</strong> are drawn grey. That happens with an amplifier or a filter. These two figures
      describe how a room's early sound arrives. Here they are near 100 % by definition.
    </p>

    <h4>Octave bands</h4>
    <ul>
      <li>
        The legend row switches the curve between <strong>Broadband</strong> and each
        <strong>octave</strong>. It offers every octave from 63 Hz to 8 kHz that the stimulus reached.
      </li>
      <li>
        The Acoustics tab's <strong>By octave</strong> table puts them all side by side. It has one
        column per band, with broadband first. So a figure reads across the spectrum.
      </li>
      <li>
        Its <em>Decay range</em> row has a bar. The 35 dB and 45 dB that T20 and T30 need are marked on it.
      </li>
      <li>
        <strong>Copy</strong> and <strong>CSV</strong> sit at the right of the tab strip. They take every
        figure on the tab.
      </li>
    </ul>
    <p>
      <strong>An octave can only measure a decay longer than its own filter rings.</strong> The rule is
      bandwidth × time above 16. A fit shorter than that is printed as "&lt; the limit" on a hatched pill.
      What the band read there is the filter. <strong>Show filter-limited values</strong> turns those pills
      into plain dashes.
    </p>
    <p>
      A loudspeaker or an amplifier decays in milliseconds. That puts the bottom octaves well inside the
      limit. A room is what the octave figures are for. On the simulator's band-pass model (1 kHz, Q 20),
      the T30 reads 44.0 ms. That is exactly what the resonance's pole implies.
    </p>
    <p>
      A stored result keeps at most 131 072 samples around its impulse. That is about 1.4 s of tail at
      48 kHz. At 192 kHz it is a third of that. So a long reverberation measured at a high rate can be
      longer than its stored record supports. Its fits are then dashes.
    </p>
    <p>
      For a room or a loudspeaker the impulse is measured with a microphone. Assign it under
      <strong>Mic</strong> on the status bar and its calibration file is taken out of the response, in
      level and, where the file has a phase column, in time too. So the step response, the energy decay
      and both decay surfaces are the loudspeaker's and not the microphone's. See
      <button type="button" class="manual-link" @click="showPage('microphones')">Measurement microphones</button>.
    </p>

    <h2>How a DUT stops</h2>
    <p>
      A frequency response says how loud each frequency comes out. It says nothing about how long that
      frequency keeps coming out. A cabinet panel, a driver breakup mode or a badly damped transformer
      rings after the signal has gone. The two decay views show that ringing. Both read the same impulse
      response. They answer different questions.
    </p>
    <p>
      Both views are computed from the impulse that is already on screen. So every one of their settings
      redraws the surface. It does not measure again. That is why those settings sit under
      <strong>View</strong>, not with the sweep settings. The <strong>Decay</strong> item holds the
      analysis. <strong>Range</strong> holds the window. <strong>Display</strong> holds the drawing. A new
      measurement draws them in the <strong>Viridis</strong> palette.
    </p>

    <h3>Cumulative spectral decay</h3>
    <p>
      The analyzer slides a window along the impulse response. It takes a spectrum at each step. Slice 0
      is the impulse itself. Every slice behind it shows what is still there that many milliseconds
      later. A resonance shows up as a ridge that outlives the band around it.
    </p>
    <p>
      <strong>0 dB is the loudest point of the whole surface</strong>, taken once. So the front slice
      still carries the DUT's frequency response. A resonance reads as a ridge that is both tall and slow.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control (Decay panel)</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Analysis</td>
          <td>
            <p>Picks the window.</p>
            <ul>
              <li>
                <strong>CSD, apodizing window</strong> is a rectangle with a short taper at each end.
                Everything from the slice's own time to the end of the block counts at full weight. That
                is what a cumulative spectrum is the transform of. The tapers only stop either edge from
                being a step. A step would leak across the spectrum and bury the decay.
              </li>
              <li>
                <strong>STF, Hann window</strong> is an ordinary short-time transform. It is centred on
                its own slice time. It reads a resonance building up as well as dying away. It smears the
                impulse across half a window.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>FFT length (samples)</td>
          <td>
            <p>
              The whole frequency resolution. The panel prints what it means in milliseconds and hertz at
              the current sample rate. A length in samples means different things at 48 and 192 kHz.
            </p>
            <p>
              It is the one real trade here. A longer transform reaches lower. It also blurs the decay
              that you use it to look at, over its own length. The options run from 128 to 16384.
            </p>
          </td>
        </tr>
        <tr>
          <td>Decay span (ms)</td>
          <td>
            <p>How far past the impulse the surface reaches. Maximum: 500 ms.</p>
            <ul>
              <li>
                It is in milliseconds, not samples. So the same setting is the same measurement at every
                sample rate.
              </li>
              <li>
                It is honoured to the sample whatever the slice count. The slices are spread across it.
                So changing how many there are never changes how long the axis is.
              </li>
              <li>The panel prints the span you get and the average gap between slices.</li>
              <li>
                Ask for more decay than the record holds and the run is refused. Past the record there is
                only the gate, and the gate decays perfectly.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Slices</td>
          <td>How many spectra to cut the span into. From 2 to 200. More slices give a finer picture and a denser chart.</td>
        </tr>
        <tr>
          <td>Start before peak (ms)</td>
          <td>
            <p>
              Begins the surface ahead of the impulse. The first slices then show the run-up, not the
              decay. From 0 to 50 ms. Zero, the default, starts at the impulse.
            </p>
            <ul>
              <li>It exists for comparing with ARTA, whose time zero is its cursor.</li>
              <li>
                The time axis goes <em>negative</em> and does not re-zero. The impulse stays at 0 ms
                wherever the surface begins.
              </li>
              <li>Asking to start further back than the gate kept is refused. The message gives the figure it has.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Rise time (ms)</td>
          <td>
            Shown for the apodizing window only. Sets how long each taper lasts, from 0.02 to 1 ms.
            Default: 0.2 ms.
          </td>
        </tr>
      </tbody>
    </table>
        <p>
      Defaults for a new measurement: 1024 samples, 2.46 ms of decay, 60 slices, apodizing window, 0.2 ms
      rise and no head start.
    </p>
    <ManualShot
      shot="impulse-panel-decay"
      :width="1300"
      :height="820"
      alt="The Decay analysis panel on the cumulative spectral decay view: Analysis, FFT length 1024, Decay span 2.46 ms, Slices 60, Start before peak 0 ms and Rise time 0.2 ms."
      caption="The Decay panel for a cumulative spectral decay, at its defaults."
    />

    <h4>The Signal setting</h4>
    <p>
      <strong>Signal</strong> (in the Stimulus panel) picks what is played: the sweep, or one of five
      periodic-noise sequences. It is ARTA's own list. The frequency response screen offers the same one.
      See that page's settings table for what each is for.
    </p>
    <ul>
      <li>
        A noise measurement has no harmonic curves and no sweep gate. There are no distortion packets to
        read or to delete.
      </li>
      <li>So the whole record is kept. That costs none of the resolution that gating a sweep costs.</li>
      <li>
        <strong>Chirp start</strong> is replaced by <strong>Noise cut-off</strong> for the pink and speech
        signals. Neither is shown for White PN.
      </li>
    </ul>
    <p>
      The <strong>accuracy table</strong> on the frequency response page applies here unchanged. This
      screen deconvolves the same way.
    </p>
    <ul>
      <li>Every signal is exact below 3 kHz.</li>
      <li>At the top of the band, each one is only as good as the energy it puts there.</li>
      <li>
        Measure with the sweep, White PN or Pink PN. Treat the three speech shapes as drive signals, not
        measurement signals.
      </li>
      <li>The male 2011 spectrum is more than 8 dB adrift above 8 kHz.</li>
    </ul>

    <h4>Comparing with ARTA</h4>
    <p>
      The window is ARTA's, to the letter. So is what a new measurement opens on. It is a 5.33 ms window
      that resolves 188 Hz over 2.46 ms of decay. That is what ARTA's own 256 / 2 / 60 come to off a
      48 kHz sound card.
    </p>
    <p>
      The numbers in the boxes differ. Two of ARTA's are in <em>samples</em>. A sample is four times
      shorter at 192 kHz. ARTA's shift of 2 is this screen's 2.5 ms span. ARTA's 256-point transform is
      1024 here.
    </p>
    <div class="manual-warning">
      <p>
        <strong>
          Do not type ARTA's own figures in at 192 kHz. You get a 1.3 ms window that resolves 750 Hz.
          That is a quarter of the picture at the wrong end of the band.
        </strong>
      </p>
    </div>
    <p>
      The other difference is where time zero is. Ours is the impulse peak, unless you say otherwise.
      ARTA's is the cursor. Its manual has you set the cursor some way before the peak. So the flat
      stretch at the front of an ARTA surface is largely the run-up to the impulse, not decay.
    </p>
    <p>
      That is not a quirk of its drawing. The window is a flat-topped rectangle that starts at each
      slice's own time. A slice placed early still holds the whole impulse at full weight. It reads 0 dB.
    </p>
    <p>
      Set <strong>Start before peak</strong> to the same offset and ours does the same. On the simulator's loudspeaker at ARTA's own analysis, a 2.5 ms head start holds 1 kHz within a decibel. That holds across all sixty slices. Starting at the peak, it falls 12 dB over the same span.
    </p>

    <h3>Burst decay</h3>
    <p>
      It shows the same decay, measured in <strong>periods of each frequency</strong>. Milliseconds are
      not used. That is the entire difference. It is not a presentation choice.
    </p>
    <p>
      A 40 Hz resonance and a 4 kHz resonance may both ring for ten cycles. That is the same defect. On a
      millisecond axis, one is 250 ms long and the other 2.5 ms. Read off a common time axis, every
      low-frequency ridge looks alarming and every high-frequency ridge looks clean. That is true whatever
      the DUT really does.
    </p>
    <p>
      <strong>Every frequency is normalised to its own maximum.</strong> That deletes the frequency
      response from the picture on purpose. This view answers "how long". Leaving "how loud" in would let a
      bass hump bury the ringing three octaves up. It is the opposite of what the cumulative spectral
      decay does. Neither picture can be converted into the other.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control (Decay panel)</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Max periods</td>
          <td>
            <p>
              How far down the decay axis the surface reaches, counted in periods of each frequency.
              From 2 to 100. Default: 30.
            </p>
            <p>
              It also decides where the low end stops. A column needs that many periods, plus the five or
              so the analysis wavelet needs to open and close. They must fit inside what is left of the
              record after the impulse. The lowest frequency drawn is roughly
              <em>(periods + 5) ÷ the time available</em>.
            </p>
            <p>
              On a 131&nbsp;072-point record at 192 kHz, the sweep gate leaves about 330 ms. That puts
              thirty periods at <strong>106 Hz</strong>, twenty at 76 Hz and ten at 46 Hz. Halving the
              measurement's <strong>Resolution (Hz)</strong> doubles the record. It takes thirty periods
              down to 53 Hz. The frequency span does not help. The record and the sample rate grow together.
            </p>
          </td>
        </tr>
        <tr>
          <td>Points per period</td>
          <td>
            <p>
              How finely the burst decay is sampled in time. From 1 to 8. Default: 3. The slice count is
              the maximum depth times this, plus one.
            </p>
            <ul>
              <li>Three over thirty periods is ninety-one curves. That is enough to follow a decay.</li>
              <li>More is mostly more curves.</li>
              <li>Raise it where a ring dies away inside a period or two and you want that shape resolved.</li>
              <li>
                At any ordinary chart size every curve is drawn, whatever the setting. What separates
                adjacent curves is the level between them, not the depth offset. So even the densest stack
                stays legible.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Time-frequency resolution</td>
          <td>
            <p>How wide the analysis filter is, as a fraction of an octave:</p>
            <ul>
              <li><strong>2/3 octave — fastest decay</strong></li>
              <li><strong>1/3 octave</strong> (the default)</li>
              <li><strong>1/6 octave — finest detail</strong></li>
            </ul>
            <p>
              There is no setting that avoids the trade. A filter narrow enough to separate two close
              resonances rings for longer than either of them.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A finer resolution separates resonances that sit close together. It also resolves more detail at the
      top of the band. It takes more periods to open up. So the first cycles of every decay are the
      analysis, not the DUT. A coarser resolution follows a fast decay honestly. It merges resonances that
      sit close together. Either way the <em>rate</em> of decay is reported correctly. What changes is how
      much of the start is the measurement.
    </p>
    <p>
      The dropdown names the fraction on purpose. ARTA's "prefer time" is 1/3 octave. Its "prefer
      frequency" is 1/6 octave. This app's two older names were 2/3 and 1/3. Match the two programs by the
      fraction, not by the words. Stored measurements keep the setting they were taken with.
    </p>
    <p>
      Measured over 2–20 kHz, going from 1/3 to 1/6 octave cuts the column-to-column roughness from 2.85
      dB to 1.41 dB. The top of the band sits 31 dB higher. A narrower filter rings for longer. So the
      structure survives further down the periods axis.
    </p>

    <h4>The deep slices stop short at the low end</h4>
    <p>
      This is deliberate. Thirty periods of 40 Hz is three quarters of a second. A shorter record does not
      contain that. What sits there instead is the zeros the gate left. Drawing them would report a
      perfect decay at exactly the frequencies least likely to have one. Measure at a finer resolution to
      reach further down. That lengthens the record. The toolbar's <strong>Full depth</strong> chip says
      the frequency above which every curve is complete.
    </p>

    <h4>The wall at the top of the band is the band edge, not the DUT</h4>
    <p>
      A measurement stops dead just below its own Nyquist. The analyzer's anti-alias filter and the end of
      the stimulus together cause it. A sharp cut-off like that leaves the impulse response ringing at the
      corner for a long time. This view counts in periods of <em>that</em> frequency. In those units the
      ringing barely decays at all. The top of the band draws as a raised sheet that stands along the whole
      depth of the surface. Everything below it has already fallen to the floor.
    </p>
    <p>
      The edge does it, not the frequency. That moves with the measurement. Take a band-limited impulse:
    </p>
    <ul>
      <li>
        On a 24 kHz span, 23.8 kHz is the edge. It reads &minus;15 dB five periods in and &minus;30 dB at
        thirty.
      </li>
      <li>
        On a 96 kHz span, the same frequency is a quarter of Nyquist. It reads &minus;46 dB and &minus;125 dB
        at the same depths.
      </li>
      <li>
        The affected stretch is roughly the top sixth below Nyquist either way. That is about 20 kHz and up
        on a 24 kHz span. It is about 78 kHz and up on a 96 kHz span.
      </li>
    </ul>
    <p>
      <strong>So the two decay views open at four fifths of Nyquist.</strong> That is 19.2 kHz on a 24 kHz
      span and 76.8 kHz on a 96 kHz span. It puts the edge off the chart with a little room to spare. The
      app works it out from the span the measurement was taken at. It follows the measurement. Set
      <strong>To (Hz)</strong> on a decay view and the app stores that choice. Raise it to Nyquist to look
      at the edge itself.
    </p>

    <h3>Reading a decay surface</h3>
    <p>The <strong>Chart</strong> list in the Display panel (and the <strong>Draw</strong> chips) picks the drawing:</p>
    <ul>
      <li>
        <strong>Waterfall (f)</strong> stacks the slices in a receding projection. Time zero is at the
        back. Each slice is a solid surface, not a line. Everything under a curve is filled. A nearer slice
        hides what is behind it, which makes the shape readable. It shows where in the band something rings,
        and how far it falls.
      </li>
      <li>
        <strong>Waterfall (p)</strong> is the same surface read the other way round. Time runs across the
        curves. The stack recedes in frequency. Every curve is one frequency's decay envelope. It shows how
        long the ringing lasts and whether it dies smoothly. A curve that stops partway has run out of record
        at that frequency, the low ones first.
      </li>
      <li>
        <strong>Sonogram</strong> draws the same surface flat. Frequency runs across and time runs down. It
        shows exactly where in frequency something is. It is always drawn flat, because it is a colour map.
        There is no surface to turn.
      </li>
    </ul>
    <p>
      All three report the point under the cursor: frequency, time and level, with a ring marking it. In
      the waterfall the whole solid reports, not just the curves. Point anywhere inside the body and you
      get the level of the slice that owns that pixel. That is the nearest slice drawn over it. Where a
      slice has no measurement that deep, the readout says <em>not measured this deep</em>.
    </p>
    <p>
      The colour key runs up the left-hand edge of the waterfall's box. It is the box's own dB axis. A
      level is drawn at the height its number is printed at. So you can carry a colour on the surface across
      to a figure by eye. The back wall is ruled at the same steps. Time runs down the right-hand edge. It
      is in milliseconds for a cumulative spectral decay and in periods for a burst decay. In
      <strong>Waterfall (p)</strong> the two swap over. Time is along the curves and the receding axis is
      frequency. All three axes are titled with their unit. While a surface is being computed, an
      <em>Analysing…</em> box sits in the middle of the chart. It sits over the previous surface if there is
      one.
    </p>
    <p>
      The band running down the right-hand edge is the cut face of the solid. It is not decoration. Each
      slice is drawn a little further right than the one behind it. So a strip of every slice is never
      covered. Those strips are coloured by level. They read as a ramp down through the palette. They are the quickest way to see how far the surface has fallen by the front.
      <strong>Coloured curves</strong> turns it off along with the curve colouring. A
      <strong>Filled surface</strong> always draws it.
    </p>
    <p>
      <strong>Filled surface</strong> paints the strip between each curve and the one behind it from the
      palette. The stack then reads as a lit solid. The page does not show between the curves. The curves
      themselves are drawn in white. The fill carries the level. It is the clearer picture of a ridge and its
      surroundings. The unfilled stack is the clearer picture of one curve's shape. That is why the app offers
      both.
    </p>

    <h3>The 3D view</h3>
    <p>
      By default the two waterfalls are drawn as a <strong>3D surface</strong>. You can turn and zoom it
      freely. Drag to turn it. Use the wheel to move the camera in and out. It is the same measurement, the
      same palette and the same dB range as the flat projection. Only the drawing differs. A report carries
      whichever of the two is on screen.
    </p>
    <p>
      <strong>Configuration → General → Decay surfaces</strong> chooses between the two:
      <strong>The 3D surface</strong> or <strong>Always the flat projection</strong>.
    </p>
    <ul>
      <li>
        The choice is kept for this browser. It is not kept with the bench's settings. It is a choice about
        how to look at a chart, not about the measurement.
      </li>
      <li>
        Nothing else decides. The surface needs no particular browser or graphics card. The
        <strong>Sonogram</strong> is drawn flat either way.
      </li>
    </ul>

    <h4>The 3D view popover</h4>
    <p>
      The toolbar's <strong>3D view</strong> button opens the popover. Its sliders move the picture while
      you drag them.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Slider</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Rotation</td>
          <td>
            <p>
              Which way the stack recedes, in degrees from straight down. Range −60° to 60°. Default: −10°.
            </p>
            <ul>
              <li>Positive leans it to the left, as ARTA draws it.</li>
              <li>Zero stacks the curves straight down the chart.</li>
              <li>A negative angle sends them to the right.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Tilt</td>
          <td>
            How far the view leans back. Range 10 % to 80 %. Default: 26 %. On the flat projection it is how
            much of the chart's height the depth axis takes. So a deep-looking surface is one with a
            squashed dB scale. The two share the box. Neither can be had for nothing.
          </td>
        </tr>
        <tr>
          <td>Move horizontally</td>
          <td>Slides the surface across the plot (3D surface only). Default: −0.7.</td>
        </tr>
        <tr>
          <td>Move vertically</td>
          <td>Slides the surface up and down the plot (3D surface only). Default: −0.6.</td>
        </tr>
        <tr>
          <td>Magnification</td>
          <td>
            How large the surface is drawn, as a percentage of the view the chart opens on. Range 20 % to
            250 %. Default: 100 %. It does not stop at the edge of the plot. That is the point. Magnify to
            read detail, and the surface no longer fits. The two Move sliders then pan it.
          </td>
        </tr>
        <tr>
          <td>Explode Z axis</td>
          <td>
            <p>
              The shape of the box: how tall it is drawn against its own floor. Range 1 to 50. Default: 10.
            </p>
            <ul>
              <li>
                The floor's two axes are frequency and time. They have no common unit, so no proportion is
                right. The app draws them square. Only the level is worth stretching. A decay is read along it.
              </li>
              <li>Raise it to pull a shallow decay apart. Lower it to see the whole band at once.</li>
              <li>
                It is a proportion, not a size. It sets the shape of the box. <strong>Magnification</strong>
                sets how large that box is drawn.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Reset view</td>
          <td>
            <p>
              At the foot of the popover. It puts all six sliders back where a new measurement starts. That
              includes Rotation and Tilt. They are the camera and belong to the same view.
            </p>
            <p>
              It is a change like any other slider's. It marks the measurement unsaved. It is kept when you
              save. A later change to what the defaults are never touches a measurement already saved.
            </p>
          </td>
        </tr>
      </tbody>
    </table>
        <ManualShot
      shot="impulse-3d-popover"
      :width="1354"
      :height="560"
      alt="The 3D view popover with sliders for Rotation, Tilt, Move horizontally, Move vertically, Magnification and Explode Z axis, and the Reset view button."
      caption="The 3D view popover on a 3D surface, at its defaults."
    />
    <p>The popover only offers the position sliders on the 3D surface. On the flat projection you get Rotation and Tilt.</p>
    <ul>
      <li>
        From the first drag on the 3D surface, the chart's own camera takes over. It turns through a whole
        circle. Rotation and Tilt cannot describe that. So they stop following it, to avoid springing the
        surface back part way through a turn. Changing either field puts the view where it says again.
      </li>
      <li>
        The mouse wheel zooms the camera too. Moving any of the sliders puts the camera back.
      </li>
      <li>All the sliders are stored with the measurement. A view that took some turning is kept.</li>
      <li>A screenshot taken after a drag is the picture on screen. It is not the one the fields describe.</li>
      <li>
        On the flat projection you can also <strong>drag on the chart itself</strong>. Hold the left button
        on the surface and move the pointer. Move sideways to lean the stack. Move up or down to set its
        depth. The fields follow the drag. So a screenshot or report drawn afterwards shows the view you left
        on screen.
      </li>
      <li>
        While the button is down, the stack is drawn at a coarser slice spacing. It fills back in when you
        release. The readout is suspended for the length of the drag.
      </li>
      <li>
        There is no light to position. The app shades the surface by the angle each face is seen at. That is
        what makes a decay's steps read as steps. How dark the darkest colour reads depends on the palette.
        Two sliders that turned a light went away with the old drawing engine on 2026-10-30. A measurement
        saved with them keeps the two figures but ignores them.
      </li>
      <li>
        The <strong>colour key</strong> stands to the left of the box. It is labelled in dB. It shows the palette as it is really mapped. That includes the part of the ramp the foot of the scale is lifted off.
      </li>
    </ul>
    <p>
      An earlier version had three sliders, one per axis. <strong>Explode Z axis</strong> replaced them on
      2026-10-29. Its default reproduces the box they were last set to. A measurement that stored the three
      keeps its shape. What it had chosen was the height against the floor. That carries over.
    </p>

    <h4>Palettes</h4>
    <ul>
      <li>
        <strong>Viridis</strong>, the default, runs from dark violet through blue and green to yellow. It is
        perceptually even. A step in level looks the same size anywhere on the ramp. It stays in order when
        printed in grey.
      </li>
      <li>
        <strong>Jet</strong> is the classic analyzer ramp. It runs from dark blue through cyan, green and
        yellow to dark red. Its bright cyan and yellow bands make some levels stand out more than others.
      </li>
      <li><strong>Hot</strong> and <strong>Grey</strong> are the other two.</li>
      <li>A measurement keeps the palette it was saved with.</li>
    </ul>
    <p>
      All four palettes are lifted off their own feet. The bottom of the dB scale is a colour with some shape
      in it. It is not a near-black that paints the quiet half of a surface in nothing. <strong>Hot</strong>
      and <strong>Grey</strong> are lifted furthest. Their feet are a near-black red and a near-black grey.
      Viridis and Jet are lifted by a seventh. That is enough to start the scale on a readable blue. It is
      little enough to keep the blue end on the chart, which is most of the picture.
    </p>

    <h4>Chart-type controls</h4>
    <p>
      <strong>Sonogram</strong> is always drawn flat. Its colours are blended across each cell, not filled
      flat. So it carries the same smooth gradient the surface does. A resonance reads as a ridge, not a
      staircase.
    </p>
    <p>
      <strong>Filled</strong> and <strong>Coloured curves</strong> (in the <strong>View</strong> menu and
      the Display panel) describe how a stack of curves is drawn. They do not show at all on the 3D surface.
      Its own counterpart is a pair of mesh settings. They are <strong>Frequency mesh</strong> and
      <strong>Time mesh</strong> on the legend row's <strong>Draw</strong> chips. On a burst decay the
      second one reads <strong>Period mesh</strong>, following that surface's own axis. In the Display
      panel the boxes read <strong>Frequency mesh lines</strong> and
      <strong>Time mesh lines</strong> (or <strong>Period mesh lines</strong>).
    </p>
    <p>
      <strong>The two rule different pictures, which is why they are two boxes.</strong>
    </p>
    <ul>
      <li>
        The frequency lines run along the frequency axis, one per slice. Each is the spectrum at that
        moment. That is the curve a waterfall is read for.
      </li>
      <li>
        The time lines run the other way, one per frequency column. Each traces how that frequency decays.
      </li>
      <li>
        Both at once is a mesh. On a cumulative spectral decay's twenty-odd thousand cells, that is a wash,
        not a mesh. So a new measurement starts with the frequency lines alone. Ruling one direction is
        usually the most readable of the three.
      </li>
      <li>
        On a coarser analysis, or magnified into a corner, the lines are what show the shape.
      </li>
    </ul>
    <p>
      Each box names the quantity its lines run along, not one of the chart's axes. So the boxes keep their
      meaning in the by-period projection, which swaps the two floor axes over. The lines are white in either
      theme and on a light export. They are drawn on the palette, not on the page. So they do not follow the
      page the way a tick label does. Both are stored with the measurement.
    </p>

    <h4>Stored results and the decay surfaces</h4>
    <p>
      <strong>A decay surface cannot be overlaid.</strong> Curves can share a chart. A colour map cannot. So
      checking history items on these two views stacks a chart each instead. The measured run comes first.
      Then come the checked items, each under its own name. There are at most four, since the history list
      plots three at a time. Unchecking removes that chart again. Every other view on this screen draws its
      runs as curves on one chart.
    </p>
    <p>
      The two views have one subject. It is the live measurement when there is one. Otherwise it is the first
      checked history item. That lets you open a saved result and look at its decay without measuring again.
    </p>

    <h4>How the two views resolve frequency</h4>
    <p>
      They do not resolve frequency the same way. Know this before you compare them.
    </p>
    <ul>
      <li>
        A burst decay runs <em>its own</em> wavelet at every frequency the chart draws. It has a measurement
        per column, however wide the band is.
      </li>
      <li>
        A cumulative spectral decay has one transform per slice. Its bins are the sample rate over the
        <strong>FFT length</strong>. That is 188 Hz at 1024 samples and 192 kHz. The caption under that
        control states it.
      </li>
      <li>
        Over a 20 Hz – 1 kHz band, that is five bins. Below a few hundred hertz the curve is a straight
        line drawn between measured points. It is not detail.
      </li>
      <li>
        Lengthening the transform is the only thing that buys resolution there. It costs time. The window
        has to fit inside the gated impulse response.
      </li>
    </ul>
    <p>
      Where a slice's curve begins part-way across, the analysis has no answer for the frequencies to its
      left. A cumulative spectral decay cannot resolve below what its transform length allows. A burst decay
      runs out of record at the low end first, sooner the deeper the slice. The staircase that leaves along
      the left of the surface is that limit receding. It is not a measurement.
    </p>
    <p>
      Between two FFT bins, a column with no bin of its own is interpolated, not snapped. That avoids
      the staircase of repeated values. Where a column does hold bins, it still takes the maximum. That keeps
      a single-bin resonance out of the floor around it.
    </p>
    <p>
      Neither view uses the display gate. A gate tapers the impulse response to nothing over a few
      milliseconds. A decay analysis run on that would measure the window. It would decay on schedule, at
      every frequency at once, however good or bad the DUT is.
    </p>

    <h2>Display panel</h2>
    <p>
      The <strong>Display</strong> panel holds the view and how it is drawn. Which controls it shows
      depends on the view.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>Shown on</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>View</td>
          <td>All views</td>
          <td>
            Picks the view: <strong>Impulse response</strong>, <strong>Gated response</strong>,
            <strong>Harmonics</strong>, <strong>Cumulative spectral decay</strong>,
            <strong>Burst decay</strong>, <strong>Step response</strong> or
            <strong>Energy decay (RT60)</strong>.
          </td>
        </tr>
        <tr><td>Thick lines</td><td>All views</td><td>Draws the lines thicker. On by default.</td></tr>
        <tr>
          <td>Normalised (dB re peak)</td>
          <td>Impulse response</td>
          <td>Draws the impulse as dB below its own peak, not as volts. Volts is the only one that shows polarity.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>Gated response</td>
          <td>Draws the phase curve. Off by default.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>Gated response</td>
          <td>Draws the coherence curve. Off by default. Only meaningful from two averages upward.</td>
        </tr>
        <tr>
          <td>Delay</td>
          <td>Gated response</td>
          <td>
            <strong>None</strong>, <strong>Group delay</strong> or <strong>Phase delay</strong>, on a
            right-hand axis.
          </td>
        </tr>
        <tr>
          <td>Data points</td>
          <td>Harmonics</td>
          <td>Marks the measured points.</td>
        </tr>
        <tr>
          <td>Curves: H2 to H5</td>
          <td>Harmonics</td>
          <td>One checkbox per order. A coloured swatch shows the colour of its line.</td>
        </tr>
        <tr>
          <td>Chart</td>
          <td>Decay surfaces</td>
          <td>
            <strong>Waterfall (f)</strong>, <strong>Waterfall (p)</strong> or
            <strong>Sonogram</strong>. Default: Waterfall (f).
          </td>
        </tr>
        <tr>
          <td>Palette</td>
          <td>Decay surfaces</td>
          <td>Viridis, Jet, Hot or Grey. Default: Viridis.</td>
        </tr>
        <tr>
          <td>Filled surface</td>
          <td>Decay surfaces, flat projection</td>
          <td>Fills the surface between the curves. On by default.</td>
        </tr>
        <tr>
          <td>Frequency mesh lines, Time mesh lines</td>
          <td>Decay surfaces, 3D surface</td>
          <td>
            Rules the surface along each axis. The second reads <strong>Period mesh lines</strong> on a
            burst decay. A new measurement starts with the frequency lines on and the time lines off.
          </td>
        </tr>
        <tr>
          <td>Coloured curves</td>
          <td>Decay surfaces, flat projection, unfilled</td>
          <td>Colours each curve by level. Off draws them in one colour, which reads the shape, not the level.</td>
        </tr>
      </tbody>
    </table>
    <p>
      The <strong>Step response</strong> and <strong>Energy decay (RT60)</strong> views also show the
      decay-surface controls. These are <strong>Chart</strong>, <strong>Palette</strong> and the mesh lines.
      They do nothing there.
    </p>
    <p>
      Rotation, Tilt and the 3D camera are not in this panel. They are in the chart toolbar's
      <strong>3D view</strong> popover.
    </p>

    <h2>Range panel (Axis ranges)</h2>
    <p>
      The <strong>Range</strong> panel is titled <strong>Axis ranges</strong>. It holds every axis window
      of the view on screen. Typing a window here only chooses what is drawn. Nothing is measured again.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Control</th><th>Shown on</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>From (ms), To (ms)</td>
          <td>Impulse response, Step response</td>
          <td>The time window. Default: −1 to 20 ms.</td>
        </tr>
        <tr>
          <td>From (Hz), To (Hz)</td>
          <td>Gated response, Harmonics, decay surfaces</td>
          <td>
            The frequency window. Type whole hertz. You may write "2.5k" for 2500. From must be below To.
          </td>
        </tr>
        <tr>
          <td>Top (dB), Bottom (dB)</td>
          <td>Gated response, Harmonics, and the impulse when Normalised</td>
          <td>The level window. Each view keeps its own pair.</td>
        </tr>
        <tr>
          <td>Delay top, Delay bottom</td>
          <td>Gated response, when a delay curve is on</td>
          <td>The delay axis, in µs or ms.</td>
        </tr>
        <tr>
          <td>Range (dB)</td>
          <td>Decay surfaces</td>
          <td>
            How far below 0 dB the chart reaches. From 10 to 70 in steps of 5. Default: 30. 0 dB is the
            loudest point of the whole surface for a cumulative spectral decay. For a burst decay it is each
            frequency's own maximum.
          </td>
        </tr>
        <tr>
          <td>(a line of text)</td>
          <td>Energy decay</td>
          <td>
            Says the chart is fitted to the decay. It runs from the onset to where the decay meets its noise
            floor, down to the deepest curve. Drag to zoom.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      <strong>From (Hz)</strong> and <strong>To (Hz)</strong> are the frequency axis of whichever view is on
      screen. <strong>To</strong> is the one setting on this screen that the views do not share.
    </p>
    <ul>
      <li>
        The decay surfaces keep their own <strong>To</strong>, for the band-edge reason given above.
      </li>
      <li>
        The Bode and harmonics views open on everything that was measured. There the band edge is an honest
        roll-off. The input path is flat to about 0.94 of Nyquist. Narrowing those views would throw real
        measurement away.
      </li>
      <li>
        <strong>From</strong> is shared. The bottom of the band has no such asymmetry.
      </li>
      <li>
        The decay views will not take <strong>From</strong> below 10 Hz. Neither view can go above the
        measurement's own Nyquist.
      </li>
    </ul>

    <h2>Reading the figures: the results drawer</h2>
    <h3>Measurement tab</h3>
    <p>
      This tab describes the data on screen, not the settings in the panel. After an edit those are not the
      same thing. It has six cards.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Card</th><th>What it shows</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Reference</td>
          <td>
            The reference the run divided by. When the reference was measured, it also gives the
            <strong>DUT delay</strong> the deconvolution removed, in samples.
          </td>
        </tr>
        <tr>
          <td>Gate</td>
          <td>
            The gate, as −before / +after in ms, and its total length. A small drawing marks it around the
            peak.
          </td>
        </tr>
        <tr>
          <td>Resolved above</td>
          <td>
            The lowest frequency the gate can describe, in Hz. A bar shows it. The shaded end of the bar is
            the part the gate is too short for.
          </td>
        </tr>
        <tr>
          <td>Records</td>
          <td>How many records of the requested average have arrived, for example "2 of 2". A bar shows the progress.</td>
        </tr>
        <tr>
          <td>Generator</td>
          <td>The level the generator played, in dBV.</td>
        </tr>
        <tr>
          <td>Polarity</td>
          <td>
            Normal, Inverted or Unclear, with a line on what it means. See <em>Polarity check</em> below.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A report of the measurement prints this block. It adds the impulse's peak and record length. It also
      prints the harmonic orders' levels at 100 Hz, 1 kHz and 10 kHz.
    </p>
    <p>
      The report quotes no ±1 dB or −3 dB corners on purpose. This response is gated. Below the resolution
      limit, the curve is the window's. A corner read from there would not be the DUT's.
    </p>

    <h3>Acoustics tab</h3>
    <p>
      This tab holds the step response and the energy decay figures. It reads the run on screen. Tick a
      stored result in History to read that one instead. Before there is anything to read, the tab says:
      <em>Nothing to read yet: measure an impulse response, or tick a stored one in History.</em>
    </p>
    <h4>Step response card</h4>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Settled level</td>
          <td>
            Where the step settles, in output per unit input (V/V). 1 for a unity-gain DUT. −1 for an
            inverting one, marked by an <em>inverting</em> pill.
          </td>
        </tr>
        <tr><td>Rise time · 10–90 %</td><td>The time from 10 % to 90 % of the settled level.</td></tr>
        <tr><td>Overshoot</td><td>How far the step goes past the settled level.</td></tr>
        <tr>
          <td>Settling · ±2 %</td>
          <td>The time from the 50 % crossing until the step stays within ±2 % of the settled level.</td>
        </tr>
        <tr>
          <td>Read over</td>
          <td>
            How far past the impulse the readings look. Beyond it the step droops because the stimulus did not
            reach DC.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      A small plot sits beside them. It shows the step normalised to its settled level. It marks the rise
      time, the overshoot and the ±2 % band. Where a reading is not possible, a dash replaces it and the
      reason sits under it.
    </p>
    <h4>Energy decay card</h4>
    <table class="manual-wrap">
      <thead>
        <tr><th>Reading</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr><td>T30</td><td>The −5 to −35 dB stretch of the decay, extended to 60 dB. Needs 45 dB of range above the noise.</td></tr>
        <tr><td>T20</td><td>The −5 to −25 dB stretch, extended to 60 dB. Needs 35 dB of range.</td></tr>
        <tr><td>EDT</td><td>Early decay time. The first 10 dB, extended to 60 dB. Needs 20 dB of range.</td></tr>
        <tr>
          <td>C50</td>
          <td>Clarity for speech, in dB: the first 50 ms over the rest. Drawn grey where all the energy arrives within 5 ms.</td>
        </tr>
        <tr><td>C80</td><td>Clarity for music, in dB: the first 80 ms over the rest.</td></tr>
        <tr>
          <td>D50</td>
          <td>Definition: the first 50 ms as a share of all the energy, in %. Drawn grey where all the energy arrives within 5 ms.</td>
        </tr>
        <tr><td>Centre time</td><td>The energy's centre of gravity in time, from the onset.</td></tr>
        <tr>
          <td>Decay range</td>
          <td>
            How far the decay falls before it meets its own noise floor. It decides which of the fits above it
            can support.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      An amber <strong>r</strong> pill beside a fit says the line through the decay is not straight. The
      figure is the correlation of the fit. Below 0.95, read the time with care. A small plot sits beside the figures. It shows the broadband curve. The T20 and T30 ranges are shaded. The noise floor is dashed.
    </p>
    <h4>By octave table</h4>
    <p>
      One column per band: <strong>Broadband</strong> first, then each octave centre from 63 Hz to 8 kHz.
      The stimulus must reach the whole octave. Octaves it did not reach are left out. The rows are:
    </p>
    <ul>
      <li><strong>EDT</strong> (0 to −10 dB), <strong>T20</strong> (−5 to −25 dB) and <strong>T30</strong> (−5 to −35 dB).</li>
      <li><strong>C80</strong>.</li>
      <li>
        <strong>Decay range</strong> (it needs 35 / 45 dB), with a bar. The bar marks the 35 dB and 45 dB
        that T20 and T30 need.
      </li>
    </ul>
    <p>Three kinds of mark appear in the cells:</p>
    <ul>
      <li>
        A hatched <strong>&lt; x</strong> pill. The fit is faster than the octave's filter can show
        (bandwidth × time &gt; 16). The value is the filter, not the DUT. <strong>Show filter-limited
        values</strong> turns these into plain dashes.
      </li>
      <li>
        A dash. There is not enough decay range. T20 needs 35 dB above the noise and T30 needs 45 dB. Hover
        the dash for why.
      </li>
      <li>An amber <strong>r</strong> pill. The fit's line is not straight (r below 0.95).</li>
    </ul>
    <p>
      <strong>Copy</strong> copies every figure on the tab, separated by tabs. <strong>CSV</strong>
      downloads them. If your window will not write to the clipboard, the figures appear selected in a box.
      Copy them by hand.
    </p>

    <h3>Annotations tab</h3>
    <p>
      Notes drawn on a chart work the same way everywhere in the app. The
      <button type="button" class="manual-link" @click="showPage('charts')">Charts</button> page describes them.
      On this screen five views take notes: <strong>Impulse response</strong>, <strong>Gated response</strong>,
      <strong>Harmonics</strong>, <strong>Step response</strong> and <strong>Energy decay (RT60)</strong>.
      The two decay surfaces carry none.
    </p>

    <h3>Notes tab</h3>
    <p>
      Free text for this measurement. It is saved with the measurement.
    </p>

    <h3>History tab</h3>
    <p>
      Every saved result of this measurement is one row.
    </p>
    <ul>
      <li>An eye draws the result on the chart. The colour swatch or dash beside it shows how.</li>
      <li>The name, the date and the number of annotations come next.</li>
      <li>
        The headline is a THD figure. A stored impulse has none of that kind. That part of the row may be
        empty.
      </li>
      <li>The header shows how many of the results are plotted, for example "2/3".</li>
      <li>The <strong>From</strong> and <strong>To</strong> dates filter the list.</li>
    </ul>
    <p>The <strong>⋯</strong> menu on a row has these items:</p>
    <ul>
      <li><strong>Edit…</strong> changes the name and notes.</li>
      <li>
        <strong>CSV — impulse</strong> is the impulse response itself, one row per sample, at full
        resolution.
      </li>
      <li><strong>CSV — curves</strong> is the gated magnitude, phase and coherence against frequency.</li>
      <li><strong>CSV — harmonics</strong> is the harmonic distortion curves against fundamental frequency.</li>
      <li><strong>Report…</strong> makes a PDF report of that stored result.</li>
      <li>
        <strong>Delete</strong> asks you to confirm. It moves the result to the trash, where you can restore it.
      </li>
    </ul>
    <p>
      The three CSV exports are separate. The three grids cannot share one table. See the
      <button type="button" class="manual-link" @click="showPage('saving')">Saving</button> page for the rest of
      the History tab.
    </p>

    <h2>Saving, reports and import</h2>
    <ul>
      <li><strong>Save impulse result</strong> in the bar stores the run on screen as a result.</li>
      <li>
        A stored result keeps at most 131&nbsp;072 samples of the impulse around its peak. The decay views,
        the step response and the energy decay can all be redone from a stored result.
      </li>
      <li>
        <strong>Report…</strong> in the bar makes a PDF of the measurement. The report prints the Measurement
        block, the harmonic levels and any <em>Run warning</em>.
      </li>
      <li>
        <strong>Screenshot</strong> in the bar saves the chart as a picture.
      </li>
    </ul>
    <p>
      This screen has no <strong>Import sim…</strong> button. You cannot bring LTspice or QSPICE data in here.
      The
      <button type="button" class="manual-link" @click="showPage('simulation-import')">Simulation import</button>
      page lists the screens that take a simulation.
    </p>

    <h2>Settings that behave as they do elsewhere</h2>
    <p>
      The drive level, the frequency span, the chirp start and the averaging work exactly as on the
      <a href="#" @click.prevent="showPage('frequency-response')">frequency response</a> screen. That page
      describes them. One thing differs here. The resolution setting also sets the sweep's length. A
      longer sweep pushes the distortion packets further apart. That allows a wider gate.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      Every example below uses the built-in simulator. You can repeat each one without any hardware. Pick the
      analyzer <strong>Simulator</strong> in the status bar, then pick the DUT in the <strong>DUT</strong> list.
      The
      <button type="button" class="manual-link" @click="showPage('simulator')">simulator page</button>
      describes every model. The figures quoted are what one run read. Noise makes the third digit differ
      slightly from run to run.
    </p>
    <p>Unless an example says otherwise, set the measurement like this:</p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Setting</th><th>Value</th></tr>
      </thead>
      <tbody>
        <tr><td>Signal</td><td>Sweep (chirp)</td></tr>
        <tr><td>Frequency span (Hz)</td><td>24000 (a 48 kHz sample rate)</td></tr>
        <tr><td>Resolution (Hz)</td><td>0.73</td></tr>
        <tr><td>Set generator by</td><td>Input voltage, −10 dBV</td></tr>
        <tr><td>Averages</td><td>2</td></tr>
        <tr><td>Gate</td><td>Before 1 ms, After 20 ms, Hann (the defaults)</td></tr>
      </tbody>
    </table>
    <p>Then press <strong>Single</strong> and wait for the status strip to read <strong>Finished</strong>.</p>

    <h3>Example 1: direct sound and a reflection</h3>
    <p>
      <strong>DUT:</strong> Loudspeaker. The
      <button type="button" class="manual-link" @click="showPage('sim-loudspeaker')">loudspeaker model</button>
      has a wall reflection 3 ms behind the direct sound. Choose the <strong>Impulse response</strong> view.
    </p>
    <ManualShot
      shot="impulse-speaker-volts"
      :width="1242"
      :height="980"
      alt="The impulse response of the simulated loudspeaker. A tall spike at 0 ms, ringing after it, and a smaller downward spike at 3 ms."
      caption="The impulse response of the simulated loudspeaker, in millivolts against milliseconds."
    />
    <p>How to read it:</p>
    <ul>
      <li>
        The tall spike at 0 ms is the direct sound. It reads about 822 mV. That is the DUT's gain per
        sample, not a voltage you can measure on the bench.
      </li>
      <li>The ringing right after it is the loudspeaker's own resonances dying away.</li>
      <li>
        At 3.01 ms a second spike points <em>down</em>. It reads about −201 mV. That is the wall reflection.
        It is inverted and 12.24 dB below the direct sound.
      </li>
      <li>
        The reflection's distance from the origin is the extra path. 3.01 ms at 343 m/s is about 1.03 m.
      </li>
      <li>
        The toolbar chips read <strong>Gate −1 / +20 ms</strong> and <strong>Resolved ≥ 48 Hz</strong>. The
        status strip says "0.73 Hz/bin · gen −10.00 dBV · resolved above 48 Hz".
      </li>
    </ul>
    <p>
      Open the drawer's <strong>Measurement</strong> tab to see what the run on screen used.
    </p>
    <ManualShot
      shot="impulse-measurement-tab"
      :width="1354"
      :height="313"
      alt="The Measurement tab: Reference Generated sweep, Gate minus 1 slash plus 20 ms, Resolved above 48 Hz, Records 2 of 2, Generator minus 10.00 dBV."
      caption="The Measurement tab for Example 1."
    />
    <p>The five cards say:</p>
    <ul>
      <li>The reference is the generated sweep.</li>
      <li>The gate is −1 / +20 ms, which is 21 ms in all.</li>
      <li>The gate resolves above 48 Hz.</li>
      <li>2 of 2 records have arrived.</li>
      <li>The generator played −10.00 dBV.</li>
    </ul>

    <h3>Example 2: read the decay in dB</h3>
    <p>
      Same run as Example 1. Press the <strong>Normalised (dB re peak)</strong> chip in the legend row.
    </p>
    <ManualShot
      shot="impulse-speaker-normalised"
      :width="1242"
      :height="980"
      alt="The same impulse response drawn as dB below its own peak. The direct sound is at 0 dB and the reflection at 3 ms is about 12 dB down."
      caption="The same impulse in dB re peak. The decay is easier to read."
    />
    <ul>
      <li>The direct sound sits at 0 dB.</li>
      <li>The reflection at 3 ms sits at about −12 dB.</li>
      <li>The ringing envelope falls from about −30 dB at 0.5 ms to about −50 dB at 5 ms.</li>
      <li>
        Polarity is gone. The downward reflection now looks like an upward one. Switch back to volts to see
        which way it points.
      </li>
    </ul>

    <h3>Example 3: a short gate</h3>
    <p>
      Open <strong>Gate</strong> and set <strong>After (ms)</strong> to 2.5. Press <strong>Single</strong>
      again. The reflection at 3 ms now falls outside the gate.
    </p>
    <ManualShot
      shot="impulse-speaker-volts-short"
      :width="1242"
      :height="980"
      alt="The impulse response with a 2.5 ms gate. The trace stops at 2.5 ms and the reflection is gone."
      caption="With After set to 2.5 ms the trace stops at 2.5 ms. The reflection is cut away."
    />
    <ul>
      <li>The chips read <strong>Gate −1 / +2.5 ms</strong> and <strong>Resolved ≥ 286 Hz</strong>.</li>
      <li>1000 ÷ (1 + 2.5) is 285.7. So nothing below about 286 Hz is real in this gated impulse.</li>
      <li>The reflection is gone from the picture. So is the lowest part of the spectrum.</li>
    </ul>

    <h3>Example 4: the gate does not change the Gated response</h3>
    <p>
      This example shows the warning above. First run Example 1 at After = 20 ms. Press
      <strong>Save impulse result</strong> and name it "Gate 20 ms". Then run Example 3 at After = 2.5 ms.
      Choose the <strong>Gated response</strong> view and press <strong>Autofit</strong>. Open the drawer's
      <strong>History</strong> tab and tick the eye beside "Gate 20 ms".
    </p>
    <ManualShot
      shot="impulse-speaker-gated-compare"
      :width="1242"
      :height="980"
      alt="The gated response of the simulated loudspeaker, drawn twice. The live run (gate 2.5 ms) and the stored run (gate 20 ms) lie exactly on top of each other."
      caption="Gated response, gate +2.5 ms (live) and gate +20 ms (stored). The two curves coincide."
    />
    <ul>
      <li>The two curves lie on top of each other. The <strong>Resolved</strong> chip is amber at ≥ 286 Hz.</li>
      <li>
        The levels agree to three decimals at every frequency checked. For example, both runs read
        −15.171 dBV at 1 kHz.
      </li>
      <li>
        The ripple above about 500 Hz is the reflection's comb. A reflection 3 ms behind the direct sound puts
        a ripple 1/3 ms = 333 Hz apart on the response.
      </li>
      <li>
        The 2.5 ms gate has not removed it. Only the Impulse response view follows your gate. The Gated
        response comes from the sweep gate.
      </li>
    </ul>

    <h3>Example 5: harmonic distortion</h3>
    <p>
      <strong>DUT:</strong> Triode (single-ended). Set <strong>Set generator by</strong> to Input voltage at
      −6 dBV. In the Harmonics section keep <strong>Up to</strong> at H5. Choose the <strong>Harmonics</strong>
      view and press <strong>Autofit</strong>. See the
      <button type="button" class="manual-link" @click="showPage('sim-triode')">triode model</button>.
    </p>
    <ManualShot
      shot="impulse-triode-harmonics"
      :width="1242"
      :height="980"
      alt="Harmonic distortion curves of the simulated single-ended triode against fundamental frequency. H2 is a flat line near minus 49 dBc. H3 is near minus 72 dBc. H4 and H5 sit in the noise below minus 105 dBc."
      caption="Harmonics of the simulated triode, in dBc against the fundamental."
    />
    <ul>
      <li>
        <strong>H2</strong> (blue) is the loudest. It reads about −49 dBc across the band. That is the
        signature of a single-ended stage.
      </li>
      <li><strong>H3</strong> (green) reads about −72 dBc.</li>
      <li>
        <strong>H4</strong> and <strong>H5</strong> sit below −105 dBc, down in the noise. Their traces are
        ragged. Switch them off with the <strong>Curves</strong> boxes to read H2 and H3 on their own.
      </li>
      <li>
        Each curve stops at its own frequency. H2 ends near 10.8 kHz, H3 near 7.2 kHz, H4 near 5.4 kHz and H5
        near 4.3 kHz. Those are 0.45 of the sample rate (21.6 kHz) divided by the order.
      </li>
    </ul>

    <h3>Example 6: a cumulative spectral decay</h3>
    <p>
      <strong>DUT:</strong> Bandpass filter. Set <strong>Resolution (Hz)</strong> to 0.37. See the
      <button type="button" class="manual-link" @click="showPage('sim-bandpass')">band-pass model</button>:
      one second-order resonance at 1 kHz with Q = 20. Choose <strong>Cumulative spectral decay</strong> and
      keep the default Decay settings.
    </p>
    <ManualShot
      shot="impulse-bandpass-csd"
      :width="1242"
      :height="980"
      alt="A 3D waterfall surface of the band-pass filter's cumulative spectral decay. A single ridge at 1 kHz is tallest at the back and falls slowly towards the front."
      caption="The cumulative spectral decay of the band-pass filter, as a 3D surface."
    />
    <ul>
      <li>
        The toolbar chip reads <strong>CSD 1024 pts 21.3 ms · ≥ 47 Hz</strong>. The transform window is 21.3 ms
        long. It resolves 47 Hz.
      </li>
      <li>
        The back edge is slice 0, the impulse itself. Time then runs forward to 2.46 ms at the front.
      </li>
      <li>
        The ridge at 1 kHz is the only thing that outlives the band around it. That is a resonance.
      </li>
      <li>
        The colour key runs from 0 dB (yellow) at the peak to −30 dB (dark violet). That is the chart's
        <strong>Range (dB)</strong>.
      </li>
      <li>
        A Q of 20 loses 27.29 ÷ 20 = 1.36 dB per period. At 1 kHz a period is a millisecond. So the ridge falls
        about 3.4 dB over the 2.46 ms.
      </li>
    </ul>
    <p>
      Press the <strong>Sonogram</strong> chip to see the same surface flat. Frequency runs across and time runs
      down. The pointer readout names frequency, time and level.
    </p>
    <ManualShot
      shot="impulse-bandpass-csd-sonogram"
      :width="1242"
      :height="980"
      alt="The same cumulative spectral decay as a flat colour map. A bright vertical band at 1 kHz fades slowly from the top to the bottom."
      caption="The sonogram of the same surface. The cursor readout names frequency, time and level."
    />
    <ul>
      <li>Rest the pointer on the ridge. At 0.04 ms it reads −0.9 dB at 1000 Hz. At 2.38 ms it reads −3.9 dB. That
        is a fall of 3.0 dB in 2.34 ms, about 1.3 dB per millisecond. Paper gives 1.36.</li>
    </ul>

    <h3>Example 7: a burst decay</h3>
    <p>
      Keep the band-pass DUT. Choose <strong>Burst decay</strong> and press the <strong>Sonogram</strong> chip.
      The defaults are 30 periods and 1/3 octave. The <strong>Full depth</strong> chip reads
      <strong>≥ 27 Hz</strong>.
    </p>
    <ManualShot
      shot="impulse-bandpass-burst-sono"
      :width="1242"
      :height="980"
      alt="Burst decay sonogram of the band-pass filter. A bright vertical line at 1 kHz fades to the floor by about 26 periods."
      caption="Burst decay of the band-pass filter, in periods of each frequency."
    />
    <ul>
      <li>Rest the pointer on the ridge. The nearest column to 1 kHz is 985 Hz. It reads −0.1 dB at 2.67 periods,
        −10.0 dB at 10.33 periods, −20.1 dB at 17.67 periods and −30.6 dB at 25.33 periods. That is about
        1.4 dB per period. Paper gives 27.29 ÷ 20 = 1.36 dB per period.</li>
      <li>Every frequency is normalised to its own maximum. So the background is not a frequency response.</li>
    </ul>

    <h3>Example 8: a step response</h3>
    <p>
      <strong>DUT:</strong> Butterworth low-pass. See the
      <button type="button" class="manual-link" @click="showPage('sim-butterworth')">Butterworth model</button>:
      a fifth-order low-pass at 2 kHz. Choose <strong>Step response</strong> and press
      <strong>Autofit</strong>.
    </p>
    <ManualShot
      shot="impulse-butter-step"
      :width="1242"
      :height="980"
      alt="The step response of a fifth-order Butterworth low-pass. The output rises from 0 to a little over 1.1, rings and settles at 1."
      caption="The step response of the Butterworth low-pass. The toolbar chips give the main figures."
    />
    <p>Open the drawer's <strong>Acoustics</strong> tab for the figures.</p>
    <ManualShot
      shot="impulse-acoustics-butter"
      :width="1354"
      :height="520"
      alt="The Acoustics tab for the Butterworth run. Settled level 1.000 V/V, rise time 206 microseconds, overshoot 12.9 percent, settling 589 microseconds, read over 3.98 ms. Beside them a plot of the normalised step."
      caption="The Acoustics tab for the Butterworth run."
    />
    <ul>
      <li><strong>Settled level 1.000 V/V:</strong> a unity-gain DUT.</li>
      <li><strong>Rise time · 10–90 % 206 µs.</strong></li>
      <li>
        <strong>Overshoot 12.9 %.</strong> A fifth-order Butterworth's textbook figure is 12.8 %.
      </li>
      <li><strong>Settling · ±2 % 589 µs.</strong></li>
      <li>
        <strong>Read over 3.98 ms.</strong> The sweep starts at 2 Hz. So the readings stop 3.98 ms after
        the impulse. Beyond that the step droops, by the stimulus's doing.
      </li>
      <li>
        The Energy decay card on the same tab shows a T30 of 1.76 ms. It also shows an amber
        <strong>r 0.92</strong> pill on EDT. The decay is not a straight line. Read that EDT with care. A
        filter decays in milliseconds, so the low octaves in the table are filter-limited.
      </li>
    </ul>

    <h3>Example 9: reverberation times</h3>
    <p>
      Go back to the <strong>Bandpass</strong> DUT with Resolution 0.37 and choose
      <strong>Energy decay (RT60)</strong>. The simulator's band-pass is the one decay you can check on paper.
    </p>
    <ManualShot
      shot="impulse-bandpass-energy"
      :width="1242"
      :height="980"
      alt="The Schroeder energy decay curve of the band-pass filter. It is a straight line falling from 0 dB at 0 ms to about minus 90 dB at 65 ms."
      caption="The Schroeder energy decay of the band-pass filter. The curve is a straight line."
    />
    <p>Open the <strong>Acoustics</strong> tab.</p>
    <ManualShot
      shot="impulse-acoustics-bandpass"
      :width="1354"
      :height="760"
      alt="The Acoustics tab for the band-pass run. The energy decay card gives T30 44.1 ms, T20 44.1 ms, EDT 44.2 ms and centre time 3.21 ms. The by-octave table shows filter-limited values for the low octaves."
      caption="The Acoustics tab for the band-pass run."
    />
    <ul>
      <li>
        <strong>T30 44.1 ms, T20 44.1 ms and EDT 44.2 ms.</strong> Paper gives
        43.98 ms for a Q of 20 at 1 kHz (6.908 × Q ÷ (π × 1000 Hz)). That is within 0.3 %.
      </li>
      <li>
        <strong>Decay range 90 dB.</strong> That is plenty for all three fits.
      </li>
      <li>
        <strong>C50 +67.9 dB and D50 100 %.</strong> D50 is drawn grey. All the energy arrives within a
        few milliseconds, so these two say nothing about a room.
      </li>
      <li>
        <strong>C80 is a dash</strong> with "no energy after 80 ms". The curve meets its noise floor at about
        68 ms. There is no energy left past 80 ms to compare.
      </li>
      <li>
        <strong>The step response card is meaningless here.</strong> A band-pass passes no DC. The settled level
        reads 0.001 V/V and the overshoot reads 5880 %. Ignore the step figures for a DUT with no DC path.
      </li>
      <li>
        In the <strong>By octave</strong> table, the 1 kHz octave reads 44.1 ms for EDT, T20 and T30. The low
        octaves (63 Hz up to 500 Hz) show hatched pills such as "&lt; 359 ms". An octave's filter cannot show a
        decay shorter than that. The value is the filter, not the DUT. The 63 Hz octave's pill reads 359 ms.
      </li>
    </ul>

    <h3>Example 10: History and the CSV exports</h3>
    <p>
      After you save a run, open the drawer's <strong>History</strong> tab and press <strong>⋯</strong> on the
      row.
    </p>
    <ManualShot
      shot="impulse-history-menu"
      :width="1354"
      :height="290"
      alt="The History tab with the row menu open. The menu lists Edit, CSV impulse, CSV curves, CSV harmonics, Report and Delete."
      caption="The row menu on a stored impulse result."
    />
    <p>
      The menu holds <strong>Edit…</strong>, the three CSV exports, <strong>Report…</strong> and
      <strong>Delete</strong>. The row shows the name, the date and an annotation icon. It shows no THD
      headline, because a stored impulse has none.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to take a measurement.
      Every formula comes from the analyzer's own code. Where a convention is the app's own, the text says so.
    </p>

    <ManualDiagram
      :chart="maths"
      label="The arithmetic in order: record spectra, the estimator H = Sxy over Sxx plus lambda, the inverse FFT giving h and its peak, the sweep gate, then the display gate and resolution, the step response as a running sum, the energy decay as a backward sum of h squared, and the CSD and burst decay. The harmonic packets are read from the ungated impulse."
      caption="The calculation behind the seven views."
    />

    <h3>1. The test signal and the record</h3>
    <p>
      The record length is the analysis FFT size <ManualMath tex="N" />. At sample rate
      <ManualMath tex="f_s" /> it is <ManualMath tex="N=M\cdot\mathrm{round}\big(f_s/(48000/32768)\big)" />,
      where <ManualMath tex="M\in\{1,2,4\}" /> is the Resolution setting. The bin width is
      <ManualMath tex="\Delta f=f_s/N" />, which is 1.46, 0.73 or 0.37 Hz. The period of the test signal is
      <ManualMath tex="T=N/f_s" />.
    </p>
    <p>
      The sweep is an exponential (Farina) sweep from <ManualMath tex="f_1" /> to
      <ManualMath tex="f_2" />, one exact period long:
    </p>
    <ManualMath display tex="\varphi(\tau)=\frac{2\pi f_1T}{k}\left(e^{k\tau/T}-1\right),\qquad k=\ln\frac{f_2}{f_1},\qquad x(\tau)=A\sin\varphi(\tau)\cdot g(\tau)" />
    <p>
      Here <ManualMath tex="f_2" /> is 0.98 of Nyquist. It is lower on a split bench whose generator is the
      slower half. The peak amplitude is <ManualMath tex="A=\sqrt2\cdot10^{L_{\mathrm{dBV}}/20}" />. The fade
      <ManualMath tex="g" /> is a raised cosine of 5 ms at each end of the period. The sweep spends equal time
      per octave, so its energy density falls 3 dB per octave.
    </p>
    <p>
      The period equals the FFT size. The analyzer streams continuously and has no trigger. A record therefore
      starts at an arbitrary point, and it holds one whole period circularly rotated. A rotation does not change
      a magnitude spectrum. So the window is <strong>rectangular</strong>. Only phase carries the rotation. The
      app removes it per record, before averaging.
    </p>

    <h3>2. Deconvolution</h3>
    <p>
      For each record the app takes the FFT of the reference <ManualMath tex="X_r(k)" /> and of the response
      <ManualMath tex="Y_r(k)" />. It estimates the record's rotation <ManualMath tex="d_r" /> (in samples) from
      the largest peak of the impulse, refined by a parabola. It multiplies <ManualMath tex="Y_r" /> by the linear
      phase that undoes <ManualMath tex="d_r" />, giving <ManualMath tex="Y'_r" />. It then accumulates over the
      records:
    </p>
    <ManualMath display tex="S_{xy}=\sum_r Y'_r X_r^{*},\qquad S_{xx}=\sum_r |X_r|^{2},\qquad H(k)=\frac{S_{xy}(k)}{S_{xx}(k)+\lambda}" />
    <p>
      This is the H1 estimator. The regulariser <ManualMath tex="\lambda=\varepsilon\max_k S_{xx}(k)" /> keeps the
      band edges finite. The sweep has almost no energy outside its band. A bare division there would draw a wall
      of noise. The fraction is <ManualMath tex="\varepsilon=10^{-6}" /> for a sweep and
      <ManualMath tex="\varepsilon=10^{-9}" /> for noise, which excites every bin. The impulse response is the
      inverse FFT of <ManualMath tex="H" />:
    </p>
    <ManualMath display tex="h[n]=\mathrm{IFFT}\{H\}(n),\qquad n=0,\dots,N-1,\qquad n_p=\arg\max_n |h[n]|" />
    <p>
      The record is circular. <ManualMath tex="n_p" /> is the linear impulse. It outweighs every distortion packet
      by orders of magnitude. The samples <ManualMath tex="h[n]" /> are a ratio of output to input. For a
      linear DUT they do not change with the generator level. The vertical axis labels them in volts. They are really gain per sample.
    </p>
    <p>The three <strong>Divide by</strong> choices change only what <ManualMath tex="X" /> is:</p>
    <ul>
      <li>
        <strong>None:</strong> <ManualMath tex="X" /> is the spectrum of the generated sweep at the level
        played. The result includes the analyzer's own converters and filters.
      </li>
      <li>
        <strong>Right input channel:</strong> <ManualMath tex="X" /> is the spectrum of the right input. Both
        spectra come from one capture, so the rotation cancels. The mean removed rotation is then the DUT's own
        delay. The app estimates the left input against the right one directly. That is what gives the gain trace
        its own honest coherence. It applies no clock-drift correction there. The two channels share one clock.
      </li>
      <li>
        <strong>Stored loopback calibration:</strong> the calibration is folded into the reference, not divided out
        afterwards. <ManualMath tex="X=X_{\mathrm{sweep}}\cdot H_{\mathrm{ref}}" />. The stored impulse is 1024
        samples before its peak and 7168 after it. It is laid down with its peak at index 0 and zero-padded. So
        one calibration serves every resolution. H1 then yields the DUT directly. The regulariser also bounds the
        corrected reference's near-zero bins.
      </li>
    </ul>

    <h3>3. The harmonic packets and the sweep gate</h3>
    <p>
      Deconvolving a sweep recovers the DUT's distortion too. Let <ManualMath tex="L=\ln(f_2/f_1)" />. The sweep
      reaches frequency <ManualMath tex="f" /> at <ManualMath tex="t(f)=(T/L)\ln(f/f_1)" />. Energy that leaves the
      DUT at frequency <ManualMath tex="v" /> as the <ManualMath tex="k" />-th harmonic was made when the input was
      at <ManualMath tex="v/k" />. The deconvolution files output frequency <ManualMath tex="v" /> at
      <ManualMath tex="t(v)" />. So the packet lands at
    </p>
    <ManualMath display tex="t(v/k)-t(v)=-\frac{T}{L}\ln k\quad\Longrightarrow\quad \Delta_k=\frac{N\ln k}{L}\ \text{samples ahead of the impulse}" />
    <p>
      The offset does not depend on <ManualMath tex="v" />. That is why each harmonic collapses into one compact
      packet. "Ahead" over a circular record means folded to the far end, still inside the buffer. There is nothing
      in the frequency domain that separates the packets from the linear response. They add straight into
      <ManualMath tex="H" /> as a comb whose spacing is <ManualMath tex="1/\Delta_k" />. Smoothing, averaging and
      lower drive do not remove them. Averaging fails because the packets are deterministic. Lower drive shrinks
      the ripple as <ManualMath tex="A^2" />, so it diagnoses it without fixing it. Only deleting that part of the
      record does.
    </p>
    <p>
      <strong>The sweep gate</strong> keeps <ManualMath tex="n_{\mathrm{pre}}" /> samples before the impulse and
      <ManualMath tex="n_{\mathrm{post}}" /> after it, with a raised-cosine taper
      <ManualMath tex="n_\tau" /> samples long at each edge:
    </p>
    <ManualMath display tex="n_{\mathrm{pre}}=\max\!\Big(1,\Big\lfloor\frac{N\ln2}{2L}\Big\rfloor\Big),\qquad n_{\mathrm{post}}=\frac N2,\qquad n_\tau=\max\!\Big(1,\Big\lfloor\frac{n_{\mathrm{pre}}}{2}\Big\rfloor\Big)" />
    <p>
      The gate reaches half way back to the second-harmonic packet. It reaches forward to half the period. The
      packet at <ManualMath tex="N/2" /> belongs to <ManualMath tex="k=\sqrt{f_2/f_1}" />. For a 2 Hz to 94 kHz
      sweep that is the 217th harmonic. So everything from the 2nd to the 217th falls in the discarded stretch.
      For a noise stimulus the gate is the whole period: <ManualMath tex="n_{\mathrm{pre}}=N/2-1" />,
      <ManualMath tex="n_{\mathrm{post}}=N/2" /> and <ManualMath tex="n_\tau=\max(1,N/16)" />. Noise makes no
      packets.
    </p>
    <p>
      The harmonic curves read the packets before the gate removes them. For order <ManualMath tex="k" />, the
      packet spectrum evaluated at <ManualMath tex="v" /> reports the amplitude of the harmonic that a fundamental
      at <ManualMath tex="v/k" /> produced, referred to the drive: <ManualMath tex="|P_k(v)|=a_k(v/k)/A" />. So
      relabelling the axis <ManualMath tex="f=v/k" /> is the whole mapping. The reference for the level is the
      linear response at the <em>fundamental</em>, not at <ManualMath tex="kf" />:
    </p>
    <ManualMath display tex="L_k(f)=20\log_{10}\frac{|P_k(kf)|}{|H(f)|}\ \ \text{dBc},\qquad f_1\le f\le\frac{\min(f_2,\,0.45f_s)}{k}" />
    <p>
      The packets crowd together as <ManualMath tex="k" /> rises. Their spacing goes as <ManualMath tex="\ln k" />.
      So the transform for order <ManualMath tex="k" /> is a Hann-windowed block of
      <ManualMath tex="W_k" /> samples. It is the largest power of two that fits inside twice the guard
      <ManualMath tex="g_k=\tfrac12\min(\Delta_k-\Delta_{k-1},\,\Delta_{k+1}-\Delta_k)" />. It is at least 1024
      samples and at most <ManualMath tex="N" />. The packet sits at the window's own centre, where the taper is
      one. So the app does not divide by the window's coherent gain. Doing that would put a flat 6 dB error on
      the curve. The factor 0.45 is the point above which the analyzer's own anti-alias roll-off would be what the
      curve reports. It is a conservative figure. The linear response is interpolated at the fractional bin, since
      the two grids never line up.
    </p>

    <h3>4. Your gate and the resolution figure</h3>
    <p>
      Your gate is cut from the same impulse. <ManualMath tex="n_{\mathrm{pre}}=\max(1,\mathrm{round}(t_{\mathrm{pre}}f_s))" />
      and the same for the samples after the peak. It applies <em>half</em> of the chosen window on each side. A
      whole window across the span would attenuate the impulse by however far off-centre it sits:
    </p>
    <ManualMath display tex="\hat h[j]=h\big[(n_p+o)\bmod N\big]\cdot\begin{cases}r[j+1]&o\le 0\\ q[n_{\mathrm{post}}+1+o]&o\gt 0\end{cases},\qquad o=j-n_{\mathrm{pre}}" />
    <p>
      Here <ManualMath tex="r" /> is a window of length <ManualMath tex="2n_{\mathrm{pre}}+2" /> and
      <ManualMath tex="q" /> one of length <ManualMath tex="2n_{\mathrm{post}}+2" />, both of the chosen type.
      Both halves equal 1 at the impulse. The outermost sample is small, not exactly zero. Your gate must be a
      subset of the sweep gate. The widest values the panel prints are
      <ManualMath tex="n_{\mathrm{pre}}/f_s" /> and <ManualMath tex="n_{\mathrm{post}}/f_s" /> of the sweep gate. A
      request for more is refused, not clamped.
    </p>
    <p>
      A gate of length <ManualMath tex="T_g" /> cannot resolve anything narrower than <ManualMath tex="1/T_g" /> hertz.
      The app quotes it, with the times in milliseconds, as
    </p>
    <ManualMath display tex="f_{\mathrm{res}}=\frac{1000}{t_{\mathrm{pre}}+t_{\mathrm{post}}}\ \mathrm{Hz},\qquad d_{\mathrm{reach}}=343\ \mathrm{m/s}\cdot t_{\mathrm{post}}" />
    <p>
      The second figure is the extra path a reflection can travel and still fall inside the gate. The 343 m/s is
      the speed of sound the panel assumes. The impulse is drawn as 2000 columns, each the minimum and maximum of
      the samples it covers. A mean would hide a reflection that is one sample wide.
    </p>
    <p>
      <strong>What the gate feeds.</strong> The gate settings (Before, After, Gate window) build the gated impulse
      that the <strong>Impulse response</strong> view draws. They also set the figure <strong>Resolved</strong>.
      The magnitude, phase, coherence and delay curves on the <strong>Gated response</strong> view come out of the
      estimator with the <em>sweep</em> gate applied, then smoothed by <strong>Smoothing</strong>. This was
      checked on the simulator's loudspeaker: gates of +20 ms and +2.5 ms gave the same magnitude to three
      decimals.  So with a reflection in the record, those curves carry its comb.
    </p>

    <h3>5. The step response</h3>
    <p>
      The step response is the running sum of the impulse, starting 1 ms before the peak (less if the record holds
      less). It is circular in the index, like the impulse:
    </p>
    <ManualMath display tex="s[k]=\sum_{j=-n_0}^{k}h[n_p+j],\qquad n_0=\min\big(n_{\mathrm{avail,pre}},\ \mathrm{round}(10^{-3}f_s)\big)" />
    <p>
      The sum starts at 1 ms, not at the gate's start. On a noise stimulus the gate keeps half the period ahead of
      the impulse. That stretch is the response's wrapped tail. It is small per sample and large when summed. Start
      there and −0.87 appears in a unity step before its edge arrives.
    </p>
    <p>
      The stimulus does not reach DC, so the transfer function below its lowest frequency
      <ManualMath tex="f_{\mathrm{low}}" /> is the regulariser's, not the DUT's. A first-order high-pass at
      <ManualMath tex="f_{\mathrm{low}}" /> takes a unit step to <ManualMath tex="e^{-t/\tau}" /> with
      <ManualMath tex="\tau=1/(2\pi f_{\mathrm{low}})" />. The readings are taken inside a window of
      <ManualMath tex="W" /> samples where that droop is under 5 %:
    </p>
    <ManualMath display tex="W=\mathrm{clamp}\!\Big(\mathrm{round}\Big(\frac{0.05}{2\pi f_{\mathrm{low}}}f_s\Big),\ \min(32,n_{\mathrm{avail}}),\ n_{\mathrm{avail}}\Big)" />
    <p>
      This gives 4 ms for <ManualMath tex="f_{\mathrm{low}}=2" /> Hz. It gives 0.4 ms for 20 Hz. The curve is drawn
      to the longer of 50 ms and 20 windows, never past the gate. The readings are then, with
      <ManualMath tex="S" /> the settled level and <ManualMath tex="u=s/S" />:
    </p>
    <ManualMath display tex="S=\frac{1}{W/2}\sum_{k=W/2}^{W}s[k],\qquad t_{\mathrm{rise}}=t_{90}-t_{10},\qquad \mathrm{OS}=\Big(\max_{k\ge k_{90}}u[k]-1\Big)\cdot100\,\%" />
    <p>
      <ManualMath tex="S" /> is the mean of the window's second half, in V/V. <ManualMath tex="t_{10}" /> and
      <ManualMath tex="t_{90}" /> are the interpolated times at which <ManualMath tex="u" /> crosses 0.1 and 0.9.
      The rise must finish in the window's first half. Otherwise <ManualMath tex="S" /> was read during the rise
      and no reading is given. The settling time runs from the 50 % crossing to the last sample outside
      <ManualMath tex="|u-1|\le 0.02" />. It is reported only if that sample falls before the window's last
      quarter. A step that is still outside the band late in the window has not settled inside it. Where the peak
      excursion is zero, or <ManualMath tex="S" /> is below 10<sup>−6</sup> of it, every reading is absent.
    </p>

    <h3>6. The energy decay</h3>
    <p>
      The decay is read from the impulse response from its onset. The onset is the first sample, coming up to the
      peak, whose energy is within 20 dB of the peak's: <ManualMath tex="h^2\ge 10^{-2}\max h^2" />. This is the
      ISO 3382 convention. Let <ManualMath tex="e[i]=h^2[i]" /> from the onset, <ManualMath tex="M" /> samples long.
      Noise is handled before anything is integrated. The floor <ManualMath tex="N_f" /> is the mean of
      <ManualMath tex="e" /> over the last tenth of the record. The curve stops at the first 5 ms block after the
      peak block whose power is within 3 dB of the floor. Chu's compensation takes the floor out of every sample.
      The backward integral then runs from there:
    </p>
    <ManualMath display tex="E[i]=\sum_{j=i}^{M'-1}\big(e[j]-N_f\big),\qquad L[i]=10\log_{10}\frac{E[i]}{E[0]},\qquad R=10\log_{10}\frac{P_{\mathrm{peak}}}{N_f}" />
    <p>
      <ManualMath tex="M'" /> is where the curve was truncated. <ManualMath tex="P_{\mathrm{peak}}" /> is the power
      of the loudest 5 ms block. <ManualMath tex="R" /> is the <em>Decay range</em>. An integral of the raw
      squared record is exact only for a noiseless record. A real record carries a floor. Integrated backwards,
      that floor bends the curve flat and lengthens every decay time.
    </p>
    <p>
      Each reverberation time is a least-squares line through the curve. It runs between the first sample at or
      below the upper level and the first at or below the lower one. The slope <ManualMath tex="m" /> is in dB per
      second:
    </p>
    <ManualMath display tex="T=\frac{-60}{m},\qquad \text{EDT: }0\to-10\ \mathrm{dB},\quad T_{20}:-5\to-25,\quad T_{30}:-5\to-35" />
    <p>
      The figure printed as <em>r</em> is <ManualMath tex="-r" /> of the fit, which is 1 for a straight line. A fit
      is reported only if <ManualMath tex="R\ge |L_{\mathrm{low}}|+10" /> dB. That gives 20 dB for EDT, 35 dB for
      T20 and 45 dB for T30. These are ISO 3382's own margins. The other figures use the compensated energy.
      With <ManualMath tex="n_t=\mathrm{round}(t\,f_s)" /> for <ManualMath tex="t=50" /> or 80 ms:
    </p>
    <ManualMath display tex="C_t=10\log_{10}\frac{\sum_{i\lt n_t}(e[i]-N_f)}{\sum_{i\ge n_t}(e[i]-N_f)},\qquad D_{50}=100\cdot\frac{\sum_{i\lt n_{50}}(e[i]-N_f)}{E[0]},\qquad t_s=\frac{\sum_i \frac{i}{f_s}(e[i]-N_f)}{E[0]}" />
    <p>
      <ManualMath tex="C_t" /> is absent where the curve is shorter than <ManualMath tex="t" /> or either sum is not
      positive. The drawn curve is thinned to 600 points by stride. It is monotone, so nothing a reader could see
      is lost.
    </p>
    <p>
      <strong>Octave bands</strong> are filtered in the frequency domain, with zero phase. A causal filter would add
      its own ringing to the decay being measured. At 63 Hz that is a large share of a small room's. The segment is
      padded to twice the next power of two. The ringing of the filter then lands in zeros and does not wrap onto
      the decay. The gain is a Butterworth band-pass magnitude of order 3 on each side:
    </p>
    <ManualMath display tex="G(f)=\Big[1+x^{6}\Big]^{-1/2},\qquad x=Q\Big(\frac{f}{f_c}-\frac{f_c}{f}\Big),\qquad Q=\frac{1}{\sqrt2-1/\sqrt2}" />
    <p>
      The octave centres are 63, 125, 250, 500, 1000, 2000, 4000 and 8000 Hz. A band is kept only if
      <ManualMath tex="f_c/\sqrt2" /> is at least the stimulus's lowest frequency and <ManualMath tex="\sqrt2f_c" />
      is at most the smaller of its highest frequency and <ManualMath tex="0.45f_s" />. Each band keeps the
      broadband onset. An octave's own filter limits the shortest decay it can show. The bandwidth is
      <ManualMath tex="B=(\sqrt2-1/\sqrt2)f_c" />. ISO 3382 asks for a bandwidth-time product above 16:
    </p>
    <ManualMath display tex="T\ \gt\ T_{\mathrm{lim}}=\frac{16}{B}" />
    <p>
      A fit with <ManualMath tex="T\lt T_{\mathrm{lim}}" /> prints as "&lt; <ManualMath tex="T_{\mathrm{lim}}" />".
      The limit is conservative for the zero-phase filter here. Its own decay measures about
      <ManualMath tex="4/B" />. Measured on the simulator's 2 kHz low-pass, whose whole decay is under 2 ms, the
      63 Hz octave read 99 ms. That was the filter ringing.
    </p>

    <h3>7. The cumulative spectral decay</h3>
    <p>
      The surface reads the sweep-gated impulse. It does not read the display-gated one. A display gate tapers the
      impulse to nothing over a few milliseconds. A decay analysis run on that would measure the window, decaying on
      schedule at every frequency at once. The sweep gate only deletes the harmonic packets. It leaves the decay alone.
    </p>
    <p>
      With span <ManualMath tex="S" /> samples, <ManualMath tex="B" /> slices and a transform of length
      <ManualMath tex="L_F" />, slice <ManualMath tex="j" /> starts at
    </p>
    <ManualMath display tex="o_j=\mathrm{round}\Big(\frac{j\,S}{B-1}\Big),\qquad X_j(k)=\sum_{n=0}^{L_F-1}w[n]\,h\big[n_p-n_{\mathrm{head}}+o_j-r+n\big]\,e^{-j2\pi kn/L_F}" />
    <p>
      The slice is labelled <ManualMath tex="t_j=(o_j-n_{\mathrm{head}})/f_s" />, relative to the impulse. A head
      start of <ManualMath tex="n_{\mathrm{head}}" /> samples makes the first labels negative. The offset
      <ManualMath tex="r" /> is the position of the sample the slice is labelled by inside the window. Rounding
      falls on the spacing, which nobody set. The first and last slices land exactly on the span asked for. The
      bin width is <ManualMath tex="f_s/L_F" />. Each display column takes the largest bin in it, or an
      interpolation between the two bins around it. All levels share one reference, the largest column value of
      the whole surface:
    </p>
    <ManualMath display tex="L_j(c)=\max\!\Big(20\log_{10}\frac{M_j(c)}{\max_{j,c}M_j(c)},\ -300\Big)\ \mathrm{dB}" />
    <p>
      The <strong>apodizing window</strong> is ARTA's: a rectangle with a minimum 4-term Blackman–Harris taper over
      its first and last <ManualMath tex="r=\mathrm{clamp}(\mathrm{round}(T_{\mathrm{rise}}f_s),1,L_F/2)" /> samples.
      The flat middle makes every sample from the slice's own time to the end of the block count at full weight.
      That is what a cumulative spectrum integrates. With <ManualMath tex="x=i/(2r)" /> for
      <ManualMath tex="i\lt r" />, mirrored onto the last <ManualMath tex="r" /> samples:
    </p>
    <ManualMath display tex="w[i]=a_0-a_1\cos 2\pi x+a_2\cos 4\pi x-a_3\cos 6\pi x,\quad (a_0,a_1,a_2,a_3)=(0.35875,\,0.48829,\,0.14128,\,0.01168)" />
    <p>
      The <strong>Hann</strong> choice is a plain Hann window of length <ManualMath tex="L_F" />. It is centred on
      the slice, with <ManualMath tex="r=L_F/2" />. The app checks that the last slice does not read past the real
      record. The last window ends at <ManualMath tex="S-n_{\mathrm{head}}-r+L_F" /> samples past the impulse. That
      must not exceed the gate's available post samples, less its taper. A request that would read past it is
      refused. Past the record there is only the gate, and the gate decays perfectly. A head start is refused if it
      reaches further back than the real record in front of the impulse.
    </p>

    <h3>8. The burst decay</h3>
    <p>
      Each analysis frequency <ManualMath tex="f" /> gets a Gaussian-windowed complex exponential whose length is a
      fixed number <ManualMath tex="p" /> of <em>periods</em>. That makes the filter's bandwidth proportional to its
      centre frequency, as the axis is. The Gaussian's width at half maximum is <ManualMath tex="p" /> periods:
    </p>
    <ManualMath display tex="\sigma=\frac{p\,f_s/f}{2\sqrt{2\ln2}},\quad m=\lceil3\sigma\rceil,\quad w[i]=e^{-i^2/2\sigma^2}-e^{-m^2/2\sigma^2},\quad |i|\le m" />
    <p>
      The pedestal subtraction takes the truncated end from 1.1 % to zero. A Gaussian cut off while it is still
      non-zero is a Gaussian plus a rectangle. The rectangle's edges would set the filter's sidelobes. Slice
      <ManualMath tex="s" /> sits at depth <ManualMath tex="s/q" /> periods, where <ManualMath tex="q" /> is the
      points per period. The magnitude of the analytic signal there is the envelope:
    </p>
    <ManualMath display tex="A_f(s)=\Big|\sum_{i=-m}^{m}h\big[n_c+i\big]\,w[i]\,e^{-j2\pi f i/f_s}\Big|,\quad n_c=n_p+\mathrm{round}\Big(\frac sq\cdot\frac{f_s}{f}\Big),\quad L_f(s)=20\log_{10}\frac{A_f(s)}{\max_s A_f(s)}" />
    <p>
      Each frequency is normalised to its own maximum over the whole depth. A resonance can peak a period or two in.
      A reference taken at period zero would draw it rising above 0 dB. The level is floored at −300 dB. The three
      resolutions set <ManualMath tex="p" />. The bandwidth of a Gaussian whose time width is
      <ManualMath tex="p" /> periods is <ManualMath tex="\Delta f/f=0.8825/p" /> at half maximum. For a bandwidth of
      <ManualMath tex="n" /> octaves:
    </p>
    <ManualMath display tex="p=\frac{0.8825}{2^{n/2}-2^{-n/2}}:\qquad n=\tfrac23\to1.89\ (\text{used: }2),\quad n=\tfrac13\to3.81\ (\text{used: }4),\quad n=\tfrac16\to7.63" />
    <p>
      The first two are rounded to 2 and 4 periods, which is within 5 %. Every stored measurement was taken with
      those. The 1/6 octave rung is exact. Each frequency column is an independent convolution over the same
      record. That is why the app computes the columns in parallel.
    </p>
    <p>
      The wavelet's half-support is the same number of periods at every frequency. So the depth that a frequency can
      answer for rises with frequency. Column <ManualMath tex="c" /> can answer for
    </p>
    <ManualMath display tex="P_{\mathrm{avail}}(c)=\frac{n_{\mathrm{post}}-m_c}{f_s/f_c}\ \ \text{periods}" />
    <p>
      Slices deeper than that are reported absent through a first-valid-column index. The zeros there are the gate,
      and reading them would draw a perfect decay. The <em>Full depth</em> chip is the lowest frequency whose
      column holds <strong>Max periods</strong> plus the wavelet's own few periods.
    </p>
    <p>
      The one decay you can check on paper is a second-order resonance with quality factor <ManualMath tex="Q" />.
      Its envelope falls as <ManualMath tex="e^{-\omega_0 t/2Q}" />. Over one period of its own centre frequency that
      is <ManualMath tex="e^{-\pi/Q}" />:
    </p>
    <ManualMath display tex="\frac{20\pi}{\ln 10}\cdot\frac1Q=\frac{27.29}{Q}\ \mathrm{dB\ per\ period}" />
    <p>
      For <ManualMath tex="Q=20" /> that is 1.36 dB per period. It is the same at every frequency. The
      time for the energy to fall 60 dB follows from the same envelope:
    </p>
    <ManualMath display tex="T_{60}=\frac{3\ln 10\cdot 2Q}{\omega_0}=\frac{6.908\,Q}{\pi f_0}\quad\Longrightarrow\quad 43.98\ \mathrm{ms}\ \text{for}\ Q=20,\ f_0=1\ \mathrm{kHz}" />
    <p>
      That is what the energy decay's T20 and T30 should read for the simulator's band-pass model. It is
      exactly that resonance. A cumulative spectral decay draws the same ring
      against milliseconds. At 1 kHz a period <em>is</em> a millisecond. So the two read the same number there.
    </p>

    <h3>9. The two decays normalise differently</h3>
    <p>
      The cumulative spectral decay uses one reference for the whole surface. So the front slice keeps the DUT's
      frequency response. A resonance reads as a ridge that is both tall and slow. The burst decay normalises per
      frequency and counts depth in periods of that frequency. That deletes the frequency response on purpose. Ten
      cycles of ringing is the same defect at 40 Hz and at 4 kHz. Neither surface can be converted into the other
      afterwards. A burst decay's 0 dB usually sits a period or two in. A symmetric wavelet centred on the impulse
      sees only half of a causal ring. A resonance 40 dB louder two octaves away really does dominate a quiet
      one's band near <ManualMath tex="t=0" />. That is physics, not leakage. Widening the truncation was tried
      and changed nothing.
    </p>

    <h3>10. The level scale and the colours</h3>
    <p>
      One function turns a level into a colour for the curves, the sonogram, the trailing wall and the key. A
      level <ManualMath tex="L" /> on a chart whose range is <ManualMath tex="R" /> dB maps to a position
      <ManualMath tex="u=(L+R)/R" />, clipped to the range 0 to 1. The lookup index is
    </p>
    <ManualMath display tex="\text{index}=\mathrm{round}\Big(255\,\big(\phi+(1-\phi)\,u\big)\Big),\qquad \phi_{\mathrm{Viridis,\,Jet}}=\tfrac17,\quad \phi_{\mathrm{Hot,\,Grey}}=0.325" />
    <p>
      The lift <ManualMath tex="\phi" /> is the app's own choice. It squeezes the level scale into the upper part of
      the ramp, so the quiet half of a surface is not painted in a near-black. The part of the ramp the levels no
      longer reach is not wasted. The body fill of the flat chart is the true floor colour, and it hides the slices
      behind each curve.
    </p>
    <p>
      The 3D surface reproduces the old projection by construction. It has a 1 × 1 floor whatever the axis ranges,
      a parallel projection, and shading of <ManualMath tex="(1+\cos\theta)/2" /> per cell. A drag turns it at 200
      pixels per radian with a 4° snap. A wheel notch moves the camera a tenth of its arm.
    </p>

    <h3>11. What this measurement cannot tell you</h3>
    <ul>
      <li>
        <strong>The step droops.</strong> A real step has a DC value. The measured one is cut off below the
        stimulus's lowest frequency. Only the fast events (rise, overshoot, settling) are the DUT's.
      </li>
      <li>
        <strong>An octave measures its own filter</strong> below <ManualMath tex="T_{\mathrm{lim}}" />. A loudspeaker
        or an amplifier decays in milliseconds, so its low octaves are filter-limited.
      </li>
      <li>
        <strong>The record is finite.</strong> A stored result keeps 131&nbsp;072 samples. Any decay longer than
        that is cut, and its fits are absent.
      </li>
      <li>
        <strong>Noise and speech stimuli make no packets.</strong> There is no harmonic distortion to read.
        Their distortion is a raised floor that nothing can separate out.
      </li>
    </ul>
  </div>
</template>
