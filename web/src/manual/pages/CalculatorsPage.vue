<script setup lang="ts">
import ManualShot from '../components/ManualShot.vue'
</script>

<template>
  <div>
    <h1>The calculators</h1>

    <p>
      The calculators are a window of forty conversions and formulas. They cover audio, amplifier,
      loudspeaker and electronics work. They do the arithmetic a bench needs and the analyzer does not.
    </p>

    <p>
      <strong>Nothing in it reads or writes the analyzer.</strong> No calculator looks at what is being
      measured, what the generator is playing or what range the input is on. None of them writes a setting or
      touches the open project. It is a window of arithmetic that happens to be inside the application.
    </p>
    <p>
      That is worth saying plainly. A box marked <code>dBV</code> sits three inches from a generator that also
      has one, and that invites the opposite assumption.
    </p>

    <h2>Words used on this page</h2>
    <table class="manual-wrap">
      <thead>
        <tr><th>Word</th><th>What it means</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>dBV, dBu, dBm, dBFS</td>
          <td>
            Four ways to write a level in decibels. dBV is against 1 volt. dBu is against 0.775 volt. dBm is
            against 1 milliwatt. dBFS is against the full scale of a converter.
          </td>
        </tr>
        <tr>
          <td>Crest factor</td>
          <td>How far the peaks of a signal rise above its rms level. Rms (root mean square) is the steady voltage that carries the same power.</td>
        </tr>
        <tr>
          <td>Nyquist</td>
          <td>Half the sample rate. It is the highest frequency a recording can hold.</td>
        </tr>
        <tr>
          <td>FFT, bin, window</td>
          <td>
            The FFT splits a recording into frequencies. A bin is one narrow slot of that split. A window is a
            taper that fades the recording in and out first.
          </td>
        </tr>
        <tr>
          <td>Equivalent noise bandwidth</td>
          <td>A window's effective width, counted in bins. A wider window lets more noise into each bin.</td>
        </tr>
        <tr>
          <td>Q</td>
          <td>How narrow a resonance is. A high Q is a narrow peak.</td>
        </tr>
        <tr>
          <td>Damping factor</td>
          <td>The load impedance divided by the amplifier's output impedance.</td>
        </tr>
      </tbody>
    </table>

    <h2>Open the calculators</h2>
    <p>
      Press the teal calculator button. It is the first of the six small icons at the top right of the header
      row. It sits left of the pink <strong>Filter designer</strong> button and the manual.
    </p>
    <ManualShot
      shot="ui-header"
      :width="1600"
      :height="58"
      alt="The app header. Six small icons sit at the right. From the left they are a teal calculator, a pink filter response, an orange book, a blue i, a red bug and a violet cog."
      caption="The six header icons. The calculators are the teal one, first from the left."
    />

    <h2>The grid</h2>
    <ManualShot
      shot="ui-calculators-grid"
      :width="1200"
      :height="900"
      alt="The Calculators launcher. A filter box sits at the top. Below it the Levels and ratios section lists seven tiles, such as Level units and dB voltage ratio, and the Electrical section starts with Ohm's law."
      caption="The Calculators launcher, with the Levels and ratios and Electrical sections."
    />
    <p>
      The window opens on a grid of every calculator. Six sections group the tiles. Each tile shows the formula
      that calculator is built on, where one is short enough to read.
    </p>
    <ol>
      <li>Click a tile to open that calculator.</li>
      <li>
        To go back to the grid, press <strong>All calculators</strong> at the top right of the window. The grid
        comes back scrolled to where it was, so the next calculator near the one you used is still in view.
      </li>
      <li>To close the window, use the close button or press <kbd>Esc</kbd>.</li>
    </ol>
    <p>
      The two buttons beside the close button move the calculators out of the app, into a new browser tab or a
      window of their own, the same as the manual's. That is useful on a second monitor, or to keep a calculator
      open while you measure. The calculator that is open goes with them, and so do the figures you have typed.
      The tab or window keeps its address, so a reload or a bookmark comes back to the same calculator.
    </p>
    <p>
      The filter box at the top matches names, descriptions and the units each calculator deals in. Press
      <kbd>Ctrl</kbd> <kbd>K</kbd> to reach it. Typing <code>dBu</code> finds <em>Level units</em>. Typing
      <code>AWG</code> finds <em>Cable resistance</em>.
    </p>
    <p>
      Under the box, a <strong>Recent</strong> row of chips names the calculators you opened since the
      application started. It keeps the last five. It hides while you filter.
    </p>
    <p>
      The window keeps the figures you type for as long as the application is open. Going back to the grid
      and returning does not lose them. The window opens on the grid every time.
    </p>
    <p>
      Nothing is stored with a project or kept across a restart. The arithmetic is cheap to redo. The typing
      is not.
    </p>

    <h2>Reading one</h2>
    <p>
      An open calculator says where it sits above its name, for example <em>Calculators › Valves</em>. Beside
      the name it shows what it computes. Under that you find its figure, a card for each quantity, then the
      answers.
    </p>
    <p>
      <strong>The figure is drawn from your own numbers.</strong> It is not decoration. It shows the thing the
      boxes cannot.
    </p>
    <ul>
      <li>The divider's figure draws the load hanging in parallel with the lower resistor.</li>
      <li>The damping factor's figure draws the tenth of the voltage that never leaves the amplifier.</li>
      <li>
        The ripple's figure is a sawtooth, because that is what ripple is. The shape shows why a rectifier's
        peak current is so much larger than its average.
      </li>
    </ul>
    <p>
      Thirty-six of the forty have a figure. Four do not: level units, the two dB ratios and adding
      levels. They have nothing to draw that their own boxes do not already say.
    </p>
    <p>
      <strong>Every quantity has a colour of its own.</strong> It is the same colour wherever that quantity
      appears.
    </p>
    <ul>
      <li>The letter in the little square beside its name.</li>
      <li>The tint of its card while the calculator fills it in.</li>
      <li>The curve or the arrow in the figure.</li>
      <li>The dot beside its answer.</li>
    </ul>
    <p>
      So the answer marked in green is the one that belongs to the green box. No line of text has to say so.
    </p>
    <p>
      The colour belongs to the <em>quantity</em>, not to the section. Resistance is green on Ohm's law. It is
      violet on <em>Time constant and corner</em>. There it is the resistance of an RC pair, not a load.
    </p>
    <p>
      <strong>Most boxes are typed into.</strong> The rest are a choice. A short choice is a row of buttons. A
      long one is a dropdown. Three kinds are drawn their own way, because the list is the point.
    </p>
    <ul>
      <li>
        <strong>A ladder is stepped.</strong> The FFT size on <em>FFT settings</em> has <kbd>÷2</kbd> and
        <kbd>×2</kbd> either side of it. It does not hide nine entries in a dropdown. Each step is twice the
        resolution and twice the time. That is the trade the card is read for. The buttons stop at the ends of
        the ladder.
      </li>
      <li>
        <strong>A window is a tile.</strong> The seven windows show together, with their shapes and their
        equivalent noise bandwidths. The bandwidth is the figure the choice turns on. In a dropdown, all seven
        would sit behind a press.
      </li>
      <li>
        <strong>Some numbers come with presets.</strong> The crest factor on <em>Vrms, peak and
        peak-to-peak</em> carries <em>Sine</em>, <em>Triangle</em> and <em>Square</em> as chips. The chip that
        matches the box is lit. The box stays typable. Programme material is none of the three, and it is the
        case a bench most often has in hand.
      </li>
    </ul>
    <p>
      Each answer has a copy button. The answers table says <em>click a value to copy</em>.
    </p>
    <p>
      Some embedded browsers refuse to write to the clipboard. Then the window selects the figure in place
      instead, and a line says so. Press <kbd>Ctrl</kbd> <kbd>C</kbd> to copy it.
    </p>
    <p>
      <strong>How it works</strong> sits at the foot of every calculator. Press it to open the formulas, in a
      dark box, and a paragraph on what they assume. It starts closed. It answers <em>why</em>, which you ask
      once. The boxes above you read every time.
    </p>
    <p>
      Every box also has its own explanation when you hover over its caption. Most calculators carry a line
      underneath that says what their answer takes for granted. This page does not repeat those. The window
      itself is the better place to read them. This page covers how the window works and the conventions that
      are not obvious.
    </p>

    <h2>Filling in any two</h2>
    <ManualShot
      shot="ui-calculators-ohm"
      :width="1200"
      :height="900"
      alt="The Ohm's law calculator with 10 V and 8 ohm given. The solved boxes show 1.25 A and 12.5 W, and the circuit drawing shows the same values."
      caption="Ohm's law with voltage and resistance given: the current and the power are solved."
    />
    <p>
      Some calculators have no separate answers. Every box is both a question and an answer. You fill in the
      ones you know.
    </p>
    <p>
      Ohm's law is the clearest case. The same works on these calculators:
    </p>
    <ul>
      <li><em>Frequency and wavelength</em></li>
      <li><em>Delay and distance</em></li>
      <li><em>Time constant and corner</em></li>
      <li><em>Q and bandwidth</em></li>
      <li><em>Output transformer load</em></li>
      <li>The two dB ratios</li>
    </ul>
    <p>For Ohm's law:</p>
    <ol>
      <li>Type any two of voltage, current, resistance and power.</li>
      <li>
        The other two appear. They are tinted in their own colour and marked <strong>solved</strong>. The
        ones you typed are marked <strong>given</strong>.
      </li>
    </ol>
    <p>
      If you then type into a box that was solved, the calculator believes the <em>most recently typed</em>
      values. It recomputes the rest.
    </p>
    <p>
      An amber line underneath says which boxes are being computed and from what. Nothing is silently
      ignored. Clear a box to free it to be solved for again.
    </p>
    <p>
      A solved box shows four significant figures. A box you typed into stays exactly as you typed it.
    </p>
    <p>
      Ohm's law opens with 1 W into 8 Ω, so it shows the voltage that power needs: 2.828 V. Type your own
      power and load to get theirs. The voltage box has a unit menu where its unit is written: V, mV or
      dBV. Pick dBV to read the voltage as a level, or to type a level and get the power it makes. Changing
      the unit changes only how the box is written. It does not count as typing, so it never changes which
      boxes are solved.
    </p>
    <p>
      <strong>Formulas used</strong> sits above the boxes. It lists the arithmetic that calculator knows. It
      also marks the lines it has just used, each in the colour of the quantity it answered.
    </p>
    <p>
      On Ohm's law, given a voltage and a resistance, <code>I = V / R</code> is marked in the current's
      orange. <code>P = V · I</code> is marked in the power's red. <code>R = V / I</code> stays plain,
      because the resistance is yours, not the calculator's. The list answers "what did it just do?", which a
      plain list of formulas cannot.
    </p>

    <h2>The six sections</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Section</th>
          <th>What is in it</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Levels &amp; ratios</td>
          <td>
            <p>One amplitude or one ratio, written every way.</p>
            <ul>
              <li>Volts against dBV, dBu, dBm and dBFS (<em>Level units</em>).</li>
              <li>Rms against peak and peak-to-peak (<em>Vrms, peak and peak-to-peak</em>).</li>
              <li>Decibels as voltage and power ratios (<em>dB voltage ratio</em>, <em>dB power ratio</em>).</li>
              <li>A bare factor, a level and a percentage (<em>Ratio, decibels and percent</em>).</li>
              <li>Distortion as a percentage and as dBc (<em>Distortion: percent and dBc</em>).</li>
              <li>Several levels added together (<em>Adding levels</em>).</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Electrical</td>
          <td>
            <p>Volts, amps, ohms and what they do together.</p>
            <ul>
              <li>Ohm's law.</li>
              <li>Resistors in series and parallel (<em>Resistors together</em>).</li>
              <li>A loaded voltage divider (<em>Voltage divider</em>).</li>
              <li>Reactance and impedance against frequency.</li>
              <li>Time constants and corner frequencies.</li>
              <li>Q against bandwidth.</li>
              <li>
                A first-order RC filter and a second-order LC filter, each as a low pass or a high pass
                (<em>RC filter</em>, <em>LC filter</em>). Swapping the two parts swaps low for high at the same
                corner, so the switch changes only the drawing and the response, never a box. The LC filter
                takes the load across its output too, because the load sets its Q. It also gives the L and C
                for a wanted Q, such as Butterworth.
              </li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Acoustics</td>
          <td>
            <p>Sound in air: level, distance and time.</p>
            <ul>
              <li>The inverse square law.</li>
              <li>Frequency against wavelength.</li>
              <li>The speed of sound at a temperature.</li>
              <li>Delay against distance.</li>
              <li>Where comb filtering puts its notches.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Loudspeakers</td>
          <td>
            <p>What a driver needs and what an amplifier gives it.</p>
            <ul>
              <li>Sensitivity and efficiency.</li>
              <li>The level a driver reaches (<em>Level from power</em>).</li>
              <li>The amplifier a target level needs (<em>Amplifier power needed</em>).</li>
              <li>Drivers wired together.</li>
              <li>Damping factor.</li>
              <li>An L-pad attenuator.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Valves</td>
          <td>
            <p>Valve operating points, loads and supplies.</p>
            <ul>
              <li>Output transformer loads.</li>
              <li>Plate dissipation.</li>
              <li>Cathode bias resistors.</li>
              <li>
                A rectifier and its filter (<em>Rectifier and transformer</em>). Pick half wave, full wave with a
                centre tap, or a bridge, and a resistive, capacitor-input or choke-input load, and the circuit is
                drawn. Work from the transformer to the DC it gives, or back from the DC you want to the secondary
                it needs. The factors are Hammond's, from its rectifier design guide.
              </li>
              <li>Supply smoothing.</li>
              <li>Heater dropping resistors.</li>
            </ul>
          </td>
        </tr>
        <tr>
          <td>Measurement</td>
          <td>
            <p>Settings, digital levels and the parts bin.</p>
            <ul>
              <li>FFT settings and noise bandwidth.</li>
              <li>Nyquist and the usable band.</li>
              <li>Bit depth.</li>
              <li>Alignment levels.</li>
              <li>Microphone sensitivity and headroom.</li>
              <li>Cable resistance.</li>
              <li>The resistor colour code.</li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Where these differ from a textbook</h2>
    <p>
      A few calculators carry this analyzer's own conventions, not the general ones. A figure from them will
      not always match something you find elsewhere.
    </p>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Calculator</th>
          <th>What to know</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Nyquist and usable band</td>
          <td>
            <p>The usable figure is <strong>94 % of Nyquist</strong>. That is measured on a QA403, not assumed.</p>
            <p>
              The input is flat to within a decibel up to about there. It then dives in the last few per
              cent.
            </p>
            <p>
              That corner is the converter's own decimation filter (the filter that lowers the sample rate).
              It moves with the sample rate. It does not sit at a fixed frequency. It is 90 kHz at 192 kS/s
              and 180 kHz at 384 kS/s.
            </p>
          </td>
        </tr>
        <tr>
          <td>FFT settings</td>
          <td>
            <p>
              The two Kaiser windows are named by their <em>alpha</em>, as the rest of this application names
              them. "Kaiser 7" therefore has an equivalent noise bandwidth of 2.68 bins.
            </p>
            <p>Read as a beta it would be 1.36. That is a different window entirely.</p>
          </td>
        </tr>
        <tr>
          <td>Level units</td>
          <td>
            dBm needs a reference impedance. dBFS needs a full-scale level. You fill in both as boxes. The
            analyzer does not supply them, because nothing here is connected to it.
          </td>
        </tr>
        <tr>
          <td>Q and bandwidth</td>
          <td>
            <p>
              The two corners are <em>not</em> the centre frequency plus and minus half the bandwidth.
            </p>
            <p>
              A resonance is symmetric in log frequency. The centre is the geometric mean of its corners. At
              low Q that is most of an octave away from the arithmetic everyone does in their head.
            </p>
          </td>
        </tr>
        <tr>
          <td>Adding levels</td>
          <td>
            <p>Two equal uncorrelated sources make 3.01 dB.</p>
            <p>
              The same signal arriving twice in phase makes 6.02 dB. Picking the wrong one is a factor of two
              in voltage.
            </p>
          </td>
        </tr>
        <tr>
          <td>Sensitivity and efficiency</td>
          <td>
            It uses half-space, which is how a sensitivity specification is measured. The same driver in free
            air reads about 3 dB less.
          </td>
        </tr>
        <tr>
          <td>Rectifier and transformer</td>
          <td>
            <p>
              No losses: the rectifier's own drop and the transformer's regulation both come off the DC. A
              centre-tapped secondary is the whole winding, so 350-0-350 is 700 V.
            </p>
            <p>
              A capacitor-input supply gives two DC figures, the unloaded peak and the loaded average. A real
              supply sits between them.
            </p>
          </td>
        </tr>
        <tr>
          <td>Supply smoothing</td>
          <td>
            It assumes a constant current. It therefore reads ten or twenty per cent high. That is the safe
            direction to design a power supply in.
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
