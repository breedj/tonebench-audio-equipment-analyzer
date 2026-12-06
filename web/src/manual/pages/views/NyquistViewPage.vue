<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import { gainCrossover, loopGainAt, loopGainCurve, phaseCrossover } from '../../sim/loopGain'
import { formatHz } from '../../../response/format'
import { useManual } from '../../useManual'

const { showPage } = useManual()

// The illustration is a textbook three-pole loop gain (ILLUSTRATION_LOOP: 40 dB at DC; poles at
// 100 Hz, 10 kHz and 40 kHz), not a simulator DUT: these views were invented for a loop gain, and a
// loop needs three poles before it can reach −180° at all. Its margins are computed, not quoted.
const gain = gainCrossover()
const phase = phaseCrossover()

const unitCircle = Array.from({ length: 241 }, (_, i) => {
  const a = (i / 240) * 2 * Math.PI
  return [Math.cos(a), Math.sin(a)] as const
})

const contour = computed<ManualSeries[]>(() => [
  { name: 'Loop gain G(jω)', points: loopGainCurve(1, 1e6, 4000).map((p) => [p.re, p.im] as const), color: 'gain' },
  { name: 'Unit circle', points: unitCircle, color: 'left', dashed: true },
  {
    name: 'Crossings',
    points: [gain, phase].map((c) => {
      const p = loopGainAt(c.freqHz)
      return [p.re, p.im] as const
    }),
    color: 'amber',
    kind: 'points',
  },
  { name: '−1', points: [[-1, 0]], color: 'right', kind: 'points' },
])

const markers: ManualMarker[] = [{ y: 0, color: 'grey', dashed: true }]
</script>

<template>
  <div>
    <h1>The Nyquist view</h1>

    <p>
      One of three projections the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screens offer, beside
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>
      and the
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>.
      All three need a genuine complex response, so all three appear only when
      <strong>Right channel is reference</strong> is ticked — a run that measures its gain against
      the generator and its phase against the right input has two different ratios, not one
      transfer function.
    </p>

    <h2>What it plots</h2>
    <p>
      The measured response <strong>G(jω)</strong> as a single curve in the complex plane: real part
      across, imaginary part up. <strong>Frequency is not an axis here</strong> — it is the
      parameter that walks along the curve, from the lowest measured frequency to the highest. The
      same measurement drawn as a Bode plot has frequency along the bottom and needs two curves;
      here it needs one, and what it shows instead is how close the response comes to a particular
      point.
    </p>
    <p>
      That point is <strong>−1</strong>. An amplifier with feedback runs its loop gain round and
      back into the summing junction, so the loop is unstable where the returned signal is the same
      size as what went in and exactly out of phase, i.e. where G = −1. How far the contour passes
      from that point is the whole content of the picture, which is why the two axes are drawn to
      <strong>true equal aspect</strong>: the distance you see is the distance that matters.
    </p>

    <ManualChart
      :series="contour"
      :markers="markers"
      :x-log="false"
      :x-min="-2"
      :x-max="2"
      :y-min="-1.6"
      :y-max="0.4"
      x-label="Re"
      y-label="Im"
      :height="332"
      :caption="`A stable three-pole loop, drawn near the origin: it leaves DC far off to the right at ×100, crosses the unit circle at ${formatHz(gain.freqHz)} with ${gain.phaseMarginDeg.toFixed(0)}° to spare, passes to the right of −1 with ${phase.gainMarginDb.toFixed(1)} dB of headroom at ${formatHz(phase.freqHz)}, and spirals into the origin. The app draws the critical point as a red ×.`"
    />

    <h2>What is on the plot</h2>
    <p>
      A line at the top of the plot says what is on it — the measurement, how many history items, whether
      the model is drawn, and the band — and a <strong>Crossings</strong> panel beside the plot
      (under it, on a narrow window) holds the figures and the key:
    </p>
    <ul>
      <li><strong>Measured</strong> — the near-black contour, the run on screen.</li>
      <li><strong>History items</strong> — every stored result ticked in History, solid, each in <em>the same colour as its History swatch</em>, so a curve on the plot and a row in the list are matched by colour alone. They are drawn without the live run's delay correction, since a stored trace carries neither a latency nor a sample rate.</li>
      <li><strong>Arrowheads</strong> — one on each curve, pointing the way frequency rises, since frequency is not an axis here.</li>
      <li><strong>Fitted model</strong> — near-black and dashed, the rational model from the Poles and zeros panel, with a dot and a label at every decade so a point on the contour can be found on the Bode plot. <strong>Show fitted model</strong> in the display rail turns it off. It is the check on that panel — a root list whose model does not track the measurement describes nothing — but a poor fit wanders a long way across the plane, so it is worth hiding again once it has been looked at.</li>
      <li><strong>Unit circle, |G| = 1</strong> — blue and dashed, filled pale green: anything inside it has a loop gain below one.</li>
      <li><strong>|G| rings</strong> — dashed grey circles at round decibel values (−6, +6, +14, +20 dB on a typical loop), labelled on the diagonal, so a magnitude can be read without hovering.</li>
      <li><strong>−1 (critical point)</strong> — the red ×, and around it, under <strong>Linear</strong> only, a red disc of radius 0.5: the region where |1 + G| &lt; 0.5, i.e. where the loop comes within 6 dB of oscillating. That radius is a choice of this display rather than a standard, and it has no setting; under dB the disc is not drawn, the radius there no longer being a distance.</li>
      <li><strong>−180° crossings</strong> — a small triangle on the negative real axis for each curve, in that curve's colour, where its phase crosses −180°.</li>
      <li><strong>|G| = 1 points</strong> — orange rings where the fitted model crosses the unit circle, or the measurement's own crossings when no model is drawn.</li>
    </ul>
    <p>
      The <strong>Crossings</strong> panel turns those marks into numbers. One row per curve —
      the measurement and each history item, in their colours — gives <strong>Re</strong> where it
      crosses −180° and the <strong>gain margin</strong> there, red where it is negative; under the
      table, an orange box lists the |G| = 1 points with their frequency and phase, taken from the
      fitted model when it is drawn and from the measurement when it is not. Where a curve crosses
      −180° more than once the row is its <em>worst</em> crossing — the one nearest −1.
    </p>
    <div class="manual-note">
      <p>
        The table's gain margin is plain <strong>−20·log₁₀|Re|</strong> of each curve as drawn,
        so it depends on which way round the loop is. Every curve is drawn with the
        <strong>Stability</strong> panel's <strong>Invert loop sign</strong> applied, and the table
        moves with it; what neither can know is whether that switch is set right for the bench —
        with it wrong, the crossing read is the one on the other side of the origin, and the
        figure is about a different point. Check the switch against a loop you know is stable
        before quoting a margin from either place.
      </p>
    </div>

    <h2>Reading margins off it</h2>
    <ul>
      <li>
        <strong>Phase margin</strong> is measured at the unit-circle crossing: how many degrees of
        further phase lag the loop could take there before the contour reached −1. On the plot it is
        the angle between the crossing and the negative real axis.
      </li>
      <li>
        <strong>Gain margin</strong> is measured where the contour crosses the negative real axis:
        how many dB the loop gain could rise before that crossing landed on −1. A contour crossing
        at −0.2 has 14 dB in hand; one crossing at −2 has already enclosed the point.
      </li>
      <li>
        Both figures, with the frequency each occurs at, are in the <strong>Stability</strong> panel
        beside the chart. It reports the <em>worst</em> of each when a contour crosses more than
        once, which a real one often does.
      </li>
    </ul>
    <div class="manual-note">
      <p>
        Margins describe a <strong>loop gain</strong>. They mean stability only if the sweep measured
        one — the generator injected in series into the feedback path, with the two inputs either
        side of the injection. An amplifier measured input to output yields its <em>closed-loop</em>
        response, whose contour is perfectly real and whose margins are a number about nothing.
      </p>
    </div>

    <h2>What a stable curve looks like</h2>
    <p>
      <strong>The rule: the curve must not go round −1.</strong> Followed from low frequency to high,
      a stable loop's contour passes −1 on its <em>right</em> — it crosses the negative real axis, if
      at all, between −1 and the origin — and spirals into the origin. A contour that crosses to the
      left of −1 and never comes back has enclosed it: closed, that loop oscillates. This is the
      Nyquist criterion in the form that applies to an amplifier whose loop is stable with the
      feedback disconnected, which is nearly every amplifier; the full criterion also counts the
      loop's own unstable poles.
    </p>
    <p>
      Staying outside the point is not enough — how far outside is what the margins are. These are
      the figures a designer aims for. The last two columns are approximate, exact only for a loop
      that behaves like two poles, but a real loop is rarely far off:
    </p>
    <table>
      <thead>
        <tr><th>Phase margin</th><th>Closed-loop peak</th><th>Step overshoot</th><th>Reading</th></tr>
      </thead>
      <tbody>
        <tr><td>60° or more</td><td>about 0.3 dB</td><td>about 9 %</td><td>Comfortable: flat, settles cleanly.</td></tr>
        <tr><td>45°</td><td>about 2.4 dB</td><td>about 23 %</td><td>The usual minimum.</td></tr>
        <tr><td>30°</td><td>about 5.7 dB</td><td>about 41 %</td><td>Visible peaking at the top of the band and ringing on a square wave.</td></tr>
        <tr><td>0°</td><td>unbounded</td><td>—</td><td>Oscillates.</td></tr>
      </tbody>
    </table>
    <p>
      For gain margin, <strong>6 dB is the usual minimum and 10 dB comfortable</strong>: the loop
      gain could double, or treble, before the curve reached −1. Gain margin matters most where the
      loop gain is not fixed — a valve ageing, a load changing, a transformer whose leakage
      resonance moves with the speaker on it.
    </p>
    <p>
      <strong>The red disc is both margins at once.</strong> A contour that stays outside a circle of
      radius 0.5 about −1 is guaranteed at least 6 dB of gain margin and about 29° of phase margin,
      wherever it passes; and inside that disc the feedback is amplifying any disturbance at that
      frequency by more than 6 dB instead of reducing it. A curve that clears both margin figures
      but grazes the disc somewhere between the two crossings still peaks there.
    </p>
    <p>
      <strong>A curve that crosses to the left of −1 and back again is conditionally stable.</strong>
      It goes round −1 once one way and once the other, so as measured it is stable. But <em>lowering</em>
      the loop gain shrinks the whole contour towards the origin and walks that left-hand crossing
      onto −1 — so such an amplifier can be fine at small signals and break into oscillation when it
      clips, the clipping being a drop in loop gain. The <strong>Stability</strong> panel reports
      the crossing nearest −1, which is the one to check; whether there is a second one further out
      is on the plot.
    </p>
    <p>
      Two limits of a measured curve: it covers only the swept band, so a crossing above the top of
      the sweep is not on it, and a loop with gain left at the top of the band has its most likely
      crossing out of sight; and it is drawn for positive frequency only — the negative half is its
      mirror image in the real axis, which is why the margins never need it.
    </p>

    <h2>Controls</h2>
    <ul>
      <li>
        <strong>Radius: Linear</strong> is the textbook plot — distances mean what they look like.
        The switch is in the chart's header as well as in the display rail, the two being one
        setting. <strong>dB</strong> maps magnitude logarithmically onto the radius, which keeps 60 dB of
        range on screen at the price of distance: the picture is still a valid contour, but how
        close it looks to −1 no longer is, so read the margins from the panel. The
        <strong>Floor (dB)</strong> field is where that map bottoms out; a point below it is drawn
        at the floor radius rather than at the origin.
      </li>
      <li>
        <strong>Invert loop sign (180°)</strong>, in the Stability panel, adds half a turn. Whether
        the summing junction's inversion sits inside the measured path depends on where the
        injection went and which way round the probes did — the analyzer cannot see it, so it is a
        switch rather than a guess. Check it against a case you know is stable.
      </li>
      <li>
        <strong>Restore removed delay</strong> puts back the bulk delay the chirp estimator removed
        per record, so the contour is the physical one. It is a pure rotation of 360°·f·τ — the
        magnitude never changes — and it is offered on the three projections only, on a chirp run
        with the right channel as reference. A stepped run removes nothing and has no checkbox.
        <strong>When to leave it off</strong> is a question of its own; see below.
      </li>
      <li>
        <strong>Show fitted model</strong> draws the Poles and zeros panel's model over the
        measurement. On by default; it costs nothing to leave on while the fit is good and it is
        the quickest way to see that it is not.
      </li>
      <li>
        <strong>Frequency range (Hz)</strong> in the display rail is what the contour is drawn
        from, and it matters more here than on a Bode plot: out-of-band bins where the DUT measured
        nothing are noise in both magnitude and phase, and unfiltered they draw as spaghetti across
        the whole plane and put phantom crossings into the margins. Bins whose coherence is below
        0.5 are dropped for the same reason, and so is anything more than <strong>120 dB below the
        trace's own peak</strong> — that is where the analyzer stops measuring phase at all, so
        what such a column carries is a magnitude and a placeholder, which is not a point in this
        plane. The curve therefore ends where the measurement does rather than at the edge of the
        frequency window, and on a DUT with a deep stopband those are not the same place.
      </li>
    </ul>

    <h2>When to restore the delay, and when not to</h2>
    <p>
      The estimator always removes <em>something</em>, so the useful question is what that something
      was. It finds the impulse's peak and de-rotates by it: on a DUT with a real transport delay —
      a processor, a digital crossover, anything with a buffer — that is the latency, and on a DUT
      with none it is the response's own group delay. The rule that follows sounds backwards and is
      not: <strong>restore it when there was no real delay to remove, and leave it removed when
      there was one.</strong>
    </p>
    <p><strong>Leave it off</strong> — the default — for:</p>
    <ul>
      <li>
        <strong>A DUT with real latency.</strong> The simulator's
        <button type="button" class="manual-link" @click="showPage('sim-dsp-processor')">DSP processor</button>
        is 12 ms, which is 4320° per kilohertz and 240 whole turns by 20 kHz. Restored, this contour
        becomes a 240-turn spiral, the Nichols phase axis runs to −86 400°, and past two dozen turns
        its −180° markers are dropped rather than drawn as a band. Nothing about the DUT is visible
        any more.
      </li>
      <li>
        <strong>Fitting poles and zeros of such a DUT.</strong> A pure delay, <em>e</em><sup>−sT</sup>,
        is not a rational function of s, so the fitter spends roots imitating it and the table fills
        with right-half-plane junk. With the delay removed, what is left <em>is</em> the rational
        part, which is what you want fitted.
      </li>
      <li>
        <strong>Comparing against overlays.</strong> A stored trace carries neither a latency nor a
        sample rate, so overlays are always drawn uncorrected. Restoring only the live curve puts
        the two in different conventions, and curves that should lie on top of each other do not.
      </li>
      <li>
        <strong>Just looking at what the DUT does.</strong> The delay-removed contour is the
        excess-phase picture, and it is the readable one.
      </li>
    </ul>
    <p><strong>Tick it</strong> when the phase itself is the answer:</p>
    <ul>
      <li>
        <strong>Margins on a loop whose delay is genuinely inside it.</strong> Delay eats phase
        margin, so a margin measured with it removed is optimistic. The Stability panel reads the
        corrected curve, so its numbers move with this checkbox.
      </li>
      <li>
        <strong>Fitting an analogue DUT that has no latency.</strong> There the estimator removed
        the DUT's own group delay and left a phase <em>lead</em> behind, which is no more rational
        than a delay — see
        <button type="button" class="manual-link" @click="showPage('view-pole-zero')">the pole–zero map</button>
        for the measured difference on a fifth-order Butterworth.
      </li>
    </ul>

    <h2>Zoom and readout</h2>
    <p>
      Drag a box to zoom both axes; <strong>Reset zoom</strong> in the header returns to the window
      the plot opens on, which is fitted to the data (a 26 dB amplifier sits 20 units out, so a
      fixed ±2 window would show an empty pair of axes).
    </p>
    <p>
      Hovering a trace picks the frequency of the nearest point, and the readout gives
      <em>every</em> curve's figures at that one frequency — the measurement, each history item and
      the fitted model, one row each, with <strong>dB</strong>, <strong>phase</strong> (folded into
      ±180°), <strong>Re</strong> and <strong>Im</strong> — while a ring marks where each curve is at
      that frequency. It is the way to answer "what frequency is <em>that</em> part of the loop",
      and how one point compares across runs. A curve whose sweep does not reach the frequency has
      no row rather than its last point. <strong>Click</strong> to pin the readout there, so the
      pointer can move away; click again, or the pin, to let go.
    </p>
    <p>
      <strong>Readout</strong> in the chart's header picks where it is shown, the same two forms as
      the Bode view and one setting with it:
    </p>
    <ul>
      <li><strong>Floating</strong> — a card beside the point, over the plot, flipping to the other side near an edge. Nothing on the page moves.</li>
      <li><strong>Docked</strong> — at the top of the side column, above the Crossings table. The column is always the same width, filled or not, so the plot never resizes as the pointer enters it.</li>
    </ul>
    <p>
      The side column folds away with the chevron in its header, giving its width to the plot; the
      strip it leaves brings it back. Both choices, like the Bode view's, are kept for this
      browser rather than stored with the measurement, being about how you like to read a chart
      rather than about what was measured.
    </p>
  </div>
</template>
