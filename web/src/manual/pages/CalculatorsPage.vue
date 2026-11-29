<template>
  <div>
    <h1>The calculators</h1>

    <p>
      The teal button at the top left of the header row, before the manual. It opens a window of
      thirty-seven conversions and formulas for audio, amplifier, loudspeaker and electronics work —
      the arithmetic a bench needs that the analyzer itself does not do.
    </p>

    <p>
      <strong>Nothing in it reads or writes the analyzer.</strong> No calculator looks at what is
      being measured, what the generator is playing or what range the input is on, and none of them
      writes a setting or touches the open project. It is a window of arithmetic that happens to be
      inside the application. That is worth saying plainly, because a box marked <code>dBV</code>
      three inches from a generator that also has one invites the opposite assumption.
    </p>

    <p>
      It opens on a grid of every calculator, grouped into six sections, each tile carrying the
      formula that calculator is built on where there is one short enough to read. Click a tile to
      open it; <strong>All calculators</strong> at the top right goes back to the grid, and the
      close button or <kbd>Esc</kbd> shuts the window. The filter box at the top — <kbd>Ctrl</kbd>
      <kbd>K</kbd> reaches it — matches names, descriptions and the units each one deals in, so
      typing <code>dBu</code> finds <em>Level units</em> and <code>AWG</code> finds <em>Cable
      resistance</em>. Under it, a row of chips names the calculators opened since the application
      started.
    </p>

    <p>
      Figures you type are kept for as long as the application is open, so going back to the grid
      and returning does not lose them. Nothing is stored with a project or carried across a
      restart — the arithmetic is cheap to redo and the typing is not.
    </p>

    <h2>Reading one</h2>
    <p>
      An open calculator says where it sits above its name, and what it computes beside it. Under
      that: its figure, a card per quantity, then the answers.
    </p>
    <p>
      <strong>The figure is drawn from your own numbers</strong>, and it is not decoration: it
      shows the thing the boxes cannot. The divider's figure draws the load hanging in parallel
      with the lower resistor; the damping factor's draws the tenth of the voltage that never
      leaves the amplifier; the ripple's is a sawtooth because that is what it is, and the shape
      says why a rectifier's peak current is so much larger than its average. Thirty-three of the
      thirty-seven have one. The four that do not — level units, the two dB ratios and adding
      levels — have nothing to draw that their own boxes do not already say.
    </p>
    <p>
      <strong>Every quantity has a colour of its own</strong>, and it is the same colour wherever
      that quantity appears — the letter in the little square beside its name, the tint of its card
      while the calculator is filling it in, the curve or the arrow in the figure, and the dot
      beside its answer. So the answer marked in
      green is the one belonging to the green box, without a line of text saying so. The colour is
      per <em>quantity</em>, not per section: resistance is green on Ohm's law and violet on
      <em>Time constant</em>, because on the second of those it is the resistance of an RC rather
      than a load.
    </p>
    <p>
      <strong>Most boxes are typed into</strong>, and the rest are a choice. A short choice is a
      row of buttons; a long one is a dropdown. Three are drawn their own way, because the list is
      the point:
    </p>
    <ul>
      <li>
        <strong>A ladder is stepped.</strong> The FFT size on <em>FFT settings</em> has
        <kbd>÷2</kbd> and <kbd>×2</kbd> either side of it rather than nine entries in a
        dropdown, because each step is twice the resolution and twice the time and that is the
        trade the card is read for. The buttons stop at the ends of the ladder.
      </li>
      <li>
        <strong>A window is a tile.</strong> The seven windows are shown together with their
        shapes and their equivalent noise bandwidths, because the bandwidth is the figure the
        choice turns on and in a dropdown all seven of them are behind a press.
      </li>
      <li>
        <strong>Some numbers come with presets.</strong> The crest factor on <em>Vrms, peak and
        peak-to-peak</em> carries <em>Sine</em>, <em>Triangle</em> and <em>Square</em> as chips,
        and the one matching what the box holds is lit. The box stays typable, because programme
        material is none of the three and is the case a bench most often has in hand.
      </li>
    </ul>
    <p>
      Each answer carries a copy button. Where this window will not write to the clipboard — it is
      refused in some embedded browsers — the figure is selected in place instead and a line says
      so, so <kbd>Ctrl</kbd> <kbd>C</kbd> still reaches it.
    </p>
    <p>
      <strong>How it works</strong> at the foot of every calculator opens on the formulas it uses,
      set in a dark box, and a paragraph on what they assume. It is closed to begin with: it is the
      answer to <em>why</em>, which is a question asked once, where the boxes above are read every
      time.
    </p>

    <h2>Filling in any two</h2>
    <p>
      Some calculators have no separate answers: every box is both a question and an answer, and you
      fill in the ones you know. Ohm's law is the obvious one — type any two of voltage, current,
      resistance and power and the other two appear, tinted in their own colour and marked
      <strong>solved</strong> where the ones you typed are marked <strong>given</strong>.
    </p>
    <p>
      If you then type into a box that was solved, the calculator believes the <em>most recently
      typed</em> values and recomputes the rest. An amber line underneath says which boxes are being
      computed and from what, so nothing is silently ignored. Clearing a box frees it to be solved
      for again.
    </p>
    <p>
      <strong>Formulas used</strong>, above the boxes, lists the arithmetic that calculator knows
      and marks the lines it has just done, each in the colour of the quantity it answered. On
      Ohm's law from a voltage and a resistance that is <code>I = V / R</code> in the current's
      orange and <code>P = V · I</code> in the power's red, while <code>R = V / I</code> stays
      plain — the resistance is yours, not the calculator's. It is the answer to "what did it
      just do", which the list of formulas on its own cannot give.
    </p>

    <h2>The six sections</h2>
    <table>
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
            One amplitude or one ratio written every way: volts against dBV, dBu, dBm and dBFS;
            rms against peak and peak-to-peak; decibels as voltage and as power ratios; distortion
            as a percentage and as dBc; and several levels added together.
          </td>
        </tr>
        <tr>
          <td>Electrical</td>
          <td>
            Ohm's law, resistors in series and parallel, a loaded voltage divider, reactance and
            impedance against frequency, time constants and corner frequencies, and Q against
            bandwidth.
          </td>
        </tr>
        <tr>
          <td>Acoustics</td>
          <td>
            The inverse square law, frequency against wavelength, the speed of sound at a
            temperature, delay against distance, and where comb filtering puts its notches.
          </td>
        </tr>
        <tr>
          <td>Loudspeakers</td>
          <td>
            Sensitivity and efficiency, the level a driver reaches, the amplifier a target level
            needs, drivers wired together, damping factor, and an L-pad.
          </td>
        </tr>
        <tr>
          <td>Valves</td>
          <td>
            Output transformer loads, plate dissipation, cathode bias resistors, supply smoothing
            and heater dropping resistors.
          </td>
        </tr>
        <tr>
          <td>Measurement</td>
          <td>
            FFT settings and noise bandwidth, Nyquist and the usable band, bit depth, alignment
            levels, microphone sensitivity and headroom, cable resistance, and the resistor colour
            code.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Where these differ from a textbook</h2>
    <p>
      A few carry this analyzer's own conventions rather than the general ones, and those are the
      places a figure here will not match something found elsewhere.
    </p>
    <table>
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
            The usable figure is <strong>94 % of Nyquist</strong>, which is measured on a QA403
            rather than assumed: the input is flat to within a decibel up to about there and then
            dives in the last few per cent. That corner is the ADC's own decimation filter, so it
            moves with the sample rate instead of sitting at a fixed frequency.
          </td>
        </tr>
        <tr>
          <td>FFT settings</td>
          <td>
            The two Kaiser windows are named by their <em>alpha</em>, as the rest of this
            application names them, so "Kaiser 7" has an equivalent noise bandwidth of 2.68 bins.
            Read as a beta it would be 1.36, which is a different window entirely.
          </td>
        </tr>
        <tr>
          <td>Level units</td>
          <td>
            dBm needs a reference impedance and dBFS needs a full-scale level, and both are boxes
            you fill in. They are not taken from the analyzer, because nothing here is.
          </td>
        </tr>
        <tr>
          <td>Q and bandwidth</td>
          <td>
            The two corners are <em>not</em> the centre frequency plus and minus half the bandwidth.
            A resonance is symmetric in log frequency, so the centre is the geometric mean of its
            corners — which at low Q is most of an octave away from the arithmetic everyone does in
            their head.
          </td>
        </tr>
        <tr>
          <td>Adding levels</td>
          <td>
            Two equal uncorrelated sources make 3.01 dB and the same signal arriving twice in phase
            makes 6.02 dB. Picking the wrong one of those is a factor of two in voltage.
          </td>
        </tr>
        <tr>
          <td>Sensitivity and efficiency</td>
          <td>
            Half-space, which is how a sensitivity specification is measured. The same driver in
            free air reads about 3 dB less.
          </td>
        </tr>
        <tr>
          <td>Supply smoothing</td>
          <td>
            A constant-current approximation, so it reads ten or twenty per cent high. That is the
            safe direction to design a power supply in.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Where the formulas are</h2>
    <p>
      Every calculator carries a <strong>How it works</strong> panel at the foot of its card, closed
      until you open it. It holds the formulas that calculator uses, a paragraph on what they mean
      and what they assume, and — where a figure is a convention or a measurement rather than a
      fact — where that figure came from.
    </p>
    <p>
      Every box has its own explanation on hovering over its caption as well, and most calculators
      carry a line underneath saying what their answer takes for granted. None of that is repeated
      here: there are a few hundred of them, and the window itself is the better place to read one.
      This page covers how the window works and the conventions that are not obvious.
    </p>
  </div>
</template>
