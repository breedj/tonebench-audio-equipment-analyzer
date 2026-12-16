<script setup lang="ts">
import { computed } from 'vue'
import ManualChart, { type ManualMarker, type ManualSeries } from '../../components/ManualChart.vue'
import ManualDiagram from '../../components/ManualDiagram.vue'
import ManualMath from '../../components/ManualMath.vue'
import ManualShot from '../../components/ManualShot.vue'
import SettingsTable from '../../components/SettingsTable.vue'
import { BUTTERWORTH, FILTER_CORNER_HZ } from '../../sim/filters'
import { useManual } from '../../useManual'
import { evaluateField, marchingSquares } from '../../../response/surfaceField'
import type { RationalModel } from '../../../response/rationalFit'

const { showPage } = useManual()

/**
 * The simulator's fifth-order Butterworth as a rational model, built from the same prototype table
 * the DUT itself is built from — so the picture below is the filter, not an impression of one.
 *
 * The prototype is normalised to 1 rad/s, so with `omegaScale = 2π·FILTER_CORNER_HZ` the
 * coefficients are exactly the normalised polynomial's: a pole pair (σ, ω) contributes
 * s² − 2σs + (σ² + ω²), and the real pole contributes s + p.
 */
const model = computed<RationalModel>(() => {
  // Multiply the second-order sections out, lowest power first.
  let den = [1]
  const multiply = (by: number[]) => {
    const out = new Array(den.length + by.length - 1).fill(0)
    for (let i = 0; i < den.length; i++) for (let j = 0; j < by.length; j++) out[i + j] += den[i]! * by[j]!
    den = out
  }
  for (const [sigma, omega] of BUTTERWORTH.polePairs) multiply([sigma * sigma + omega * omega, -2 * sigma, 1])
  multiply([BUTTERWORTH.realPole, 1])
  // Unity at DC, which is how the sections are realised in the DUT.
  const scale = den[0]!
  return { num: [1], den: den.map((c) => c / scale), omegaScale: 2 * Math.PI * FILTER_CORNER_HZ }
})

/** The plane the figure covers, in hertz: a little over twice the corner, so the roots sit well inside. */
const EXTENT_HZ = 5000
const GRID = 132

/**
 * Iso-dB contours of |H(s)|, computed here exactly as the chart computes them — `evaluateField` and
 * `marchingSquares` are the app's own, so the figure cannot drift from what the screen draws.
 */
const contours = computed<ManualSeries[]>(() => {
  const viewport = { xMin: -EXTENT_HZ, xMax: EXTENT_HZ, yMin: -EXTENT_HZ, yMax: EXTENT_HZ }
  const field = evaluateField(model.value, { scale: 'Linear', refHz: 1 }, viewport, GRID, GRID)

  const toHz = (col: number, row: number) =>
    [
      viewport.xMin + ((col + 0.5) / GRID) * (viewport.xMax - viewport.xMin),
      viewport.yMax - ((row + 0.5) / GRID) * (viewport.yMax - viewport.yMin),
    ] as const

  const series: ManualSeries[] = []
  for (const [levelDb, color] of [
    [12, 'right'],
    [0, 'left'],
    [-12, 'grey'],
    [-24, 'grey'],
  ] as const) {
    const flat = marchingSquares(field, levelDb, 1)
    const points: (readonly [number, number])[] = []
    for (let i = 0; i < flat.length; i += 4) {
      points.push(toHz(flat[i]!, flat[i + 1]!), toHz(flat[i + 2]!, flat[i + 3]!))
    }
    if (points.length > 0) series.push({ name: `${levelDb > 0 ? '+' : ''}${levelDb} dB`, points, color, kind: 'segments' })
  }

  series.push({
    name: 'Poles',
    points: [
      ...BUTTERWORTH.polePairs.flatMap(([sigma, omega]) => [
        [sigma * FILTER_CORNER_HZ, omega * FILTER_CORNER_HZ] as const,
        [sigma * FILTER_CORNER_HZ, -omega * FILTER_CORNER_HZ] as const,
      ]),
      [-BUTTERWORTH.realPole * FILTER_CORNER_HZ, 0] as const,
    ],
    color: 'phase',
    kind: 'points',
  })
  return series
})

// Equal aspect, the same argument the pole–zero page's SQUARE_HEIGHT rests on: 640 wide less
// 52 + 16 of padding leaves 572 px of plot, so a square span needs 572 px of plot height.
const SQUARE_HEIGHT = 618
const markers: ManualMarker[] = [{ x: 0, color: 'grey' }]

// From the fit to the picture.
const chain = `flowchart TD
  A["Fitted model H(s)<br/>from the Poles and zeros tab"] --> B["Evaluate |H| at every point<br/>of the s-plane"]
  B --> C["Subtract the passband level<br/>0 dB = the median across the band"]
  C --> D["Colour in fixed bands"]
  D --> E["Map, Relief or Slice"]`

// What to check before believing a surface.
const trust = `flowchart TD
  A["You see a surface"] --> B{"Is the amber line under the chart<br/>showing a warning?"}
  B -->|Yes| C["Fix that first.<br/>The surface describes the fit, not the DUT"]
  B -->|No| D{"Is the header's rms in green?"}
  D -->|No| C
  D -->|Yes| E{"On the Slice view, does the dashed ζ 0<br/>curve lie on the measured curve?"}
  E -->|No| C
  E -->|Yes| F["Believe it between the green stretch<br/>of the jω axis and nearby"]`
</script>

<template>
  <div>
    <h1>The |H(s)| surface</h1>

    <p>
      This view shows the <strong>level of the fitted model over the whole s-plane</strong>. Its toolbar
      button is <strong>|H(s)|</strong>. It is the fifth view of the
      <button type="button" class="manual-link" @click="showPage('frequency-response')">Frequency response</button>
      screen and the
      <button type="button" class="manual-link" @click="showPage('stepped-response')">Stepped sine response</button>
      screen.
    </p>
    <p>
      Every other view draws what you <em>measured</em>. This one cannot. A measurement gives the response
      only on the jω axis, one tone or one chirp bin at a time. Nothing is measured anywhere else in the
      plane. So the surface draws the <strong>fitted model</strong>. It comes from the
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">Poles &amp; zeros</button>
      tab. The model is evaluated over the whole plane instead of along one line of it.
    </p>
    <p>
      That is what the picture is for. A pole is a place where the model's level runs to infinity. A zero
      is a place where it falls to nothing. On the jω axis you see the frequency response as a ridge. Step
      off the axis, and you see the hills that give the ridge its shape.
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
            A map of complex frequency. Across is σ, how fast a signal grows or dies away. Up is jω, an
            ordinary sine frequency.
          </td>
        </tr>
        <tr><td>Pole, zero</td><td>A place where the model's level is infinite (pole) or zero (zero).</td></tr>
        <tr><td>Model, fit</td><td>A formula, H(s), fitted to your measured curve. The roots are its poles and zeros.</td></tr>
        <tr>
          <td>Passband level</td>
          <td>
            The median level of the model across the measured band. It is the 0 dB of this view. A +26 dB
            amplifier and a 0 dB filter therefore draw the same colours.
          </td>
        </tr>
        <tr><td>Damping ratio (ζ)</td><td>How quickly a root dies away. It is the root's angle from the vertical axis.</td></tr>
        <tr><td>Q</td><td>Damping turned upside down: Q = 1 / (2ζ). A high Q rings for a long time.</td></tr>
        <tr><td>Contour</td><td>A line joining points of equal level, like a height line on a walking map.</td></tr>
        <tr><td>rms</td><td>Root mean square: the typical size of the fit error, in dB.</td></tr>
        <tr><td>Extrapolation</td><td>A figure the model gives outside the measured band. The sweep never checked it.</td></tr>
      </tbody>
    </table>

    <h2>How to open the surface</h2>
    <ol>
      <li>Measure a frequency response, with a phase. Make the right channel the reference.</li>
      <li>Press <strong>|H(s)|</strong> in the chart toolbar.</li>
      <li>
        On a chirp run, open the <strong>Display</strong> item on the icon rail. Tick
        <strong>Restore removed delay</strong>. See the warning below.
      </li>
      <li>
        Choose <strong>Map</strong>, <strong>Relief</strong> or <strong>Slice</strong> with the
        <strong>Surface</strong> buttons in the chart header.
      </li>
      <li>
        Open the <strong>Poles &amp; zeros</strong> tab. Set the order there. It sets the model that this
        view draws.
      </li>
    </ol>

    <ManualDiagram
      :chart="chain"
      label="Flowchart. The fitted model from the Poles and zeros tab is evaluated at every point of the s-plane. The passband level is subtracted. The result is coloured in fixed bands and drawn as a Map, a Relief or a Slice."
      caption="From the fit to the picture."
    />

    <h2>The check that keeps it honest</h2>
    <p>
      The jω axis <strong>is</strong> the Bode magnitude. Read a point on the vertical axis, and you get the
      gain the Bode plot shows at that frequency. It is the one line of the plane where the model and the
      measurement are the same thing. If they disagree, the surface is wrong. Check that first. The
      <strong>Slice</strong> view draws exactly that line, with the measurement on it.
    </p>
    <p>
      Below is the simulator's fifth-order Butterworth low-pass, contoured from its own prototype. Five
      poles sit on a circle of radius 2 kHz in the left half-plane. That is what a Butterworth alignment
      <em>is</em>. The passband fills the region near the origin. The 0 dB contour bulges up the jω axis to
      the corner and then turns away. That turn is the roll-off.
    </p>

    <!-- x-log false is load-bearing: ManualChart defaults to a logarithmic frequency axis, which is
         right for every other figure in the manual and impossible here — half of the s-plane is at
         negative sigma, so on a log axis every point falls out of range and the figure comes out
         empty. -->
    <ManualChart
      :series="contours"
      :height="SQUARE_HEIGHT"
      :markers="markers"
      :x-log="false"
      :x-min="-EXTENT_HZ"
      :x-max="EXTENT_HZ"
      :y-min="-EXTENT_HZ"
      :y-max="EXTENT_HZ"
      x-label="σ / 2π (Hz)"
      y-label="jω / 2π (Hz)"
      caption="Contours of |H(s)| for the 2 kHz Butterworth, at +12, 0, −12 and −24 dB. The dots are its five poles."
    />

    <h2>Reading the Map</h2>
    <SettingsTable
      :headings="['What you see', 'What it means']"
      :rows="[
        ['Amber', 'The passband: within 3 dB of the median level of the model across the measured band.'],
        ['Orange to dark red, bands crowding together', 'A pole. The bands narrow because the level climbs fast towards it. The last band is everything above +24 dB.'],
        ['Teal, then blues fading to the ground', 'Attenuation, in steps down to −48 dB. Below that the plane is left nearly blank. A deep stopband is nothing there.'],
        ['A violet × or a teal ○', 'A pole or a zero that the fit placed in the measured band. They are the same markers as in the Poles & zeros tab.'],
        ['An amber root', 'A root outside the measured band.'],
        ['A red root', 'A root in the right half-plane. That half is also tinted red.'],
        ['The green stretch of the vertical axis', 'The measured band. It is the only part of the plane the sweep spoke for.'],
        ['Dashed rings', 'Constant |s|, a decade apart on a Log radius: 1 Hz, 10, 100, 1 kHz and on. They are labelled up the jω axis.'],
        ['Everything else', 'Extrapolation. The further from the green stretch, the more of it is the model talking.'],
      ]"
    />
    <p>
      The colours come from one fixed scale: bands of about 12 dB, in dB <em>relative to the passband</em>. The key
      is in its own column beside the plot. The band edges are −48, −36, −24, −12, −3, +3, +12 and +24 dB.
      The scale is fixed because the band edges <em>are</em> the contours. You can name a band without
      reading the key.
    </p>

    <h2>Map, Relief and Slice</h2>
    <p>
      The <strong>Surface</strong> buttons sit in the chart header. The Display item has the same buttons.
      Both write one setting. All three views use the colour scale above.
    </p>
    <p>
      Hover the Map for the level, σ and jω under the pointer. Hover a root for its frequency, Q and
      damping. Drag a box to zoom.
    </p>
    <ul>
      <li>
        <strong>Map.</strong> The plane seen from above. The bands are drawn smoothly at screen
        resolution. The pole–zero map's own rings, half-plane tint and markers lie over them. Use the Map
        when you want to take a number off the picture.
      </li>
      <li>
        <strong>Relief.</strong> The same bands as a lit, slanted surface. It is turned so the −jω half
        faces you.
        <ul>
          <li>A pole is a spike, clipped at +40 dB.</li>
          <li>
            The jω axis is the ridge across the front. It is black, and green over the measured band. It is
            drawn heavier on the near half.
          </li>
          <li>The roots are marked where they sit on the surface.</li>
          <li>Use the Relief to look. It cannot be zoomed.</li>
        </ul>
      </li>
      <li>
        <strong>Slice.</strong> The level along straight lines (rays) out of the origin, each at a constant
        damping ζ. The horizontal axis is log frequency, the distance along the ray. The vertical axis is dB
        relative to the passband, from −60 to +30.
        <ul>
          <li>
            <strong>ζ 0</strong> is the jω axis itself, the Bode magnitude. It is drawn dashed over the
            <strong>measured</strong> curve. A gap between them means the fit is failing.
          </li>
          <li>
            Three violet rays at ζ 0.26, 0.5 and 0.707 show what lies off the axis. A ray at a pole's own
            damping runs straight through it and spikes. The chart names the pole.
          </li>
          <li>The roots are marked along the bottom, at their frequencies.</li>
          <li>The measured band carries an amber ±3 dB passband strip. The stretches outside it are greyed.</li>
          <li>
            Each ray is a chip above the plot. Press it to turn the ray on or off. <strong>ζ + add</strong>
            takes any damping from 0 to 1. Press Enter to add it, or Esc to cancel. You can add up to four.
            An added ray has its own × to remove it.
          </li>
          <li>Which rays are shown is kept for this browser. It is not saved with the measurement.</li>
        </ul>
      </li>
    </ul>

    <h2>Linear and log radius</h2>
    <p>
      <strong>s-plane radius</strong> applies to this view and to the
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>
      alike. A root sits in the same place on both. You find it in the <strong>View</strong> menu of the
      chart toolbar and in the Display item.
    </p>
    <ul>
      <li><strong>Linear</strong> is the plane as a textbook draws it. It is the default.</li>
      <li>
        <strong>Log</strong> scales the distance from the origin logarithmically and leaves the angle
        alone. Damping still reads as an angle, and every decade of roots is visible at once.
      </li>
    </ul>
    <p>
      That matters more than it sounds. Take an amplifier with a 12 Hz coupling pole and a 46 kHz
      transformer pole. On a linear plane fitted to the higher one, the lower pole sits 0.03 % of the way
      out. That is inside the origin marker. On a log radius it lands about a tenth of the way out, where you can
      see it. Linear is the default. Switching the scale must change where a root is drawn, and nothing about
      what it is.
    </p>

    <h2>The surface is only as good as the fit</h2>
    <p>
      A surface is a far more persuasive picture than a table of numbers. So check the fit before you
      believe it.
    </p>
    <ul>
      <li>
        The header line of the chart shows <em>Fitted model · order · rms · band</em>. The rms is green
        while the fit is good and amber when it is above 0.5 dB.
      </li>
      <li>
        An amber line under the chart explains why you should not believe the picture. It appears in this
        order:
        <ol>
          <li>The model is more than 0.5 dB rms from the measurement.</li>
          <li>Every fitted root is outside the measured band, so the whole surface is extrapolation.</li>
          <li>
            Any root is in the right half-plane. The line names those roots' frequencies and says whether
            each is in band. Off the jω axis, such a root draws a growing exponential that the DUT probably
            does not have.
          </li>
          <li>The chirp's removed delay is still out. Tick Restore removed delay.</li>
        </ol>
      </li>
    </ul>

    <ManualDiagram
      :chart="trust"
      label="Flowchart. If the amber line under the chart shows a warning, or the header rms is not green, or on the Slice view the dashed zeta 0 curve does not lie on the measured curve, fix the fit first. Otherwise believe the surface near the green stretch of the jω axis."
      caption="Three checks before you believe a surface."
    />

    <div class="manual-warning">
      <p>
        <strong>On a chirp run, tick Restore removed delay before reading any of this.</strong> The chirp
        estimator removes a bulk delay from every record. On a filter that delay is the filter's own. If you
        leave it out, the fit gets a phase lead that is not a rational function of s. The fit then spends
        poles imitating it, usually by putting a pair in the right half-plane.
      </p>
    </div>
    <p>
      An earlier bench run measured this on the Butterworth above, with Poles 5 and Zeros 0:
    </p>
    <SettingsTable
      :headings="['Restore removed delay', 'What the fit reports']"
      :rows="[
        ['Off', 'Q 0.616 and 1.057, with a pair in the right half-plane. The fit error is 1.94 dB rms.'],
        ['On', 'Q 0.616 and 1.621, against the alignment’s own 0.618 and 1.618. Every root is in the left half-plane. The fit error is 0.013 dB rms.'],
      ]"
    />

    <h2>Examples from the simulator</h2>
    <p>
      Repeat these on the built-in simulator. You need no hardware. The figures can shift in the last digit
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
        24000 and <strong>Averages</strong> to 4. Leave the rest at its default.
      </li>
      <li>
        Open the <strong>Range</strong> item (<strong>Alt+3</strong>). Set the <strong>Frequency range (Hz)</strong>
        to <strong>From</strong> 100 and <strong>To</strong> 5000.
      </li>
      <li>Press <strong>Single</strong>. It takes about 8 seconds.</li>
      <li>Press <strong>P/Z</strong>.</li>
      <li>
        Open the <strong>Display</strong> item (<strong>Alt+4</strong>). Tick
        <strong>Restore removed delay</strong>.
      </li>
      <li>
        Open the <strong>Poles &amp; zeros</strong> tab. Untick <strong>Choose order automatically</strong>. Set
        <strong>Poles</strong> to 5 and <strong>Zeros</strong> to 0. The fit error reads 0.230 dB rms.
      </li>
      <li>Press <strong>|H(s)|</strong>.</li>
    </ol>

    <h3>1. The Map</h3>
    <ManualShot
      shot="sp-butter-map"
      :width="1246"
      :height="834"
      alt="The Map view of the Butterworth model. A red and orange hill sits left of the vertical axis around the poles, ringed by yellow, teal and blue bands that fade to grey. A green line marks the measured band on the vertical axis. A colour key sits at the right."
      caption="The Map, Butterworth, Poles 5, Zeros 0, Linear radius. Press Map in the Surface buttons."
    />
    <ul>
      <li>
        The header says <em>Fitted model · order 0/5 · 0.230 dB rms · band 101.1 Hz – 4.98 kHz</em>. The
        order is written zeros / poles: 0 zeros, 5 poles. The rms is green.
      </li>
      <li>
        The five poles sit in the left half-plane, as violet crosses. They are labelled 1.83 kHz and
        1.99 kHz. A real pole lies on the horizontal axis.
      </li>
      <li>
        Around them the bands run from dark red and orange to the amber passband. Then come teal, blues
        and the grey ground. The red hill is the region above +12 dB.
      </li>
      <li>
        The green stretch of the vertical axis runs from 100 Hz to 5 kHz. It is the part the sweep
        measured. The rings are labelled 2.5k and 5 kHz.
      </li>
      <li>The key is in its own column. The amber band is labelled <em>passband ±3 dB</em>.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> follow the vertical axis upward from the origin. You cross amber,
      then teal, then blue. That is the roll-off of the filter, as the Bode plot shows it. The hill to the
      left is the model beyond the axis. Nothing there was measured.
    </p>

    <h3>2. The Relief</h3>
    <p>Press <strong>Relief</strong> in the Surface buttons.</p>
    <ManualShot
      shot="sp-butter-relief"
      :width="1246"
      :height="799"
      alt="The Relief view of the same model. A coloured surface rises into several red spikes with violet crosses on top. A green and black ridge runs across the front of the surface from the left to the peaks."
      caption="The Relief of the same model."
    />
    <ul>
      <li>Each pole is a spike, with its violet cross on top. The spikes are clipped at +40 dB.</li>
      <li>
        The ridge across the front is the jω axis. It is green over the measured band and black outside it.
        It is the Bode magnitude.
      </li>
      <li>A line above the plot says so: <em>Black ridge = the jω axis ... Peaks clipped at +40 dB.</em></li>
    </ul>
    <p>
      <strong>How to read it:</strong> the ridge climbs the side of the hill and falls away on the far
      side. That fall is the roll-off. The spikes explain why: the poles stand beside the ridge and pull it
      up. You cannot zoom this view. Use the Map to take numbers.
    </p>

    <h3>3. The Slice</h3>
    <p>
      Press <strong>Slice</strong>. Press <strong>ζ + add</strong>, type 0.309 and press Enter.
    </p>
    <ManualShot
      shot="sp-butter-slice"
      :width="1246"
      :height="888"
      alt="The Slice view. A dashed black curve and a solid red curve lie on top of each other: flat at 0 dB, then falling to about minus 40 dB at the right. Violet curves above them peak near 2 kilohertz. A pink curve spikes off the top of the chart at 1.99 kilohertz. Five violet crosses sit along the bottom."
      caption="The Slice with the default rays and an added ζ 0.309."
    />
    <ul>
      <li>
        The dashed black curve is <strong>ζ 0</strong>, the jω axis. The solid red curve is the
        <strong>measured</strong> response. They lie together from 100 Hz to about 4 kHz. Near the top of
        the band they part by a little. That is the fit error showing.
      </li>
      <li>
        The violet curves are the rays at ζ 0.26, 0.5 and 0.707. They rise above the axis near 2 kHz and
        fall away on either side. The further a ray is from the axis, the flatter it is.
      </li>
      <li>
        The pink curve is the ray you added, ζ 0.309. It runs through the 1.99 kHz pole, so it spikes off the
        top. The chart says <em>ζ 0.309 runs through the 1.99 kHz pole → spike</em>.
      </li>
      <li>Violet crosses at the bottom mark the roots. The grey stretches left and right are <em>out</em> of the band.</li>
    </ul>
    <p>
      <strong>How to read it:</strong> this is the check from the top of the page. The dashed curve and
      the measured curve must agree inside the green band. Here they do. A pole's own damping is 1/(2Q), and
      this pole has Q 1.665, which gives ζ 0.300. A ray within 0.02 of that damping runs through the pole.
    </p>

    <h3>4. The formula</h3>
    <p>Open the <strong>Transfer function</strong> tab.</p>
    <ManualShot
      shot="sp-butter-formula"
      :width="1246"
      :height="288"
      alt="The Transfer function tab. H of s equals 0.9975 times 1 over three violet sections: a second-order section at 1.83 kilohertz, a second-order section at 1.99 kilohertz and a first-order section at 2.56 kilohertz. A legend and a note on the conventions follow."
      caption="The Transfer function tab for the same model."
    />
    <ul>
      <li>
        <strong>H(s) = 0.9975 · 1 / (…)</strong>. The leading number is H(0), the DC gain. It matches the
        <strong>DC gain</strong> tile of −0.02 dB.
      </li>
      <li>
        The two second-order sections have middle numbers 1.677 and 0.6006. They are 2ζ. They match the
        table's Q of 0.596 and 1.665.
      </li>
      <li>The last section is the real pole, at 2.56 kHz.</li>
      <li>All three chips are violet, because every pole is in the measured band.</li>
    </ul>

    <h3>5. A fit you should not believe: the elliptic filter</h3>
    <p>
      Change the DUT to <strong>Elliptic LP (2 kHz)</strong>. Set the Frequency range to <strong>From</strong> 100
      and <strong>To</strong> 8000. Press <strong>Single</strong>. In the Poles &amp; zeros tab, set
      <strong>Poles</strong> to 5 and <strong>Zeros</strong> to 4. Choose the <strong>Map</strong>.
    </p>
    <ManualShot
      shot="sp-elliptic-map"
      :width="1246"
      :height="834"
      alt="The Map of the elliptic model. A small coloured region sits near the origin with violet crosses and teal and red circles along the vertical axis. An amber line under the chart reads: The model is 1.16 dB rms from the measurement, so this surface describes the fit rather than the DUT."
      caption="The elliptic filter. The header rms is amber and a warning line sits under the chart."
    />
    <ul>
      <li>The header reads <em>order 4/5 · 1.158 dB rms</em>. The rms is amber, not green.</li>
      <li>
        The line under the chart says: <em>The model is 1.16 dB rms from the measurement, so this surface
        describes the fit rather than the DUT.</em>
      </li>
      <li>
        The circles on the vertical axis are the zeros, at 3.48 kHz and 5.05 kHz. The red one is a zero
        in the right half-plane.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> heed the line. The picture is a sketch of a fit. It is not the DUT.
      Try a window that avoids the noisy stopband, or a different order, and check the Slice again.
    </p>

    <h3>6. A band-pass: a spike, and a warning about the right half-plane</h3>
    <p>
      Change the DUT to <strong>Bandpass</strong>. In the Generator item, set <strong>Set generator by</strong> to
      <strong>Input voltage</strong> and the amplitude to −20 dBV. Set the Frequency range to
      <strong>From</strong> 700 and <strong>To</strong> 1400. Press <strong>Single</strong>. In the Poles &amp; zeros tab,
      set <strong>Poles</strong> to 2 and <strong>Zeros</strong> to 1. Press <strong>Relief</strong>.
    </p>
    <ManualShot
      shot="sp-bandpass-relief"
      :width="1246"
      :height="799"
      alt="The Relief of the band-pass model. A flat blue surface carries two narrow orange spikes with violet crosses on top, one each side of a small dip at the centre. An amber line under the chart warns of one right-half-plane root at 0.28 hertz, out of band."
      caption="The band-pass Relief. The amber line names the right-half-plane root."
    />
    <ul>
      <li>The header reads <em>order 1/2 · 0.266 dB rms · band 700.2 Hz – 1.40 kHz</em>.</li>
      <li>
        The surface is mostly flat and low. Two narrow spikes rise from it. They are the pole pair at
        999.9 Hz with Q 18.6, one above the horizontal axis and one below.
      </li>
      <li>
        The dip between the spikes is the zero at the origin. The fit puts it at 0.28 Hz, in the right
        half-plane.
      </li>
      <li>
        The amber line says: <em>1 right-half-plane root (0.28 Hz, out of band): off the jω axis the surface
        shows a growing exponential this DUT probably does not have. Only the jω axis is measured.</em>
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> a narrow spike close to the jω axis means a high Q. The response then
      has a tall, narrow peak. The warning here is about a root out of band, at the origin. It does not
      touch the spikes. Read the warning as it is meant: only the jω axis was measured.
    </p>
    <p>Now press <strong>Slice</strong>. Press <strong>ζ + add</strong>, type 0.025 and press Enter.</p>
    <ManualShot
      shot="sp-bandpass-slice"
      :width="1246"
      :height="888"
      alt="The Slice of the band-pass model. A dashed black curve and a red curve peak sharply at 1 kilohertz. Three violet rays form low, flat humps. A pink ray at zeta 0.025 spikes off the top of the chart at 1 kilohertz."
      caption="The band-pass Slice with an added ζ 0.025."
    />
    <ul>
      <li>
        The dashed curve (ζ 0) and the measured curve lie together. They peak at 1 kHz, a little above
        +15 dB relative to the passband level. The passband level is the median across 700 Hz – 1.40 kHz.
      </li>
      <li>
        The rays at ζ 0.26, 0.5 and 0.707 show low, flat humps. A ray this far from the axis barely
        sees the pole.
      </li>
      <li>
        The pink ray at ζ 0.025 is the pole's own damping, 1/(2 × 20). It runs through the pole and spikes.
        The chart says <em>ζ 0.025 runs through the 999.9 Hz pole → spike</em>.
      </li>
    </ul>
    <p>
      <strong>How to read it:</strong> the closer a ray is to the pole's own damping, the sharper the
      spike. At ζ 0 you see only the response you could measure. Off the axis, the model shows what the
      pole does to its neighbourhood.
    </p>

    <h2>The formula: the Transfer function tab</h2>
    <p>
      The <strong>Transfer function</strong> tab writes the same model out as H(s). The tab is in the
      results drawer. It shows H(s) as a product of first- and second-order sections. You can check their
      numbers one by one against the Poles &amp; zeros table.
    </p>
    <ul>
      <li>
        Each section is 1 at s = 0, so the leading number is the DC gain. It is signed, so an inverting
        stage shows its minus.
      </li>
      <li>
        A model with a zero at the origin has no DC gain to normalise on. The tab switches to a
        <strong>root form</strong> and says why.
      </li>
      <li>
        Each section is a chip in its root's colour. It is the colour the root has in the Poles &amp; zeros tab.
        <ul>
          <li><strong>Teal</strong> is a zero in the measured band.</li>
          <li><strong>Violet</strong> is a pole in the band.</li>
          <li><strong>Amber</strong> is a root outside the band.</li>
          <li><strong>Red</strong> is a right-half-plane root. Red wins over amber.</li>
        </ul>
        The legend under the formula repeats the four.
      </li>
    </ul>
    <p>Two conventions are printed under the formula, because readers often assume the other thing:</p>
    <ul>
      <li>Frequencies are in <strong>hertz</strong>. The coefficient arrays are in <strong>rad/s</strong>.</li>
      <li>
        A second-order section's middle coefficient is <strong>2ζ</strong>. It is not ζ, and it is not
        1/Q.
      </li>
    </ul>
    <p>
      <strong>Copy as</strong> copies the model in the format you pick from its menu. The menu offers
      <strong>MATLAB / Octave</strong>, <strong>Python</strong>, <strong>LTspice</strong>, <strong>LaTeX</strong>,
      <strong>Plain text</strong> and <strong>Coefficients</strong>:
    </p>
    <SettingsTable
      :headings="['Format', 'What you get']"
      :rows="[
        ['MATLAB / Octave', 'zpk(z, p, k), with the zeros and poles in rad/s.'],
        ['Python', 'A scipy.signal.TransferFunction.'],
        ['LTspice', 'A Laplace= expression for an E or G source. Each root pair is multiplied out, so no complex number reaches the netlist.'],
        ['LaTeX', 'The formula as LaTeX.'],
        ['Plain text', 'The formula as shown on screen.'],
        ['Coefficients', 'The bare num[] and den[] arrays.'],
      ]"
    />
    <p>
      The coefficient arrays are highest power first, which is what scipy and MATLAB expect. Every number
      round-trips exactly. Nothing is rounded for display. Some windows refuse the clipboard. The in-app preview pane is one. Then the
      text appears in a box under the button, already selected. Copy it by
      hand.
    </p>
    <p>
      See also the
      <button type="button" class="manual-link" @click="showPage('view-pole-zero')">pole–zero map</button>,
      which draws the same roots as points in the same plane. The
      <button type="button" class="manual-link" @click="showPage('view-nyquist')">Nyquist</button> and
      <button type="button" class="manual-link" @click="showPage('view-nichols')">Nichols</button> views draw
      the measured response itself, not a model of it.
    </p>

    <h2 class="manual-advanced">Advanced: how the measurement works</h2>
    <p>
      This section is for readers who want the arithmetic. Nothing here is needed to read the surface.
    </p>

    <h3>1. The field</h3>
    <p>
      The model comes from the Poles &amp; zeros fit. It is a ratio of polynomials in the normalised variable
      <ManualMath tex="\tilde s=s/\omega_s" />, where <ManualMath tex="\omega_s" /> is
      <ManualMath tex="2\pi" /> times the geometric mean of the measured band:
    </p>
    <ManualMath display tex="H(\tilde s)=\frac{N(\tilde s)}{D(\tilde s)},\qquad \omega_s=2\pi\sqrt{f_\mathrm{lo}f_\mathrm{hi}}" />
    <p>
      A point of the plane is given in hertz, as <ManualMath tex="(\sigma/2\pi,\ \omega/2\pi)" />. The level
      there is
    </p>
    <ManualMath display tex="L(\sigma,\omega)=20\log_{10}\left|H\!\left(\frac{2\pi(\sigma+j\omega)}{\omega_s}\right)\right|" />
    <p>
      The app computes it with one logarithm per cell, from the squared magnitudes of the two polynomials. It
      evaluates each polynomial by Horner's rule without allocating:
    </p>
    <ManualMath display tex="L=10\log_{10}\frac{|N|^{2}}{|D|^{2}}" />
    <p>
      At a pole <ManualMath tex="|D|=0" />, so the level is <ManualMath tex="+\infty" />. At a root that
      cancels, it is 0/0 and is treated as the bottom band. On the jω axis (σ = 0) this is exactly
      <ManualMath tex="20\log_{10}|H(j2\pi f)|" />, which is the Bode magnitude. The app asserts that
      equality, because a missing or doubled 2π would draw a plausible picture that is wrong in frequency by
      a factor of 6.28.
    </p>

    <h3>2. The 0 dB reference</h3>
    <p>
      The reference is not the DC gain. The DC gain is an extrapolation whenever a root lies below the band,
      and it ignores the sign of an inverting stage. The reference is the <strong>median</strong> of the
      model's level over 64 frequencies spaced evenly in log frequency across the measured band:
    </p>
    <ManualMath display tex="L_\mathrm{ref}=\operatorname{median}_{i=1\ldots 64}\ 20\log_{10}\big|H(j2\pi f_i)\big|,\qquad f_i=f_\mathrm{lo}\Big(\frac{f_\mathrm{hi}}{f_\mathrm{lo}}\Big)^{\frac{i-1}{63}}" />
    <p>
      A median is used for the reason the bandwidth reference uses one. A mean in dB is dragged down by any
      null. A mean of magnitudes is dragged up by any resonance. A peak is the resonance itself. Every level
      on screen is then
    </p>
    <ManualMath display tex="L_\mathrm{rel}=L-L_\mathrm{ref}" />

    <h3>3. The colour bands</h3>
    <p>
      The scale is fixed. The band edges are at <ManualMath tex="L_\mathrm{rel}=-48,-36,-24,-12,-3,+3,+12,+24" />
      dB. The passband is <ManualMath tex="|L_\mathrm{rel}|\lt 3\ \mathrm{dB}" />. The Map is drawn by
      interpolating the <em>level</em> bilinearly between cell centres, clamped to ±200 dB. Then it picks the
      band. Interpolating the level and not the colour turns a band edge into a line across the cells, not a
      staircase of them.
    </p>
    <p>
      The sampling is per <em>screen</em> cell. Each cell is mapped back to a real s through the inverse of
      the radius scale. That is why the contours are right under the Log radius. A grid laid out in the
      plane and then warped would need warped contours as well.
    </p>

    <h3>4. The Relief</h3>
    <p>
      The height of the surface is the relative level, clipped to the window −60 to +40 dB and scaled to
      [0, 1]:
    </p>
    <ManualMath display tex="h=\operatorname{clip}\!\Big(\frac{L_\mathrm{rel}+60}{100},\,0,\,1\Big)" />
    <p>
      The view is an oblique projection, turned by an azimuth of 35° and tilted by an elevation of 26°. Heights
      rise straight up the screen. Each facet is shaded by a Lambert term, with a light from the upper left of
      the viewer and never darker than 0.62 of its band colour. The facets are painted back to front. The
      jω ridge is stroked after the later of the two facets either side of each segment.
    </p>

    <h3>5. The Slice</h3>
    <p>
      A ray of constant damping <ManualMath tex="\zeta" /> is the set of points at distance
      <ManualMath tex="f" /> from the origin, in hertz:
    </p>
    <ManualMath display tex="\sigma=-\zeta f,\qquad \omega=f\sqrt{1-\zeta^{2}}" />
    <p>
      The slice plots <ManualMath tex="L_\mathrm{rel}" /> along that ray against <ManualMath tex="\log f" />.
      At <ManualMath tex="\zeta=0" /> it is the jω axis. At a pole's own damping,
      <ManualMath tex="\zeta=1/(2Q)" />, the ray passes through the pole and the curve spikes. The chart names
      a pole when its ζ is within 0.02 of the ray's, and only for a left-half-plane pole. The default rays are
      ζ = 0, 0.26, 0.5 and 0.707. A typed ζ must lie in 0 to 1, with at most three significant figures. The
      frequency axis covers the measured band and every root that has a frequency, with a margin of 1.2 and
      rounded out to whole decades. A root at the origin is left out.
    </p>

    <h3>6. The window</h3>
    <p>
      The surface opens on a square window, centred on the origin. It is fitted to the roots <em>and</em> to
      the top of the measured band, so the band on the jω axis is always on screen to check against. With
      <ManualMath tex="\rho" /> the warped radius defined on the pole–zero page, the half-width is
    </p>
    <ManualMath display tex="e=1.25\,\max\Big(\rho(100\ \mathrm{Hz}),\ \max_\mathrm{roots}|x|,\ \max_\mathrm{roots}|y|,\ \rho(f_\mathrm{hi})\Big)" />

    <h3>7. The factored formula</h3>
    <p>
      The Transfer function tab undoes the fit's normalisation. The real-s coefficient is
      <ManualMath tex="b_k/\omega_s^{\,k}" />. In the DC-normalised form, a real root and a conjugate pair
      contribute
    </p>
    <ManualMath display tex="\Big(1-\frac{s}{s_\mathrm{root}}\Big)\ \ \text{with}\ s_\mathrm{root}=-\zeta\omega_n,\qquad\qquad 1+2\zeta\frac{s}{\omega_n}+\Big(\frac{s}{\omega_n}\Big)^{2}" />
    <p>with <ManualMath tex="\omega_n=2\pi f" />. Each factor is 1 at <ManualMath tex="s=0" />, so</p>
    <ManualMath display tex="H(s)=H(0)\,\frac{\prod(\text{numerator sections})}{\prod(\text{denominator sections})},\qquad H(0)=\frac{b_0}{a_0}\ \text{(signed)}" />
    <p>
      This is an identity, not an approximation. The leading gain is read from the coefficients and not from
      the panel's DC gain, which is only a magnitude. The signed gain keeps an inverting stage honest. The
      app switches to the <strong>root form</strong> when H(0) is zero, infinite, or more than 120 dB below the
      model's passband level. A high-pass fit does not give an exact zero. It gives about 10<sup>−17</sup>, which would
      leave the DC form technically exact and numerically useless. The root form uses monic factors and a
      leading gain <ManualMath tex="K" />, the ratio of the leading coefficients:
    </p>
    <ManualMath display tex="H(s)=K\,\frac{\prod (s+\zeta\omega_n)\ \prod (s^{2}+2\zeta\omega_n s+\omega_n^{2})}{\prod (s+\zeta\omega_n)\ \prod (s^{2}+2\zeta\omega_n s+\omega_n^{2})}" />
    <p>
      In both forms, a right-half-plane real root shows a changed sign: <ManualMath tex="(1-s/\omega_n)" />
      instead of <ManualMath tex="(1+s/\omega_n)" />. An unstable root therefore announces itself in the
      formula, not only in a flag.
    </p>
  </div>
</template>
