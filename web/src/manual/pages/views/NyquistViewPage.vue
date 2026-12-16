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

// What the app does between the measurement and the picture, in the order the Advanced section derives it.
const buildFlow = `flowchart TD
  A["Left input divided by right input,<br/>one value G per frequency"] --> B["Drop weak or noisy points"]
  B --> C["Put back the removed delay<br/>(if ticked)"]
  C --> D["Add 180°<br/>(if Invert loop sign is ticked)"]
  D --> E["Turn each point into Re and Im"]
  E --> F["Draw the curve"]
  D --> G["Find the margins"]`

// The reading rule, as a decision.
const readFlow = `flowchart TD
  A["Follow the curve from low to high frequency"] --> B{"Does it pass to the right of −1?"}
  B -->|No| C["It goes round −1.<br/>Closed, this loop oscillates."]
  B -->|Yes| D{"Does it also cross to the left<br/>of −1 and come back?"}
  D -->|Yes| E["Conditionally stable.<br/>Check what happens when the gain drops."]
  D -->|No| F["Stable as measured.<br/>Read the margins."]`
</script>

<template>
  <div>
    <h1>The Nyquist view</h1>

    <p>
      The Nyquist view draws your measurement as one curve on a flat map. The map is the
      <strong>complex plane</strong>. Real numbers run across it. Imaginary numbers run up it. The curve
      shows how close the response comes to one special point, <strong>−1</strong>. That point marks where
      a feedback loop starts to oscillate.
    </p>
    <p>
      It is one of five views of the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      and
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screens. The others are Bode,
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button>,
      the
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>
      (<strong>P/Z</strong>) and the
      <button type="button" class="manual-link" @click="showPage('view-s-plane')">|H(s)| surface</button>.
      Bode shows magnitude and phase against frequency. The other four need a genuine complex response.
    </p>
    <p>
      So Nyquist, Nichols, P/Z and |H(s)| work only when
      <strong>Right channel is reference</strong> is ticked. Without it the gain is measured against the
      generator and the phase against the right input. Those are two different ratios, not one transfer function. A transfer function says, for each frequency, how the device changes the signal.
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
          <td>Complex plane</td>
          <td>
            A flat map. <strong>Re</strong> (the real part) runs across it. <strong>Im</strong> (the imaginary
            part) runs up it.
          </td>
        </tr>
        <tr>
          <td>G(jω)</td>
          <td>
            Your measured response at one frequency. It is a number with a size (the gain) and an angle (the
            phase). On the map it is one point.
          </td>
        </tr>
        <tr>
          <td>Loop gain</td>
          <td>
            What happens to a signal on one trip round a feedback loop. It gets bigger or smaller, and it turns
            by some angle.
          </td>
        </tr>
        <tr>
          <td>Feedback</td>
          <td>A circuit that feeds part of the output back to the input, to cut distortion.</td>
        </tr>
        <tr>
          <td>Critical point</td>
          <td>
            The point −1. A signal that comes back the same size as it went in, but upside down, lands here.
            The loop then oscillates.
          </td>
        </tr>
        <tr>
          <td>Unit circle</td>
          <td>The circle of radius 1 around the origin. Every point on it has a gain of 1 (0 dB).</td>
        </tr>
        <tr>
          <td>Encircle</td>
          <td>To go round a point. A curve that goes round −1 belongs to an unstable loop.</td>
        </tr>
        <tr>
          <td>Phase margin</td>
          <td>How many more degrees of phase lag the loop can take before it oscillates.</td>
        </tr>
        <tr>
          <td>Gain margin</td>
          <td>How many more dB of gain the loop can take before it oscillates.</td>
        </tr>
        <tr>
          <td>Chirp</td>
          <td>A fast sweep that plays once across the whole band. The analyzer reads every frequency from it.</td>
        </tr>
        <tr>
          <td>Coherence</td>
          <td>
            A number from 0 to 1. It says how well the records agree. A value near 1 means the point can be
            trusted. It needs two or more averages.
          </td>
        </tr>
        <tr>
          <td>DUT</td>
          <td>Device under test. The gear you measure.</td>
        </tr>
        <tr>
          <td>dB</td>
          <td>A decibel is a ratio on a log scale. 0 dB is a gain of 1. +20 dB is a gain of 10.</td>
        </tr>
      </tbody>
    </table>

    <h2>Quick steps</h2>
    <ol>
      <li>Open a measurement of the <strong>Frequency response</strong> or <strong>Stepped sine response</strong> kind.</li>
      <li>
        Open <strong>Generator</strong> in the icon rail (<strong>Alt+1</strong>). Tick
        <strong>Right channel is reference</strong>. Wire the reference cable as the wiring page shows.
      </li>
      <li>Press <strong>Single</strong>. On the stepped sine screen, press <strong>Run sweep</strong>.</li>
      <li>Press <strong>Nyquist</strong> in the view switch above the plot. It sits between Bode and Nichols.</li>
      <li>
        Open <strong>Stability</strong> (<strong>Alt+2</strong>) for the margins. The same two numbers also
        show as <strong>PM</strong> and <strong>GM</strong> chips in the toolbar.
      </li>
    </ol>

    <h2>What it plots</h2>
    <p>
      The curve is the measured response <strong>G(jω)</strong>. Real part runs across. Imaginary part runs
      up. <strong>Frequency is not an axis here.</strong> Frequency walks along the curve, from the lowest
      measured frequency to the highest. A Bode plot needs two curves. This view needs one.
    </p>
    <p>
      What the view shows instead is how close the response comes to <strong>−1</strong>. An amplifier with feedback sends its loop gain round and back to the summing junction. That is the point where the returned signal is subtracted from the input. The loop becomes unstable where the returned signal has the same
      size as the input and is exactly upside down. That is where G = −1.
    </p>
    <p>
      How far the curve passes from that point is the whole content of the picture. So both axes are drawn
      to <strong>true equal aspect</strong>. One unit across is as long as one unit up. The distance you
      see is the distance that matters.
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
      :caption="`A stable three-pole loop, drawn near the origin. It leaves DC far off to the right, at a gain of 100. It crosses the unit circle at ${formatHz(gain.freqHz)}, with ${gain.phaseMarginDeg.toFixed(0)}° to spare. It passes to the right of −1 with ${phase.gainMarginDb.toFixed(1)} dB of headroom at ${formatHz(phase.freqHz)}. Then it spirals into the origin. The app draws the critical point as a red ×.`"
    />

    <ManualDiagram
      :chart="buildFlow"
      label="How the app builds the curve. Divide left by right to get G at each frequency, drop weak or noisy points, put back the removed delay if ticked, add 180 degrees if Invert loop sign is ticked, then turn each point into Re and Im and draw it. The margins are found from the same points."
      caption="From measurement to picture. The margins and the curve use the same points."
    />

    <h2>What is on the plot</h2>
    <p>
      A line at the top left of the plot says what is drawn. It names the measurement, the number of
      history items, whether the model is drawn, and the band. A <strong>Crossings</strong> panel sits beside
      the plot. On a narrow window it sits under the plot. It holds the figures and the key.
    </p>
    <ul>
      <li><strong>Measured</strong> — the near-black curve. It is the run on screen.</li>
      <li>
        <strong>History items</strong> — every stored result ticked in History. Each is solid and has
        <em>the same colour as its History swatch</em>. So you match a curve to a row by colour alone. A
        stored trace carries no latency and no sample rate. So history curves are drawn without the delay
        correction of the live run.
      </li>
      <li>
        <strong>Arrowheads</strong> — one on each curve. It points the way frequency rises. Frequency is not
        an axis, so you need it.
      </li>
      <li>
        <strong>Fitted model</strong> — near-black and dashed. It is the rational model from the
        <strong>Poles &amp; zeros</strong> tab. A dot and a label mark every decade. So you can find a point of the contour on the Bode plot. Turn it off in any of three places: <strong>Show fitted model</strong> in the Display panel, the <strong>Fitted model</strong> chip in the legend row, or the <strong>View</strong> menu. The model checks the fit. A root list whose model does not follow the measurement describes
        nothing. A poor fit wanders far across the plane. So hide it again once you have looked.
      </li>
      <li>
        <strong>Unit circle, |G| = 1</strong> — blue and dashed, filled pale green. Anything inside it has a
        loop gain below 1.
      </li>
      <li>
        <strong>|G| rings</strong> — dashed grey circles at round decibel values. A typical loop shows −6, +6,
        +14 and +20 dB. Each ring has a label along the diagonal, so you can read a magnitude without hovering.
      </li>
      <li>
        <strong>−1 (critical point)</strong> — the red ×. Under <strong>Linear</strong> only, a red disc of
        radius 0.5 surrounds it. Inside the disc |1 + G| is below 0.5. There the loop comes within 6 dB of
        oscillating. The radius 0.5 is a choice of this display, not a standard, and it has no setting.
        Under dB the disc is not drawn, because the radius is no longer a distance.
      </li>
      <li>
        <strong>−180° crossings</strong> — a small triangle on the negative real axis for each curve, in that
        curve's colour. It marks where the phase crosses −180°.
      </li>
      <li>
        <strong>|G| = 1 points</strong> — orange rings where the fitted model crosses the unit circle. With no
        model drawn, they mark the crossings of the measurement itself.
      </li>
    </ul>
    <p>
      The <strong>Crossings</strong> panel turns those marks into numbers. It has one row per curve: the
      measurement and each history item, in their colours. Each row gives <strong>−180° at Re</strong> (where
      the curve crosses the negative real axis) and the <strong>gain margin</strong> there. The gain margin is
      red when it is negative.
    </p>
    <p>
      Under the table an orange box lists the <strong>|G| = 1</strong> points. Each has a frequency and a
      phase. They come from the fitted model when it is drawn, and from the measurement when it is not. Where a
      curve crosses −180° more than once, the row shows its <em>worst</em> crossing. That is the one nearest −1.
    </p>
    <div class="manual-note">
      <p>
        The table's gain margin is plain <strong>−20·log₁₀|Re|</strong> of each curve as drawn. So it depends
        on which way round the loop is. Every curve is drawn with the <strong>Invert loop sign</strong> switch
        applied, and the table moves with it. Neither can know whether that switch is right for your bench.
        With the switch wrong, the crossing you read is the one on the other side of the origin. Then the figure
        is about a different point. Check the switch against a loop you know is stable before you quote a
        margin from either place.
      </p>
    </div>

    <h2>Reading margins off it</h2>
    <ul>
      <li>
        <strong>Phase margin</strong> is measured where the curve crosses the unit circle. It is how many
        degrees of extra phase lag the loop could take there before the curve reached −1. On the plot it is
        the angle between the crossing and the negative real axis.
      </li>
      <li>
        <strong>Gain margin</strong> is measured where the curve crosses the negative real axis. It is how
        many dB the loop gain could rise before that crossing landed on −1. A curve that crosses at −0.2 has
        14 dB in hand. A curve that crosses at −2 has already gone round the point.
      </li>
      <li>
        Both figures, with the frequency of each, are in the <strong>Stability</strong> panel. When a contour
        crosses more than once, which a real one often does, the panel reports the <em>worst</em> of each.
      </li>
    </ul>
    <p>
      The panel has three more parts. A table gives <strong>Phase margin</strong> and <strong>Gain
      margin</strong>, each with a <strong>Value</strong> and an <strong>at</strong> frequency. A dash means
      there is no crossing. A grey line counts the crossings, for example "1 unity-gain and 2 critical-phase
      crossings; the worst of each is reported". The <strong>Invert loop sign (180°)</strong> switch is at the
      foot.
    </p>
    <p>
      Sometimes the curve crosses neither unity gain nor the critical phase inside the plotted window. Then the panel says so in amber. It adds that these are not margins of zero. There is simply nothing to measure a
      margin from. The toolbar then shows "No margins" in place of the two chips. A chip has a green edge when
      its value is positive and a red edge when it is negative.
    </p>
    <div class="manual-note">
      <p>
        Margins describe a <strong>loop gain</strong>. They mean stability only if the sweep measured one. The
        generator must inject in series into the feedback path, with the two inputs on either side of the
        injection. An amplifier measured from input to output gives its <em>closed-loop</em> response. That
        contour is perfectly real, and its margins are numbers about nothing.
      </p>
    </div>

    <h2>What a stable curve looks like</h2>
    <p>
      <strong>The rule: the curve must not go round −1.</strong> Follow the contour from low frequency to high.
      A stable loop passes −1 on its <em>right</em>. It crosses the negative real axis, if at all, between −1
      and the origin. Then it spirals into the origin. A contour that crosses to the left of −1 and never comes
      back has gone round it. Closed, that loop oscillates.
    </p>

    <ManualDiagram
      :chart="readFlow"
      label="Decision chart. Follow the curve from low to high frequency. If it does not pass to the right of minus 1, it goes round the point and the closed loop oscillates. If it does, check whether it also crosses to the left of minus 1 and comes back: then it is conditionally stable. If not, it is stable as measured, and you read the margins."
      caption="The reading rule in one chart."
    />

    <p>
      This is the Nyquist criterion, in the form that fits an amplifier whose loop is stable with the feedback
      disconnected. That is nearly every amplifier. The full criterion also counts the loop's own unstable
      poles.
    </p>
    <p>
      Staying outside the point is not enough. How far outside is what the margins tell you. The table lists
      the figures a designer aims for. The last two columns are approximate. They are exact only for a loop
      that behaves like two poles, but a real loop is rarely far off.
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
      For gain margin, <strong>6 dB is the usual minimum and 10 dB is comfortable</strong>. At 6 dB the loop
      gain could double before the curve reached −1. At 10 dB it could treble. Gain margin matters most where
      the loop gain is not fixed. Examples are an ageing valve, a changing load, and a transformer whose
      leakage resonance moves with the speaker on it.
    </p>
    <p>
      <strong>The red disc stands for both margins at once.</strong> Take a contour that stays outside a circle of radius 0.5 around −1. Its gain margin is at least 6 dB, and its phase margin is about 29°. This holds wherever it passes.
      Inside the disc, the feedback amplifies any disturbance at that frequency by more than 6 dB, instead of
      reducing it. A curve can clear both margin figures and still graze the disc between the two crossings.
      It then still peaks there.
    </p>
    <p>
      <strong>A curve that crosses to the left of −1 and back again is conditionally stable.</strong> It goes
      round −1 once one way and once the other. So as measured, it is stable. But <em>lowering</em> the loop
      gain shrinks the whole contour towards the origin. That walks the left-hand crossing onto −1. Such an amplifier can be fine at small signals. It can break into oscillation when it clips, because clipping is a drop in loop gain. The <strong>Stability</strong> panel reports the crossing nearest −1, which is the one
      to check. Whether a second crossing lies further out, you see on the plot.
    </p>
    <p>
      A measured curve has two limits. It covers only the swept band. So a crossing above the top of the sweep
      is not on it. A loop with gain left at the top of the band has its most likely crossing out of sight. And
      the curve is drawn for positive frequency only. The negative half is its mirror image in the real axis.
      That is why the margins never need it.
    </p>

    <h2>Controls</h2>
    <ul>
      <li>
        <strong>Radius: Linear</strong> is the textbook plot. Distances mean what they look like. The switch is in the <strong>Display</strong> panel (<strong>Alt+4</strong>). It is also in the <strong>View</strong> menu of the chart toolbar, as <strong>Nyquist radius</strong>. They are one setting. <strong>dB</strong> maps the
        magnitude onto the radius on a log scale. That keeps 60 dB of range on screen, at the price of
        distance. The picture is still a valid contour. But how close it looks to −1 no longer means anything.
        So read the margins from the panel.
      </li>
      <li>
        <strong>Floor (dB)</strong> appears under <strong>dB</strong> only. It is the level where the map
        bottoms out. It starts at −40 dB. A point below it is drawn at the floor radius, not at the origin.
      </li>
      <li>
        <strong>Invert loop sign (180°)</strong>, in the <strong>Stability</strong> panel, adds half a turn.
        Whether the summing junction's inversion sits inside the measured path depends on two things. One is where you injected. The other is which way round the probes went. The analyzer cannot see that. So it is a switch, not a guess. Check
        it against a case you know is stable.
      </li>
      <li>
        <strong>Restore removed delay</strong> puts back the bulk delay that the chirp estimator removed from
        each record. The contour is then the physical one. It is a pure rotation of 360°·f·τ. The magnitude
        never changes. The switch is in the <strong>Display</strong> panel under every view except Bode. Bode
        has its own copy beside <strong>Phase</strong>. It is offered on a chirp run only. A stepped run removes
        nothing and has no switch. <strong>When to leave it off</strong> is a question of its own. See below.
      </li>
      <li>
        <strong>Show fitted model</strong> draws the model of the <strong>Poles &amp; zeros</strong> tab over the
        measurement. It is on by default. It costs nothing to leave on while the fit is good. It is the quickest
        way to see that the fit is not good.
      </li>
      <li>
        <strong>Frequency range (Hz)</strong> is in the <strong>Range</strong> item (<strong>Alt+3</strong>). It
        sets the band the contour is drawn from. It matters more here than on a Bode plot. Out-of-band bins
        measured nothing, so they are noise in magnitude and in phase. Unfiltered, they draw as spaghetti
        across the whole plane and put phantom crossings into the margins.
      </li>
      <li>
        The plot also drops two kinds of point. Bins with coherence below 0.5 go. So does anything more than
        <strong>120 dB below the trace's own peak</strong>. At that level the analyzer stops measuring phase at
        all. Such a column holds a magnitude and a placeholder, which is not a point in this plane. So the curve
        ends where the measurement does, not at the edge of the frequency window. On a DUT with a deep stopband,
        those are not the same place.
      </li>
      <li>
        <strong>Thick lines</strong> and <strong>Show data points</strong> are in the <strong>Display</strong>
        panel and in the <strong>View</strong> menu. <strong>Autofit</strong> fits the plot to the data.
        <strong>Set axis</strong> types the frequency window.
      </li>
    </ul>

    <h2>When to restore the delay, and when not to</h2>
    <p>
      The estimator always removes <em>something</em>. So the useful question is what that something was. It
      finds the impulse's peak and turns every record back by that amount. Take a DUT with a real transport delay, such as a processor, a digital crossover or anything with a buffer. For it, that delay is the latency. On a DUT with none,
      it is the response's own group delay.
    </p>
    <p>
      The rule that follows sounds backwards and is not:
      <strong>restore the delay when there was no real delay to remove. Leave it removed when there was
      one.</strong>
    </p>
    <p><strong>Leave it off</strong> — the default — for these cases:</p>
    <ul>
      <li>
        <strong>A DUT with real latency.</strong> The simulator's
        <button type="button" class="manual-link" @click="showPage('sim-dsp-processor')">DSP processor</button>
        has 12 ms. That is 4320° per kilohertz, and 240 whole turns by 20 kHz. Restored, the contour becomes a
        240-turn spiral. The Nichols phase axis runs to −86 400°. Past two dozen turns its −180° markers are
        dropped, not drawn as a band. Nothing about the DUT is visible any more.
      </li>
      <li>
        <strong>Fitting poles and zeros of such a DUT.</strong> A pure delay, <em>e</em><sup>−sT</sup>, is not a
        rational function of s. So the fitter spends roots on imitating it, and the table fills with
        right-half-plane junk. With the delay removed, what is left <em>is</em> the rational part. That is what
        you want fitted.
      </li>
      <li>
        <strong>Comparing against overlays.</strong> A stored trace carries no latency and no sample rate. So
        overlays are always drawn uncorrected. If you restore the delay on the live curve only, the two are in
        different conventions. Curves that should lie on top of each other do not.
      </li>
      <li>
        <strong>Just looking at what the DUT does.</strong> The contour with the delay removed is the
        excess-phase picture. It is the readable one.
      </li>
    </ul>
    <p><strong>Tick it</strong> when the phase itself is the answer:</p>
    <ul>
      <li>
        <strong>Margins on a loop whose delay is really inside it.</strong> Delay eats phase margin. So a
        margin measured with the delay removed is optimistic. The Stability panel reads the corrected curve, so
        its numbers move with this switch.
      </li>
      <li>
        <strong>Fitting an analogue DUT that has no latency.</strong> There the estimator removed the DUT's own
        group delay and left a phase <em>lead</em> behind. A lead is no more rational than a delay. See
        <button type="button" class="manual-link" @click="showPage('view-pole-zero')">the pole–zero map</button>
        for the measured difference on a fifth-order Butterworth.
      </li>
    </ul>

    <h2>Zoom and readout</h2>
    <p>
      Drag a box on the plot to zoom both axes. The toolbar has a <strong>Back</strong> button and a
      <strong>Reset zoom</strong> button. <strong>Reset zoom</strong> returns to the window the plot opens on.
      That window is fitted to the data. A 26 dB amplifier sits 20 units out. A fixed window of ±2 would show
      an empty pair of axes.
    </p>
    <p>
      Hover over a trace to pick the frequency of the nearest point. The readout then gives figures for
      <em>every</em> curve at that one frequency. It has one row each for the measurement, each history item and
      the fitted model. Each row shows <strong>dB</strong>, <strong>phase</strong> (folded into ±180°),
      <strong>Re</strong> and <strong>Im</strong>. A ring marks where each curve sits at that frequency.
    </p>
    <p>
      Use it to answer "what frequency is <em>that</em> part of the loop?" and to compare one point across
      runs. A curve whose sweep does not reach the frequency has no row. It does not show its last point.
      <strong>Click</strong> to pin the readout there, so the pointer can move away. Click again, or press the
      pin, to let go.
    </p>
    <p>
      <strong>Cursor readout</strong> in the <strong>View</strong> menu picks where the readout is shown. It has
      two forms. The Bode view uses the same two, and one setting serves both.
    </p>
    <ul>
      <li><strong>Floating</strong> — a card beside the point, over the plot. It flips to the other side near an edge. Nothing on the page moves.</li>
      <li><strong>Docked</strong> — at the top of the side column, above the Crossings table. The column is always the same width, filled or not. So the plot never resizes as the pointer enters it.</li>
    </ul>
    <p>
      The side column folds away with the chevron in its header. That gives its width to the plot. The strip it
      leaves brings it back. Both choices are kept for this browser. They are not stored with the measurement.
      They are about how you like to read a chart, not about what was measured.
    </p>

    <h2>Examples from the simulator</h2>
    <p>
      These examples use the simulator, so you can repeat every one of them. They show the contour of a stable loop and of an unstable one. They also show what a real delay does, and what an unreal one does. The low-level
      figures change in the third digit from run to run, because the simulator draws new noise each time.
    </p>

    <h3>How to set up the bench</h3>
    <p>
      None of the simulator's DUTs has a gain above 1, and a loop needs gain to show a margin. So the examples
      tell the app that an attenuator sits in front of the left input. The app then multiplies the left input
      by 10 to undo it. A unity DUT reads as a stage with <strong>+20 dB</strong> of gain. This is the
      <strong>external input gain</strong> of the status bar. The app believes whatever the bench declares.
    </p>
    <ol>
      <li>
        In the status bar, set <strong>DUT</strong> to the model of the example. In the status bar, press the
        pencil on the <strong>Ext. gain</strong> badge. Type <strong>−20</strong> in <strong>Left</strong>. Leave
        <strong>Right</strong> at 0 and the unit at dB.
      </li>
      <li>
        Open a <strong>Frequency response</strong> measurement. Open <strong>Generator</strong>
        (<strong>Alt+1</strong>). Set <strong>Set generator by</strong> to <strong>Input voltage</strong> and
        <strong>Amplitude</strong> to <strong>−20</strong> dBV. Set <strong>Span (Hz)</strong> to
        <strong>24000</strong> and <strong>Averages</strong> to <strong>4</strong>. Keep the other settings at
        their defaults. <strong>Right channel is reference</strong> is on.
      </li>
      <li>Press <strong>Single</strong>. The run takes about 6.5 seconds.</li>
      <li>
        Press <strong>Nyquist</strong>. Open <strong>Display</strong> (<strong>Alt+4</strong>) and tick
        <strong>Restore removed delay</strong>, unless the example says otherwise. Press <strong>Autofit</strong>.
      </li>
    </ol>
    <ManualShot
      shot="ui-ext-gain-popover"
      :width="1030"
      :height="340"
      alt="The External gain popover. Probe chips 1:1, 10:1 and 100:1, and boxes for Left and Right in dB."
      caption="The External gain popover. For the examples, Left is −20 dB and Right is 0 dB."
    />
    <ManualShot
      shot="nyquist-generator"
      :width="1321"
      :height="845"
      alt="The Measurement settings panel open over the chart. Set generator by Input voltage, amplitude −20 dBV, sweep (chirp), span 24000, resolution 1.46, smoothing 1/24, averages 4, Right channel is reference on."
      caption="The Generator settings of the examples. The foot of the panel reads: Analysis 48 kHz, 32768 pts, 1.46 Hz/bin."
    />

    <h3>A stable loop with a small margin: the second-order low-pass</h3>
    <ManualShot
      shot="nyquist-second-order"
      :width="1246"
      :height="834"
      alt="Nyquist plot of a curve that starts at 10 on the real axis, swings down and round the origin, and ends at the origin. PM 26.5 degrees at 6.01 kHz."
      caption="DUT: Second order LP (2 kHz), Ext. gain Left −20 dB, Restore removed delay on."
    />
    <p>
      The chips read <strong>PM 26.5°</strong> at 6.01 kHz and <strong>GM 52 dB</strong> at 22 kHz. The
      status line reports <strong>DUT delay 4.4 samples</strong>.
    </p>
    <ul>
      <li>
        <strong>The start.</strong> The curve leaves the real axis at 10, which is the gain of +20 dB. The
        label <strong>10 Hz</strong> marks the start.
      </li>
      <li>
        <strong>The turn.</strong> Phase lag grows, so the curve swings clockwise below the axis. It never goes
        round −1. It passes the unit circle at 6.01 kHz. The orange ring marks that point. Its phase is
        −153.5°. That leaves 26.5° before −180°.
      </li>
      <li>
        <strong>The verdict.</strong> The loop is stable, with less than the 45° that is the usual minimum. The
        table above says to expect about 5.7 dB of peaking and 41 %
        of overshoot at 30°. At 26.5° it is a little worse.
      </li>
      <li>
        <strong>The gain margin is not a real figure here.</strong> A second-order low-pass never reaches
        −180°. The sampled filter only gets there at 22 kHz, close to half the sample rate. There the gain is
        already 52 dB down. The <strong>Crossings</strong> table shows <strong>−0.00</strong> for
        <strong>−180° at Re</strong>. Read the phase margin, and ignore this gain margin.
      </li>
    </ul>
    <p>
      The same measurement follows the formula in the Advanced section. For gain <ManualMath tex="K=10" /> the
      unity-gain crossing is at <ManualMath tex="x_c=(K^2-1)^{1/4}=3.16" /> times the filter's corner. The
      corner of this sampled filter is near 1.9 kHz, so the crossing is near 6 kHz. The phase margin is
      <ManualMath tex="\arctan\!\big(\sqrt2\,x_c/(x_c^2-1)\big)=26.5^\circ" />. That matches the measurement.
    </p>

    <h3>Read the numbers in the Stability panel</h3>
    <ManualShot
      shot="nyquist-stability-panel"
      :width="1321"
      :height="845"
      alt="The Stability panel open over the Nyquist plot. Phase margin 26.5 degrees at 6.01 kHz, gain margin 51.65 dB at 22.2 kHz. The Invert loop sign switch is off."
      caption="Press Stability (Alt+2). The panel gives the Value and the frequency (at) of each margin."
    />
    <p>
      The panel repeats the two chips with their frequencies. Here it reads <strong>Phase margin 26.5°</strong> at 6.01 kHz. It reads <strong>Gain margin 51.65 dB</strong> at 22.2 kHz (52.08 dB on another run). The <strong>Invert loop sign (180°)</strong> switch is off, and the warning
      text under it is the one quoted above.
    </p>

    <h3>The same data with the delay left removed</h3>
    <ManualShot
      shot="nyquist-delay-removed"
      :width="1246"
      :height="834"
      alt="Nyquist plot of the same measurement. The curve now swings up above the real axis and turns back on itself near the origin. PM −137.1 degrees, GM 12.09 dB at 10.6 kHz."
      caption="The same run with Restore removed delay turned off."
    />
    <p>
      Nothing was measured again. I only turned <strong>Restore removed delay</strong> off. The estimator had removed 4.4 samples. That is the DUT's own group delay, the time the filter holds a signal back. With it
      removed, the phase at 6.01 kHz is +43.0° instead of −153.5°. The chips now read
      <strong>PM −137.1°</strong> and <strong>GM 12.09 dB</strong> at 10.6 kHz. They are wrong for this loop.
      The DUT has no real delay, so the delay-restored curve is the physical one.
    </p>

    <h3>Read one point: the pinned readout</h3>
    <ManualShot
      shot="nyquist-pinned-readout"
      :width="1246"
      :height="834"
      alt="The Nyquist plot of the second-order example with a floating readout card pinned at 997.6 Hz. The card shows 19.74 dB, −43.0 degrees, Re 7.10 and Im −6.62 for the measurement and for the fitted model."
      caption="Click a trace to pin the readout. The card shows both curves at 997.6 Hz."
    />
    <p>
      I clicked the contour next to the <strong>1 kHz</strong> dot. The floating card shows
      <strong>997.6 Hz</strong>. The measured curve has <strong>19.74 dB</strong> and <strong>−43.0°</strong>. That
      is <strong>Re 7.10</strong> and <strong>Im −6.62</strong>. The fitted model gives the same figures to two
      decimals, so the fit is good. Click again to let go. The two figures follow from the gain and the phase:
      <ManualMath tex="10^{19.74/20}\cos(-43.0^\circ)=7.10" />.
    </p>

    <h3>An open-ended case: the first-order low-pass</h3>
    <ManualShot
      shot="nyquist-first-order"
      :width="1246"
      :height="834"
      alt="Nyquist plot of a half circle below the real axis, from 10 on the real axis to the origin. PM 95.8 degrees at 14.0 kHz and no gain margin."
      caption="DUT: First order LP (2 kHz). The same setup as before."
    />
    <p>
      The contour is a <strong>half circle</strong> with a diameter of 10, which is the gain. It reaches Re = 5
      and Im = −5 at its widest. It is the cleanest first read of a Nyquist plot. The phase never passes −90°.
      So the chips read <strong>PM 95.8°</strong> at 14.0 kHz and <strong>GM —</strong>. A dash means that
      the curve never crosses −180°. A first-order loop cannot go unstable on its own.
    </p>

    <h3>A loop that oscillates: the fifth-order Butterworth</h3>
    <ManualShot
      shot="nyquist-unstable"
      :width="1246"
      :height="834"
      alt="Nyquist plot of a large spiral. The curve starts at 10 on the real axis, runs clockwise through the lower half plane, crosses the negative real axis near −9, and spirals in through the upper half plane to the origin. Both margin chips are red."
      caption="DUT: Butterworth LP (2 kHz), Ext. gain Left −20 dB, Restore removed delay on."
    />
    <p>
      Both chips are red: <strong>PM −145.2°</strong> at 3.14 kHz and <strong>GM −19.25 dB</strong> at
      1.70 kHz.
    </p>
    <ul>
      <li>
        <strong>The curve goes round −1.</strong> It crosses the negative real axis at <strong>−9.17</strong>,
        far to the left of −1. The <strong>Crossings</strong> table shows that figure, and a red gain margin of
        <strong>−19.2 dB</strong>.
      </li>
      <li>
        <strong>What it means.</strong> Closed, this loop oscillates. Five poles turn the phase by 325° before the
        gain falls to 1. With 20 dB of gain, that is too much lag.
      </li>
      <li>
        <strong>How to fix it.</strong> Take gain away. Each 6 dB that you remove halves the contour. With
        20 dB less, the curve would stay inside the unit circle. It could not reach −1.
      </li>
    </ul>

    <h3>The Invert loop sign switch</h3>
    <ManualShot
      shot="nyquist-invert-sign"
      :width="1246"
      :height="834"
      alt="The Butterworth contour turned half a turn: it now starts at −10 on the real axis, passes above the origin and ends at the origin. PM 34.8 degrees at 3.14 kHz, GM 12.73 dB at 4.17 kHz."
      caption="The same Butterworth data with Invert loop sign (180°) ticked in the Stability panel."
    />
    <p>
      Nothing was measured again. I ticked <strong>Invert loop sign (180°)</strong> in the Stability panel. The
      whole curve turned half a turn, and it now starts at −10. The numbers change from <strong>PM −145.2° / GM −19.25 dB</strong> to <strong>PM 34.8° / GM 12.73 dB</strong>. The −180° crossing moves to Re −0.23. One switch turns a bad verdict into a good one. That is why you must set it
      from a loop you know is stable, and not from the picture.
    </p>

    <h3>The dB radius</h3>
    <ManualShot
      shot="nyquist-db-radius-panel"
      :width="1321"
      :height="845"
      alt="The Display item open over the Nyquist plot. Projection Nyquist, Radius dB, Floor (dB) −40, Show fitted model and Restore removed delay on."
      caption="Display (Alt+4). Radius is set to dB. The Floor (dB) box appears and starts at −40."
    />
    <ManualShot
      shot="nyquist-db-radius"
      :width="1246"
      :height="834"
      alt="The Butterworth contour with the dB radius. The unit circle is a dashed blue circle with the red cross for minus 1 on it. The contour starts outside it at a radius of 1.5, loops round it and ends at the origin. Many dashed rings are labelled in dB."
      caption="The same Butterworth data with Radius set to dB."
    />
    <p>
      Nothing was measured again. I opened <strong>Display</strong> (<strong>Alt+4</strong>) and pressed
      <strong>dB</strong> under <strong>Radius</strong>. The chips and the table do not change:
      <strong>PM −145.2°</strong>, <strong>GM −19.25 dB</strong>, <strong>−9.17</strong> at −180°.
    </p>
    <ul>
      <li>
        <strong>The unit circle stays the unit circle.</strong> 0 dB always has radius 1. So the red × for −1
        sits on it. The red disc around −1 is gone, because the radius no longer is a distance.
      </li>
      <li>
        <strong>The gain is spread out.</strong> The start of the curve, at +20 dB, has radius
        <ManualMath tex="(20+40)/40=1.5" />. The gain ring labels run from −34 dB near the origin to +66 dB at the
        edge. A 60 dB range fits on the plot.
      </li>
      <li>
        <strong>The shape is kept.</strong> The curve still goes round −1 once. It still crosses the negative real axis far outside the unit circle. The gain there is +19.2 dB, so the radius is (19.2 + 40) / 40, about 1.5.
      </li>
    </ul>

    <h3>A real delay: the 12 ms DSP processor</h3>
    <p>
      Set <strong>DUT</strong> to <strong>DSP processor (12 ms)</strong> and <strong>Ext. gain</strong> back to
      0 dB. This DUT has a unity gain and a real 12 ms of delay. The status line reports
      <strong>DUT delay 576.8 samples</strong>. That is 12.0 ms at 48 kHz.
    </p>
    <ManualShot
      shot="nyquist-dsp-delay-removed"
      :width="1246"
      :height="834"
      alt="Nyquist plot of a clean arc that starts at 1 on the real axis, follows the unit circle round below the origin and curls into the origin."
      caption="DSP processor, Restore removed delay off: the readable contour."
    />
    <p>
      With the delay left removed, the contour is clean. It starts at 1 and stays close to the unit circle
      up to the 10 kHz dot. The DSP's own roll-off then pulls it in towards the origin. You see the filter, not the delay.
    </p>
    <ManualShot
      shot="nyquist-delay-restored"
      :width="1246"
      :height="834"
      alt="Nyquist plot filled by a solid black disc of radius 1 around the origin. The chips read PM −118.6 degrees at 69.08 Hz and GM 0.00 dB at 41.63 Hz."
      caption="The same run with Restore removed delay ticked. The curve winds round the origin more than 270 times."
    />
    <p>
      With the delay restored, the curve winds round the origin more than 270 times and fills a solid disc. The
      chips read <strong>PM −118.6°</strong> and <strong>GM 0.00 dB</strong>. They mean nothing. Nothing about the DUT is visible. This
      is the case for leaving the delay removed.
    </p>

    <h3>An oscillating DUT is not a loop</h3>
    <ManualShot
      shot="nyquist-oscillating"
      :width="1246"
      :height="834"
      alt="Nyquist plot with a coarse polygon of straight lines reaching beyond 40 on both axes. The chips read PM −180.0 degrees at 5.08 Hz."
      caption="DUT: Oscillating, Ext. gain 0 dB, Restore removed delay off."
    />
    <p>
      The simulator's <strong>Oscillating</strong> DUT makes a tone of its own. Its output is not a response to
      the stimulus, so the coherence of the measurement collapses. The curve is a few points joined by straight
      lines. They reach out beyond ±40. The chips read <strong>PM −180.0°</strong> at 5.08 Hz. That is nothing
      but an artefact. When you see such a plot, check the DUT before you read a margin.
    </p>

    <h3>The View menu</h3>
    <ManualShot
      shot="nyquist-view-menu"
      :width="1321"
      :height="845"
      alt="The View menu open over the Nyquist plot. It lists Nyquist radius Linear or dB, Cursor readout Floating or Docked, and switches for Show fitted model, Hide roots out of band, Thick lines, Show data points and Autofit when measurement done."
      caption="The View menu of the chart toolbar, under Nyquist."
    />
    <p>
      The menu holds two pairs of choices: <strong>Nyquist radius</strong> (Linear or dB) and <strong>Cursor readout</strong> (Floating or Docked). It also holds four switches: <strong>Show fitted model</strong>, <strong>Thick lines</strong>, <strong>Show data points</strong> and <strong>Autofit when measurement done</strong>.
      <strong>Hide roots out of band</strong> changes only the pole–zero views.
    </p>


    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to read the plot. Formulas
      that the app computes are marked as such. Formulas that are textbook theory, which the app does not
      compute, are marked too.
    </p>

    <h3>1. What is measured</h3>
    <p>
      With <strong>Right channel is reference</strong> ticked, the gain trace is the left input relative to
      the right input. Let <ManualMath tex="X" /> be the spectrum of the right input (the reference) and
      <ManualMath tex="Y" /> the spectrum of the left input. For a chirp the estimator is H1, averaged over the
      records, with a small regulariser <ManualMath tex="\lambda" /> that keeps the band edges finite:
    </p>
    <ManualMath display tex="G(f)=\frac{S_{xy}(f)}{S_{xx}(f)+\lambda},\qquad S_{xy}=\overline{Y\,X^{*}},\quad S_{xx}=\overline{|X|^{2}},\quad \lambda=10^{-4}\,\max_f S_{xx}" />
    <p>
      The bar means the average over the records. The coherence tells how well the records agree:
    </p>
    <ManualMath display tex="\gamma^{2}(f)=\frac{|S_{xy}|^{2}}{S_{xx}\,S_{yy}}" />
    <p>
      A single record always gives <ManualMath tex="\gamma^2=1" />, so coherence is informative from two
      averages on. A stepped sine run measures one tone at a time. It takes the complex ratio
      <ManualMath tex="Y/X" /> at the tone's bin, and its coherence is a constant 1. Both channels come from
      the same capture. So the arbitrary start of a chirp record is common to both and cancels in the ratio.
    </p>
    <p>
      The chirp estimator also removes a bulk delay <ManualMath tex="\tau" /> from every record before it
      averages. It finds that delay from the impulse's peak. The phase in the trace is therefore the phase
      with that delay taken out.
    </p>

    <h3>2. From trace to points</h3>
    <p>
      The trace is stored as display columns. Each column holds a minimum and a maximum magnitude, and the
      phase of its centre bin. The app uses the <em>middle</em> of the column, not its maximum. A maximum paired
      with a centre-bin phase would inflate <ManualMath tex="|G|" /> exactly where the trace ripples, which is
      near unity gain.
    </p>
    <ManualMath display tex="m_k=\tfrac12\left(m_k^{\max}+m_k^{\min}\right)\ \text{dB}" />
    <p>
      The phase of point <ManualMath tex="k" /> at frequency <ManualMath tex="f_k" /> is
    </p>
    <ManualMath display tex="\varphi_k=\varphi_k^{\text{trace}}-360^\circ\,f_k\,\tau\cdot[\text{restore}]+180^\circ\cdot[\text{invert}],\qquad \tau=\frac{\text{removed latency in samples}}{f_s}" />
    <p>
      <ManualMath tex="[\text{restore}]" /> is 1 when <strong>Restore removed delay</strong> is ticked and the
      run has a latency, else 0. <ManualMath tex="[\text{invert}]" /> is 1 when <strong>Invert loop
      sign (180°)</strong> is ticked. History curves always use <ManualMath tex="\tau=0" />, because a stored
      trace has no latency. The point on the plane is
    </p>
    <ManualMath display tex="G_k=10^{m_k/20}\,e^{j\varphi_k},\qquad \operatorname{Re}G_k=|G_k|\cos\varphi_k,\quad \operatorname{Im}G_k=|G_k|\sin\varphi_k" />
    <p>A point is kept only if all three of these hold:</p>
    <ul>
      <li>Its frequency lies in the plotted window, <ManualMath tex="f_{\text{from}}\le f_k\le f_{\text{to}}" />.</li>
      <li>Its coherence is at least 0.5, where the trace has a coherence value at all.</li>
      <li>
        Its level is at least <ManualMath tex="\max\!\left(-300\ \text{dB},\ m_{\text{peak}}-120\ \text{dB}\right)" />.
        The peak <ManualMath tex="m_{\text{peak}}" /> is taken over the whole trace, not over the window,
        because the server's own phase floor is relative to the whole trace.
      </li>
    </ul>

    <h3>3. The radius</h3>
    <p>Under <strong>Linear</strong> the radius is the magnitude. Under <strong>dB</strong> it is a linear map of the level, with the floor <ManualMath tex="F" /> (default −40 dB) at the origin:</p>
    <ManualMath display tex="r_{\text{lin}}=|G|=10^{m/20},\qquad r_{\text{dB}}=\frac{m-F}{-F},\qquad r_{\text{dB}}\ge 0.02" />
    <p>
      Under the dB map 0 dB gives <ManualMath tex="r=1" />. So the unit circle stays the unit circle. The map
      rises with level, so crossings and encirclements survive. The distance to −1 does not. The radius is
      clamped at 0.02 and never at 0, because collapsing everything below the floor onto the origin could change
      how many times the contour winds round −1. A point at the clamp is a lower bound on its true distance.
    </p>
    <p>
      The window is a square about the origin. Its half-width fits the data and is never below 2 under
      <strong>Linear</strong>. When the data reach further, the app adds 5 % of air.
    </p>

    <h3>4. The Nyquist criterion (textbook)</h3>
    <p>
      The closed loop has the transfer function <ManualMath tex="T=G/(1+G)" /> and the sensitivity
      <ManualMath tex="S=1/(1+G)" />. The poles of <ManualMath tex="T" /> are the zeros of
      <ManualMath tex="1+G" />. The argument principle then gives
    </p>
    <ManualMath display tex="Z=N+P" />
    <p>
      <ManualMath tex="Z" /> is the number of closed-loop poles in the right half-plane. <ManualMath tex="N" />
      is the number of clockwise encirclements of −1 by <ManualMath tex="G(j\omega)" /> for
      <ManualMath tex="\omega" /> from <ManualMath tex="-\infty" /> to <ManualMath tex="+\infty" />.
      <ManualMath tex="P" /> is the number of right-half-plane poles of the open loop. For <ManualMath tex="P=0" />
      the loop is stable exactly when <ManualMath tex="N=0" />. The negative half of the contour is the mirror
      image of the positive half, because
    </p>
    <ManualMath display tex="G(-j\omega)=\overline{G(j\omega)}" />
    <p>
      The app draws positive frequencies only, over the band that was measured. It does not close the contour at
      infinity, and it does not count encirclements. It reads the two margins instead.
    </p>

    <h3>5. The margins the app computes</h3>
    <p>
      The app walks the points in order of frequency. A <strong>unity-gain crossing</strong> lies between two
      neighbouring points <ManualMath tex="a" /> and <ManualMath tex="b" /> whose levels <ManualMath tex="m_a" />
      and <ManualMath tex="m_b" /> are on opposite sides of 0 dB. The crossing sits a fraction
      <ManualMath tex="t" /> of the way along. The frequency is interpolated in log f. The level and the phase
      are interpolated linearly.
    </p>
    <ManualMath display tex="t=\frac{0-m_a}{m_b-m_a},\qquad f_c=10^{\,\log_{10}f_a+t\,(\log_{10}f_b-\log_{10}f_a)},\qquad \varphi_c=\varphi_a+t\,(\varphi_b-\varphi_a)" />
    <p>
      A <strong>critical-phase crossing</strong> is a place where <ManualMath tex="\varphi\equiv180^\circ \pmod{360^\circ}" />.
      The app tests the turn count <ManualMath tex="(\varphi+180^\circ)/360^\circ" /> for passing a whole
      number. It does not test <ManualMath tex="\varphi" /> for passing −180°, which a DUT that has already
      made a turn never does. Then, with <ManualMath tex="\operatorname{wrap}" /> folding an angle into
      <ManualMath tex="(-180^\circ,180^\circ]" />:
    </p>
    <ManualMath display tex="\mathrm{PM}=\operatorname{wrap}\!\left(\varphi_c+180^\circ\right)\ \text{at}\ |G|=1,\qquad \mathrm{GM}=-20\log_{10}|G(f_c)|\ \text{at}\ \varphi\equiv180^\circ" />
    <p>
      The wrap is needed. The phase unwrapper starts at bin 0 and runs through junk below the analysed band.
      So the in-band phase carries an arbitrary whole number of turns. A Nyquist contour does not care, since
      <ManualMath tex="e^{j360^\circ k}=1" />. But the phase margin would be a whole number of turns wrong.
    </p>
    <p>
      The app reports the <em>worst</em> of each: the smallest <ManualMath tex="\mathrm{PM}" /> over all
      unity-gain crossings and the smallest <ManualMath tex="\mathrm{GM}" /> over all critical-phase crossings.
      A first-crossing rule would report a comfortable margin for a loop whose real margin is somewhere else.
      At a critical-phase crossing <ManualMath tex="G=-|G|" /> is real. So the Crossings table can read the gain
      margin from the real part:
    </p>
    <ManualMath display tex="\mathrm{GM}=-20\log_{10}|\operatorname{Re}G|,\qquad |\operatorname{Re}G|=10^{-\mathrm{GM}/20}" />
    <p>
      A gain margin of 14 dB is a crossing at −0.2. The margin is positive when the crossing lies between −1 and
      the origin, and negative when it lies beyond −1.
    </p>

    <h3>6. The distance to −1 and the red disc</h3>
    <p>
      The sensitivity is <ManualMath tex="S=1/(1+G)" />. So <ManualMath tex="|1+G|" /> is the reciprocal of how
      much the loop amplifies a disturbance. Inside the red disc <ManualMath tex="|1+G|\lt0.5" />, which means
      <ManualMath tex="|S|\gt2" />, i.e. more than 6.02 dB of amplification. The radius <ManualMath tex="d=0.5" />
      is this display's own choice. It is not a standard, and it has no setting. Take a curve that keeps at
      least <ManualMath tex="d" /> away from −1. On the real axis it crosses at <ManualMath tex="-x" />, so
      <ManualMath tex="1-x\ge d" />. On the unit circle <ManualMath tex="G=e^{j(\mathrm{PM}-180^\circ)}" />, so
      <ManualMath tex="|1+G|=2\sin(\mathrm{PM}/2)" />. Then
    </p>
    <ManualMath display tex="\mathrm{GM}\ge20\log_{10}\frac{1}{1-d}=6.02\ \text{dB},\qquad \mathrm{PM}\ge2\arcsin\frac d2=28.96^\circ\qquad(d=0.5)" />

    <h3>7. Margin, peaking and overshoot (textbook)</h3>
    <p>
      The table of margins is not computed by the app. Its last two columns are the relations of a loop with
      two poles and damping ratio <ManualMath tex="\zeta" />:
    </p>
    <ManualMath display tex="\mathrm{PM}=\arctan\frac{2\zeta}{\sqrt{\sqrt{1+4\zeta^{4}}-2\zeta^{2}}},\qquad M_p=\frac{1}{2\zeta\sqrt{1-\zeta^{2}}},\qquad \text{overshoot}=e^{-\pi\zeta/\sqrt{1-\zeta^{2}}}" />
    <p>
      For <ManualMath tex="\mathrm{PM}=60^\circ,45^\circ,30^\circ" /> the damping ratio is about
      <ManualMath tex="\zeta=0.61,\,0.42,\,0.27" />. That gives <ManualMath tex="M_p=0.3,\,2.4,\,5.7" /> dB and
      overshoots of 9 %, 23 % and 41 %, the figures in the table. A real loop is rarely far from this.
    </p>

    <h3>8. Conditional stability</h3>
    <p>
      Changing the loop gain by a factor <ManualMath tex="k" /> scales the whole contour about the origin. It
      does not turn it. A crossing of the negative real axis at <ManualMath tex="-x" /> moves to
      <ManualMath tex="-kx" />. It lands on −1 when <ManualMath tex="k=1/x" />. A crossing to the left of −1
      has <ManualMath tex="x\gt1" />. So a gain <em>drop</em> to <ManualMath tex="k=1/x\lt1" /> puts it on −1.
      That is why clipping, which lowers the loop gain, can start an oscillation.
    </p>

    <h3>9. What a delay does to the contour</h3>
    <p>
      A pure delay <ManualMath tex="\tau" /> multiplies <ManualMath tex="G" /> by
      <ManualMath tex="e^{-j2\pi f\tau}" />. The magnitude does not change. The phase changes by
    </p>
    <ManualMath display tex="\Delta\varphi=-360^\circ\,f\,\tau" />
    <p>
      Every point is rotated by an angle that grows in proportion to its frequency. A delay of 12 ms is
      <ManualMath tex="360\times1000\times0.012=4320^\circ" /> per kilohertz. At 20 kHz that is
      <ManualMath tex="f\tau=240" /> whole turns. The curve becomes a spiral with 240 turns. The estimator's
      removal of a bulk delay rotates every point the opposite way, by that same angle.
      <strong>Restore removed delay</strong> undoes that rotation. It is the term
      <ManualMath tex="-360^\circ f_k\tau" /> in section 2. A pure
      delay is not a rational function of <ManualMath tex="s" />. That is why a pole–zero fit wants the delay
      removed when it is real, and restored when it was only the DUT's own group delay.
    </p>
  </div>
</template>
