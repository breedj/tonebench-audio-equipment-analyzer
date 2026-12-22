using System.Buffers.Binary;
using Tonebench.App.Services;
using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>Frame kind, wire byte per docs/tonebench-stack-spec.md §4.2.</summary>
public enum StreamMsgType : byte
{
    Spectrum = 1,
    Scope = 2,
    Meters = 3,

    /// <summary>One finished THD-vs-frequency sweep point — see <see cref="StreamFrame.EncodeSweepPoint"/>.</summary>
    SweepPoint = 4,

    /// <summary>Where a running sweep is. Carries no per-channel data; channel is always 0 — see <see cref="StreamFrame.EncodeSweepProgress"/>.</summary>
    SweepProgress = 5,

    /// <summary>
    /// One finished frequency-response curve. The header's channel byte carries a
    /// <see cref="FrequencyResponseTraceKind"/> (0 left, 1 right, 2 gain) rather than an input
    /// channel — the gain trace belongs to no single input. See
    /// <see cref="StreamFrame.EncodeFrequencyResponse"/>.
    /// </summary>
    FrequencyResponse = 6,

    /// <summary>How many records a running frequency-response measurement has taken — see <see cref="StreamFrame.EncodeFrequencyResponseProgress"/>.</summary>
    FrequencyResponseProgress = 7,

    /// <summary>
    /// One finished impedance curve. The header's channel byte carries an
    /// <see cref="ImpedanceTraceKind"/> (0 the DUT, 1 the open standard, 2 the short).
    ///
    /// <para><b>Its own message type rather than a flag on <see cref="FrequencyResponse"/></b>, which
    /// is how the stepped-sine response was distinguished. That worked because a stepped response's
    /// payload is byte-for-byte a chirp response's; an impedance frame's is not -- it carries no
    /// bandwidth blocks, because -1 dB and -3 dB corners mean nothing on an impedance curve. A flag
    /// that silently changed the payload length would be a decoder bug waiting to happen, so the
    /// discriminator is the byte a decoder reads first. See <see cref="StreamFrame.EncodeImpedance"/>.</para>
    /// </summary>
    Impedance = 8,

    /// <summary>How far a running impedance measurement has got — see <see cref="StreamFrame.EncodeImpedanceProgress"/>.</summary>
    ImpedanceProgress = 9,

    /// <summary>
    /// One channel's two-tone intermodulation figure for a tick, sent right after that tick's
    /// <see cref="Meters"/> frame whenever <see cref="SpectrumPipelineOptions.Intermodulation"/>
    /// is set. Its own type rather than a meters-frame extension so the meters layout stays
    /// byte-identical for every measurement that has no IMD. See <see cref="StreamFrame.EncodeIntermodulation"/>.
    /// </summary>
    Intermodulation = 10,

    /// <summary>One finished IMD-vs-amplitude sweep point — see <see cref="StreamFrame.EncodeImdSweepPoint"/>.</summary>
    ImdSweepPoint = 11,

    /// <summary>
    /// One channel's band RMS, noise density and window ENBW for a tick, under the weighting in
    /// effect — sent every tick, <i>before</i> that tick's <see cref="Spectrum"/> frame, whether or
    /// not a fundamental was found (a <see cref="Meters"/> frame needs one; a noise measurement with
    /// the generator off has none). See <see cref="StreamFrame.EncodeNoiseFigures"/>.
    /// </summary>
    NoiseFigures = 12,

    /// <summary>
    /// The multitone distortion figures of one channel and tick: every tone of the comb, the highest
    /// line and the D+N of every gap between adjacent tones, and the total. Sent after the meters
    /// frame whenever <see cref="SpectrumPipelineOptions.Multitone"/> is set and the comb was
    /// measurable. See <see cref="StreamFrame.EncodeMultitone"/>.
    /// </summary>
    Multitone = 13,

    /// <summary>
    /// The small FFT/waveform capture behind one measured point of a stepped-sine response, on one
    /// input — what the two preview charts beside that chart draw. The header's channel byte is the
    /// input (0/1) and its origin flag says which screen the point belongs to, exactly as
    /// <see cref="FrequencyResponse"/>'s does. See <see cref="StreamFrame.EncodeResponsePreview"/>.
    /// </summary>
    ResponsePreview = 14,

    /// <summary>
    /// One oscilloscope record, per channel.
    ///
    /// <para>Its own type rather than a flag on <see cref="Scope"/>, for three reasons each
    /// sufficient on its own. That payload is <i>defined</i> as raw f32 with
    /// <see cref="StreamFlags.Decimated"/> unset and its decoder throws on anything else; its x0 is
    /// fixed at 0 where this one needs a <b>negative</b> x0, the trigger being t = 0 with the
    /// pre-trigger to the left of it; and the FFT screen's scope frames and this screen's would
    /// otherwise be indistinguishable on the wire and land in each other's store. The discriminator
    /// has to be the byte a decoder reads first.</para>
    /// </summary>
    ScopeRecord = 15,

    /// <summary>
    /// The mains frequency and its multiples on one channel and tick, for the FFT screen's Ripple
    /// tab. Sent after that tick's <see cref="NoiseFigures"/> frame whenever
    /// <see cref="SpectrumPipelineOptions.MainsLinesHz"/> is set -- with or without a fundamental,
    /// the reading being taken with the generator off. See <see cref="StreamFrame.EncodeMainsLines"/>.
    /// </summary>
    MainsLines = 16,

    /// <summary>
    /// One input's level meters -- dBFS, dBV, VU and the two programme-meter types -- about every
    /// 40 ms, on its own clock rather than the analysis tick's. Sent only to a client that has the
    /// Meters tab on screen. See <see cref="StreamFrame.EncodeLevelMeters"/>.
    /// </summary>
    LevelMeters = 17,

    /// <summary>
    /// The goniometer: both inputs' level in each direction and their correlation, about every
    /// 40 ms. Sent only to a client that has that tab on screen. See
    /// <see cref="StreamFrame.EncodeGoniometer"/>.
    /// </summary>
    Goniometer = 18,
}

public enum StreamChannel : byte
{
    Left = 0,
    Right = 1,
}

[Flags]
public enum StreamFlags : ushort
{
    None = 0,

    /// <summary>Payload is nPoints (freqHz,min,max) f32 triples rather than nPoints raw f32 samples.</summary>
    Decimated = 1 << 0,

    /// <summary>
    /// Informational only: columns are log-frequency-spaced rather than uniform. A client does
    /// NOT need this to plot the data — each column's own frequency is in the payload (see
    /// <see cref="StreamFrame.EncodeSpectrum"/>) precisely because a continuous log-spacing
    /// formula silently diverges from the server's actual (integer-bin, floor-clamped) column
    /// boundaries whenever there are few source bins relative to the column count — e.g. a small
    /// FFT size decimated to ~1600 columns. This flag is only a hint for axis-scale choice
    /// (log vs. linear); x0/dx are the span's low/high edge frequencies for that purpose, not a
    /// per-column step.
    /// </summary>
    LogSpaced = 1 << 1,

    /// <summary>
    /// This frame covers only the client's current zoom range, not the whole spectrum — the same
    /// column budget spread over a narrower span, so zooming resolves detail the overview cannot.
    /// Sent only to the client that asked for it (see <see cref="SpectrumBroadcastHub"/>), and only
    /// once it is zoomed in far enough to be worth the extra encode.
    ///
    /// A client must NOT use x0/dx from a zoomed frame to size its axis — they are the zoom
    /// window's edges, not the spectrum's. Only an un-flagged (overview) frame describes the full
    /// span.
    /// </summary>
    Zoomed = 1 << 2,

    /// <summary>
    /// Meters-frame-only: this channel's <see cref="Tonebench.App.Streaming.SpectrumPipelineOptions.SingleShot"/>
    /// capture just completed on this tick, and the pipeline has stopped broadcasting further
    /// frames for it (see <see cref="Tonebench.App.Streaming.SpectrumPipeline"/>'s single-shot hold). A
    /// client waiting on a single shot should treat this as "capture complete" — no more frames for
    /// this channel are coming until the next arm.
    /// </summary>
    Held = 1 << 3,

    /// <summary>
    /// Response-frame-only: this frame came from <see cref="Tonebench.App.Services.SteppedResponseRunner"/>
    /// rather than <see cref="Tonebench.App.Services.FrequencyResponseRunner"/>.
    ///
    /// <para>The two measurements produce identical frame types and a client keeps a separate state
    /// for each, so without this a frame has no origin and lands on whichever screen happens to be
    /// open — a long stepped run painting the chirp's chart the moment you switch away to look at an
    /// old result. Routing on the client's own idea of which screen it is showing is a guess; this
    /// is the fact.</para>
    ///
    /// <para>Backward compatible: an older client ignores flag bits it does not know, and the
    /// chirp's frames are byte-identical to what they were before this existed.</para>
    /// </summary>
    SteppedResponse = 1 << 4,

    /// <summary>
    /// Progress-frame-only: this <see cref="StreamMsgType.SweepProgress"/> came from
    /// <see cref="Tonebench.App.Services.ImdSweepRunner"/> rather than the THD sweep runner. Same
    /// reasoning as <see cref="SteppedResponse"/>: the two runners keep separate client state, and a
    /// frame with no origin lands on whichever sweep screen is open.
    /// </summary>
    IntermodulationSweep = 1 << 5,

    /// <summary>
    /// Intermodulation-frame-only: an IMD spec is set but this tick could not resolve it — the two
    /// tones are closer than <see cref="Tonebench.Dsp.IntermodulationAnalyzer.MinToneSpacingBins"/>
    /// at the current FFT size, or one of them has no measurable amplitude. The frame has no
    /// payload. Sent rather than nothing, because a client that receives no IMD frame keeps
    /// showing the last one it got — and the last one was measured at a different FFT size.
    /// </summary>
    IntermodulationUnresolved = 1 << 6,

    /// <summary>
    /// Response-frame-only: this frame came from <see cref="Tonebench.App.Services.CrosstalkRunner"/>,
    /// the third runner to speak the response frame — same reasoning as <see cref="SteppedResponse"/>,
    /// and the trace kinds it carries (crosstalk left-to-right / right-to-left) are its own.
    /// </summary>
    Crosstalk = 1 << 7,

    /// <summary>
    /// Impedance-frame-only: this frame came from <see cref="Tonebench.App.Services.OutputImpedanceRunner"/>
    /// rather than the impedance runner. The curve is an impedance curve in every respect (ohms in dB,
    /// phase, the impedance chart draws it), but it belongs to another screen's store, and the client
    /// routes on this bit — the same arrangement <see cref="SteppedResponse"/> and <see cref="Crosstalk"/>
    /// make for the response frame.
    /// </summary>
    OutputImpedance = 1 << 8,

    /// <summary>
    /// Scope-frame-only: the samples are the record's tail with its fitted fundamental subtracted
    /// (see <see cref="Tonebench.Dsp.SineFit"/>) -- the THD residual -- rather than the raw waveform.
    /// Sent as a second scope frame of the same <c>seq</c> and channel, after the raw one, only
    /// while <see cref="SpectrumPipelineOptions.ScopeResidual"/> is on and a fundamental was found.
    /// The raw frame is what the client triggers on; a residual has no fundamental crossings.
    /// </summary>
    ScopeResidual = 1 << 9,

    /// <summary>
    /// A <see cref="StreamMsgType.ScopeRecord"/> frame carrying the zoom window rather than the
    /// whole record. Deliberately not <see cref="Zoomed"/> reused: that one is load-bearing for the
    /// spectrum's axis-sizing rule -- "a frame that is not a zoom must never carry it" -- and
    /// making it mean two things is how that rule gets broken a third time.
    /// </summary>
    ScopeZoomWindow = 1 << 10,

    /// <summary>
    /// The record was taken by Auto's timeout; nothing crossed the level. Flagged so a forced trace
    /// cannot pass for a triggered one -- it is aligned to nothing, and drawn without saying so it
    /// reads as a DUT that has stopped moving.
    /// </summary>
    ScopeForcedTrigger = 1 << 11,

    /// <summary>Roll mode: a sliding window with no trigger, so the client draws no marker at t = 0.</summary>
    ScopeRoll = 1 << 12,

    /// <summary>
    /// The record spans a dropped chunk or block, so somewhere in it two non-adjacent pieces of the
    /// stream sit side by side. On a waveform a hole and a DUT fault look identical, which is why
    /// this travels with the samples rather than only in a log.
    /// </summary>
    ScopeSpliced = 1 << 13,

    /// <summary>
    /// This decimated frame's payload is (freqHz, min, max, <b>mean</b>) quadruples rather than
    /// triples — so a reader must take its stride from this flag rather than assuming three.
    ///
    /// <para>The mean is the column's bins averaged in <i>power</i> and converted afterwards, which
    /// is the level a noise floor really sits at. The <c>max</c> beside it is what the solid line
    /// has always been drawn from, and for noise that sits 2 to 4 dB above the truth — more at the
    /// right-hand end, where a column stands for hundreds of bins. Both travel because they answer
    /// different questions: the max is what finds a spur, the mean is what a published noise graph
    /// quotes.</para>
    ///
    /// <para>Set only on the spectrum frames, never on the sweep screens' preview frames, which
    /// share the same encoder and have no use for it.</para>
    /// </summary>
    ColumnMeans = 1 << 14,

    /// <summary>
    /// Progress-frame-only: the run's warning line has changed since the last progress frame, so
    /// the client reads it from the status. A progress frame is header-only and a warning is text,
    /// so the frame says <i>that</i> and the status says <i>what</i>; before this a continuous run's
    /// warning reached the screen only after STOP, the one status read a run otherwise gets.
    /// </summary>
    WarningChanged = 1 << 15,
}

/// <summary>
/// Encodes/decodes the binary WebSocket frame from docs/tonebench-stack-spec.md §4.2:
///
/// <code>
/// offset  type      field
/// 0       u8        msgType     1=spectrum 2=scope 3=meters
/// 1       u8        channel     0=L 1=R
/// 2       u16       flags       bit0: decimated, bit1: log-spaced (informational, see StreamFlags.LogSpaced)
/// 4       u32       seq
/// 8       f32       x0          first freq (Hz)/time (s), or (decimated) the span's low edge freq (Hz)
/// 12      f32       dx          bin width (Hz)/sample period (s), or (decimated) the span's high edge freq (Hz)
/// 16      u32       nPoints
/// 20      f32[]     payload     if decimated: nPoints*(freqHz,min,max) triples — see EncodeSpectrum;
///                                otherwise (scope): nPoints raw samples — see EncodeScope
/// </code>
///
/// All fields little-endian. Each decimated column carries its own frequency rather than relying
/// on the client to reconstruct one from x0/dx/nPoints: see <see cref="StreamFlags.LogSpaced"/>
/// for why a formula-based reconstruction is unsafe. <see cref="StreamMsgType.Meters"/> repurposes
/// the header the same way (x0 = fundamental frequency in Hz, dx unused/0) but its payload is not
/// a min/max series — see <see cref="EncodeMeters"/> for that layout. <see cref="StreamMsgType.Scope"/>
/// is never decimated: x0 = 0, dx = sample period (s), payload is nPoints raw f32 volts.
/// </summary>
public static class StreamFrame
{
    public const int HeaderLength = 20;

    /// <summary>
    /// Encodes a decimated spectrum/scope frame: header + nPoints (freqHz,min,max) f32 triples.
    /// <paramref name="columnFreqsHz"/> must be exactly <paramref name="columns"/>.Length long.
    /// <paramref name="x0"/>/<paramref name="dx"/> are the span's low/high edge frequencies —
    /// informational (e.g. for setting a chart's axis bounds), not a reconstruction formula.
    ///
    /// <para><paramref name="columnMeans"/>, when given, adds a fourth f32 per column and sets
    /// <see cref="StreamFlags.ColumnMeans"/>, so the payload is quadruples rather than triples —
    /// see that flag. <b>Optional rather than always present</b> because this encoder is shared
    /// with the sweep screens' preview frames, which draw a handful of columns of a stimulus and
    /// have no use for a noise statistic; left empty the bytes are exactly what they were before
    /// the mean existed.</para>
    /// </summary>
    public static byte[] EncodeSpectrum(
        StreamChannel channel, uint seq, float x0, float dx, ReadOnlySpan<float> columnFreqsHz, ReadOnlySpan<MinMax> columns,
        StreamMsgType msgType = StreamMsgType.Spectrum, bool logSpaced = false, bool zoomed = false,
        ReadOnlySpan<float> columnMeans = default)
    {
        if (columnFreqsHz.Length != columns.Length)
            throw new ArgumentException("columnFreqsHz must be exactly columns.Length long.", nameof(columnFreqsHz));
        if (!columnMeans.IsEmpty && columnMeans.Length != columns.Length)
            throw new ArgumentException("columnMeans must be empty or exactly columns.Length long.", nameof(columnMeans));

        bool withMeans = !columnMeans.IsEmpty;
        int valuesPerColumn = withMeans ? 4 : 3;
        int nPoints = columns.Length;
        byte[] buffer = new byte[HeaderLength + (nPoints * valuesPerColumn * sizeof(float))];
        var flags = StreamFlags.Decimated
            | (logSpaced ? StreamFlags.LogSpaced : StreamFlags.None)
            | (zoomed ? StreamFlags.Zoomed : StreamFlags.None)
            | (withMeans ? StreamFlags.ColumnMeans : StreamFlags.None);
        WriteHeader(buffer, msgType, channel, flags, seq, x0, dx, (uint)nPoints);

        int offset = HeaderLength;
        for (int i = 0; i < nPoints; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), columnFreqsHz[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 4, 4), (float)columns[i].Min);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 8, 4), (float)columns[i].Max);
            if (withMeans)
                BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 12, 4), columnMeans[i]);
            offset += valuesPerColumn * sizeof(float);
        }

        return buffer;
    }

    /// <summary>
    /// Encodes a meters frame. Payload (not min/max — flags has no Decimated bit set):
    /// <code>
    /// 20  f32  thdPercent
    /// 24  f32  thdNPercent
    /// 28  f32  snrDb
    /// 32  f32  fundamentalDbv
    /// 36  f32  noiseFloorDbv
    /// 40  f32  peakDbv          -- true instantaneous time-domain peak, RMS-equivalent (peakVpk/sqrt2), dBV
    /// 44  f32  totalRmsDbv      -- true broadband time-domain RMS (not just the fundamental bin), dBV
    /// 48  u32  otherPeakCount
    /// 52  u32  averagesTaken    -- how many spectra have contributed so far, capped at the configured target; 0 if averaging is off
    /// 56  (f32 freqHz, f32 dbc) * nPoints           -- one entry per Harmonic, order 1..N in order
    /// ..  (f32 freqHz, f32 dbc) * otherPeakCount    -- non-harmonic peaks (hum, IMD, spurs), strongest first
    /// ..  f32 noiseDbc * nPoints                    -- each harmonic's local noise re the fundamental (NaN for order 1)
    /// </code>
    /// The trailing noise block was added 2026-12-18 for the Harmonics tab's "at the noise floor"
    /// rows (see <see cref="Harmonic.NoiseDbc"/>). It is last so a decoder that predates it reads
    /// every other field where it always was and simply never reaches it.
    /// x0 = fundamental frequency (Hz), dx = FFT bin size (Hz), nPoints = harmonic count.
    /// <paramref name="otherPeaks"/> is whatever <c>PeakFinder.FindPeaks</c> found outside the
    /// fundamental/harmonics — dbc is relative to the fundamental, same convention as harmonics,
    /// for a fair side-by-side comparison. <paramref name="averagesTaken"/> defaults to 0 so
    /// existing positional call sites (e.g. StreamFrameTests) keep compiling unchanged.
    /// <paramref name="held"/> sets <see cref="StreamFlags.Held"/> — see its remarks.
    /// </summary>
    public static byte[] EncodeMeters(
        StreamChannel channel, uint seq, float fundamentalFreqHz, float binSizeHz,
        float thdPercent, float thdNPercent, float snrDb, float fundamentalDbv, float noiseFloorDbv,
        float peakDbv, float totalRmsDbv,
        ReadOnlySpan<Harmonic> harmonics, ReadOnlySpan<(float FreqHz, float Dbc)> otherPeaks, uint averagesTaken = 0,
        bool held = false)
    {
        const int scalarsAndCountLength = (7 * sizeof(float)) + (2 * sizeof(uint));
        int nPoints = harmonics.Length;
        int otherPeakCount = otherPeaks.Length;
        byte[] buffer = new byte[HeaderLength + scalarsAndCountLength + ((nPoints + otherPeakCount) * 2 * sizeof(float)) + (nPoints * sizeof(float))];
        WriteHeader(buffer, StreamMsgType.Meters, channel, held ? StreamFlags.Held : StreamFlags.None, seq, fundamentalFreqHz, binSizeHz, (uint)nPoints);

        int offset = HeaderLength;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), thdPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), thdNPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), snrDb); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), fundamentalDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), noiseFloorDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), peakDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), totalRmsDbv); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)otherPeakCount); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), averagesTaken); offset += 4;

        foreach (var h in harmonics)
        {
            // **The frequency the peak was found at, not the one it was looked for at.** This wrote
            // `h.Order * fundamentalFreqHz`, which is the harmonic's *nominal* frequency and is
            // therefore the same number the client can compute for itself -- so `Harmonic.Bin`, the
            // one thing in the record that says where the energy actually was, was computed by
            // HarmonicAnalyzer and then thrown away here.
            //
            // It matters because a peak found a bin or two off its own harmonic is usually not that
            // harmonic: `MeasureTone` searches +/-DefaultPeakSearchSpanBins and takes the largest
            // line it finds, so an interferer sitting near a multiple of the tone is reported as
            // distortion. That is the 2026-11-28 DAC-Q5 report, where a 1 kHz comb from a USB frame
            // clock was read as a flat set of harmonics of a 999.02 Hz tone.
            //
            // A *stored* result has carried the measured figure all along --
            // MeasurementSaveService writes `h{n}_hz` as `harmonic.Bin * binSizeHz` -- so this also
            // ends an asymmetry where the live table and a report of the same capture could print
            // different frequencies for the same row. On a clean measurement the two are identical,
            // the search having found the bin it expected.
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)(h.Bin * binSizeHz));
            offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)h.Dbc);
            offset += 4;
        }

        foreach (var p in otherPeaks)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), p.FreqHz);
            offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), p.Dbc);
            offset += 4;
        }

        foreach (var h in harmonics)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)h.NoiseDbc);
            offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Encodes a scope (time-domain) frame: header + nPoints raw f32 samples in volts, one per
    /// point. Not decimated — <see cref="StreamFlags.Decimated"/> stays unset, so unlike
    /// <see cref="EncodeSpectrum"/> the payload is a flat sample array, not (freq,min,max) triples.
    /// x0 is always 0: each frame is a fresh, self-contained snapshot of the latest samples (like a
    /// real scope's single-shot capture), not a continuous timeline a client accumulates across
    /// frames. dx is the sample period (s) = 1/sampleRateHz.
    /// </summary>
    public static byte[] EncodeScope(StreamChannel channel, uint seq, float dx, ReadOnlySpan<float> samples, StreamFlags flags = StreamFlags.None)
    {
        int nPoints = samples.Length;
        byte[] buffer = new byte[HeaderLength + (nPoints * sizeof(float))];
        WriteHeader(buffer, StreamMsgType.Scope, channel, flags, seq, 0f, dx, (uint)nPoints);

        int offset = HeaderLength;
        for (int i = 0; i < nPoints; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), samples[i]);
            offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Encodes one oscilloscope record as min/max columns — the overview the chart draws, and what
    /// the zoom bar's strip is made of.
    ///
    /// <para>Payload is <c>nPoints</c> pairs of <c>(min, max)</c> f32, and <b>no x per column</b>,
    /// which is the one place this differs from <see cref="EncodeSpectrum"/>. That one carries a
    /// frequency with every column because its axis is log-spaced and irregular; a scope's time
    /// axis is linear and regular, so column <c>i</c> is at <c>x0 + i*dx</c> and sending it would
    /// be half the payload spent saying something the receiver can compute. 1600 columns is 12.8 kB
    /// a channel.</para>
    ///
    /// <para><b>Min and max, never a mean</b>, and the client has to draw both: a mean flattens a
    /// glitch narrower than a column into the trace around it and erases the very thing a scope is
    /// being pointed at. The same rule the spectrum's noise floor is drawn under.</para>
    /// </summary>
    /// <param name="x0">Time of the first column relative to the trigger. Negative for any pre-trigger at all.</param>
    /// <param name="dx">Column width in seconds.</param>
    public static byte[] EncodeScopeRecord(
        StreamChannel channel, uint seq, float x0, float dx, ReadOnlySpan<MinMax> columns, StreamFlags flags = StreamFlags.None)
    {
        RequireScopeFlags(flags);

        int nPoints = columns.Length;
        byte[] buffer = new byte[HeaderLength + (nPoints * 2 * sizeof(float))];
        WriteHeader(buffer, StreamMsgType.ScopeRecord, channel, flags | StreamFlags.Decimated, seq, x0, dx, (uint)nPoints);

        int offset = HeaderLength;
        for (int i = 0; i < nPoints; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)columns[i].Min);
            offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)columns[i].Max);
            offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Encodes one oscilloscope record as raw samples, for a window tight enough that there is at
    /// most one sample per column.
    ///
    /// <para>The floor the decimated form steps down to, mirroring the spectrum's one-bin-per-column
    /// rule: once a zoom holds few enough samples, what is sent <i>is</i> the waveform rather than a
    /// summary of it. That is what makes edge and timing work believable — a rise time read off a
    /// min/max column pair is a reading of the decimation.</para>
    /// </summary>
    /// <param name="x0">Time of the first sample relative to the trigger.</param>
    /// <param name="dx">The sample period in seconds.</param>
    public static byte[] EncodeScopeSamples(
        StreamChannel channel, uint seq, float x0, float dx, ReadOnlySpan<float> samples, StreamFlags flags = StreamFlags.None)
    {
        RequireScopeFlags(flags);

        if (flags.HasFlag(StreamFlags.Decimated))
            throw new ArgumentOutOfRangeException(nameof(flags), flags, "A raw sample payload must not claim to be decimated.");

        int nPoints = samples.Length;
        byte[] buffer = new byte[HeaderLength + (nPoints * sizeof(float))];
        WriteHeader(buffer, StreamMsgType.ScopeRecord, channel, flags, seq, x0, dx, (uint)nPoints);

        int offset = HeaderLength;
        for (int i = 0; i < nPoints; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), samples[i]);
            offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Decodes a <see cref="StreamMsgType.ScopeRecord"/> payload of min/max columns.
    /// </summary>
    public static MinMax[] DecodeScopeColumns(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.ScopeRecord)
            throw new ArgumentException($"Not a scope record frame: {header.MsgType}.", nameof(frame));
        if (!header.Flags.HasFlag(StreamFlags.Decimated))
            throw new ArgumentException("That scope record carries raw samples, not columns.", nameof(frame));

        var columns = new MinMax[header.NPoints];
        int offset = HeaderLength;
        for (int i = 0; i < columns.Length; i++)
        {
            float min = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            float max = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 4, 4));
            columns[i] = new MinMax(min, max);
            offset += 8;
        }

        return columns;
    }

    /// <summary>Decodes a <see cref="StreamMsgType.ScopeRecord"/> payload of raw samples.</summary>
    public static float[] DecodeScopeRecordSamples(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.ScopeRecord)
            throw new ArgumentException($"Not a scope record frame: {header.MsgType}.", nameof(frame));
        if (header.Flags.HasFlag(StreamFlags.Decimated))
            throw new ArgumentException("That scope record carries columns, not raw samples.", nameof(frame));

        var samples = new float[header.NPoints];
        int offset = HeaderLength;
        for (int i = 0; i < samples.Length; i++)
        {
            samples[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            offset += 4;
        }

        return samples;
    }

    /// <summary>
    /// The scope's counterpart of <see cref="RequireOriginFlag"/>: only the flags a scope record
    /// may carry, so a caller cannot smuggle a spectrum's meaning onto one.
    ///
    /// <para>Separate from that guard rather than folded into it, because the two allow-lists have
    /// nothing in common — the origin bits say which <i>measurement</i> a response frame came from,
    /// and these say what a scope record <i>is</i>. Like it, this throws at run time rather than
    /// compile time, so a new flag that forgets to be listed fails on the first encode.</para>
    /// </summary>
    private static void RequireScopeFlags(StreamFlags flags)
    {
        const StreamFlags allowed =
            StreamFlags.Decimated | StreamFlags.ScopeZoomWindow | StreamFlags.ScopeForcedTrigger
            | StreamFlags.ScopeRoll | StreamFlags.ScopeSpliced;

        if ((flags & ~allowed) != StreamFlags.None)
        {
            throw new ArgumentOutOfRangeException(
                nameof(flags), flags, $"A scope record may only carry {allowed}.");
        }
    }

    /// <summary>
    /// Encodes one finished sweep point. Payload:
    /// <code>
    /// 20  f32  thdPercent
    /// 24  f32  thdNPercent
    /// 28  f32  snrDb
    /// 32  f32  fundamentalDbv
    /// 36  f32  gainDb          -- fundamentalDbv - the generator amplitude actually used
    /// 40  f32  powerWatt       -- V1^2 / load; 0 when no load was given
    /// 44  f32  d6PlusPercent   -- 6th harmonic and above, power-summed
    /// 48  f32  noisePercent    -- generator-off residual as a % of this point's fundamental; 0 if the noise pass was skipped
    /// 52  f32  generatorDbv    -- the level this point was played at; constant on a frequency sweep, the x axis on an amplitude one
    /// 56  u32  harmonicCount   -- how many of D2..D5 follow (may be short near Nyquist)
    /// 60  f32 * harmonicCount  -- D2..D5 as a % of the fundamental
    /// ..  u32  fftPreviewCount
    /// ..  (f32 freqHz, f32 dbvMin, f32 dbvMax) * fftPreviewCount  -- see SweepPreviewSeries
    /// ..  u32  scopePreviewCount
    /// ..  (f32 timeS, f32 vMin, f32 vMax) * scopePreviewCount     -- see SweepPreviewSeries
    /// ..  f32  normalizedThdPercent      -- frequency-normalized figures (ThdMethod.FrequencyNormalized);
    /// ..  f32  normalizedD6PlusPercent      NaN = not available, which is every field of a conventional
    /// ..  f32 * 4  normalizedD2..D5          sweep and any order still waiting for its reference
    /// ..  u32  suspect                    -- SweepSuspect bits; 0 for a point captured cleanly
    /// </code>
    /// x0 = the point's frequency (Hz), dx = 0, nPoints = harmonicCount, seq = the point's index in
    /// the sweep, channel = 0/1. One frame per channel per point, so a stereo sweep sends two.
    /// A count of 0 (both preview arrays absent, e.g. <see cref="Tonebench.App.Streaming.SpectrumPipelineOptions.CapturePreview"/>
    /// was off) is a valid, empty payload — decoding never assumes either count is nonzero.
    ///
    /// <para>The normalized trailer is a fixed 24 bytes, written on every frame whatever the method:
    /// a payload whose length depends on a flag is a decoder bug waiting to happen, and NaN is a
    /// perfectly good "absent" in a binary frame — it is only in JSON that it cannot be written,
    /// which is why the <see cref="ThdSweepPoint"/> itself carries null. The same point may be sent
    /// again later with the trailer filled in, under the same seq: the normalization needs the
    /// fundamental at 2f..5f, which the sweep only reaches after the point was first sent.</para>
    /// </summary>
    public static byte[] EncodeSweepPoint(ThdSweepPoint point, uint pointIndex)
    {
        const int scalarsAndCountLength = (9 * sizeof(float)) + sizeof(uint);
        const int normalizedTrailerLength = (2 + NormalizedHarmonicSlots) * sizeof(float);
        int harmonicCount = point.HarmonicPercent.Count;
        int fftCount = point.PreviewFft?.X.Length ?? 0;
        int scopeCount = point.PreviewScope?.X.Length ?? 0;

        int length = HeaderLength + scalarsAndCountLength + (harmonicCount * sizeof(float))
            + sizeof(uint) + (fftCount * 3 * sizeof(float))
            + sizeof(uint) + (scopeCount * 3 * sizeof(float))
            + normalizedTrailerLength
            + sizeof(uint);
        byte[] buffer = new byte[length];

        var channel = point.Channel == 0 ? StreamChannel.Left : StreamChannel.Right;
        WriteHeader(buffer, StreamMsgType.SweepPoint, channel, StreamFlags.None, pointIndex, (float)point.FreqHz, 0f, (uint)harmonicCount);

        int offset = HeaderLength;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.ThdPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.ThdNPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.SnrDb); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.FundamentalDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.GainDb); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.PowerWatt); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.D6PlusPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.NoisePercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.GeneratorDbv); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)harmonicCount); offset += 4;

        foreach (double percent in point.HarmonicPercent)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)percent);
            offset += 4;
        }

        offset = WriteSweepPreview(buffer, offset, point.PreviewFft);
        offset = WriteSweepPreview(buffer, offset, point.PreviewScope);

        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), NanIfAbsent(point.NormalizedThdPercent)); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), NanIfAbsent(point.NormalizedD6PlusPercent)); offset += 4;
        for (int i = 0; i < NormalizedHarmonicSlots; i++)
        {
            double? value = point.NormalizedHarmonicPercent is { } list && i < list.Count ? list[i] : null;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), NanIfAbsent(value));
            offset += 4;
        }

        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)point.Suspect);

        return buffer;
    }

    /// <summary>Orders 2..5 in the normalized trailer — <see cref="Tonebench.Dsp.NormalizedDistortion.IndividualOrders"/>.</summary>
    private const int NormalizedHarmonicSlots = Tonebench.Dsp.NormalizedDistortion.IndividualOrders;

    /// <summary>
    /// Encodes one finished IMD-vs-amplitude sweep point. Header: x0 = the low tone (Hz), dx = the
    /// high tone (Hz), nPoints = the per-order count, seq = the point's index in the sweep, channel
    /// = the input channel. Payload, all little-endian:
    /// <code>
    /// 20  f32  generatorSineEquivalentDbv   -- the x coordinate: the generator's sine-equivalent level
    /// 24  f32  toneLowDbv
    /// 28  f32  toneHighDbv
    /// 32  f32  sineEquivalentDbv            -- the measured output, 20·log10(V1 + V2)
    /// 36  f32  combinedRmsDbv
    /// 40  f32  gainDb
    /// 44  f32  powerWatt
    /// 48  f32  imdPercent
    /// 52  f32  noisePercent
    /// 56  u32  orderCount
    /// 60  f32[orderCount]                   -- per-order percent, index 0 = order 2, contiguous
    /// ..  u32 fftCount, (f32 x, f32 min, f32 max) * fftCount      -- FFT preview, 0 = absent
    /// ..  u32 scopeCount, (f32 x, f32 min, f32 max) * scopeCount  -- scope preview, 0 = absent
    /// ..  u32 suspect                       -- SweepSuspect bits; 0 for a point captured cleanly
    /// </code>
    /// </summary>
    public static byte[] EncodeImdSweepPoint(ImdSweepPoint point, uint pointIndex)
    {
        const int scalarsAndCountLength = (9 * sizeof(float)) + sizeof(uint);
        int orderCount = point.OrderPercent.Count;
        int fftCount = point.PreviewFft?.X.Length ?? 0;
        int scopeCount = point.PreviewScope?.X.Length ?? 0;

        int length = HeaderLength + scalarsAndCountLength + (orderCount * sizeof(float))
            + sizeof(uint) + (fftCount * 3 * sizeof(float))
            + sizeof(uint) + (scopeCount * 3 * sizeof(float))
            + sizeof(uint);
        byte[] buffer = new byte[length];

        var channel = point.Channel == 0 ? StreamChannel.Left : StreamChannel.Right;
        WriteHeader(buffer, StreamMsgType.ImdSweepPoint, channel, StreamFlags.None, pointIndex, (float)point.ToneLowHz, (float)point.ToneHighHz, (uint)orderCount);

        int offset = HeaderLength;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.GeneratorSineEquivalentDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.ToneLowDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.ToneHighDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.SineEquivalentDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.CombinedRmsDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.GainDb); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.PowerWatt); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.ImdPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)point.NoisePercent); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)orderCount); offset += 4;

        foreach (double percent in point.OrderPercent)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)percent);
            offset += 4;
        }

        offset = WriteSweepPreview(buffer, offset, point.PreviewFft);
        offset = WriteSweepPreview(buffer, offset, point.PreviewScope);
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)point.Suspect);

        return buffer;
    }

    /// <summary>Decodes an <see cref="StreamMsgType.ImdSweepPoint"/> frame — see <see cref="EncodeImdSweepPoint"/> for the layout.</summary>
    public static DecodedImdSweepPoint DecodeImdSweepPoint(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.ImdSweepPoint)
            throw new ArgumentException("Frame is not an IMD sweep point frame.", nameof(frame));

        int offset = HeaderLength;
        float generatorSineEqDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float toneLowDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float toneHighDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float sineEqDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float combinedRmsDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float gainDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float powerWatt = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float imdPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float noisePercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint orderCount = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;

        var orderPercent = new float[orderCount];
        for (int i = 0; i < orderCount; i++)
        {
            orderPercent[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            offset += 4;
        }

        var previewFft = ReadSweepPreview(frame, ref offset);
        var previewScope = ReadSweepPreview(frame, ref offset);

        // Read only when present: a frame from before the field existed simply ends here.
        int suspect = frame.Length >= offset + 4 ? (int)BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)) : 0;

        return new DecodedImdSweepPoint(
            header.Channel, header.Seq, header.X0, header.Dx, generatorSineEqDbv, toneLowDbv, toneHighDbv, sineEqDbv, combinedRmsDbv,
            gainDb, powerWatt, imdPercent, noisePercent, orderPercent, previewFft, previewScope, suspect);
    }

    private static float NanIfAbsent(double? value) => value is { } v ? (float)v : float.NaN;

    private static float? NullIfNan(float value) => float.IsNaN(value) ? null : value;

    private static int WriteSweepPreview(byte[] buffer, int offset, SweepPreviewSeries? preview)
    {
        int count = preview?.X.Length ?? 0;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)count); offset += 4;

        for (int i = 0; i < count; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), preview!.X[i]); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), preview.Min[i]); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), preview.Max[i]); offset += 4;
        }

        return offset;
    }

    /// <summary>
    /// Encodes a sweep progress frame: x0 = the point currently being measured on the sweep's own
    /// axis — hertz for a <see cref="SweepAxis.Frequency"/> sweep, generator volts for a
    /// <see cref="SweepAxis.Amplitude"/> one, and 0 when not on a point — dx = the total point
    /// count, nPoints = the index reached, seq = the phase as its <see cref="ThdSweepPhase"/>
    /// ordinal. No payload.
    ///
    /// One x slot for two possible units is deliberate: the frame is a progress readout, and the
    /// client already knows which axis it started (it chose the endpoint). Splitting it into two
    /// message types would double the decoder for a label.
    ///
    /// The phase rides in <c>seq</c> rather than in <see cref="StreamFlags"/> because it is an
    /// enumeration, not a set of independent bits — a sweep is determining its level, or measuring
    /// the noise floor, or sweeping, never two at once.
    /// </summary>
    public static byte[] EncodeSweepProgress(int index, int total, double currentX, ThdSweepPhase phase, StreamFlags flags = StreamFlags.None)
    {
        byte[] buffer = new byte[HeaderLength];
        WriteHeader(
            buffer, StreamMsgType.SweepProgress, StreamChannel.Left, flags,
            (uint)phase, (float)currentX, total, (uint)Math.Max(0, index));

        return buffer;
    }

    /// <summary>
    /// Encodes one channel's intermodulation result. Header: x0 = the located low tone (Hz),
    /// dx = the located high tone (Hz), nPoints = product count, <paramref name="held"/> sets
    /// <see cref="StreamFlags.Held"/> exactly as the meters frame it follows. Payload, all
    /// little-endian:
    /// <code>
    /// 20  u8   method            -- IntermodulationMethod ordinal (0 SMPTE, 1 CCIF)
    /// 21  u8   maxOrder
    /// 22  u16  (padding)
    /// 24  f32  toneLowDbv
    /// 28  f32  toneHighDbv
    /// 32  f32  imdPercent
    /// 36  f32  sineEquivalentDbv -- 20·log10(V1 + V2), the pair's peak as a sine level
    /// 40  f32  combinedRmsDbv    -- 20·log10(sqrt(V1² + V2²)), the pair's true RMS
    /// 44  f32  referenceDbv      -- what every dBc below is relative to
    /// 48  u32  orderCount
    /// 52  (u32 order, f32 percent) * orderCount     -- per-order figures, ascending order
    /// ..  (f32 freqHz, f32 dbv, f32 dbc, i32 m, i32 n, u32 order) * nPoints   -- every product
    /// </code>
    /// IMD in dB is derived client-side from the percentage, as THD dB is.
    /// </summary>
    public static byte[] EncodeIntermodulation(StreamChannel channel, uint seq, IntermodulationResult imd, bool held)
    {
        const int scalarsLength = 4 + (6 * sizeof(float)) + sizeof(uint);
        int orderCount = imd.PerOrder.Count;
        int productCount = imd.Products.Count;
        int length = HeaderLength + scalarsLength + (orderCount * 8) + (productCount * 24);
        byte[] buffer = new byte[length];

        WriteHeader(
            buffer, StreamMsgType.Intermodulation, channel, held ? StreamFlags.Held : StreamFlags.None,
            seq, (float)imd.ToneLowFreqHz, (float)imd.ToneHighFreqHz, (uint)productCount);

        int offset = HeaderLength;
        buffer[offset++] = (byte)imd.Method;
        buffer[offset++] = (byte)imd.MaxOrder;
        offset += 2;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.ToneLowDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.ToneHighDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.ImdPercent); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.SineEquivalentDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.CombinedRmsDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)imd.ReferenceDbv); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)orderCount); offset += 4;

        foreach (var (order, ratio) in imd.PerOrder)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)order); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)(ratio * 100.0)); offset += 4;
        }

        foreach (var product in imd.Products)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)product.FrequencyHz); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)product.AmplitudeDbv); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)product.Dbc); offset += 4;
            BinaryPrimitives.WriteInt32LittleEndian(buffer.AsSpan(offset, 4), product.M); offset += 4;
            BinaryPrimitives.WriteInt32LittleEndian(buffer.AsSpan(offset, 4), product.N); offset += 4;
            BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)product.Order); offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Encodes one frequency-response curve. Header: x0/dx are the band's low and high edge
    /// frequencies, nPoints the column count, channel the <see cref="FrequencyResponseTraceKind"/>.
    /// Payload, all little-endian:
    /// <code>
    /// per column (28 bytes x nPoints):
    ///   f32  freqHz
    ///   f32  magnitudeMinDb
    ///   f32  magnitudeMaxDb
    ///   f32  phaseDeg
    ///   f32  coherence
    ///   f32  groupDelayS
    ///   f32  phaseDelayS
    /// then two bandwidth readings (+-1 dB, then -3 dB), 20 bytes each:
    ///   f32  dropDb
    ///   f32  lowerHz
    ///   f32  upperHz
    ///   f32  bandwidthHz
    ///   u8   lowerClamped
    ///   u8   upperClamped
    ///   u8   symmetric
    ///   u8   (padding)
    /// then:
    ///   f32  peakDb
    ///   f32  peakFreqHz
    ///   f32  referenceDb
    ///   u8   referenceMode (BandwidthReferenceMode)
    ///   u8   referenceFellBackToPeak
    ///   u16  (padding)
    /// </code>
    ///
    /// <para>The reference rides on the trace rather than on each reading because both readings
    /// share one by construction -- see <c>BandwidthAnalyzer.FindReference</c>. The client needs it
    /// to draw the reference line and its thresholds, which it cannot re-derive from the columns:
    /// these are decimated and the corners were deliberately searched on the full-resolution
    /// trace.</para>
    ///
    /// Both magnitude values are sent, and a client must draw both: the max as the line and the min
    /// as a band under it. Plotting the max alone redraws a rippled response as a curve riding along
    /// the top of its own ripple — the same aggregation bias the spectrum path's min/max band exists
    /// to avoid.
    /// </summary>
    public static byte[] EncodeFrequencyResponse(FrequencyResponseTrace trace, StreamFlags origin = StreamFlags.None)
    {
        RequireOriginFlag(origin);
        int columns = trace.FreqHz.Length;
        if (trace.MagnitudeMinDb.Length != columns || trace.MagnitudeMaxDb.Length != columns
            || trace.PhaseDeg.Length != columns || trace.Coherence.Length != columns
            || trace.GroupDelayS.Length != columns || trace.PhaseDelayS.Length != columns)
        {
            throw new ArgumentException("Every trace array must be the same length.", nameof(trace));
        }

        const int perColumn = 7 * sizeof(float);
        const int perBandwidth = (4 * sizeof(float)) + 4;
        const int trailer = (3 * sizeof(float)) + 4;

        byte[] buffer = new byte[HeaderLength + (columns * perColumn) + (2 * perBandwidth) + trailer];
        WriteHeader(
            buffer, StreamMsgType.FrequencyResponse, (byte)trace.Kind,
            StreamFlags.Decimated | StreamFlags.LogSpaced | origin,
            seq: 0,
            (float)trace.StartFreqHz, (float)trace.EndFreqHz, (uint)columns);

        int offset = HeaderLength;
        for (int i = 0; i < columns; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), trace.FreqHz[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 4, 4), trace.MagnitudeMinDb[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 8, 4), trace.MagnitudeMaxDb[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 12, 4), trace.PhaseDeg[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 16, 4), trace.Coherence[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 20, 4), trace.GroupDelayS[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 24, 4), trace.PhaseDelayS[i]);
            offset += perColumn;
        }

        offset = WriteBandwidth(buffer, offset, trace.OneDb);
        offset = WriteBandwidth(buffer, offset, trace.ThreeDb);

        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)trace.PeakDb);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 4, 4), (float)trace.PeakFreqHz);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 8, 4), (float)trace.ReferenceDb);
        buffer[offset + 12] = (byte)trace.ReferenceMode;
        buffer[offset + 13] = trace.ReferenceFellBackToPeak ? (byte)1 : (byte)0;

        return buffer;
    }

    /// <summary>
    /// How many records a running measurement has taken. Header only: seq is the
    /// <see cref="FrequencyResponsePhase"/> ordinal, nPoints the records taken, dx the total, and x0
    /// the generator level in dBV. Same shape as <see cref="EncodeSweepProgress"/>, and for the same
    /// reason — the phase is an enumeration, not a set of independent bits, so it rides in seq
    /// rather than in the flags.
    ///
    /// <para>The level is here rather than left to the status endpoint because in output-voltage
    /// mode it is <i>solved</i> by the probe, so it is the one number a reader most wants during a
    /// run — and nothing polls status while one is going, which left the readout showing whatever
    /// the previous run had settled on.</para>
    /// </summary>
    public static byte[] EncodeFrequencyResponseProgress(
        int taken, int total, FrequencyResponsePhase phase, double generatorAmpDbv, StreamFlags origin = StreamFlags.None,
        bool warningChanged = false)
    {
        RequireOriginFlag(origin);
        byte[] buffer = new byte[HeaderLength];
        WriteHeader(
            buffer, StreamMsgType.FrequencyResponseProgress, (byte)StreamChannel.Left,
            origin | (warningChanged ? StreamFlags.WarningChanged : StreamFlags.None),
            (uint)phase, (float)generatorAmpDbv, total, (uint)Math.Max(0, taken));

        return buffer;
    }

    /// <summary>
    /// One measured point's decimated spectrum and waveform, on one input. Header: x0 = the point's
    /// frequency (Hz), dx = 0, nPoints = 0, seq = the point's index in the run, channel = the input
    /// (0 left, 1 right). Payload, all little-endian:
    /// <code>
    /// 20  u32 fftCount, (f32 freqHz, f32 dbvMin, f32 dbvMax) * fftCount      -- 0 = absent
    /// ..  u32 scopeCount, (f32 timeS, f32 vMin, f32 vMax) * scopeCount       -- 0 = absent
    /// </code>
    ///
    /// <para>Its own message type rather than a field on <see cref="FrequencyResponse"/>: a preview
    /// belongs to one point and never changes, while the trace frames are rebuilt and resent in full
    /// after every point — carrying the previews with them would re-encode the whole set once per
    /// point, which grows quadratically with the length of the run.</para>
    ///
    /// <para><paramref name="origin"/> is the same discriminator the trace and progress frames
    /// carry, so a client routes all three by one rule — see <see cref="RequireOriginFlag"/>. Only
    /// the stepped-sine response sends these today; a chirp has no points.</para>
    /// </summary>
    public static byte[] EncodeResponsePreview(ResponsePointPreview preview, uint pointIndex, StreamFlags origin)
    {
        RequireOriginFlag(origin);

        int fftCount = preview.Fft?.X.Length ?? 0;
        int scopeCount = preview.Scope?.X.Length ?? 0;

        byte[] buffer = new byte[HeaderLength
            + sizeof(uint) + (fftCount * 3 * sizeof(float))
            + sizeof(uint) + (scopeCount * 3 * sizeof(float))];

        var channel = preview.Channel == 1 ? StreamChannel.Right : StreamChannel.Left;
        WriteHeader(buffer, StreamMsgType.ResponsePreview, channel, origin, pointIndex, (float)preview.FreqHz, 0f, 0);

        int offset = WriteSweepPreview(buffer, HeaderLength, preview.Fft);
        WriteSweepPreview(buffer, offset, preview.Scope);

        return buffer;
    }

    /// <summary>
    /// The only bits a response frame's origin may carry: none (the chirp), <see cref="StreamFlags.SteppedResponse"/>
    /// or <see cref="StreamFlags.Crosstalk"/>. Anything else in the argument is a caller passing the
    /// wrong flag, which would silently route the frame to the wrong screen.
    /// </summary>
    private static void RequireOriginFlag(StreamFlags origin)
    {
        const StreamFlags allowed = StreamFlags.SteppedResponse | StreamFlags.Crosstalk | StreamFlags.OutputImpedance;
        if ((origin & ~allowed) != 0 || System.Numerics.BitOperations.PopCount((uint)origin) > 1)
            throw new ArgumentOutOfRangeException(nameof(origin), origin, "A frame's origin is none, SteppedResponse, Crosstalk or OutputImpedance.");
    }

    /// <summary>
    /// One impedance curve: five floats per column, then the peak and the frequency it sits at.
    ///
    /// <para>The same column layout a frequency-response frame uses, minus its two bandwidth blocks.
    /// The magnitude pair is <b>dB relative to 1 ohm</b> for a DUT curve and a plain dB ratio for a
    /// calibration standard, which the channel byte's <see cref="ImpedanceTraceKind"/> distinguishes.
    /// The trailing peak is the largest |Z| in the analysed band -- a driver's resonance -- rather
    /// than a response maximum.</para>
    /// </summary>
    /// <param name="origin">None for the impedance runner, <see cref="StreamFlags.OutputImpedance"/> for the output-impedance runner's curve.</param>
    /// <param name="passesCompleted">
    /// The passes the run had completed when this curve was published, carried in the header's
    /// otherwise unused <c>seq</c>. A continuous noise run publishes a curve after every record, so
    /// counting curves counted records; the client reads the figure instead. 0 where nobody counts.
    /// </param>
    public static byte[] EncodeImpedance(ImpedanceTrace trace, StreamFlags origin = StreamFlags.None, int passesCompleted = 0)
    {
        RequireOriginFlag(origin);
        int columns = trace.FreqHz.Length;
        if (trace.MagnitudeMinDbOhms.Length != columns || trace.MagnitudeMaxDbOhms.Length != columns
            || trace.PhaseDeg.Length != columns || trace.Coherence.Length != columns)
        {
            throw new ArgumentException("Every trace array must be the same length.", nameof(trace));
        }

        const int perColumn = 5 * sizeof(float);
        const int trailer = 2 * sizeof(float);

        byte[] buffer = new byte[HeaderLength + (columns * perColumn) + trailer];
        WriteHeader(
            buffer, StreamMsgType.Impedance, (byte)trace.Kind,
            StreamFlags.Decimated | StreamFlags.LogSpaced | origin,
            seq: (uint)Math.Max(0, passesCompleted),
            (float)trace.StartFreqHz, (float)trace.EndFreqHz, (uint)columns);

        int offset = HeaderLength;
        for (int i = 0; i < columns; i++)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), trace.FreqHz[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 4, 4), trace.MagnitudeMinDbOhms[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 8, 4), trace.MagnitudeMaxDbOhms[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 12, 4), trace.PhaseDeg[i]);
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 16, 4), trace.Coherence[i]);
            offset += perColumn;
        }

        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)trace.PeakDbOhms);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset + 4, 4), (float)trace.PeakFreqHz);

        return buffer;
    }

    /// <summary>Where a running impedance measurement has got. Header only, laid out exactly as the frequency response's.</summary>
    public static byte[] EncodeImpedanceProgress(
        int taken, int total, FrequencyResponsePhase phase, double generatorAmpDbv, StreamFlags origin = StreamFlags.None,
        bool warningChanged = false)
    {
        RequireOriginFlag(origin);
        byte[] buffer = new byte[HeaderLength];
        WriteHeader(
            buffer, StreamMsgType.ImpedanceProgress, (byte)StreamChannel.Left,
            origin | (warningChanged ? StreamFlags.WarningChanged : StreamFlags.None),
            (uint)phase, (float)generatorAmpDbv, total, (uint)Math.Max(0, taken));

        return buffer;
    }

    private static int WriteBandwidth(Span<byte> buffer, int offset, BandwidthReading reading)
    {
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(offset, 4), (float)reading.DropDb);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(offset + 4, 4), (float)reading.LowerHz);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(offset + 8, 4), (float)reading.UpperHz);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(offset + 12, 4), (float)reading.BandwidthHz);
        buffer[offset + 16] = reading.LowerClamped ? (byte)1 : (byte)0;
        buffer[offset + 17] = reading.UpperClamped ? (byte)1 : (byte)0;
        buffer[offset + 18] = reading.Symmetric ? (byte)1 : (byte)0;
        buffer[offset + 19] = 0;
        return offset + 20;
    }

    private static void WriteHeader(
        Span<byte> buffer, StreamMsgType msgType, StreamChannel channel, StreamFlags flags, uint seq, float x0, float dx, uint nPoints)
        => WriteHeader(buffer, msgType, (byte)channel, flags, seq, x0, dx, nPoints);

    private static void WriteHeader(
        Span<byte> buffer, StreamMsgType msgType, byte channel, StreamFlags flags, uint seq, float x0, float dx, uint nPoints)
    {
        buffer[0] = (byte)msgType;
        buffer[1] = channel;
        BinaryPrimitives.WriteUInt16LittleEndian(buffer.Slice(2, 2), (ushort)flags);
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.Slice(4, 4), seq);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(8, 4), x0);
        BinaryPrimitives.WriteSingleLittleEndian(buffer.Slice(12, 4), dx);
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.Slice(16, 4), nPoints);
    }

    public static StreamFrameHeader DecodeHeader(ReadOnlySpan<byte> frame)
    {
        if (frame.Length < HeaderLength)
            throw new ArgumentException($"Frame too short: {frame.Length} bytes, header is {HeaderLength}.", nameof(frame));

        return new StreamFrameHeader(
            (StreamMsgType)frame[0],
            (StreamChannel)frame[1],
            (StreamFlags)BinaryPrimitives.ReadUInt16LittleEndian(frame.Slice(2, 2)),
            BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(4, 4)),
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(8, 4)),
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(12, 4)),
            BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(16, 4)));
    }

    /// <summary>
    /// Decodes a spectrum/scope frame's per-column payload. <paramref name="frame"/> must have
    /// <see cref="StreamFlags.Decimated"/> set. The stride comes from
    /// <see cref="StreamFlags.ColumnMeans"/> rather than being assumed, because the spectrum frames
    /// carry four values per column and the sweep screens' previews carry three.
    /// </summary>
    public static SpectrumColumn[] DecodeSpectrumColumns(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if ((header.Flags & StreamFlags.Decimated) == 0)
            throw new ArgumentException("Frame is not a decimated min/max payload.", nameof(frame));

        bool withMeans = (header.Flags & StreamFlags.ColumnMeans) != 0;
        int stride = (withMeans ? 4 : 3) * sizeof(float);

        var result = new SpectrumColumn[header.NPoints];
        int offset = HeaderLength;
        for (int i = 0; i < header.NPoints; i++)
        {
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            double min = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 4, 4));
            double max = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 8, 4));
            double? mean = withMeans
                ? BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 12, 4))
                : null;
            result[i] = new SpectrumColumn(freqHz, new MinMax(min, max), mean);
            offset += stride;
        }

        return result;
    }

    /// <summary>Decodes a scope frame's raw f32 sample payload. <paramref name="frame"/> must be a <see cref="StreamMsgType.Scope"/> frame.</summary>
    public static float[] DecodeScopeSamples(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.Scope)
            throw new ArgumentException("Frame is not a scope frame.", nameof(frame));

        var result = new float[header.NPoints];
        int offset = HeaderLength;
        for (int i = 0; i < header.NPoints; i++)
        {
            result[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            offset += 4;
        }

        return result;
    }

    public static DecodedMeters DecodeMeters(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.Meters)
            throw new ArgumentException("Frame is not a meters frame.", nameof(frame));

        int offset = HeaderLength;
        float thdPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float thdNPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float snrDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float fundamentalDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float noiseFloorDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float peakDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float totalRmsDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint otherPeakCount = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint averagesTaken = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;

        var harmonics = new (float FreqHz, float Dbc)[header.NPoints];
        for (int i = 0; i < header.NPoints; i++)
        {
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbc = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            harmonics[i] = (freqHz, dbc);
        }

        var otherPeaks = new (float FreqHz, float Dbc)[otherPeakCount];
        for (int i = 0; i < otherPeakCount; i++)
        {
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbc = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            otherPeaks[i] = (freqHz, dbc);
        }

        // The per-harmonic noise block is optional on read: a frame written before it existed ends here.
        var noiseDbc = new float[header.NPoints];
        bool hasNoise = frame.Length >= offset + (header.NPoints * 4);
        for (int i = 0; i < header.NPoints; i++)
        {
            noiseDbc[i] = hasNoise ? BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)) : float.NaN;
            offset += hasNoise ? 4 : 0;
        }

        return new DecodedMeters(
            header.X0, header.Dx, thdPercent, thdNPercent, snrDb, fundamentalDbv, noiseFloorDbv, peakDbv, totalRmsDbv,
            harmonics, otherPeaks, averagesTaken, noiseDbc);
    }

    /// <summary>
    /// Encodes a <see cref="StreamMsgType.NoiseFigures"/> frame. Header: x0 = the measurement band's
    /// low edge (Hz), dx = its high edge, nPoints = 0. Payload:
    /// <code>
    /// 20  f32  bandRmsDbv               -- RMS of everything in the band, weighted
    /// 24  f32  noiseDensityDbvPerRootHz -- mean density over the band less the notch/harmonics, weighted
    /// 28  f32  enbwHz                   -- the window's equivalent noise bandwidth at this fs and N
    /// 32  u8   weighting standard       -- Tonebench.Dsp.WeightingStandard
    /// 33  u8   user mask                -- bit 0 = user table 1, bit 1 = user table 2
    /// 34  u8   mains excluded           -- 1 when the hum really was left out; see NoiseFigures.MainsExcluded
    /// 35  u8   reserved
    /// 36  f32  mains frequency Hz       -- 0 when it was not excluded
    /// </code>
    /// </summary>
    public static byte[] EncodeNoiseFigures(StreamChannel channel, uint seq, NoiseFigures noise, bool held)
    {
        byte[] buffer = new byte[HeaderLength + (3 * sizeof(float)) + 4 + sizeof(float)];
        WriteHeader(
            buffer, StreamMsgType.NoiseFigures, channel, held ? StreamFlags.Held : StreamFlags.None,
            seq, noise.MeasurementLoFreqHz, noise.MeasurementHiFreqHz, 0);

        int offset = HeaderLength;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), noise.BandRmsDbv); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), noise.NoiseDensityDbvPerRootHz); offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), noise.EnbwHz); offset += 4;
        buffer[offset++] = (byte)noise.Weighting.Standard;
        buffer[offset++] = (byte)((noise.Weighting.User1 ? 1 : 0) | (noise.Weighting.User2 ? 2 : 0));
        buffer[offset++] = noise.MainsExcluded ? (byte)1 : (byte)0;
        offset++; // reserved, keeps the frequency on a 4-byte boundary
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), noise.MainsFrequencyHz);
        return buffer;
    }

    /// <summary>Decodes a <see cref="StreamMsgType.NoiseFigures"/> frame — see <see cref="EncodeNoiseFigures"/> for the layout.</summary>
    public static DecodedNoiseFigures DecodeNoiseFigures(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.NoiseFigures)
            throw new ArgumentException("Frame is not a noise-figures frame.", nameof(frame));

        int offset = HeaderLength;
        float bandRmsDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float densityDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float enbwHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        var standard = (WeightingStandard)frame[offset++];
        byte userMask = frame[offset++];
        bool mainsExcluded = frame[offset++] != 0;
        offset++; // reserved
        float mainsFrequencyHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));

        return new DecodedNoiseFigures(
            header.Channel, header.Seq, header.X0, header.Dx, bandRmsDbv, densityDbv, enbwHz,
            new WeightingSpec(standard, (userMask & 1) != 0, (userMask & 2) != 0),
            (header.Flags & StreamFlags.Held) != 0,
            mainsExcluded,
            mainsFrequencyHz);
    }

    /// <summary>
    /// The header-only <see cref="StreamMsgType.Intermodulation"/> frame carrying
    /// <see cref="StreamFlags.IntermodulationUnresolved"/> — see that flag for when it is sent.
    /// </summary>
    public static byte[] EncodeIntermodulationUnresolved(StreamChannel channel, uint seq)
    {
        byte[] buffer = new byte[HeaderLength];
        WriteHeader(buffer, StreamMsgType.Intermodulation, channel, StreamFlags.IntermodulationUnresolved, seq, 0f, 0f, 0);
        return buffer;
    }

    /// <summary>Decodes an <see cref="StreamMsgType.Intermodulation"/> frame — see <see cref="EncodeIntermodulation"/> for the layout.</summary>
    /// <exception cref="ArgumentException">The frame is the header-only unresolved one (check its flags first).</exception>
    public static DecodedIntermodulation DecodeIntermodulation(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.Intermodulation)
            throw new ArgumentException("Frame is not an intermodulation frame.", nameof(frame));
        if ((header.Flags & StreamFlags.IntermodulationUnresolved) != 0)
            throw new ArgumentException("Frame is an unresolved intermodulation marker and has no payload.", nameof(frame));

        int offset = HeaderLength;
        var method = (IntermodulationMethod)frame[offset++];
        int maxOrder = frame[offset++];
        offset += 2;
        float toneLowDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float toneHighDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float imdPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float sineEquivalentDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float combinedRmsDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float referenceDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint orderCount = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;

        var perOrder = new (int Order, float Percent)[orderCount];
        for (int i = 0; i < orderCount; i++)
        {
            int order = (int)BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
            float percent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            perOrder[i] = (order, percent);
        }

        var products = new DecodedIntermodulationProduct[header.NPoints];
        for (int i = 0; i < header.NPoints; i++)
        {
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbc = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            int m = BinaryPrimitives.ReadInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
            int n = BinaryPrimitives.ReadInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
            int order = (int)BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
            products[i] = new DecodedIntermodulationProduct(freqHz, dbv, dbc, m, n, order);
        }

        return new DecodedIntermodulation(
            header.X0, header.Dx, method, maxOrder, toneLowDbv, toneHighDbv, imdPercent, sineEquivalentDbv, combinedRmsDbv,
            referenceDbv, perOrder, products, (header.Flags & StreamFlags.Held) != 0);
    }

    /// <summary>
    /// Encodes one channel's multitone result. Header: x0 = the comb's RMS level (dBV), dx = TD+N
    /// as a ratio, nPoints = tone count; <paramref name="held"/> sets <see cref="StreamFlags.Held"/>
    /// like the meters frame it follows. Payload, little-endian:
    /// <code>
    /// 20  u32  bandCount          -- always toneCount - 1
    /// 24  u32  resolvedBands
    /// 28  (f32 freqHz, f32 dbv) * nPoints                       -- every tone, ascending
    /// ..  (u8 resolved, u8 u8 u8 padding,
    ///      f32 highestHz, f32 highestDbv, f32 highestDbr, f32 dnDbr) * bandCount
    ///                                                            -- every gap, in tone order
    /// </code>
    /// An unresolved band's four figures are written as 0 -- its flag is what a reader keys on, and
    /// the negative infinity the analyzer carries for it is not something every decoder handles.
    /// </summary>
    public static byte[] EncodeMultitone(StreamChannel channel, uint seq, MultitoneResult result, bool held)
    {
        int toneCount = result.Tones.Count;
        int bandCount = result.Bands.Count;
        int length = HeaderLength + 8 + (toneCount * 8) + (bandCount * 20);
        byte[] buffer = new byte[length];

        WriteHeader(
            buffer, StreamMsgType.Multitone, channel, held ? StreamFlags.Held : StreamFlags.None,
            seq, (float)result.CombDbv, (float)result.Tdn, (uint)toneCount);

        int offset = HeaderLength;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)bandCount); offset += 4;
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)result.ResolvedBands); offset += 4;

        foreach (var tone in result.Tones)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)tone.FreqHz); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)tone.AmplitudeDbv); offset += 4;
        }

        foreach (var band in result.Bands)
        {
            buffer[offset] = band.Resolved ? (byte)1 : (byte)0;
            offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), band.Resolved ? (float)band.HighestFreqHz : 0f); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), band.Resolved ? (float)band.HighestDbv : 0f); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), band.Resolved ? (float)band.HighestDbr : 0f); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), band.Resolved ? (float)band.DnDbr : 0f); offset += 4;
        }

        return buffer;
    }

    /// <summary>Decodes a <see cref="StreamMsgType.Multitone"/> frame -- see <see cref="EncodeMultitone"/> for the layout.</summary>
    public static DecodedMultitone DecodeMultitone(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.Multitone)
            throw new ArgumentException("Frame is not a multitone frame.", nameof(frame));

        int offset = HeaderLength;
        uint bandCount = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint resolvedBands = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;

        var tones = new (float FreqHz, float Dbv)[header.NPoints];
        for (int i = 0; i < header.NPoints; i++)
        {
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            tones[i] = (freqHz, dbv);
        }

        var bands = new DecodedMultitoneBand[bandCount];
        for (int i = 0; i < bandCount; i++)
        {
            bool resolved = frame[offset] != 0;
            offset += 4;
            float highestHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float highestDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float highestDbr = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dnDbr = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            bands[i] = new DecodedMultitoneBand(resolved, highestHz, highestDbv, highestDbr, dnDbr);
        }

        return new DecodedMultitone(header.X0, header.Dx, (int)resolvedBands, tones, bands, (header.Flags & StreamFlags.Held) != 0);
    }

    /// <summary>
    /// Encodes one channel's mains lines. Header: x0 = the mains frequency, dx = the record's bin
    /// width, nPoints = line count; <paramref name="held"/> sets <see cref="StreamFlags.Held"/>.
    /// Payload, little-endian:
    /// <code>
    /// 20  u8   resolved, u8 u8 u8 padding
    /// 24  f32  requiredBinHz      -- the widest bin that resolves the lines
    /// 28  (u32 order, f32 freqHz, f32 dbv, f32 floorDbv) * nPoints
    /// </code>
    /// An unresolved record carries no lines: the flag and the required bin are what a reader shows.
    /// </summary>
    public static byte[] EncodeMainsLines(StreamChannel channel, uint seq, MainsLineResult result, bool held)
    {
        int count = result.Lines.Count;
        byte[] buffer = new byte[HeaderLength + 8 + (count * 16)];

        WriteHeader(
            buffer, StreamMsgType.MainsLines, channel, held ? StreamFlags.Held : StreamFlags.None,
            seq, (float)result.MainsHz, (float)result.BinSizeHz, (uint)count);

        int offset = HeaderLength;
        buffer[offset] = result.Resolved ? (byte)1 : (byte)0;
        offset += 4;
        BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)result.RequiredBinHz); offset += 4;

        foreach (var line in result.Lines)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(offset, 4), (uint)line.Order); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)line.FrequencyHz); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)line.AmplitudeDbv); offset += 4;
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)line.FloorDbv); offset += 4;
        }

        return buffer;
    }

    /// <summary>
    /// Encodes a <see cref="StreamMsgType.LevelMeters"/> frame. Header: x0 = the input's digital full
    /// scale on the range in force (RMS-referenced dBV), dx = the time this frame covers (s),
    /// nPoints = 0. Payload:
    /// <code>
    /// 20  f32  peakDbfs     -- sample peak, falling 20 dB in 1.7 s
    /// 24  f32  rmsFastDbv
    /// 28  f32  rmsSlowDbv
    /// 32  f32  vuDbv
    /// 36  f32  ppmTypeIDbv  -- the highest in the interval, as is the next
    /// 40  f32  ppmTypeIIDbv
    /// 44  u8   over         -- a sample reached full scale in the interval
    /// 45  u8[3] reserved
    /// </code>
    /// </summary>
    public static byte[] EncodeLevelMeters(StreamChannel channel, uint seq, in LevelMeterFigures figures)
    {
        byte[] buffer = new byte[HeaderLength + (6 * sizeof(float)) + 4];
        WriteHeader(buffer, StreamMsgType.LevelMeters, channel, StreamFlags.None, seq, (float)figures.FullScaleDbv, (float)figures.IntervalS, 0);

        ReadOnlySpan<double> levels =
        [
            figures.PeakDbfs, figures.Levels.RmsFastDbv, figures.Levels.RmsSlowDbv, figures.Levels.VuDbv,
            figures.Levels.PpmTypeIDbv, figures.Levels.PpmTypeIIDbv,
        ];
        int offset = HeaderLength;
        foreach (double level in levels)
        {
            BinaryPrimitives.WriteSingleLittleEndian(buffer.AsSpan(offset, 4), (float)level);
            offset += 4;
        }

        buffer[offset] = figures.Over ? (byte)1 : (byte)0;
        return buffer;
    }

    /// <summary>Decodes a <see cref="StreamMsgType.LevelMeters"/> frame -- see <see cref="EncodeLevelMeters"/> for the layout.</summary>
    public static LevelMeterFigures DecodeLevelMeters(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.LevelMeters)
            throw new ArgumentException("Frame is not a level-meters frame.", nameof(frame));

        Span<float> levels = stackalloc float[6];
        for (int i = 0; i < levels.Length; i++)
            levels[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(HeaderLength + (4 * i), 4));

        return new LevelMeterFigures(
            header.X0, levels[0], frame[HeaderLength + 24] != 0,
            new LevelMeterReading(levels[1], levels[2], levels[3], levels[4], levels[5]), header.Dx);
    }

    /// <summary>
    /// Encodes a <see cref="StreamMsgType.Goniometer"/> frame. Header: channel 0, dx = the time this
    /// frame covers (s), nPoints = the number of directions. Payload:
    /// <code>
    /// 20  f32  leftDbv, rightDbv, midDbv, sideDbv  -- RMS over 300 ms
    /// 36  f32  correlation                         -- NaN where an input is exactly silent
    /// 40  f32  directionDbv[nPoints]               -- clockwise from mono, the highest in the interval
    /// </code>
    /// </summary>
    public static byte[] EncodeGoniometer(uint seq, GoniometerReading reading, double intervalS)
    {
        int directions = reading.DirectionsDbv.Length;
        byte[] buffer = new byte[HeaderLength + ((5 + directions) * sizeof(float))];
        WriteHeader(buffer, StreamMsgType.Goniometer, StreamChannel.Left, StreamFlags.None, seq, 0f, (float)intervalS, (uint)directions);

        var payload = buffer.AsSpan(HeaderLength);
        ReadOnlySpan<double> figures =
            [reading.LeftDbv, reading.RightDbv, reading.MidDbv, reading.SideDbv, reading.Correlation ?? double.NaN];
        for (int i = 0; i < figures.Length; i++)
            BinaryPrimitives.WriteSingleLittleEndian(payload[(4 * i)..], (float)figures[i]);
        for (int i = 0; i < directions; i++)
            BinaryPrimitives.WriteSingleLittleEndian(payload[(4 * (figures.Length + i))..], (float)reading.DirectionsDbv[i]);
        return buffer;
    }

    /// <summary>Decodes a <see cref="StreamMsgType.Goniometer"/> frame -- see <see cref="EncodeGoniometer"/> for the layout.</summary>
    public static GoniometerReading DecodeGoniometer(byte[] frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.Goniometer)
            throw new ArgumentException("Frame is not a goniometer frame.", nameof(frame));

        double At(int i) => BinaryPrimitives.ReadSingleLittleEndian(frame.AsSpan(HeaderLength + (4 * i), 4));
        double correlation = At(4);
        return new GoniometerReading(
            [.. Enumerable.Range(0, (int)header.NPoints).Select(i => At(5 + i))],
            At(0), At(1), At(2), At(3), double.IsNaN(correlation) ? null : correlation);
    }

    /// <summary>Decodes a <see cref="StreamMsgType.MainsLines"/> frame -- see <see cref="EncodeMainsLines"/> for the layout.</summary>
    public static DecodedMainsLines DecodeMainsLines(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.MainsLines)
            throw new ArgumentException("Frame is not a mains-lines frame.", nameof(frame));

        int offset = HeaderLength;
        bool resolved = frame[offset] != 0;
        offset += 4;
        float requiredBinHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;

        var lines = new DecodedMainsLine[header.NPoints];
        for (int i = 0; i < header.NPoints; i++)
        {
            int order = (int)BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;
            float freqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float dbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            float floorDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            lines[i] = new DecodedMainsLine(order, freqHz, dbv, floorDbv);
        }

        return new DecodedMainsLines(header.X0, header.Dx, resolved, requiredBinHz, lines, (header.Flags & StreamFlags.Held) != 0);
    }

    /// <summary>Decodes a <see cref="StreamMsgType.SweepPoint"/> frame — see <see cref="EncodeSweepPoint"/> for the layout.</summary>
    public static DecodedSweepPoint DecodeSweepPoint(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.SweepPoint)
            throw new ArgumentException($"Frame is {header.MsgType}, not a sweep point.", nameof(frame));

        int offset = HeaderLength;
        float thdPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float thdNPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float snrDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float fundamentalDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float gainDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float powerWatt = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float d6PlusPercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float noisePercent = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        float generatorDbv = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        uint harmonicCount = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)); offset += 4;

        var harmonicPercent = new float[harmonicCount];
        for (int i = 0; i < harmonicCount; i++)
        {
            harmonicPercent[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            offset += 4;
        }

        var previewFft = ReadSweepPreview(frame, ref offset);
        var previewScope = ReadSweepPreview(frame, ref offset);

        float? normalizedThd = NullIfNan(BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4))); offset += 4;
        float? normalizedD6Plus = NullIfNan(BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4))); offset += 4;
        var normalizedHarmonics = new float?[NormalizedHarmonicSlots];
        for (int i = 0; i < NormalizedHarmonicSlots; i++)
        {
            normalizedHarmonics[i] = NullIfNan(BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)));
            offset += 4;
        }

        // Read only when present: a frame from before the field existed simply ends here.
        int suspect = frame.Length >= offset + 4 ? (int)BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4)) : 0;

        return new DecodedSweepPoint(
            header.X0, header.Channel, header.Seq, thdPercent, thdNPercent, snrDb, fundamentalDbv,
            gainDb, powerWatt, d6PlusPercent, noisePercent, generatorDbv, harmonicPercent, previewFft, previewScope,
            normalizedThd, normalizedHarmonics, normalizedD6Plus, suspect);
    }

    private static SweepPreviewSeries? ReadSweepPreview(ReadOnlySpan<byte> frame, ref int offset)
    {
        uint count = BinaryPrimitives.ReadUInt32LittleEndian(frame.Slice(offset, 4));
        offset += 4;
        if (count == 0)
            return null;

        var x = new float[count];
        var min = new float[count];
        var max = new float[count];
        for (int i = 0; i < count; i++)
        {
            x[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            min[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
            max[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)); offset += 4;
        }

        return new SweepPreviewSeries(x, min, max);
    }

    /// <summary>Decodes a <see cref="StreamMsgType.SweepProgress"/> frame — see <see cref="EncodeSweepProgress"/>.</summary>
    public static DecodedSweepProgress DecodeSweepProgress(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.SweepProgress)
            throw new ArgumentException($"Frame is {header.MsgType}, not sweep progress.", nameof(frame));

        return new DecodedSweepProgress((int)header.NPoints, (int)header.Dx, header.X0, (ThdSweepPhase)header.Seq);
    }

    /// <summary>Decodes a <see cref="StreamMsgType.FrequencyResponse"/> frame — see <see cref="EncodeFrequencyResponse"/>.</summary>
    public static FrequencyResponseTrace DecodeFrequencyResponse(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.FrequencyResponse)
            throw new ArgumentException($"Frame is {header.MsgType}, not a frequency response.", nameof(frame));

        int columns = (int)header.NPoints;
        var freqHz = new float[columns];
        var magMin = new float[columns];
        var magMax = new float[columns];
        var phaseDeg = new float[columns];
        var coherence = new float[columns];
        var groupDelayS = new float[columns];
        var phaseDelayS = new float[columns];

        int offset = HeaderLength;
        for (int i = 0; i < columns; i++)
        {
            freqHz[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
            magMin[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 4, 4));
            magMax[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 8, 4));
            phaseDeg[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 12, 4));
            coherence[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 16, 4));
            groupDelayS[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 20, 4));
            phaseDelayS[i] = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 24, 4));
            offset += 28;
        }

        (var oneDb, offset) = ReadBandwidth(frame, offset);
        (var threeDb, offset) = ReadBandwidth(frame, offset);

        float peakDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4));
        float peakFreqHz = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 4, 4));
        float referenceDb = BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 8, 4));
        var referenceMode = (BandwidthReferenceMode)frame[offset + 12];
        bool fellBackToPeak = frame[offset + 13] != 0;

        return new FrequencyResponseTrace(
            (FrequencyResponseTraceKind)(byte)header.Channel,
            header.X0, header.Dx,
            freqHz, magMin, magMax, phaseDeg, coherence, groupDelayS, phaseDelayS,
            oneDb, threeDb, peakDb, peakFreqHz,
            referenceDb, referenceMode, fellBackToPeak);
    }

    /// <summary>Decodes a <see cref="StreamMsgType.FrequencyResponseProgress"/> frame — see <see cref="EncodeFrequencyResponseProgress"/>.</summary>
    public static DecodedFrequencyResponseProgress DecodeFrequencyResponseProgress(ReadOnlySpan<byte> frame)
    {
        var header = DecodeHeader(frame);
        if (header.MsgType != StreamMsgType.FrequencyResponseProgress)
            throw new ArgumentException($"Frame is {header.MsgType}, not frequency-response progress.", nameof(frame));

        return new DecodedFrequencyResponseProgress(
            (int)header.NPoints, (int)header.Dx, (FrequencyResponsePhase)header.Seq, header.X0);
    }

    private static (BandwidthReading Reading, int Offset) ReadBandwidth(ReadOnlySpan<byte> frame, int offset)
    {
        var reading = new BandwidthReading(
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset, 4)),
            frame[offset + 18] != 0,
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 4, 4)),
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 8, 4)),
            BinaryPrimitives.ReadSingleLittleEndian(frame.Slice(offset + 12, 4)),
            frame[offset + 16] != 0,
            frame[offset + 17] != 0);

        return (reading, offset + 20);
    }
}

public readonly record struct StreamFrameHeader(
    StreamMsgType MsgType, StreamChannel Channel, StreamFlags Flags, uint Seq, float X0, float Dx, uint NPoints);

/// <param name="Mean">
/// The column's bins averaged in power and converted back, or null on a frame that carries none —
/// see <see cref="StreamFlags.ColumnMeans"/>.
/// </param>
public readonly record struct SpectrumColumn(float FreqHz, MinMax Value, double? Mean = null);

public readonly record struct DecodedImdSweepPoint(
    StreamChannel Channel, uint PointIndex, float ToneLowHz, float ToneHighHz,
    float GeneratorSineEquivalentDbv, float ToneLowDbv, float ToneHighDbv, float SineEquivalentDbv, float CombinedRmsDbv,
    float GainDb, float PowerWatt, float ImdPercent, float NoisePercent, float[] OrderPercent,
    SweepPreviewSeries? PreviewFft, SweepPreviewSeries? PreviewScope, int Suspect = 0);

public readonly record struct DecodedIntermodulationProduct(float FreqHz, float Dbv, float Dbc, int M, int N, int Order);

public readonly record struct DecodedNoiseFigures(
    StreamChannel Channel, uint Seq, float MeasurementLoFreqHz, float MeasurementHiFreqHz,
    float BandRmsDbv, float NoiseDensityDbvPerRootHz, float EnbwHz, WeightingSpec Weighting, bool Held,
    bool MainsExcluded = false, float MainsFrequencyHz = 0.0f);

public readonly record struct DecodedIntermodulation(
    float ToneLowHz, float ToneHighHz, IntermodulationMethod Method, int MaxOrder,
    float ToneLowDbv, float ToneHighDbv, float ImdPercent, float SineEquivalentDbv, float CombinedRmsDbv, float ReferenceDbv,
    (int Order, float Percent)[] PerOrder, DecodedIntermodulationProduct[] Products, bool Held);

/// <summary>One gap of a decoded multitone frame; the figures are 0 when <paramref name="Resolved"/> is false.</summary>
public readonly record struct DecodedMultitoneBand(bool Resolved, float HighestFreqHz, float HighestDbv, float HighestDbr, float DnDbr);

/// <param name="CombDbv">The comb's total RMS level.</param>
/// <param name="Tdn">Total distortion plus noise over the resolved gaps, as a ratio.</param>
public readonly record struct DecodedMultitone(
    float CombDbv, float Tdn, int ResolvedBands, (float FreqHz, float Dbv)[] Tones, DecodedMultitoneBand[] Bands, bool Held);

/// <summary>One line of a decoded mains-lines frame.</summary>
public readonly record struct DecodedMainsLine(int Order, float FreqHz, float Dbv, float FloorDbv);

public readonly record struct DecodedMainsLines(
    float MainsHz, float BinSizeHz, bool Resolved, float RequiredBinHz, DecodedMainsLine[] Lines, bool Held);

public readonly record struct DecodedMeters(
    float FundamentalFreqHz, float BinSizeHz, float ThdPercent, float ThdNPercent, float SnrDb, float FundamentalDbv,
    float NoiseFloorDbv, float PeakDbv, float TotalRmsDbv,
    (float FreqHz, float Dbc)[] Harmonics, (float FreqHz, float Dbc)[] OtherPeaks, uint AveragesTaken,
    float[]? HarmonicNoiseDbc = null);

public readonly record struct DecodedSweepPoint(
    float FreqHz, StreamChannel Channel, uint PointIndex,
    float ThdPercent, float ThdNPercent, float SnrDb, float FundamentalDbv,
    float GainDb, float PowerWatt, float D6PlusPercent, float NoisePercent, float GeneratorDbv,
    float[] HarmonicPercent, SweepPreviewSeries? PreviewFft, SweepPreviewSeries? PreviewScope,
    float? NormalizedThdPercent, float?[] NormalizedHarmonicPercent, float? NormalizedD6PlusPercent, int Suspect = 0);

/// <param name="CurrentX">The point being measured, in the sweep axis' own unit — Hz or generator volts.</param>
public readonly record struct DecodedSweepProgress(int Index, int Total, float CurrentX, ThdSweepPhase Phase);

public readonly record struct DecodedFrequencyResponseProgress(
    int Taken, int Total, FrequencyResponsePhase Phase, float GeneratorAmpDbv);
