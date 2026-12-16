<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import ManualDiagram from '../../components/ManualDiagram.vue'
import ManualMath from '../../components/ManualMath.vue'
import ManualShot from '../../components/ManualShot.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { BUTTERWORTH, ELLIPTIC, FILTER_CORNER_HZ } from '../../sim/filters'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// The roots of the simulator's fifth-order filters, from the same prototype table the DUTs are
// built from — i.e. what a good fit of one of them should find, drawn where the map would put it.
function roots(prototype: typeof BUTTERWORTH): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = []
  for (const [sigma, omega] of prototype.polePairs) {
    const re = sigma * FILTER_CORNER_HZ
    const im = omega * FILTER_CORNER_HZ
    out.push([re, im], [re, -im])
  }
  out.push([-prototype.realPole * FILTER_CORNER_HZ, 0])
  return out
}

const cornerCircle = Array.from({ length: 241 }, (_, i) => {
  const a = (i / 240) * 2 * Math.PI
  return [FILTER_CORNER_HZ * Math.cos(a), FILTER_CORNER_HZ * Math.sin(a)] as const
})

const butterworth = computed<ManualSeries[]>(() => [
  { name: `${FILTER_CORNER_HZ / 1000} kHz circle`, points: cornerCircle, color: 'grey', dashed: true },
  { name: 'Poles', points: roots(BUTTERWORTH), color: 'right', kind: 'points' },
])

const elliptic = computed<ManualSeries[]>(() => [
  { name: `${FILTER_CORNER_HZ / 1000} kHz circle`, points: cornerCircle, color: 'grey', dashed: true },
  { name: 'Poles', points: roots(ELLIPTIC), color: 'right', kind: 'points' },
  {
    name: 'Zeros',
    points: ELLIPTIC.zeroOmegas.flatMap((z) => [
      [0, z * FILTER_CORNER_HZ] as const,
      [0, -z * FILTER_CORNER_HZ] as const,
    ]),
    color: 'left',
    kind: 'points',
  },
])

// Equal aspect, the way the app's map is drawn: the chart is 640 wide with 52 + 16 of padding, so
// a 5000 Hz span across needs 572 px of plot and 572 px of plot height — 618 px of chart — for the
// circle to come out a circle. It is the same argument the Nyquist view's aspect lock rests on.
const SQUARE_HEIGHT = 618
const markers: ManualMarker[] = [{ x: 0, color: 'grey' }]

// Where the roots come from, top to bottom.
const chain = `flowchart TD
  A["Measure a response<br/>with a phase"] --> B["The complex curve on screen<br/>windowed, sign-corrected, delay-corrected"]
  B --> C["Fit a rational model H(s)<br/>to that curve"]
  C --> D["Find the roots<br/>of the two polynomials"]
  D --> E["The map, the table<br/>and the formula"]`

// What to do when the map shows a pole in the right half-plane.
const rhpFlow = `flowchart TD
  A["A pole sits in the right half-plane"] --> B{"Is Restore removed delay ticked<br/>on a chirp run?"}
  B -->|No| C["Tick it and read the map again"]
  B -->|Yes| D{"Did the removed delay come to<br/>a fraction of a sample?"}
  D -->|Yes| E["The order is too high.<br/>Lower Poles, or lower Zeros"]
  D -->|No| F{"Is the fit error above 0.5 dB?"}
  F -->|Yes| G["Raise the order, or narrow the<br/>frequency window"]
  F -->|No| H["Check Invert loop sign<br/>and the right-channel reference"]`
</script>

<template>
  <div>
    <h1>The pole–zero map</h1>

    <p>
      The map shows where the <strong>poles</strong> and <strong>zeros</strong> of your DUT lie. Poles and
      zeros (together called <strong>roots</strong>) are the few numbers that describe a filter or an
      amplifier completely. This is the fourth view of the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      screen and the
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screen. Its toolbar button is <strong>P/Z</strong>. The Display panel calls it <strong>Poles/zeros</strong>.
    </p>
    <p>
      This view does <em>not</em> plot your measurement. The
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>
      views both draw the response itself. This view draws a <strong>fitted model</strong> of the response.
      The model is a fraction of two polynomials. The map plots the roots of those polynomials. A point on
      a Nyquist curve is a gain at one frequency. A point here is a frequency and a damping. It has no gain.
    </p>
    <p>
      The
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>
      draws the same plane with the model's <em>level</em> shown across it. It shares this view's
      <strong>s-plane radius</strong> setting. Its Transfer function tab writes the model out as a formula.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>s-plane</td>
          <td>
            A map of complex frequency. A complex frequency <strong>s</strong> has two parts. Across is σ
            (sigma), how fast a signal grows or dies away. Up is jω, an ordinary sine frequency. Real sine
            waves live on the vertical line σ = 0.
          </td>
        </tr>
        <tr>
          <td>Transfer function H(s)</td>
          <td>
            The DUT's response written as one polynomial divided by another. The polynomials are in s.
          </td>
        </tr>
        <tr><td>Zero</td><td>A value of s where the top polynomial is zero. The response is zero there.</td></tr>
        <tr>
          <td>Pole</td>
          <td>
            A value of s where the bottom polynomial is zero. The response would be infinite there. It is
            one of the DUT's own natural modes.
          </td>
        </tr>
        <tr><td>Root</td><td>A pole or a zero.</td></tr>
        <tr>
          <td>Conjugate pair</td>
          <td>Two roots that mirror each other across the horizontal axis. Real circuits make roots in pairs.</td>
        </tr>
        <tr>
          <td>Natural frequency (f)</td>
          <td>The distance of a root from the origin, in hertz. The panel lists it as <em>f</em>.</td>
        </tr>
        <tr>
          <td>Damping ratio (ζ)</td>
          <td>
            How quickly a mode dies away. It is the root's angle from the vertical axis. With ζ = 0 it
            never dies away. With ζ = 1 it does not ring.
          </td>
        </tr>
        <tr>
          <td>Q</td>
          <td>The same thing as damping, turned upside down: Q = 1 / (2ζ). A high Q rings for a long time.</td>
        </tr>
        <tr>
          <td>LHP, RHP</td>
          <td>
            The left and the right half of the plane. A pole in the LHP is stable. A pole in the RHP grows
            by itself, like an oscillator.
          </td>
        </tr>
        <tr>
          <td>Order</td>
          <td>How many poles the model has. A fifth-order filter has five.</td>
        </tr>
        <tr>
          <td>Measured band</td>
          <td>The stretch of frequency the plotted curve covers. Only that stretch can speak for the fit.</td>
        </tr>
        <tr>
          <td>Extrapolation</td>
          <td>A figure the fit produced outside the measured band. The sweep never checked it.</td>
        </tr>
        <tr>
          <td>rms</td>
          <td>Root mean square: the typical size of an error, with larger errors counting more.</td>
        </tr>
      </tbody>
    </table>

    <h2>How to open the map</h2>
    <ol>
      <li>
        Measure a frequency response, with a phase. Make the right channel the reference. The screen
        refuses the complex views without a phase, and says why.
      </li>
      <li>Press <strong>P/Z</strong> in the chart toolbar.</li>
      <li>
        On a chirp run, open the <strong>Display</strong> item on the icon rail. Tick
        <strong>Restore removed delay</strong>.
      </li>
      <li>
        Open the <strong>Poles &amp; zeros</strong> tab in the results drawer. It holds the fit controls
        and the table.
      </li>
      <li>
        Read the <strong>Fit error</strong> tile first. If it is amber, the roots describe nothing.
      </li>
    </ol>
    <div class="manual-note">
      <p>
        The Poles &amp; zeros and Transfer function tabs exist only under the four complex views. Under
        <strong>Bode</strong> they are hidden.
      </p>
    </div>

    <ManualDiagram
      :chart="chain"
      label="Flowchart. A measured response with phase becomes the complex curve on screen, a rational model H of s is fitted to that curve, the roots of its two polynomials are found, and they appear on the map, in the table and in the formula."
      caption="Where the roots come from."
    />

    <h2>What poles and zeros are</h2>
    <p>
      A filter or amplifier built from resistors, capacitors, inductors and linear gain has a simple
      response. You can write it as one polynomial divided by another. The variable is the complex frequency
      <strong>s</strong>. Ordinary sine waves lie along one line of the s-plane, s = jω. The rest of the
      plane holds signals that also grow or die away. The roots of the two polynomials describe the whole
      circuit, apart from an overall gain.
    </p>
    <ul>
      <li>
        A <strong>zero</strong> is where the top polynomial is zero, so the response is zero there. A zero
        on the jω line is a frequency the circuit lets nothing through. It is a notch.
      </li>
      <li>
        A <strong>pole</strong> is where the bottom polynomial is zero, so the response would be infinite.
        It is a <strong>natural mode</strong>: what the circuit does by itself after a kick.
        <ul>
          <li>A pole on the real axis is a plain decay, like a capacitor discharging through a resistor.</li>
          <li>
            A conjugate pair off the axis is a ring at its own frequency. It dies away at a rate set by how
            far the pair sits from the jω line.
          </li>
          <li>A pole in the right half-plane <em>grows</em>. That is an oscillator.</li>
        </ul>
      </li>
    </ul>
    <p>
      <strong>How the roots bend the Bode plot.</strong> Each root bends the response at its own frequency.
      The bends add up.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr><th>Root</th><th>Magnitude above it</th><th>Phase across it</th></tr>
      </thead>
      <tbody>
        <tr><td>One real pole</td><td>Falls 20 dB per decade (6 dB per octave). It is −3 dB at the corner.</td><td>Turns by −90°. It is −45° at the corner.</td></tr>
        <tr><td>One real zero</td><td>Rises 20 dB per decade.</td><td>Turns by +90°.</td></tr>
        <tr><td>A pole pair</td><td>Falls 40 dB per decade. It peaks at the corner, and the peak grows with Q.</td><td>Turns by −180°. It turns faster when Q is higher.</td></tr>
        <tr><td>A zero in the right half-plane</td><td>Rises 20 dB per decade, like any zero.</td><td>Turns by −90°, the wrong way. It is the mark of a delay or an all-pass.</td></tr>
      </tbody>
    </table>
    <p>Three examples:</p>
    <ul>
      <li>A single RC low-pass is one real pole at 1/(2πRC).</li>
      <li>
        A coupling capacitor is a zero at DC with a pole at its corner. That is why the response rises from
        DC and then levels off.
      </li>
      <li>
        The simulator's fifth-order Butterworth is five poles and no zeros. That is why its skirt falls at
        100 dB per decade.
      </li>
    </ul>
    <p>
      Read the other way, the slopes and phase turns of a Bode plot show roughly how many roots to expect. That is a good check on what the fit reports.
    </p>

    <h2>What the map plots</h2>
    <p>
      The axes are in <strong>hertz</strong>. Across is <strong>σ/2π</strong> and up is <strong>jω/2π</strong>.
      A pole at 2 kHz therefore sits 2 kHz from the origin, and the numbers read like the Bode plot's.
    </p>
    <ul>
      <li>Poles are violet crosses (×). Zeros are teal circles (○).</li>
      <li>Conjugate pairs are drawn as the pair they are, one above the axis and one below.</li>
      <li>
        Both axes share one scale, as on the Nyquist view. The shape matters. A Butterworth's poles lie on
        a circle, and on unequal axes they would not look like it.
      </li>
    </ul>

    <ManualChart
      :series="butterworth"
      :markers="markers"
      :x-log="false"
      :x-min="-2500"
      :x-max="2500"
      :y-min="-2500"
      :y-max="2500"
      x-label="σ / 2π (Hz)"
      y-label="jω / 2π (Hz)"
      :height="SQUARE_HEIGHT"
      caption="The simulator’s fifth-order Butterworth at 2 kHz, as its designer placed it. Five poles sit evenly on the 2 kHz circle, all in the left half-plane, with no zeros. The outer pair has Q 0.618. The inner pair has Q 1.618. A real pole sits at the corner. A good fit of this DUT should find these roots."
    />

    <h3>What is on the map</h3>
    <p>
      The <strong>s-plane radius</strong> switch has two settings, <strong>Linear</strong> and
      <strong>Log</strong>. It sits in the <strong>View</strong> menu of the chart toolbar and in the
      <strong>Display</strong> item of the rail. Both write one setting. Both settings draw this furniture:
    </p>
    <ul>
      <li>
        <strong>Two half-planes.</strong> The left is plain and labelled <em>LHP · stable</em>. The right is
        tinted red and labelled <em>RHP · unstable</em>. A root on the wrong side is on a different colour
        before you read anything.
      </li>
      <li>
        <strong>Constant-damping rays</strong>, dotted, at ζ 0.1, 0.3, 0.5 and 0.707. Each is labelled with
        its Q. A root on the 0.707 ray is a Butterworth-like pair with Q 0.71. A root between the 0.1 ray
        and the jω axis rings for many cycles. The rays are straight in both settings.
      </li>
      <li>
        <strong>Roots, coloured by where they are.</strong>
        <ul>
          <li>In the band: violet × and teal ○, with a label giving the frequency and Q of each pair.</li>
          <li>
            Out of the band: faded grey, with an <strong>amber</strong> label. It is an extrapolation and is
            marked as one.
          </li>
          <li>In the right half-plane: red, labelled as an unstable pair.</li>
        </ul>
      </li>
      <li>
        <strong>A legend under the plot.</strong> It names what is drawn and shows the band in figures. It
        says how many out-of-band roots are hidden when <strong>Hide out of band from the plot</strong> has
        left some off.
      </li>
    </ul>
    <p>
      <strong>Linear</strong> draws dashed rings at round frequencies. It draws the measured band as a
      <strong>green line on the jω axis</strong>. In hertz, the band is only a stretch of that axis. Roots
      often span several decades, so the low ones end up as a dot on the origin. When that happens, a small
      <strong>near the origin</strong> inset appears in the corner. It redraws that neighbourhood at its own
      scale, with a leader to the spot it enlarges.
    </p>
    <p>
      <strong>Log</strong> draws a ring at every decade: 10 Hz, 100 Hz, 1 kHz, 10 kHz. It draws the measured
      band as a <strong>green half-ring</strong> on the stable side, between the two decades it spans. A root
      inside the green is one the sweep constrained. Log scales the distance from the origin and leaves the
      angle alone, so damping still reads as an angle.
    </p>

    <h2>Reading the map</h2>
    <ul>
      <li>
        <strong>Left of the vertical axis is stable.</strong> A pole in the right half-plane is a growing
        exponential, an oscillator. The panel flags it as <em>RHP</em>. If your DUT plainly is not
        oscillating, the fit is at fault, not the DUT. The usual causes are too high an order and too narrow a
        window. A phase sign the measurement could not know is another.
      </li>
      <li>
        <strong>Distance from the origin is the natural frequency</strong>, |s|/2π. The panel lists it as
        <em>f</em>. Distance from the jω axis is the damping. A pole close to the axis rings for a long
        time. A pole on the real axis does not ring.
      </li>
      <li>
        <strong>Q is the angle.</strong> A conjugate pair at ±45° from the real axis has Q = 0.71. A pair
        near the jω axis has a high Q and a tall, narrow peak in the response. The simulator's
        <button type="button" class="manual-link" @click="showPage('sim-marginally-stable')">Marginally stable</button>
        model is the extreme case, with a Q of 500.
      </li>
      <li>
        <strong>Zeros on the jω axis are notches.</strong> An elliptic filter's stopband nulls are exactly
        that. No other DUT in the simulator has them.
      </li>
      <li>
        <strong>The green band is the measured band.</strong> It is the stretch of frequency the sweep
        covered, and so the only stretch the fit can speak for.
      </li>
    </ul>

    <ManualChart
      :series="elliptic"
      :markers="markers"
      :x-log="false"
      :x-min="-2500"
      :x-max="7000"
      :y-min="-4500"
      :y-max="4500"
      x-label="σ / 2π (Hz)"
      y-label="jω / 2π (Hz)"
      :height="360"
      caption="The elliptic filter of the same order and corner. It is the one simulator DUT with zeros. The poles have moved close to the jω axis, which is the passband ripple. Two zero pairs sit on the axis itself at 3.48 and 5.31 kHz, where its stopband nulls are. This window is wider than the Butterworth's, so the axes here are not square."
    />

    <h2>The Poles &amp; zeros tab</h2>
    <p>
      The tab sits in the results drawer. It fits the <em>same</em> curve the chart draws. The table can
      never describe a different curve from the one on screen. It holds four tiles, a frequency strip, a
      table and, when needed, warnings.
    </p>

    <h3>The four tiles</h3>
    <SettingsTable
      :headings="['Tile', 'What it says']"
      :rows="[
        ['Order', 'The size of the model: the larger of the pole count and the zero count. The line under it splits the count. A pair counts as two.'],
        ['Fit error', 'The rms difference between the model and the measurement, in dB. Under it is the peak difference. The tile turns amber above 0.5 dB.'],
        ['DC gain', 'The model\'s gain at 0 Hz, in dB. It shows ≈ and the words extrapolated when the figure comes from below the swept band.'],
        ['Roots out of band', 'How many table rows lie outside the measured band. A pair counts once. The line under it says which kinds.'],
      ]"
    />

    <h3>The frequency strip</h3>
    <p>
      The strip lays every root on one log-frequency line. Poles sit above the line and zeros below it. The
      measured band is shaded green behind them. This shows at a glance whether a root was measured or
      extrapolated.
    </p>
    <ul>
      <li>A pair carries <strong>×2</strong> after its frequency. A right-half-plane root carries <strong>RHP</strong>.</li>
      <li>
        A root more than two decades outside the band is not given a place of its own. It is drawn at the
        end of the strip with an arrow and its frequency. A zero at the origin would otherwise stretch the
        strip and squash everything you measured.
      </li>
    </ul>

    <h3>The table</h3>
    <SettingsTable
      :headings="['Column', 'What it says']"
      :rows="[
        ['Root', 'Pole or Zero. Poles come first, then zeros. Each group rises in frequency.'],
        ['f', 'The natural frequency of the root, |s|/2π.'],
        ['Q', 'The quality factor of a pair. A single real root has none and shows a dash.'],
        ['Order', '×2 (pair) for a conjugate pair. ×1 for a single real root.'],
        ['Status', 'RHP for a right-half-plane root. Then in band or out of band.'],
      ]"
    />

    <h3>The warnings</h3>
    <p>The panel warns, in this order, when it applies.</p>
    <ul>
      <li>
        <strong>The removed delay is still out.</strong> A chirp run's removed delay is not in the curve.
        Expect too high an order and a right-half-plane pair. Tick <strong>Restore removed delay</strong>.
      </li>
      <li>
        <strong>The model does not follow the measurement.</strong> The fit error is above 0.5 dB. Treat
        the values as meaningless. Raise the order, or narrow the frequency window.
      </li>
      <li><strong>DC gain is extrapolated.</strong> The lowest root sits below the measured band.</li>
      <li><strong>Every root lies outside the measured band.</strong> The sweep constrains no component.</li>
      <li>
        <strong>Most of the model is extrapolation.</strong> More than half the entries are out of band.
        The panel suggests a lower order.
      </li>
      <li>
        <strong>One pole–zero pair cancels</strong> (or two, or more). The pair moves the response by under
        1 dB across the band. The fit is spending order on noise. Lower the order.
      </li>
    </ul>

    <h2>Where the roots come from</h2>
    <p>
      The roots are <strong>fitted</strong>, not measured. The panel fits a rational s-domain model to
      exactly the curve on screen: windowed, sign-corrected and delay-corrected. The map draws that model's
      roots, so the table and the picture can never describe different things.
    </p>
    <p>
      The fit error makes either of them falsifiable. It says plainly when the model does not follow the
      measurement. The dashed near-black model contour on the Nyquist and Nichols views is the same check
      by eye.
    </p>
    <p>
      Only <strong>one run</strong> is ever fitted, however many are on the chart. Everything derived reads
      that one run:
    </p>
    <ul>
      <li>this panel and the <strong>Transfer function</strong> panel;</li>
      <li>the roots on this map and all three |H(s)| views;</li>
      <li>the fitted model and the margins on Nyquist and Nichols.</li>
    </ul>
    <p>
      With more than one run on the chart, the <strong>Fit</strong> box says which. The chart header names
      it as “Fitted model of …”.
    </p>

    <SettingsTable
      :headings="['Control', 'What it does']"
      :rows="[
        ['Fit', 'Shown only when there is a choice: the live run and each checked history item. Automatic is the default. It fits the live run, or the first history item you checked when nothing is live.'],
        ['Fit (a run you pick)', 'A run you pick stays picked until you change it. If it leaves the chart, Automatic takes over. It comes back if you tick that run again. Two results with the same name are numbered in the order you checked them.'],
        ['Fit (a stored result)', 'A stored result is fitted as it was saved. Its chirp removed a delay that was not kept. Restore removed delay cannot put it back, and the panel says so.'],
        ['Choose order automatically', 'Ticked by default, in the tab header. It tries orders 1 to 8 and takes the lowest that fits about as well as the best, with as many zeros as poles. It stops climbing once the model is inside the measurement’s own ripple (0.1 dB rms). A flat amplifier gets a low order, not roots invented to chase noise.'],
        ['Poles', 'Appears when you untick the box above. The denominator order: how many poles the model may have, 1 to 10.'],
        ['Zeros', 'The numerator order, never more than Poles. Set it to 0 for an all-pole DUT, such as any of the four classic filters or most amplifiers. With as many zeros as poles, the fitter spends them on noise and invents right-half-plane poles to go with them.'],
        ['Hide out of band from the plot', 'On by default. A display option in the Display item, on both s-plane views. It leaves out the roots outside the swept band and rescales the plot to what is left. It does not touch the fit. The table still lists them, flagged, and H(s) keeps them.'],
      ]"
    />

    <h2>On a chirp run, restore the delay first</h2>
    <p>
      The chirp estimator removes a bulk delay from every record. On a filter, that delay is the filter's
      <em>own</em>. The Butterworth's impulse peaks 256 µs in, so that is what gets removed.
    </p>
    <p>
      What is left is the response with a phase <em>lead</em> on it. A lead is not a rational function of s.
      The fitter, told to use no zeros, distorts the poles to imitate it.
    </p>
    <p>
      The chirp estimator reports the delay it removed. The status strip shows it as
      <strong>DUT delay … samples</strong>. A stepped run removes nothing and needs no such care.
    </p>

    <p>
      An earlier bench run measured this on the simulator's Butterworth. The window was 100 Hz – 2 kHz,
      with Poles 5 and Zeros 0. The table shows the fit with the delay left removed, and then restored.
    </p>
    <SettingsTable
      :headings="['Restore removed delay', 'What the fit reports']"
      :rows="[
        ['Off', '1.98 kHz Q 0.61 in the right half-plane, 2.16 kHz Q 1.33, a real pole at 3.91 kHz. The fit error is 0.053 dB rms.'],
        ['On', '1.85 kHz Q 0.589, 1.98 kHz Q 1.652, a real pole at 2.60 kHz, all in the left half-plane. The fit error is 0.006 dB rms.'],
      ]"
    />
    <p>
      The second row is the filter. Q 0.618 and 1.618 are what a fifth-order Butterworth has. The
      right-half-plane pole in the first row is an artefact of the missing delay. The DUT does not do it.
      So on a chirp run, <strong>tick Restore removed delay before reading the map</strong>. Even at its
      best, the fit is an <em>equivalent</em> model over the fitted band. The real pole lands at 2.6 kHz
      rather than 2.0. That is what 0.006 dB of fit error buys, and it is what a root list is worth.
    </p>
    <p>The examples further down show the same thing with a different window.</p>

    <h2>Right-half-plane roots: delay, or too high an order</h2>
    <p>
      Both produce them. The removed delay is only one of the two.
    </p>
    <ul>
      <li>
        <strong>The delay is large</strong>, like the Butterworth's 14 samples. Restoring it moves the
        roots a long way.
      </li>
      <li>
        <strong>The delay is a fraction of a sample.</strong> The checkbox then changes nothing. A
        right-half-plane pair means the order is too high.
      </li>
    </ul>
    <p>
      Example: a push-pull EL84 amplifier, chirp 13 Hz–91 kHz, with 0.213 samples removed (about a
      microsecond). An order set by hand to 6 produced two right-half-plane pairs at 74.9 and 84.7 kHz.
      Their Q changed by only 0.011 with the delay restored. The tell is the fit error. That fit was
      already flat to 0.05 dB at order 1, so the extra roots bought nothing.
    </p>

    <ManualDiagram
      :chart="rhpFlow"
      label="Flowchart. A pole in the right half-plane. If Restore removed delay is not ticked on a chirp run, tick it. Otherwise, if the removed delay was a fraction of a sample, lower the order. Otherwise, if the fit error is above 0.5 dB, raise the order or narrow the window. Otherwise check Invert loop sign and the right-channel reference."
      caption="What to do with a right-half-plane pole."
    />

    <div class="manual-note">
      <p>
        <strong>The DC gain is a reading only when every root is above the band.</strong> Then the response
        is flat from the lowest root down to DC, and the figure is the passband gain.
      </p>
      <p>
        A root <em>below</em> the band means the model bends on the way down, through a corner the sweep
        never reached. The panel marks the figure <strong>≈ … · extrapolated</strong> and names the root.
      </p>
      <p>
        Example: on the EL84 above, an order-6 fit put a pole at 7.65 Hz against a zero at 3.00 Hz. That is
        the amplifier's coupling, half seen. It quoted a DC gain of 18.43 dB. The measured passband
        gain was 26.58 dB. The fit error was only 0.008 dB rms. An excellent fit and a confidently wrong
        headline number do not conflict. Only one of them is about the measurement.
      </p>
    </div>

    <div class="manual-note">
      <p>
        <strong>A root outside the measured band is an extrapolation.</strong> The sweep constrains the
        response between its endpoints and says nothing beyond them. A pole placed out there is whatever
        the fit needed to bend the in-band curve. It is often roughly right and sometimes a decade out. It
        is never a measurement.
      </p>
      <p>
        <strong>Widen the sweep rather than trusting one.</strong> The window is fitted to the roots. One
        wild root also squeezes every real root into a pixel at the origin. That is why
        <strong>Hide out of band from the plot</strong> is ticked by default.
      </p>
    </div>

    <h2>Out of band is not out of the model</h2>
    <p>
      <strong>Hide out of band from the plot</strong> hides those roots from the <em>plot</em> only. The
      table, the fit error and <strong>H(s)</strong> stay exactly as they were. That is deliberate. A
      rational fit is one function, solved as a whole, and the fit error is quoted against all of it. If
      you print a subset, the formula matches neither the number beneath it nor the dashed curve over the
      measurement.
    </p>
    <p>
      <strong>A root that is out of band can still change the in-band curve.</strong> Example: the
      simulator's first-order filter, measured over 4 Hz – 22.7 kHz. The automatic order returned the
      correct 2.02 kHz pole. It also returned a 24.1 kHz zero pair at Q 557 and a 58.2 kHz pole pair. All
      three were flagged out of band. Deleting those three from H(s) would change the model by:
    </p>
    <ul>
      <li>0.01 dB at 1 kHz;</li>
      <li><strong>1.4 dB at 10 kHz;</strong></li>
      <li><strong>9.1 dB at 20 kHz;</strong></li>
      <li><strong>17.6 dB at the band edge.</strong></li>
    </ul>
    <p>A high-Q pair just above the top of the sweep carries the whole top of the band.</p>
    <p>To keep roots out of the model, change the <strong>order</strong>, not the checkbox:</p>
    <ol>
      <li>Untick <strong>Choose order automatically</strong>.</li>
      <li>Set <strong>Poles</strong> to the number of entries the band really constrained.</li>
      <li>Set <strong>Zeros</strong> to 0 for an all-pole DUT.</li>
    </ol>
    <p>The panel says so itself when most of the model is extrapolation.</p>

    <h2>Hover, zoom and the range</h2>
    <ul>
      <li>
        <strong>Hover a root.</strong> A ring appears. A tooltip gives its kind, natural frequency, Q and
        damping ζ. It says whether the root is in the band, out of it, or in the right half-plane. The
        same figures appear on the line above the plot.
      </li>
      <li>
        <strong>Drag a box</strong> to zoom. <strong>Reset zoom</strong> returns to the window the map
        opens on. That window is fitted to the roots that are drawn. Hiding the out-of-band ones therefore
        changes the scale.
      </li>
      <li>
        <strong>Autofit</strong> and <strong>Set axis</strong> are on the chart toolbar. Autofit writes the
        fitted window into the range boxes. Set axis types the window.
      </li>
      <li>
        <strong>Restore removed delay</strong> and <strong>Invert loop sign</strong> (in the Stability
        item) change the curve the fit is taken over. They move the roots too.
      </li>
    </ul>

    <h3>Pole/zero range (Hz)</h3>
    <p>
      This section is in the <strong>Range</strong> item of the rail. It sets the window of the map.
    </p>
    <ul>
      <li>
        <strong>Auto</strong> is the default. The window is square, centred on the origin and wide enough
        for every root drawn. Square matters because it lets you read damping as an angle. If you stretch
        one axis, a 45° line is no longer ζ = 0.707.
      </li>
      <li>
        Untick <strong>Auto</strong> and four boxes appear: <strong>σ/2π from</strong>,
        <strong>σ/2π to</strong>, <strong>jω/2π from</strong> and <strong>jω/2π to</strong>. They are in
        hertz, on the axes the chart labels. Negative σ is to the left, where a stable pole lives.
      </li>
      <li>
        The boxes open on the fitted window, rounded out to three significant figures. Unticking Auto
        changes nothing by itself. <strong>Autofit</strong> writes the fitted window back into them.
      </li>
      <li>
        Under the <strong>Log</strong> radius, the bounds are warped exactly as the roots are. A bound you
        type lands where a root at that frequency would.
      </li>
    </ul>
    <div class="manual-warning">
      <p>
        <strong>A hand-set window is drawn exactly as given. Two axes of different spans tilt the angles
        that damping is read from. Keep the two spans equal, or go back to Auto, when you take ζ off the
        picture.</strong> The hover readout and the table are not affected by the window.
      </p>
    </div>
    <p>
      The range is a window, <em>not</em> a filter. A root outside it is off the plot. It is still in the
      fit, still listed in the Poles &amp; zeros tab and still part of H(s).
      <strong>Hide out of band from the plot</strong> changes which roots are drawn, and it moves the fitted
      window with them.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      Repeat these on the built-in simulator. You need no hardware. The roots can shift in the last digit
      from run to run, because the simulator adds noise.
    </p>
    <h3>Common set-up</h3>
    <ol>
      <li>
        In the status bar, choose the DUT <strong>Butterworth LP (2 kHz)</strong>. Leave
        <strong>Noise</strong> ticked.
      </li>
      <li>Open the <strong>Frequency response</strong> measurement. Use the chirp. It is the default.</li>
      <li>
        Open the <strong>Generator</strong> item (<strong>Alt+1</strong>). Set <strong>Span (Hz)</strong> to
        24000 and <strong>Averages</strong> to 4. Leave the rest at its default: Output voltage, 0 dBV, Start 2 Hz,
        Resolution 1.46, Smoothing 1/24, and <strong>Right channel is reference</strong> on.
      </li>
      <li>
        Open the <strong>Range</strong> item (<strong>Alt+3</strong>). Set the <strong>Frequency range (Hz)</strong>
        to <strong>From</strong> 100 and <strong>To</strong> 5000.
      </li>
      <li>Press <strong>Single</strong>. It takes about 8 seconds. The status strip reads <em>DUT delay 14.1 samples</em>.</li>
      <li>Press <strong>P/Z</strong>. Open the <strong>Poles &amp; zeros</strong> tab.</li>
    </ol>

    <h3>1. The removed delay is still out</h3>
    <ManualShot
      shot="pz-butter-delay-out"
      :width="1246"
      :height="834"
      alt="The pole-zero map of the Butterworth with the delay still out. Red crosses at 4.11 kHz and 4.86 kHz lie in the right half-plane. Violet crosses and teal circles lie in the left half-plane."
      caption="Butterworth, delay not restored, automatic order. Red crosses are poles in the right half-plane."
    />
    <ManualShot
      shot="pz-butter-delay-out-panel"
      :width="1246"
      :height="792"
      alt="The Poles and zeros tab for the same fit: order 7, fit error 0.022 dB, two roots out of band, a table of eight roots, and a yellow warning that the removed delay is still out."
      caption="The Poles & zeros tab for the same fit."
    />
    <p>
      <strong>Settings:</strong> the common set-up. <strong>Restore removed delay</strong> is off, and
      <strong>Choose order automatically</strong> is on.
    </p>
    <ul>
      <li>The fit picked <strong>order 7</strong>: seven poles and seven zeros. The Butterworth has five poles.</li>
      <li>
        The <strong>Fit error</strong> is a very good <strong>0.022 dB</strong> rms, with a peak of
        0.378 dB. The roots are still wrong.
      </li>
      <li>
        Two poles are in the right half-plane. One is a real pole at 4.11 kHz.
        The other is a pair at 4.86 kHz with Q 0.648. The DUT cannot do that.
      </li>
      <li>
        The in-band poles are at 2.00 kHz (Q 1.632) and 2.24 kHz (Q 0.603).
        The in-band zeros are at 3.08 kHz (Q 0.847) and 4.45 kHz (Q 1.540).
        Two more zeros are out of band: 5.63 kHz (Q 7.1) and 6.06 kHz.
      </li>
      <li>The yellow warning names the cause: <em>The removed delay is still out</em>, 14.1 samples.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> a small fit error does not prove the roots are real. A model with
      enough roots can follow any curve. The warning and the right-half-plane poles are what give this fit
      away.
    </p>

    <h3>2. The delay restored: five poles, all at 2 kHz</h3>
    <p>
      Open the <strong>Display</strong> item (<strong>Alt+4</strong>). Tick <strong>Restore removed delay</strong>.
      Leave the order on automatic.
    </p>
    <ManualShot
      shot="pz-butter-auto-panel"
      :width="1246"
      :height="647"
      alt="The Poles and zeros tab after restoring the delay: order 5, fit error 0.003 dB, three roots out of band. The three poles cluster at about 2 kHz inside the green measured band. Three zeros lie well above the band."
      caption="Delay restored, automatic order."
    />
    <ul>
      <li>The order falls to <strong>5</strong> (five poles, five zeros). The fit error is <strong>0.003 dB</strong> rms, peak 0.026 dB.</li>
      <li>
        The three poles all sit at about 2 kHz: 2.00 kHz with Q 1.632, 2.02 kHz with Q 0.619, and a real pole
        at 2.04 kHz. A fifth-order Butterworth has Q 1.618 and 0.618, and every pole on the 2 kHz circle.
      </li>
      <li>
        Three zeros are out of band: 10.5 kHz (Q 1.53), 11.6 kHz (Q 0.80) and 31.4 kHz.
        The 11.6 kHz pair is in the right half-plane. The legend under the plot says <em>3 out of band, hidden</em>.
      </li>
      <li><strong>Roots out of band</strong> shows 3, and the table flags them.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> read the in-band poles. They are the answer. The out-of-band zeros
      only help the fit bend the curve. Do not read the right-half-plane zero as a fault of the DUT. The
      sweep says nothing out there.
    </p>

    <h3>3. Poles 5, Zeros 0</h3>
    <p>
      Untick <strong>Choose order automatically</strong>. Set <strong>Poles</strong> to 5 and
      <strong>Zeros</strong> to 0.
    </p>
    <ManualShot
      shot="pz-butter-restored"
      :width="1246"
      :height="834"
      alt="The pole-zero map with five violet crosses, all in the left half-plane: a real pole at 2.56 kHz on the axis and two pairs at 1.83 and 1.99 kHz. No zeros."
      caption="Butterworth, delay restored, Poles 5, Zeros 0."
    />
    <ul>
      <li>The fit error is <strong>0.230 dB</strong> rms, peak 1.477 dB. The tile stays green.</li>
      <li>
        The roots are a pair at 1.83 kHz (Q 0.596) and a pair at 1.99 kHz (Q 1.665).
        A real pole sits at 2.56 kHz. All are in band and in the left half-plane. No zero appears.
      </li>
      <li>The Q values are close to the design's 0.618 and 1.618. The frequencies are not all at 2 kHz.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> an all-pole model is an <em>equivalent</em> model of the band. It
      has no zeros to help it. The poles move to make up for them. Treat it as a good description of the
      curve, not as the exact roots of the DUT.
    </p>

    <h3>4. The same model on a Log radius</h3>
    <p>
      Open the <strong>View</strong> menu in the chart toolbar. Under <strong>Radius</strong>, press
      <strong>Log</strong> next to <strong>s-plane radius</strong>.
    </p>
    <ManualShot
      shot="pz-butter-log"
      :width="1246"
      :height="834"
      alt="The same five poles on a Log s-plane radius. Rings are drawn at 10 Hz, 100 Hz, 1 kHz and 10 kHz. A green region on the left half fills the measured band."
      caption="The same fit with the Log radius. The green region is the measured band."
    />
    <p>
      Nothing about the roots changes. Their angles are the same. The rings are now at every decade. The green half-ring runs from about 100 Hz to about 5 kHz. That is the measured band, 101.1 Hz – 4.98 kHz.
      Every pole sits inside it.
    </p>

    <h3>5. The elliptic filter: zeros on the jω axis</h3>
    <p>
      Change the DUT to <strong>Elliptic LP (2 kHz)</strong>. Set the Frequency range to <strong>From</strong> 100
      and <strong>To</strong> 8000. Keep <strong>Restore removed delay</strong> ticked. Press
      <strong>Single</strong>. Untick <strong>Choose order automatically</strong>. Set <strong>Poles</strong> to 5
      and <strong>Zeros</strong> to 4.
    </p>
    <ManualShot
      shot="pz-elliptic"
      :width="1246"
      :height="834"
      alt="The pole-zero map of the elliptic filter. Violet crosses lie close to the vertical axis. Teal circles and red circles lie almost on the vertical axis at 3.48 and 5.05 kilohertz."
      caption="Elliptic filter, Poles 5, Zeros 4. The zeros sit almost on the jω axis."
    />
    <ul>
      <li>The status strip reads <em>DUT delay 17.3 samples</em>.</li>
      <li>
        Poles: a real pole at 654.1 Hz, a pair at 1.41 kHz (Q 1.528), and a pair at 1.99 kHz (Q 6.929).
        The last pair lies close to the jω axis. That is the passband ripple.
      </li>
      <li>
        Zeros: a pair at 3.48 kHz (Q 18.8) and a pair at 5.05 kHz (Q 11.4). A very high Q means the pair is
        almost on the jω axis. Each pair is a notch. The 3.48 kHz pair is in red. The fit put it a hair into
        the right half-plane.
      </li>
      <li>The <strong>Fit error</strong> is amber: <strong>1.158 dB</strong> rms, peak 13.780 dB.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> the picture shows the right <em>kind</em> of filter. The elliptic's
      stopband nulls are at 3.48 and 5.31 kHz. The fit found 3.48 and 5.05 kHz. The amber fit error says
      not to trust the figures to better than that. Treat the zeros as notches, and the poles near the axis
      as ripple.
    </p>

    <h3>6. A band-pass: one pair of poles, close to the axis</h3>
    <p>
      Change the DUT to <strong>Bandpass</strong>. Open the Generator item. Set <strong>Set generator by</strong> to
      <strong>Input voltage</strong> and the amplitude to −20 dBV. The default output-voltage mode cannot get 0 dBV out of this narrow filter. The run fails, and a message says so. Set the Frequency range to
      <strong>From</strong> 700 and <strong>To</strong> 1400. Press <strong>Single</strong>. Untick
      <strong>Choose order automatically</strong>. Set <strong>Poles</strong> to 2 and <strong>Zeros</strong> to 1.
    </p>
    <ManualShot
      shot="pz-bandpass"
      :width="1246"
      :height="834"
      alt="The pole-zero map of the band-pass. Two violet crosses sit almost on the vertical axis, at plus and minus 1 kilohertz. The label reads 999.9 Hz, Q 19."
      caption="Band-pass, Poles 2, Zeros 1. The pair sits almost on the jω axis."
    />
    <ul>
      <li>
        One pair of poles at <strong>999.9 Hz</strong>, <strong>Q 18.6</strong>. The simulator's band-pass is
        1 kHz with Q 20. The pair is almost on the jω axis, which is what a Q this high looks like.
      </li>
      <li>The <strong>Fit error</strong> is <strong>0.266 dB</strong> rms, peak 0.343 dB.</li>
      <li>
        The zero is at <strong>0.28 Hz</strong>, in the right half-plane, out of band. A band-pass has a
        zero at the origin. The fit puts it a hair away. The panel marks the <strong>DC gain</strong> as
        <em>extrapolated</em> because that root sits below the band.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> the band-pass is one resonance. Its whole character is that one pair.
      The tiny right-half-plane zero is an artefact of the fit at the origin, not a fault. Ignore it, as the
      extrapolation note says. The |H(s)| page shows this model as a surface.
    </p>

    <h3>7. A valve amplifier: roots that span decades</h3>
    <p>
      Change the DUT to <strong>Tube amp</strong>. In the Generator item, set <strong>Span (Hz)</strong> to 96000
      and <strong>Smoothing</strong> to 1/12. Set <strong>Set generator by</strong> back to
      <strong>Output voltage</strong>, at 0 dBV. Set the Frequency range to <strong>From</strong> 10 and
      <strong>To</strong> 90000. Press <strong>Single</strong>. Tick <strong>Choose order automatically</strong>.
    </p>
    <ManualShot
      shot="pz-tube-log"
      :width="1246"
      :height="834"
      alt="The pole-zero map of the tube amplifier on a Log radius. A green region fills the measured band. Poles and zeros cluster near 40 kilohertz, with two red circles just inside the right half-plane."
      caption="Tube amplifier on the Log radius. The legend says 1 out of band, hidden."
    />
    <ul>
      <li>The status strip reads <em>DUT delay 1.0 samples</em>.</li>
      <li>
        The fit picks <strong>order 5</strong>: five poles and four zeros. The <strong>Fit error</strong> is
        <strong>0.209 dB</strong> rms, peak 4.040 dB. <strong>DC gain</strong> reads −0.05 dB.
      </li>
      <li>
        Poles: a pair at 39.5 kHz with Q 17.5, and a pair at 42.0 kHz with Q 1.406.
        A real pole at 275.2 kHz is <strong>out of band</strong>. It is hidden from the plot.
      </li>
      <li>
        Zeros: a pair at 38.4 kHz (Q 3.16) and a pair at 62.0 kHz (Q 7.48). The 62.0 kHz pair is in the
        right half-plane, inside the band.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> the in-band roots are near 40 kHz. The simulator's tube model puts its
      output-transformer resonance there. It is easy to miss on a 24 kHz sweep. That is the argument for a
      96 kHz span. A zero in the right half-plane is a sign to be careful. Unless you know your DUT has a
      delay or an all-pass, it is probably the fit's doing. Try a lower <strong>Zeros</strong> setting.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to read the map.
    </p>

    <h3>1. The model</h3>
    <p>
      The fit works in a normalised complex frequency. Let <ManualMath tex="f_\mathrm{lo}" /> and
      <ManualMath tex="f_\mathrm{hi}" /> be the first and last frequencies of the plotted curve. Let
      <ManualMath tex="\omega_s" /> be the geometric mean of the band, in rad/s:
    </p>
    <ManualMath display tex="\omega_s=2\pi\sqrt{f_\mathrm{lo}\,f_\mathrm{hi}},\qquad \tilde s=\frac{s}{\omega_s},\qquad \tilde s_i=\frac{j\,2\pi f_i}{\omega_s}" />
    <p>
      The model is a ratio of two polynomials with real coefficients. The denominator is monic in its
      constant term. <ManualMath tex="m" /> is the number of zeros and <ManualMath tex="n" /> is the number of
      poles, with <ManualMath tex="m\le n" />:
    </p>
    <ManualMath display tex="H(\tilde s)=\frac{N(\tilde s)}{D(\tilde s)}=\frac{\sum_{k=0}^{m} b_k\,\tilde s^{\,k}}{1+\sum_{k=1}^{n} a_k\,\tilde s^{\,k}}" />
    <p>
      The normalisation is not a refinement. A sweep from 20 Hz to 20 kHz spans three decades. Without
      it, <ManualMath tex="(2\pi\cdot 20000)^n" /> is about <ManualMath tex="10^{26}" /> at
      <ManualMath tex="n=5" />, against 1 at the bottom, and the normal equations are numerically empty.
      Real coefficients force the roots into conjugate pairs. That is what makes them physical.
    </p>
    <p>
      The model is continuous-time, which is what an analog filter is. It cannot represent a pure delay,
      <ManualMath tex="e^{-s\tau}" />, which is not rational, and it cannot represent a non-minimum-phase
      response measured with the wrong phase sign. Both come back as spurious pole–zero pairs, not as an
      error.
    </p>

    <h3>2. The fit: Levy with Sanathanan–Koerner weighting</h3>
    <p>
      For measured points <ManualMath tex="H_i" /> at <ManualMath tex="\tilde s_i" />, minimise the weighted
      error below. It is linear in the unknowns <ManualMath tex="b_0,\dots,b_m,a_1,\dots,a_n" />:
    </p>
    <ManualMath display tex="\varepsilon=\sum_i w_i\,\big|N(\tilde s_i)-H_i\,D(\tilde s_i)\big|^{2}" />
    <p>
      Each point gives two real equations, one for the real part and one for the imaginary part. The solve
      is a small dense system, done by Gaussian elimination with partial pivoting. The first pass has
      <ManualMath tex="w_i=1" />. That pass is biased toward wherever <ManualMath tex="|D|" /> is large. Each
      later pass reweights with the previous denominator:
    </p>
    <ManualMath display tex="w_i=\frac{1}{\big|D_{\text{prev}}(\tilde s_i)\big|^{2}}\quad\Longrightarrow\quad w_i\,|N-H_iD|^{2}=\Big|\frac{N}{D}-H_i\Big|^{2}" />
    <p>
      The app runs five passes. Without the reweighting, a low-pass fit is dominated by its stopband. The
      fit needs at least <ManualMath tex="m+n+2" /> usable points. The panel needs at least six points on
      the curve.
    </p>

    <h3>3. The fit error</h3>
    <p>
      The error is measured in decibels against the measured magnitude, at every fitted point:
    </p>
    <ManualMath display tex="e_i=20\log_{10}\frac{|N/D|(\tilde s_i)}{|H_i|},\qquad \mathrm{rms}=\sqrt{\frac{1}{P}\sum_i e_i^{2}},\qquad \mathrm{peak}=\max_i|e_i|" />
    <p>
      The magnitude is judged, not the phase. The fit is called poor above 0.5 dB rms. The Fit error tile
      turns amber there, and the |H(s)| surface carries the same warning.
    </p>

    <h3>4. Roots, damping and Q</h3>
    <p>
      The roots of <ManualMath tex="D" /> are the poles. The roots of <ManualMath tex="N" /> are the zeros.
      Before the zeros are found, leading numerator coefficients that are only round-off are trimmed. A
      conjugate pair is reported once, as a resonance. A pair with natural angular frequency
      <ManualMath tex="\omega_n" /> and damping <ManualMath tex="\zeta" /> is
    </p>
    <ManualMath display tex="s=-\zeta\omega_n\pm j\,\omega_n\sqrt{1-\zeta^{2}},\qquad f=\frac{\omega_n}{2\pi}=\frac{|s|}{2\pi},\qquad \zeta=-\frac{\sigma}{|s|},\qquad Q=\frac{|s|}{2|\sigma|}=\frac{1}{2\zeta}" />
    <p>
      A real root has no Q. Its damping is reported as <ManualMath tex="\zeta=\pm1" />, and the sign says
      which half-plane it is in. A root is in the right half-plane when <ManualMath tex="\mathrm{Re}\,s\gt 0" />.
      For a pole that means unstable. For a zero it means non-minimum-phase. The map plots a pair at
    </p>
    <ManualMath display tex="\Big(\tfrac{\sigma}{2\pi},\tfrac{\omega}{2\pi}\Big)=\Big(-\zeta f,\ \pm f\sqrt{1-\zeta^{2}}\Big)" />
    <p>
      The root is <em>in band</em> when <ManualMath tex="f_\mathrm{lo}\le f\le f_\mathrm{hi}" />. The test uses
      the natural frequency <ManualMath tex="|s|/2\pi" />, so a pair is in or out as a pair.
    </p>
    <p>
      The second-order factor that a pole pair contributes to the denominator, and the height of its peak
      for a unity-DC low-pass, are
    </p>
    <ManualMath display tex="s^{2}+2\zeta\omega_n s+\omega_n^{2},\qquad |H(j\omega_n)|=\frac{1}{2\zeta}=Q" />

    <h3>5. Which pairs cancel</h3>
    <p>
      A pole and a zero cancel when the pair does nothing across the measured band. It is judged by what
      the pair does and not by how close the two frequencies are. For a pole <ManualMath tex="p" /> and a
      zero <ManualMath tex="z" />, with their roots written in hertz, the contribution is
    </p>
    <ManualMath display tex="S(f)=\sum_{r\in z}20\log_{10}\big|jf-r\big|-\sum_{r\in p}20\log_{10}\big|jf-r\big|,\qquad \Delta=\max_f S-\min_f S" />
    <p>
      The pair cancels when <ManualMath tex="\Delta\lt 1\ \mathrm{dB}" />. The search is greedy. Each pole takes
      the unused zero with the smallest swing. At most 256 frequencies, spread by a stride over the plotted
      points, are used. A notch is a zero pair sitting on a pole pair with different damping. It swings
      about 11 dB, so it is <em>not</em> flagged. A second-order filter fitted at order 4/4 swings 0.00 dB.
      The 1 dB threshold keeps a gentle shelf, such as a pole at 300 Hz and a zero at 360 Hz, which swings
      1.58 dB.
    </p>

    <h3>6. How the automatic order is chosen</h3>
    <p>
      The app fits orders <ManualMath tex="n=1,\dots,8" />, with as many zeros as poles. Let
      <ManualMath tex="e_n" /> be the rms error at order <ManualMath tex="n" />. Four steps follow. Each
      exists because the rule before it failed on measured data.
    </p>
    <ol>
      <li>
        <strong>A step out of an already negligible error is not a cliff.</strong> A step counts as a cliff
        only if <ManualMath tex="e_{n-1}/e_n\ge 1.5" /> and <ManualMath tex="e_{n-1}\gt 0.1\ \mathrm{dB}" />.
        A flat amplifier is fitted to the chirp's own ripple at every order. The largest ratio there is a
        ratio of two kinds of noise.
      </li>
      <li>
        <strong>Walk to the last cliff.</strong> Take the highest order <ManualMath tex="n_c" /> whose step
        counts, not the biggest one. A real system has structure at several scales.
      </li>
      <li>
        <strong>Discount cancelling poles.</strong> If <ManualMath tex="c" /> pole–zero pairs cancel at
        <ManualMath tex="n_c" />, start from <ManualMath tex="n_d=\max(1,\,n_c-c)" />.
      </li>
      <li>
        <strong>Walk back up if the discount cost too much.</strong> Take the lowest
        <ManualMath tex="n\in[n_d,n_c]" /> with <ManualMath tex="e_n\le 10\,\min_k e_k" />. Without this step,
        the answer moves with the noise realisation.
      </li>
    </ol>
    <p>
      If no step qualifies, the lowest order tried is returned. Under-fitting is the safe failure. It shows
      in the fit error and in the fitted curve leaving the measurement. Over-fitting looks like success. A
      hand-set model allows 1 to 10 poles and 0 to <ManualMath tex="n" /> zeros.
    </p>

    <h3>7. The DC gain and when it is extrapolated</h3>
    <p>
      The model's gain at DC comes from the constant coefficients, with <ManualMath tex="a_0=1" />:
    </p>
    <ManualMath display tex="G_0=20\log_{10}\left|\frac{b_0}{a_0}\right|" />
    <p>
      The figure is an extrapolation when any root has a natural frequency below
      <ManualMath tex="f_\mathrm{lo}" />. With every root above the band, <ManualMath tex="|H|" /> is flat from
      the lowest root down to DC, and <ManualMath tex="G_0" /> is the passband gain the measurement already
      reported.
    </p>

    <h3>8. The removed delay</h3>
    <p>
      The chirp is periodic over the record and there is no trigger. The estimator removes a bulk delay of
      <ManualMath tex="L" /> samples from each record. <strong>Restore removed delay</strong> adds the delay's
      phase back to every point. At sample rate <ManualMath tex="f_s" /> it adds
    </p>
    <ManualMath display tex="\Delta\varphi(f)=360\,\frac{L}{f_s}\,f\ \ \text{degrees}" />
    <p>
      A stored result does not keep <ManualMath tex="L" />, so the restore is unavailable for it. Where the
      rotation comes from a measured reference, it is the DUT's own delay. Without a measured reference it
      is only the record's arbitrary start, and nothing is reported.
    </p>

    <h3>9. The two radius scales</h3>
    <p>
      <strong>Linear</strong> draws a root at <ManualMath tex="(\sigma/2\pi,\ \omega/2\pi)" /> in hertz.
      <strong>Log</strong> keeps each point's angle and bends its distance
      <ManualMath tex="r=\sqrt{(\sigma/2\pi)^2+(\omega/2\pi)^2}" /> in hertz:
    </p>
    <ManualMath display tex="\rho=\log_{10}\!\Big(1+\frac{r}{f_\mathrm{ref}}\Big),\qquad (x,y)=\frac{\rho}{r}\,\Big(\frac{\sigma}{2\pi},\frac{\omega}{2\pi}\Big),\qquad r=f_\mathrm{ref}\big(10^{\rho}-1\big)" />
    <p>
      The reference <ManualMath tex="f_\mathrm{ref}" /> is the largest power of ten at or below the band's
      lowest frequency. The app never lets it fall below 0.1 Hz, and it uses 1 Hz when there is no band. A
      rounded decade is used so the warp does not move when you drag the From box. The warp has four
      properties:
    </p>
    <ul>
      <li>It keeps the angle exactly, so ζ and Q still read as an angle.</li>
      <li>It is smooth through the origin, because <ManualMath tex="\rho\to r/(f_\mathrm{ref}\ln 10)" /> as <ManualMath tex="r\to 0" />.</li>
      <li>It is exactly invertible.</li>
      <li>The jω axis stays the vertical line, and circles of constant <ManualMath tex="r" /> stay circles.</li>
    </ul>
    <p>
      The dotted rays are lines of constant damping, drawn at ζ = 0.1, 0.3, 0.5 and 0.707. Their Q labels
      are 5, 1.67, 1 and 0.71:
    </p>
    <ManualMath display tex="\sigma=-\zeta\,r,\qquad \omega=\sqrt{1-\zeta^{2}}\,r,\qquad Q=\frac{1}{2\zeta}" />
    <p>
      In <strong>Auto</strong>, the map's half-width is 1.25 times the larger of 100 Hz and the largest
      coordinate of any drawn root, after the warp. The strip puts a root at the end of the axis, with an
      arrow, when it is more than two decades outside the band.
    </p>
  </div>
</template>
