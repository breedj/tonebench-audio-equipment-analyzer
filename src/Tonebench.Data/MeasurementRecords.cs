using Tonebench.Device;
using Tonebench.Dsp;

using System.Text.Json;

namespace Tonebench.Data;

/// <summary>
/// One input's microphone as a measurement records it: the name it had in the bench's library and
/// the sensitivity that was in force, if any. Provenance only — nothing reads this back to find a
/// microphone, and applying a stored measurement never assigns one.
/// </summary>
public sealed record MicrophoneUsed(string Name, double? SensitivityMvPerPa = null);

/// <summary>
/// The microphone in force on each input when a measurement was taken.
///
/// <para><b>Names and sensitivities, never the calibration rows and never an id</b>: the stored
/// spectrum or curve is already corrected, so nothing needs the rows to read it back, and a
/// microphone belongs to the bench that owns it — a curve copied into a project would be the wrong
/// curve on another bench. That is <c>impulse_result.reference_name</c>'s arrangement, and it
/// avoids both documented faults of <c>ImpulseResponseParameters.ReferenceCalibrationId</c>.</para>
///
/// <para>Null on a measurement taken with no microphone in force, which is also what every row
/// written before 2026-12-17 reads as.</para>
/// </summary>
public sealed record MicrophoneProvenance(MicrophoneUsed? Left = null, MicrophoneUsed? Right = null)
{
    /// <summary>The provenance of these two entries, or null when neither input had a microphone.</summary>
    public static MicrophoneProvenance? Of(MicrophoneEntry? left, MicrophoneEntry? right) =>
        left is null && right is null
            ? null
            : new MicrophoneProvenance(
                left is null ? null : new MicrophoneUsed(left.Name, left.SensitivityMvPerPa),
                right is null ? null : new MicrophoneUsed(right.Name, right.SensitivityMvPerPa));
}

/// <summary>
/// Configured (on <c>measurement_type</c>) or as-run (on <c>measurement_result</c>) parameters for
/// the 'FFTSpectrum' measurement kind. Serialised to <c>params_json</c> on both rows -- the type
/// holds what is configured and re-appliable to the live app, the result snapshots what actually
/// produced its trace.
/// </summary>
public sealed record FftSpectrumParameters(
    int FftSize,
    WindowType Window,
    AveragingMode Averaging,
    int AverageCount,
    double MeasurementLoFreqHz,
    double MeasurementHiFreqHz,
    double NotchOctaves,
    int HarmonicCount,
    double FundamentalMinSearchHz,
    int OtherPeaksCount,
    bool ProcessLeft,
    bool ProcessRight,
    double SampleRateHz,
    int ChannelCount,
    int BlockFrameCount,
    double InputRangeDbv,
    double OutputRangeDbv,
    bool? AutoRangeEnabled,
    GeneratorConfig Generator,
    // The metrics-picker's selection at save time -- purely a UI display preference, never fed into
    // spectrumPipeline.Options. Optional with a default so rows saved before this field existed
    // still deserialize (every other property here is required); null means "use the THD %/Pk dBV
    // default" -- see useMetricSelection.ts.
    IReadOnlyList<string>? SelectedMetrics = null,
    // How many whole periods of the fundamental the oscilloscope chart shows per frame -- like
    // SelectedMetrics above, purely a UI display preference that never reaches the pipeline (the
    // server always sends the same 2048-sample scope frame; the client just draws a slice of it).
    // Optional with a default so rows saved before this field existed still deserialize; null means
    // "use the 4-period default" -- see useScopeDisplay.ts.
    int? ScopePeriods = null,
    // The spectrum chart's own axis bounds and line-style toggles -- same rationale as
    // SelectedMetrics/ScopePeriods above: purely a UI display preference, never fed into
    // spectrumPipeline.Options. Null means "use useChartDisplay.ts's own defaults" -- covers rows
    // saved before this field existed. ChannelVisibility (L/R) is deliberately not here: it always
    // mirrors ProcessLeft/ProcessRight (see ChartDisplayPanel.vue), so persisting it separately
    // could only ever disagree with those.
    double? ChartYTopDbv = null,
    double? ChartYBottomDbv = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    bool? ChartShowMinMax = null,
    bool? ChartShowPeakHold = null,
    // See ChartDisplayPanel.vue's "Autofit when measurement done" checkbox. A new type is created
    // with it on (MeasurementSaveService.BuildDefaultParametersJsonForNewType); null on a type saved
    // before this existed, same as the toggles above, and treated as false so nothing changes for it.
    bool? ChartAutofitOnDone = null,
    // Which of the FFT screen's secondary panels (spectrogram, oscilloscope, harmonics, other peaks)
    // are drawn -- another display-only preference, on the same terms as the four above. Null means
    // "shown", which is what a row saved before these existed has to mean: the panels were always
    // drawn then, so a load must not make them disappear.
    bool? ChartShowSpectrogram = null,
    bool? ChartShowOscilloscope = null,
    bool? ChartShowHarmonics = null,
    bool? ChartShowOtherPeaks = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// The two-tone intermodulation analysis in force, if any -- see
    /// <c>SpectrumPipelineOptions.Intermodulation</c>. All null (the default, and every row saved
    /// before this existed) means no IMD figure. <paramref name="ImdPreset"/> is the generator
    /// panel's template name (an <c>IntermodulationPreset</c> enum name, "Custom" for a typed pair)
    /// and purely a UI convenience; the tones, method, order and product band limit are what the
    /// pipeline actually measured with, so a stored result can say what produced its figure.
    /// </summary>
    string? ImdPreset = null,
    string? ImdMethod = null,
    int? ImdMaxOrder = null,
    double? ImdToneLowHz = null,
    double? ImdToneHighHz = null,
    double? ImdMaxProductFreqHz = null,
    /// <summary>
    /// The noise weighting (a <c>WeightingStandard</c> name) and which user tables were in effect.
    /// On a result these come from the snapshot that was saved, not the live options, so a
    /// weighting changed after the capture cannot relabel it. Null on a row an older build wrote,
    /// which means unweighted. The user tables' names are recorded so a result can say which
    /// file it was weighted by after the slot has been reloaded with another.
    /// </summary>
    string? Weighting = null,
    bool? WeightingUser1 = null,
    bool? WeightingUser2 = null,
    string? WeightingUser1Name = null,
    string? WeightingUser2Name = null,
    /// <summary>
    /// The DUT's gain in dB, entered under the chart's unit dropdown, used to refer the noise density to the DUT's
    /// input ("Noise in nV/√Hz") and for the chart's input-referred unit. A type setting, saved
    /// with the result that used it. Null means 0 dB.
    /// </summary>
    double? DutGainDb = null,
    /// <summary>The chart's level unit: <c>dBV</c>, <c>dBVPerRootHz</c>, <c>dBVPerRootHzInput</c> or <c>dBSPL</c> (see the client's SpectrumUnit). Null means dBV.</summary>
    string? ChartUnit = null,
    /// <summary>Whether the chart draws the weighting curve in effect as a dashed overlay. Null means off.</summary>
    bool? ChartShowWeightingCurve = null,
    /// <summary>
    /// Whether the oscilloscope shows the THD residual (the record with its fitted fundamental
    /// removed) instead of the raw waveform -- <c>SpectrumPipelineOptions.ScopeResidual</c>, live
    /// pipeline state like the IMD spec, so it is read from the options on save and re-applied on
    /// load. Null on a row an older build wrote, meaning off.
    /// </summary>
    bool? ScopeResidual = null,
    /// <summary>
    /// The unit the generator panel's level boxes are typed in -- <c>Dbv</c>, <c>Volt</c> or
    /// <c>MilliVolt</c> (see the client's GeneratorLevelUnit). Display only: every stored and
    /// transmitted level is dBV whatever this says, so it can never disagree with the tones it sits
    /// beside. A type setting, saved with the result that used it; null means dBV.
    /// </summary>
    string? GeneratorLevelUnit = null,
    /// <summary>
    /// Whether the spectrum chart draws the live trace itself -- ChartDisplayPanel's "FFT data"
    /// checkbox. Display only, like the toggles above. Null means drawn, which is what a row saved
    /// before this existed has to mean. The min/max band and the peak-hold trace have their own
    /// flags and are unaffected: leaving those two legible on their own is the point of it.
    /// </summary>
    bool? ChartShowFftTrace = null,
    /// <summary>
    /// Whether the spectrum chart draws each column's mean beside its maximum — see the client's
    /// <c>useChartDisplay.showMean</c>. Null means off, which is every row saved before it existed.
    /// </summary>
    bool? ChartShowMean = null,
    /// <summary>
    /// Whether the spectrum chart draws the harmonic markers -- the vertical lines at H2, H3 ... with
    /// each one's dBc beside it. Display only, like the toggles above. Null means drawn, which is what
    /// a row saved before this existed has to mean. The harmonics *table* is a separate flag
    /// (<see cref="ChartShowHarmonics"/>): the markers are what crowd a chart whose harmonics sit a
    /// few pixels apart at the low end, and the table reads the same numbers without them.
    /// </summary>
    bool? ChartShowHarmonicMarkers = null,
    /// <summary>
    /// How the FFT screen's two peak tables are sorted -- the client's <c>peakSort.ts</c> stored
    /// form, e.g. <c>"level-desc"</c>. Display only, like the toggles above, and one setting per
    /// table rather than per channel: the L and R tables are one listing read twice. <b>Null means
    /// each table's own natural order</b> -- order 1, 2, 3 ... for the harmonics and the
    /// strongest-first ranking <c>PeakFinder</c> produces for the peaks -- which is also what a row
    /// saved before these existed has to mean. Never validated here: an unrecognised string is read
    /// back as no sort (<c>parsePeakSort</c>), so a params_json another build wrote cannot fail a
    /// measurement the user has merely selected.
    /// </summary>
    string? ChartHarmonicsSort = null,
    string? ChartOtherPeaksSort = null,
    /// <summary>
    /// What the spectrum chart's harmonic markers are labelled with -- <c>"dBc"</c> (each
    /// harmonic's level relative to the fundamental) or <c>"dBV"</c> (its own absolute level). See
    /// the client's <c>HARMONIC_MARKER_UNITS</c>. Display only, like the toggles above; never
    /// validated here, so a string another build wrote reads back as the dBc default rather than
    /// failing a measurement the user has merely selected. Null means dBc, which is what the
    /// markers always showed and therefore what a row saved before this existed has to mean.
    /// </summary>
    string? ChartHarmonicMarkerUnit = null,
    /// <summary>
    /// The amplifier load the FFT screen's power tiles divide by, in ohms -- the Generator panel's
    /// <b>Load</b> field (the client's <c>useLoadOhms</c>, shared with every sweep panel's own
    /// <c>LoadOhms</c>). A type setting, saved with the result that used it.
    ///
    /// <para>Not the same thing as <see cref="ProgrammableLoadOhms"/>, which is what a QA451's
    /// relays were actually presenting: this one is the figure the user typed for the arithmetic,
    /// and the two can legitimately disagree. Null means the client's own 8 Ohm default, which is
    /// what every row saved before this existed means -- the field was on screen and shared
    /// between screens, but nothing on the FFT screen stored it, so its value came from whichever
    /// sweep measurement had last been opened.</para>
    /// </summary>
    double? LoadOhms = null,
    /// <summary>
    /// The generator's filter chains at save time, per channel — the blocks the stimulus was
    /// played through.
    ///
    /// <para>Beside <see cref="Generator"/> rather than inside it, which is the one thing about
    /// this field that looks odd and is forced: <c>Tonebench.Device</c> references nothing, so a
    /// <see cref="FilterChainSpec"/> cannot live on a <c>ChannelGeneratorConfig</c> without the
    /// record being defined twice, and a data record defined twice is a field added to one of
    /// them. The pair travels alongside instead, and <see cref="ChannelFilterSpec"/> says so.</para>
    ///
    /// <para>Null means no filter, which is what every row saved before this existed means and
    /// what every row a runner writes means — a measurement is never filtered on the generator
    /// side, by construction rather than by a bypass each runner has to remember.</para>
    /// </summary>
    ChannelFilterSpec? GeneratorFilter = null,
    /// <summary>
    /// The analysis filter chains at save time, per channel — what the capture was measured
    /// <i>through</i>.
    ///
    /// <para>Worth more than the generator's as a record, because this one changes what the stored
    /// figures mean: the spectrum, the THD, the noise and the levels in this row were all taken
    /// through these blocks, so a reader without them cannot tell a DUT that rolls off from a
    /// measurement that was filtered. Null means unfiltered, which is what every row saved before
    /// this existed means and what every row a runner writes means.</para>
    /// </summary>
    ChannelFilterSpec? AnalysisFilter = null,
    /// <summary>
    /// The chains between the input and the output at save time, per channel — the pass-through
    /// position, which is the one of the three that is in the <i>signal path</i> rather than before
    /// the DAC or before the FFT.
    ///
    /// <para>Stored apart from <see cref="GeneratorFilter"/> rather than folded into it, because
    /// they are two different things in the same request: that one is applied to a stimulus this
    /// app synthesized, offline, over one period, and this one runs on live audio block by block.
    /// A measurement that carried one figure for both could not say which.</para>
    ///
    /// <para>Null means no pass-through was configured, which is what every row saved before this
    /// existed means and what every row a runner writes means — a measurement never plays one, the
    /// kind being refused while a run owns the session.</para>
    /// </summary>
    ChannelFilterSpec? PassthroughFilter = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// Set only on a result imported from a circuit simulation -- see migration 014. Null means a
    /// measured capture, which is every row an older build wrote and every row the live FFT screen
    /// writes. Its presence is what says the result has stored samples behind it and can therefore
    /// be re-analysed at a different window, FFT size, level offset or band.
    /// </summary>
    public SimulationParameters? Simulation { get; init; }

    /// <summary>
    /// The notes drawn on this measurement's charts, each row verbatim as the client wrote it.
    ///
    /// <para>Display state like the <c>Chart*</c> toggles, and a body property rather than a
    /// sixtieth positional parameter for the reason <see cref="Simulation"/> is one. Null means
    /// none, which is every row written before this existed.</para>
    ///
    /// <para><b>A type's are the live working set; a result keeps its own frozen copy</b>, and that
    /// is the one thing here a result does not take from its measurement type at display time: an
    /// annotation is a note about <i>this capture</i> ("this hum is the transformer"), not a
    /// preference about how the screen is arranged, so a result saved last month must print the
    /// notes it was saved with however the measurement's chart is set up today. Written by
    /// <c>MeasurementSaveService.SaveAsync</c> and re-edited by
    /// <c>PUT /api/measurements/{id}</c>.</para>
    ///
    /// <para>Never validated here, the <see cref="ChartHarmonicsSort"/> rule, and never even
    /// deserialized into fields -- a <c>JsonElement</c> per row, for the reasons written out where
    /// the record used to be. The client's <c>parseAnnotations</c> drops what it cannot draw, so a
    /// <c>params_json</c> another build wrote -- or a hand-edited one -- cannot fail a measurement
    /// the user has merely selected.</para>
    /// </summary>
    public IReadOnlyList<JsonElement>? ChartAnnotations { get; init; }

    /// <summary>
    /// Whether this measurement leaves mains hum out of its noise figures, and the grid frequency
    /// it was taken at. Null means a row an older build wrote, i.e. not excluded.
    ///
    /// <para>On a <i>result</i> both come from the snapshot that was saved rather than the live
    /// options — the weighting's rule, for the weighting's reason: a switch flicked after the
    /// capture must not relabel it. The frequency is recorded even though it is a bench setting,
    /// because a result has to be able to say what it did without depending on a configuration
    /// document that may since have changed or arrived from another bench.</para>
    ///
    /// <para><b>A hum-excluded THD+N, SNR, band RMS or noise density is not the standard figure</b>,
    /// which is why this is stored with the measurement at all rather than being a bench-wide
    /// preference, and why every reading taken under it is qualified on screen and on paper.</para>
    /// </summary>
    /// <summary>
    /// Whether the IMD analysis was pinned to frequencies of its own rather than derived from the
    /// staged stimulus — <c>"Manual"</c>, or null for <c>Auto</c>, which is what every row written
    /// before this field existed means.
    ///
    /// <para>It has to be stored, and that is the whole reason it exists. The tones, method and
    /// order above are enough for <c>ApplyAsync</c> to put the spec back into the pipeline, but the
    /// client re-derives the spec from its own staged stimulus on every change: reopened in
    /// <c>Auto</c>, a measurement whose stimulus is not two sine tones would have its restored spec
    /// cleared again within a tick, and its product table would vanish with nothing saying why.</para>
    ///
    /// <para>A body property rather than a positional parameter because the list above is already
    /// fifty long; null is both the <c>default</c> and the intended "not stated", so the
    /// <c>ResolveDutyPercent</c> trap cannot bite here.</para>
    /// </summary>
    public string? ImdAnalysisMode { get; init; }

    public bool? MainsExcluded { get; init; }

    /// <inheritdoc cref="MainsExcluded"/>
    public double? MainsFrequencyHz { get; init; }

    /// <summary>
    /// How the generator level was set: <c>GeneratorVoltage</c>, <c>OutputVoltage</c> or
    /// <c>OutputPower</c>, the same three <c>ThdSweepLevelMode</c> names the six sweep kinds store.
    /// Null means a row written before this screen had the control, which reads as the plain
    /// generator-voltage mode the screen has always had.
    ///
    /// <para><b>On this kind the mode is provenance, not something a run obeys.</b> Every other kind
    /// that carries a level mode has a runner that solves the level inside its run; this screen has
    /// none, so the mode arms its <b>Set level</b> button and the button writes the solved levels
    /// into the staged stimulus. What is actually played is therefore always the stimulus's own dBV
    /// — which is why <see cref="SettledStimulusLevelDbv"/> is stored beside the target rather than
    /// instead of it.</para>
    /// </summary>
    public string? LevelMode { get; init; }

    /// <inheritdoc cref="LevelMode"/>
    public double? LevelValue { get; init; }

    /// <inheritdoc cref="LevelMode"/>
    public string? LevelUnit { get; init; }

    /// <summary>
    /// The value and unit each mode keeps while another is selected — see
    /// <see cref="PerModeLevels"/>, whose whole reason is that one shared value made a panel read
    /// "-20 W". Required of any kind carrying a <see cref="LevelMode"/>, and
    /// <c>LevelUnitTests.EveryKindThatCarriesALevelMode_AlsoCarriesThePerModeLevels</c> is what
    /// makes that non-optional.
    /// </summary>
    public PerModeLevels? LevelByMode { get; init; }

    /// <summary>
    /// The stimulus's own total rms in dBV as the level probe last settled it, and what the DUT read
    /// back at that level — provenance for an output-referred target, since the stimulus the
    /// measurement played carries only plain dBV and so cannot say what it was aiming at.
    ///
    /// <para>Null until Set level has been pressed, which is a real state: the mode can be chosen
    /// and the measurement run before probing, in which case the levels on screen are whatever was
    /// typed and these two say so by being absent.</para>
    /// </summary>
    public double? SettledStimulusLevelDbv { get; init; }

    /// <inheritdoc cref="SettledStimulusLevelDbv"/>
    public double? SettledMeasuredDbv { get; init; }

    /// <summary>
    /// Which reading the probe took for that figure — <c>Fundamental</c> for a single tone,
    /// <c>BandRms</c> for every other stimulus (see <c>StimulusLevelReading</c>). Stored because the
    /// two mean different things and a figure in volts cannot say which it is.
    /// </summary>
    public string? SettledLevelReading { get; init; }

    /// <summary>
    /// Whether the FFT screen draws its Ripple tab -- power-supply rejection off the mains lines of
    /// an output and a supply rail. Display only; null means hidden, which is every row saved before
    /// it existed. The lines themselves are read on every FFT capture and saved as metric rows
    /// (<c>mains_l{k}_dbv</c>), so a result saved with the tab hidden still has them.
    /// </summary>
    public bool? ChartShowRipple { get; init; }

    /// <summary>
    /// Which input the Ripple tab reads as the supply rail, 0 left or 1 right; the other is the DUT's
    /// output. Null means right. Stored with the measurement because it is how the bench was cabled.
    /// </summary>
    public int? ChartRippleSupplyChannel { get; init; }

    /// <summary>
    /// The probe's division ratio on the supply input, N for N:1, which the Ripple tab multiplies the
    /// supply's lines by to read the rail itself. Null means 10. Applied by the client only, so a
    /// changed ratio re-reads a stored result without measuring again.
    /// </summary>
    public double? ChartRippleDivider { get; init; }

    /// <summary>
    /// Whether the FFT screen draws its Dynamic range tab -- AES17's dynamic range, read off the
    /// THD+N of a tone 60 dB below full scale. Display only; null means hidden.
    /// </summary>
    public bool? ChartShowDynamicRange { get; init; }

    /// <summary>
    /// The DUT's full-scale level in dBV, which the Dynamic range tab reads the residual against.
    /// Stored with the measurement because it is a property of the DUT, not of a capture; applied by
    /// the client only, so a corrected figure re-reads a stored result. Null means not yet set.
    /// </summary>
    public double? ChartDynamicRangeFullScaleDbv { get; init; }

    /// <summary>Whether the FFT screen draws its Meters tab. Display only; null means hidden.</summary>
    public bool? ChartShowMeters { get; init; }

    /// <summary>
    /// The Meters tab's own settings -- which meters, their scales and reference levels -- as the
    /// client wrote them (web/src/levelMeters/settings.ts). Opaque here, like
    /// <see cref="ChartLineStyles"/>: nothing on the server reads it.
    /// </summary>
    public JsonElement? ChartMeters { get; init; }

    /// <summary>Whether the FFT screen draws its Goniometer tab. Display only; null means hidden.</summary>
    public bool? ChartShowGoniometer { get; init; }

    /// <summary>The Goniometer tab's own settings (web/src/goniometer/settings.ts). Opaque here, like <see cref="ChartMeters"/>.</summary>
    public JsonElement? ChartGoniometer { get; init; }

    /// <summary>
    /// The unit of the Harmonics tab's last column: "dbc", "dbv" or "percent". Display only; null
    /// means dBc, which is what the column always showed.
    /// </summary>
    public string? ChartHarmonicsUnit { get; init; }

    /// <summary>
    /// This measurement's own line colours and styles, set from the legend chips on its chart and
    /// winning over the bench's global ones — see the client's <c>charts/lineStyles.ts</c>. Opaque
    /// here, as an annotation is: the client cleans it on the way in. Null means none.
    /// </summary>
    public JsonElement? ChartLineStyles { get; init; }
}

/*
 * There is deliberately no record type for one annotation.
 *
 * Nothing on this side ever reads a field of one: the server stores the list, hands it back, and
 * splices it into a result's params_json, while every rule about what an annotation *is* lives in
 * the client (web/src/measurements/chartAnnotations.ts) and is tested there. A typed record would
 * add one failure mode and no checking -- System.Text.Json drops any member the record does not
 * declare, so the Edit-measurement dialog, which round-trips a stored result's annotations through
 * this layer, would silently strip whatever a newer or older build had written. That is not
 * hypothetical: the fields were renamed when annotations spread beyond the FFT screen (freqHz ->
 * x, levelDbv -> y, and two new quantity ids), and a typed record would have thrown away the
 * position of every annotation already stored on this bench the first time one was read back.
 *
 * So a row travels as a JsonElement and is copied verbatim. A future style, quantity or field
 * needs no change here at all.
 */

/// <summary>
/// Where an imported simulation came from. Kept in full so the result can say what produced it
/// after the fact, and so a changed circuit can be re-imported the same way -- but note nothing
/// reads <see cref="Path"/> back: an LTspice <c>.raw</c> is overwritten by the next run and deleted
/// without warning, which is exactly why the samples are stored instead.
/// </summary>
public sealed record SimulationSource(
    string Path,
    string Title,
    string? Date,
    string Plotname,
    IReadOnlyList<string> Flags,
    string LeftTrace,
    /// <summary>
    /// <c>V</c> or <c>A</c>. A branch-current trace is a legitimate thing to look at and is in
    /// amps, so the unit travels with the result rather than being assumed to be volts.
    /// </summary>
    string LeftUnit,
    string? RightTrace,
    string? RightUnit,
    double NativeRateHz,
    int PointCount,
    double SourceStartS,
    double SourceEndS,
    IReadOnlyList<string> Warnings,
    /// <summary>
    /// Which run of a <c>.step</c>ped file this came from, and what the simulator called it.
    /// <c>SweepCount</c> is 1 and the other two null for an ordinary run — which is also what a row
    /// written before stepped files were read deserialises to, and the truth about those rows.
    /// </summary>
    int SweepCount = 1,
    int? SweepIndex = null,
    string? SweepLabel = null);

/// <summary>
/// The re-appliable half of an imported simulation's settings: the ones that are not already
/// <see cref="FftSpectrumParameters"/> members. Changing any of these and re-analysing rebuilds the
/// spectrum from the stored samples without the source file.
/// </summary>
/// <param name="StartTimeS">
/// Absolute simulation time the analysed record starts at, i.e. the number as LTspice shows it.
/// Exists because a tube amplifier's <c>.tran</c> begins with a startup transient -- coupling caps
/// and bias settling -- and a record straddling it measures the settling rather than the circuit.
/// </param>
/// <param name="LevelOffsetDb">
/// Applied to the samples at analysis time, never baked into them. A simulated node may be read
/// through a divider or a pad on the real bench, and keeping this outside the stored waveform is
/// what lets it be corrected afterwards.
/// </param>
/// <param name="RemovedDcV">
/// The DC each stored channel had subtracted at import, in its own unit, in channel order.
///
/// <para>Removed before the samples are quantised to f32, and that ordering is the whole point. A
/// simulator trace carries its node's operating point, and on a tube plate that is several hundred
/// volts under a signal of a few: f32 precision is relative to the largest value present, so
/// storing the rail costs the signal most of its resolution -- measured, a 1 V tone on a 300 V rail
/// reads a distortion floor of 0.00015 % against 0.00000029 % for the same tone around zero, a
/// factor of 517. Taking the mean off first makes the stored precision relative to the signal, and
/// nothing is lost: the figure is kept here, so the operating point is still reported and could be
/// added back.</para>
///
/// <para>It is also what keeps the noise figures meaningful at all. A few hundred volts in bin 0
/// leaks out of any window far enough to swamp the bottom of the measurement band -- the same
/// capture read THD+N 8373 % and SNR -38.5 dB with the rail left on, which is arithmetically
/// correct and describes nothing anyone wants to know.</para>
/// </param>
/// <param name="PcmStartS">
/// Absolute simulation time the <i>stored samples</i> begin at, which is where
/// <see cref="StartTimeS"/> was when they were written and never moves afterwards.
///
/// <para>The two are the same thing until the first re-analysis and then they are not, which is
/// why this exists: the samples behind a result start where the import left them, so a later
/// re-analysis can move the record's start <i>forward</i> into them but can never recover anything
/// earlier. Without it a re-analysis at a later start time would shorten the record arithmetically
/// while still reading from the first stored sample -- trimming the end instead of skipping the
/// beginning, which is the opposite of what the setting says.</para>
///
/// <para><b>Null means the samples begin at <see cref="StartTimeS"/></b>, which is true of every
/// row written before this was recorded: at import the two are equal by construction, and nothing
/// but a re-analysis can separate them.</para>
/// </param>
public sealed record SimulationParameters(
    SimulationSource Source,
    double StartTimeS,
    double LevelOffsetDb,
    bool PeriodicRecord,
    IReadOnlyList<double>? RemovedDcV = null,
    double? PcmStartS = null);

/// <summary>
/// The level each <c>LevelMode</c> was last configured with, so switching mode in a settings panel
/// brings back the figure that mode was set up with instead of reinterpreting the previous mode's
/// number in the new mode's unit — a -20 dBV generator level read as "-20 W", which is not a power
/// at all (reported 2026-10-17).
///
/// <para>Six measurement kinds carry a level mode and all six store this, because a fix that is
/// true of one settings panel and false of the next is how two screens come to disagree about the
/// same measurement. The <em>active</em> mode's figures stay on <c>LevelValue</c>/<c>LevelUnit</c>
/// — those are what a run used, and what every validation, report and CSV reads — and this is only
/// the memory of the two modes not currently selected. The panel overlays the active pair onto the
/// matching slot when it loads a type (see <c>web/src/measurements/levelMode.ts</c>), so the two
/// can never disagree about the mode that is actually selected.</para>
///
/// <para>Null on a <c>measurement_result</c>: a run has one level, in one mode, and the modes it
/// did not use are a property of the configuration rather than of the measurement. Null also on a
/// type stored before this existed, which reads as "seed the active mode from the pair above and
/// leave the other two at their defaults".</para>
/// </summary>
/// <param name="GeneratorValue">The generator-voltage mode's level, in <paramref name="GeneratorUnit"/>.</param>
/// <param name="GeneratorUnit">A voltage unit — <c>Dbv</c>, <c>Volt</c> or <c>MilliVolt</c>.</param>
/// <param name="OutputVoltageValue">The DUT-output-voltage mode's level, in <paramref name="OutputVoltageUnit"/>.</param>
/// <param name="OutputVoltageUnit">A voltage unit, as above.</param>
/// <param name="OutputPowerValue">The DUT-output-power mode's level, in <paramref name="OutputPowerUnit"/>.</param>
/// <param name="OutputPowerUnit">A power unit — <c>Watt</c> or <c>MilliWatt</c>.</param>
public sealed record PerModeLevels(
    double GeneratorValue,
    string GeneratorUnit,
    double OutputVoltageValue,
    string OutputVoltageUnit,
    double OutputPowerValue,
    string OutputPowerUnit);

/// <summary>
/// The ends each output-referred level mode of a <b>level sweep</b> was last configured with -- the
/// THD and IMD level sweeps' counterpart of <see cref="PerModeLevels"/>, which holds one level per
/// mode where a ladder has two. The generator mode needs no slot for its ends here: they are the
/// record's own generator-referred pair, which is always present. The stop threshold's floor is a
/// level on the ladder, so it is kept per mode for every mode, the generator's included -- a floor
/// typed in volts read back as watts being the bug the per-mode memory exists to prevent.
///
/// <para>Null on a <c>measurement_result</c> and on a type written before 2026-12-04, which reads as
/// "the panel keeps its defaults for the modes that are not selected".</para>
/// </summary>
/// <param name="OutputVoltageUnit">A voltage unit -- <c>Dbv</c>, <c>Volt</c> or <c>MilliVolt</c>.</param>
/// <param name="OutputPowerUnit">A power unit -- <c>Watt</c> or <c>MilliWatt</c>.</param>
/// <param name="GeneratorStopFrom">The stop threshold's floor in generator mode, in volts; null for none.</param>
/// <param name="OutputVoltageStopFrom">The floor in output-voltage mode, in that mode's unit.</param>
/// <param name="OutputPowerStopFrom">The floor in output-power mode, in that mode's unit.</param>
public sealed record PerModeLevelRanges(
    double OutputVoltageStart,
    double OutputVoltageEnd,
    string OutputVoltageUnit,
    double OutputPowerStart,
    double OutputPowerEnd,
    string OutputPowerUnit,
    double? GeneratorStopFrom = null,
    double? OutputVoltageStopFrom = null,
    double? OutputPowerStopFrom = null);

/// <summary>
/// Configured (on <c>measurement_type</c>) or as-run (on <c>measurement_result</c>) parameters for
/// the 'ThdVsFrequency' measurement kind -- the sweep's own settings, deliberately a separate
/// record from <see cref="FftSpectrumParameters"/> rather than more optional properties on it: a
/// sweep has no single generator config, no averaging mode the user picks, and no display
/// bandwidth, and half of FftSpectrumParameters would have to be nullable to pretend otherwise.
/// <see cref="MeasurementTypeRow.Kind"/> selects which one <c>params_json</c> holds.
/// </summary>
public sealed record ThdVsFrequencyParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool MeasureNoiseFloor,
    /// <summary>The generator amplitude the run actually used -- solved by probing for the output-referred modes, so it is only known after the fact.</summary>
    double GeneratorAmpDbv = 0.0,
    /// <summary>Whether the FFT was sized per point. Absent on rows written before it was recorded; those ran fixed, which is what the default says.</summary>
    bool AdaptiveResolution = false,
    /// <summary>
    /// "Conventional" or "FrequencyNormalized" -- what each point's harmonics were divided by. A
    /// stored result needs it because a normalized run carries two sets of figures per point and
    /// only this says which one the run was about; rows written before it existed are conventional.
    /// </summary>
    string ThdMethod = "Conventional",
    // The sweep chart's own axis bounds, per-trace visibility and line-style toggles -- purely a UI
    // display preference, never fed into the sweep runner. Optional with defaults so rows saved
    // before this field existed still deserialize; null means "use App.vue's own sweep* ref
    // defaults" -- see SweepDisplayPanel.vue.
    string? ChartUnit = null,
    bool? ChartShowNoiseFloor = null,
    bool? ChartShowMagnitude = null,
    bool? ChartShowThd = null,
    bool? ChartShowD2 = null,
    bool? ChartShowD3 = null,
    bool? ChartShowD4 = null,
    bool? ChartShowD5 = null,
    bool? ChartShowD6Plus = null,
    /// <summary>
    /// The two band-integrated traces, added 2026-10-14: distortion-plus-noise, and the SNR drawn
    /// as the noise it measures (see sweep/points.ts's sweepTraceValue, the one place that
    /// convention lives). Null on a row saved before they existed, which reads as off -- so an
    /// older measurement does not come back with two lines it never had.
    /// </summary>
    bool? ChartShowThdN = null,
    bool? ChartShowSnr = null,
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYMaxPercent = null,
    double? ChartYMinPercent = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    /// <summary>
    /// The SINAD axis' own window in dB, the chart's third unit -- see web/src/sweep/display.ts.
    /// Display only, written by the client and never read here; null on a type saved before it existed.
    /// </summary>
    double? ChartSinadTopDb = null,
    double? ChartSinadBottomDb = null,
    /// <summary>
    /// The Sweep panel's "Further levels": the levels a run measures after the Level box's, each a
    /// pass of its own saved as its own result -- see ThdLevelSequence. In the mode and unit they were
    /// typed in, which the panel compares with the level's own before restoring them: a list typed
    /// in watts is not a list of volts. Written by the client and never read here; null when unused.
    /// </summary>
    IReadOnlyList<double>? FurtherLevels = null,
    string? FurtherLevelsMode = null,
    string? FurtherLevelsUnit = null,
    /// <summary>See SweepDisplayPanel.vue's "Autofit when measurement done" checkbox. On for a new type (the Default*ParametersJson seeds); null on a type saved before this existed, treated as false.</summary>
    bool? ChartAutofitOnDone = null,
    /// <summary>
    /// Which component the readout interprets the curve as — None, Capacitor, Inductor or
    /// Loudspeaker. A display choice, so it sits with the other <c>Chart*</c> fields and is null on
    /// a type stored before it existed.
    /// </summary>
    string? ChartDutType = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// The two <strong>Fit all</strong> toggles on the rail's point previews -- the spectrum's
    /// level axis and the oscilloscope's volts axis held to one window covering every point of
    /// every sweep on the chart, instead of scaling to the selected point. Display preferences
    /// like the <c>Chart*</c> fields above, never fed into the runner, and null on a type saved
    /// before they existed -- which is read as off, the behaviour that type was saved with.
    /// </summary>
    bool? ChartFitPreviewSpectrum = null,
    bool? ChartFitPreviewScope = null,
    /// <summary>
    /// The band this run's noise-based figures were integrated over -- THD+N, SNR and the
    /// noise-floor pass. It does not bound the harmonics, which a sweep counts to Nyquist. The
    /// sweep's own setting since 2026-10-14; **null on a row written before that**, where the run
    /// simply used whatever band the live pipeline held and nothing recorded which that was. Not
    /// back-filled with the default for that reason: a quoted band would assert something the row
    /// does not say.
    /// </summary>
    double? MeasurementLoFreqHz = null,
    double? MeasurementHiFreqHz = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// Present when this sweep was imported from a <c>.step</c>ped transient run rather than
    /// measured, and null — the default — on every measured one. The same block
    /// <see cref="FftSpectrumParameters.Simulation"/> carries, since the points came from exactly
    /// the analysis that import performs, one run at a time.
    ///
    /// <para>Its <c>StartTimeS</c> and <c>PcmStartS</c> describe the <i>first</i> step. A sweep
    /// stores no samples (<c>SweepSaveRequest</c> has nowhere to put them), so unlike a spectrum
    /// import this one cannot be re-analysed — the block is provenance, not a re-analysis
    /// handle.</para>
    /// </summary>
    public SimulationParameters? Simulation { get; init; }
}

/// <summary>
/// One channel's small decimated FFT or oscilloscope trace at one sweep point -- a
/// <c>capture_preview</c> row. Capped at a couple hundred points; see that table's migration for
/// why this isn't the same quantized encoding <see cref="StoredSpectrumInput"/> uses.
/// </summary>
public sealed record CapturePreviewInput(int Channel, string Kind, float[] X, float[] Min, float[] Max);

/// <summary>The <c>capture_preview.kind</c> values -- mirrors Tonebench.App.Streaming.SpectrumSnapshot's PreviewFft/PreviewScope.</summary>
public static class CapturePreviewKind
{
    public const string Fft = "fft";
    public const string Scope = "scope";
}

/// <summary>
/// One sweep point as a <c>capture</c> row: its own frequency, its <c>seq_index</c> position in
/// the sweep, the per-channel metrics measured there, and (when the sweep captured them) each
/// channel's small preview traces. No full-resolution spectrum -- see <see cref="SweepSaveRequest"/>.
/// </summary>
public sealed record SweepCaptureInput(
    int SeqIndex, double FreqHz, IReadOnlyList<MeasurementMetric> Metrics,
    IReadOnlyList<CapturePreviewInput>? Previews = null);

/// <summary>
/// One saved sweep: a <c>measurement_result</c> row plus N <c>capture</c> rows, one per frequency,
/// ordered by <c>seq_index</c> -- exactly the shape migration 003 kept <c>seq_index</c> for.
///
/// Metrics only, no <c>spectrum</c> rows. A 31-point stereo sweep at a 64k FFT would be ~60 MB of
/// traces for a chart that only ever plots eight scalars per point, and the sweep's whole value is
/// the scalars. A "store spectra too" option would hang off here.
/// </summary>
public sealed record SweepSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    int Channels,
    double? InRangeDbv,
    double? OutRangeDbv,
    IReadOnlyList<SweepCaptureInput> Captures,
    /// <summary>
    /// <see cref="MeasurementSource.Simulation"/> for a sweep imported from a <c>.step</c>ped
    /// transient run, null for a measured one — the marker <c>historyGroups</c> files results under
    /// Simulations by, and the one the SIM badge reads. One optional parameter rather than a
    /// sibling save method, for the reason <see cref="ResponseSaveRequest.Source"/> is one.
    /// </summary>
    string? Source = null);

/// <summary>One channel's decimated trace read back out of a saved sweep point. See <see cref="CapturePreviewInput"/>.</summary>
public sealed record StoredPreviewSeries(float[] X, float[] Min, float[] Max);

/// <summary>
/// One point read back out of a saved sweep: its frequency, its metrics, and its preview traces
/// (present only for a sweep that captured them -- every sweep does, in practice), all keyed by
/// channel.
/// </summary>
public sealed record StoredSweepPoint(
    int SeqIndex, double FreqHz,
    IReadOnlyDictionary<int, IReadOnlyDictionary<string, double>> MetricsByChannel,
    IReadOnlyDictionary<int, IReadOnlyDictionary<string, StoredPreviewSeries>>? PreviewsByChannel = null);

/// <summary>
/// Configured (on <c>measurement_type</c>) or as-run (on <c>measurement_result</c>) parameters for
/// the 'ThdVsAmplitude' measurement kind. Its own record rather than nullable fields on
/// <see cref="ThdVsFrequencyParameters"/>: the two axes disagree about most of their run settings
/// (there is no level mode to solve for and no adaptive resolution here, and the start/end pair
/// is volts rather than hertz) and about their chart bounds, which are the x
/// axis' own unit.
/// </summary>
public sealed record ThdVsAmplitudeParameters(
    /// <summary>The one frequency every point is measured at.</summary>
    double FixedFreqHz,
    double StartAmplitudeVolt,
    double EndAmplitudeVolt,
    int StepsPerOctave,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    /// <summary>Whether the run captured a generator-off residual before stepping the level.</summary>
    bool MeasureNoiseFloor = true,
    // The sweep chart's display preferences, exactly as ThdVsFrequencyParameters carries its own --
    // never fed into the runner. Optional with defaults so a row saved before a field existed still
    // deserializes.
    /// <summary>Which quantity the x axis plots -- 'outputVolt' | 'outputWatt' | 'inputVolt'.</summary>
    string? ChartXAxis = null,
    string? ChartUnit = null,
    bool? ChartShowNoiseFloor = null,
    bool? ChartShowMagnitude = null,
    bool? ChartShowThd = null,
    bool? ChartShowD2 = null,
    bool? ChartShowD3 = null,
    bool? ChartShowD4 = null,
    bool? ChartShowD5 = null,
    bool? ChartShowD6Plus = null,
    /// <summary>
    /// The two band-integrated traces, added 2026-10-14: distortion-plus-noise, and the SNR drawn
    /// as the noise it measures (see sweep/points.ts's sweepTraceValue, the one place that
    /// convention lives). Null on a row saved before they existed, which reads as off -- so an
    /// older measurement does not come back with two lines it never had.
    /// </summary>
    bool? ChartShowThdN = null,
    bool? ChartShowSnr = null,
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYMaxPercent = null,
    double? ChartYMinPercent = null,
    /// <summary>X-axis bounds in the selected <see cref="ChartXAxis"/>'s own unit (volts or watts).</summary>
    double? ChartXFrom = null,
    double? ChartXTo = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    /// <summary>
    /// The SINAD axis' own window in dB, the chart's third unit -- see web/src/sweep/display.ts.
    /// Display only, written by the client and never read here; null on a type saved before it existed.
    /// </summary>
    double? ChartSinadTopDb = null,
    double? ChartSinadBottomDb = null,
    /// <summary>Off unless the user opts in -- see SweepDisplayPanel.vue's "Autofit when measurement done" checkbox. Null on a type saved before this existed, treated as false.</summary>
    bool? ChartAutofitOnDone = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// End the sweep once a channel's THD exceeds this many percent; null means sweep to the end.
    /// A type setting like the rest of the grid, saved with the result so a curve that stops short
    /// can say it did so on purpose.
    /// </summary>
    double? StopThdPercent = null,
    /// <summary>See <see cref="ThdVsFrequencyParameters.ChartFitPreviewSpectrum"/> -- the rail previews' Fit all toggles.</summary>
    bool? ChartFitPreviewSpectrum = null,
    bool? ChartFitPreviewScope = null,
    /// <summary>
    /// The band this run's noise-based figures were integrated over -- THD+N, SNR and the
    /// noise-floor pass. It does not bound the harmonics, which a sweep counts to Nyquist. The
    /// sweep's own setting since 2026-10-14; **null on a row written before that**, where the run
    /// simply used whatever band the live pipeline held and nothing recorded which that was. Not
    /// back-filled with the default for that reason: a quoted band would assert something the row
    /// does not say.
    /// </summary>
    double? MeasurementLoFreqHz = null,
    double? MeasurementHiFreqHz = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Where the ladder's two ends were given -- a <c>ThdSweepLevelMode</c> name. Null on a row
    /// written before 2026-12-04, which is a generator-referred ladder: that was the only kind.
    /// With an output-referred mode the ends are <see cref="StartLevelValue"/> and
    /// <see cref="EndLevelValue"/> in <see cref="LevelUnit"/> at the DUT's output, and the
    /// generator-referred pair beside them is the generator mode's remembered setting, not what ran.
    /// </summary>
    string? LevelMode = null,
    string? LevelUnit = null,
    double? StartLevelValue = null,
    double? EndLevelValue = null,
    /// <summary>
    /// What the two output-referred modes were last set to, so switching mode in the panel brings
    /// back that mode's own ends rather than reinterpreting the other's -- see
    /// <see cref="PerModeLevelRanges"/>. Null on a result, and on a type written before it existed.
    /// </summary>
    PerModeLevelRanges? LevelRangeByMode = null,
    /// <summary>
    /// The level the stop threshold was tested from, in the ladder's own quantity -- generator volts,
    /// or <see cref="LevelUnit"/> at the output. Null: every point was tested, which is also what a
    /// row written before 2026-12-04 did.
    /// </summary>
    double? StopFromLevel = null,
    /// <summary>Seconds of silence before each point after the first. Null on a row written before 2026-12-04, i.e. none.</summary>
    double? RestSeconds = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null,
    /// <summary>
    /// The maximum-output reading (web/src/sweep/maxOutput.ts): the distortion it is quoted at, read
    /// against <c>"thdn"</c> or <c>"thd"</c>, and whether the chart marks it. A judgement applied to
    /// the points the sweep already took, client-side -- display only, never read here. Null on a
    /// row written before 2026-12-17, which reads as 1 % THD+N, shown.
    /// </summary>
    string? ChartMaxOutputCriterion = null,
    double? ChartMaxOutputPercent = null,
    bool? ChartShowMaxOutput = null,
    /// <summary>
    /// The gain-linearity axis' window, in dB of deviation from the gain at the run's cleanest point
    /// (web/src/sweep/linearity.ts), drawn when <c>ChartUnit</c> is <c>"linearity"</c>. Display only;
    /// null on a row written before 2026-12-17, which reads as +1 / −3 dB.
    /// </summary>
    double? ChartLinearityTopDb = null,
    double? ChartLinearityBottomDb = null)
{
    /// <summary>
    /// Present when this sweep was imported from a <c>.step</c>ped transient run rather than
    /// measured — a <c>.step</c> over the source's amplitude, where each run is one point of the
    /// level ladder. The same block <see cref="ThdVsFrequencyParameters.Simulation"/> carries, and
    /// provenance for the same reason: a sweep stores no samples, so it cannot be re-analysed.
    /// </summary>
    public SimulationParameters? Simulation { get; init; }
}

/// <summary>
/// Configured or as-run parameters for the 'ImdVsAmplitude' measurement kind: a two-tone pair
/// stepped through a ladder of generator levels. The level fields are sine-equivalent volts (the
/// single sine whose peak equals the pair's peak -- see <c>Tonebench.Dsp.IntermodulationPresets</c>).
/// <see cref="Preset"/> and <see cref="Method"/> are enum names (<c>IntermodulationPreset</c>,
/// <c>IntermodulationMethod</c>) so the JSON reads.
///
/// The chart display fields reuse <see cref="ThdVsAmplitudeParameters"/>' names on purpose: the
/// IMD sweep is drawn by the same chart, and <c>ChartShowThd</c>/<c>ChartShowD2..D5</c>/
/// <c>ChartShowD6Plus</c> there mean the IMD total, the IM2..IM5 orders and IM6+ (see
/// <c>web/src/imd/points.ts</c>). Renaming them would cost the client a second display record for
/// no information.
/// </summary>
public sealed record ImdVsAmplitudeParameters(
    string Preset,
    double ToneLowHz,
    double ToneHighHz,
    /// <summary>Amplitude ratio low:high -- 4 for SMPTE/DIN, 1 for CCIF.</summary>
    double LowToHighRatio,
    string Method,
    int MaxOrder,
    double StartLevelVolt,
    double EndLevelVolt,
    int StepsPerOctave,
    double LoadOhms,
    bool ProcessLeft,
    bool ProcessRight,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool MeasureNoiseFloor = true,
    /// <summary>Highest product frequency counted; null means the measurement band's upper edge (in-band products only).</summary>
    double? MaxProductFreqHz = null,
    string? ChartXAxis = null,
    string? ChartUnit = null,
    bool? ChartShowNoiseFloor = null,
    bool? ChartShowMagnitude = null,
    bool? ChartShowThd = null,
    bool? ChartShowD2 = null,
    bool? ChartShowD3 = null,
    bool? ChartShowD4 = null,
    bool? ChartShowD5 = null,
    bool? ChartShowD6Plus = null,
    /// <summary>
    /// The two band-integrated traces, added 2026-10-14: distortion-plus-noise, and the SNR drawn
    /// as the noise it measures (see sweep/points.ts's sweepTraceValue, the one place that
    /// convention lives). Null on a row saved before they existed, which reads as off -- so an
    /// older measurement does not come back with two lines it never had.
    /// </summary>
    bool? ChartShowThdN = null,
    bool? ChartShowSnr = null,
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYMaxPercent = null,
    double? ChartYMinPercent = null,
    double? ChartXFrom = null,
    double? ChartXTo = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    bool? ChartAutofitOnDone = null,
    /// <summary>The settle time the run discarded after each stimulus change, in ms -- a run record, null on a type's own params_json.</summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// End the sweep once a channel's IMD exceeds this many percent; null means sweep to the end.
    /// <see cref="ThdVsAmplitudeParameters.StopThdPercent"/> on the figure this sweep measures: a
    /// type setting like the rest of the grid, saved with the result so a curve that stops short
    /// can say it did so on purpose.
    /// </summary>
    double? StopImdPercent = null,
    /// <summary>See <see cref="ThdVsFrequencyParameters.ChartFitPreviewSpectrum"/> -- the rail previews' Fit all toggles.</summary>
    bool? ChartFitPreviewSpectrum = null,
    bool? ChartFitPreviewScope = null,
    /// <summary>
    /// The band this run's noise-based figures were integrated over -- THD+N, SNR and the
    /// noise-floor pass. It does not bound the harmonics, which a sweep counts to Nyquist. The
    /// sweep's own setting since 2026-10-14; **null on a row written before that**, where the run
    /// simply used whatever band the live pipeline held and nothing recorded which that was. Not
    /// back-filled with the default for that reason: a quoted band would assert something the row
    /// does not say.
    /// </summary>
    double? MeasurementLoFreqHz = null,
    double? MeasurementHiFreqHz = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Where the ladder's two ends were given -- a <c>ThdSweepLevelMode</c> name. Null on a row
    /// written before 2026-12-04, which is a generator-referred ladder: that was the only kind.
    /// With an output-referred mode the ends are <see cref="StartLevelValue"/> and
    /// <see cref="EndLevelValue"/> in <see cref="LevelUnit"/> at the DUT's output, and the
    /// generator-referred pair beside them is the generator mode's remembered setting, not what ran.
    /// </summary>
    string? LevelMode = null,
    string? LevelUnit = null,
    double? StartLevelValue = null,
    double? EndLevelValue = null,
    /// <summary>
    /// What the two output-referred modes were last set to, so switching mode in the panel brings
    /// back that mode's own ends rather than reinterpreting the other's -- see
    /// <see cref="PerModeLevelRanges"/>. Null on a result, and on a type written before it existed.
    /// </summary>
    PerModeLevelRanges? LevelRangeByMode = null,
    /// <summary>
    /// The level the stop threshold was tested from, in the ladder's own quantity -- generator volts,
    /// or <see cref="LevelUnit"/> at the output. Null: every point was tested, which is also what a
    /// row written before 2026-12-04 did.
    /// </summary>
    double? StopFromLevel = null,
    /// <summary>Seconds of silence before each point after the first. Null on a row written before 2026-12-04, i.e. none.</summary>
    double? RestSeconds = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null);

/// <summary>Which normalisation produced a stored trace -- 'amplitude' | 'psd' in <c>spectrum.norm</c>.</summary>
public enum SpectrumNorm
{
    Amplitude,
    Psd,
}

/// <summary>
/// One channel's full-resolution trace, ready to encode. Only <see cref="SpectrumNorm.Amplitude"/>
/// is ever written by <see cref="MeasurementRepository"/> in practice -- PSD is exactly recoverable
/// from S1/S2/fs (<c>PSD_k = A_k^2 * S1^2 / (2 * fs * S2)</c>), so storing both would double the
/// footprint for nothing. <see cref="Norm"/> still records which one produced the trace.
/// </summary>
public sealed record StoredSpectrumInput(
    int Channel,
    WindowType Window,
    WindowSums Sums,
    double SampleRateHz,
    double BinSizeHz,
    SpectrumNorm Norm,
    double[] Dbv);

public sealed record MeasurementMetric(int Channel, string Name, double Value, string? Unit);

/// <summary>
/// One save: a <c>measurement_result</c> row plus its single <c>capture</c> row (seq_index 0 --
/// see <see cref="MeasurementRepository"/> remarks on the future time-series seam), its per-channel
/// spectra and metrics. Everything is written in one transaction.
/// </summary>
public sealed record MeasurementSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    int Channels,
    double? InRangeDbv,
    double? OutRangeDbv,
    string? GenJson,
    IReadOnlyList<StoredSpectrumInput> Spectra,
    IReadOnlyList<MeasurementMetric> Metrics);

public sealed record ProjectRow(long Id, string Name, string? Notes, DateTimeOffset CreatedUtc);

/// <summary><c>SortOrder</c> is the user's own sidebar ordering (drag handle), not a name sort -- see ProjectRepository.ReorderTypesAsync.</summary>
public sealed record MeasurementTypeRow(
    long Id, long ProjectId, string Kind, string Name, string? Notes, string ParamsJson, int SortOrder, DateTimeOffset CreatedUtc,
    RunListEntry? RunList = null);

/// <summary>
/// A measurement's place in the project's run list (migration 016): present means listed.
/// <c>Wiring</c> is the setup the user chose, by its client-side id (web/src/wiring/setups.ts), or
/// null for the one the client proposes from the measurement's own settings. The server does not
/// know the setups -- it checks the id's shape and leaves its meaning to the client, which reads an
/// id it does not know as "proposed".
/// </summary>
public sealed record RunListEntry(string? Wiring)
{
    /// <summary>Longer than any setup id; what keeps an arbitrary string out of the column.</summary>
    public const int MaxWiringLength = 40;

    public static bool IsValidWiring(string? wiring) =>
        wiring is null
        || (wiring.Length is > 0 and <= MaxWiringLength && wiring.All(c => c is (>= 'a' and <= 'z') or (>= '0' and <= '9') or '-'));

    /// <summary>The stored document, or null where the column is NULL. Unreadable reads as listed, proposed.</summary>
    public static RunListEntry? Parse(string? json)
    {
        if (json is null) return null;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object
                && doc.RootElement.TryGetProperty("wiring", out var w)
                && w.ValueKind == System.Text.Json.JsonValueKind.String
                && IsValidWiring(w.GetString()))
                return new RunListEntry(w.GetString());
        }
        catch (System.Text.Json.JsonException)
        {
        }
        return new RunListEntry((string?)null);
    }

    /// <summary>
    /// Written by hand rather than through <c>JsonSerializer</c>, which with no options reaches a
    /// reflection resolver a trimmed publish does not have.
    /// </summary>
    public string ToJson()
    {
        using var stream = new MemoryStream();
        using (var writer = new System.Text.Json.Utf8JsonWriter(stream))
        {
            writer.WriteStartObject();
            if (Wiring is null) writer.WriteNull("wiring");
            else writer.WriteString("wiring", Wiring);
            writer.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(stream.ToArray());
    }
}

/// <summary>
/// What the trash holds, as the two levels the view draws: one entry per measurement that has
/// anything of its own in the trash, with the results trashed individually nested under it.
///
/// <para>A <see cref="TrashTypeEntry"/> whose <c>DeletedUtc</c> is null is a measurement that is
/// still there, present only as the parent of trashed results — the view draws it as a header that
/// cannot itself be restored. Built server-side rather than grouped on the client because a trashed
/// measurement's name and kind are no longer in the client's own type list at all.</para>
/// </summary>
public sealed record TrashListing(IReadOnlyList<TrashTypeEntry> Types, int TotalCount);

/// <param name="DeletedUtc">Null when the measurement itself is not in the trash.</param>
/// <param name="RestorableResultCount">
/// How many results would come back with this measurement — the ones whose own <c>deleted_utc</c> is
/// NULL. Results trashed individually are <em>not</em> among them; they are the nested entries, and
/// they stay in the trash when their measurement is restored.
/// </param>
/// <param name="NameTaken">
/// A live measurement already has this name, so restoring it is refused — see
/// ProjectRepository.RestoreTypeAsync.
/// </param>
public sealed record TrashTypeEntry(
    long MeasurementTypeId,
    string Name,
    string Kind,
    DateTimeOffset? DeletedUtc,
    int RestorableResultCount,
    bool NameTaken,
    IReadOnlyList<TrashResultEntry> Results);

public sealed record TrashResultEntry(
    long ResultId, string Name, string? Notes, DateTimeOffset TimestampUtc, DateTimeOffset DeletedUtc);

/// <summary>What a purge or an Empty Trashcan destroyed. Counts rows, not bytes.</summary>
public sealed record TrashPurgeReport(int MeasurementTypes, int Results)
{
    public static TrashPurgeReport Empty { get; } = new(0, 0);

    public bool AnythingDeleted => MeasurementTypes > 0 || Results > 0;
}

/// <summary>Why a measurement could not come back out of the trash. See ProjectRepository.RestoreTypeAsync.</summary>
public enum TypeRestoreStatus
{
    Restored,
    NotFound,
    NameTaken,
}

/// <param name="Name">The trashed measurement's name, for the message a <c>NameTaken</c> needs.</param>
public sealed record TypeRestoreOutcome(TypeRestoreStatus Status, string? Name);

/// <summary>Why a result could not come back out of the trash. See MeasurementRepository.RestoreResultAsync.</summary>
public enum ResultRestoreStatus
{
    Restored,
    NotFound,
    ParentInTrash,
}

public sealed record MeasurementFilter(
    long? ProjectId = null,
    long? MeasurementTypeId = null,
    DateTimeOffset? From = null,
    DateTimeOffset? To = null,
    int Skip = 0,
    int Take = 100);

public sealed record ChannelHeadline(double ThdPercent, double ThdNPercent, double SnrDb);

public sealed record MeasurementSummary(
    long ResultId,
    string ProjectName,
    string MeasurementTypeName,
    string Name,
    string? Notes,
    DateTimeOffset TimestampUtc,
    double SampleRateHz,
    int FftSize,
    int Channels,
    IReadOnlyDictionary<int, ChannelHeadline> ChannelHeadlines,
    /// <summary>
    /// <c>measurement_result.source</c>: null for a measured run, <c>'simulation'</c> for one
    /// imported from an LTspice <c>.raw</c>. On the summary rather than only the detail because the
    /// history list groups by it, and a second fetch per row to find out would be absurd.
    /// </summary>
    string? Source = null,
    /// <summary>
    /// How many annotations this result carries, over all of its charts — the length of
    /// <c>params_json</c>'s <c>chartAnnotations</c>, or 0 where it has none.
    /// </summary>
    /// <remarks>
    /// <para>Here for exactly the reason <see cref="Source"/> is: the history list draws a notes
    /// icon per row, dimmed where there is nothing to show, and a fetch per row to discover that
    /// would be absurd. A count rather than the list itself, because the list is only ever wanted
    /// for the one result whose notes are being shown — and that one is read through
    /// <see cref="MeasurementDetail.ParamsJson"/>, which carries the whole document.</para>
    ///
    /// <para>Not nullable, and the query must keep its <c>IFNULL</c>: see
    /// <c>MeasurementRepository.ListResultsAsync</c> for why a column that is NULL on every row of
    /// a result set takes the whole list down.</para>
    /// </remarks>
    long AnnotationCount = 0,
    /// <summary>
    /// The <c>SweepSuspect</c> bits of every <c>suspect</c> metric row the result holds, OR-ed
    /// together: on a saved FFT capture the reasons the whole capture is marked, on a sweep the
    /// reasons any of its points were kept flagged. 0 for a clean result. On the summary for the
    /// reason <see cref="Source"/> is -- the history row marks it without a fetch per row.
    /// </summary>
    int Suspect = 0);

public sealed record StoredSpectrum(
    int Channel, WindowType Window, double S1, double S2, double EnbwHz, double BinSizeHz,
    SpectrumNorm Norm, double[] Dbv);

public sealed record MeasurementDetail(
    long ResultId,
    long MeasurementTypeId,
    string ProjectName,
    string MeasurementTypeName,
    /// <summary>The owning <c>measurement_type.kind</c> -- 'FFTSpectrum' | 'ThdVsFrequency'. Tells a
    /// consumer whether this result has spectra to read at all, or N metric-only sweep captures.</summary>
    string Kind,
    string Name,
    string? Notes,
    DateTimeOffset TimestampUtc,
    string ParamsJson,
    long CaptureId,
    double SampleRateHz,
    int FftSize,
    int Channels,
    double? InRangeDbv,
    double? OutRangeDbv,
    string? GenJson,
    IReadOnlyList<int> AvailableChannels,
    IReadOnlyDictionary<int, IReadOnlyDictionary<string, double>> MetricsByChannel,
    /// <summary>See <see cref="MeasurementSummary.Source"/>.</summary>
    string? Source = null,
    /// <summary>
    /// The sample rate of <c>capture.pcm</c>, when this capture carries one -- the simulator's own
    /// grid, not <see cref="SampleRateHz"/>, which is the rate the stored spectrum was analysed at.
    /// Null for every measured capture, and what tells a caller whether this result can be
    /// re-analysed at all.
    /// </summary>
    double? PcmSampleRateHz = null);

/// <summary>
/// One frequency-response curve on the way into the database — a <c>response_trace</c> row.
///
/// <para>The arrays are the decimated display columns, all the same length. <see cref="Kind"/> is
/// <c>'left'</c>, <c>'right'</c> or <c>'gain'</c>; the gain curve is a ratio between two inputs and
/// so has no channel of its own, which is why this is keyed by kind rather than by channel like
/// every other per-curve table.</para>
/// </summary>
public sealed record ResponseTraceInput(
    string Kind,
    double StartHz,
    double EndHz,
    double PeakDb,
    double PeakHz,
    ResponseBandwidth OneDb,
    ResponseBandwidth ThreeDb,
    float[] FreqHz,
    float[] MagnitudeMinDb,
    float[] MagnitudeMaxDb,
    float[] PhaseDeg,
    float[] Coherence,
    /// <summary>
    /// The level both readings were measured down from, and which rule produced it ("Peak" or
    /// "BandMedian"). Null for a curve that has no bandwidth readings worth referencing — an
    /// impedance trace, whose corners mean nothing — and never written by an older build, whose
    /// rows read back as null and draw no reference line.
    /// </summary>
    double? ReferenceDb = null,
    string? ReferenceMode = null,
    /// <summary>
    /// Group delay and phase delay per column, in seconds — derived from the full-resolution
    /// phase before decimation, so they cannot be re-derived from <see cref="PhaseDeg"/> on load.
    /// Null for a curve that carries no meaningful transfer phase (an impedance trace), and never
    /// written by an older build, whose rows read back as null and draw no delay curve.
    /// </summary>
    float[]? GroupDelayS = null,
    float[]? PhaseDelayS = null);

/// <summary>
/// A stored ±1 dB or −3 dB reading. The clamped flags say the curve never left the tolerance on
/// that side within the measured band, so the frequency is where the search stopped rather than a
/// corner — a distinction a bare number cannot carry, and one the old app lost.
///
/// <para>Which of the two a row is (a symmetric flatness band or a one-sided roll-off one) is not
/// stored, because it follows from the column pair: <c>bw1_*</c> is always the ±1 dB reading and
/// <c>bw3_*</c> the −3 dB one. Rows written before symmetric searching existed are unaffected —
/// they were referenced to the peak, and nothing exceeds a trace's own peak, so the two searches
/// return the same corners there.</para>
/// </summary>
public sealed record ResponseBandwidth(double LowerHz, double UpperHz, bool LowerClamped, bool UpperClamped);

/// <summary>The <c>response_trace.kind</c> values — mirrors Tonebench.App.Services.FrequencyResponseTraceKind.</summary>
public static class ResponseTraceKind
{
    public const string Left = "left";
    public const string Right = "right";
    public const string Gain = "gain";

    /// <summary>
    /// An impedance curve: magnitude in <b>dB relative to 1 ohm</b> rather than a gain, phase in
    /// degrees.
    ///
    /// <para>Impedance reuses this table rather than taking one of its own, and that is deliberate:
    /// the columns already are a decimated magnitude/phase/coherence curve, and <c>kind</c> is a
    /// TEXT column, so new values need no migration. It also sidesteps the trap this project has hit
    /// twice — a new child table of <c>capture</c> that nobody added to
    /// <c>MeasurementRepository.DeleteResultAsync</c> and <c>ProjectRepository.DeleteTypeAsync</c>,
    /// orphaning rows silently until SQLite recycled a capture rowid onto them.</para>
    /// </summary>
    public const string Impedance = "z";

    /// <summary>The open standard behind an impedance measurement, stored as the measured ratio in plain dB.</summary>
    public const string ImpedanceOpen = "z_open";

    /// <summary>The short standard, likewise.</summary>
    public const string ImpedanceShort = "z_short";

    /// <summary>
    /// A crosstalk curve with the left channel driven: the right input relative to the left, in dB.
    /// The same rows as a response for the same reason impedance uses them; the bandwidth columns
    /// are zero and the reference is the peak, since a crosstalk trace has no corners to report.
    /// </summary>
    public const string CrosstalkLeftToRight = "xtalk_l2r";

    /// <summary>A crosstalk curve with the right channel driven: the left input relative to the right, in dB.</summary>
    public const string CrosstalkRightToLeft = "xtalk_r2l";

    /// <summary>
    /// An amplifier's output impedance from the load-step measurement, dB relative to 1 ohm like
    /// <see cref="Impedance"/> — it is an impedance curve and the CSV exporter and the chart treat
    /// it as one; the result's kind (OutputImpedance) says what it is of.
    /// </summary>
    public const string OutputImpedance = "zout";

    /// <summary>The output-impedance run's gain into its first load, dB. Kept beside <see cref="OutputImpedance"/> so a stored result carries what it was derived from.</summary>
    public const string GainLoad1 = "gain_load1";

    /// <summary>The output-impedance run's gain into its second load (or open), dB. See <see cref="GainLoad1"/>.</summary>
    public const string GainLoad2 = "gain_load2";
}

/// <summary>
/// A crosstalk measurement type's <c>params_json</c>: the stepped grid and level of
/// <see cref="SteppedResponseParameters"/> minus what a crosstalk run has no use for (a reference
/// channel, a phase, a bandwidth reference), plus which channel is the aggressor. Run settings are
/// required; the <c>Chart*</c> fields and the as-run levels are nullable for the same reasons as
/// on the other kinds.
/// </summary>
/// <param name="Direction">"LeftToRight", "RightToLeft" or "Both".</param>
/// <param name="GeneratorAmpDbvLeftToRight">The generator level the left-driven pass actually used — solved by probing in the output-referred modes, so only known after the fact, and per pass. Null on a type's own params_json and for a pass the run did not make.</param>
public sealed record CrosstalkParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    string Direction,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    double LoadOhms,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    double? GeneratorAmpDbvLeftToRight = null,
    double? GeneratorAmpDbvRightToLeft = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    bool? ChartAutofitOnDone = null,
    /// <summary>The settle time the run discarded after each stimulus change, in ms — a run record, null on a type's own params_json.</summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// The sample rate the run actually used. Under adaptive resolution that is not
    /// <see cref="SampleRateHz"/>, which is the panel's fixed-mode setting and is ignored, so a
    /// result read back by that field alone quoted a rate the run never played at. Null on a type's
    /// own params_json and on results saved before 2026-12-05.
    /// </summary>
    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>
    /// The smallest and the largest FFT the run's points were analysed at: equal in fixed mode, a
    /// range under adaptive resolution, where <see cref="FftSize"/> is again the fixed-mode setting.
    /// The CSV's <c>fft_size</c> line reads "adaptive min-max" from these. Null as above.
    /// </summary>
    public int? FftSizeMin { get; init; }

    /// <inheritdoc cref="FftSizeMin"/>
    public int? FftSizeMax { get; init; }

    /// <summary>
    /// The run's warning line as it stood when the result was saved -- see
    /// <see cref="ImpedanceParameters.Warning"/>: the flagged points, a level probe that settled
    /// short, a generator that clipped. Null on a clean run, on a type's own params and on a result
    /// saved before 2026-12-05.
    /// </summary>
    public string? Warning { get; init; }

    /// <summary>
    /// The widest input range any point of the run was read at, in dBV -- the range ratchets
    /// upward within a run and never back, so this is also where it ended. The result row's own
    /// input-range column was the session's at <i>save</i> time, which is whatever the live view
    /// had ranged to since. Null as above.
    /// </summary>
    public double? InputRangeDbv { get; init; }

    /// <summary>
    /// The points of each direction whose victim reading sat within 10 dB of that input's own floor
    /// around the tone, where the figure is an upper bound rather than a reading -- see
    /// <see cref="CrosstalkFloorPoints"/>. Null where no point was, on a type's own params_json, and
    /// on results saved before 2026-12-05.
    /// </summary>
    public IReadOnlyList<CrosstalkFloorPoints>? Floored { get; init; }
}

/// <summary>
/// The frequencies of one crosstalk direction at which the victim input read its own floor. The
/// kind is the trace's (<c>CrosstalkLeftToRight</c>, <c>CrosstalkRightToLeft</c>), a string because
/// that enum lives in Tonebench.App, which this assembly does not reference.
/// </summary>
public sealed record CrosstalkFloorPoints(string Kind, IReadOnlyList<double> FreqHz);

/// <summary>
/// An oscilloscope measurement's <c>params_json</c>: the timebase and trigger the record was taken
/// with, the generator that was playing, and the chart state.
///
/// <para>The timebase is kept in <b>seconds</b> and the pre-trigger as a <b>fraction</b>, the same
/// way the request carries them, so a stored measurement means the same thing when it is re-run at
/// another sample rate. A frame count would not: it is a different window at every rate, which is
/// the lesson the transfer queue's depth and the decay surfaces' span each had to learn on their
/// own.</para>
///
/// <para>The samples themselves are <b>not</b> here. They go in <c>capture.pcm</c> with their own
/// <c>pcm_fs</c>, which has been in the schema since migration 001 and until now carried nothing
/// but imported simulations — so a real waveform costs no migration, no new child table of
/// <c>capture</c>, and therefore no <c>CaptureCascade</c> entry and no orphan-repair migration.</para>
/// </summary>
/// <param name="SampleRateHz">The rate the record was captured at.</param>
/// <param name="RecordSeconds">The whole record, pre- and post-trigger together.</param>
/// <param name="PreTriggerFraction">How much of it sits before the trigger, 0 to 1.</param>
/// <param name="Mode">Single, Normal, Auto or Roll, as a name.</param>
/// <param name="TriggerKind">Edge, PulseWidth, Window, Dropout or Runt, as a name.</param>
/// <param name="TriggerSource">Which channel the trigger watched.</param>
/// <param name="TriggerSlope">Rising, Falling or Either.</param>
/// <param name="TriggerLevelV">The threshold, in the DUT volts the trace is drawn in.</param>
/// <param name="TriggerHysteresisV">The noise-reject band; zero is a plain crossing test.</param>
/// <param name="HoldoffSeconds">How long after a hit the trigger refused to fire again.</param>
/// <param name="ProcessLeft">Whether the left channel was captured.</param>
/// <param name="ProcessRight">And the right.</param>
/// <param name="Spliced">
/// The stored record spans a dropped chunk or block. Kept with the result rather than only logged,
/// because on a waveform a hole and a DUT fault look identical and nothing else would ever say
/// which this was.
/// </param>
/// <param name="Forced">Auto's timeout took the record; nothing crossed the level.</param>
public sealed record OscilloscopeParameters(
    double SampleRateHz,
    double RecordSeconds,
    double PreTriggerFraction,
    string Mode,
    string TriggerKind,
    string TriggerSource,
    string TriggerSlope,
    double TriggerLevelV,
    double TriggerHysteresisV,
    double HoldoffSeconds,
    bool ProcessLeft,
    bool ProcessRight,
    /// <summary>
    /// The second threshold, read by the window and runt triggers. Null on every other kind, and on
    /// anything saved before those kinds existed — which is why it is nullable rather than zero: on
    /// either of them zero is a perfectly ordinary bound, so a default of zero could not be told
    /// from one that was set.
    /// </summary>
    double? TriggerLevelLowV = null,
    /// <summary>The pulse-width trigger's shorter bound, in seconds. Null where nothing bounds it below.</summary>
    double? PulseWidthLoSeconds = null,
    /// <summary>The pulse-width trigger's longer bound, in seconds. Null where nothing bounds it above.</summary>
    double? PulseWidthHiSeconds = null,
    /// <summary>The dropout trigger's timeout, in seconds: how long an absence of edges had to last.</summary>
    double? DropoutSeconds = null,
    /// <summary>
    /// The trigger coupling the capture was taken with — what the scanner was allowed to see, which
    /// is never what these samples are.
    ///
    /// <para>One field rather than four, mirroring the request: a stored measurement has to be able
    /// to say what produced it, and <c>OscilloscopeStartRequestTests</c> audits that every run
    /// setting is a field here by <b>name</b>. Absent on anything saved before it existed, which
    /// reads as neither leg on — and each corner inside it is resolved rather than read, for the
    /// source-generated serializer's own reason.</para>
    /// </summary>
    ScopeTriggerReject Reject = default,
    bool Spliced = false,
    bool Forced = false,
    bool Rolled = false,
    string? Accumulation = null,
    int? AverageCount = null,
    GeneratorConfig? Generator = null,
    /// <summary>
    /// The stimulus filter chain this capture was played through, one patch per channel.
    ///
    /// <para>Its own field rather than something inside <see cref="Generator"/>, which mirrors
    /// <c>FftSpectrumParameters</c> and is forced by the same fact: the device's own
    /// <c>GeneratorConfig</c> carries no filter, the chain being a separate argument to
    /// <c>ConfigureGeneratorAsync</c>. The analysis half deliberately has no counterpart here —
    /// this screen's capture is taken before the pipeline, so there is nothing for one to filter.
    /// </para>
    ///
    /// <para>Null is unfiltered, which is every capture saved before this existed.</para>
    /// </summary>
    ChannelFilterSpec? GeneratorFilter = null,
    /// <summary>The unit the level boxes were typed in, so a measurement quoted in mV reads in mV again.</summary>
    string? GeneratorLevelUnit = null,
    /// <summary>The volts window the chart was showing, per channel.</summary>
    double? ChartVoltsPerDivision = null,
    double? ChartVoltOffsetV = null,
    /// <summary>The time window the chart was showing, relative to the trigger at t = 0.</summary>
    double? ChartTimeFromS = null,
    double? ChartTimeToS = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    bool? ChartShowTriggerLevel = null,
    // ChartAutofitOnDone was here. The control and the behaviour were both removed on 2026-11-19:
    // this screen has Autofit, Autoset and the zoom bar as deliberate presses, and an automatic fit
    // throws away a window the reader has just chosen. A measurement saved before that keeps the
    // field in its params_json, where nothing reads it -- the ChartDecayLightAzimuthDeg precedent.
    /// <summary>
    /// Whether each captured input was drawn. The display rail's own pair, not the Acquisition
    /// panel's Left and Right — those decide what is captured, and a channel that is not captured
    /// has no samples to hide. Null on anything saved before the pair existed, which reads as both.
    /// </summary>
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    /// <summary>
    /// Whether the THD residual was drawn as a second trace — the window with its fitted
    /// fundamental subtracted. A display preference like the pair above, so it is stored with the
    /// measurement; what it costs is a least-squares sine fit per fetch, which is why it is a
    /// checkbox rather than something always sent.
    /// </summary>
    bool? ChartShowResidual = null,
    /// <summary>
    /// Which style the cursors were read in — <c>Fixed</c>, one box of figures on the plot, or
    /// <c>Following</c>, a value pinned to each line with an arrow between the pair.
    /// </summary>
    /// <remarks>
    /// A display preference, so it is stored; the cursors' own <i>positions</i> are not, and must
    /// never be. Where somebody happened to leave a cursor while reading a measurement is a fact
    /// about that session, not about what was measured — which is why a report carries neither.
    /// Null on anything saved before the control existed, which reads as the default.
    /// </remarks>
    string? ChartCursorStyle = null,
    /// <summary>
    /// How long the chart keeps each record's trace — the digital-phosphor picture. A display
    /// preference like the pair above, so it is stored; what is <i>accumulated</i> is never stored
    /// and never parked, being a history of a display rather than of a capture.
    /// </summary>
    string? ChartPersistence = null,
    /// <summary>Whether that picture is painted in the channel's own colour or through a colour map.</summary>
    string? ChartIntensityMode = null,
    /// <summary>Which colour map, when it is one. The decay surfaces' own palette names.</summary>
    string? ChartIntensityPalette = null,
    /// <summary>
    /// The math channel the chart drew — a waveform derived from the two captured ones, named by
    /// its <c>WaveformOperation</c> (<c>AMinusB</c> and the rest), or <c>Off</c>.
    ///
    /// <para>A display preference like the pair above, so it is stored with the measurement and not
    /// with a result: the derived trace is recomputed from the stored samples whenever it is drawn,
    /// which is what lets the operation be changed on a reopened capture. <b>Its numbers are not
    /// necessarily volts</b> — A × B is V², A / B a ratio, a derivative V/s and an integral V·s —
    /// so the unit is derived from the operation rather than stored beside it, and there is one
    /// definition of which is which.</para>
    /// </summary>
    string? ChartMathOperation = null,
    /// <summary>
    /// Which inputs Math 1's two operands read — <c>ch0</c> or <c>ch1</c>.
    /// </summary>
    /// <remarks>
    /// Null on anything saved before the sources could be chosen, which reads as A = the left
    /// input and B = the right: that is what the operation names meant then, so nothing stored
    /// changes meaning. An operation whose operands were the other way round reopens as its own
    /// tile with the pair exchanged — see <c>scope/math.ts</c>'s <c>mathSpecFromStored</c>.
    /// </remarks>
    string? ChartMathSourceA = null,
    string? ChartMathSourceB = null,
    /// <summary>The second math channel, which nothing saved before 2026-11-20 carries.</summary>
    string? ChartMath2Operation = null,
    string? ChartMath2SourceA = null,
    string? ChartMath2SourceB = null,
    /// <summary>
    /// Math 1's own vertical axis — how much of the derived quantity one division is worth, what
    /// the middle of the graticule reads, and whether the pair follows the trace.
    /// </summary>
    /// <remarks>
    /// <para>Three fields rather than a top and a bottom, for the reason the volts axis is a pair:
    /// a scope is read by counting squares, so a division has to be a round number of whatever is
    /// being counted. The per-division figure is a 1-2-5 rung computed rather than looked up, since
    /// these five units span some twenty decades between them — see <c>scope/mathAxis.ts</c>.</para>
    /// <para>The figure is in the operation's <b>own unit</b> (V, V², a bare ratio, V/s or V·s),
    /// which is derived from <c>ChartMathOperation</c> and never stored beside it.</para>
    /// <para>Null on anything saved before 2026-11-22, which reads as the default — autoscale on,
    /// i.e. the axis still following its trace, which is what it had always done. So nothing
    /// already saved draws differently for having been reopened.</para>
    /// </remarks>
    double? ChartMathPerDivision = null,
    double? ChartMathCentre = null,
    bool? ChartMathAutoscale = null,
    /// <summary>The same three for Math 2.</summary>
    double? ChartMath2PerDivision = null,
    double? ChartMath2Centre = null,
    bool? ChartMath2Autoscale = null,
    /// <summary>
    /// Which picture the chart drew — <c>Waveform</c> (the trace against time) or <c>XY</c> (the
    /// goniometer, one input against the other). A display preference like the rest, so the view a
    /// measurement was last read in is the one it reopens in.
    /// </summary>
    string? ChartView = null,
    /// <summary>
    /// How the chart joined one sample to the next — <c>Linear</c>, <c>Sinc</c> (the band-limited
    /// reconstruction) or <c>Dots</c>. A display preference; the samples are what they are.
    /// </summary>
    string? ChartDrawing = null,
    /// <summary>The settle time the run discarded after the stimulus change, in ms — a run record, null on a type's own params_json.</summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). The stored samples are already the
    /// DUT's volts with this undone; the value is kept so a result can say what was in the path.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved — see
    /// <see cref="CrosstalkParameters.ProgrammableLoadKind"/>. Provenance only: applying a
    /// measurement type must never push this back to a relay.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>.
    /// </summary>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Which readings the readout under the chart shows, by their catalogue ids (<c>pkpk</c>,
    /// <c>cycleRms</c>, <c>phase</c> and the rest).
    ///
    /// <para>A display preference like the pair of channel boxes above, so it is stored with the
    /// measurement and travels into a report: which figures a reader is watching is part of how a
    /// measurement is read. <b>Null is not an empty table</b> — it means a measurement saved before
    /// this existed, which opens on this build's default set, where an empty list is a reader who
    /// cleared it. What the readings have <i>averaged to</i> is never stored: that is a history of
    /// a run rather than of the capture, on exactly the grounds the persistence picture is not.</para>
    /// </summary>
    IReadOnlyList<string>? ChartMeasurements = null,
    /// <summary>Whether that readout keeps statistics across records beside each value.</summary>
    bool? ChartMeasurementStatistics = null,
    /// <summary>
    /// Which of those readings the plot under the table is of, by its row key — the catalogue id
    /// and the trace it was read from, as <c>pkpk:ch0</c> or <c>phase:pair</c>.
    ///
    /// <para>A display preference like the set above. A key naming a row that is no longer on offer
    /// — a measurement unticked since, or a channel the capture no longer carries — falls back to
    /// the first row rather than drawing nothing, and the fallback is written back, so the
    /// dropdown's value and the plot can never disagree.</para>
    /// </summary>
    string? ChartTrendRow = null,
    /// <summary>
    /// Whether that plot is the trend (each record's reading against the record) or the
    /// distribution (how often each value came up).
    ///
    /// <para>Two views of one series rather than two plots, because only one of them can be read at
    /// a time and a card holding both would be half the height for each. What the plot
    /// <i>accumulates</i> is not stored, on the persistence picture's own grounds: it is a history
    /// of a run, it cannot be re-derived from anything saved, and it is thrown away the moment a
    /// capture setting makes the records stop being comparable.</para>
    /// </summary>
    string? ChartTrendView = null,
    /// <summary>
    /// Whether the live trace is judged against a pass/fail mask built from the reference on the
    /// chart — see <c>scope/mask.ts</c> for what the band is and why it is a dilation.
    ///
    /// <para>No reference <i>id</i> is stored, deliberately: the mask is built from the first
    /// checked history item, so there is no stored id to go stale against a deleted result or to
    /// name a different run after an import — the two faults an
    /// <see cref="ImpulseResponseParameters.ReferenceCalibrationId"/> has to be documented around.
    /// What is stored is the tolerance, which is a specification and belongs to the
    /// measurement.</para>
    /// </summary>
    bool? ChartMaskOn = null,
    /// <summary>The band's level tolerance either side of the reference, in volts.</summary>
    double? ChartMaskToleranceV = null,
    /// <summary>
    /// And its time tolerance, in seconds — which opens the band to the height of whatever the
    /// reference does within it, so an edge is allowed to arrive early or late rather than only to
    /// sit at a different level.
    /// </summary>
    double? ChartMaskToleranceS = null,
    /// <summary>
    /// Whether the V/div knob keeps itself fitted to what is drawn, rather than being a press that
    /// framed whatever was on screen at the time — see <c>scope/autoscale.ts</c>.
    ///
    /// <para>A mode of a control rather than anything the chart draws, which is why it is not
    /// spelled <c>Chart*</c> like the fields above it; it is stored with the measurement for the
    /// same reason they are, since how a reader drives the two knobs is part of how a measurement
    /// is read.</para>
    /// </summary>
    bool? AutoscaleVolts = null,
    /// <summary>
    /// And the Time/div knob's own, which sets the <i>record</i> — so unlike its vertical
    /// counterpart it re-tunes the capture in flight, which is what the band in
    /// <c>scope/autoscale.ts</c> exists to keep it from doing on every record.
    /// </summary>
    bool? AutoscaleTimebase = null,
    /// <summary>
    /// Where an <b>imported</b> waveform came from, and how its t = 0 was found. Null on every
    /// captured record — which is also what a type's own document carries, this being written on a
    /// result alone.
    /// </summary>
    ScopeSimulationParameters? Simulation = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// How the generator level was set: <c>GeneratorVoltage</c>, <c>OutputVoltage</c> or
    /// <c>OutputPower</c> — the FFT screen's <see cref="FftSpectrumParameters.LevelMode"/>, which
    /// this screen took on 2026-12-21 with its Set level button. Provenance, as it is there: the
    /// mode arms the button and the button writes the solved levels into the stimulus, so what is
    /// played is always the stimulus's own dBV. Written by the browser into the type's document,
    /// which the server stores as it is; null on anything saved before, which reads as the plain
    /// generator-voltage mode.
    /// </summary>
    public string? LevelMode { get; init; }

    /// <inheritdoc cref="LevelMode"/>
    public double? LevelValue { get; init; }

    /// <inheritdoc cref="LevelMode"/>
    public string? LevelUnit { get; init; }

    /// <summary>The value and unit each mode keeps while another is selected — see <see cref="PerModeLevels"/>.</summary>
    public PerModeLevels? LevelByMode { get; init; }

    /// <summary>
    /// The load a DUT output power target is reckoned into, in ohms. This screen's own, unlike the
    /// FFT screen's, which shares one figure with every sweep panel: the scope has no power reading
    /// for it to feed, so it is a property of the target alone. Null reads as 8 ohms.
    /// </summary>
    public double? LoadOhms { get; init; }

    /// <inheritdoc cref="FftSpectrumParameters.SettledStimulusLevelDbv"/>
    public double? SettledStimulusLevelDbv { get; init; }

    /// <inheritdoc cref="FftSpectrumParameters.SettledStimulusLevelDbv"/>
    public double? SettledMeasuredDbv { get; init; }

    /// <inheritdoc cref="FftSpectrumParameters.SettledLevelReading"/>
    public string? SettledLevelReading { get; init; }
}

/// <summary>
/// How an LTspice or QSpice transient run became a stored oscilloscope waveform. Provenance only:
/// nothing re-applies it, the stored samples being the whole of the result.
/// </summary>
/// <param name="StartTimeS">Absolute simulation time the stored samples begin at.</param>
/// <param name="StopTimeS">Absolute simulation time the window asked for ended at.</param>
/// <param name="TriggerTimeS">
/// Absolute simulation time of the crossing that became t = 0, or null where nothing crossed and
/// t = 0 was put at the start of the stored samples.
/// </param>
/// <param name="TriggerLevelV">
/// The level that crossing was searched for at, on the trace with its own mean removed — the
/// measurement's trigger level, or the trace's 50 % level where that one never crossed.
/// </param>
/// <param name="LevelOffsetDb">The gain applied to the samples on the way in.</param>
public sealed record ScopeSimulationParameters(
    SimulationSource Source,
    double StartTimeS,
    double StopTimeS,
    double? TriggerTimeS,
    double TriggerLevelV,
    double LevelOffsetDb);

/// <summary>
/// An output-impedance (damping factor) measurement type's <c>params_json</c>: the run settings the
/// panel edits, the two run records (<see cref="GeneratorAmpDbv"/>, <see cref="InputRangeDbv"/> —
/// the one range both passes were read at, which is what makes a 0.03 dB gain difference a
/// measurement), and the chart state. <see cref="LoadOhms"/> is the resistor connected for the
/// first pass — it is also what a power target converts through — <see cref="SecondLoadOhms"/>
/// the one for the second pass (null: the output left open, the tutorial's way, which a tube
/// amplifier must not be asked for), and <see cref="NominalOhms"/> is what the damping factor is
/// quoted against, since a specification sheet always says 8 Ω whatever tap or load was used.
/// </summary>
public sealed record OutputImpedanceParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    double LoadOhms,
    double? SecondLoadOhms,
    double NominalOhms,
    bool RightChannelIsReference,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    double? GeneratorAmpDbv = null,
    double? InputRangeDbv = null,
    double? ChartZTopOhms = null,
    double? ChartZBottomOhms = null,
    string? ChartZScale = null,
    bool? ChartShowDampingFactor = null,
    bool? ChartShowPhase = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    double? ChartPhaseTopDeg = null,
    double? ChartPhaseBottomDeg = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    bool? ChartAutofitOnDone = null,
    /// <summary>The settle time the run discarded after each stimulus change, in ms — a run record, null on a type's own params_json.</summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// The sample rate the run actually used. Under adaptive resolution that is not
    /// <see cref="SampleRateHz"/>, which is the panel's fixed-mode setting and is ignored, so a
    /// result read back by that field alone quoted a rate the run never played at. Null on a type's
    /// own params_json and on results saved before 2026-12-05.
    /// </summary>
    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>
    /// The smallest and the largest FFT the run's points were analysed at: equal in fixed mode, a
    /// range under adaptive resolution, where <see cref="FftSize"/> is again the fixed-mode setting.
    /// The CSV's <c>fft_size</c> line reads "adaptive min-max" from these. Null as above.
    /// </summary>
    public int? FftSizeMin { get; init; }

    /// <inheritdoc cref="FftSizeMin"/>
    public int? FftSizeMax { get; init; }

    /// <summary>
    /// The run's warning line as it stood when the result was saved -- see
    /// <see cref="ImpedanceParameters.Warning"/>: the flagged points, a level probe that settled
    /// short, a generator that clipped. Null on a clean run, on a type's own params and on a result
    /// saved before 2026-12-05.
    /// </summary>
    public string? Warning { get; init; }

    /// <summary>
    /// The output impedance a gain difference of the measurement's resolution (0.005 dB) solves to
    /// for this run's two loads: what the readout quotes a point below it as "below". Null on a
    /// type's own params_json and on results saved before 2026-12-05.
    /// </summary>
    public double? ResolutionOhms { get; init; }

    /// <summary>
    /// The points whose Zout solved below <see cref="ResolutionOhms"/>, in hertz -- quoted as a bound
    /// rather than as the figure drawn. Null when there were none, and as above.
    /// </summary>
    public IReadOnlyList<double>? UnresolvedHz { get; init; }
}

/// <summary>
/// An impedance measurement type's <c>params_json</c>.
///
/// <para>Run settings are required and must round-trip exactly. Every <c>Chart*</c> field is
/// nullable so a type stored before one existed keeps the app's defaults rather than failing to
/// load.</para>
///
/// <para><b>The two calibrations live here</b>, which is what makes a fixture calibration outlast the
/// app. They are the decimated curves — a few hundred log-spaced points each, not a bin per analysis
/// bin — so the JSON stays a sane size; see <see cref="ImpedanceCalibration"/>.</para>
/// </summary>
/// <summary>
/// Defaults for <see cref="ImpedanceParameters"/> that a record's own primary constructor cannot
/// express — a default may not reference a member of the type being declared, and this project
/// cannot see <c>Tonebench.App</c>'s copy. Pinned to it by
/// <c>ImpedanceCalibrationLevelTests.TheStoredDefaultMatchesTheRequestsOwn</c>.
/// </summary>
public static class ImpedanceParametersDefaults
{
    public const double CalibrationLevelDbv = 0.0;
}

/// <summary>
/// What each impedance stimulus starts a new measurement at. The same table as
/// <c>web/src/impedance/stimulusSettings.ts</c>, which is where its reasoning is written down —
/// a chirp and pink noise fold their records into one estimate and can afford ten of them, while a
/// stepped sweep pays that count at every point of its grid, and the broadband pair need some 30 dB
/// more drive than a stepped sine for the same coherence.
/// </summary>
public static class ImpedanceStimulusDefaults
{
    /// <summary>
    /// The unit all three slots' levels are in. A one-port has no output power to aim at, and dBV is
    /// also the one unit a negative level is legal in — the stepped sine's -20 would be refused as
    /// volts. Spelled out rather than taken from <c>ThdSweepLevelUnit</c>, which lives in
    /// <c>Tonebench.App</c> and is not visible here, the same reason
    /// <see cref="ImpedanceParametersDefaults"/> exists; pinned to that enum by
    /// <c>SweepTypeParamsTests.ANewImpedanceType_SeedsItsLevelAndAveragingFromTheSelectedStimulusSlot</c>.
    /// </summary>
    public const string LevelUnit = "Dbv";

    public static readonly ImpedanceStimulusSlot Chirp =
        new(AverageCount: 10, SmoothingDenominator: 3, LevelValue: 6.0, LevelUnit: LevelUnit);
    public static readonly ImpedanceStimulusSlot PinkNoise =
        new(AverageCount: 10, SmoothingDenominator: 3, LevelValue: 6.0, LevelUnit: LevelUnit);
    public static readonly ImpedanceStimulusSlot SteppedSine =
        new(AverageCount: 2, SmoothingDenominator: 48, LevelValue: -20.0, LevelUnit: LevelUnit);

    /// <summary>All three, as a new type stores them.</summary>
    public static ImpedanceStimulusSettings All => new(Chirp, PinkNoise, SteppedSine);

    /// <summary>
    /// The slot a new measurement's authoritative fields are seeded from, i.e. the one for the
    /// stimulus <c>DefaultImpedanceParametersJson</c> selects. Here rather than at that call site so
    /// the pair and the map cannot be seeded from different rows of this table.
    /// </summary>
    public static ImpedanceStimulusSlot ForNewMeasurement => PinkNoise;
}

/// <summary>
/// One stimulus's remembered averaging, smoothing and drive level. Every field is nullable: a slot
/// stored before one of them existed means "this build's default" for it, which is what lets a
/// field be added here without a migration.
/// </summary>
public sealed record ImpedanceStimulusSlot(
    int? AverageCount,
    int? SmoothingDenominator,
    double? LevelValue = null,
    string? LevelUnit = null);

/// <summary>The per-stimulus map; an absent slot means "this build's default".</summary>
public sealed record ImpedanceStimulusSettings(
    ImpedanceStimulusSlot? Chirp,
    ImpedanceStimulusSlot? PinkNoise,
    ImpedanceStimulusSlot? SteppedSine);

public sealed record ImpedanceParameters(
    string Method,
    string Stimulus,
    double ReferenceOhms,
    bool RightChannelIsReference,
    double FrequencySpanHz,
    int ResolutionMultiplier,
    double ChirpStartHz,
    double LevelValue,
    string LevelUnit,
    int SmoothingDenominator,
    int AverageCount,
    string CableMode,
    double FixedCableOhms,
    double FixedCableMillihenry,
    /// <summary>The drive level calibration runs use, in the same unit as <c>LevelValue</c>.</summary>
    double CalibrationLevelValue = ImpedanceParametersDefaults.CalibrationLevelDbv,
    double? AnalyzerInputOhms = null,
    bool ApplySweepGate = false,
    ImpedanceCalibration? OpenCal = null,
    ImpedanceCalibration? ShortCal = null,
    /// <summary>
    /// Whether this measurement adopts the globally configured fixture instead of its own standards.
    /// A new type is created with this already true when a global calibration exists — see
    /// <c>MeasurementSaveService.DefaultImpedanceParametersJson</c>.
    /// </summary>
    bool UseGlobalFixture = false,
    double? GeneratorAmpDbv = null,
    /// <summary>
    /// What the open/short captures play, independently of <c>Stimulus</c>. Null on a type stored
    /// before the second stimulus existed, where the chirp was the only thing either could be.
    /// </summary>
    string? CalibrationStimulus = null,
    /// <summary>
    /// The stepped-sine grid. All nullable, so a type stored before the stepped stimulus existed
    /// opens on the app's defaults rather than failing to load — the same rule the <c>Chart*</c>
    /// fields follow, and for the same reason.
    /// </summary>
    double? StartFreqHz = null,
    double? EndFreqHz = null,
    int? StepsPerOctave = null,
    bool? AdaptiveResolution = null,
    string? ChartView = null,
    bool? ChartShowPhase = null,
    bool? ChartShowCoherence = null,
    bool? ChartShowShortCal = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartZTopOhms = null,
    double? ChartZBottomOhms = null,
    string? ChartZScale = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    double? ChartPhaseTopDeg = null,
    double? ChartPhaseBottomDeg = null,
    bool? ChartAutofitOnDone = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// The rate this run's generator was driven at where that was not the capture rate -- see
    /// <see cref="ImpulseResponseParameters.GeneratorSampleRateHz"/>. Null on every bench with one
    /// clock.
    /// </summary>
    double? GeneratorSampleRateHz = null,
    /// <summary>
    /// The run's warning line as it stood when the result was saved -- a raised start, a record
    /// that broke and was retaken, a standard that reads as the wrong one. Null on a clean run, on
    /// a type's own params and on a result saved before it was recorded.
    ///
    /// <para>Stored because it qualifies the curve: on screen it is a line under the chart that
    /// goes the moment the next run starts, and a saved result that has lost it reads as a clean
    /// measurement. The CSV writes it as its own header line and a report prints it beside the
    /// readings.</para>
    /// </summary>
    string? Warning = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// The smallest and the largest FFT a <b>stepped</b> run's points were analysed at: equal in
    /// fixed mode, a range under adaptive resolution. The CSV's <c>fft_size</c> line reads
    /// "adaptive min-max" from these. Null for a chirp or noise run, which is one record at one
    /// size, on a type's own params_json and on results saved before 2026-12-05.
    /// </summary>
    public int? FftSizeMin { get; init; }

    /// <inheritdoc cref="FftSizeMin"/>
    public int? FftSizeMax { get; init; }

    /// <summary>
    /// Averaging and smoothing remembered per stimulus, so switching the dropdown does not carry a
    /// stepped sweep's settings onto a chirp and back.
    ///
    /// <para>An <i>extra</i> rather than a new shape, exactly as <c>PerModeLevels</c> is beside
    /// <c>LevelValue</c>: <see cref="SmoothingDenominator"/> and <see cref="AverageCount"/> stay
    /// authoritative — they are what the run used and what every reader already reads — and this is
    /// the memory behind them. Null on a measurement saved before it existed, and on a result, where
    /// a run has one stimulus and the others are a property of the configuration.</para>
    /// </summary>
    public ImpedanceStimulusSettings? ByStimulus { get; init; }

    /// <summary>
    /// Where the periodic pink stimulus stopped being pink, in Hz. Null on anything saved before it
    /// existed and on anything that did not play noise.
    /// </summary>
    public double? NoiseCutoffHz { get; init; }
    /// <summary>
    /// Present when this result was imported from a simulator's <c>.ac</c> run rather than
    /// measured, and null — the default — on every measured one. The same block
    /// <see cref="FrequencyResponseParameters.AcSimulation"/> carries, so one reader serves both,
    /// and it is how the server and the client tell an imported impedance curve from a bench one.
    ///
    /// <para>Its <c>LevelOffsetDb</c> is unused here and stays 0: an offset is a claim about how
    /// the bench sees a level, and ohms are ohms.</para>
    /// </summary>
    public AcSimulationParameters? AcSimulation { get; init; }
}

/// <summary>One save of a frequency-response measurement: a result row, its single capture, and the curves.</summary>
public sealed record ResponseSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    int Channels,
    double? InRangeDbv,
    double? OutRangeDbv,
    IReadOnlyList<ResponseTraceInput> Traces,
    /// <summary>
    /// A stepped-sine run's per-point captures, for the two small preview charts beside the chart —
    /// null or empty for a chirp, which has no points.
    ///
    /// <para>Stored as the sweep stores its own: one extra <c>capture</c> row per point, numbered
    /// from <c>seq_index</c> 1 (the curves keep 0), carrying the point's frequency as a
    /// <c>fundamental_hz</c> metric and its previews as <c>capture_preview</c> rows. No new table,
    /// and therefore no migration and nothing to add to <c>CaptureCascade</c> — the rows hang off
    /// <c>capture</c>, which the cascade already sweeps. Every reader of a response result joins
    /// through a child table (<c>response_trace</c>) or pins <c>seq_index = 0</c>, so the extra rows
    /// are invisible to all of them.</para>
    /// </summary>
    IReadOnlyList<ResponsePreviewCaptureInput>? PointPreviews = null,
    /// <summary>
    /// <c>MeasurementSource.Simulation</c> for a curve imported from a simulator's <c>.ac</c> run,
    /// null for one this bench measured — see migration 014, where **null means a row an older
    /// build wrote**, i.e. a measured one. Optional and defaulted so the five existing callers in
    /// <c>MeasurementSaveService</c> keep writing null without being touched.
    /// </summary>
    string? Source = null);

/// <summary>One measured point of a stepped-sine response: its tone, and both inputs' previews.</summary>
public sealed record ResponsePreviewCaptureInput(
    int SeqIndex, double FreqHz, IReadOnlyList<CapturePreviewInput> Previews);

/// <summary>One stored point's previews, by input channel then kind ('fft' / 'scope').</summary>
public sealed record StoredResponsePreview(
    double FreqHz,
    IReadOnlyDictionary<int, IReadOnlyDictionary<string, StoredPreviewSeries>> ByChannel);

/// <summary>One frequency-response curve read back out of the database.</summary>
public sealed record StoredResponseTrace(
    string Kind,
    double StartHz,
    double EndHz,
    double PeakDb,
    double PeakHz,
    ResponseBandwidth OneDb,
    ResponseBandwidth ThreeDb,
    float[] FreqHz,
    float[] MagnitudeMinDb,
    float[] MagnitudeMaxDb,
    float[] PhaseDeg,
    float[] Coherence,
    /// <summary>Null on a row written before the reference was recorded — see <see cref="ResponseTraceInput.ReferenceDb"/>.</summary>
    double? ReferenceDb = null,
    string? ReferenceMode = null,
    /// <summary>Null on a row written before the delays were recorded — see <see cref="ResponseTraceInput.GroupDelayS"/>.</summary>
    float[]? GroupDelayS = null,
    float[]? PhaseDelayS = null);

/// <summary>
/// A frequency-response measurement type's <c>params_json</c>: the run settings, then the chart's
/// display state.
///
/// <para>Same split, and same reason, as <see cref="ThdVsFrequencyParameters"/> — the run settings
/// are what the measurement was taken with and must round-trip exactly, while the <c>Chart*</c>
/// fields are how it was being looked at and are all nullable so an older stored type simply keeps
/// the app's defaults instead of failing to load.</para>
/// </summary>
public sealed record FrequencyResponseParameters(
    double FrequencySpanHz,
    int ResolutionMultiplier,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    bool RightChannelIsReference,
    int SmoothingDenominator,
    int AverageCount,
    double? GeneratorAmpDbv = null,
    string? ChartView = null,
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    bool? ChartShowPhase = null,
    bool? ChartShowCoherence = null,
    bool? ChartShowOneDb = null,
    bool? ChartShowThreeDb = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    /// <summary>
    /// Null on a type saved before the phase axis was independently rangeable, in which case the
    /// client falls back to its own ±180° default. Kept as a pair with
    /// <see cref="ChartPhaseBottomDeg"/> rather than folded into <see cref="ChartYTopDb"/>'s pair:
    /// the phase axis is unwrapped and can run past ±180°, so it needs a window of its own and
    /// cannot share the dB one's.
    /// </summary>
    double? ChartPhaseTopDeg = null,
    double? ChartPhaseBottomDeg = null,
    /// <summary>
    /// Which delay curve the chart draws on its own right-hand axis — "None", "Group" or "Phase" —
    /// and that axis' window in microseconds. Null on a type saved before the delay curves existed,
    /// in which case the client keeps its defaults (no curve, ±1000 µs).
    /// </summary>
    string? ChartDelayView = null,
    double? ChartDelayTopUs = null,
    double? ChartDelayBottomUs = null,
    /// <summary>Null on a type saved before the chirp start was configurable; the runner then uses its default.</summary>
    double? ChirpStartHz = null,
    /// <summary>
    /// The load an <c>OutputPower</c> level was defined against, in ohms. Null on a type saved
    /// before the power mode existed — which is also every type whose level is a voltage, where it
    /// means nothing.
    /// </summary>
    double? LoadOhms = null,
    /// <summary>
    /// What the run played: null or "Chirp" for the sweep, else one of the periodic-noise kinds
    /// (<c>PinkNoise</c>, <c>WhiteNoise</c>, <c>SpeechMale2011</c>, <c>SpeechFemale2011</c>,
    /// <c>SpeechMale2020</c>). Null on a type saved before the stimulus was a choice, which is the
    /// sweep -- the only thing those builds could play. A string rather than the enum for the reason
    /// <c>ImpedanceParameters.Stimulus</c> is one: <c>Tonebench.Data</c> cannot see the App layer's
    /// types, and a number stored here would be a number nobody reading the JSON could decode.
    /// </summary>
    string? Stimulus = null,
    /// <summary>Where a pink or speech sequence stops rising towards DC, in Hz. Null for a sweep, and for a run saved before this existed.</summary>
    double? NoiseCutoffHz = null,
    /// <summary>
    /// The FR (dBV) view's own y window, independent of <see cref="ChartYTopDb"/>/<see
    /// cref="ChartYBottomDb"/> which (despite the name) is now the Gain (dB) view's window only --
    /// null on a type saved before the two views had separate ranges, in which case the client
    /// falls back to its own default rather than reusing the Gain pair.
    /// </summary>
    double? ChartYTopDbv = null,
    double? ChartYBottomDbv = null,
    /// <summary>Off unless the user opts in -- see FrequencyResponseDisplayPanel.vue's "Autofit when measurement done" checkbox. Null on a type saved before this existed, treated as false.</summary>
    bool? ChartAutofitOnDone = null,
    /// <summary>
    /// Which projection the chart draws -- "Bode", "Nyquist" or "Nichols". Null on a type saved
    /// before the polar views existed, where "Bode" is the behaviour that build had.
    /// </summary>
    string? ChartProjection = null,
    /// <summary>How a Nyquist plot maps magnitude onto radius -- "Linear" or "Db".</summary>
    string? ChartNyquistRadius = null,
    double? ChartNyquistRadiusFloorDb = null,
    /// <summary>
    /// Nichols: whether the gain axis is fitted to the curve. Null on a type saved before the
    /// control existed, treated as fitted -- which is what those builds always did, so an existing
    /// type opens looking untouched.
    ///
    /// <para>There is deliberately no phase pair beside it. That axis carries <i>unwrapped</i>
    /// degrees, so its span is a property of the DUT rather than a preference -- a loop with real
    /// excess phase runs to thousands of degrees -- and the plotted frequency range is the control
    /// that narrows it. See <c>response/projection.ts</c>'s <c>nicholsViewport</c>.</para>
    /// </summary>
    bool? ChartNicholsAutoGain = null,
    /// <summary>Nichols: the gain axis' window in dB when <see cref="ChartNicholsAutoGain"/> is off.</summary>
    double? ChartNicholsTopDb = null,
    double? ChartNicholsBottomDb = null,
    /// <summary>
    /// Pole-zero map: whether the window is fitted to the roots. Null on a type saved before the
    /// control existed, treated as fitted. A fitted window is drawn with equal aspect, because
    /// damping reads as an angle from the origin there; a hand-set one is honoured exactly instead.
    /// </summary>
    bool? ChartPoleZeroAutoWindow = null,
    /// <summary>
    /// Pole-zero map: the window in hertz when <see cref="ChartPoleZeroAutoWindow"/> is off --
    /// σ/2π along x and jω/2π up y, signed, and warped by whichever radius scale is in force.
    /// </summary>
    double? ChartPoleZeroXMinHz = null,
    double? ChartPoleZeroXMaxHz = null,
    double? ChartPoleZeroYMinHz = null,
    double? ChartPoleZeroYMaxHz = null,
    /// <summary>Adds 180 degrees to the measured phase: the summing-junction inversion a loop-gain injection may or may not include, which the analyzer cannot see.</summary>
    bool? ChartInvertLoopSign = null,
    /// <summary>Put back the bulk delay the chirp estimator removed, so the contour is the physical one. No effect on a stepped run, which removes none.</summary>
    bool? ChartRestoreDelay = null,
    /// <summary>Nyquist and Nichols: draw the Poles and zeros panel's model over the measurement. Null on a type saved before the checkbox existed, treated as on -- which is what those builds did.</summary>
    bool? ChartShowFittedModel = null,
    /// <summary>
    /// The Poles and zeros panel's <b>Auto</b> checkbox: the fit order follows the knee search
    /// rather than the two numbers below. Null on a type saved before the orders were stored, which
    /// is treated as on -- automatic is what those builds always did.
    /// </summary>
    bool? ChartFitAutoOrder = null,
    /// <summary>
    /// The denominator order the fit is pinned to when Auto is off -- how many poles the model has.
    ///
    /// <para>Stored with the measurement despite describing an <i>analysis</i> rather than the
    /// screen's layout, which was the reason it deliberately was not until 2026-09-24. The risk that
    /// reasoning named -- an order restored onto a different DUT's curve -- does not arise, because
    /// params_json belongs to one measurement type, i.e. to one DUT and one setup; and the order is
    /// a judgement the user reached by looking at the residual, which is exactly the kind of thing
    /// that should survive closing the app.</para>
    /// </summary>
    int? ChartFitPoles = null,
    /// <summary>The numerator order -- how many zeros -- pinned separately, and never more than <see cref="ChartFitPoles"/>.</summary>
    int? ChartFitZeros = null,
    /// <summary>
    /// Both s-plane views: leave out the roots the fit placed outside the swept band. A display
    /// choice only -- the fit, its residual, the panel's table and H(s) are unchanged. Null on a
    /// type saved before the map existed, treated as <b>on</b> since 2026-10-06: those roots are
    /// the ones the sweep never constrained, and on a wide span they push every real one into the
    /// origin marker.
    /// </summary>
    bool? ChartHideOutOfBandRoots = null,
    /// <summary>
    /// How both s-plane views lay out radius: "Linear" or "LogModulus". Null on a type saved before
    /// the |H(s)| surface existed, treated as linear -- which is what those builds drew, so an
    /// existing type opens looking untouched.
    /// </summary>
    string? ChartSurfaceScale = null,
    /// <summary>
    /// |H(s)| surface: how the same field is laid out -- "Heatmap" (the plane from above, with
    /// contours) or "Relief" (an oblique surface where a pole is a spike). One evaluated field
    /// serves both, so they cannot disagree about a level. Null means the heat map.
    /// </summary>
    string? ChartSurfaceMode = null,
    /// <summary>
    /// |H(s)| surface: dB above the passband reference that the colour ramp reaches. A pole runs to
    /// infinity, so this is where it saturates rather than a level anything attains. An offset from
    /// the passband and not an absolute level, so the window means the same on a 0 dB filter and a
    /// +26 dB amplifier.
    /// </summary>
    double? ChartSurfaceTopDb = null,
    /// <summary>|H(s)| surface: dB below the passband reference that the colour ramp reaches.</summary>
    double? ChartSurfaceBottomDb = null,
    /// <summary>|H(s)| surface: which colour ramp, from the same set the decay surfaces offer.</summary>
    string? ChartSurfacePalette = null,
    /// <summary>
    /// |H(s)| surface: draw the iso-dB contour lines. They are what makes the surface quantitative
    /// rather than decorative, and what keeps it readable after a report desaturates the colours.
    /// </summary>
    bool? ChartSurfaceContours = null,
    /// <summary>
    /// What the ±1 dB and −3 dB corners were measured down from: "BandMedian" or "Peak". Null on a
    /// type saved before the reference was configurable, where the peak is what that build did.
    /// </summary>
    string? BandwidthReference = null,
    /// <summary>
    /// The reference band's edges, in Hz. Null on a type saved before it existed. A run setting
    /// rather than a <c>Chart*</c> one: it changes the numbers in the Measurements table, not how
    /// they are drawn, so a stored result that cannot name its reference band cannot say what its
    /// corners mean.
    /// </summary>
    double? BandwidthReferenceLowHz = null,
    double? BandwidthReferenceHighHz = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Whether this measurement asks for the clock's delay ramp to be taken off it — the
    /// <b>decision</b>, where <see cref="ClockDriftPpm"/> beside it is what a
    /// run was corrected by. Null on a type saved before it existed, which the client reads as
    /// <b>on</b>: the correction can only change a run on a bench that has deliberately measured
    /// its drift, and there the uncorrected measurement is wrong in a way nothing on screen shows.
    ///
    /// <para>Declared here rather than left to the stored document because a round trip through a
    /// record that does not declare a field drops it silently -- the same reason
    /// <c>ChartAnnotations</c> is on every kind's record.</para>
    /// </summary>
    bool? CorrectClockDrift = null,
    /// <summary>
    /// The clock offset this run was corrected by, in ppm — see
    /// <see cref="ImpulseResponseParameters.ClockDriftPpm"/>, which carries the whole of why it is
    /// stored. Null on a type's own params and on a result taken before the correction existed or
    /// on a bench with one clock.
    /// </summary>
    double? ClockDriftPpm = null,
    /// <summary>
    /// The rate this run's generator was driven at, where that was not the rate being captured —
    /// see <see cref="ImpulseResponseParameters.GeneratorSampleRateHz"/>. Null on every bench with
    /// one clock, which is all of them but a split.
    /// </summary>
    double? GeneratorSampleRateHz = null,
    /// <summary>
    /// The run's warning line -- see <see cref="ImpedanceParameters.Warning"/>. The run's warning line as it stood when the result was saved -- a raised start, a record
    /// that broke and was retaken, a standard that reads as the wrong one. Null on a clean run, on
    /// a type's own params and on a result saved before it was recorded.
    ///
    /// <para>Stored because it qualifies the curve: on screen it is a line under the chart that
    /// goes the moment the next run starts, and a saved result that has lost it reads as a clean
    /// measurement. The CSV writes it as its own header line and a report prints it beside the
    /// readings.</para>
    /// </summary>
    string? Warning = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// Set only on a result imported from a simulator's <c>.ac</c> run — the frequency-domain
    /// counterpart of <see cref="FftSpectrumParameters.Simulation"/>. Null means a measured sweep,
    /// which is every row an older build wrote and every row a chirp or stepped run writes.
    ///
    /// <para>Its presence is also what says the result can be re-analysed at a different band or
    /// bandwidth reference, and it is what the server keys on rather than the type's current kind:
    /// a result's own stored settings outlive any later change to the measurement it sits in.</para>
    /// </summary>
    public AcSimulationParameters? AcSimulation { get; init; }
}

/// <summary>
/// Where an imported <c>.ac</c> sweep came from. A sibling of <see cref="SimulationSource"/> rather
/// than a reuse of it: that record's <c>NativeRateHz</c>, <c>SourceStartS</c> and <c>SourceEndS</c>
/// are all seconds, an AC run has none of them, and filling them with zeros would be the same
/// mistake as writing a 0 dBV input range for a simulation that has no analyzer front end. A
/// misnamed field in a stored document is permanent.
///
/// <para>Nothing reads <see cref="Path"/> back. Both simulators can be told to delete the result
/// file as soon as they close, which is exactly why the curve itself is stored.</para>
/// </summary>
public sealed record AcSimulationSource(
    string Path,
    string Title,
    string? Date,
    string Plotname,
    IReadOnlyList<string> Flags,
    /// <summary>The node whose response this is, as the simulator spells it — <c>V(out)</c>.</summary>
    string OutputTrace,
    /// <summary><c>V</c> or <c>A</c>; the unit travels with the trace as it does on the transient side.</summary>
    string OutputUnit,
    /// <summary>
    /// The node the output was divided by, or null when the output was taken as the transfer
    /// function on its own. Null means the levels are dB relative to 1 V, which is the gain only
    /// if the simulator's AC source amplitude was 1 — LTspice's <c>AC 1</c> default.
    /// </summary>
    string? ReferenceTrace,
    string? ReferenceUnit,
    int PointCount,
    double StartFreqHz,
    double EndFreqHz,
    double PointsPerDecade,
    IReadOnlyList<string> Warnings,
    /// <summary>
    /// Which sweep of a <c>.step</c>ped file this result came from, and what the simulator called
    /// it. <c>SweepCount</c> is 1 and the other two are null for an ordinary run, which is also what
    /// a row written before stepped files were read deserialises to — so "one sweep, unlabelled" is
    /// both the default and the truth about those rows.
    /// </summary>
    int SweepCount = 1,
    int? SweepIndex = null,
    string? SweepLabel = null);

/// <summary>
/// The re-appliable half of an imported <c>.ac</c> sweep's settings: the ones that are not already
/// <see cref="FrequencyResponseParameters"/> members.
///
/// <para>Deliberately tiny, because three of the four settings a re-analysis can change already
/// have homes on the parent record — <c>BandwidthReference</c> with its two edges, and
/// <c>RightChannelIsReference</c>, which already means precisely "the right-hand curve is the
/// reference, so Gain = L/R". Adding fields that duplicate those would be two places to read one
/// setting from.</para>
/// </summary>
/// <param name="LevelOffsetDb">
/// Applied to the stored curve at analysis time, never baked into it — for a node the bench sees
/// through a divider or a pad, the same lever the transient import has.
/// </param>
/// <param name="AnalysisLowHz">
/// The band the corners and the reference are searched over. A <b>window, not a slice</b>: the
/// whole sweep is always stored, so narrowing the band and widening it again returns the original
/// corners. Narrowing by trimming the curve would make the narrowing permanent.
/// </param>
public sealed record AcSimulationParameters(
    AcSimulationSource Source,
    double LevelOffsetDb,
    double AnalysisLowHz,
    double AnalysisHighHz,
    /// <summary>
    /// Which way round the current was taken when an <c>.ac</c> run was imported as an
    /// <b>impedance</b> — <c>AsStored</c> or <c>Inverted</c>, never <c>Auto</c>, because this is the
    /// answer rather than the question. Null on a response import, which divides no current, and on
    /// a row written before the direction was recorded.
    ///
    /// <para>Stored because it is what makes the direction re-appliable: negating an impedance
    /// leaves the magnitude alone and moves the phase half a turn, so the stored curve can be
    /// turned back over without the file — but only if it says which way it is facing.</para>
    /// </summary>
    string? CurrentDirection = null);

/// <summary>
/// A stepped-sine response measurement type's <c>params_json</c>: the run settings, then the chart's
/// display state.
///
/// <para>Its own record rather than more optional properties on
/// <see cref="FrequencyResponseParameters"/>, for the reason <see cref="ThdVsAmplitudeParameters"/>
/// is separate from <see cref="ThdVsFrequencyParameters"/> — the two disagree about most of their
/// run settings. A chirp is described by a span and a resolution multiplier; a stepped sweep by a
/// frequency range, a step density and an FFT size, and neither set means anything to the other.
/// What they do share is the <c>Chart*</c> half, which describes how a response is being looked at
/// rather than how it was taken, and which is nullable throughout so a type stored before a field
/// existed simply keeps the app's defaults instead of failing to load.</para>
///
/// <para>Every run setting has to be here. A stored result that cannot say what produced it is the
/// failure mode <c>ChirpStartHz</c> caused on the chirp path: three runs at different settings came
/// back identical and nothing complained.</para>
/// </summary>
public sealed record SteppedResponseParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    double LoadOhms,
    bool GenerateLeft,
    bool GenerateRight,
    int FftSize,
    WindowType Window,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    bool RightChannelIsReference,
    /// <summary>The generator amplitude the run actually used — solved by probing for the output-referred modes, so it is only known after the fact.</summary>
    double? GeneratorAmpDbv = null,
    string? ChartView = null,
    bool? ChartShowLeft = null,
    bool? ChartShowRight = null,
    bool? ChartShowPhase = null,
    bool? ChartShowCoherence = null,
    bool? ChartShowOneDb = null,
    bool? ChartShowThreeDb = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    double? ChartXFromHz = null,
    double? ChartXToHz = null,
    /// <summary>Null on a type saved before the phase axis was independently rangeable — see <see cref="FrequencyResponseParameters.ChartPhaseTopDeg"/>.</summary>
    double? ChartPhaseTopDeg = null,
    double? ChartPhaseBottomDeg = null,
    /// <summary>The delay curve and its axis window — see <see cref="FrequencyResponseParameters.ChartDelayView"/>.</summary>
    string? ChartDelayView = null,
    double? ChartDelayTopUs = null,
    double? ChartDelayBottomUs = null,
    /// <summary>The FR (dBV) view's own y window — see <see cref="FrequencyResponseParameters.ChartYTopDbv"/>.</summary>
    double? ChartYTopDbv = null,
    double? ChartYBottomDbv = null,
    /// <summary>Off unless the user opts in -- see FrequencyResponseDisplayPanel.vue's "Autofit when measurement done" checkbox. Null on a type saved before this existed, treated as false.</summary>
    bool? ChartAutofitOnDone = null,
    /// <summary>
    /// Which projection the chart draws -- "Bode", "Nyquist" or "Nichols". Null on a type saved
    /// before the polar views existed, where "Bode" is the behaviour that build had.
    /// </summary>
    string? ChartProjection = null,
    /// <summary>How a Nyquist plot maps magnitude onto radius -- "Linear" or "Db".</summary>
    string? ChartNyquistRadius = null,
    double? ChartNyquistRadiusFloorDb = null,
    /// <summary>
    /// Nichols: whether the gain axis is fitted to the curve. Null on a type saved before the
    /// control existed, treated as fitted -- which is what those builds always did, so an existing
    /// type opens looking untouched.
    ///
    /// <para>There is deliberately no phase pair beside it. That axis carries <i>unwrapped</i>
    /// degrees, so its span is a property of the DUT rather than a preference -- a loop with real
    /// excess phase runs to thousands of degrees -- and the plotted frequency range is the control
    /// that narrows it. See <c>response/projection.ts</c>'s <c>nicholsViewport</c>.</para>
    /// </summary>
    bool? ChartNicholsAutoGain = null,
    /// <summary>Nichols: the gain axis' window in dB when <see cref="ChartNicholsAutoGain"/> is off.</summary>
    double? ChartNicholsTopDb = null,
    double? ChartNicholsBottomDb = null,
    /// <summary>
    /// Pole-zero map: whether the window is fitted to the roots. Null on a type saved before the
    /// control existed, treated as fitted. A fitted window is drawn with equal aspect, because
    /// damping reads as an angle from the origin there; a hand-set one is honoured exactly instead.
    /// </summary>
    bool? ChartPoleZeroAutoWindow = null,
    /// <summary>
    /// Pole-zero map: the window in hertz when <see cref="ChartPoleZeroAutoWindow"/> is off --
    /// σ/2π along x and jω/2π up y, signed, and warped by whichever radius scale is in force.
    /// </summary>
    double? ChartPoleZeroXMinHz = null,
    double? ChartPoleZeroXMaxHz = null,
    double? ChartPoleZeroYMinHz = null,
    double? ChartPoleZeroYMaxHz = null,
    /// <summary>Adds 180 degrees to the measured phase: the summing-junction inversion a loop-gain injection may or may not include, which the analyzer cannot see.</summary>
    bool? ChartInvertLoopSign = null,
    /// <summary>Put back the bulk delay the chirp estimator removed, so the contour is the physical one. No effect on a stepped run, which removes none.</summary>
    bool? ChartRestoreDelay = null,
    /// <summary>Nyquist and Nichols: draw the Poles and zeros panel's model over the measurement. Null on a type saved before the checkbox existed, treated as on -- which is what those builds did.</summary>
    bool? ChartShowFittedModel = null,
    /// <summary>
    /// The Poles and zeros panel's <b>Auto</b> checkbox: the fit order follows the knee search
    /// rather than the two numbers below. Null on a type saved before the orders were stored, which
    /// is treated as on -- automatic is what those builds always did.
    /// </summary>
    bool? ChartFitAutoOrder = null,
    /// <summary>
    /// The denominator order the fit is pinned to when Auto is off -- how many poles the model has.
    ///
    /// <para>Stored with the measurement despite describing an <i>analysis</i> rather than the
    /// screen's layout, which was the reason it deliberately was not until 2026-09-24. The risk that
    /// reasoning named -- an order restored onto a different DUT's curve -- does not arise, because
    /// params_json belongs to one measurement type, i.e. to one DUT and one setup; and the order is
    /// a judgement the user reached by looking at the residual, which is exactly the kind of thing
    /// that should survive closing the app.</para>
    /// </summary>
    int? ChartFitPoles = null,
    /// <summary>The numerator order -- how many zeros -- pinned separately, and never more than <see cref="ChartFitPoles"/>.</summary>
    int? ChartFitZeros = null,
    /// <summary>
    /// Both s-plane views: leave out the roots the fit placed outside the swept band. A display
    /// choice only -- the fit, its residual, the panel's table and H(s) are unchanged. Null on a
    /// type saved before the map existed, treated as <b>on</b> since 2026-10-06: those roots are
    /// the ones the sweep never constrained, and on a wide span they push every real one into the
    /// origin marker.
    /// </summary>
    bool? ChartHideOutOfBandRoots = null,
    /// <summary>
    /// How both s-plane views lay out radius: "Linear" or "LogModulus". Null on a type saved before
    /// the |H(s)| surface existed, treated as linear -- which is what those builds drew, so an
    /// existing type opens looking untouched.
    /// </summary>
    string? ChartSurfaceScale = null,
    /// <summary>
    /// |H(s)| surface: how the same field is laid out -- "Heatmap" (the plane from above, with
    /// contours) or "Relief" (an oblique surface where a pole is a spike). One evaluated field
    /// serves both, so they cannot disagree about a level. Null means the heat map.
    /// </summary>
    string? ChartSurfaceMode = null,
    /// <summary>
    /// |H(s)| surface: dB above the passband reference that the colour ramp reaches. A pole runs to
    /// infinity, so this is where it saturates rather than a level anything attains. An offset from
    /// the passband and not an absolute level, so the window means the same on a 0 dB filter and a
    /// +26 dB amplifier.
    /// </summary>
    double? ChartSurfaceTopDb = null,
    /// <summary>|H(s)| surface: dB below the passband reference that the colour ramp reaches.</summary>
    double? ChartSurfaceBottomDb = null,
    /// <summary>|H(s)| surface: which colour ramp, from the same set the decay surfaces offer.</summary>
    string? ChartSurfacePalette = null,
    /// <summary>
    /// |H(s)| surface: draw the iso-dB contour lines. They are what makes the surface quantitative
    /// rather than decorative, and what keeps it readable after a report desaturates the colours.
    /// </summary>
    bool? ChartSurfaceContours = null,
    /// <summary>
    /// What the ±1 dB and −3 dB corners were measured down from: "BandMedian" or "Peak". Null on a
    /// type saved before the reference was configurable, where the peak is what that build did.
    /// </summary>
    string? BandwidthReference = null,
    /// <summary>
    /// The reference band's edges, in Hz. Null on a type saved before it existed. A run setting
    /// rather than a <c>Chart*</c> one: it changes the numbers in the Measurements table, not how
    /// they are drawn, so a stored result that cannot name its reference band cannot say what its
    /// corners mean.
    /// </summary>
    double? BandwidthReferenceLowHz = null,
    double? BandwidthReferenceHighHz = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>
    /// The sample rate the run actually used. Under adaptive resolution that is not
    /// <see cref="SampleRateHz"/>, which is the panel's fixed-mode setting and is ignored, so a
    /// result read back by that field alone quoted a rate the run never played at. Null on a type's
    /// own params_json and on results saved before 2026-12-05.
    /// </summary>
    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>
    /// The smallest and the largest FFT the run's points were analysed at: equal in fixed mode, a
    /// range under adaptive resolution, where <see cref="FftSize"/> is again the fixed-mode setting.
    /// The CSV's <c>fft_size</c> line reads "adaptive min-max" from these. Null as above.
    /// </summary>
    public int? FftSizeMin { get; init; }

    /// <inheritdoc cref="FftSizeMin"/>
    public int? FftSizeMax { get; init; }

    /// <summary>
    /// The run's warning line as it stood when the result was saved -- see
    /// <see cref="ImpedanceParameters.Warning"/>: the flagged points, a level probe that settled
    /// short, a generator that clipped. Null on a clean run, on a type's own params and on a result
    /// saved before 2026-12-05.
    /// </summary>
    public string? Warning { get; init; }

    /// <summary>
    /// The widest input range any point of the run was read at, in dBV -- the range ratchets
    /// upward within a run and never back, so this is also where it ended. The result row's own
    /// input-range column was the session's at <i>save</i> time, which is whatever the live view
    /// had ranged to since. Null as above.
    /// </summary>
    public double? InputRangeDbv { get; init; }
}

/// <summary>The <c>impulse_result.kind</c> values — mirrors the subset of FrequencyResponseTraceKind an impulse response has.</summary>
public static class ImpulseTraceKind
{
    public const string Left = "left";
    public const string Gain = "gain";
}

/// <summary>
/// One impulse response on the way into the database.
/// </summary>
/// <param name="Ir">
/// The gated impulse response at full resolution, truncated around its peak. Not decimated, unlike
/// every curve stored beside it: a decimated impulse response cannot be re-gated, re-transformed or
/// analysed for decay, and those are the only reasons to keep it at all.
/// </param>
/// <param name="PeakIndex">Where the linear impulse sits inside <paramref name="Ir"/> — the array keeps samples on both sides of it.</param>
public sealed record ImpulseTraceInput(
    string Kind,
    double SampleRateHz,
    int PeakIndex,
    double PeakVolts,
    double GatePreMs,
    double GatePostMs,
    string GateWindow,
    double ResolutionLimitHz,
    string ReferenceMode,
    string? ReferenceName,
    double? LatencySamples,
    float[] Ir);

/// <summary>One harmonic order's distortion curve on the way into the database.</summary>
public sealed record HarmonicCurveInput(
    int Order,
    double UpperValidHz,
    float[] FundamentalHz,
    float[] LevelDbc);

/// <summary>
/// One save of an impulse-response measurement: a result row, its single capture, the gated
/// magnitude/phase curves (which go into <c>response_trace</c>, because they are the same curves a
/// frequency response produces), the impulse responses, and the harmonic curves.
/// </summary>
public sealed record ImpulseSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    int Channels,
    double? InRangeDbv,
    double? OutRangeDbv,
    IReadOnlyList<ResponseTraceInput> Traces,
    IReadOnlyList<ImpulseTraceInput> Impulses,
    IReadOnlyList<HarmonicCurveInput> Harmonics);

/// <summary>One impulse response read back out of the database.</summary>
public sealed record StoredImpulseTrace(
    string Kind,
    double SampleRateHz,
    int PeakIndex,
    double PeakVolts,
    double GatePreMs,
    double GatePostMs,
    string GateWindow,
    double ResolutionLimitHz,
    string ReferenceMode,
    string? ReferenceName,
    double? LatencySamples,
    float[] Ir);

/// <summary>One harmonic curve read back out of the database.</summary>
public sealed record StoredHarmonicCurve(
    int Order,
    double UpperValidHz,
    float[] FundamentalHz,
    float[] LevelDbc);

/// <summary>
/// The impulse-response-specific half of a stored result. The magnitude and phase curves are not
/// here — they are <c>response_trace</c> rows and come back from
/// <see cref="MeasurementRepository.GetResponseTracesAsync"/>, the same as a frequency response's.
/// </summary>
public sealed record StoredImpulseResult(
    IReadOnlyList<StoredImpulseTrace> Impulses,
    IReadOnlyList<StoredHarmonicCurve> Harmonics);

/// <summary>
/// A stored loopback calibration: the analyzer's own impulse response, with the peak sitting
/// <see cref="PeakOffset"/> samples into <see cref="Ir"/>.
/// </summary>
public sealed record StoredLoopbackReference(
    long Id,
    string Name,
    DateTimeOffset TakenUtc,
    double SampleRateHz,
    int SourceFftSize,
    double ChirpStartHz,
    double ChirpEndHz,
    double RemovedDelaySamples,
    int PeakOffset,
    float[] Ir,
    string? DeviceSerial,
    bool IsSimulated);

/// <summary>
/// An impulse-response measurement type's <c>params_json</c>: the run settings, then the chart's
/// display state.
///
/// <para>Every run setting has to appear here, and that is not a formality — a stored result whose
/// params cannot say what produced it is not a measurement, it is a picture. The same field-by-field
/// discipline as the wire record, and for the same reason: a setting added to the request and
/// forgotten here comes back as a default and the result claims settings the user did not use.</para>
/// </summary>
public sealed record ImpulseResponseParameters(
    double FrequencySpanHz,
    int ResolutionMultiplier,
    string LevelMode,
    double LevelValue,
    string LevelUnit,
    int SmoothingDenominator,
    int AverageCount,
    string ReferenceMode,
    long? ReferenceCalibrationId,
    double GatePreMs,
    double GatePostMs,
    string GateWindow,
    bool ExtractHarmonics,
    int MaxHarmonicOrder,
    /// <summary>What the level probe settled the generator at. Read-only history — a run does not take it as an input.</summary>
    double? GeneratorAmpDbv = null,
    double ChirpStartHz = 2.0,
    double LoadOhms = 8.0,
    /// <summary>
    /// What the run played: null or "Chirp" for the sweep, else one of the periodic-noise kinds
    /// (<c>PinkNoise</c>, <c>WhiteNoise</c>, <c>SpeechMale2011</c>, <c>SpeechFemale2011</c>,
    /// <c>SpeechMale2020</c>). Null on a type saved before the stimulus was a choice, which is the
    /// sweep -- the only thing those builds could play. A string rather than the enum for the reason
    /// <c>ImpedanceParameters.Stimulus</c> is one: <c>Tonebench.Data</c> cannot see the App layer's
    /// types, and a number stored here would be a number nobody reading the JSON could decode.
    /// </summary>
    string? Stimulus = null,
    /// <summary>Where a pink or speech sequence stops rising towards DC, in Hz. Null for a sweep, and for a run saved before this existed.</summary>
    double? NoiseCutoffHz = null,
    string? ChartView = null,
    bool? ChartNormalisedImpulse = null,
    bool? ChartShowPhase = null,
    bool? ChartShowCoherence = null,
    bool? ChartThickLines = null,
    bool? ChartShowDataPoints = null,
    /// <summary>The impulse view's own level window. The other two views keep theirs separately —
    /// they read different quantities (dB re peak, gain, dBc), so one shared window lands on the
    /// previous view's range every time the selector moves.</summary>
    double? ChartYTopDb = null,
    double? ChartYBottomDb = null,
    double? ChartResponseYTopDb = null,
    double? ChartResponseYBottomDb = null,
    double? ChartHarmonicsYTopDb = null,
    double? ChartHarmonicsYBottomDb = null,
    /// <summary>
    /// Which harmonic orders the Harmonics view draws — the display rail's H2..H5 checkboxes,
    /// added 2026-10-28. Null is every order, which is what every build before them drew and so
    /// what a type stored earlier means; an <b>empty list</b> is the opposite and a real answer,
    /// every curve switched off. Orders this build does not know are ignored on the way in rather
    /// than blanking the chart (see the client's <c>parseHarmonicOrders</c>).
    /// </summary>
    int[]? ChartHarmonicOrders = null,
    double? ChartPhaseTopDeg = null,
    double? ChartPhaseBottomDeg = null,
    /// <summary>The Response view's delay curve and its axis window — see <see cref="FrequencyResponseParameters.ChartDelayView"/>.</summary>
    string? ChartDelayView = null,
    double? ChartDelayTopUs = null,
    double? ChartDelayBottomUs = null,
    double? ChartTimeFromMs = null,
    double? ChartTimeToMs = null,
    double? ChartFreqFromHz = null,
    double? ChartFreqToHz = null,
    /// <summary>
    /// The two decay views' own top of band, where every other view on this screen shares
    /// <see cref="ChartFreqToHz"/>. Null is a measurement that has never had one set, and the client
    /// then derives it from <see cref="FrequencySpanHz"/> — see the client's
    /// <c>DECAY_BAND_EDGE_FRACTION</c>, which explains why the last stretch below Nyquist is left
    /// off a decay surface and nothing else.
    /// </summary>
    double? ChartDecayFreqToHz = null,
    /// <summary>How the two decay surfaces are drawn — stacked curves or a sonogram — and in what colours.</summary>
    string? ChartDecayMode = null,
    string? ChartDecayPalette = null,
    bool? ChartDecayColoredCurves = null,
    /// <summary>
    /// Whether the waterfall fills the surface between its curves — which also makes them one
    /// colour, so <see cref="ChartDecayColoredCurves"/> says nothing while this is set. Null is
    /// what every build before 2026-10-25 drew, there being no control for it.
    /// </summary>
    bool? ChartDecayFilled = null,
    /// <summary>
    /// Rule the 3D surface along every cell edge — that chart's counterpart to
    /// <see cref="ChartDecayFilled"/> and <c>ChartDecayColoredCurves</c>, which are the flat one's.
    /// Null on anything stored before 2026-10-30, which reads as off.
    /// </summary>
    /// <remarks>
    /// Read on the way in and no longer written, the way <c>ChartCsdBlockShiftSamples</c> is: it
    /// became the two below on 2026-11-01, and a measurement that carries it opens with both of
    /// them set to what it says. Asked for because the two directions draw different pictures —
    /// along frequency is one curve per slice, along time one rake per column — and ruling both at
    /// once on a cumulative spectral decay's twenty-odd thousand cells is a wash.
    /// </remarks>
    bool? ChartDecayMeshLines = null,
    /// <summary>
    /// Rule the 3D surface along the frequency axis, and along the time or period axis. Each names
    /// a quantity rather than one of the chart engine's axes, because the by-period waterfall
    /// swaps which floor axis is which. Null on anything stored before 2026-11-01, where
    /// <see cref="ChartDecayMeshLines"/> answers for both.
    /// </summary>
    bool? ChartDecayMeshFrequency = null,
    bool? ChartDecayMeshTime = null,
    /// <summary>
    /// The oblique projection: how far the stack leans, in degrees from straight down and positive
    /// to the left, and how much of the chart's height the depth axis takes. Both were constants
    /// until 2026-10-25; null is this build's default rather than those, which were a fraction of
    /// the <i>width</i> against a fraction of the height and so leaned further on a wider window.
    /// </summary>
    double? ChartDecayRotationDeg = null,
    double? ChartDecayDepthPercent = null,
    /// <summary>
    /// The 3D surface's own view, which the Canvas 2D chart has no counterpart for: where the
    /// surface sits across and up the plot, and how large it is drawn as a percentage of the
    /// framing the plot's shape gives it.
    /// </summary>
    /// <remarks>
    /// Added 2026-10-26 with the controls themselves. Stored because the point of them is keeping
    /// a view that took some turning — a drag already moves the camera and is forgotten the moment
    /// the chart is rebuilt. Null throughout on anything stored before them, and on a measurement
    /// nobody has opened that section on.
    /// <para>Two more sat here until 2026-10-30, the angles the light was turned to. The engine
    /// that replaced the GigaSoft one has no light to position — only a per-quad brightness from
    /// the angle a face is seen at — so they were dropped rather than kept as fields nothing could
    /// read. A measurement saved before that still carries them in its params_json, where they are
    /// ignored; they are not migrated and nothing is lost by it, a light being a property of the
    /// view rather than of the measurement.</para>
    /// </remarks>
    double? ChartDecayMoveX = null,
    double? ChartDecayMoveY = null,
    double? ChartDecayMagnification = null,
    /// <summary>
    /// How long each edge of the surface's box is drawn, in the engine's own grid-aspect units —
    /// across, height and depth. Asked for 2026-10-26: the three axes have no common unit, so
    /// there is no proportion to be right and the shape is a reading preference. Null is the fixed
    /// box everything before them was drawn at.
    /// </summary>
    /// <summary>
    /// How tall the surface's box is drawn against its own floor, as the vendor demo's
    /// <c>Explode Z Axis</c> does it — one number where this app had three axis lengths until
    /// 2026-10-29. The three are kept so that a measurement stored before that still opens on the
    /// box it was saved with; nothing writes them any more.
    /// </summary>
    double? ChartDecayExplodeZ = null,
    double? ChartDecayAxisLengthX = null,
    double? ChartDecayAxisLengthY = null,
    double? ChartDecayAxisLengthZ = null,
    double? ChartDecayRangeDb = null,
    /// <summary>The cumulative spectral decay's analysis. Not run settings: they are questions put to
    /// a record already captured, and changing one redraws rather than re-measures. Stored all the
    /// same, because a surface is unreadable without knowing which analysis produced it.</summary>
    int? ChartCsdFftLength = null,
    /// <summary>
    /// How far past the impulse the decay surface reaches, in milliseconds, and how many slices it
    /// is cut into — the pair the panel offers since 2026-10-24.
    ///
    /// <para>The two below are what they replaced: a block shift in <b>samples</b> and a block
    /// count. A shift in samples is a different measurement at every rate, which is the trap every
    /// CSD setting carries, so a stored type keeps the span instead and the shift is derived from
    /// it at the rate the measurement runs at. Both are read on the way in — a type stored before
    /// this converts its shift at its own sample rate — and only the new pair is written.</para>
    /// </summary>
    double? ChartCsdSpanMs = null,
    int? ChartCsdSlices = null,
    /// <summary>
    /// How far ahead of the impulse the decay surface starts, in ms. Null, or zero, starts it at the
    /// impulse — which is what every build before 2026-10-25 did, there being no control for it.
    /// </summary>
    double? ChartCsdStartBeforePeakMs = null,
    int? ChartCsdBlockShiftSamples = null,
    int? ChartCsdBlockCount = null,
    string? ChartCsdWindowMode = null,
    double? ChartCsdRiseTimeMs = null,
    /// <summary>The burst decay's analysis, on the same footing.</summary>
    int? ChartBurstMaxPeriods = null,
    int? ChartBurstPointsPerPeriod = null,
    string? ChartBurstResolution = null,
    /// <summary>
    /// The settle time the run discarded after each stimulus change, in ms -- the Configuration
    /// dialog's "Capture delay", applied server-side (see DeviceSessionService.CaptureDelayMs). A
    /// run record, not a type setting: null on a type's own params_json and on results saved
    /// before it was recorded, and the value the session actually used on a saved result.
    /// </summary>
    double? CaptureDelayMs = null,
    /// <summary>
    /// The external input gain the app was configured with when the result was saved, in dB per
    /// input (see ExternalGainSetting; a 10:1 divider is −20). Every stored level is already the
    /// DUT's, with this undone; the value is kept so a result can say what was in the path. The
    /// setting at save time, not stamped per sample -- null on a type's own params_json and on
    /// results saved before it was recorded.
    /// </summary>
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    /// <summary>
    /// The programmable load in force when the result was saved: a <c>ProgrammableLoadKind</c>
    /// name ("Qa451", "Simulated"), and what it was presenting in ohms with 0 meaning open. A
    /// string because that enum lives in Tonebench.App, which this assembly does not reference.
    /// Both null for a bench with no load; the ohms alone are null when the relays had not been
    /// read back, which is a real state and not a gap. Provenance only -- applying a measurement
    /// type must never push this back to a relay. Not the sweeps' own <c>LoadOhms</c>, which is
    /// the figure typed for power arithmetic and can legitimately disagree with it.
    /// </summary>
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    /// <summary>
    /// What each level mode's own value and unit were last set to — see <see cref="PerModeLevels"/>.
    /// Null on a result and on a type stored before it existed.
    /// </summary>
    PerModeLevels? LevelByMode = null,
    /// <summary>
    /// This result's own annotations, frozen as they were when it was saved — see
    /// <see cref="FftSpectrumParameters.ChartAnnotations"/>, which carries the whole of why a row
    /// is an opaque <c>JsonElement</c> and why there is no record type for one.
    /// </summary>
    /// <remarks>
    /// <para>Declared on every kind's record rather than spliced into the stored document after
    /// the fact, so that any path which deserialises one of these and writes it back carries the
    /// notes with it. A round trip through a record that does not declare a field drops it
    /// silently, which is how a re-analysis would have thrown away the notes on the result it was
    /// derived from.</para>
    ///
    /// <para>Null on a measurement <i>type</i>'s own params, where the working set is written
    /// under the same key by the client (<c>buildTypeParamsJson</c>) and never through here.</para>
    /// </remarks>
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>
    /// Whether this measurement asks for the clock's delay ramp to be taken off it — the
    /// <b>decision</b>, where <see cref="ClockDriftPpm"/> beside it is what a
    /// run was corrected by. Null on a type saved before it existed, which the client reads as
    /// <b>on</b>: the correction can only change a run on a bench that has deliberately measured
    /// its drift, and there the uncorrected measurement is wrong in a way nothing on screen shows.
    ///
    /// <para>Declared here rather than left to the stored document because a round trip through a
    /// record that does not declare a field drops it silently -- the same reason
    /// <c>ChartAnnotations</c> is on every kind's record.</para>
    /// </summary>
    bool? CorrectClockDrift = null,
    /// <summary>
    /// The clock offset this run was corrected by, in ppm, or null for a run taken before the
    /// correction existed or on a bench with one clock. Recorded because a corrected measurement
    /// that cannot say which figure corrected it cannot be checked afterwards -- the same reason
    /// <c>ChartStartHz</c> is stored, and the reason the mapping test refused this field until it
    /// was.
    /// </summary>
    double? ClockDriftPpm = null,
    /// <summary>
    /// The rate this run's <i>generator</i> was driven at, where that was not the rate being
    /// captured, and null otherwise — which is every bench with one clock.
    ///
    /// <para>Provenance, like <see cref="CaptureDelayMs"/> and the external gains: it is read off
    /// the bench at save time and never pushed back, because it describes the devices that were in
    /// the path rather than anything the measurement asked for. It is worth keeping for the reason
    /// <see cref="ClockDriftPpm"/> is — a curve measured with a 48 kHz generator against a 192 kHz
    /// capture stops where the generator's own Nyquist does, and a stored result that cannot say so
    /// looks like a DUT that rolls off.</para>
    /// </summary>
    double? GeneratorSampleRateHz = null,
    /// <summary>
    /// The run's warning line as it stood when the result was saved -- see
    /// <see cref="ImpedanceParameters.Warning"/>.
    /// </summary>
    string? Warning = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null);

/// <summary>
/// The values <c>measurement_result.source</c> takes. Null in the database means a measured run --
/// see migration 014 -- so there is deliberately no constant for that.
/// </summary>
public static class MeasurementSource
{
    public const string Simulation = "simulation";
}

/// <summary>Time-domain samples read back out of <c>capture.pcm</c>, with the rate they are on.</summary>
public sealed record StoredPcm(double[][] Channels, double SampleRateHz);

/// <summary>
/// One imported simulation on its way into the database. <see cref="Samples"/> is the durable part
/// -- the simulator's own waveform on a uniform grid, with no level offset and no start-time slice
/// applied, so both stay changeable -- and <see cref="Spectra"/> and <see cref="Metrics"/> are the
/// rendered view of it at the parameters <see cref="ParamsJson"/> records.
/// </summary>
/// <param name="AnalysisRateHz">
/// The rate the spectrum was analysed at, derived from the run's duration and the FFT size. Stored
/// on <c>capture.fs</c>, and not the same thing as <see cref="PcmSampleRateHz"/>.
/// </param>
/// <param name="PcmSampleRateHz">The simulator's own grid, stored on <c>capture.pcm_fs</c>.</param>
/// <summary>
/// One captured oscilloscope waveform on its way into the database.
///
/// <para>The samples go into <c>capture.pcm</c> with their own <c>pcm_fs</c> — the columns that
/// have been in the schema since migration 001 and until now carried nothing but imported
/// simulations. Reusing them is what makes a stored waveform cost no migration, no new child table
/// of <c>capture</c>, and therefore no <c>CaptureCascade</c> entry and no orphan-repair migration
/// of the kind 005, 007 and 010 exist to be.</para>
///
/// <para>Unlike <see cref="SimulationSaveRequest"/> this is a <b>measured</b> capture, so it
/// carries the analyzer's identity and its input range, and the mean is <i>not</i> removed on the
/// way in: DC is one of the readings a scope exists to give.</para>
/// </summary>
/// <param name="SampleRateHz">The rate the samples are on; stored as both <c>fs</c> and <c>pcm_fs</c>, which here are the same thing.</param>
/// <param name="Samples">One array per channel, already in DUT volts and already quantised to f32.</param>
/// <param name="InputRangeDbv">The range the samples were captured at, or null where the device has none.</param>
/// <param name="GenJson">The stimulus that was playing, as the other save paths store it.</param>
/// <param name="Source">
/// <c>measurement_result.source</c>: null for a capture, <see cref="MeasurementSource.Simulation"/>
/// for a waveform imported from a <c>.raw</c> file — which is what puts the "sim" badge on it in
/// the history list.
/// </param>
public sealed record WaveformSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    double SampleRateHz,
    IReadOnlyList<double[]> Samples,
    double? InputRangeDbv = null,
    double? OutputRangeDbv = null,
    string? GenJson = null,
    string? DeviceName = null,
    string? Serial = null,
    string? FwVer = null,
    bool IsSimulated = false,
    string? Source = null);

public sealed record SimulationSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    double AnalysisRateHz,
    int FftSize,
    double PcmSampleRateHz,
    IReadOnlyList<double[]> Samples,
    IReadOnlyList<StoredSpectrumInput> Spectra,
    IReadOnlyList<MeasurementMetric> Metrics);

/// <summary>
/// Configured or as-run parameters for the 'PotTracking' kind: one tone on both outputs, both
/// inputs read at its bin while a stereo pot is turned by hand. The as-run block (the init-only
/// properties) is what a stored result needs to be read again: the reference its attenuations are
/// measured from and the floor margin that decided which records count.
/// </summary>
/// <param name="ReferenceMode">"AtStart", "Stored" or "None" -- see the App's PotTrackingReferenceMode.</param>
/// <param name="StoredReferenceLeftGainDb">The stored reference's left gain re the generator, dB; null when none has been captured.</param>
/// <param name="ToleranceDb">The ±dB a run is judged against. A judgement, not a measurement setting: kept so a report can say what it was judged against.</param>
/// <param name="ToleranceDownToDb">How far down the tolerance applies, dB (negative).</param>
public sealed record PotTrackingParameters(
    double FrequencyHz,
    double LevelValue,
    string LevelUnit,
    int FftSize,
    double SampleRateHz,
    string ReferenceMode,
    double? StoredReferenceLeftGainDb,
    double? StoredReferenceRightGainDb,
    double FloorMarginDb,
    double BinWidthDb,
    double ToleranceDb,
    double ToleranceDownToDb,
    double? CaptureDelayMs = null,
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>
    /// Whether the generator's levels meant the voltage between OUT+ and OUT− (balanced) rather than
    /// on OUT+ alone, as the run was taken. Provenance only, like <c>ProgrammableLoadOhms</c>:
    /// <c>ApplyAsync</c> never pushes it back, the connection being a fact about the cabling rather
    /// than a setting of the measurement. Null on a result saved before it was recorded, and on an
    /// analyzer that has no − outputs.
    /// </summary>
    bool? OutputBalanced = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>The tone as played, snapped onto a bin.</summary>
    public double? EffectiveFrequencyHz { get; init; }

    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>The generator level in dBV the run played.</summary>
    public double? GeneratorAmpDbv { get; init; }

    /// <summary>What each channel read at 0 dB, dBV: the levels every attenuation in the result is measured from.</summary>
    public double? ReferenceLeftDbv { get; init; }

    public double? ReferenceRightDbv { get; init; }

    /// <summary>The same reference as each channel's gain re the generator, dB.</summary>
    public double? ReferenceLeftGainDb { get; init; }

    public double? ReferenceRightGainDb { get; init; }

    /// <summary>The input range the run was held at, dBV.</summary>
    public double? InputRangeDbv { get; init; }

    /// <summary>Records thrown away for a stream break or a range step.</summary>
    public int? DiscardedRecords { get; init; }

    public string? Warning { get; init; }
}

/// <summary>One record of a potentiometer-tracking run as stored: when, and both inputs' level and floor at the tone's bin, dBV.</summary>
public sealed record PotTrackingSampleRow(double ElapsedSeconds, double LeftDbv, double RightDbv, double LeftFloorDbv, double RightFloorDbv);

/// <summary>
/// A potentiometer-tracking run to store. The records go in as <c>capture_preview</c> rows on the
/// result's one capture -- one per channel for the levels and one for the floors, x the elapsed
/// seconds -- so the kind needs no table of its own and nothing new in <c>CaptureCascade</c>.
/// </summary>
public sealed record PotTrackingSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    double? InRangeDbv,
    double? OutRangeDbv,
    IReadOnlyList<PotTrackingSampleRow> Samples);

/// <summary>The <c>capture_preview.kind</c> values a potentiometer-tracking result writes.</summary>
public static class PotTrackingPreviewKind
{
    /// <summary>The level at the tone's bin, dBV, against elapsed seconds.</summary>
    public const string Level = "pot_level";

    /// <summary>The floor that level had to clear, dBV, against the same seconds.</summary>
    public const string Floor = "pot_floor";
}

/// <summary>
/// Configured or as-run parameters for the 'Monitor' kind: one tone (or none) held for minutes or
/// hours and a reading every interval. The as-run block (the init-only properties) is what a stored
/// result says about how it was taken.
/// </summary>
/// <param name="Stimulus">"Tone" or "Off" -- see the App's MonitorStimulus.</param>
/// <param name="DurationS">How long the run was set to last, s; 0 is until stopped.</param>
public sealed record MonitorParameters(
    string Stimulus,
    double FrequencyHz,
    double LevelValue,
    string LevelUnit,
    bool GenerateLeft,
    bool GenerateRight,
    double IntervalS,
    double DurationS,
    int FftSize,
    double SampleRateHz,
    int AverageCount,
    double? CaptureDelayMs = null,
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>Provenance only, as on <see cref="PotTrackingParameters.OutputBalanced"/>.</summary>
    bool? OutputBalanced = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>The tone as played, snapped onto a bin; null when the generator was off.</summary>
    public double? EffectiveFrequencyHz { get; init; }

    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>The generator level in dBV the run played.</summary>
    public double? GeneratorAmpDbv { get; init; }

    /// <summary>The input range the run was held at, dBV -- the first; a step is on the reading it was taken on.</summary>
    public double? InputRangeDbv { get; init; }

    /// <summary>How long the run went on for, s: the last reading's time.</summary>
    public double? ElapsedS { get; init; }

    /// <summary>Times the input range stepped up mid-run.</summary>
    public int? RangeSteps { get; init; }

    /// <summary>Readings retaken for a stream break or a range step.</summary>
    public int? DiscardedReadings { get; init; }

    public string? Warning { get; init; }
}

/// <summary>
/// One input's figures at one monitor reading -- the FFT screen's own meters. With a tone: its
/// level, frequency and the distortion and noise figures against it; with the generator off, the
/// band RMS as the level and the noise density, the rest null. <b>Absent is null, never NaN</b>.
/// </summary>
public sealed record MonitorChannelReading(
    double? LevelDbv,
    double? FrequencyHz,
    double? ThdPercent,
    double? ThdNPercent,
    double? SnrDb,
    double? H2Dbc,
    double? H3Dbc,
    double? NoiseDbvPerRootHz);

/// <summary>
/// One reading of a monitor run: when, both inputs (null where the input was not read), the input
/// range it was taken on, and whether a stream break or a range step survived its one retake.
/// </summary>
public sealed record MonitorPoint(
    double ElapsedS,
    MonitorChannelReading? Left,
    MonitorChannelReading? Right,
    double InputRangeDbv,
    bool Suspect);

/// <summary>A monitor run to store: its readings go in as <c>capture_preview</c> rows on the result's one capture.</summary>
public sealed record MonitorSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    double? InRangeDbv,
    double? OutRangeDbv,
    IReadOnlyList<MonitorPoint> Points);

/// <summary>
/// The <c>capture_preview.kind</c> values a monitor result writes: one row per figure per input,
/// x the elapsed seconds, NaN where a reading has no such figure -- plus the input range and the
/// suspect flag on channel 0. An input not read writes no rows at all.
/// </summary>
public static class MonitorPreviewKind
{
    public const string Level = "mon_level";
    public const string Frequency = "mon_freq";
    public const string Thd = "mon_thd";
    public const string ThdN = "mon_thdn";
    public const string Snr = "mon_snr";
    public const string H2 = "mon_h2";
    public const string H3 = "mon_h3";
    public const string Noise = "mon_noise";

    /// <summary>The input range each reading was taken on, dBV. Channel 0.</summary>
    public const string Range = "mon_range";

    /// <summary>1 where the reading is suspect, 0 otherwise. Channel 0.</summary>
    public const string Suspect = "mon_suspect";

    /// <summary>The per-input figures, in the order a reading lists them.</summary>
    public static readonly IReadOnlyList<string> Figures = [Level, Frequency, Thd, ThdN, Snr, H2, H3, Noise];

    /// <summary>The figure a kind names, out of one input's reading.</summary>
    public static double? Of(MonitorChannelReading reading, string kind) => kind switch
    {
        Level => reading.LevelDbv,
        Frequency => reading.FrequencyHz,
        Thd => reading.ThdPercent,
        ThdN => reading.ThdNPercent,
        Snr => reading.SnrDb,
        H2 => reading.H2Dbc,
        H3 => reading.H3Dbc,
        Noise => reading.NoiseDbvPerRootHz,
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, "Not a monitor figure."),
    };

    /// <summary>One input's reading out of its figures, in <see cref="Figures"/>' order.</summary>
    public static MonitorChannelReading From(IReadOnlyList<double?> figures) =>
        new(figures[0], figures[1], figures[2], figures[3], figures[4], figures[5], figures[6], figures[7]);
}

/// <summary>
/// Configured or as-run parameters for the 'InputNoise' kind: a stepped gain pass, a pause to short
/// the DUT's input, and an averaged noise capture with the generator off, divided point by point.
/// The as-run block (the init-only properties) is what a stored result says about how it was taken;
/// its readings are here rather than in metric rows because they are integrals of a full-resolution
/// spectrum that is not stored.
/// </summary>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt": the gain pass is driven at the generator.</param>
/// <param name="NominalInputMv">The input level the signal-to-noise ratio is quoted against, mV -- the phono convention's 5 mV for moving magnet, 0.5 mV for moving coil.</param>
/// <param name="MeasureAnalyzerFloor">Whether the run pauses a second time to capture the analyzer's own floor at the held range.</param>
public sealed record InputNoiseParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    double LevelValue,
    string LevelUnit,
    bool MeasureLeft,
    bool MeasureRight,
    int FftSize,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    int NoiseFftSize,
    int NoiseAverageCount,
    double BandLowHz,
    double BandHighHz,
    bool ExcludeMains,
    double NominalInputMv,
    bool MeasureAnalyzerFloor,
    double? CaptureDelayMs = null,
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>Provenance only, as on <see cref="PotTrackingParameters.OutputBalanced"/>.</summary>
    bool? OutputBalanced = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>The generator level in dBV the gain pass played.</summary>
    public double? GeneratorAmpDbv { get; init; }

    /// <summary>The input range the noise capture was held at, dBV.</summary>
    public double? NoiseInputRangeDbv { get; init; }

    /// <summary>The mains frequency the hum lines were excluded at, Hz; null where they were not.</summary>
    public double? MainsFrequencyHz { get; init; }

    /// <summary>Whether the analyzer's floor was captured, so the near-floor counts mean something.</summary>
    public bool? FloorMeasured { get; init; }

    public InputNoiseReadings? LeftReadings { get; init; }

    public InputNoiseReadings? RightReadings { get; init; }

    public string? Warning { get; init; }
}

/// <summary>
/// One input's integrated figures. The band is the run's (20 Hz–20 kHz by default); "A" is the same
/// integral A-weighted. <b>Absent is null, never NaN</b>: an input-referred figure needs the gain at
/// every bin it integrates, a noise resistance a density at 1 kHz.
/// </summary>
/// <param name="EinDbv">Input-referred noise, the output's divided by the gain bin by bin.</param>
/// <param name="ReferredThrough1kDbv">The output noise divided by the 1 kHz gain alone -- how a phono stage's noise is quoted.</param>
/// <param name="SnrDb">The nominal input over <paramref name="ReferredThrough1kDbv"/>.</param>
/// <param name="ColumnsNearFloor">How many density columns lie within 6 dB of the analyzer's own floor; null where the floor was not captured.</param>
public sealed record InputNoiseReadings(
    double? GainAt1kDb,
    double? OutputNoiseDbv,
    double? OutputNoiseADbv,
    double? EinDbv,
    double? EinADbv,
    double? EinDensityAt1kDbv,
    double? ReferredThrough1kDbv,
    double? ReferredThrough1kADbv,
    double? SnrDb,
    double? SnrADb,
    double? NoiseResistanceOhms,
    int? ColumnsNearFloor);

/// <summary>
/// One input's curves: the gain at each stepped point (null where its tone was missing) and the
/// densities on the shared columns, dBV/√Hz (null where absent; the floor list is empty when it was
/// not captured). <see cref="Readings"/> is null on a stored read -- the endpoint fills it from the
/// parameters.
/// </summary>
public sealed record InputNoiseChannel(
    IReadOnlyList<double> GainFreqHz,
    IReadOnlyList<double?> GainDb,
    IReadOnlyList<double?> OutputDbv,
    IReadOnlyList<double?> InputDbv,
    IReadOnlyList<double?> FloorDbv,
    InputNoiseReadings? Readings);

/// <summary>Both inputs' curves against one column grid; an input not measured is null.</summary>
public sealed record InputNoiseCurves(IReadOnlyList<double> ColumnHz, InputNoiseChannel? Left, InputNoiseChannel? Right);

/// <summary>An input-referred noise run to store: its curves go in as <c>capture_preview</c> rows on the result's one capture.</summary>
public sealed record InputNoiseSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    double? InRangeDbv,
    double? OutRangeDbv,
    InputNoiseCurves Curves);

/// <summary>
/// The <c>capture_preview.kind</c> values an input-noise result writes, per input: the gain against
/// the stepped frequencies, and the three densities against the column centres. NaN stands for null.
/// </summary>
public static class InputNoisePreviewKind
{
    public const string Gain = "ein_gain";
    public const string Output = "ein_out";
    public const string Input = "ein_in";
    public const string Floor = "ein_floor";
}

/// <summary>
/// A wow and flutter result's settings and how it was taken. The deviation signal itself is in
/// <c>capture.pcm</c> at <see cref="DeviationRateHz"/>, one channel per entry of
/// <see cref="Channels"/>, as <c>f / f_nominal - 1</c> with NaN where there was no reading -- so a
/// stored result is re-analysed by the same code as the run and reads the same figures.
/// </summary>
/// <param name="Source">"Record" (the generator off) or "PlayTone".</param>
/// <param name="LevelUnit">"Dbv", "Volt" or "MilliVolt", for a played tone.</param>
public sealed record WowFlutterParameters(
    double CarrierHz,
    string Source,
    double LevelValue,
    string LevelUnit,
    bool ReadLeft,
    bool ReadRight,
    double DurationS,
    double SampleRateHz,
    double? CaptureDelayMs = null,
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    bool? OutputBalanced = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    /// <summary>The rate the stored deviation signal is on.</summary>
    public double? DeviationRateHz { get; init; }

    /// <summary>Which input each stored channel is: "Left" and/or "Right", in the order stored.</summary>
    public IReadOnlyList<string>? Channels { get; init; }

    public double? LeftCarrierLevelDbv { get; init; }

    public double? RightCarrierLevelDbv { get; init; }

    public double? InputRangeDbv { get; init; }

    /// <summary>The level the tone was played at, dBV; null where the run read a record.</summary>
    public double? GeneratorDbv { get; init; }

    public string? Warning { get; init; }

    /// <summary>The .wav played under the PlayFile source, as the run was given it; null otherwise.</summary>
    public string? FilePath { get; init; }
}

/// <summary>
/// Configured or as-run parameters for the 'Cmrr' kind: a stepped differential pass, a pause to tie
/// the DUT's hot and cold together, and the same grid driving the tied pair. The as-run block (the
/// init-only properties) is what a stored result says about how it was taken -- above all what the
/// tied pair was driven at, which the common-mode gain is read against.
/// </summary>
/// <param name="DifferentialLevelUnit">"Dbv", "Volt" or "MilliVolt": both passes are driven at the generator.</param>
public sealed record CmrrParameters(
    double StartFreqHz,
    double EndFreqHz,
    int StepsPerOctave,
    double DifferentialLevelValue,
    string DifferentialLevelUnit,
    double CommonModeLevelValue,
    string CommonModeLevelUnit,
    bool MeasureLeft,
    bool MeasureRight,
    int FftSize,
    int AverageCount,
    double SampleRateHz,
    bool AdaptiveResolution,
    double? CaptureDelayMs = null,
    double? ExternalGainLeftDb = null,
    double? ExternalGainRightDb = null,
    string? ProgrammableLoadKind = null,
    int? ProgrammableLoadOhms = null,
    /// <summary>Provenance, as on the other kinds -- and here also what decided <see cref="CommonModeDriveDbv"/>.</summary>
    bool? OutputBalanced = null,
    IReadOnlyList<JsonElement>? ChartAnnotations = null,
    /// <summary>The microphone in force on each input when this was measured, as provenance — see <see cref="MicrophoneProvenance"/>. Null where none was.</summary>
    MicrophoneProvenance? Microphones = null)
{
    public double? EffectiveSampleRateHz { get; init; }

    /// <summary>The generator level the differential pass played, dBV.</summary>
    public double? DifferentialGeneratorDbv { get; init; }

    /// <summary>The generator level the common-mode pass played, dBV.</summary>
    public double? CommonModeGeneratorDbv { get; init; }

    /// <summary>The voltage on the tied hot and cold, dBV: the level played, 6.02 dB less where the output was balanced.</summary>
    public double? CommonModeDriveDbv { get; init; }

    public double? DifferentialInputRangeDbv { get; init; }

    public double? CommonModeInputRangeDbv { get; init; }

    public string? Warning { get; init; }
}

/// <summary>
/// One input's curves against the run's frequencies: the differential and common-mode gains, dB
/// (null where the point was not measured, or the differential tone was missing), and per point
/// whether the common-mode reading was within 10 dB of its own floor -- a lower bound on the CMRR
/// there. CMRR is the first gain less the second, worked out where it is read.
/// </summary>
public sealed record CmrrChannel(
    IReadOnlyList<double?> DifferentialGainDb,
    IReadOnlyList<double?> CommonModeGainDb,
    IReadOnlyList<bool> Floored);

/// <summary>Both inputs' curves against one frequency grid; an input not measured is null.</summary>
public sealed record CmrrCurves(IReadOnlyList<double> FreqHz, CmrrChannel? Left, CmrrChannel? Right);

/// <summary>A CMRR run to store: its curves go in as <c>capture_preview</c> rows on the result's one capture.</summary>
public sealed record CmrrSaveRequest(
    long MeasurementTypeId,
    string Name,
    string? Notes,
    string ParamsJson,
    string? DeviceName,
    string? Serial,
    string? FwVer,
    bool IsSimulated,
    double SampleRateHz,
    int FftSize,
    double? InRangeDbv,
    double? OutRangeDbv,
    CmrrCurves Curves);

/// <summary>
/// The <c>capture_preview.kind</c> values a CMRR result writes, per input, all against the run's
/// frequencies: the two gains (NaN for null) and the floor marks (1 for a lower bound, 0 otherwise).
/// </summary>
public static class CmrrPreviewKind
{
    public const string Differential = "cmrr_diff";
    public const string CommonMode = "cmrr_cm";
    public const string Floored = "cmrr_floor";
}