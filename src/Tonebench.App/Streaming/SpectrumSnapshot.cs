using System.Numerics;
using Tonebench.Dsp;

namespace Tonebench.App.Streaming;

/// <summary>
/// The scalar figures <see cref="SpectrumPipeline"/> derives from one channel's PSD each tick --
/// fundamental, THD/THD+N/SNR, noise floor, peak/RMS, harmonics, and other spectral peaks. Shared
/// between the live meters broadcast and <see cref="SpectrumPipeline.LatestSnapshots"/> so a saved
/// measurement's metrics are exactly what the meters panel showed, not re-derived separately.
/// </summary>
public sealed record SpectrumMeters(
    float FundamentalFreqHz,
    float BinSizeHz,
    float ThdPercent,
    float ThdNPercent,
    float SnrDb,
    float FundamentalDbv,
    float NoiseFloorDbv,
    float PeakDbv,
    float TotalRmsDbv,
    Harmonic[] Harmonics,
    (float FreqHz, float Dbc)[] OtherPeaks,
    /// <summary>
    /// How many spectra have contributed to this tick's (possibly averaged) trace so far, capped
    /// at the configured target — see <see cref="Tonebench.Dsp.SpectrumAverager.Count"/>. 0 when
    /// averaging is off.
    /// </summary>
    int AveragesTaken,
    /// <summary>
    /// Two-tone intermodulation, present only when <see cref="SpectrumPipelineOptions.Intermodulation"/>
    /// was set for this tick and the tones were resolvable (see
    /// <see cref="IntermodulationAnalyzer.Analyze"/> for when it is null even then).
    /// </summary>
    IntermodulationResult? Intermodulation = null,
    /// <summary>
    /// Multitone distortion, present only when <see cref="SpectrumPipelineOptions.Multitone"/> was
    /// set for this tick and at least two tones of the comb were measurable.
    /// </summary>
    MultitoneResult? Multitone = null,
    /// <summary>
    /// The external input gain this channel's samples were divided by on their way into the
    /// pipeline (see <see cref="Services.ExternalGainSetting"/>), in dB. Every level on this record
    /// is the DUT's; adding this back gives the analyzer's, which is what input ranging must be
    /// fed -- see <see cref="AnalyzerPeakDbv"/>. 0 when nothing is in the path.
    /// </summary>
    float ExternalGainDb = 0f)
{
    /// <summary>
    /// The record's peak as the analyzer's own input saw it, before the external gain was undone.
    /// The one level input ranging may be given: the ladder in <see cref="Services.InputRangeSelector"/>
    /// is in the analyzer's dBV, and a DUT-referred peak through a 20 dB divider would park the
    /// range 20 dB too wide.
    /// </summary>
    public float AnalyzerPeakDbv => PeakDbv + ExternalGainDb;
}

/// <summary>
/// A signal decimated to at most a few hundred points for a small preview chart -- never the
/// full-resolution trace. <see cref="X"/> is frequency (Hz) for a spectrum preview or elapsed time
/// (s) for a scope preview; <see cref="Min"/>/<see cref="Max"/> are the min/max of whatever source
/// samples/bins fell into that column, matching <see cref="Tonebench.Dsp.SpectrumDecimator"/>'s
/// "never the mean" rule -- a single clipped peak or a harmonic spike must survive decimation in at
/// least one of the two arrays, not get averaged away. All three arrays are the same length.
/// </summary>
public sealed record SweepPreviewSeries(float[] X, float[] Min, float[] Max);

/// <summary>
/// One channel's full-resolution spectrum as last displayed, for a "save current capture"
/// action. <see cref="Dbv"/> is dBV (20*log10(Vrms)) per bin -- the amplitude-domain trace, full
/// resolution (not the ~1600-column decimated display frame). <see cref="Meters"/> is null when
/// the tick that produced this trace found no fundamental in the measurement band (e.g. the
/// loudest content in the whole spectrum sits above <c>MeasurementHiFreqHz</c>) -- the trace is
/// still perfectly saveable, it just has no derived THD/SNR/harmonics to go with it.
///
/// <see cref="PreviewFft"/>/<see cref="PreviewScope"/> are populated only when
/// <see cref="SpectrumPipelineOptions.CapturePreview"/> was on for the tick that produced this
/// snapshot -- see that option's remarks for why this isn't computed on every live tick.
///
/// <see cref="Complex"/> is likewise populated only under
/// <see cref="SpectrumPipelineOptions.RetainComplexSpectrum"/>. It is the raw one-sided DFT of the
/// windowed record, phase included, which <see cref="Dbv"/> cannot express -- the frequency-response
/// measurement divides two of them to get a transfer function, and a magnitude alone would leave it
/// unable to tell a delay from a filter.
/// </summary>
public sealed record SpectrumSnapshot(
    StreamChannel Channel,
    uint Seq,
    DateTimeOffset CapturedUtc,
    double SampleRateHz,
    double BinSizeHz,
    int FftSize,
    WindowType Window,
    WindowSums Sums,
    double[] Dbv,
    SpectrumMeters? Meters,
    SweepPreviewSeries? PreviewFft = null,
    SweepPreviewSeries? PreviewScope = null,
    Complex[]? Complex = null,
    /// <summary>
    /// The band RMS and noise density of the tick that produced this trace, under the same
    /// weighting -- present even when <see cref="Meters"/> is null, since neither needs a fundamental.
    /// </summary>
    NoiseFigures? Noise = null,
    /// <summary>
    /// The weighting the trace and the noise figures were produced under. Recorded on the snapshot
    /// rather than read from the options at save time: a weighting changed while acquisition is
    /// stopped must not relabel a trace that was captured under another.
    /// </summary>
    WeightingSpec? Weighting = null,
    /// <summary>
    /// The averaging the trace was produced with. Recorded for the same reason as
    /// <see cref="Weighting"/>, and with more at stake: an FFT size, window or averaging changed
    /// while stopped cannot re-analyse the capture (the samples are gone), so a save that read the
    /// live options would describe a trace taken under different settings.
    /// </summary>
    AveragingMode Averaging = AveragingMode.Off,
    /// <summary>The averages that were asked for -- <see cref="SpectrumPipelineOptions.AverageCount"/> at the time.</summary>
    int AverageCount = 1,
    /// <summary>The averages that had actually gone into the trace -- fewer than asked when a run was stopped early.</summary>
    int AveragesTaken = 0,
    /// <summary>
    /// What the session was doing when the trace was retained: the stimulus, the ranges, the
    /// stream's shape, and whether anything went wrong -- see <see cref="CaptureContext"/>. Null where
    /// nothing supplied one (a pipeline driven without a session, as some tests do).
    /// </summary>
    CaptureContext? Capture = null,
    /// <summary>
    /// This record's peak, as the analyzer's own input saw it, came within
    /// <see cref="SpectrumPipeline.InputOverRangeMarginDb"/> of the input range's full scale -- see
    /// <see cref="SpectrumPipeline.RetainedInputOverRange"/>. False where there is no <see cref="Capture"/>
    /// to say what the range was.
    /// </summary>
    bool InputOverRange = false,
    /// <summary>
    /// The microphone whose correction is in this trace, null for none -- recorded on the snapshot
    /// rather than read from the assignment at save time, for <see cref="Weighting"/>'s reason: a
    /// microphone changed while stopped must not relabel a trace taken through another.
    /// </summary>
    Tonebench.Data.MicrophoneEntry? Microphone = null,
    /// <summary>
    /// The worst tone-break reading over every record that went into this trace, null where none
    /// was judged -- the generator was not playing one steady tone (see
    /// <see cref="SpectrumPipelineOptions.StimulusSingleToneHz"/>), the capture was not single-shot,
    /// or the record was not mostly that tone. <see cref="ToneBreakReading.IsBreak"/> says the tone
    /// dropped out somewhere in the record: a sweep retakes such a point once.
    /// </summary>
    ToneBreakReading? ToneBreak = null);

/// <summary>
/// The session's state at the moment a trace was retained, for a save to record.
///
/// <para><b>Why a save cannot simply read the session.</b> A result is saved only once stopped, and
/// the app's Stop (web/src/deviceControl.ts) stops acquisition and then silences the generator. That
/// closes the stream and leaves the session holding a silent generator and the output range Auto
/// derives for silence -- so a save that read the live session recorded a 48 kHz capture as
/// 192 kHz (the absent stream's fallback), its stimulus as "off" and its output range as the quiet
/// one. Stamped on the retained snapshot rather than kept by the session, because the snapshot is
/// parked per measurement (<see cref="SpectrumPipeline.SwitchRetentionOwner"/>) and its record has to
/// go with it. Read on the pipeline's DSP thread: field reads only, see
/// <see cref="Services.DeviceSessionService.CaptureSaveContext"/>.</para>
/// </summary>
public sealed record CaptureContext(
    int ChannelCount,
    int BlockFrameCount,
    double InputRangeDbv,
    double OutputRangeDbv,
    bool? AutoRangeEnabled,
    Tonebench.Device.GeneratorConfig Generator,
    /// <summary>The session's sticky "the generator clipped during this acquisition" flag.</summary>
    bool OutputClipped,
    /// <summary>The acquisition's drop counters at the moment the trace was retained -- see <see cref="Services.DeviceSessionService.DroppedBlocks"/>.</summary>
    long DroppedRxChunks,
    long DroppedBlocks,
    /// <summary>The output connection the stimulus was played through, null where the analyzer has no − outputs -- see <see cref="Services.DeviceSessionService.OutputBalanced"/>.</summary>
    bool? OutputBalanced = null);

/// <summary>
/// The two noise figures that need no fundamental: the RMS of everything in the measurement band
/// and the mean noise density over it (the fundamental's notch and the harmonics' lobes excluded
/// when there is a fundamental), both under the tick's weighting. <see cref="EnbwHz"/> is the
/// window's equivalent noise bandwidth at the tick's sample rate and FFT size, which is what turns
/// a dBV trace into dBV/√Hz on the client. Broadcast every tick as its own frame
/// (<see cref="StreamMsgType.NoiseFigures"/>), before the spectrum frame it describes.
/// </summary>
public sealed record NoiseFigures(
    float BandRmsDbv,
    float NoiseDensityDbvPerRootHz,
    float EnbwHz,
    float MeasurementLoFreqHz,
    float MeasurementHiFreqHz,
    WeightingSpec Weighting,
    /// <summary>
    /// Whether the mains line and its harmonics were actually left out of these figures, and the
    /// frequency they were taken at.
    ///
    /// <para><b>This is what was done, not what was asked for</b>, and the difference is the whole
    /// reason it is on the frame: <see cref="MainsNotch.TryCreate"/> refuses a record too short to
    /// resolve the lines, so a measurement with the box ticked at a small FFT size reports false
    /// here. The client compares the two and says why rather than leaving a control that silently
    /// does nothing — and a reading is qualified from the frame that produced it rather than from
    /// whatever the setting says by the time somebody looks.</para>
    /// </summary>
    bool MainsExcluded = false,
    float MainsFrequencyHz = 0.0f,
    /// <summary>
    /// The mains frequency and its multiples as this channel's record has them, for the FFT screen's
    /// Ripple tab: power-supply rejection is the ratio of the supply rail's lines to the output's.
    /// Null where the options asked for none (<see cref="SpectrumPipelineOptions.MainsLinesHz"/>),
    /// which is every runner. Here rather than on <see cref="SpectrumMeters"/> because the reading is
    /// taken with the generator off, where there is no fundamental and so no meters at all; and
    /// measured on the <i>unweighted</i> spectrum, as the harmonics are, the weighting being a
    /// statement about noise.
    /// </summary>
    MainsLineResult? MainsLines = null);
