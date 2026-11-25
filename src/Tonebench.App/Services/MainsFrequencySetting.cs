using Tonebench.Data;

namespace Tonebench.App.Services;

/// <summary>
/// The live copy of <see cref="MainsFrequencyConfig"/>: the grid frequency this bench runs on, for
/// the measurements that leave mains hum out of their noise figures.
///
/// <para>A singleton held in memory rather than read from <see cref="ConfigRepository"/> on demand,
/// for <see cref="CaptureDelaySetting"/>'s reason: the reader is the endpoint that merges a spectrum
/// configuration and <c>MeasurementSaveService.ApplyAsync</c>, both of which run per measurement
/// switch, and neither has any business doing database I/O. <c>Program</c> loads it once at startup
/// and <c>/api/config/mains-frequency</c> writes both the document and this. A test builds one bare
/// and sets <see cref="Hz"/> directly.</para>
///
/// <para>Note what does <i>not</i> read it: the analysis path. The frequency is folded into
/// <c>SpectrumPipelineOptions.MainsExclusion</c> at the seam where the measurement's own switch
/// arrives, so <c>SpectrumRecordAnalyzer</c> stays a pure function of its options — the shape the
/// weighting already has.</para>
/// </summary>
public sealed class MainsFrequencySetting
{
    private double _hz = MainsFrequencyConfig.Default.MainsFrequencyHz;

    /// <summary>The grid frequency in hertz. Written by the endpoint, read where a spectrum configuration is assembled.</summary>
    public double Hz
    {
        get => Volatile.Read(ref _hz);
        set
        {
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(value);
            Volatile.Write(ref _hz, value);
        }
    }
}
