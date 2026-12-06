<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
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
</script>

<template>
  <div>
    <h1>The Nichols view</h1>

    <p>
      The third of the complex-plane projections on the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screens — the same measurement as
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>,
      on axes that answer the same question arithmetically instead of geometrically. The
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>
      is the one that plots something else entirely.
    </p>

    <h2>What it plots</h2>
    <p>
      <strong>Gain in dB up, phase in degrees across</strong>, with frequency again the parameter
      walking along the curve rather than an axis. It is the Nyquist contour in polar form, pulled
      straight: a circle about the origin becomes a horizontal line, and the critical point −1 —
      which on the Nyquist plot is one point you measure a distance to — becomes the intersection
      of <strong>0 dB</strong> and <strong>−180°</strong>.
    </p>
    <p>
      That is what the view is for. Both margins are read directly off the axes instead of
      estimated by eye: the phase margin is how far the curve passes to the right of −180° as it
      crosses 0 dB, and the gain margin is how far it passes below 0 dB as it crosses −180°. On a
      Nyquist plot with the dB radius map, distances stop meaning what they look like; here they
      never do, because both axes are already logarithmic in the physical quantity.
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
      :caption="`The same stable three-pole loop the Nyquist page draws: 40 dB at DC with no phase shift, falling to 0 dB at ${formatHz(gain.freqHz)} still ${gain.phaseMarginDeg.toFixed(0)}° short of −180° (the phase margin), and reaching −180° at ${formatHz(phase.freqHz)} already ${phase.gainMarginDb.toFixed(1)} dB below 0 dB (the gain margin). The curve passes to the upper right of the crossing point, which is what a stable loop looks like here.`"
    />

    <h2>What is on the plot</h2>
    <p>
      The same colours, zones and crossing table as the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>,
      so switching projection keeps your bearings. A line at the top left says what is drawn, over
      which band, and whether the phase is wrapped; a column beside the plot (under it, on a narrow
      window) holds the figures and the key.
    </p>
    <ul>
      <li><strong>Measured</strong> — the near-black curve; each <strong>history item</strong> in its History colour; the <strong>fitted model</strong> near-black and dashed, with a dot and a label at each decade. An arrowhead on each curve points the way frequency rises.</li>
      <li><strong>Below 0 dB</strong> — tinted green: |G| &lt; 1, what the inside of the unit circle is on Nyquist. The dashed blue line is 0 dB itself.</li>
      <li><strong>Critical phases</strong> — the grid lines at −180° + 360k are red, with a red × where each meets 0 dB.</li>
      <li><strong>|1+G| &lt; 0.5</strong> — the red zone around each critical point: Nyquist's disc of radius 0.5 about −1, mapped into these axes, so it is a lens rather than a circle. The dotted <strong>|1+G| = 1</strong> and <strong>|1+G| = 2</strong> contours are the circles of radius 1 and 2 about −1, labelled at their tops.</li>
      <li><strong>▸ −180° crossing</strong> — a small arrow on the red line where each curve crosses it, in that curve's colour: the point its gain margin is read at.</li>
      <li><strong>0 dB points</strong> — orange rings where the fitted model crosses 0 dB, or the measurement's own crossings when no model is drawn.</li>
    </ul>
    <p>
      The <strong>Crossings</strong> table beside the plot gives, for each curve, the
      <strong>gain at −180°</strong> and the <strong>gain margin</strong> — its negative, red where it
      is negative — and an orange box lists the 0 dB points with their frequency and phase, the phase
      as the axis draws it.
    </p>
    <p>
      There is a critical point at <strong>every</strong> critical phase in the window, not only at
      −180°: with the phase <strong>unwrapped</strong> — a three-pole loop is already past −270° at
      the top of the band, and a DUT with real delay runs through many whole turns — the critical
      phase is every value ≡ 180° (mod 360°): −180°, −540°, −900° and so on. A chart that marked
      only −180° would put its one marker outside the region the curve occupies. When a turn is too
      narrow on screen to hold them, the zones, contours and labels are left out rather than drawn
      as a band, and with many turns in view the grid steps in whole turns; a window that wide is
      telling you to narrow the frequency range, leave the delay removed, or wrap the phase.
    </p>
    <p>
      This is the view where the phase is a real axis, so it is also where junk phase shows. A
      column more than 120 dB below the trace's peak is past the point where the analyzer measures
      phase at all, and such columns are left out of all three projections — without that, the
      simulated Butterworth over a 96 kHz span with its delay restored ran this axis out to
      <strong>−6054°</strong> and put nineteen markers along the 0 dB line, all of it a stopband tail
      whose phase was never measured. What is drawn now ends where the measurement does. An axis
      that stays long after <em>that</em> is telling you something true: a restored delay really is
      thousands of degrees across a wide sweep.
    </p>

    <h2>Reading it</h2>
    <ul>
      <li>The curve starts at the top left (high gain, little phase shift) and falls to the bottom right.</li>
      <li>Where it crosses <strong>0 dB</strong>, the horizontal distance to the next −180° marker is the <strong>phase margin</strong>.</li>
      <li>Where it crosses a <strong>−180° marker</strong>, the vertical distance down to 0 dB is the <strong>gain margin</strong>.</li>
      <li>A curve that passes through the intersection is a loop that oscillates at that frequency; one passing above and to the left of it has enclosed the critical point.</li>
      <li>Both numbers, and the frequency of each crossing, are in the <strong>Stability</strong> panel — read them there rather than off the picture, which is what the picture is for.</li>
    </ul>
    <div class="manual-note">
      <p>
        As on the Nyquist view, margins describe a <strong>loop gain</strong>. Measured input to
        output, an amplifier's closed-loop response gives no usable margin, however tidy the curve
        looks.
      </p>
    </div>

    <h2>What a stable curve looks like</h2>
    <p>
      The same rule as on the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>
      view, moved into these axes. Travelling down the curve from low frequency to high:
    </p>
    <ul>
      <li>
        <strong>Where it crosses 0 dB, it must be to the right of −180°</strong> — the phase not yet
        at a half-turn. The distance is the phase margin; aim for 45° at least and 60° for a flat,
        cleanly settling response.
      </li>
      <li>
        <strong>Where it crosses −180°, it must be below 0 dB.</strong> The distance down is the gain
        margin; aim for 6 dB at least and 10 dB to be comfortable.
      </li>
      <li>
        <strong>It must stay out of the red lens</strong> around the critical point. Outside it, the
        loop is guaranteed at least 6 dB of gain margin and about 29° of phase margin; inside, the
        feedback is amplifying disturbances at that frequency by more than 6 dB rather than reducing
        them, which shows as a peak in the closed-loop response.
      </li>
      <li>
        <strong>Inside the dotted |1+G| = 1 contour the feedback is making things worse</strong>:
        noise and distortion at those frequencies come out larger than they would with no feedback at
        all. Every real loop passes through it somewhere near its crossover; the aim is to pass through
        it briefly and far from the lens.
      </li>
    </ul>
    <p>
      A curve that swings to the left of −180° while still above 0 dB, and comes back to the right of
      it before falling through 0 dB, is <strong>conditionally stable</strong>: stable as measured,
      but a drop in loop gain — such as the amplifier clipping — moves the whole curve straight down,
      and that left-hand swing comes down onto the critical point. The Nyquist page has the table of
      margins against peaking and overshoot. And like any measured curve this one shows only the
      swept band, so a crossing above the top of the sweep is not on it.
    </p>

    <h2>Controls</h2>
    <p>
      <strong>Invert loop sign</strong>, <strong>Show fitted model</strong> and
      <strong>Restore removed delay</strong> work exactly as they do on the Nyquist view, and the
      frequency window, the 0.5 coherence floor and the 120 dB phase floor decide which points are
      drawn in the same way. The delay is worth a second thought here in particular,
      since it lands on an axis rather than on a shape: restoring 12 ms runs this phase axis out to
      −86 400° and takes the −180° markers with it. The Nyquist page has
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">when to leave it removed</button>.
      The <strong>Radius</strong> control is Nyquist-only and is not shown here — a Nichols plot's magnitude axis is in dB by construction. Drag a box to zoom
      both axes; <strong>Reset zoom</strong> returns to the window the view opens on.
    </p>
    <p>
      <strong>Phase</strong> in the chart's header switches the axis between
      <strong>Unwrapped</strong>, the default — every turn the phase makes, so a curve never jumps —
      and <strong>Wrapped</strong>, which folds it into the one turn from −360° to 0° with the single
      critical point at −180°. Wrapped is the textbook chart and the readable one when a restored
      delay has run the phase through dozens of turns; the price is that a curve passing 0° or
      −360° leaves at one side and comes back at the other, drawn with a break rather than a line
      across the plot. Nothing but the drawing changes — the crossings and the margins are the same
      either way. Like the readout below, it is kept for this browser rather than with the
      measurement.
    </p>
    <p>
      Hovering a curve gives every curve's <strong>dB</strong> and <strong>phase</strong> at that
      frequency, the fitted model included, with a ring on each; click to pin it.
      <strong>Readout</strong> in the header shows that table as a <strong>Floating</strong> card
      beside the point or <strong>Docked</strong> at the top of the side column, and the side column
      folds away with the chevron in its header — see the
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist view</button>
      for both.
    </p>

    <h2>Gain range</h2>
    <p>
      Its own section in the rail. <strong>Auto</strong> — the default — fits the gain axis to the
      curve on every pass and always keeps 0 dB and the −180° marker in view, even when the curve is
      nowhere near them. That is the right window for seeing the shape of a loop and the wrong one
      for <em>reading</em> it: a DUT with 26 dB of gain at the bottom of the band and 40 dB of loss at
      the top gives a 70 dB axis, on which the ±6 dB around 0 that the gain margin is measured in is
      a few pixels tall. Untick Auto and set <strong>Top</strong> and <strong>Bottom</strong> — ±6 or
      ±10 dB is the useful pair — and the crossing region fills the plot.
    </p>
    <p>
      The window is drawn exactly as asked, including one that leaves the 0 dB line out: the gain
      crossover and the −180° markers then sit off the plot and the panel says so under the boxes.
      The boxes open on the window that was on screen when Auto was unticked, rounded out to whole
      steps, so unticking changes nothing by itself. <strong>Autofit</strong> writes that fitted
      window back into them rather than silently turning Auto on again.
    </p>
    <p>
      There is deliberately no <em>phase</em> range beside it. Unwrapped, that axis's span is a
      property of the DUT rather than a preference — a loop with real excess phase runs to
      thousands of degrees, and a window that suited one amplifier would be wrong on the next.
      Narrow it with the <strong>Frequency range</strong> instead, which is what decides which points
      are drawn at all, or switch the header's <strong>Phase</strong> to Wrapped, which fixes it at
      −360° to 0°.
    </p>
  </div>
</template>
