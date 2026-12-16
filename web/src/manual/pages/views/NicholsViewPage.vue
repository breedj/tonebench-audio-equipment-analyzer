<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import ManualDiagram from '../../components/ManualDiagram.vue'
import ManualMath from '../../components/ManualMath.vue'
import ManualShot from '../../components/ManualShot.vue'
import { gainCrossover, loopGainAt, loopGainCurve, phaseCrossover } from '../../sim/loopGain'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// The same three-pole loop the Nyquist page draws, on the other pair of axes — so the two pictures
// can be compared point for point.
const gain = gainCrossover()
const phase = phaseCrossover()

const series = computed<ManualSeries[]>(() => [
  { name: 'Loop gain G(jω)', points: loopGainCurve(1, 1e6, 2000).map((p) => [p.phaseDeg, p.magDb] as const), color: 'gain' },
  {
    name: 'Crossings',
    points: [gain, phase].map((c) => {
      const p = loopGainAt(c.freqHz)
      return [p.phaseDeg, p.magDb] as const
    }),
    color: 'amber',
    kind: 'points',
  },
])

const markers: ManualMarker[] = [
  { y: 0, label: '0 dB', color: 'left', dashed: true },
  { x: -180, label: '−180°', color: 'right' },
]

// How the same points reach the two charts.
const sameFlow = `flowchart TD
  A["Measured G at each frequency<br/>size in dB, angle in degrees"] --> B["Nyquist: angle and size<br/>become a point on a map"]
  A --> C["Nichols: angle goes across,<br/>size in dB goes up"]
  B --> D["Critical point −1"]
  C --> E["Critical point: 0 dB and −180°"]
  D --> F["Same margins"]
  E --> F`

// The reading rule, as a decision.
const readFlow = `flowchart TD
  A["Follow the curve from low to high frequency"] --> B{"At 0 dB, is it to the right of −180°?"}
  B -->|No| C["Phase margin is negative.<br/>The loop oscillates."]
  B -->|Yes| D{"At −180°, is it below 0 dB?"}
  D -->|No| E["Gain margin is negative.<br/>The loop oscillates."]
  D -->|Yes| F["Stable as measured.<br/>Read both margins and keep clear of the red lens."]`
</script>

<template>
  <div>
    <h1>The Nichols view</h1>

    <p>
      The Nichols view draws the same measurement as the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>,
      on different axes. <strong>Gain in dB</strong> runs up. <strong>Phase in degrees</strong> runs across.
      You read both margins straight off the axes, with no guessing by eye.
    </p>
    <p>
      It is one of five views of the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screens. The
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>
      and the
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>
      plot something else entirely: the roots of a fitted model.
    </p>
    <p>
      Like Nyquist, Nichols needs a genuine complex response. It works only when
      <strong>Right channel is reference</strong> is ticked.
    </p>

    <p class="manual-wiring-links">
      <strong>How to wire it:</strong>
      <button type="button" class="manual-link" @click="showPage('wiring-reference')">
        the reference channel
      </button>
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Gain (dB)</td>
          <td>How much a signal grows. 0 dB is a gain of 1. +20 dB is a gain of 10. −20 dB is a gain of 0.1.</td>
        </tr>
        <tr>
          <td>Phase</td>
          <td>How far the signal is turned, in degrees. A lag is a negative phase. One full turn is 360°.</td>
        </tr>
        <tr>
          <td>Unwrapped, wrapped</td>
          <td>
            <strong>Unwrapped</strong> phase counts every full turn, so it can reach −900°.
            <strong>Wrapped</strong> phase folds back into one turn, from −360° to 0°.
          </td>
        </tr>
        <tr>
          <td>Loop gain</td>
          <td>What happens to a signal on one trip round a feedback loop: its gain and its phase.</td>
        </tr>
        <tr>
          <td>Feedback</td>
          <td>A circuit that feeds part of the output back to the input, to cut distortion.</td>
        </tr>
        <tr>
          <td>Critical point</td>
          <td>
            The spot where the loop oscillates: gain 0 dB and phase −180°. A phase of −540°, −900° and so on
            is the same spot, one or more turns on.
          </td>
        </tr>
        <tr>
          <td>Phase margin</td>
          <td>How many degrees short of −180° the phase is where the gain is 0 dB.</td>
        </tr>
        <tr>
          <td>Gain margin</td>
          <td>How many dB below 0 dB the gain is where the phase is −180°.</td>
        </tr>
        <tr>
          <td>Chirp</td>
          <td>A fast sweep that plays once across the whole band.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>
            A number from 0 to 1 that says how well the records agree. A value near 1 means the point can be
            trusted.
          </td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test. The gear you measure.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>Open a measurement of the <strong>Frequency response</strong> or <strong>Stepped sine response</strong> kind.</li>
      <li>
        Open <strong>Generator</strong> in the icon rail (<strong>Alt+1</strong>). Tick
        <strong>Right channel is reference</strong>.
      </li>
      <li>Press <strong>Single</strong>. On the stepped sine screen, press <strong>Run sweep</strong>.</li>
      <li>Press <strong>Nichols</strong> in the view switch above the plot. It sits between Nyquist and P/Z.</li>
      <li>
        Read the <strong>PM</strong> and <strong>GM</strong> chips in the toolbar. Open <strong>Stability</strong>
        (<strong>Alt+2</strong>) for the same numbers with their frequencies.
      </li>
    </ol>

    <h2>What it plots</h2>
    <p>
      <strong>Gain in dB runs up and phase in degrees runs across.</strong> Frequency is again the thing that
      walks along the curve. It is not an axis. The Nichols chart is the Nyquist contour in polar form, pulled
      straight. A circle about the origin becomes a horizontal line. The critical point −1 becomes the
      crossing of <strong>0 dB</strong> and <strong>−180°</strong>. On the Nyquist plot it is a point you
      measure a distance to.
    </p>
    <p>
      That is what the view is for. You read both margins directly off the axes:
    </p>
    <ul>
      <li>The phase margin is how far the curve passes to the right of −180° as it crosses 0 dB.</li>
      <li>The gain margin is how far the curve passes below 0 dB as it crosses −180°.</li>
    </ul>
    <p>
      On a Nyquist plot with the dB radius, distances stop meaning what they look like. Here they never do,
      because both axes are already logarithmic in the physical quantity.
    </p>

    <ManualChart
      :series="series"
      :markers="markers"
      :x-log="false"
      :x-min="-280"
      :x-max="0"
      :y-min="-40"
      :y-max="45"
      x-label="Phase (°)"
      y-label="Gain (dB)"
      :height="300"
      :caption="`The same stable three-pole loop as on the Nyquist page. It has 40 dB at DC with no phase shift. It falls to 0 dB at ${formatHz(gain.freqHz)}, still ${gain.phaseMarginDeg.toFixed(0)}° short of −180° (the phase margin). It reaches −180° at ${formatHz(phase.freqHz)}, already ${phase.gainMarginDb.toFixed(1)} dB below 0 dB (the gain margin). The curve passes to the upper right of the crossing point. That is what a stable loop looks like here.`"
    />

    <ManualDiagram
      :chart="sameFlow"
      label="One set of measured points drawn two ways. On the Nyquist map the angle and size become a point, and the critical point is minus 1. On the Nichols chart the angle goes across and the size in dB goes up, and the critical point is 0 dB at minus 180 degrees. Both give the same margins."
      caption="Nyquist and Nichols are two drawings of the same points."
    />

    <h2>What is on the plot</h2>
    <p>
      The colours, zones and crossing table are the same as on the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>.
      So switching view keeps your bearings. A line at the top left says what is drawn and over which band. It
      also says whether the phase is wrapped. A column beside the plot holds the figures and the key. On a
      narrow window it sits under the plot.
    </p>
    <ul>
      <li>
        <strong>Measured</strong> — the near-black curve. Each <strong>history item</strong> has its History
        colour. The <strong>fitted model</strong> is near-black and dashed, with a dot and a label at each
        decade. An arrowhead on each curve points the way frequency rises.
      </li>
      <li>
        <strong>Below 0 dB</strong> — tinted green. There |G| is below 1. It is what the inside of the unit
        circle is on Nyquist. The dashed blue line is 0 dB itself.
      </li>
      <li>
        <strong>Critical phases</strong> — the grid lines at −180° + 360k are red. A red × marks where each one
        meets 0 dB.
      </li>
      <li>
        <strong>|1+G| &lt; 0.5</strong> — the red zone around each critical point. It is the disc of radius 0.5
        about −1 on the Nyquist view, drawn on these axes. So it is a lens, not a circle. The dotted
        <strong>|1+G| = 1</strong> and <strong>|1+G| = 2</strong> contours are the circles of radius 1 and 2
        about −1. Each has a label at its top.
      </li>
      <li>
        <strong>▸ −180° crossing</strong> — a small arrow on the red line where each curve crosses it, in that
        curve's colour. The gain margin is read at that point.
      </li>
      <li>
        <strong>0 dB points</strong> — orange rings where the fitted model crosses 0 dB. With no model drawn,
        they mark the crossings of the measurement itself.
      </li>
    </ul>
    <p>
      The <strong>Crossings</strong> table beside the plot gives, for each curve, the
      <strong>gain at −180°</strong> and the <strong>gain margin</strong>. The gain margin is the negative of
      that gain. It is red when it is negative. An orange box lists the 0 dB points with their frequency and
      phase. The phase is shown as the axis draws it.
    </p>
    <p>
      There is a critical point at <strong>every</strong> critical phase in the window, not only at −180°.
      Here is why. The phase is <strong>unwrapped</strong>. A three-pole loop is already past −270° at the top
      of the band. A DUT with real delay runs through many whole turns. So the critical phase is every value
      equal to 180° plus or minus a whole number of turns: −180°, −540°, −900° and so on. A chart that marked
      only −180° would put its one marker outside the region the curve occupies.
    </p>
    <p>
      When a turn is too narrow on screen to hold them, the app leaves out the zones, contours and labels. It
      does not draw them as a band. With many turns in view, the grid steps in whole turns. A window that wide
      is telling you to do one of three things. Narrow the frequency range. Leave the delay removed. Or wrap
      the phase.
    </p>
    <p>
      This is the view where the phase is a real axis, so it is also where junk phase shows. Take a column more than 120 dB below the trace's peak. The analyzer no longer measures its phase at all. All three
      complex views leave such columns out. Without that rule the axis ran out to <strong>−6054°</strong>. That was the simulated Butterworth over a 96 kHz span, with its delay restored. It also put nineteen markers
      along the 0 dB line. All of that was a stopband tail whose phase was never measured. What is drawn now
      ends where the measurement does. An axis that still stays long after <em>that</em> is telling you
      something true. A restored delay really is thousands of degrees across a wide sweep.
    </p>

    <h2>Reading it</h2>
    <ul>
      <li>
        The curve starts at the <strong>top right</strong> (high gain, little phase shift). It falls towards the
        bottom left, because more lag runs to the left.
      </li>
      <li>
        Where it crosses <strong>0 dB</strong>, the horizontal distance to the next −180° marker is the
        <strong>phase margin</strong>.
      </li>
      <li>
        Where it crosses a <strong>−180° marker</strong>, the vertical distance down to 0 dB is the
        <strong>gain margin</strong>.
      </li>
      <li>
        A curve that passes through the crossing point is a loop that oscillates at that frequency. A curve that
        passes above and to the left of it has gone round the critical point.
      </li>
      <li>
        Both numbers, and the frequency of each crossing, are in the <strong>Stability</strong> panel. Read them
        there. The picture shows you whether they are good. The panel gives the figures.
      </li>
    </ul>

    <ManualDiagram
      :chart="readFlow"
      label="Decision chart for a Nichols curve. At 0 dB, if the curve is not to the right of minus 180 degrees, the phase margin is negative and the loop oscillates. Otherwise, at minus 180 degrees, if the curve is not below 0 dB, the gain margin is negative and the loop oscillates. If both are fine the loop is stable as measured, and you read both margins and keep clear of the red lens."
      caption="The two checks, in order."
    />

    <div class="manual-note">
      <p>
        As on the Nyquist view, margins describe a <strong>loop gain</strong>. Measured from input to output, an
        amplifier's closed-loop response gives no usable margin, however tidy the curve looks.
      </p>
    </div>

    <h2>What a stable curve looks like</h2>
    <p>
      The rule is the same as on the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>
      view, moved onto these axes. Travel down the curve from low frequency to high:
    </p>
    <ul>
      <li>
        <strong>Where it crosses 0 dB, it must be to the right of −180°.</strong> The phase has not yet reached
        a half-turn. The distance is the phase margin. Aim for 45° at least. Aim for 60° for a flat response
        that settles cleanly.
      </li>
      <li>
        <strong>Where it crosses −180°, it must be below 0 dB.</strong> The distance down is the gain margin.
        Aim for 6 dB at least. Aim for 10 dB to be comfortable.
      </li>
      <li>
        <strong>It must stay out of the red lens</strong> around the critical point. Outside it, the loop has at
        least 6 dB of gain margin and about 29° of phase margin. Inside it, the feedback amplifies disturbances
        at that frequency by more than 6 dB instead of reducing them. That shows as a peak in the closed-loop
        response.
      </li>
      <li>
        <strong>Inside the dotted |1+G| = 1 contour the feedback makes things worse.</strong> Noise and
        distortion at those frequencies come out larger than they would with no feedback at all. Every real loop
        passes through it somewhere near its crossover. The aim is to pass through it briefly, and far from the
        lens.
      </li>
    </ul>
    <p>
      A curve can swing to the left of −180° while it is still above 0 dB. It then comes back to the right of −180° before it falls through 0 dB. That curve is <strong>conditionally stable</strong>. It is stable as
      measured. But a drop in loop gain, such as the amplifier clipping, moves the whole curve straight down.
      Then that left-hand swing comes down onto the critical point.
    </p>
    <p>
      The Nyquist page has the table of margins against peaking and overshoot. And like any measured curve,
      this one shows only the swept band. A crossing above the top of the sweep is not on it.
    </p>

    <h2>Controls</h2>
    <p>
      <strong>Invert loop sign</strong>, <strong>Show fitted model</strong> and
      <strong>Restore removed delay</strong> work exactly as they do on the Nyquist view. The frequency window, the 0.5 coherence floor and the 120 dB phase floor decide which points are drawn. They work in the same way.
    </p>
    <p>
      The delay deserves a second thought here, because it lands on an axis and not on a shape. Restoring 12 ms
      runs this phase axis out to −86 400° and takes the −180° markers with it. The Nyquist page explains
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">when to leave the delay removed</button>.
    </p>
    <p>
      The <strong>Radius</strong> control belongs to Nyquist only. It is not shown here. The magnitude axis of a
      Nichols plot is in dB by construction. Drag a box on the plot to zoom both axes. <strong>Reset
      zoom</strong> returns to the window the view opens on.
    </p>
    <p>
      <strong>Nichols phase</strong> in the <strong>View</strong> menu of the chart toolbar switches the axis
      between two forms:
    </p>
    <ul>
      <li>
        <strong>Unwrapped</strong> is the default. It shows every turn the phase makes, so a curve never jumps.
      </li>
      <li>
        <strong>Wrapped</strong> folds the phase into the one turn from −360° to 0°. The single critical point
        is at −180°. It is the textbook chart. It is also the readable one when a restored delay has run the
        phase through dozens of turns.
      </li>
    </ul>
    <p>
      Wrapped has one price. A curve that passes 0° or −360° leaves at one side and comes back at the other. The
      app draws it with a break, not with a line across the plot. Nothing but the drawing changes. The crossings
      and the margins are the same either way. Like the readout below, this choice is kept for this browser. It
      is not stored with the measurement.
    </p>
    <p>
      Hover over a curve to see every curve's <strong>dB</strong> and <strong>phase</strong> at that frequency,
      the fitted model included. A ring marks each one. Click to pin the readout. <strong>Cursor readout</strong> in the <strong>View</strong> menu shows that table in one of two ways. <strong>Floating</strong> is a card beside the point. <strong>Docked</strong> puts it at the top of the side column. The side column folds away
      with the chevron in its header. The
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>
      describes both.
    </p>

    <h2>Gain range</h2>
    <p>
      The <strong>Gain range (dB)</strong> section is in the <strong>Range</strong> item (<strong>Alt+3</strong>).
      <strong>Auto</strong> is on by default. It fits the gain axis to the curve on every pass. It always keeps
      0 dB and the −180° marker in view, even when the curve is nowhere near them.
    </p>
    <p>
      That window is right for seeing the shape of a loop. It is wrong for <em>reading</em> one. Take a DUT with 26 dB of gain at the bottom and 40 dB of loss at the top. It gives a 70 dB axis. On
      that axis the ±6 dB around 0, where the gain margin is measured, is a few pixels tall.
    </p>
    <ol>
      <li>Untick <strong>Auto</strong>.</li>
      <li>Set <strong>Top</strong> and <strong>Bottom</strong>. A pair of +6 and −6, or +10 and −10, is the useful one.</li>
      <li>The crossing region now fills the plot.</li>
    </ol>
    <p>
      The window is drawn exactly as you ask. That includes a window that leaves the 0 dB line out. The gain
      crossover and the −180° markers then sit off the plot, and the panel says so under the boxes. The boxes
      open on the window that was on screen when you unticked Auto, rounded out to whole steps. So unticking
      changes nothing by itself. <strong>Autofit</strong> writes the fitted window back into the boxes. It does
      not quietly turn Auto on again.
    </p>
    <p>
      There is deliberately no <em>phase</em> range beside it. Unwrapped, the span of that axis belongs to the
      DUT, not to you. A loop with real excess phase runs to thousands of degrees. A window that suited one
      amplifier would be wrong on the next. Do one of two things instead:
    </p>
    <ul>
      <li>
        Narrow the <strong>Frequency range</strong>. It decides which points are drawn at all.
      </li>
      <li>
        Switch <strong>Nichols phase</strong> to <strong>Wrapped</strong>, which fixes the axis at −360° to 0°.
      </li>
    </ul>

    <h2>Examples from the simulator</h2>
    <p>
      These examples use the simulator, so you can repeat every one of them. The low-level figures change in the
      third digit from run to run, because the simulator draws new noise each time.
    </p>
    <p>
      The bench is the one of the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist page</button>.
      The simulator's DUTs have no gain. So set the <strong>Ext. gain</strong> of the status bar to <strong>Left −20 dB</strong> and <strong>Right 0 dB</strong>. The app then multiplies the left input by 10. A unity DUT reads as a stage with <strong>+20 dB</strong> of gain. In the Generator panel:
      <strong>Set generator by</strong> is <strong>Input voltage</strong>, <strong>Amplitude</strong> is
      <strong>−20</strong> dBV, <strong>Span (Hz)</strong> is <strong>24000</strong> and <strong>Averages</strong>
      is <strong>4</strong>. <strong>Right channel is reference</strong> is on. Press <strong>Single</strong>,
      then <strong>Nichols</strong>. Tick <strong>Restore removed delay</strong> in the <strong>Display</strong>
      item (<strong>Alt+4</strong>), unless the example says otherwise. Then press <strong>Autofit</strong>.
    </p>

    <h3>A stable loop with a small margin: the second-order low-pass</h3>
    <ManualShot
      shot="nichols-second-order"
      :width="1246"
      :height="834"
      alt="Nichols chart. The curve starts at the top right, at +20 dB and 0 degrees, falls to the left, crosses the 0 dB line just to the right of the red zone around minus 180 degrees, and ends far below. PM 26.5 degrees at 6.01 kHz."
      caption="DUT: Second order LP (2 kHz), Ext. gain Left −20 dB, Restore removed delay on."
    />
    <p>
      The chips read <strong>PM 26.5°</strong> at 6.01 kHz and <strong>GM 52 dB</strong> at 22 kHz.
    </p>
    <ul>
      <li>
        <strong>The start.</strong> The curve starts at the top right: <strong>+20 dB</strong> and almost no
        phase shift, at 10 Hz. More lag runs it to the left.
      </li>
      <li>
        <strong>The phase margin.</strong> The curve crosses the blue 0 dB line at the orange ring, at
        <strong>−153.5°</strong>. The ring is 26.5° to the right of the red −180° line. That distance is the
        phase margin.
      </li>
      <li>
        <strong>The red lens.</strong> The ring sits on the edge of the red lens. A phase margin under 29° means
        the curve enters the lens, so the loop peaks near 6 kHz.
      </li>
      <li>
        <strong>The tail.</strong> The curve reaches −180° only at the very end, near 22 kHz. There the gain is
        already about 52 dB down, at the foot of the chart. So the <strong>gain margin</strong> is real arithmetic but no use. The <strong>Crossings</strong> table gives <strong>−51.7 dB</strong> for <strong>gain at −180°</strong>.
      </li>
    </ul>

    <h3>An open-ended case: the first-order low-pass</h3>
    <ManualShot
      shot="nichols-first-order"
      :width="1246"
      :height="834"
      alt="Nichols chart. The curve starts at the top right at +20 dB, falls steeply and ends near minus 90 degrees at the bottom. It never gets near the red zone at minus 180 degrees. PM 95.8 degrees at 14.0 kHz."
      caption="DUT: First order LP (2 kHz). The same setup as before."
    />
    <p>
      The phase of a first-order filter never passes −90°. So the curve drops almost straight down the −90° line
      and never reaches the red lens. The chips read <strong>PM 95.8°</strong> at 14.0 kHz and
      <strong>GM —</strong>, because there is no −180° crossing. Compare it with the Nyquist half circle for
      the same data.
    </p>

    <h3>The same data with the delay left removed</h3>
    <ManualShot
      shot="nichols-delay-removed"
      :width="1246"
      :height="834"
      alt="Nichols chart of the second-order example with the delay left removed. The curve starts at 0 degrees and runs to the right, to +540 degrees. Red zones sit at minus 180, 180 and 540 degrees."
      caption="The second-order run with Restore removed delay turned off."
    />
    <p>
      The estimator had removed 4.4 samples of the filter's own group delay. Left that way, the phase leads
      instead of lagging. The curve runs to the right, crosses 0 dB at <strong>+43.0°</strong>, and reaches
      +540°. Now the chart shows critical points at −180°, 180° and 540°. The chips read
      <strong>PM −137.1°</strong> and <strong>GM 12.09 dB</strong>. They describe a phase that the filter does
      not have. For a DUT with no real delay, tick <strong>Restore removed delay</strong>.
    </p>

    <h3>A loop that oscillates: the fifth-order Butterworth</h3>
    <p>
      Set <strong>DUT</strong> to <strong>Butterworth LP (2 kHz)</strong>. Keep <strong>Ext. gain</strong> at
      <strong>Left −20 dB</strong> and press <strong>Single</strong>. The first chart is what you get with the
      frequency window as it opens.
    </p>
    <ManualShot
      shot="nichols-unstable-wide"
      :width="1246"
      :height="834"
      alt="Nichols chart with a phase axis from −368 820 degrees to −180 degrees. The curve is a thin vertical line at the right edge and a flat tail along the bottom, at about −64 dB. Both margin chips are red."
      caption="Butterworth, frequency window 4.39 Hz to 21.9 kHz. The axis runs to −368 820°."
    />
    <p>
      The chips are right: <strong>PM −145.2°</strong> at 3.14 kHz and <strong>GM −19.25 dB</strong> at
      1.70 kHz. But the chart is useless. The stopband of this filter is more than 60 dB down. The phase of
      those weak points runs away to hundreds of thousands of degrees. The axis stretches to
      <strong>−368 820°</strong>, and the real curve is a thin line at the right edge. This is what the text
      above means by "narrow the frequency range".
    </p>
    <ol>
      <li>Open <strong>Range</strong> (<strong>Alt+3</strong>).</li>
      <li>In <strong>Frequency range (Hz)</strong> type <strong>8000</strong> in <strong>To</strong>.</li>
      <li>
        Do <strong>not</strong> press <strong>Autofit</strong>. It would fit the window back to the whole
        measured band.
      </li>
    </ol>
    <ManualShot
      shot="nichols-unstable"
      :width="1246"
      :height="834"
      alt="Nichols chart of the Butterworth with the frequency window 10.25 Hz to 7.97 kHz. The curve starts at +20 dB and 0 degrees, runs left above the red lens around −180 degrees at about +19 dB, and crosses 0 dB at −325 degrees. Both margin chips are red."
      caption="The same data with the frequency window narrowed to 10 Hz to 8 kHz."
    />
    <ul>
      <li>
        <strong>The curve passes above the lens.</strong> It crosses the red −180° line at
        <strong>+19.2 dB</strong>, not below 0 dB. The <strong>Crossings</strong> table shows
        <strong>+19.2 dB</strong> for <strong>gain at −180°</strong> and a red <strong>gain margin of
        −19.2 dB</strong>.
      </li>
      <li>
        <strong>The phase margin is negative.</strong> The curve reaches 0 dB at <strong>−325.3°</strong>, which is
        the orange ring. That is 145.3° to the left of −180°. So the margin is <strong>−145.2°</strong>.
      </li>
      <li>
        <strong>The verdict.</strong> This is the picture of an oscillating loop. The curve goes left of
        −180° while the gain is still above 0 dB. It is the same loop as the Nyquist spiral that goes round −1.
      </li>
    </ul>

    <h3>Zoom in on the crossing: a hand-set gain range</h3>
    <ManualShot
      shot="nichols-gain-range-panel"
      :width="1321"
      :height="845"
      alt="The Range item open over the Nichols chart. Frequency range From 2, To 50000. Gain range with Auto off, Top 10 and Bottom −10."
      caption="Range (Alt+3). Auto is off. Top is 10 and Bottom is −10."
    />
    <ManualShot
      shot="nichols-gain-range"
      :width="1246"
      :height="834"
      alt="The same Nichols chart with the gain axis from +10 dB to −10 dB. Two red lenses stand at minus 540 and minus 180 degrees. The curve crosses the 0 dB line just at the right edge of the lens at minus 180 degrees."
      caption="The same data with the gain window set to ±10 dB."
    />
    <p>
      With <strong>Auto</strong> on, the gain axis ran from +20 dB to −60 dB. The lens was small and hard to read. I opened <strong>Range</strong> (<strong>Alt+3</strong>) and unticked <strong>Auto</strong> in <strong>Gain range (dB)</strong>. Then I typed <strong>10</strong> in <strong>Top</strong> and <strong>−10</strong> in <strong>Bottom</strong>. Now the crossing fills the plot. You see two critical points, at −540° and at
      −180°. The curve passes the 0 dB line at the edge of the lens at −180°. That is the phase margin of 26.5°,
      just under the 29° that the lens guarantees.
    </p>

    <h3>A real delay: the 12 ms DSP processor</h3>
    <p>
      Set <strong>DUT</strong> to <strong>DSP processor (12 ms)</strong> and <strong>Ext. gain</strong> back to
      0 dB. The status line reports <strong>DUT delay 576.8 samples</strong>, which is 12.0 ms.
    </p>
    <ManualShot
      shot="nichols-delay-restored"
      :width="1246"
      :height="834"
      alt="Nichols chart whose phase axis runs from about −100 000 degrees at the left to −180 at the right. A curve is flat at 0 dB and falls steeply only at the far left. Red lines mark every critical phase."
      caption="DSP processor with Restore removed delay ticked. Phase unwrapped. The axis runs to tens of thousands of degrees."
    />
    <p>
      Restored, the delay runs the unwrapped phase through hundreds of turns. The axis labels read −11 700°,
      −23 220°, −34 740° and further. The curve is a flat line at 0 dB, since the DSP processor has a gain of
      1. Nothing about the DUT is visible.
    </p>
    <ManualShot
      shot="nichols-delay-restored-wrapped"
      :width="1246"
      :height="834"
      alt="Nichols chart with the phase axis from −360 to 0 degrees. Many slanted black lines run across the chart from the right edge to the left edge, one under the other."
      caption="The same run with Nichols phase set to Wrapped, in the View menu."
    />
    <p>
      <strong>Wrapped</strong> folds the axis into one turn. The curve is now one slanted line for every turn of the phase. Each line leaves at one side and comes back at the other. It is readable as a picture of a delay.
      But it is still not a picture of the DUT.
    </p>
    <ManualShot
      shot="nichols-dsp-delay-removed-wrapped"
      :width="1246"
      :height="834"
      alt="Nichols chart with the phase axis from −360 to 0 degrees. A smooth curve starts at 0 dB and 0 degrees at the top right and falls towards the bottom, ending near minus 180 degrees at minus 37 dB."
      caption="Restore removed delay turned off. Phase wrapped."
    />
    <p>
      With the delay left removed, you get the DSP processor's own response. It is flat, then falls from the top right to about −37 dB. The phase is wrapped here. The chips read <strong>PM −180.0°</strong> at 8.00 Hz.
      That is an artefact of a loop that sits on 0 dB from end to end. Read the shape, not the chip.
    </p>


    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to read the plot. The
      measured points, and the margins, are the same ones the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist page</button>
      derives. This page adds what is special to the Nichols axes.
    </p>

    <h3>1. The same points on different axes</h3>
    <p>
      Each measured point is <ManualMath tex="G_k=10^{m_k/20}e^{j\varphi_k}" />. Here <ManualMath tex="m_k" />
      is the level in dB, taken from the middle of the display column. The phase <ManualMath tex="\varphi_k" />
      is in degrees. It has the removed delay put back if <strong>Restore removed delay</strong> is ticked, and
      180° added if <strong>Invert loop sign (180°)</strong> is ticked. The Nyquist view draws the point at
      radius <ManualMath tex="|G_k|" /> and angle <ManualMath tex="\varphi_k" />. The Nichols view draws it at
    </p>
    <ManualMath display tex="(x,\,y)=\left(\varphi_k,\ \ 20\log_{10}|G_k|\right)=\left(\varphi_k,\ m_k\right)" />
    <p>
      The two views therefore use the same points, the same filters (window, coherence at least 0.5, level at
      most 120 dB below the trace's peak) and the same margins. A point on the unit circle has
      <ManualMath tex="m=0" />, so it lies on the horizontal line 0 dB. A ray from the origin at angle
      <ManualMath tex="\varphi" /> becomes the vertical line at <ManualMath tex="x=\varphi" />. Circles become
      horizontal lines and rays become vertical lines, because the map takes the logarithm of the radius.
    </p>

    <h3>2. The critical points</h3>
    <p>
      The point <ManualMath tex="G=-1" /> has <ManualMath tex="m=0" /> and <ManualMath tex="\varphi=-180^\circ" />.
      The phase here is unwrapped, so every value <ManualMath tex="\varphi=-180^\circ+360^\circ k" /> is the same
      critical point, <ManualMath tex="k" /> turns away. The grid draws a red line at each such value, and the
      app puts a red × on the 0 dB line there. The × markers follow three limits. With more than 24 such
      values in the window, the app draws none. A turn narrower than 24 px on screen gets none. A turn narrower
      than 120 px gets no zones, contours or labels either.
    </p>
    <p>
      <strong>Wrapped</strong> folds the phase of each point into one turn before drawing it:
    </p>
    <ManualMath display tex="\varphi_{\text{wrapped}}=\varphi-360^\circ\left\lceil\frac{\varphi}{360^\circ}\right\rceil\in(-360^\circ,\,0^\circ]" />
    <p>
      Lag runs left from 0°, and the one critical point in that turn is −180°. Wrapping is done by the display
      only. The crossings and the margins are computed from the unwrapped phase, and are the same either way.
    </p>

    <h3>3. The red lens and the dotted contours</h3>
    <p>
      Let <ManualMath tex="\theta=\varphi+180^\circ" /> be the phase measured from the critical phase, and
      <ManualMath tex="m=|G|" /> the magnitude as a ratio. Then <ManualMath tex="G=-m\,e^{j\theta}" />, and
    </p>
    <ManualMath display tex="|1+G|^{2}=1+m^{2}-2m\cos\theta" />
    <p>
      Setting <ManualMath tex="|1+G|=c" /> gives the contour of radius <ManualMath tex="c" /> about −1, drawn on
      the Nichols axes:
    </p>
    <ManualMath display tex="m=\cos\theta\pm\sqrt{\cos^{2}\theta-1+c^{2}}" />
    <p>The app draws it in dB as <ManualMath tex="20\log_{10}m" />. Three cases matter.</p>
    <ul>
      <li>
        <strong><ManualMath tex="c\lt1" />:</strong> both roots are positive where the root is real, that is
        for <ManualMath tex="|\theta|\le\arccos\sqrt{1-c^{2}}" />. The contour is one closed loop about the
        critical point. For <ManualMath tex="c=0.5" /> that is the red lens. At <ManualMath tex="\theta=0" />
        it spans <ManualMath tex="m=1\pm0.5" />, which is −6.02 dB to +3.52 dB. It is
        <ManualMath tex="\pm30^\circ" /> wide.
      </li>
      <li>
        <strong><ManualMath tex="c=1" />:</strong> only the larger root counts, <ManualMath tex="m=2\cos\theta" />.
        It is positive for <ManualMath tex="|\theta|\lt90^\circ" />. The contour reaches +6.02 dB at its top and
        falls off the bottom of the chart at <ManualMath tex="\theta=\pm90^\circ" />.
      </li>
      <li>
        <strong><ManualMath tex="c=2" />:</strong> one open curve across the whole turn, with its top at
        <ManualMath tex="20\log_{10}(1+c)=9.54" /> dB. Each dotted contour is labelled at its top, where
        <ManualMath tex="\theta=0" /> and <ManualMath tex="m=1+c" />.
      </li>
    </ul>
    <p>
      A curve that stays outside the lens has at least 6.02 dB of gain margin and 28.96° of phase margin. The
      Nyquist page derives both from the same radius <ManualMath tex="c=0.5" />. That radius is this display's
      own choice and it has no setting.
    </p>

    <h3>4. Where the margins are read</h3>
    <p>
      The margins are the ones of the Nyquist page, computed from the same points. On these axes they are
      distances you can measure.
    </p>
    <ManualMath display tex="\mathrm{PM}=\operatorname{wrap}(\varphi_c+180^\circ)\ \text{at the point where } y=0,\qquad \mathrm{GM}=-y_c\ \text{at the point where } x\equiv-180^\circ\ (\mathrm{mod}\ 360^\circ)" />
    <p>
      The <strong>gain at −180°</strong> column of the Crossings table is <ManualMath tex="y_c" /> in dB. The
      gain margin is its negative. The app reports the worst crossing of each kind. On the Nichols chart the
      app places a ▸ at the critical phase nearest to the phase drawn at that frequency. So with an unwrapped
      axis the marker may sit at −540° and not at −180°.
    </p>

    <h3>5. The window</h3>
    <p>
      The phase axis is always fitted. Its span belongs to the DUT. The fit covers the data, always includes
      −190° to −170°, and adds a margin of at least 15° or 5 % of the span. Under <strong>Wrapped</strong> it is
      pinned to −360° to 0°. The gain axis is fitted the same way when <strong>Auto</strong> is on. It always
      includes −6 dB to +6 dB, and adds at least 3 dB or 8 % of the span. A hand-set window is drawn exactly as
      typed, with a minimum span of 2 dB. It is not stretched to reach 0 dB.
    </p>
    <p>
      The phase ticks use the finest step from 15°, 30°, 45°, 90° and 180° that leaves each label room. The
      number of ticks is at most the plot width divided by 64 px, and never more than 10. Once a step is a whole
      turn or more, the ticks sit on the critical phases themselves. So the red lines are always among the
      ticks.
    </p>

    <h3>6. A first-order and a second-order example</h3>
    <p>
      For a first-order low-pass with gain <ManualMath tex="K" /> and corner <ManualMath tex="f_c" />, with
      <ManualMath tex="x=f/f_c" />:
    </p>
    <ManualMath display tex="G=\frac{K}{1+jx},\qquad |G|_{\mathrm{dB}}=20\log_{10}K-10\log_{10}(1+x^{2}),\qquad \varphi=-\arctan x" />
    <p>
      The phase never reaches −90°. So there is no critical-phase crossing, and the gain margin does not exist.
      For a second-order Butterworth low-pass with the same gain:
    </p>
    <ManualMath display tex="|G|^{2}=\frac{K^{2}}{1+x^{4}},\qquad \varphi=-\left(180^\circ-\arctan\frac{\sqrt2\,x}{x^{2}-1}\right)\ \ (x\gt1)" />
    <p>
      The unity-gain crossing is at <ManualMath tex="x_c=(K^{2}-1)^{1/4}" />. The phase margin there is
    </p>
    <ManualMath display tex="\mathrm{PM}=\arctan\frac{\sqrt2\,x_c}{x_c^{2}-1}" />
    <p>
      The phase approaches −180° but never reaches it, so this loop has no gain margin either. It becomes less
      stable as the gain <ManualMath tex="K" /> rises, because <ManualMath tex="x_c" /> grows and the margin
      falls towards 0°.
    </p>
  </div>
</template>
