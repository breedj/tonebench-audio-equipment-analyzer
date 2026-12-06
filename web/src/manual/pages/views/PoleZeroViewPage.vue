<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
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
</script>

<template>
  <div>
    <h1>The pole–zero map</h1>

    <p>
      The third projection on the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screens, and the one that does <em>not</em> plot the measurement.
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button>
      and
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>
      both draw G(jω), the response itself, in different coordinates. This one draws where the
      fitted model's <strong>poles and zeros</strong> lie in the s-plane — a different plane, which
      is why they are a projection of their own rather than markers on the contour. A point on a
      Nyquist curve is a complex gain at one frequency; a point here is a frequency and a damping,
      and no gain at all.
    </p>

    <p>
      The <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>
      is this same plane with the model's <em>magnitude</em> drawn across it, so the roots below
      appear as the hills and hollows they are. It shares this view's <strong>s-plane radius</strong>
      setting, and its panel writes the model out as a formula you can copy.
    </p>

    <h2>What poles and zeros are</h2>
    <p>
      Any filter or amplifier built from resistors, capacitors, inductors and linear gain has a
      response that can be written as one polynomial divided by another, in a complex frequency
      <strong>s</strong>. Ordinary sine-wave frequencies lie along one line of that plane, s = jω;
      the rest of the plane holds signals that also grow or decay. The roots of the two polynomials
      are the whole description of the circuit, give or take an overall gain:
    </p>
    <ul>
      <li>
        A <strong>zero</strong> is a value of s where the <em>top</em> polynomial is zero, so the
        response is zero there. One on the jω line is a frequency the circuit lets nothing through
        at — a notch.
      </li>
      <li>
        A <strong>pole</strong> is a value of s where the <em>bottom</em> polynomial is zero, so the
        response would be infinite there. Physically it is one of the circuit's own
        <strong>natural modes</strong>: what it does by itself after a kick. A pole on the real axis
        is a plain exponential decay, like an RC network discharging; a conjugate pair off the axis
        is a ring at its frequency, dying away at a rate set by how far the pair sits from the jω
        line. A pole in the right half-plane is a mode that <em>grows</em> — an oscillator.
      </li>
    </ul>
    <p>
      <strong>From the Bode plot.</strong> Each root bends the response at its own frequency, and
      the bends add:
    </p>
    <table>
      <thead>
        <tr><th>Root</th><th>Magnitude above it</th><th>Phase across it</th></tr>
      </thead>
      <tbody>
        <tr><td>One real pole</td><td>falls 20 dB per decade (6 dB per octave); −3 dB at the corner</td><td>turns by −90°, −45° at the corner</td></tr>
        <tr><td>One real zero</td><td>rises 20 dB per decade</td><td>turns by +90°</td></tr>
        <tr><td>A pole pair</td><td>falls 40 dB per decade, with a peak at the corner that grows with Q</td><td>turns by −180°, faster the higher the Q</td></tr>
        <tr><td>A zero in the right half-plane</td><td>rises 20 dB per decade, like any zero</td><td>turns by −90°, the wrong way — the mark of a delay or an all-pass</td></tr>
      </tbody>
    </table>
    <p>
      So a single RC low-pass is one real pole at 1/(2πRC); a coupling capacitor is a zero at DC
      with a pole at its corner, which is why the response rises from DC and then levels off; and
      the simulator's fifth-order Butterworth is five poles and no zeros, which is why its skirt
      falls at 100 dB per decade. Read the other way, the slopes and phase turns of a measured Bode
      plot tell you roughly how many roots to expect, and where — which is a good check on what the
      fit reports.
    </p>

    <h2>What it plots</h2>
    <p>
      The axes are in <strong>hertz</strong>: σ/2π across and jω/2π up, so a pole at 2 kHz sits
      2 kHz from the origin and the numbers read like the Bode plot's. Poles are violet ×, zeros
      teal ○, and conjugate pairs are drawn as the pair they are — one above the axis and one below.
      Both axes share one scale, as on the Nyquist view, because the shape matters: a Butterworth's
      poles lie on a circle, and on unequal axes they would not look like it.
    </p>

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
      caption="The simulator’s fifth-order Butterworth at 2 kHz, as its designer placed it: five poles evenly spaced on the 2 kHz circle, all in the left half-plane, no zeros at all — Q 0.618 for the outer pair, 1.618 for the inner one, and a real pole at the corner. This is the answer a fit of that DUT is trying to find; what it does find is below."
    />

    <h2>What is on the map</h2>
    <p>
      The two modes of the <strong>s-plane radius</strong> switch — in the chart's header and in
      the display rail, one setting — draw the same plane with different furniture. Both share:
    </p>
    <ul>
      <li>
        <strong>The two half-planes</strong>, the left plain and labelled <em>LHP · stable</em>,
        the right tinted red and labelled <em>RHP · unstable</em>, so a root on the wrong side is
        on a different colour before it is read.
      </li>
      <li>
        <strong>Constant-damping rays</strong>, dotted, at ζ 0.1, 0.3, 0.5 and 0.707, each labelled
        with its Q. A root on the 0.707 ray is a Butterworth-like Q 0.71 pair; one between the 0.1
        ray and the jω axis rings for many cycles. The rays are straight under both modes, because
        the log radius warps distance and leaves angles alone.
      </li>
      <li>
        <strong>Roots by where they are</strong>: in the band, violet × and teal ○ with a label
        giving the frequency and Q of each pair; out of the band, faded grey with an
        <strong>amber</strong> label, an extrapolation and marked as one; in the right half-plane,
        red, labelled as an unstable pair.
      </li>
      <li>
        <strong>A legend under the plot</strong> naming what is drawn, the band in figures, and
        how many out-of-band roots are hidden when <strong>Hide out of band from the plot</strong>
        has left some off.
      </li>
    </ul>
    <p>
      <strong>Log</strong> draws a ring at every decade — 10 Hz, 100 Hz, 1 kHz, 10 kHz — and the
      measured band as a <strong>green half-ring</strong> on the stable side, between the two
      decades it spans: a root inside the green is one the sweep constrained. Hovering a root
      gives a tooltip with its kind and frequency, Q, ζ and whether it is in the band.
    </p>
    <p>
      <strong>Linear</strong> draws dashed rings at round frequencies and the measured band as a
      <strong>green line on the jω axis</strong>, which is the honest picture of it: in hertz the
      band is a stretch of that axis and nothing more. Because a fit's roots routinely span
      decades, the low ones on a linear plane end up as a dot on the origin; when that happens a
      small <strong>near the origin</strong> inset in the corner redraws that neighbourhood at its
      own scale, with a leader to the spot it enlarges.
    </p>

    <h2>Reading it</h2>
    <ul>
      <li>
        <strong>Left of the vertical axis is stable.</strong> A pole in the right half-plane is a
        growing exponential — an oscillator. The panel flags one as <em>RHP</em>, and on a
        measurement of a device that plainly is not oscillating it means the fit, not the DUT: too
        high an order, too narrow a window, or a phase sign the measurement could not know.
      </li>
      <li>
        <strong>Distance from the origin is the natural frequency</strong>, |s|/2π — what the panel
        lists as <em>f</em>. Distance from the jω axis is the damping: a pole close to the axis
        rings for a long time, one on the real axis does not ring at all.
      </li>
      <li>
        <strong>Q is the angle.</strong> A conjugate pair at ±45° from the real axis has Q = 0.71;
        one near the jω axis has a high Q and a tall, narrow peak in the response. The simulator's
        <button type="button" class="manual-link" @click="showPage('sim-marginally-stable')">Marginally stable</button>
        model is the extreme case, a Q of 500.
      </li>
      <li>
        <strong>Zeros on the jω axis are notches.</strong> An elliptic filter's stopband nulls are
        exactly that, and nothing else in this app's DUTs has them.
      </li>
      <li>
        <strong>The green band on the stable side is the measured band</strong> — the stretch of
        frequency the sweep actually covered, and so the only stretch the fit can speak for.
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
      caption="The elliptic filter of the same order and corner, which is the one simulator DUT with zeros: the poles have moved close to the jω axis (the passband ripple) and two zero pairs sit on the axis itself at 3.48 and 5.31 kHz, which is where its stopband nulls are. Drawn on a wider window than the Butterworth above, so the axes here are not square."
    />

    <h2>Where the roots come from</h2>
    <p>
      They are <strong>fitted</strong>, not measured. The <strong>Poles and zeros</strong> panel
      fits a rational s-domain model to exactly the curve on screen — windowed, sign-corrected,
      delay-corrected — and the map draws that model's roots, so the table and the picture can
      never describe different things. The panel's residual is what makes either of them
      falsifiable: it says plainly when the model does not follow the measurement, and the fitted
      model's dashed near-black contour on the Nyquist and Nichols views is the same check by eye.
    </p>
    <p>
      Only <strong>one run</strong> is ever fitted, however many are on the chart. Everything derived
      reads that one run: this panel, the <strong>Transfer function</strong> panel, the roots on this
      map, all three |H(s)| views, and the fitted model and the margins on Nyquist and Nichols. With
      more than one run on the chart, <strong>Fit</strong> says which, and the chart's header names it
      (“Fitted model of …”).
    </p>
    <SettingsTable
      :headings="['Control', 'What it does']"
      :rows="[
        ['Fit', 'Shown only when there is a choice: the live run and each checked history item. Automatic, the default, fits the live run, or the first history item you checked when nothing is live. A run you pick stays picked until you change it; if it leaves the chart, Automatic takes over, and it comes back if you tick that run again. Two results with the same name are numbered in the order you checked them. A stored result is fitted as it was saved: the delay its chirp removed was not kept, so Restore removed delay cannot put it back, and the panel says so.'],
        ['Choose order automatically', 'Searches orders and takes the lowest that fits about as well as the best one tried, with as many zeros as poles. It stops climbing once the model is already inside the measurement’s own ripple (0.1 dB rms), so a flat amplifier is described by a low order rather than by roots invented to chase noise. Untick it to set the two separately.'],
        ['Poles', 'The denominator order: how many poles the model may have, 1 to 10.'],
        ['Zeros', 'The numerator order, never more than Poles — a transfer function is proper. Set it to 0 for an all-pole DUT (any of the four classic filters, most amplifiers): with as many zeros as poles the fitter spends them on noise, and invents right-half-plane poles to go with them.'],
        ['Hide out of band from the plot', 'On by default. A display option on the two s-plane views: leaves out the roots the fit placed outside the swept band and rescales the plot to what is left. It does not touch the fit — the table goes on listing them, flagged, and H(s) keeps them. To get them out of the model, lower the order; see below.'],
      ]"
    />

    <h2>On a chirp run, restore the delay first</h2>
    <p>
      The chirp estimator removes a bulk delay from every record, and on a filter that delay is the
      filter's <em>own</em>: the Butterworth's impulse peaks 256 µs in, so that is what gets
      removed. What is left is the response with a phase <em>lead</em> on it, which is not a
      rational function of s at all — and the fitter, told to use no zeros, distorts the poles
      instead to imitate it.
    </p>
    <p>
      Measured on the simulator's Butterworth over 100 Hz – 2 kHz at Poles 5, Zeros 0, with the
      delay left removed and then restored:
    </p>
    <SettingsTable
      :headings="['Restore removed delay', 'What the fit reports']"
      :rows="[
        ['Off', '1.98 kHz Q 0.61 in the right half-plane, 2.16 kHz Q 1.33, a real pole at 3.91 kHz — 0.053 dB rms'],
        ['On', '1.85 kHz Q 0.589, 1.98 kHz Q 1.652, a real pole at 2.60 kHz, all in the left half-plane — 0.006 dB rms'],
      ]"
    />
    <p>
      The second row is the filter: Q 0.618 and 1.618 are what a fifth-order Butterworth has, and
      the right-half-plane pole in the first row is an artefact of the missing delay rather than
      anything the DUT does. So on a chirp run, <strong>tick Restore removed delay before reading
      the map</strong>. A stepped run removes nothing and needs no such care. Even at its best the
      fit is an <em>equivalent</em> model over the fitted band — the real pole lands at 2.6 kHz
      rather than 2.0 — which is what 0.006 dB of residual buys and what a root list is worth.
    </p>

    <h2>Right-half-plane roots: delay, or too high an order</h2>
    <p>
      Both produce them, and the removed delay is only one of the two. On a chirp of a filter the
      delay is large — the Butterworth's 14 samples above — and restoring it moves the roots a long
      way. On a measurement whose removed delay is a fraction of a sample the checkbox changes
      nothing, and a right-half-plane pair then means the order is too high: measured on a push-pull
      EL84 amplifier (chirp 13 Hz–91 kHz, 0.213 samples removed, about a microsecond), a hand-set
      order of 6 produced two right-half-plane pairs at 74.9 and 84.7 kHz whose Q changed by 0.011
      with the delay restored. The tell is the residual: that fit was already flat to 0.05 dB at
      order 1, so the extra roots bought nothing.
    </p>

    <div class="manual-note">
      <p>
        <strong>The DC gain is a reading only when every root is above the band.</strong> Then the
        response is flat from the lowest root down to DC and the figure is the passband gain. A root
        <em>below</em> the band means the model bends on the way down through a corner the sweep
        never reached, and the panel marks the figure <strong>≈ … · extrapolated</strong> and names
        the root. On the EL84 above, an order-6 fit put a pole at 7.65 Hz against a zero at 3.00 Hz
        — the amplifier's coupling, half seen — and quoted a DC gain of 18.43 dB against a measured
        passband gain of 26.58 dB, next to a fit error of 0.008 dB rms. An excellent fit and a
        confidently wrong headline number are not in conflict; only one of them is about the
        measurement.
      </p>
    </div>

    <div class="manual-note">
      <p>
        <strong>A root outside the measured band is an extrapolation.</strong> The sweep constrains
        the response between its endpoints and says nothing beyond them, so a pole placed out there
        is whatever the fit needed to bend the in-band curve — often roughly right, sometimes a
        decade out, and never a measurement. Widen the sweep rather than trusting one. Because the
        window is fitted to the roots, a single wild one also squeezes every real root into a pixel
        at the origin, which is what <strong>Hide out of band from the plot</strong> is for, and why
        it is ticked by default.
      </p>
    </div>

    <h2>Out of band is not out of the model</h2>
    <p>
      That checkbox hides those roots from the <em>plot</em>. It leaves the table, the fit error and
      <strong>H(s)</strong> exactly as they were, and that is deliberate rather than unfinished: a
      rational fit is one function solved as a whole, and the residual printed under it is quoted
      against all of it. Print a subset and the formula no longer matches either the number beneath
      it or the dashed curve drawn over the measurement.
    </p>
    <p>
      <strong>It also matters more than it sounds, because a root being out of band does not put its
      effect out of band.</strong> Measured on the simulator's first-order filter over 4 Hz – 22.7 kHz:
      the automatic order returned the correct 2.02 kHz pole plus a 24.1 kHz zero pair at Q 557 and a
      58.2 kHz pole pair, all three flagged out of band. Deleting those three from H(s) would change
      the model by 0.01 dB at 1 kHz — and by <strong>1.4 dB at 10 kHz, 9.1 dB at 20 kHz and 17.6 dB
      at the band edge</strong>. A high-Q pair sitting just above the top of the sweep carries the
      whole top of the band.
    </p>
    <p>
      So the lever for "I do not want those roots in the model" is the <strong>order</strong>, not the
      checkbox. Untick <strong>Choose order automatically</strong> and set <strong>Poles</strong> to
      the number of entries the band actually constrained, with <strong>Zeros</strong> at 0 for an
      all-pole DUT. The panel says so itself when most of the model is extrapolation.
    </p>

    <h2>Hover and zoom</h2>
    <p>
      Hovering a root rings it and gives its kind and natural frequency, its Q and damping ratio
      ζ, and whether it is in the band, out of it, or in the right half-plane. Dragging a box zooms, and
      <strong>Reset zoom</strong> returns to the window the map opens on — fitted to the roots that
      are drawn, which is why hiding the out-of-band ones changes the scale.
      <strong>Invert loop sign</strong> and <strong>Restore removed delay</strong> change the curve
      the fit is taken over, so they move the roots too — see above for which way to set the second
      one.
    </p>

    <h2>Pole/zero range</h2>
    <p>
      <strong>Auto</strong> — the default — is that fitted window: square, centred on the origin and
      wide enough for every root drawn. Square matters here, because it is what lets damping be read
      as an angle from the origin; stretch one axis and a 45° line is no longer ζ = 0.707.
    </p>
    <p>
      Untick it and the four boxes are the window, in hertz, on the axes the chart labels:
      <strong>σ/2π</strong> across (negative to the left, where a stable pole lives) and
      <strong>jω/2π</strong> up. They open on the fitted window rounded out to three significant
      figures, so unticking changes nothing by itself, and <strong>Autofit</strong> writes that
      fitted window back into them. Under the <strong>Log</strong> s-plane radius the bounds are
      warped exactly as the roots are, so a bound typed in lands where a root at that frequency
      would.
    </p>
    <p>
      A hand-set window is drawn exactly as given, which is the point — but two axes of different
      spans tilt the angles damping is read from. Keep the two spans equal, or go back to Auto, when
      taking ζ off the picture rather than off the hover readout or the panel's table, both of which
      are unaffected by any of this.
    </p>
    <p>
      This is the window and <em>not</em> a filter: a root outside it is off the plot but still in the
      fit, still listed in the <strong>Poles and zeros</strong> panel and still part of H(s).
      <strong>Hide out of band from the plot</strong> is the control that changes which roots are
      drawn, and it moves the fitted window with them.
    </p>
  </div>
</template>
