<script setup lang="ts">
import { useManual } from '../useManual'

const { showPage } = useManual()
</script>

<template>
  <div>
    <h1>Using a sound card</h1>

    <p>
      A sound card can be the analyzer instead of a QA403. It is a <em>calibrated</em> instrument,
      not a fallback: once both calibration steps below have run, every level it reports is a
      voltage, and every measurement in the app works against it. The audience is anyone who has
      built an analog front-end — a buffer, a divider, an attenuator board — around a card.
    </p>

    <p class="manual-callout">
      <strong>Before it can measure anything, it needs calibrating.</strong> Jump straight to
      <a href="#calibration">Calibrating the card</a> if the card is already chosen.
    </p>

    <h2>Choosing it</h2>
    <p>
      The <strong>Analyzer</strong> dropdown in the status bar offers <strong>Sound card</strong>
      beside the QA40x and the simulator, live, with no restart. Selecting it puts a
      <strong>cogwheel</strong> next to the dropdown, which opens the sound-card settings — that
      button is where everything on this page happens, and it is there before a card has been
      chosen, because choosing one is the first thing to do.
    </p>

    <h3>What replaces the attenuator controls</h3>
    <p>
      With a sound card selected the <strong>Ranging</strong>, <strong>Attenuation</strong> and
      <strong>Output range</strong> controls disappear. They have nothing to offer: a card has one
      fixed full scale on each side, where a QA403 has an eight-step input ladder and a four-step
      output one. What remains is the <strong>Ext. gain</strong> badge, which every analyzer has —
      see <button type="button" class="manual-link" @click="showPage('getting-started')">Getting
      started</button> for the control itself.
    </p>
    <p>
      On this bench that badge is the only thing describing the signal path, and it matters more
      here than on a QA403: a card has no input attenuator to save a measurement, so the front-end
      you built is the whole of your headroom. A 10:1 divider is <strong>−20 dB</strong>, or
      <strong>×0.1</strong>.
    </p>
    <p class="manual-callout">
      <strong>The card's figures are its own.</strong> They are remembered separately from the
      QA403's, because they are different benches — your card's front-end is not in front of the
      QA403's BNCs — and switching analyzers swaps which pair applies. The panel names the bench it
      is writing to, so there is no doubt which one a number landed on.
    </p>

    <h2>Picking the card</h2>
    <p>
      The <strong>Sound card</strong> dropdown comes first, and it lists <em>cards</em> rather than
      devices: one entry per physical interface, under the best <em>host API</em> — the driver family
      the card is reached through — that can drive it. The order is deliberate: the ones that reach
      the hardware come first, the ones that resample last.
    </p>
    <p>
      Only the host APIs a measurement can be believed through are offered, and each card appears
      <em>once</em>: an interface with an ASIO driver is listed as ASIO rather than four times over.
      On a typical machine that is the difference between four entries and thirty — the same card
      reached through MME, DirectSound, WASAPI and WDM-KS is four list entries for one piece of
      hardware, and three of them are worse than the fourth.
    </p>
    <p class="manual-callout">
      <strong>One kind of device is never offered as an input: a playback endpoint's
      loopback.</strong> Windows exposes one beside every playback device so an app can record what
      is being played to it, and it looks exactly like a recording device — it has input channels and
      no output channels. It is not one: what it captures is the digital stream on its way to that
      device, taken after the Windows mixer and before the converter, so there is no analog input
      anywhere in it and it cannot hear what the analyzer plays. Offered, it was selectable as the
      input for a DAC that has no inputs at all. A card's <em>own</em> hardware loopback — the MOTU's
      internal mix bus, say — is a real input and is still listed.
    </p>
    <p>
      <strong>On a split with a card on each half there is one exception, and it is the only one:</strong>
      a card that has an ASIO driver is listed <em>twice</em>, once under ASIO and once under
      WASAPI. That is because <a href="#two-asio">at most one half of a split may be ASIO</a>, so
      one of the two cards has to be moved — and the entry it has to be moved to is exactly the one
      the single-entry rule above would hide. It is not a reason to prefer the WASAPI entry: pick it
      for whichever of the two cards you mind least, and leave the better converter on ASIO. A card
      with no ASIO driver is unaffected, and so is a bench built from one card.
    </p>
    <p>
      <strong>Advanced</strong>, beside <strong>Refresh</strong>, shows the unfiltered list: every
      host API, one entry per interface within each, with the count it adds in brackets. It is there
      for the case the table below describes — a card with no ASIO driver whose WASAPI exclusive mode
      is refused, which leaves WDM-KS as its only honest path. Turning it off again moves the
      selection back onto the same hardware under the better host API rather than clearing it. A card
      already saved under a hidden host API keeps working and opens the dialog with Advanced already
      on, so it never appears to have vanished.
    </p>
    <p>
      Choosing a card is what fills the <strong>Input</strong> and <strong>Output</strong> lists, and
      they only ever offer that card's own devices — which is how both directions are guaranteed to
      be one piece of hardware, and therefore <a href="#duplex">one clock</a>. Where the card has
      only one device on a side, as an ASIO card does, that list is not shown at all: there is
      nothing to choose.
    </p>
    <h3>What a host API actually is</h3>
    <p>
      They are not five different ways of reaching a card — they are five depths into the same one.
      Everything below ends at the same WDM driver; what differs is how much of Windows sits in
      between.
    </p>

    <figure class="manual-figure">
      <svg
        viewBox="0 0 540 215"
        role="img"
        aria-label="Five horizontal lanes, one per host API, from the app on the left to the card on the right. MME and DirectSound pass through a shim, the endpoint, the mixer, kernel streaming and the driver. WASAPI shared skips the shim. WASAPI exclusive also skips the mixer. WDM-KS enters at kernel streaming. ASIO goes straight to the vendor driver."
      >
        <!-- column captions -->
        <text x="140" y="20" text-anchor="middle" class="muted">shim</text>
        <text x="205" y="20" text-anchor="middle" class="muted">endpoint</text>
        <text x="300" y="20" text-anchor="middle" class="muted">mixer + APOs</text>
        <text x="390" y="20" text-anchor="middle" class="muted">KS</text>
        <text x="460" y="20" text-anchor="middle" class="muted">driver</text>
        <text x="510" y="20" text-anchor="middle" class="muted">card</text>

        <!-- MME / DirectSound: everything -->
        <text x="108" y="50" text-anchor="end">MME / DirectSound</text>
        <line x1="112" y1="46" x2="117" y2="46" />
        <rect x="117" y="37" width="46" height="18" />
        <line x1="163" y1="46" x2="177" y2="46" />
        <rect x="177" y="37" width="56" height="18" />
        <line x1="233" y1="46" x2="254" y2="46" />
        <rect x="254" y="37" width="92" height="18" />
        <line x1="346" y1="46" x2="373" y2="46" />
        <rect x="373" y="37" width="34" height="18" />
        <line x1="407" y1="46" x2="435" y2="46" />
        <rect x="435" y="37" width="50" height="18" />
        <line x1="485" y1="46" x2="510" y2="46" />
        <circle cx="510" cy="46" r="3.5" class="node" />

        <!-- WASAPI shared: no shim -->
        <text x="108" y="82" text-anchor="end">WASAPI shared</text>
        <line x1="112" y1="78" x2="177" y2="78" />
        <rect x="177" y="69" width="56" height="18" />
        <line x1="233" y1="78" x2="254" y2="78" />
        <rect x="254" y="69" width="92" height="18" />
        <line x1="346" y1="78" x2="373" y2="78" />
        <rect x="373" y="69" width="34" height="18" />
        <line x1="407" y1="78" x2="435" y2="78" />
        <rect x="435" y="69" width="50" height="18" />
        <line x1="485" y1="78" x2="510" y2="78" />
        <circle cx="510" cy="78" r="3.5" class="node" />

        <!-- WASAPI exclusive: the mixer is bypassed -->
        <text x="108" y="114" text-anchor="end">WASAPI exclusive</text>
        <line x1="112" y1="110" x2="177" y2="110" />
        <rect x="177" y="101" width="56" height="18" />
        <line x1="233" y1="110" x2="373" y2="110" />
        <rect x="373" y="101" width="34" height="18" />
        <line x1="407" y1="110" x2="435" y2="110" />
        <rect x="435" y="101" width="50" height="18" />
        <line x1="485" y1="110" x2="510" y2="110" />
        <circle cx="510" cy="110" r="3.5" class="node" />

        <!-- WDM-KS: straight into the filter graph -->
        <text x="108" y="146" text-anchor="end">WDM-KS</text>
        <line x1="112" y1="142" x2="373" y2="142" />
        <rect x="373" y="133" width="34" height="18" />
        <line x1="407" y1="142" x2="435" y2="142" />
        <rect x="435" y="133" width="50" height="18" />
        <line x1="485" y1="142" x2="510" y2="142" />
        <circle cx="510" cy="142" r="3.5" class="node" />

        <!-- ASIO: the vendor's own driver, nothing of the Windows stack -->
        <text x="108" y="178" text-anchor="end">ASIO</text>
        <line x1="112" y1="174" x2="435" y2="174" />
        <rect x="435" y="165" width="50" height="18" />
        <line x1="485" y1="174" x2="510" y2="174" />
        <circle cx="510" cy="174" r="3.5" class="node" />

        <text x="112" y="205" class="muted">A box is a stage the audio passes through; a bare line is one it skips.</text>
      </svg>
      <figcaption>
        The same hardware, five depths in. ASIO's driver is the manufacturer's own rather than the
        WDM one the other four share, which is why it is the only lane that leaves the Windows audio
        stack entirely.
      </figcaption>
    </figure>

    <p>
      That picture is the whole argument. Every stage in it either resamples, applies gain, or adds
      something that is not your DUT — so the fewer boxes a lane passes through, the less of Windows
      is in the measurement.
    </p>

    <table>
      <thead>
        <tr>
          <th>Host API</th>
          <th>Resamples?</th>
          <th>Bit-exact</th>
          <th>Latency</th>
          <th>Duplex</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>MME</strong></td>
          <td>yes, always</td>
          <td>no</td>
          <td>50–200 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>DirectSound</strong></td>
          <td>yes, always</td>
          <td>no</td>
          <td>20–60 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>WASAPI shared</strong></td>
          <td>yes, to the mixer's rate</td>
          <td>no</td>
          <td>10–30 ms</td>
          <td>two independent streams</td>
        </tr>
        <tr>
          <td><strong>WASAPI exclusive</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>3–10 ms</td>
          <td>two endpoints, one card's clock</td>
        </tr>
        <tr>
          <td><strong>WDM-KS</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>1–5 ms</td>
          <td>two KS filters, often refused</td>
        </tr>
        <tr>
          <td><strong>ASIO</strong></td>
          <td>no</td>
          <td>yes</td>
          <td>1–3 ms</td>
          <td><strong>one device, one clock</strong></td>
        </tr>
      </tbody>
    </table>

    <h3>What decides it</h3>
    <p>Four things, in the order they hurt:</p>
    <ol>
      <li>
        <strong>Hidden resampling.</strong> The disqualifier. The three lanes that pass through the
        mixer accept <em>any</em> rate because they resample to whatever the converter is really
        running at — so the rate you think you measured at is not the rate the ADC clocked at, your
        frequency axis is wrong by an unknown ratio, and the resampler's own filter sits in the
        response you are trying to measure. The tell is that these never refuse a rate; a bit-exact
        path refuses the ones the hardware cannot do.
      </li>
      <li>
        <strong>Things in the path that are not your DUT.</strong> The shared mixer applies the
        volume slider, and <em>Enhancements</em>, <em>Loudness Equalization</em> and vendor EQ are
        inserted alongside it. A mixer left at 0.8 gain reads as 1.9 dB of DUT loss.
      </li>
      <li>
        <strong>One clock for capture and playback.</strong> See
        <a href="#duplex">why that matters</a> — this is what ASIO alone guarantees.
      </li>
      <li>
        <strong>Latency.</strong> Matters least here. Records are seconds long, so a 60 ms buffer
        costs nothing; it is on the list only because high latency usually travels with a mixed path.
      </li>
    </ol>

    <p class="manual-callout">
      <strong>ASIO4ALL is not ASIO.</strong> It is a wrapper presenting an ASIO interface over
      WDM-KS, so you get the API's shape without the vendor's clocking — the bottom lane's label on
      the second-from-bottom lane's path. If a card offers only ASIO4ALL, treat it as WDM-KS. It is
      supported, and two things about it surprise people: it appears in the
      <strong>Sound card</strong> list under its own name, <strong>ASIO4ALL v2</strong>, and not
      under the card's — so look for that rather than for the interface — and it reports no channels
      at all until the card is ticked in its own control panel, which is the same thing as not being
      there. Open that panel from any other audio application, enable the card's input and output,
      and restart Tonebench.
    </p>

    <h3>Which to pick</h3>
    <table>
      <thead>
        <tr>
          <th>Host API</th>
          <th>Use it?</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>ASIO</strong></td>
          <td>
            Yes, and on Windows effectively always. It is the only one that presents a card as a
            single full-duplex device, which is what a measurement needs — see
            <a href="#duplex">why that matters</a>. It also gives the card's true sample rates and
            the lowest latency. Needs the manufacturer's ASIO driver installed.
          </td>
        </tr>
        <tr>
          <td><strong>WASAPI</strong></td>
          <td>
            Yes, for a card with no ASIO driver — and always in exclusive mode, which the app always
            requests. In shared mode Windows pins the card to the mixer's rate and resamples silently
            — measured on one interface, shared mode offered only 48 kHz while exclusive gave 44.1,
            48, 96 and 192 kHz. Needs <em>Allow applications to take exclusive control</em> left
            ticked in Windows' own sound settings for that device.
          </td>
        </tr>
        <tr>
          <td><strong>WDM-KS</strong></td>
          <td>
            Hidden unless <strong>Advanced</strong> is ticked. Kernel streaming is unmixed and
            honest, and the lowest-latency of the Windows stack — but it does not always allow a
            duplex stream, and its device names carry no interface name at all
            (<code>In 1-2 (In 1-2)</code>), so the app cannot tell which input belongs with which
            output. That is the one guarantee <a href="#duplex">picking the card first</a> exists to
            make, and latency buys nothing on records seconds long, so WASAPI exclusive is preferred
            wherever it works. Reach for this when it does not.
          </td>
        </tr>
        <tr>
          <td><strong>DirectSound</strong>, <strong>MME</strong></td>
          <td>
            No — hidden unless <strong>Advanced</strong> is ticked. Both accept any rate by
            resampling in software, so the rate they report is not the
            rate the converter ran at. The dialog warns if you pick one.
          </td>
        </tr>
      </tbody>
    </table>

    <h3 id="duplex">Input and output are one interface</h3>
    <p>
      <strong>A sound card bench is a single physical interface</strong> — both directions of one
      card, or just its input, or just its output. That is the rule rather than a recommendation,
      and the reason is the clock: the analyzer plays and records at the same time, and the two must
      run on <em>one</em>. Two separate cards run on two, and the drift between them is not reported
      as a fault — it is reported as DUT response. The frequency-response measurement is especially
      exposed, because it rests on the played sweep being exactly one period of the analysis record;
      a drifting clock breaks that silently.
    </p>
    <p>
      Under ASIO the whole card is one device and the question does not arise. Under the other host
      APIs Windows splits a card into a separate input device and output device, so you pick both —
      from that one card's own devices, which is what the single <strong>Sound card</strong>
      dropdown above them guarantees. There is no second card dropdown here, and that is the rule
      rather than a simplification: two interfaces is a different analyzer.
    </p>
    <p>
      A pair naming two interfaces can still <em>arrive</em> — from a document saved before that
      narrowing, or from a split that played through another card, which writes its own half into
      this same card document. It is refused when the bench is opened, with a message naming the
      analyzer that does measure it, and the dialog opens with no card selected and says which two
      are stored. Pick one and both directions follow it.
    </p>
    <p>
      <strong>Two <em>host APIs</em> are refused the same way, even for one card.</strong> A single
      duplex stream cannot span two of them — the audio library turns the combination down before a
      rate is ever tried — so an input under WASAPI against an output under ASIO is refused whether
      they are one interface or two. Where they are one, the dialog brings them onto a host API that
      carries both sides of that interface and nothing is said; where that is impossible, pick a
      host API both ends offer.
    </p>
    <p>
      Where the names cannot settle it the bench opens and you get a warning instead. That is
      WDM-KS, whose device names carry no interface name at all — <em>In 1-2 (In 1-2)</em> against
      <em>Out 1-2 (Out 1-2)</em> — so a correct pairing there is indistinguishable from a wrong one,
      and refusing would make the whole host API unusable on hardware where it is the best choice.
    </p>
    <p class="manual-callout">
      <strong>Two interfaces is a different analyzer, not a mode of this one.</strong> A
      playback-only DAC against a capture-only ADC, or any two cards, is
      <strong>Split (two devices)</strong> with a card on each half: it opens a stream per card, so
      the two clocks never share a buffer and each may even run at its own sample rate. On that
      bench this same dialog is titled <strong>Split devices</strong> and its two card dropdowns
      name the <em>devices</em> — the QA40x and the simulator beside the cards — so both halves are
      chosen in one place; everything below them works exactly as it does here. See
      <button type="button" class="manual-link" @click="showPage('split-device')">Split (two devices)</button>.
    </p>

    <p>
      <strong>A card that carries one direction gets one calibration step.</strong> A playback-only
      DAC has <em>Full scale output</em> and nothing else; a capture-only ADC has
      <em>Full scale input</em> and nothing else. The dialog says so where the card has no device on
      a side, rather than leaving the row blank — and the rates it reports are that one device's,
      probed as the one stream it will be opened on.
    </p>

    <h3 id="two-asio">Two cards cannot both be ASIO</h3>
    <p>
      This used to be a rule about a two-card bench set up here, and that bench is now a
      <strong>Split</strong>. The limit itself has not gone anywhere: <strong>at most one half
      of a split may be an ASIO card</strong>, because ASIO allows one driver open per process
      whatever the sample rate, so a pair of them is refused before a rate is ever considered.
      The way out is to move one card to <strong>WASAPI</strong>, which this app always opens in
      exclusive mode, and leave the better converter on ASIO. It is explained on
      <button type="button" class="manual-link" @click="showPage('split-device')">Split (two devices)</button>.
    </p>
    <p>
      Both halves of that are in the dialog, so neither has to be worked out. The two device
      dropdowns offer each ASIO card's WASAPI entry beside its ASIO one whenever the bench is a
      split with a card on each half, so the move is one pick and does not need <strong>Advanced</strong>. And a
      pair that is still two ASIO cards says so in red, naming both and what to do — it has to,
      because nothing else on that screen can tell: each card is probed on its own, both answer with
      a healthy list of rates, and without the message the first sign that the bench cannot be opened
      is <strong>Connect</strong> failing. While it is on screen the settings are not applied and the
      calibration steps are turned off, since the analyzer they would measure cannot be opened.
    </p>

    <h3>Channel pairs</h3>
    <p>
      A card with more than two channels on a side offers a <strong>channel pair</strong> dropdown:
      1/2, 3/4, and so on. Under ASIO this selects within the one device. Under WASAPI or WDM-KS the
      pairs are usually separate <em>devices</em> instead, so you pick them in the device lists.
    </p>

    <h3>Sample rates</h3>
    <p>
      There is nothing to set. Every time the choice of card, device or channel pair changes, the
      app probes the hardware — in the mode it actually opens it in — for the rates it measures at,
      <strong>44.1, 48, 88.2, 96, 176.4, 192, 384 and 768 kHz</strong>, and keeps whichever of them
      the card accepts.
    </p>
    <p>
      <strong>One row per stream the bench opens.</strong> One card carrying both directions opens
      one stream, so the two devices have to agree and there is a single
      <em>Sample rates</em> row — the pairing's. A split with a card on each half opens a stream per
      card, so there are two rows, <em>Input rates</em> and <em>Output rates</em>, and they need not
      overlap: the analysis rate is the capturing card's and the generator keeps a list of its own.
      Where they share nothing at all the dialog says so, because the split's own
      <em>Follow the capture rate</em> then has no rate to follow.
    </p>
    <p class="manual-callout">
      <strong>The row shows what was <em>accepted</em>, not what the card can do.</strong> A rate
      missing from it was refused by the driver; a rate outside that list of eight was never asked
      for. Until 2026-11-13 the list stopped at 192 kHz, which is how a USB DAC that goes to 768
      came to report “48, 96 and 192 kHz” as though that were its own ceiling. Hover the row and it
      says which it is.
    </p>
    <p>
      Those eight are two families — 48 kHz and its doublings, and 44.1 kHz and its doublings — and
      the distinction only matters on a <strong>split</strong> bench, where the generating and
      capturing halves can be in different ones. There, a chirp or noise run is refused and the
      tone-based measurements and the stepped sine are not; a single card runs one rate at a time
      and never meets it. The <em>Split (two devices)</em> page has the detail.
    </p>
    <p>
      <strong>The rate a measurement runs at is the measurement's own setting</strong>, on its
      screen, exactly as it is for the QA403. What the probe does is limit what those screens
      offer: a card that cannot do 192 kHz does not offer it, and the frequency-span dropdowns drop
      the spans that would need it — a 96 kHz span needs a 192 kHz rate, because the sweep is
      analysed to Nyquist. <strong>So the rate dropdown on a measurement screen is where you see
      what the card accepted</strong>; the dialog has no list of its own.
    </p>
    <p>
      A card that accepts <em>none</em> of the three is not half-usable, so the dialog says so in
      red and the selection cannot be applied. That is usually a mismatched input and output rather
      than a card that genuinely cannot do any of them.
    </p>

    <h3>Applying the choice</h3>
    <p>
      The device controls take effect as they are changed — there is no Apply button, because every
      one of them is a statement about which hardware is in front of you rather than something to
      confirm. A line underneath says when the card is open and ready. Changing the card reopens the
      device, which is why the ranges and the calibration readings refresh with it.
    </p>

    <h3>Control panel</h3>
    <p>
      Beside the card dropdown, for an <strong>ASIO</strong> card only, is a
      <strong>Control panel</strong> button. It raises the driver's own settings — buffer size,
      clock source and often the sample rate — none of which this app can set and some of which it
      has to live with.
    </p>
    <p>
      It is <strong>refused while a measurement is running</strong>, and that is not politeness:
      the panel is a modal dialog owned by the driver, and it holds the one thread every audio call
      here is made on, which is the thread the transfer loop runs on. Raising it mid-stream would
      stop the transfers for as long as it stayed open.
    </p>
    <p class="manual-callout">
      <strong>Not every ASIO driver has one.</strong> Measured on a MOTU M4 (2026-09-30): the call
      returns success immediately and nothing appears, because that driver keeps its settings in a
      separate application instead. There is no way to tell that apart from a panel that opened, so
      a button that seems to do nothing means your driver is one of those — look for the
      manufacturer's own control application.
    </p>

    <h3>Settle after opening</h3>
    <p>
      A card <strong>re-clocks its hardware</strong> when a stream asks for a rate it is not already
      running at — which is why anything else playing through the same card goes silent at that
      moment — and it is unsettled for a short while afterwards. <strong>Settle after opening</strong>
      is how long the app throws away before it analyses anything, and it is paid only when a stream
      is genuinely opened. Changing the sample rate opens one; an ordinary RUN reuses the stream it
      already has and costs nothing.
    </p>
    <p>
      The default is <strong>3 seconds</strong>, measured rather than guessed. On a MOTU M4 the
      transient ran for about 1.5 s whatever the rate — which was 5 records at 48 kHz and 23 at
      192 kHz, hence a setting in milliseconds rather than in records — and three seconds covers it
      with margin at every rate. Lower it if your card settles faster; raise it if the first trace
      after a rate change still looks wrong.
    </p>
    <p class="manual-callout">
      This is <strong>not</strong> the same thing as <strong>Capture delay</strong>, and neither
      replaces the other. Settle after opening is the <em>card's</em> clock coming good, and applies
      only on an open. Capture delay is the <em>DUT's</em> settling after a level or frequency step,
      and applies after every generator change — on a valve amplifier that is much the larger of the
      two. An earlier version of this page claimed Capture delay covered both; it does not.
    </p>

    <h2 id="calibration">Calibrating the card</h2>
    <p>
      Calibration answers one question per side: <strong>how many volts is digital full scale
      worth?</strong> Until it is answered the app reports levels in <strong>dBFS</strong> and says
      so — the status bar shows an <strong>Uncalibrated</strong> badge.
    </p>
    <p class="manual-callout">
      An uncalibrated card still measures every <em>ratio</em> exactly: THD, IMD, crosstalk, the
      shape of a frequency response, group delay, the bandwidth corners. A consistent wrong
      full-scale constant cancels out of a ratio. What it cannot do is name a voltage — so absolute
      levels, watts, noise density, and the output-referred drive modes all need the calibration.
    </p>

    <p>
      Each of the two steps carries a <strong>?</strong> at the right of its heading, which folds
      out the same instructions in a sentence or two. They are folded away by default: they are
      read once, when the bench is first set up, and the dialog is shorter without them. Everything
      they say is below in full.
    </p>

    <h3>Step 1 — Full scale output</h3>
    <p>This one needs a voltmeter, and it must be done first: step 2 can depend on it.</p>
    <p class="manual-callout">
      <strong>On a split, there may be a second route.</strong> Where the card is the half that
      <em>plays</em> and the half that <em>captures</em> is a QA40x, the dialog offers
      <strong>Measured by</strong> above the output level: a voltmeter, or the analyzer's own input.
      The QA40x's input level is a factory figure, so it reads volts — which is the same trick step
      2 uses in the other direction, and it means this step needs no meter at all. Connect the
      card's output straight to the analyzer's input, both channels, and press
      <strong>Measure peak output</strong>: it plays the tone, reads it back and stores the figure
      in one press, so the <strong>Generate sine</strong> and <strong>Voltmeter reads</strong> steps
      below are not on screen at all — <strong>Output level</strong> is the only one of them that
      still applies. Nothing in between — an attenuator would be measured as if it were the card,
      unless it is declared as the external input gain. On a plain sound-card bench the route does
      not exist, because the only other end is the same uncalibrated card.
    </p>
    <ol>
      <li>
        Connect a voltmeter (or a scope) across the <strong>output</strong> channel. An AC
        millivolt range is what this measures.
      </li>
      <li>
        Choose an <strong>Output level</strong>: how far below full scale to play. −6 dBFS is a good
        default. Quieter is safer for whatever is connected; louder reads more accurately on a
        meter.
      </li>
      <li>
        Press <strong>Generate sine (100 Hz)</strong>. The tone starts and keeps playing — the
        button changes to <strong>Stop tone</strong> — so you can read the meter while it does.
        100 Hz rather than ARTA's 400 because the answer here is a figure <em>your meter</em>
        produces: a true-RMS handheld is specified to a few hundred hertz at best, and several read
        low well before that, so a reading taken higher up can carry the meter's own bandwidth
        error into the stored full scale. The step reads a broadband peak, so the frequency costs
        nothing in resolution.
      </li>
      <li>
        Type what the meter reads into <strong>Voltmeter reads</strong>, and set the unit to
        <strong>mV rms</strong> or <strong>mV peak</strong> to match your meter. Almost every
        multimeter reads rms; a scope cursor usually reads peak. Getting this wrong puts the whole
        calibration out by 3.01 dB.
      </li>
      <li>
        Press <strong>Estimate peak output mV</strong>. The tone stops, the figure is stored, and
        the card is reopened with it.
      </li>
    </ol>
    <p>
      The <strong>current</strong> figure beside the button is what is stored now. The arithmetic is
      just the reading scaled back up by the level played: 1000 mV rms at −6 dBFS is 2821.7 mV peak at
      full scale.
    </p>

    <h3>Step 2 — Full scale input</h3>
    <p>
      There are two ways to give the inputs a known voltage, chosen with the
      <strong>Known source</strong> dropdown. The patch cable is the default and does both channels
      in one press; a separate generator does one channel at a time, since you have only one
      generator to connect, and is the more trustworthy of the two because it does not inherit
      step 1's error.
    </p>

    <h4>With a patch cable (easiest)</h4>
    <ol>
      <li>
        Calibrate the output first — this option is refused until you have. The exception is a
        <button type="button" class="manual-link" @click="showPage('split-device')">split
        bench</button> whose generator is the QA40x: its output level is calibrated at the factory,
        so there is nothing of this card's to measure first and the dropdown names it instead.
      </li>
      <li>
        Patch <strong>both</strong> outputs straight back to their own inputs. Both are measured
        together, so both need a cable; an input left unconnected reads as silence and the step
        refuses it, naming the channel.
      </li>
      <li>Choose <strong>This card's output, through a patch cable</strong>.</li>
      <li>
        Pick a <strong>Play at</strong> level. −20 dBFS is a good default: quiet enough that the input
        cannot clip, loud enough to sit well clear of the card's noise floor.
      </li>
      <li>
        Press <strong>Estimate peak input mV</strong>. Both outputs play, both inputs are measured,
        and both figures are stored in one step.
      </li>
    </ol>
    <p>
      Both channels together rather than one at a time is not only fewer presses: the two figures are
      measured under identical conditions, so the <strong>Diff</strong> between them is meaningful
      immediately — and that difference is the reading that catches a wiring mistake.
    </p>
    <p>
      Because the output is calibrated, the app knows what it is playing in volts — so the cables are
      a source of known voltage and no second generator is needed. The one cost:
      <strong>the figures are linked</strong>. Any error in the output calibration lands directly
      in both of these, where a separate generator would be independent of it.
    </p>
    <p class="manual-callout">
      <strong>On a split bench the QA40x can be that source, and then nothing is linked.</strong>
      Select <strong>Split (two devices)</strong> with the QA40x generating and the card capturing,
      patch its two outputs to the card's two inputs, and this step works with no output calibration
      at all — the QA40x's level is a factory figure, so there is no error of this bench's to inherit.
      That is how a <em>capture-only</em> converter, which has no output to calibrate, is calibrated
      here.
    </p>

    <h4>With a signal generator</h4>
    <ol>
      <li>
        Feed the input from a generator whose output voltage you know — measured with the same
        voltmeter, ideally.
      </li>
      <li>
        Choose <strong>A generator of known voltage</strong>, and pick which
        <strong>Input channel</strong> it is connected to. This is the only route that asks, because
        it is the only one that does a channel at a time.
      </li>
      <li>Enter that voltage, with the right <strong>mV rms</strong> / <strong>mV peak</strong> unit.</li>
      <li>Press <strong>Estimate peak input mV</strong>.</li>
    </ol>
    <p>
      The app silences its own generator while it measures — anything it were playing would be
      measured along with your source. Move the generator to the other channel, switch
      <strong>Input channel</strong>, and repeat.
    </p>

    <h3>Reading the two figures</h3>
    <p>
      Every full scale this dialog stores is a <strong>peak</strong> voltage, and each card shows it
      both ways: the large figure is peak, the grey line under it the same voltage in rms, which is
      what a voltmeter across that jack would read. The two differ by √2 — a 9232 mV peak input full
      scale is 6528 mV rms — so reading the wrong one puts every later measurement 3 dB out. The
      <strong>current</strong> line in the output step prints both for the same reason.
    </p>

    <h3>The level bars</h3>
    <p>
      Two bars above the results table show what each input is hearing, live, on a
      −90…0 dBFS scale — the range a calibration cares about: the clip point at the top, the card's
      noise floor off the bottom. They move while a tone is playing or a measurement is running, and
      they turn <span class="text-red-500">red</span> past −0.5 dBFS, which is the point at which a
      reading is no longer the source's level and the step refuses it.
    </p>
    <p>
      They are worth watching before pressing anything: a bar that stays at the bottom while the tone
      plays is a cable on the wrong channel, which is far quicker to see here than to deduce from the
      Diff afterwards.
    </p>

    <h3>Reading the result</h3>
    <p>
      The table shows each input's full scale, and a <strong>Diff</strong> row once both are known.
      A few tenths of a dB is two ordinary channels of one card. Several dB is a wiring or
      channel-pair mistake, and the app says so — check the cable is on the channel you selected.
    </p>
    <p>
      Both steps refuse obviously wrong readings rather than storing them: an input within half a dB
      of full scale is clipping, so the level it reports is not the source's; one below −60 dBFS is
      the card's own noise floor, which usually means nothing is connected.
    </p>

    <h2>What a sound card cannot do</h2>
    <table>
      <thead>
        <tr>
          <th>Difference</th>
          <th>What follows</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>No input attenuator</td>
          <td>
            One fixed range, so there is no autoranging and no Attenuation control. Headroom is set
            by your front-end, and by the card's own input trim if it has one. If a measurement
            clips, turn the source or the generator down.
          </td>
        </tr>
        <tr>
          <td>No output attenuator</td>
          <td>
            One fixed output full scale. The generator's noise floor does not improve at low levels
            the way a QA403's does when it drops to a narrower output range.
          </td>
        </tr>
        <tr>
          <td>AC-coupled at both ends</td>
          <td>
            There is a lowest usable frequency, set in the dialog as
            <strong>Lowest usable frequency</strong> (20 Hz by default). A chirp asked to start below
            it is <em>raised</em> to it and the run says so. This matters: below that corner the card
            measures its own high-pass and reports it as the DUT's roll-off, with normal coherence
            and nothing to suggest otherwise. A DC-coupled front-end fixes only the input side — the
            card's own output coupling still limits the stimulus.
          </td>
        </tr>
        <tr>
          <td>Rates are the card's</td>
          <td>
            Only those of 48/96/192/384/768 kHz the hardware accepts. A card offering none of them
            is refused at connect rather than half-working.
          </td>
        </tr>
      </tbody>
    </table>

    <h2>If something is wrong</h2>
    <table>
      <thead>
        <tr>
          <th>Symptom</th>
          <th>Likely cause</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>The device list is empty, or says the audio library would not start</td>
          <td>
            No audio devices, or the app's audio library failed to load. The dialog prints the
            reason rather than pretending there are no cards.
          </td>
        </tr>
        <tr>
          <td>The card is not in the list at all</td>
          <td>
            Look under the host API rather than the name you expect: a generic driver such as
            ASIO4ALL is listed under <em>its</em> name, and the same card appears once per host API.
            Tick <strong>Advanced</strong> to show the host APIs normally hidden — DirectSound, MME
            and WDM-KS — since a card reachable only through those is worth seeing even though a
            measurement through the first two cannot be believed. If it is still missing, the dialog
            says in amber what each host API reported, which separates “no driver answered” from “a
            driver answered and reported no channels”.
          </td>
        </tr>
        <tr>
          <td>“ASIO listed 1 driver, and it reports no input or output channels”</td>
          <td>
            The driver started but could not reach the hardware, which it reports as nothing rather
            than as a failure. Either another application is holding the card, or — with a generic
            driver such as ASIO4ALL — nothing is enabled in the driver's own control panel. Fix it
            there and restart the app.
          </td>
        </tr>
        <tr>
          <td>No ASIO devices at all</td>
          <td>
            No ASIO driver answered — which the dialog says outright when the list is empty, and
            which also confirms the app itself does carry ASIO. Install the manufacturer's driver
            and restart the app: the device list is read once at start-up, so a newly installed
            driver needs a restart rather than the Refresh button.
          </td>
        </tr>
        <tr>
          <td>The card is listed but will not open</td>
          <td>
            An ASIO device is exclusive: another application already has it. Close whatever else is
            using it.
          </td>
        </tr>
        <tr>
          <td>“This pairing accepts none of …, which are the rates this analyzer asks a card about”</td>
          <td>
            The two chosen devices cannot agree on a rate the app measures at — try the card's
            <strong>ASIO</strong> entry instead, which reports what the converter really does rather
            than what the mixer will accept. The app says by name when the cause is an ASIO pairing
            rather than a rate.
            <br /><br />
            This is a <em>one-interface</em> bench, so both sides are the same card. Two cards are
            a <button type="button" class="manual-link" @click="showPage('split-device')">split</button>,
            where each is opened on a stream of its own and they need not share a host API at all —
            the only rule there is that at most one of them may be ASIO.
          </td>
        </tr>
        <tr>
          <td>Levels look right but are not volts</td>
          <td>Not calibrated yet. The status bar says <strong>Uncalibrated</strong>.</td>
        </tr>
      </tbody>
    </table>

    <p class="manual-see-also">
      See also
      <a href="#" @click.prevent="showPage('wiring-basics')">Wiring basics</a>,
      <a href="#" @click.prevent="showPage('clock-drift')">Clock drift</a>,
      <a href="#" @click.prevent="showPage('frequency-response')">Frequency response</a> and
      <a href="#" @click.prevent="showPage('settings')">Settings</a>.
    </p>
  </div>
</template>
