using System.Buffers.Binary;

namespace Tonebench.Device.Hardware;

/// <summary>
/// The QA403's on-device factory calibration page, and the single documented point where raw
/// ADC/DAC counts become volts and volts become raw counts (CLAUDE.md: "Calibration is applied
/// exactly once, in Tonebench.Device" / "converting raw ADC counts to volts"). <c>Tonebench.Dsp</c> never
/// sees a raw count or a gain constant — everything downstream of <see cref="RawToVolts"/> is
/// already in volts.
///
/// Why an on-device read instead of qa40x-baremetal's hard-coded constants
/// (Acquisition.cs:103,197-198): those constants are valid for exactly one input range and one
/// output range each (the range the app happened to have selected when they were measured —
/// confirmed by the project's own README, quoted in docs/protocol.md §5). Autoranging requires
/// correct calibration at all 8 input ranges, which a single hard-coded constant cannot provide.
/// docs/protocol.md §2.4 documents the alternative this class implements: an on-device factory
/// calibration page, readable over the register channel and covering every range.
///
/// Load sequence (reference/PyQa40x-main/PyQa40x-main/src/PyQa40x/control.py:51-67
/// <c>load_calibration</c>): write <see cref="Qa40xRegisters.CalibrationPageSelectFactoryPage"/>
/// to <see cref="Qa40xRegisters.CalibrationPageSelect"/>, then read
/// <see cref="Qa40xRegisters.CalibrationPageStream"/> 128 times, each read yielding the next 4
/// bytes (little-endian) of the 512-byte page.
///
/// Record layout (PyQa40x control.py:69-121 <c>get_adc_cal</c>/<c>get_dac_cal</c>, corroborated
/// by reference/qa40x-rs-main's <c>adc_offset</c>/<c>dac_offset</c>, "per PyQa40x"): each range
/// has a 6-byte record — an unused int16 level field, then a float32 dB correction, both
/// little-endian (<c>struct.unpack_from('&lt;hf', ...)</c>). Right-channel record is
/// <c>left_offset + 6</c>. dB -> linear via <c>10^(db/20)</c>.
/// </summary>
internal sealed class Qa40xCalibration
{
    private const int RecordBytes = 6;
    private const int RightChannelOffset = 6;

    /// <summary>Byte offset of the left-channel ADC record for each input range dBV (PyQa40x control.py:80).</summary>
    private static readonly IReadOnlyDictionary<double, int> AdcOffsets = new Dictionary<double, int>
    {
        [0] = 24, [6] = 36, [12] = 48, [18] = 60, [24] = 72, [30] = 84, [36] = 96, [42] = 108,
    };

    /// <summary>Byte offset of the left-channel DAC record for each output range dBV (PyQa40x control.py:107).</summary>
    private static readonly IReadOnlyDictionary<double, int> DacOffsets = new Dictionary<double, int>
    {
        [-12] = 120, [-2] = 132, [8] = 144, [18] = 156,
    };

    private readonly byte[] _page;

    private Qa40xCalibration(byte[] page) => _page = page;

    /// <summary>Reads the 512-byte factory calibration page from the device (PyQa40x control.py:51-67).</summary>
    public static async Task<Qa40xCalibration> LoadAsync(Qa40xTransport transport, CancellationToken ct)
    {
        await transport.WriteRegisterAsync(
            Qa40xRegisters.CalibrationPageSelect, Qa40xRegisters.CalibrationPageSelectFactoryPage, ct).ConfigureAwait(false);

        byte[] page = new byte[Qa40xRegisters.CalibrationPageBytes];
        for (int offset = 0; offset < page.Length; offset += 4)
        {
            uint word = await transport.ReadRegisterAsync(Qa40xRegisters.CalibrationPageStream, ct).ConfigureAwait(false);
            BinaryPrimitives.WriteUInt32LittleEndian(page.AsSpan(offset, 4), word);
        }

        return new Qa40xCalibration(page);
    }

    /// <summary>Builds an instance directly from an in-memory page, bypassing the device read — for unit tests only (no hardware, no transport).</summary>
    internal static Qa40xCalibration FromPage(byte[] page)
    {
        if (page.Length != Qa40xRegisters.CalibrationPageBytes)
            throw new ArgumentException($"Calibration page must be {Qa40xRegisters.CalibrationPageBytes} bytes.", nameof(page));

        return new Qa40xCalibration(page);
    }

    /// <summary>Linear ADC correction factor for <paramref name="inputRangeDbv"/>/<paramref name="channel"/> (0=left, 1=right).</summary>
    public double GetAdcLinear(double inputRangeDbv, int channel) => ReadLinear(AdcOffsets, inputRangeDbv, channel);

    /// <summary>Linear DAC correction factor for <paramref name="outputRangeDbv"/>/<paramref name="channel"/> (0=left, 1=right).</summary>
    public double GetDacLinear(double outputRangeDbv, int channel) => ReadLinear(DacOffsets, outputRangeDbv, channel);

    /// <summary>
    /// Raw ADC counts -> volts. Derived from PyQa40x <c>analyzer.py:179-190</c>:
    /// <c>volts = (raw / int32.MaxValue) * calAdcLinear * 10^((inputRangeDbv - 6) / 20)</c> — the
    /// "-6 dB" term is PyQa40x's own documented correction for the ADC being differential.
    ///
    /// <para>For one value. A loop over a chunk takes <see cref="AdcScaleFor"/> once and converts
    /// through that instead — this is the same arithmetic, and goes through it.</para>
    /// </summary>
    public double RawToVolts(int raw, double inputRangeDbv, int channel) =>
        AdcScaleFor(inputRangeDbv, channel).ToVolts(raw);

    /// <summary>
    /// The two factors <see cref="RawToVolts"/> multiplies by, for one range and one channel.
    ///
    /// <para><b>Why it exists.</b> Both are constant for as long as the range is, and the range rides
    /// on the chunk — but the conversion was written per sample, so every sample paid a dictionary
    /// lookup and two <c>Math.Pow</c> for a pair of numbers that had not changed since the sample
    /// before. Measured on one 512-frame stereo chunk: 9.7 µs per sample-wise call against 1.2 µs
    /// through this, on the assembler thread at every rate.</para>
    ///
    /// <para><b>Two factors and not their product</b>, deliberately: <c>(a·b)·c</c> and
    /// <c>a·(b·c)</c> round differently, and a calibration that changed every captured sample in its
    /// last bit would be a change to every stored measurement for the sake of one multiply.
    /// <see cref="AdcScale.ToVolts"/> keeps the original order, so the output is bit-identical —
    /// pinned by <c>Qa40xCalibrationTests</c>.</para>
    /// </summary>
    public AdcScale AdcScaleFor(double inputRangeDbv, int channel) =>
        new(GetAdcLinear(inputRangeDbv, channel), Math.Pow(10.0, (inputRangeDbv - 6.0) / 20.0));

    /// <summary>
    /// The RMS of the sine that just reaches the ADC's last code on this range, in dBV: what
    /// <see cref="RawToVolts"/> makes of int32.MaxValue, over the root of two. About 0.58 dB above
    /// the range's label on the unit measured in docs/protocol.md §5.
    /// </summary>
    public double InputFullScaleDbv(double inputRangeDbv, int channel) =>
        20.0 * Math.Log10(AdcScaleFor(inputRangeDbv, channel).ToVolts(int.MaxValue) / Math.Sqrt(2.0));

    /// <summary>See <see cref="AdcScaleFor"/>.</summary>
    internal readonly record struct AdcScale(double CalLinear, double DbfsCorrection)
    {
        public double ToVolts(int raw) => (raw / (double)int.MaxValue) * CalLinear * DbfsCorrection;
    }

    /// <summary>
    /// Volts -> raw DAC counts. Derived from PyQa40x <c>analyzer.py:121-141</c>:
    /// <c>raw = round(volts * 10^-((outputRangeDbv + 3) / 20) * calDacLinear * int32.MaxValue)</c>.
    /// The <c>10^-((level+3)/20)</c> term is algebraically <c>1 / PeakVolts(level)</c> (the "+3 dB"
    /// is the RMS-dBV-to-peak conversion, 20·log10(√2) ≈ 3.01 dB) — the same peak-volts convention
    /// <c>Simulation.SignalSynthesizer.DbvToPeakV</c> uses, confirmed by matching baremetal's
    /// single-range constant <c>1/(8·√2)</c> (Acquisition.cs:103) against <c>1/PeakVolts(18)</c>.
    /// Clamped to the int32 range as a safety margin: the calibration factor is a small (≈±1 dB)
    /// correction, so a signal already clipped to the range's own full scale could otherwise
    /// overflow by a few counts after the multiply.
    /// </summary>
    public int VoltsToRaw(double volts, double outputRangeDbv, int channel) =>
        DacScaleFor(outputRangeDbv, channel).ToRaw(volts);

    /// <summary>
    /// The two figures <see cref="VoltsToRaw"/> and <see cref="DacRawToVolts"/> scale by, for one
    /// range and one wire slot — the output-side twin of <see cref="AdcScaleFor"/>, and it matters
    /// more: this conversion runs on the transfer pump's own thread, between one write completing and
    /// the next being submitted, which is the one place nothing but transfer management is supposed
    /// to be. Per sample it was a dictionary lookup, two <c>Math.Pow</c> and a <c>Math.Sqrt</c>;
    /// that was most of the 25 µs a <i>silent</i> generator cost per chunk.
    ///
    /// <para>The same order of operations as before, for the reason given on
    /// <see cref="AdcScaleFor"/>: the counts sent to the DAC are bit-identical.</para>
    /// </summary>
    /// <param name="balanced">
    /// Whether the DUT is driven from both output legs (see <see cref="OutputConnection"/>). The full
    /// scale is then the differential one, <see cref="OutputConnection.BalancedGain"/> times the
    /// single-ended figure, so <see cref="DacScale.ToRaw"/> puts half the counts on each leg for a
    /// level that means the voltage between them, and <see cref="DacScale.ToVolts"/> hands that same
    /// differential voltage back — which is what keeps the stream recorder's stimulus file in the
    /// volts the app shows, the DAC's clipping included. Defaulted, so a single-ended conversion is
    /// the bit-identical one it always was.
    /// </param>
    public DacScale DacScaleFor(double outputRangeDbv, int channel, bool balanced = false) =>
        new(
            GetDacLinear(outputRangeDbv, channel),
            balanced ? PeakVolts(outputRangeDbv) * OutputConnection.BalancedGain : PeakVolts(outputRangeDbv));

    /// <summary>See <see cref="DacScaleFor"/>.</summary>
    internal readonly record struct DacScale(double CalLinear, double FullScalePeakVolts)
    {
        public int ToRaw(double volts)
        {
            double fraction = volts / FullScalePeakVolts * CalLinear;
            double raw = Math.Round(fraction * int.MaxValue);
            return (int)Math.Clamp(raw, int.MinValue, int.MaxValue);
        }

        public double ToVolts(int raw) => raw / (double)int.MaxValue * FullScalePeakVolts / CalLinear;
    }

    /// <summary>
    /// Raw DAC counts back to volts -- the exact inverse of <see cref="VoltsToRaw"/>, so a recording
    /// of the stimulus reads in volts at the output terminals rather than in counts.
    ///
    /// <para>It exists for the stream recorder (<see cref="IStimulusTap"/>) and is worth the two
    /// lines rather than recording the volts that went *in*: the clamp above is the DAC clipping, so
    /// a generator asked for more than its output range can produce looks identical to one that was
    /// not until the counts are turned back round. Nothing measures with this.</para>
    /// </summary>
    public double DacRawToVolts(int raw, double outputRangeDbv, int channel) =>
        DacScaleFor(outputRangeDbv, channel).ToVolts(raw);

    private static double PeakVolts(double dbv) => Math.Sqrt(2.0) * Math.Pow(10.0, dbv / 20.0);

    private double ReadLinear(IReadOnlyDictionary<double, int> offsets, double rangeDbv, int channel)
    {
        if (!offsets.TryGetValue(rangeDbv, out int leftOffset))
            throw new ArgumentOutOfRangeException(nameof(rangeDbv), rangeDbv, "No calibration record for this range.");
        if (channel is not (0 or 1))
            throw new ArgumentOutOfRangeException(nameof(channel), channel, "Channel must be 0 (left) or 1 (right).");

        int offset = leftOffset + (channel == 1 ? RightChannelOffset : 0);
        float correctionDb = BinaryPrimitives.ReadSingleLittleEndian(_page.AsSpan(offset + 2, 4));
        return Math.Pow(10.0, correctionDb / 20.0);
    }
}
