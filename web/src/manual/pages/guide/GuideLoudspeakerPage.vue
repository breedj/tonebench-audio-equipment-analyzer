<script setup lang="ts">
import { useManual } from '../../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Measuring a loudspeaker</h1>

    <p>
      This measures a loudspeaker's <strong>impedance</strong> — how hard it is for an amplifier to
      drive, and how that changes with frequency. It needs one resistor and two clip leads, it is
      completely safe, and it tells you a surprising amount: the resonance, whether the cabinet is
      sealed or ported, and roughly what the driver's parameters are.
    </p>
    <p>
      It is not an acoustic measurement. You are measuring the loudspeaker electrically, not the sound
      it makes, so the room is irrelevant and no microphone is involved. It is quiet, too — the speaker
      will make only a faint sweep.
    </p>

    <h2>Why the analyzer needs a resistor</h2>
    <p>
      The analyzer can only measure voltages. So you put a resistor in series between its output and
      the loudspeaker, and measure the voltage at both ends of that resistor: one input above it, one
      input below it. Since you know the resistor's value, the loudspeaker's impedance falls out of the
      comparison. That is all the fixture is — one resistor, three connections.
    </p>
    <ul>
      <li><strong>OUT L+</strong> to one end of the resistor.</li>
      <li>
        One input (say <strong>IN L+</strong>) to that same end — the generator side.
      </li>
      <li>
        The other input (<strong>IN R+</strong>) to the resistor's far end, where the loudspeaker
        connects.
      </li>
      <li>The loudspeaker from that far end back to ground — the outside of any BNC.</li>
      <li>Shorting plugs in <strong>IN L−</strong> and <strong>IN R−</strong> as always.</li>
    </ul>
    <p>
      The full manual's
      <button type="button" class="manual-link" @click="showPage('wiring-impedance')">
        Wiring: the impedance fixture
      </button>
      page draws all of this, including how to build the fixture on a bit of board so it stays
      reliable.
    </p>
    <p>
      <strong>Which resistor?</strong> Anything from about 10 Ω to 100 Ω works. Nearer the impedance
      you expect is better — 27 Ω is a good choice for an 8 Ω speaker. Measure the resistor with a
      meter and type <em>that</em> value into the app, not the value printed on it: the answer is
      directly proportional to it, so a 5 % error in the resistor is a 5 % error in every ohm you
      report. At these tiny drive levels a quarter-watt resistor is plenty.
    </p>
    <p>
      In the settings, set <strong>Reference channel</strong> to whichever input is on the
      <em>generator</em> side of the resistor. Getting this backwards is the single most common
      mistake, and it gives obviously silly answers — negative ohms, or a flat line at the resistor's
      own value. The app now notices and says so.
    </p>

    <div class="manual-note">
      <p>
        Disconnect the loudspeaker from its amplifier first, and measure it on its own. Leave the
        speaker standing where it normally does: its resonance depends on the cabinet, and a driver
        lying on the bench measures differently from one screwed into a box.
      </p>
    </div>

    <h2>Calibrate first — it takes a minute</h2>
    <p>
      Two quick runs before the real one, both at a <strong>calibration level of 0 dBV</strong> (the
      panel has its own level for this, deliberately louder than the measurement):
    </p>
    <ol>
      <li>
        <strong>Open</strong> — nothing connected where the loudspeaker goes. This measures the small
        difference between the analyzer's two inputs and divides it out. Skip it and a plain resistor
        will appear to have reactance it does not have.
      </li>
      <li>
        <strong>Short</strong> — a wire where the loudspeaker goes. This measures your clip leads, which
        are then subtracted. On a 4 Ω driver a tenth of an ohm of lead is a 2.5 % error, so it is worth
        the minute.
      </li>
    </ol>
    <p>
      Both are stored with the measurement, so you do this once per fixture, not once per speaker.
    </p>

    <h2>Then measure</h2>
    <p>
      Connect the loudspeaker, set the level to something gentle such as <strong>−20 dBV</strong>, and
      press <strong>Run</strong>. A chirp sweep takes a couple of seconds.
    </p>

    <h2>Reading the curve</h2>
    <table class="manual-wrap">
      <thead>
        <tr>
          <th>On the chart</th>
          <th>What it is</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The lowest flat part, usually 5–7 Ω</td>
          <td>
            The voice coil's own resistance — <strong>Re</strong> in the readings. This is why an
            "8 ohm" speaker measures 6 Ω with a multimeter.
          </td>
        </tr>
        <tr>
          <td>A tall peak in the bass</td>
          <td>
            Resonance — <strong>fs</strong>. The driver and the air in the box bouncing against each
            other. 30–60 Hz is typical for a small box.
          </td>
        </tr>
        <tr>
          <td>A steady rise towards the treble</td>
          <td>The voice coil behaving as the coil of wire it is. Entirely normal.</td>
        </tr>
        <tr>
          <td>Wiggles in the middle</td>
          <td>The crossover, and the other drivers it connects.</td>
        </tr>
        <tr>
          <td><strong>Two</strong> bass peaks with a dip between them</td>
          <td>
            A ported (bass-reflex) cabinet. The dip is roughly the port's tuning frequency. A sealed
            box has one peak.
          </td>
        </tr>
      </tbody>
    </table>
    <p>
      Underneath, the readings panel lists <strong>fs</strong>, <strong>Zmax</strong>,
      <strong>Re</strong> and the three Q figures (<strong>Qms</strong>, <strong>Qes</strong>,
      <strong>Qts</strong>) that describe how heavily damped the resonance is.
    </p>
    <p>
      <strong>If the app finds two comparable peaks it deliberately shows none of those figures</strong>
      and says why instead. They are only meaningful for a single resonance; computed from one peak of a
      ported pair they come out arithmetically correct and physically nonsense. A real measurement of a
      ported Jamo 504 on this bench read peaks of 12.2 Ω at 38 Hz and 14.4 Ω at 104 Hz with a 6.3 Ω dip
      at 63 Hz between them, from which the single-peak arithmetic claimed a Qts of 2.76 — a figure no
      driver has ever had.
    </p>

    <h2>Going further: Mms, Vas and Bl</h2>
    <p>
      Set <strong>Device under test</strong> to <strong>Loudspeaker</strong> and the readings explain
      the driver in Thiele-Small terms. Three of the figures a box-design program asks for — the
      moving mass <strong>Mms</strong>, the air volume <strong>Vas</strong> and the motor strength
      <strong>Bl</strong> — need a second measurement:
    </p>
    <ol>
      <li>Take the driver out of its box and lay it face up. Set <strong>Smoothing</strong> to <strong>None</strong>.</li>
      <li>Measure it and save the result ("free air").</li>
      <li>
        Stick a weighed mass to the cone around the dust cap — coins or Blu-Tack, 10–20 g for a
        6.5-inch woofer — and measure again without moving anything else. Save that too.
      </li>
      <li>
        Tick the free-air result in History so both curves are on the chart, then type the mass and
        the cone's diameter into the <strong>Added mass</strong> section under the readings.
      </li>
    </ol>
    <p>
      The
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      chapter explains every figure, the settings to use and how accurate the result is.
    </p>

    <h2>What it is good for</h2>
    <ul>
      <li>
        <strong>Checking a driver is alive and the right one</strong> — a blown voice coil reads open, a
        shorted one reads far too low.
      </li>
      <li>
        <strong>Finding the box tuning</strong> before you start fiddling with port lengths or stuffing.
      </li>
      <li>
        <strong>Seeing what your amplifier has to drive.</strong> An impedance that dips to 3 Ω
        somewhere is a real load on a valve amplifier.
      </li>
      <li>
        <strong>Matching a pair</strong> — measure both and overlay them. Two speakers that should be
        identical usually are, and when they are not, you have found something.
      </li>
    </ul>

    <p>
      The same screen measures capacitors and inductors, with readings to match, and the full manual's
      <button type="button" class="manual-link" @click="showPage('impedance')">Impedance</button>
      chapter covers those, the calibration in detail, and what to do when a number looks wrong.
    </p>
  </div>
</template>
