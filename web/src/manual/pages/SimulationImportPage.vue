<template>
  <div>
    <h1>Importing a simulation</h1>

    <p>
      A simulated result can be drawn beside a measured one, so a change in the circuit can be
      checked against the bench without leaving the app. There are two imports — a transient run
      and an AC sweep — and <strong>the measurement you have open decides which one you get and
      what is made of it</strong>. Seven screens take one:
    </p>

    <!-- Not `manual-wrap`: that rule gives the first column 40 % for tables whose first cell is a
         phrase, and here it is a measurement's name — short, and better left on one line. -->
    <table>
      <thead>
        <tr>
          <th>On this measurement</th>
          <th>Import this run, and you get</th>
          <th>Directives to use</th>
          <th>What to <code>.step</code></th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>FFT analysis</strong></td>
          <td>
            A transient run — <code>.tran</code>. One <strong>spectrum</strong>, with THD, THD+N,
            SNR and harmonic markers that mean exactly what a measured capture's do.
          </td>
          <td>
            <code>.options plotwinsize=0</code> — <strong>required</strong> on LTspice.<br />
            <code>.tran 0 100m 5m 1u</code> — the saved length
            (<em>stop&nbsp;−&nbsp;start</em>) fixes the bin width, the maximum step the highest
            frequency the run can carry. QSpice needs the maximum step spelled out too.<br />
            <code>.four 1k V(out)</code> is not read, but is the best cross-check there is.
          </td>
          <td>
            Anything. <strong>One result per run</strong>, each a full spectrum you can overlay,
            re-analyse and report on: the tone (<code>.step param freq …</code>), a drive level, a
            component value, a supply rail.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs frequency</strong></td>
          <td>
            A <strong>stepped</strong> transient run — <code>.tran</code> + <code>.step</code>. One
            <strong>sweep</strong>, each run a point, with every point's spectrum kept as its
            preview.
          </td>
          <td>
            As above, plus the <code>.step</code>. Keep the run short: it is simulated once per
            point, and the resolution only has to resolve the tone and its harmonics.
          </td>
          <td>
            <strong>The tone frequency</strong> —
            <code>.step param freq 50 5050 100</code>, with the source's frequency written as
            <code>{freq}</code>. That is the sweep axis, and it is the one import where what you
            step decides the shape of the result: runs that all measure the
            <em>same</em> frequency are refused and pointed at the FFT screen instead.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs amplitude</strong></td>
          <td>
            A <strong>level-stepped</strong> transient run — <code>.tran</code> +
            <code>.step</code>. One <strong>sweep</strong>, each run a point at its own measured
            level.
          </td>
          <td>
            As above. Save the drive node as well as the output if you want the
            <strong>Input voltage</strong> axis.
          </td>
          <td>
            <strong>The source's amplitude</strong> —
            <code>.step oct param amplitude 1m 500m 5</code>, with the source written as
            <code>SINE(0 {amplitude} 1k)</code>. Runs that all sit at the same level are refused
            and pointed at the FFT screen.
          </td>
        </tr>
        <tr>
          <td><strong>Frequency response</strong></td>
          <td>
            An AC sweep — <code>.ac</code>. A <strong>Bode curve</strong> with phase, group and
            phase delay, ±1&nbsp;dB and −3&nbsp;dB corners, and the Nyquist, Nichols, pole-zero and
            |H(s)| projections all working off it as they do off a chirp.
          </td>
          <td>
            <code>.ac dec 100 1 1Meg</code> — logarithmic, 100 points per decade, well past the
            band in both directions. <code>plotwinsize</code> and <code>numdgt</code> do nothing
            here; an AC run has no waveform.
          </td>
          <td>
            Anything <em>except</em> the frequency, which the sweep already is: a component
            (<code>.step param ra 22k 35k 1k</code>), a load, a supply rail, a temperature.
            <strong>One result per step</strong>, each with its own corners and delays.
          </td>
        </tr>
        <tr>
          <td><strong>Stepped sine response</strong></td>
          <td>The same AC sweep, read the same way — it is one import on both response screens.</td>
          <td>As above.</td>
          <td>As above.</td>
        </tr>
        <tr>
          <td><strong>Impedance</strong></td>
          <td>
            An AC sweep — <code>.ac</code> — read as <strong>ohms</strong>: one node voltage over
            the current through the source driving it, with the resonance readout and the component
            fit working off it as they do off a bench curve.
          </td>
          <td>
            <code>.ac dec 100 1 1Meg</code>, and the current has to be <em>saved</em>: LTspice
            saves everything unless you have a <code>.save</code>, in which case add the source —
            <code>.save V(spk) I(V1)</code>. Drive the one-port with an AC current source of
            1&nbsp;A and the voltage already <em>is</em> the impedance.
          </td>
          <td>
            A component or a condition — a box volume, a driver parameter, a crossover part.
            <strong>One impedance result per step.</strong>
          </td>
        </tr>
        <tr>
          <td><strong>Oscilloscope</strong></td>
          <td>
            A transient run — <code>.tran</code> — kept as the <strong>waveform itself</strong>,
            with t&nbsp;=&nbsp;0 on this screen's own trigger, to draw under the live trace.
            <a href="#scope">More below.</a>
          </td>
          <td>
            <code>.options plotwinsize=0</code> on LTspice, and a maximum step:
            <code>.tran 0 30m 10m 1u</code>. Only a few periods are needed.
          </td>
          <td>
            Anything. <strong>One waveform per run</strong>, each triggered on its own.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      Both read the same container — LTspice's <code>.raw</code> or QSpice's <code>.qraw</code> —
      and a file of the wrong kind is refused by name, pointing at the screen it does belong on. The
      first half of this page is the transient import; <a href="#ac">the AC sweep</a> is further
      down, and <a href="#stepped">stepped runs</a> have a section of their own.
    </p>

    <p>
      One thing the table says by omission: <strong>an AC sweep says nothing about
      distortion</strong>. It is a small-signal linearisation about the operating point, so a
      circuit that sounds dreadful at real levels still draws a clean response. The transient
      import is what answers that.
    </p>

    <p>
      Imported runs appear in the <strong>History</strong> list under their own
      <strong>Simulations</strong> heading, and are checked on and off the chart like any saved
      result. They are stored inside the project file, so they travel with it and can be renamed,
      annotated, exported to CSV, put in a report and deleted the same way.
    </p>

    <h2>The file is a scratch file, and both simulators can delete it</h2>

    <p>
      A <code>.raw</code> or <code>.qraw</code> is working data, not a document. The next run of the
      same schematic overwrites it, and <strong>both simulators have a setting that deletes it by
      itself</strong>:
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Simulator</th>
          <th>Setting</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>LTspice</td>
          <td>
            <strong>Automatically delete .raw files</strong>, in
            Tools&nbsp;&rsaquo;&nbsp;Control&nbsp;Panel&nbsp;&rsaquo;&nbsp;Operation.
          </td>
        </tr>
        <tr>
          <td>QSpice</td>
          <td><strong>Auto delete simulation data files</strong>, in its settings.</td>
        </tr>
      </tbody>
    </table>

    <p>
      With either of those ticked the file exists only <em>while the simulator still has the run
      open</em>. Close the simulator after simulating and the file goes with it — so import it
      first, with the simulator left open, and only then close it. If the file browser shows an
      empty folder where you expected a <code>.raw</code>, that setting is the usual reason: run the
      simulation again and leave the window open.
    </p>

    <p>
      You can also simply untick it, which is worth doing on a schematic you are iterating on. The
      cost is disk: these files are large, because they hold every node of every timestep. The run
      used as the example throughout this page is <strong>107&nbsp;MB</strong> for 95&nbsp;ms of a
      push-pull amplifier.
    </p>

    <p>
      None of this affects a simulation you have already imported. Tonebench stores the samples of
      the traces you chose <em>inside the project file</em>, precisely because the source cannot be
      relied on to still be there — see
      <strong>Changing the settings afterwards</strong> below.
    </p>

    <h2>What the simulator's directives do to the spectrum</h2>

    <p>
      Three things about a transient run reach the measurement, and it is worth knowing which is
      which, because only one of them can be fixed afterwards.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>What you set</th>
          <th>What it decides</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The <strong>maximum timestep</strong> (<code>.tran</code>'s fourth number)</td>
          <td>
            The simulator's effective sample rate, and therefore the highest frequency the run can
            represent at all. 1&nbsp;µs is a 1&nbsp;MHz grid — far more than audio needs, and a
            good default. The import refuses a run whose <em>coarsest</em> step cannot carry the
            top of your measurement band, because interpolating such a run is inventing samples.
          </td>
        </tr>
        <tr>
          <td>The <strong>saved length</strong> (<code>stop − start</code>)</td>
          <td>
            The resolution: bin width ≈ 1 ÷ saved seconds. This is the one that cannot be fixed
            later by any setting in this app — see below.
          </td>
        </tr>
        <tr>
          <td>The <strong>start-save time</strong> (<code>.tran</code>'s third number)</td>
          <td>
            How much of the startup settling is thrown away before anything is recorded. You can
            also skip further in with this dialog's <strong>Analyse&nbsp;from</strong>, so this one
            is recoverable — but only downwards, and only within what was saved.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>LTspice</h3>

    <p>
      Two directives and one <code>.tran</code> line decide whether a run is usable. The first is not
      optional.
    </p>

    <table>
      <thead>
        <tr>
          <th>Directive</th>
          <th>Why</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>.options plotwinsize=0</code></td>
          <td>
            <strong>Required.</strong> Switches off LTspice's waveform compression, which otherwise
            discards most of the samples. Measured on a real push-pull EL84 amplifier: with
            compression on, 5.7&nbsp;% of the points survive and the same circuit reads
            <strong>THD 0.63&nbsp;%</strong> against a true <strong>0.38&nbsp;%</strong>, with the
            third harmonic 4.2&nbsp;dB wrong. It does not look broken — it looks like a worse
            amplifier. The import refuses such a file and says so rather than reporting the figure.
          </td>
        </tr>
        <tr>
          <td><code>.tran 0 &lt;stop&gt; &lt;start&gt; &lt;maxstep&gt;</code></td>
          <td>
            For example <code>.tran 0 100m 5m 1u</code>. <em>maxstep</em> sets the simulator's
            effective sample rate (1&nbsp;µs is a 1&nbsp;MHz grid, far more than enough for audio);
            <em>start</em> is when LTspice begins saving, which should be past the circuit's startup
            settling; and <em>stop&nbsp;−&nbsp;start</em> is the saved length, which is what fixes
            your resolution. See below.
          </td>
        </tr>
        <tr>
          <td><code>.save V(in) V(out)</code></td>
          <td>
            <strong>Worth adding.</strong> LTspice saves every node and every device current
            unless told otherwise, and the import reads two traces at most. Measured on the
            reference amplifier: 141 variables over 245 004 points is a <strong>276 MB</strong>
            <code>.raw</code>, where the same run saving only the nodes the import uses is
            <strong>4 MB</strong> — and its 61-step sweep, <strong>220 MB</strong> with the
            three traces it saves, would be <strong>7.8 GB</strong> with all of them. It costs
            nothing in accuracy: what is saved is bit-identical, and what is dropped was never
            read. It costs reading time too — the import reads the whole file.
          </td>
        </tr>
        <tr>
          <td><code>.options numdgt=7</code></td>
          <td>
            <strong>Not needed.</strong> It writes double-precision data, doubling the file, and
            measured identically: the samples are stored at single precision either way, and the
            arithmetic floor of the analysis sits around −182&nbsp;dBc, far below it. LTspice's own
            single-precision values are bit-identical to what is stored.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>QSpice</h3>

    <p>
      QSpice writes the same container, so a <code>.qraw</code> imports exactly as a
      <code>.raw</code> does — both the native file and one exported in LTspice format. There is no
      compression option to worry about; the one thing to get right is the timestep, because
      <code>.tran&nbsp;100m</code> on its own lets QSpice choose, and it chooses very freely. A real
      QSpice run of its own AudioAmp example steps between <strong>6&nbsp;ps and 42&nbsp;µs</strong>
      — seven orders of magnitude — and that 42&nbsp;µs worst case carries only 11.8&nbsp;kHz, so
      the import refuses it. Give the transient a maximum step and it behaves like any other:
    </p>

    <p><code>.tran 0 100m 0 1u</code></p>

    <p>
      Read as: run to 100&nbsp;ms, start saving at 0, step no coarser than 1&nbsp;µs. A run whose
      steps still vary widely is imported anyway, resampled at a bounded rate, with a note saying so.
    </p>

    <h3>Is <code>.four</code> worth adding?</h3>

    <p>
      <strong>Not for this import — it reads nothing from it — but it is worth adding as a
      cross-check.</strong> <code>.four</code> makes the simulator write its own Fourier table to
      the log file, which is an entirely independent calculation of the same thing. Comparing it
      against what Tonebench reports is the best confidence check there is, and it is how this
      feature was verified: on a push-pull EL84 run, LTspice's <code>.four</code> gave
      <strong>THD 0.3796&nbsp;%</strong> with H2 at −59.98 and H3 at −48.73&nbsp;dBc, and Tonebench
      read <strong>0.3792&nbsp;%</strong>, −60.16 and −48.72 — agreement to a hundredth of a decibel
      on the dominant harmonic.
    </p>

    <p>
      It is not imported as data because it would be a <em>worse</em> number sitting next to a
      better one. LTspice's <code>.four</code> reports <code>N-Period=1</code>: it analyses a single
      cycle, the last one in the run. Tonebench analyses the whole saved length — ninety-five cycles
      in that example — so its figure is the better estimate of a steady state, and the small
      disagreement above is mostly that one-cycle window. Two differently-defined THD figures on one
      screen invites the question "which is right?", and the honest answer would be a paragraph.
    </p>

    <h2>Resolution comes from the length of the run</h2>

    <p>
      This is the one thing about the measurement worth understanding before using it. The analysis
      rate is derived so that the record spans the whole saved run, which means the bin width is
      always
    </p>

    <p><strong>bin width ≈ 1 ÷ saved seconds</strong></p>

    <p>
      and <em>the FFT size cannot change it</em>. A larger FFT raises the analysis rate, so the
      spectrum reaches higher; it buys no resolution at all. The dialog suggests the largest size
      the run can fill, so the spectrum reaches as high as the simulation itself resolved, much as
      LTspice's own FFT does. Pick a smaller one only to stop the spectrum lower; the bin width
      stays the same.
    </p>

    <table>
      <thead>
        <tr>
          <th>Saved length</th>
          <th>Bin width</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>95 ms (<code>.tran 0 100m 5m</code>)</td><td>10.5 Hz</td></tr>
        <tr><td>200 ms</td><td>5.0 Hz</td></tr>
        <tr><td>341 ms</td><td>2.93 Hz — the same as the analyzer at 192 kHz / 65536 points</td></tr>
      </tbody>
    </table>

    <p>
      So to lay a simulation over a measurement at matching resolution, simulate for about a third
      of a second. Nothing else gets you there.
    </p>

    <h2>The controls</h2>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Left channel / Right channel</td>
          <td>
            Which trace becomes which channel. A tube-amp run carries dozens — the EL84 example has
            41 node voltages and 99 branch currents — so they are chosen here rather than in
            LTspice. A second trace is useful for a stage's input beside its output.
          </td>
        </tr>
        <tr>
          <td>Analyse from</td>
          <td>
            Where the analysed record starts, in absolute simulation time, i.e. the number LTspice
            shows. A valve amplifier's coupling capacitors and bias take a long time to settle, and
            a record straddling that measures the settling rather than the circuit.
          </td>
        </tr>
        <tr>
          <td>Level offset</td>
          <td>
            A dB offset applied to the samples, for when the bench sees the node through a divider
            or a pad. Applied at analysis time, so it can be corrected afterwards without
            re-importing.
          </td>
        </tr>
        <tr>
          <td>FFT size</td>
          <td>
            How far above the band the spectrum is computed — <em>not</em> the resolution. Sizes
            larger than the run can support are disabled.
          </td>
        </tr>
        <tr>
          <td>Window</td>
          <td>The analysis window, as on the FFT screen.</td>
        </tr>
        <tr>
          <td>Measurement band</td>
          <td>The band the THD and noise figures integrate over, as on the FFT screen.</td>
        </tr>
        <tr>
          <td>Lock the record to whole cycles</td>
          <td>
            Shortens the record by up to one cycle of the detected tone so it holds a whole number
            of them. The record is then exactly periodic in the stimulus and every harmonic lands
            on a bin centre instead of leaking across its neighbours — the same trick the chirp
            frequency-response measurement rests on. Leave it on unless the stimulus is noise or a
            multi-tone, where there is no single tone to lock to.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>Changing the settings afterwards</h2>

    <p>
      The imported samples themselves are stored, not just the spectrum, so almost everything on
      that form can be changed later and the spectrum rebuilt — with no need for the original file.
      That matters more than it sounds: an LTspice <code>.raw</code> is a scratch file that the next
      run overwrites and that LTspice deletes without warning, so a stored path could not be relied
      on.
    </p>

    <p>
      In <strong>History details</strong>, an imported simulation's row carries a
      <strong>Re-analyse</strong> button beside Edit and CSV — that panel is the one at the foot of
      the screen, below Notes, not the History list in the rail. It opens the same settings, prefilled
      with what that result was analysed at except the FFT size, which opens on the largest the
      stored samples can fill (the stored one is marked in the list, and <strong>Back to
      stored</strong> returns to it). It recomputes its spectrum, its distortion figures and
      its stored parameters in place — same result, same name, same notes, same position in the
      Simulations group. If it is ticked on the chart, the trace is redrawn as soon as it is done.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Afterwards you can change</th>
          <th>And you cannot change</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The window, the FFT size, the level offset, the measurement band, whole-cycle locking</td>
          <td>
            <strong>Which traces were imported.</strong> The other columns of the file were
            discarded, so a different node means importing the file again.
          </td>
        </tr>
        <tr>
          <td>
            <strong>Analyse from</strong>, forwards — moving it later skips further into the stored
            samples, which is how to cut out settling you did not cut out at import.
          </td>
          <td>
            <strong>Analyse from, backwards</strong> past the figure the import used. The samples
            begin there; anything earlier in the run was never stored. Asking for it says so rather
            than quietly analysing from where they do begin.
          </td>
        </tr>
        <tr>
          <td>Nothing about the resolution</td>
          <td>
            <strong>The bin width.</strong> It is 1 ÷ the analysed length, so only a longer
            simulation improves it — and that is a fresh run and a fresh import. Note the corollary:
            moving <em>Analyse from</em> later shortens the record, so it makes the bins
            <em>coarser</em>.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      A re-analysis rewrites the result rather than adding one, which is deliberate: the settings
      are an opinion about one simulation run, not a second measurement of it. To keep both, import
      the file twice and name them apart.
    </p>

    <h2>Two things the import does for you</h2>

    <p>
      <strong>It removes the node's DC operating point.</strong> A plate node sits at a few hundred
      volts with a signal of a few volts on it. Left in, that DC leaks out of any analysis window
      far enough to swamp the bottom of the measurement band — the same capture reads THD+N
      8373&nbsp;% and SNR −38.5&nbsp;dB, which is arithmetically correct and describes nothing worth
      knowing. The removed voltage is recorded with the result, so the operating point is reported
      rather than lost.
    </p>

    <p>
      <strong>It filters before it resamples.</strong> A simulator runs at a far higher rate than
      the analysis needs, and simply thinning the samples would fold everything above the new
      Nyquist back into the audio band, where it would read as distortion the circuit does not have.
      Measured on a test signal, a component at 200&nbsp;kHz reappears at 27.5&nbsp;kHz at nearly
      full amplitude without the filter, and is 129&nbsp;dB down with it.
    </p>

    <h2 id="ac">A frequency response from an <code>.ac</code> sweep</h2>

    <p>
      An AC analysis is the quickest useful thing a simulator can tell you about an amplifier:
      where it rolls off, how much phase is left at the top of the band, and whether the feedback
      loop has any margin. It runs in a second or two where a transient run takes minutes, and the
      answer is exact rather than estimated from a windowed record. Import it on a
      <strong>Frequency response</strong> measurement and it draws on the Bode chart under the
      measured curve, with the Nyquist, Nichols, pole-zero and |H(s)| projections all working off
      it as they do off a chirp.
    </p>

    <h3>What to put in the schematic</h3>

    <p>
      One directive: <code>.ac dec 100 1 1Meg</code> — logarithmic spacing, 100 points per decade,
      then the range.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Part</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>dec</code></td>
          <td>
            Points spread evenly in <em>ratio</em>, which is how the chart draws them. Use this
            rather than <code>lin</code>: a linear sweep puts almost every point in its top decade,
            so the bottom of the band is drawn from a handful of them. The import says so if you do
            — but it reads it. A <code>lin</code> sweep that starts at
            <strong>0 Hz</strong> has that one point left out, with a warning: DC has no phase delay
            and no place on a logarithmic axis. The rest of the sweep is imported unchanged.
          </td>
        </tr>
        <tr>
          <td><code>100</code></td>
          <td>
            Points per decade, which is how closely a corner can be located — 100 is 2.3 % between
            points, 20 is 12 %, 5 is 58 %. Below about 20 the import warns.
          </td>
        </tr>
        <tr>
          <td>the range</td>
          <td>
            Go well past the band you care about in both directions. Corners outside the sweep
            cannot be found and read as clamped.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      <code>.options plotwinsize=0</code> and <code>numdgt=7</code> do nothing here. They are about
      how a transient waveform is stored, and an AC run has no waveform.
    </p>

    <h3>Pick a reference trace</h3>

    <p>
      The output trace on its own is the transfer function only if the simulator's AC source is
      exactly 1 — LTspice's <code>AC 1</code> default. Picking the <strong>input node</strong> as
      the reference divides one by the other, which is what a bench measurement does and what makes
      the answer the circuit's own gain. On the QSpice reference circuit the input sags to 0.9914 at
      1 kHz under its own loading, which is 0.075 dB of difference; the import warns when the
      reference varies by more than a tenth of a decibel.
    </p>

    <p>
      With a reference picked the result keeps three curves — the gain and both of the singles it
      came from — so the division can be undone and redone later. Without one it keeps the single
      gain curve.
    </p>

    <h3>What an AC run cannot tell you</h3>

    <p>
      <strong>An AC analysis is a small-signal linearisation about the operating point.</strong>
      The simulator finds the bias, linearises everything around it, and solves the resulting linear
      circuit at each frequency. That has two consequences worth being clear about:
    </p>

    <ul>
      <li>
        <strong>It says nothing about distortion, clipping or slew limiting.</strong> A circuit that
        sounds dreadful at real levels still shows a perfectly clean AC response. The transient
        import on an FFT measurement is what answers that question.
      </li>
      <li>
        <strong>The drive level does not exist.</strong> Every level gives the same curve, which is
        why the import offers no level control and the stored result records none.
      </li>
    </ul>

    <h3>There is no smoothing, deliberately</h3>

    <p>
      Fractional-octave smoothing exists to tame measurement noise, and a simulated curve has none
      — smoothing it would only throw detail away. Leaving it alone is also what lets the sweep be
      stored at full resolution, which is what makes the band and the bandwidth reference
      changeable afterwards: <strong>Re-analyse</strong> on the row re-runs the corner search over
      the stored curve without the file. Narrow the band and widen it again and the original
      corners come back.
    </p>

    <p>
      Two things a re-analysis cannot change, for the same reason as on the transient side: which
      traces were imported, and — if only one was — what to divide it by.
    </p>

    <h3 id="stepped">A <code>.step</code>ped sweep becomes one result per step</h3>

    <p>
      <code>.step param ra 22k 35k 1k</code> beside an <code>.ac</code> directive runs the sweep
      once per value and writes them all into one file. The import reads it: the dialog says how
      many sweeps the file holds and offers them as a list of tick boxes, all ticked, and each one
      you keep is stored as a <strong>result of its own</strong>.
    </p>

    <p>
      Separate results rather than one result holding fourteen curves, and that is the useful shape
      rather than a compromise: each appears on its own row in the History list, so you tick the two
      you want to compare, or delete the eight that were a dead end, or report on one. Three at a
      time can be shown over each other, which is the overlay limit everywhere in the app.
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>What you see</th>
          <th>Why</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Names like <code>… - ra=29000</code> from LTspice</td>
          <td>
            The step values are not in the <code>.raw</code> at all — the header says
            <code>stepped</code> and nothing more. LTspice writes one <code>.step ra=29000</code>
            line per step into the <code>.log</code> beside it, and that is where the names come
            from. Keep the log next to the raw file and the results name themselves.
          </td>
        </tr>
        <tr>
          <td>Names like <code>… - step 2 of 3</code> from QSpice</td>
          <td>
            QSpice prints the same lines to its console and writes no log file, so there is nothing
            on disk to read them from. The sweeps are numbered in the order they ran.
          </td>
        </tr>
        <tr>
          <td>Each result has its own corners</td>
          <td>
            Every sweep is analysed on its own — its own passband reference, its own ±1 dB and
            −3 dB corners, its own delay curves. That is the point of stepping: the figures are what
            you are comparing.
          </td>
        </tr>
      </tbody>
    </table>

    <h3>A stepped transient is read three ways</h3>

    <p>
      <code>.step param freq 1k 10k 1k</code> beside a <code>.tran</code> runs the whole transient
      once per tone, and <code>.step oct param amplitude 1m 500m 5</code> runs it once per drive
      level. What either <em>is</em> depends on what you want from it, so the measurement you
      import it on decides — and a step the screen cannot use is refused rather than drawn:
    </p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Import it on</th>
          <th>What you get</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>THD vs frequency</strong></td>
          <td>
            <strong>One sweep</strong>, each run a point. This is usually the one you want: a tone
            stepped across the band is a distortion-against-frequency curve written in another form,
            and reading it as a stack of spectra leaves you comparing eight charts by eye.
            <strong>Each point sits at the fundamental its own run's analysis located</strong>, so
            the step does not have to say what frequency it was — which is also why a QSpice run,
            which records its steps nowhere on disk, works exactly as well.
          </td>
        </tr>
        <tr>
          <td><strong>THD vs amplitude</strong></td>
          <td>
            <strong>One sweep</strong> again, but along the level axis: each run is a point at the
            level <em>it</em> measured, which is what a <code>.step</code> over the source's
            amplitude produces. Pick the drive node as the second trace and it is read as the
            <strong>Input voltage</strong> axis rather than as a second channel — an amplitude
            sweep's x is the level going in. Without it the <strong>Output voltage</strong> and
            <strong>Output power</strong> axes still work (power needs the Load on that screen),
            and the input axis repeats the output rather than inventing a drive.
          </td>
        </tr>
        <tr>
          <td><strong>FFT analysis</strong></td>
          <td>
            <strong>One result per run</strong>, each a full spectrum you can overlay, re-analyse at
            a different window or FFT size, and report on individually — everything a single
            imported transient gives you, once per step.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      The sweep keeps each point's spectrum as a preview, so clicking a point on the chart shows
      what it was measured from, exactly as a measured sweep does. What it cannot do is be
      re-analysed: a sweep stores its points as figures rather than samples, so there is nothing to
      recompute from — re-import if you want a different window or a different start time. The
      <strong>Re-analyse</strong> button is hidden there for that reason.
    </p>

    <p>
      Everything the sweep cannot know, it leaves out rather than inventing. There is no generator
      on this side of the schematic, so there is no drive level and no input-voltage axis; no load,
      so no power; no averaging and no noise pass. The settings a report prints say what produced
      the curve instead.
    </p>

    <p>
      Two things are refused rather than stored as a curve that looks like a measurement.
      <strong>A run with no tone in it</strong> — one that produced nothing, or whose tone falls
      outside the analysed band — is named, because what the peak search settles on instead is
      noise; widen the band, or untick that run. And <strong>runs that all measure the same
      frequency</strong>: if the step changes a component rather than the tone, there is no sweep
      axis at all, and the message points at the FFT screen, where each run becomes its own
      spectrum.
    </p>

    <p>
      <strong>A sweep sets its own measurement band.</strong> The x of these points is each run's
      own tone, so the band is the window those tones have to fall inside rather than a preference —
      and the bench's 20 Hz – 20 kHz is the wrong window for a <code>.step</code> list that runs
      from 10 Hz to 40 kHz. Pick a stepped file on a sweep measurement and the band comes up as
      wide as the file can carry: from one bin (never below 1 Hz) up to 100 kHz, or to whatever the
      longest FFT the run supports can reach. The FFT size moves with it, because a higher analysis
      rate is the only thing a larger FFT buys. Both are still yours to change.
    </p>

    <p>
      One thing worth knowing if you sweep the bottom of the band: the fundamental search normally
      starts at 200&nbsp;Hz, to stop mains hum at 50 or 100&nbsp;Hz being mistaken for the signal.
      A simulation has no hum, so an import lowers that to the bottom of the analysed band — which
      is what lets a step at 50&nbsp;Hz be measured at 50&nbsp;Hz instead of locking onto whatever
      sits above it.
    </p>

    <h2 id="scope">A waveform on the oscilloscope</h2>

    <p>
      On an oscilloscope measurement the same transient run is kept as a <strong>waveform</strong>
      rather than analysed into anything. It lands in <strong>History</strong> like a saved capture
      and is drawn the same way: tick it and it appears under the live trace as a reference, cut to
      the window on screen and placed by time.
    </p>

    <p>
      <strong>t&nbsp;=&nbsp;0 is put where this screen's trigger fires.</strong> A simulation has no
      trigger of its own, so the import runs the scope's — the level as it stands on the chart, the
      hysteresis and the source from the trigger panel, the slope from the saved settings — over the
      chosen trace and puts t&nbsp;=&nbsp;0 on the first crossing after <strong>Start</strong>. The
      simulated waveform then sits on the same instant of the cycle as the capture it is compared
      with. Three things about it:
    </p>

    <ul>
      <li>
        <strong>The trace is triggered with its own mean removed</strong>, the way the analyzer's
        AC-coupled inputs see a signal. A plate node at 250&nbsp;V would otherwise never cross a
        0.1&nbsp;V trigger level. The stored samples keep their DC — the chart removes the mean for
        display anyway, and the CSV is the node's real voltage.
      </li>
      <li>
        <strong>A level the run never crosses falls back to the run's own 50&nbsp;% level</strong>,
        and a flat trace puts t&nbsp;=&nbsp;0 at the start of the window. Either says so in the
        result's notes. A pulse-width, window, dropout or runt trigger is used as a plain edge at its
        level and slope; a math or stimulus source as the left trace.
      </li>
      <li>
        <strong>It is kept at the simulator's own rate</strong> — the median timestep, as for the
        spectrum — not decimated to 48–192&nbsp;kS/s, so an edge, ringing or overshoot is there as
        simulated. A waveform holds at most 4&nbsp;194&nbsp;304 samples a channel, which at 1&nbsp;MHz
        is 4.2&nbsp;s; the dialog opens on the whole run where it fits and on the end of it where it
        does not, and says how long a window can be.
      </li>
    </ul>

    <p>
      There is nothing to re-analyse — the samples are the whole result — and, like every
      reference, nothing is measured off it on screen.
    </p>

    <h2>What is refused, and why</h2>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>File</th>
          <th>What happens</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Too coarsely stepped for the band</td>
          <td>
            Refused, naming <code>.options plotwinsize=0</code> (LTspice) or a maximum timestep
            (QSpice). See above for what it costs.
          </td>
        </tr>
        <tr>
          <td>An <code>.op.raw</code> or <code>.qopraw</code></td>
          <td>
            Refused: that is the operating-point file the simulator writes beside every run, and it
            holds one solution rather than a waveform.
          </td>
        </tr>
        <tr>
          <td>An <code>.ac</code> run</td>
          <td>
            Refused <em>here</em>, and the message says where it belongs: it is a frequency response
            rather than a waveform, so it imports on a <strong>Frequency response</strong>
            measurement instead. See below.
          </td>
        </tr>
        <tr>
          <td>A run whose tone is outside the band, or on a frequency another run already read</td>
          <td>
            <strong>Left out, not refused.</strong> A <code>.step</code> that runs past the band
            takes every run up there with it, and one bad step must not throw away fifty good ones.
            The dialog stays open afterwards and names what it dropped — and so does the stored
            result, so a sweep that is not the whole file can say which runs are missing. Only a
            file with fewer than two usable runs is refused.
          </td>
        </tr>
        <tr>
          <td>Runs that all sit at one level, on <strong>THD vs amplitude</strong></td>
          <td>
            Refused: a <code>.step</code> over a component value plays every run at the same drive,
            so the points would stack on one x. The span has to be at least a decibel over the whole
            set — which an amplifier compressing at the top of its range still clears, so the most
            interesting point of the curve is never thrown away.
          </td>
        </tr>
        <tr>
          <td>A transient with no <code>.step</code>, on <strong>THD vs frequency</strong></td>
          <td>
            Refused: one run is one point, and a curve needs at least two. The dialog says so and
            names the screen that does take it — import it on an <strong>FFT analysis</strong>
            measurement, where it becomes one spectrum, or add
            <code>.step param freq 50 5050 100</code> to the schematic and sweep the tone.
          </td>
        </tr>
        <tr>
          <td>LTspice's own FFT export</td>
          <td>
            Refused: it is already a spectrum, windowed by LTspice. Import the transient run itself
            so the window and the resolution are this app's to choose.
          </td>
        </tr>
        <tr>
          <td>A <code>.step</code>ped transient run</td>
          <td>
            Refused: several runs sit in one file with the time axis restarting, and this import
            reads one waveform. A stepped <code>.ac</code> run <em>is</em> read — see
            <a href="#stepped">below</a>.
          </td>
        </tr>
        <tr>
          <td>A <code>.dc</code>, <code>.noise</code> or <code>.tf</code> run</td>
          <td>
            Refused, echoing the run's own name back. No screen here takes one.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>The same sweep as an impedance</h2>

    <p>
      Open the file on an <strong>Impedance</strong> measurement instead and it is read as ohms: one
      node voltage divided by the current through the source driving it, at every frequency the
      simulator solved. A modelled driver, crossover or output transformer then draws under the
      measured one, and the resonance readout and the component fit work off it exactly as they work
      off a bench curve.
    </p>

    <p>
      The schematic has to <em>save</em> a current for this. LTspice saves everything by default; if
      you have a <code>.save</code> line, add the source's current to it:
    </p>

    <p><code>.save V(spk) I(V1)</code></p>

    <table class="manual-wrap">
      <thead>
        <tr>
          <th>Control</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Voltage across it</td>
          <td>
            The node the source drives — the top of the thing being measured. The form
            opens on one whose name says so (<code>in</code>, <code>dut</code>,
            <code>load</code>, <code>spk</code>…), or on the first voltage where nothing is
            named helpfully.
          </td>
        </tr>
        <tr>
          <td>Current through it</td>
          <td>
            Normally the source's own, <code>I(V1)</code>, which is what the form opens on.
            Both are required, which removes an
            assumption rather than adding work: with a 1&nbsp;A source the current column is a
            constant 1, so picking it <em>is</em> the "read the voltage as ohms" shortcut.
          </td>
        </tr>
        <tr>
          <td>Current direction</td>
          <td>
            A source's current flows into its own <strong>+</strong> terminal, so V/I usually comes
            out half a turn round — a flat 6.8&nbsp;Ω load reading −6.8&nbsp;Ω at 180°, which is the
            same signature a swapped bench fixture gives. <strong>Automatic</strong> flips it when
            most of the curve has a negative real part, which no passive one-port can have, and
            says so in a warning. The other two settings are there if you disagree.
          </td>
        </tr>
      </tbody>
    </table>

    <p>
      <strong>There is no fixture, and the stored settings say so</strong> — no reference resistor,
      no open or short standard, no drive level. A division of two solved quantities needs none of
      them, so those rows carry zeros rather than figures that would describe a bench run that never
      happened, and a report on the result prints what produced it instead.
    </p>

    <p>
      <strong>Re-analyse</strong> on the row changes the current direction afterwards, and that is
      the whole list of what it can change — negating an impedance leaves the magnitude untouched
      and moves the phase half a turn, so the stored curve can be turned back over without the file,
      where a band or a reference level is not something an impedance curve has at all. Which two
      traces were divided is settled at import, because the other columns are not read; re-import if
      one of them was the wrong pick.
    </p>

    <p>
      And the usual caveat applies with force — an AC analysis is a linearisation, so a driver's
      impedance rise with excursion, a core's saturation and an inductor going non-linear at power
      are all absent from it.
    </p>

    <h2>A current trace on a response measurement</h2>

    <p>
      Branch currents can be imported there too and are measured correctly, but they are in amps:
      their levels are dB relative to 1&nbsp;A, while the chart's axis and the noise-density figures
      are written for volts. Read the shape and the relative figures, not the absolute levels. The
      dialog says so when a current trace is chosen. To get <em>ohms</em> rather than amps, use the
      impedance import above.
    </p>
  </div>
</template>
