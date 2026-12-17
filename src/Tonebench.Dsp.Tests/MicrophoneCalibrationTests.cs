using System.Numerics;
using Tonebench.Dsp.Fft;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The REW calibration file format and the correction built from it. The files below are written
/// to the shapes real vendors ship: REW's own example (a text header, space separated), a USB
/// microphone's quoted first line with its sensitivity factor and serial number, and an analog
/// microphone's file with a sensitivity line and a phase column.
/// </summary>
public class MicCalFileParserTests
{
    /// <summary>REW's own example, verbatim from its "Cal files" help page.</summary>
    private const string RewExample =
        "SPL Meter Calibration data\n\n20 -15.38\n50 -3.69\n100 -1.34\n200 -0.62\n500 -0.26\n"
        + "1000 0.0\n2000 1.80\n5000 3.95\n10000 -0.71\n20000 -6.28\n";

    [Fact]
    public void ReadsRewsOwnExample()
    {
        var file = MicCalFileParser.Parse(RewExample);

        Assert.Equal(10, file.Points.Count);
        Assert.Equal(new MicCalPoint(20.0, -15.38), file.Points[0]);
        Assert.Equal(new MicCalPoint(5000.0, 3.95), file.Points[7]);
        Assert.Equal(new MicCalPoint(20000.0, -6.28), file.Points[9]);
        Assert.False(file.HasPhase);
        Assert.Equal(["SPL Meter Calibration data"], file.TextLines);
    }

    [Fact]
    public void ReadsAUsbMicrophonesQuotedHeader_ItsSensitivityFactorAndSerial()
    {
        const string text = "\"Sens Factor =-.7423dB, AGain =18dB, SERNO: 7104208\"\r\n"
            + "10.054\t-3.1234\r\n20.108\t-1.0123\r\n1000.0\t0.0000\r\n20000.0\t1.2500\r\n";

        var file = MicCalFileParser.Parse(text);

        Assert.Equal(4, file.Points.Count);
        Assert.Equal(-0.7423, file.SensFactorDb);
        Assert.Equal("7104208", file.Serial);
        Assert.Null(file.SensitivityDbfs);
        Assert.Null(file.SensitivityMvPerPa);
        Assert.Equal(new MicCalPoint(10.054, -3.1234), file.Points[0]);
    }

    [Fact]
    public void ReadsAnAnalogMicrophonesFile_WithASensitivityLineInTheMiddleAndAPhaseColumn()
    {
        const string text = "Acme measurement microphone\n20 -0.5 4.0\n100 0.0 1.0\n"
            + "Sensitivity -12.34 dBFS\n1000 0.0 0.0\n10000 1.5 -8.0\n";

        var file = MicCalFileParser.Parse(text);

        Assert.Equal(4, file.Points.Count);
        Assert.True(file.HasPhase);
        Assert.Equal(-12.34, file.SensitivityDbfs);
        Assert.Equal(new MicCalPoint(10000.0, 1.5, -8.0), file.Points[3]);
    }

    [Fact]
    public void ReadsASensitivityWrittenInMillivoltsPerPascal()
    {
        var file = MicCalFileParser.Parse("Sensitivity: 12.5 mV/Pa\nSerial No. EW4471\n20 0\n20000 0\n");

        Assert.Equal(12.5, file.SensitivityMvPerPa);
        Assert.Equal("EW4471", file.Serial);
    }

    [Fact]
    public void ASignalToNoiseHeading_IsNotReadAsASerialNumber()
    {
        var file = MicCalFileParser.Parse("Measured S/N ratio and frequency response\n20 0\n20000 0\n");

        Assert.Null(file.Serial);
    }

    [Fact]
    public void ACommaFollowedByASpace_SeparatesValues_AndATrailingCommaIsHarmless()
    {
        var file = MicCalFileParser.Parse("20, -1.5, 3.0\n1000, 0.0, 0.0,\n20000,\t2.25, -4.5\n");

        Assert.Equal(new MicCalPoint(20.0, -1.5, 3.0), file.Points[0]);
        Assert.Equal(new MicCalPoint(20000.0, 2.25, -4.5), file.Points[2]);
    }

    [Theory]
    [InlineData("20 -1,2\n1000 0\n")]
    [InlineData("20,5 -1.2\n1000 0\n")]
    [InlineData("20 1\n1000 0,0\n")]
    public void ADecimalComma_IsRefused_RatherThanSplitIntoTwoValues(string text)
    {
        // "20 -1,2" split at that comma would read a gain of -1 and a phase of 2 degrees, silently.
        var error = Assert.Throws<FormatException>(() => MicCalFileParser.Parse(text));

        Assert.Contains("decimal comma", error.Message);
        Assert.StartsWith("Line ", error.Message);
    }

    [Fact]
    public void ALineThatBeginsWithANumberBeforeTheData_IsAHeader()
    {
        var file = MicCalFileParser.Parse("94 dB SPL calibration, free field\n20 0\n20000 1\n");

        Assert.Equal(2, file.Points.Count);
        Assert.Equal(["94 dB SPL calibration, free field"], file.TextLines);
    }

    [Fact]
    public void ALineThatBeginsWithANumberAfterTheData_IsRefused_NotSkipped()
    {
        var error = Assert.Throws<FormatException>(() => MicCalFileParser.Parse("20 0\n100 abc\n20000 1\n"));

        Assert.StartsWith("Line 2 ", error.Message);
    }

    [Theory]
    [InlineData("20 0\n1000 0\n500 1\n", "Line 3")]
    [InlineData("20 0\n1000 0\n1000 1\n", "Line 3")]
    [InlineData("0 0\n1000 0\n", "Line 1")]
    public void FrequenciesThatAreNotStrictlyAscendingAndPositive_AreRefused(string text, string line)
    {
        var error = Assert.Throws<FormatException>(() => MicCalFileParser.Parse(text));

        Assert.StartsWith(line, error.Message);
    }

    [Theory]
    [InlineData("20 0 1\n1000 0\n")]
    [InlineData("20 0\n1000 0 1\n")]
    public void PhaseOnSomeRowsAndNotOthers_IsRefused(string text)
    {
        var error = Assert.Throws<FormatException>(() => MicCalFileParser.Parse(text));

        Assert.StartsWith("Line 2", error.Message);
    }

    [Theory]
    [InlineData("")]
    [InlineData("Just a header\nand nothing else\n")]
    [InlineData("1000 0\n")]
    public void FewerThanTwoRows_IsRefused(string text)
    {
        Assert.Throws<FormatException>(() => MicCalFileParser.Parse(text));
    }

    [Fact]
    public void MoreThanThreeValuesOnARow_IsRefused()
    {
        var error = Assert.Throws<FormatException>(() => MicCalFileParser.Parse("20 0 1 2\n1000 0 0 0\n"));

        // Every row is rejected, so none is read -- and the message names the first one and why,
        // rather than reporting that the file holds no rows.
        Assert.StartsWith("Line 1 ", error.Message);
        Assert.Contains("at most three", error.Message);
    }
}

public class MicrophoneCorrectionTests
{
    [Fact]
    public void TheCorrectionIsTheNegationOfTheMicrophonesOwnGain()
    {
        // The sign is the whole point: a microphone 3 dB hot at 5 kHz must make the analyzer report
        // 3 dB LESS there. TabulatedWeighting negates its attenuation, and the file's gain is handed
        // to it as one -- two meanings, one arithmetic, pinned here rather than trusted.
        var correction = new MicrophoneCorrection([new(1000.0, 0.0), new(5000.0, 3.0), new(20000.0, -6.0)]);

        Assert.Equal(-3.0, correction.CorrectionDb(5000.0), 12);
        Assert.Equal(6.0, correction.CorrectionDb(20000.0), 12);
        Assert.Equal(0.0, correction.CorrectionDb(1000.0), 12);
    }

    [Fact]
    public void ItInterpolatesLinearlyInDbOverLogFrequency_AndHoldsTheEnds()
    {
        var correction = new MicrophoneCorrection([new(100.0, 0.0), new(1000.0, 10.0)]);

        Assert.Equal(-5.0, correction.CorrectionDb(Math.Sqrt(100.0 * 1000.0)), 9);
        Assert.Equal(0.0, correction.CorrectionDb(20.0), 12);
        Assert.Equal(0.0, correction.CorrectionDb(0.0), 12);
        Assert.Equal(-10.0, correction.CorrectionDb(96000.0), 12);
    }

    [Fact]
    public void WithoutAPhaseColumn_TheCorrectionIsReal()
    {
        var correction = new MicrophoneCorrection([new(20.0, -1.0), new(20000.0, 2.0)]);
        var bins = new Complex[4097];

        correction.FillCorrection(48000.0 / 8192, bins);

        Assert.False(correction.HasPhase);
        Assert.All(bins, c => Assert.Equal(0.0, c.Imaginary));
    }

    [Fact]
    public void AFlatFile_ChangesNothing_ToTheLastDigit()
    {
        var correction = new MicrophoneCorrection([new(20.0, 0.0), new(20000.0, 0.0)]);
        var bins = new Complex[65537];

        correction.FillCorrection(192000.0 / 131072, bins);

        Assert.All(bins, c => Assert.Equal(Complex.One, c));
    }

    [Fact]
    public void APhaseWrittenWrappedIsUnwrapped_BeforeItIsInterpolated()
    {
        // 170 degrees then -170 is 20 degrees of travel, not 340: half way between the two rows the
        // microphone is at 180, so the correction is -180, never 0.
        var correction = new MicrophoneCorrection([new(1000.0, 0.0, 170.0), new(4000.0, 0.0, -170.0)]);

        double midway = Math.Abs(correction.CorrectionPhaseDeg(2000.0));
        Assert.Equal(180.0, midway, 9);
    }

    [Fact]
    public void DcAndNyquistStayReal_EvenWhenTheFileHasPhase()
    {
        var correction = new MicrophoneCorrection([new(20.0, 1.0, 30.0), new(20000.0, -2.0, -45.0)]);
        var bins = new Complex[1025];

        correction.FillCorrection(48000.0 / 2048, bins);

        Assert.Equal(0.0, bins[0].Imaginary);
        Assert.Equal(0.0, bins[^1].Imaginary);
        Assert.NotEqual(0.0, bins[100].Imaginary);
        Assert.Equal(Math.Pow(10.0, -1.0 / 20.0), bins[0].Real, 12);
    }

    [Fact]
    public void PhaseOnSomePointsAndNotOthers_IsRefused()
    {
        Assert.Throws<ArgumentException>(() => new MicrophoneCorrection([new(20.0, 0.0, 1.0), new(1000.0, 0.0)]));
    }

    [Fact]
    public void ATone_MeasuredThroughTheMicrophone_ReadsItsTrueLevelAndPhaseOnceCorrected()
    {
        // 1 V peak at a coherent bin is -3.0103 dBV (the golden figure). Through a microphone 6 dB
        // hot and 90 degrees late at that frequency it arrives at 2 V and -90 degrees; the correction
        // has to put both back.
        const int fftSize = 8192;
        const double sampleRateHz = 48000.0;
        const int bin = 171;
        double toneHz = bin * sampleRateHz / fftSize;

        double gain = Math.Pow(10.0, 6.0 / 20.0);
        var measured = new double[fftSize];
        for (int n = 0; n < fftSize; n++)
            measured[n] = gain * Math.Cos(2.0 * Math.PI * bin * n / fftSize - Math.PI / 2.0);

        var microphone = new MicrophoneCorrection([new(100.0, 6.0, -90.0), new(10000.0, 6.0, -90.0)]);
        Assert.InRange(toneHz, 100.0, 10000.0);

        var window = Window.Get(WindowType.Rectangular, fftSize);
        var spectrum = new Complex[fftSize / 2 + 1];
        new FftFlatBackend().Forward(measured, spectrum);

        var correction = new Complex[spectrum.Length];
        microphone.FillCorrection(sampleRateHz / fftSize, correction);
        for (int k = 0; k < spectrum.Length; k++)
            spectrum[k] *= correction[k];

        var amplitude = AmplitudeSpectrum.Compute(spectrum, window.Sums, new double[spectrum.Length]);
        Assert.Equal(-3.0103, amplitude.DbvAt(bin), 3);
        Assert.Equal(0.0, spectrum[bin].Phase, 9);
    }
}
