using System.Buffers.Binary;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// Byte-offset parsing and the raw-counts&lt;-&gt;volts formulas, against a synthetic 512-byte
/// page built from the layout documented in docs/protocol.md §2.4 (not real hardware data).
/// </summary>
public class Qa40xCalibrationTests
{
    [Fact]
    public void GetAdcLinear_ReadsTheDbCorrectionAtTheDocumentedOffset()
    {
        // AdcOffsets[6] = 36 (PyQa40x control.py:80) -> left record at 36, right at 42.
        byte[] page = NewPage();
        WriteRecord(page, 36, correctionDb: 2.0f);
        WriteRecord(page, 42, correctionDb: -3.0f);
        var cal = Qa40xCalibration.FromPage(page);

        Assert.Equal(Math.Pow(10.0, 2.0 / 20.0), cal.GetAdcLinear(6.0, channel: 0), precision: 9);
        Assert.Equal(Math.Pow(10.0, -3.0 / 20.0), cal.GetAdcLinear(6.0, channel: 1), precision: 9);
    }

    /// <summary>
    /// 0 dBFS on the level meters: the RMS of the sine that ends on the last code. Tied to the
    /// conversion itself rather than to the range's label, which sits below it by the calibration.
    /// </summary>
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void InputFullScaleDbv_IsTheSineThatEndsOnTheLastCode(int channel)
    {
        byte[] page = NewPage();
        WriteRecord(page, 36, correctionDb: 9.6f);
        WriteRecord(page, 42, correctionDb: 9.5f);
        var cal = Qa40xCalibration.FromPage(page);

        double fullScale = cal.InputFullScaleDbv(6.0, channel);

        Assert.Equal(cal.RawToVolts(int.MaxValue, 6.0, channel), Math.Sqrt(2.0) * Math.Pow(10.0, fullScale / 20.0), precision: 9);
        Assert.Equal((channel == 0 ? 9.6 : 9.5) - (20.0 * Math.Log10(Math.Sqrt(2.0))), fullScale, precision: 5);
    }

    [Fact]
    public void GetDacLinear_ReadsTheDbCorrectionAtTheDocumentedOffset()
    {
        // DacOffsets[18] = 156 (PyQa40x control.py:107) -> left record at 156, right at 162.
        byte[] page = NewPage();
        WriteRecord(page, 156, correctionDb: 1.5f);
        WriteRecord(page, 162, correctionDb: -0.5f);
        var cal = Qa40xCalibration.FromPage(page);

        Assert.Equal(Math.Pow(10.0, 1.5 / 20.0), cal.GetDacLinear(18.0, channel: 0), precision: 9);
        Assert.Equal(Math.Pow(10.0, -0.5 / 20.0), cal.GetDacLinear(18.0, channel: 1), precision: 9);
    }

    [Fact]
    public void GetAdcLinear_RejectsUnsupportedRange() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => Qa40xCalibration.FromPage(NewPage()).GetAdcLinear(3.0, 0));

    [Fact]
    public void GetAdcLinear_RejectsInvalidChannel() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => Qa40xCalibration.FromPage(NewPage()).GetAdcLinear(6.0, 2));

    [Fact]
    public void RawToVolts_MatchesPyQa40xFormula()
    {
        // volts = (raw / int32.MaxValue) * calLinear * 10^((inputRangeDbv - 6) / 20)  (analyzer.py:179-190)
        byte[] page = NewPage();
        WriteRecord(page, 36, correctionDb: 2.0f); // AdcOffsets[6] = 36
        var cal = Qa40xCalibration.FromPage(page);

        int raw = int.MaxValue / 2;
        double volts = cal.RawToVolts(raw, inputRangeDbv: 6.0, channel: 0);

        double expected = (raw / (double)int.MaxValue) * Math.Pow(10.0, 2.0 / 20.0) * Math.Pow(10.0, (6.0 - 6.0) / 20.0);
        Assert.Equal(expected, volts, precision: 9);
    }

    [Fact]
    public void VoltsToRaw_MatchesPyQa40xFormula()
    {
        // raw = round(volts / PeakVolts(outputRangeDbv) * calDacLinear * int32.MaxValue) (analyzer.py:121-141)
        byte[] page = NewPage();
        WriteRecord(page, 144, correctionDb: -1.0f); // DacOffsets[8] = 144
        var cal = Qa40xCalibration.FromPage(page);

        double peakVolts = Math.Sqrt(2.0) * Math.Pow(10.0, 8.0 / 20.0);
        double volts = peakVolts / 2.0;
        int raw = cal.VoltsToRaw(volts, outputRangeDbv: 8.0, channel: 0);

        double calLinear = Math.Pow(10.0, -1.0 / 20.0);
        int expected = (int)Math.Round(volts / peakVolts * calLinear * int.MaxValue);
        Assert.Equal(expected, raw);
    }

    [Fact]
    public void VoltsToRaw_ClampsToInt32RangeRatherThanOverflowing()
    {
        byte[] page = NewPage();
        WriteRecord(page, 156, correctionDb: 6.0f); // large positive correction can push the product past full scale
        var cal = Qa40xCalibration.FromPage(page);

        double peakVolts = Math.Sqrt(2.0) * Math.Pow(10.0, 18.0 / 20.0);
        int raw = cal.VoltsToRaw(peakVolts, outputRangeDbv: 18.0, channel: 0);

        Assert.Equal(int.MaxValue, raw);
    }

    /// <summary>A page with a different, non-trivial correction on every record, so no two ranges or channels can be confused for each other.</summary>
    private static Qa40xCalibration DistinctPage()
    {
        byte[] page = NewPage();
        int[] leftOffsets = [24, 36, 48, 60, 72, 84, 96, 108, 120, 132, 144, 156];
        for (int i = 0; i < leftOffsets.Length; i++)
        {
            WriteRecord(page, leftOffsets[i], correctionDb: -0.83f + (0.137f * i));
            WriteRecord(page, leftOffsets[i] + 6, correctionDb: 0.61f - (0.091f * i));
        }

        return Qa40xCalibration.FromPage(page);
    }

    [Fact]
    public void AdcScale_IsTheSameArithmeticAsThePerSampleFormula_ToTheLastBit()
    {
        // The per-chunk scale exists to take a dictionary lookup and two Pow off every captured
        // sample, and it is only allowed to because it changes none of them: every stored
        // measurement was calibrated by the expression written out below, in this order, and
        // (a·b)·c is not a·(b·c) in floating point. Exact equality, deliberately.
        var cal = DistinctPage();
        var random = new Random(12345);
        double[] ranges = [0, 6, 12, 18, 24, 30, 36, 42];

        foreach (double rangeDbv in ranges)
        {
            for (int channel = 0; channel < 2; channel++)
            {
                double calLinear = cal.GetAdcLinear(rangeDbv, channel);
                double dbfsCorrection = Math.Pow(10.0, (rangeDbv - 6.0) / 20.0);
                var scale = cal.AdcScaleFor(rangeDbv, channel);

                for (int i = 0; i < 2_000; i++)
                {
                    int raw = i switch
                    {
                        0 => int.MaxValue,
                        1 => int.MinValue,
                        2 => 0,
                        _ => random.Next(int.MinValue, int.MaxValue),
                    };

                    double expected = (raw / (double)int.MaxValue) * calLinear * dbfsCorrection;
                    Assert.Equal(expected, scale.ToVolts(raw));
                    Assert.Equal(expected, cal.RawToVolts(raw, rangeDbv, channel));

                    // And as the assembler stores it.
                    Assert.Equal((float)expected, (float)scale.ToVolts(raw));
                }
            }
        }
    }

    [Fact]
    public void DacScale_IsTheSameArithmeticAsThePerSampleFormula_ToTheLastBit()
    {
        // The counts that reach the DAC, and the volts the stream recorder reads back from them.
        var cal = DistinctPage();
        var random = new Random(54321);
        double[] ranges = [-12, -2, 8, 18];

        foreach (double rangeDbv in ranges)
        {
            for (int channel = 0; channel < 2; channel++)
            {
                double calLinear = cal.GetDacLinear(rangeDbv, channel);
                double peakVolts = Math.Sqrt(2.0) * Math.Pow(10.0, rangeDbv / 20.0);
                var scale = cal.DacScaleFor(rangeDbv, channel);

                for (int i = 0; i < 2_000; i++)
                {
                    // Up to twice full scale, so the clamp is exercised as well as the rounding.
                    double volts = ((random.NextDouble() * 4.0) - 2.0) * peakVolts;

                    double fraction = volts / peakVolts * calLinear;
                    int expectedRaw = (int)Math.Clamp(Math.Round(fraction * int.MaxValue), int.MinValue, int.MaxValue);
                    Assert.Equal(expectedRaw, scale.ToRaw(volts));
                    Assert.Equal(expectedRaw, cal.VoltsToRaw(volts, rangeDbv, channel));

                    double expectedVolts = expectedRaw / (double)int.MaxValue * peakVolts / calLinear;
                    Assert.Equal(expectedVolts, scale.ToVolts(expectedRaw));
                    Assert.Equal(expectedVolts, cal.DacRawToVolts(expectedRaw, rangeDbv, channel));
                }
            }
        }
    }

    /// <summary>
    /// A balanced output plays a level as the voltage between OUT+ and OUT−, so each leg gets half
    /// the counts -- and reading those counts back gives the differential voltage again, which is
    /// what keeps the stream recorder's stimulus file in the volts the app shows.
    /// </summary>
    [Fact]
    public void DacScale_Balanced_PutsHalfTheCountsOnALeg_AndReadsTheDifferentialVoltageBack()
    {
        var cal = DistinctPage();
        foreach (double rangeDbv in new double[] { -12, -2, 8, 18 })
        {
            for (int channel = 0; channel < 2; channel++)
            {
                var single = cal.DacScaleFor(rangeDbv, channel);
                var balanced = cal.DacScaleFor(rangeDbv, channel, balanced: true);
                double volts = 0.4 * Math.Sqrt(2.0) * Math.Pow(10.0, rangeDbv / 20.0);

                Assert.Equal(single.FullScalePeakVolts * 2.0, balanced.FullScalePeakVolts, 12);
                Assert.Equal(single.ToRaw(volts / 2.0), balanced.ToRaw(volts));

                int raw = balanced.ToRaw(volts);
                Assert.Equal(volts, balanced.ToVolts(raw), 6);
            }
        }

        // The default stays the single-ended conversion, bit for bit.
        Assert.Equal(cal.DacScaleFor(8.0, 0), cal.DacScaleFor(8.0, 0, balanced: false));
    }

    [Fact]
    public void AScaleForARangeTheDeviceDoesNotHave_IsRefused_NotDefaulted()
    {
        // Asked once per chunk now rather than once per sample, so this is where an unsupported
        // range has to fail: a scale silently built from a zero record would calibrate a whole
        // stream by a correction that was never measured.
        var cal = Qa40xCalibration.FromPage(NewPage());

        Assert.Throws<ArgumentOutOfRangeException>(() => cal.AdcScaleFor(3.0, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => cal.DacScaleFor(0.0, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => cal.AdcScaleFor(6.0, 2));
    }

    private static byte[] NewPage() => new byte[Qa40xRegisters.CalibrationPageBytes];

    /// <summary>Writes one 6-byte record: int16 level (unused, 0) + float32 dB correction, both little-endian (PyQa40x control.py:88-89).</summary>
    private static void WriteRecord(byte[] page, int offset, float correctionDb)
    {
        BinaryPrimitives.WriteInt16LittleEndian(page.AsSpan(offset), 0);
        BinaryPrimitives.WriteSingleLittleEndian(page.AsSpan(offset + 2), correctionDb);
    }
}
