using System.Globalization;
using Tonebench.Dsp;

namespace Tonebench.Data.Tests;

public class CsvExporterTests
{
    [Fact]
    public void Export_HasHeaderAndOneRowPerBin()
    {
        var detail = BuildDetail();
        var spectrum = BuildSpectrum(channel: 0, binCount: 5);

        string csv = CsvExporter.Export(detail, [spectrum]);
        var lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries);

        var commentLines = lines.Where(l => l.StartsWith('#')).ToArray();
        Assert.NotEmpty(commentLines);

        var dataLines = lines.Where(l => !l.StartsWith('#')).ToArray();
        Assert.Equal("freq_hz,ch0_dbv", dataLines[0]);
        Assert.Equal(5, dataLines.Length - 1); // header row + one row per bin
        Assert.Equal("0.000000,-100.0000", dataLines[1]);
    }

    [Fact]
    public void Export_HeaderCarriesProjectTypeAndParameters()
    {
        var detail = BuildDetail();
        var spectrum = BuildSpectrum(channel: 0, binCount: 3);

        string csv = CsvExporter.Export(detail, [spectrum]);

        Assert.Contains("# project: GM70", csv);
        Assert.Contains("# measurement_type: 1 kHz THD", csv);
        Assert.Contains("# name: before mod", csv);
        Assert.Contains("# params_json: {\"fftSize\":65536}", csv);
        Assert.Contains("# channel_0: window=Hann", csv);
        Assert.Contains("norm=amplitude", csv);
    }

    [Fact]
    public void Export_TwoChannels_OneColumnEach()
    {
        var detail = BuildDetail();
        var left = BuildSpectrum(channel: 0, binCount: 4);
        var right = BuildSpectrum(channel: 1, binCount: 4);

        string csv = CsvExporter.Export(detail, [left, right]);
        var header = csv.Split('\n').First(l => !l.StartsWith('#'));

        Assert.Equal("freq_hz,ch0_dbv,ch1_dbv", header);
    }

    [Fact]
    public void Export_MismatchedBinCounts_Throws()
    {
        var detail = BuildDetail();
        var left = BuildSpectrum(channel: 0, binCount: 4);
        var right = BuildSpectrum(channel: 1, binCount: 5);

        Assert.Throws<ArgumentException>(() => CsvExporter.Export(detail, [left, right]));
    }

    [Fact]
    public void ExportSweep_HasOneRowPerFrequencyAndTheChartsOwnColumns()
    {
        var detail = BuildSweepDetail();

        string csv = CsvExporter.ExportSweep(detail, [SweepPoint(0, 100.0), SweepPoint(1, 1000.0)]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith('#'))
            .ToArray();

        Assert.Equal(
            "freq_hz,ch0_magnitude_db,ch0_thd_percent,ch0_d2_percent,ch0_d3_percent,ch0_d4_percent,"
                + "ch0_d5_percent,ch0_d6plus_percent,ch0_noise_percent,ch0_thd_n_percent,ch0_snr_db,"
                + "ch0_sinad_db,ch0_output_dbv,ch0_power_w",
            dataLines[0]);
        Assert.Equal(2, dataLines.Length - 1);
        Assert.StartsWith("100.000000,", dataLines[1]);
        Assert.StartsWith("1000.000000,", dataLines[2]);
    }

    [Fact]
    public void ExportSweep_BothChannels_GivesEachItsOwnColumnGroup()
    {
        var detail = BuildSweepDetail();
        var stereo = new StoredSweepPoint(0, 1000.0, new Dictionary<int, IReadOnlyDictionary<string, double>>
        {
            [0] = SweepMetrics(-1.0),
            [1] = SweepMetrics(-2.0),
        });

        string csv = CsvExporter.ExportSweep(detail, [stereo]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith('#'))
            .ToArray();

        Assert.EndsWith("ch1_noise_percent,ch1_thd_n_percent,ch1_snr_db,ch1_sinad_db,ch1_output_dbv,ch1_power_w", dataLines[0]);
        Assert.Equal(27, dataLines[1].Split(',').Length); // freq + 13 columns x 2 channels
        Assert.Equal("-1.000000", dataLines[1].Split(',')[1]);
        Assert.Equal("-2.000000", dataLines[1].Split(',')[14]);
    }

    /// <summary>
    /// A harmonic above Nyquist is genuinely not measured at that frequency, so its field is empty
    /// rather than 0 -- a 0 would read back as a real -infinity dBc point on the chart.
    /// </summary>
    [Fact]
    public void ExportSweep_MetricMissingAtOneFrequency_LeavesTheFieldEmpty()
    {
        var detail = BuildSweepDetail();
        var withoutD5 = SweepMetrics(-1.0).Where(kv => kv.Key != "h5_percent").ToDictionary(kv => kv.Key, kv => kv.Value);
        var point = new StoredSweepPoint(0, 19000.0, new Dictionary<int, IReadOnlyDictionary<string, double>>
        {
            [0] = withoutD5,
        });

        string csv = CsvExporter.ExportSweep(detail, [point]);
        string row = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Last(l => !l.StartsWith('#'));

        Assert.Equal("", row.Split(',')[6]); // freq, magnitude, thd, d2, d3, d4, d5
    }

    /// <summary>
    /// Every sweep writes the level it ran at on every point, so a frequency sweep's rows all carry
    /// one and the same generator_volt. That must not make it a level-stepped sweep: keyed on the
    /// metric's presence, every frequency sweep saved since the amplitude axis existed exported
    /// with a constant 0.1 V as its leading column and no frequency column at all.
    /// </summary>
    [Fact]
    public void ExportSweep_FrequencySweepWithItsLevelOnEveryPoint_StillLeadsWithFrequency()
    {
        var detail = BuildSweepDetail();
        StoredSweepPoint At(int seq, double hz)
        {
            var metrics = SweepMetrics(-1.0);
            metrics["generator_dbv"] = -20.0;
            metrics["generator_volt"] = 0.1;
            return new StoredSweepPoint(seq, hz, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });
        }

        string csv = CsvExporter.ExportSweep(detail, [At(0, 100.0), At(1, 1000.0)]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith('#'))
            .ToArray();

        Assert.StartsWith("freq_hz,ch0_magnitude_db,", dataLines[0]);
        Assert.StartsWith("100.000000,", dataLines[1]);
        Assert.StartsWith("1000.000000,", dataLines[2]);
    }

    /// <summary>
    /// A frequency-normalized sweep carries a second set of figures per point, appended as their
    /// own columns after the conventional ones -- and only then, so a conventional sweep's file
    /// keeps the header it always had. A point near the top of the extended grid has no normalized
    /// figures at all (nothing above it was measured), and its fields are empty, not 0.
    /// </summary>
    [Fact]
    public void ExportSweep_FrequencyNormalizedSweep_AppendsTheNormalizedColumns()
    {
        var detail = BuildSweepDetail();
        var normalized = SweepMetrics(-1.0);
        normalized["nthd_percent"] = 0.02;
        normalized["nh2_percent"] = 0.016;
        normalized["nh3_percent"] = 0.008;
        normalized["nd6plus_percent"] = 0.001;
        var referenced = new StoredSweepPoint(0, 1000.0, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = normalized });
        var topOfGrid = new StoredSweepPoint(1, 80000.0, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = SweepMetrics(-3.0) });

        string csv = CsvExporter.ExportSweep(detail, [referenced, topOfGrid]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !l.StartsWith('#'))
            .ToArray();

        Assert.EndsWith(
            "ch0_noise_percent,ch0_thd_n_percent,ch0_snr_db,ch0_sinad_db,ch0_output_dbv,ch0_power_w,"
                + "ch0_nthd_percent,ch0_nd2_percent,ch0_nd3_percent,ch0_nd4_percent,ch0_nd5_percent,ch0_nd6plus_percent",
            dataLines[0]);

        var first = dataLines[1].Split(',');
        Assert.Equal(20, first.Length);
        Assert.Equal("0.02", first[14]);
        Assert.Equal("0.016", first[15]);
        Assert.Equal("0.008", first[16]);
        Assert.Equal("", first[17]);   // nd4: no reference at this point
        Assert.Equal("0.001", first[19]);

        var top = dataLines[2].Split(',');
        Assert.Equal(20, top.Length);
        Assert.All(top[14..], field => Assert.Equal("", field));
    }

    /// <summary>
    /// An amplitude sweep's rows are told apart by the level, not the frequency -- every point
    /// shares one tone, so a freq_hz column would repeat the same number down the file and identify
    /// nothing. The frequency moves into a header comment instead, where it is stated once.
    /// </summary>
    [Fact]
    public void ExportSweep_LevelSteppedSweep_LeadsWithTheGeneratorVoltage()
    {
        var detail = BuildAmplitudeSweepDetail();

        string csv = CsvExporter.ExportSweep(detail, [AmplitudePoint(0, -40.0), AmplitudePoint(1, -20.0)]);
        var lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).ToArray();
        var dataLines = lines.Where(l => !l.StartsWith('#')).ToArray();

        Assert.Contains(lines, l => l.StartsWith("# freq_hz: 1000.000000"));

        Assert.Equal(
            "generator_volt,ch0_output_dbv,ch0_power_w,ch0_magnitude_db,ch0_thd_percent,ch0_d2_percent,"
                + "ch0_d3_percent,ch0_d4_percent,ch0_d5_percent,ch0_d6plus_percent,ch0_noise_percent,"
                + "ch0_thd_n_percent,ch0_snr_db,ch0_sinad_db",
            dataLines[0]);

        // 0.01 V and 0.1 V -- the levels, ascending, not the repeated 1 kHz.
        Assert.StartsWith("0.010000,", dataLines[1]);
        Assert.StartsWith("0.100000,", dataLines[2]);
    }

    [Fact]
    public void ExportSweep_NoPoints_Throws()
    {
        Assert.Throws<ArgumentException>(() => CsvExporter.ExportSweep(BuildSweepDetail(), []));
    }


    /// <summary>
    /// An IMD sweep is level-stepped like the THD amplitude sweep (its leading column is the
    /// sine-equivalent generator level) but its columns are its own -- the two output conventions,
    /// the IMD total and the orders -- selected by the <c>imd_percent</c> row no other sweep writes.
    /// </summary>
    [Fact]
    public void ExportSweep_ImdSweep_UsesTheImdColumnsAndLeadsWithTheSineEquivalentLevel()
    {
        var detail = BuildSweepDetail();
        StoredSweepPoint At(int seq, double generatorVolt)
        {
            var metrics = new Dictionary<string, double>
            {
                ["fundamental_hz"] = 60.0,
                ["fundamental_dbv"] = 20.0 * Math.Log10(generatorVolt),
                ["gain_db"] = 0.0,
                ["power_watt"] = generatorVolt * generatorVolt / 8.0,
                ["noise_percent"] = 0.001,
                ["generator_dbv"] = 20.0 * Math.Log10(generatorVolt),
                ["generator_volt"] = generatorVolt,
                ["imd_percent"] = 0.02,
                ["imd_tone_low_hz"] = 58.59,
                ["imd_tone_high_hz"] = 7001.95,
                ["imd_tone_low_dbv"] = -1.94,
                ["imd_tone_high_dbv"] = -13.98,
                ["imd_sine_equivalent_dbv"] = 20.0 * Math.Log10(generatorVolt),
                ["imd_combined_rms_dbv"] = 20.0 * Math.Log10(generatorVolt) - 2.28,
                ["im2_percent"] = 0.015,
                ["im3_percent"] = 0.013,
            };
            return new StoredSweepPoint(seq, 60.0, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });
        }

        string csv = CsvExporter.ExportSweep(detail, [At(0, 0.1), At(1, 0.2)]);
        var lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        var dataLines = lines.Where(l => !l.StartsWith('#')).ToArray();

        Assert.Contains("# tone_low_hz: 58.590000", csv);
        Assert.Contains("# tone_high_hz: 7001.950000", csv);
        Assert.Equal(
            "generator_volt,ch0_output_sine_eq_dbv,ch0_output_rms_dbv,ch0_power_w,ch0_magnitude_db,ch0_imd_percent,"
                + "ch0_im2_percent,ch0_im3_percent,ch0_im4_percent,ch0_im5_percent,ch0_noise_percent",
            dataLines[0]);
        Assert.StartsWith("0.100000,", dataLines[1]);
        Assert.StartsWith("0.200000,", dataLines[2]);
        var fields = dataLines[1].Split(',');
        Assert.Equal("0.02", fields[5]);
        Assert.Equal("", fields[8]); // im4 absent, not zero
    }

    /// <summary>
    /// A Max order above five stores every order up to it, and the file carries one column each,
    /// up to the highest any point measured -- written only then, so a Max order 5 file keeps the
    /// header above. A point that stopped short leaves its higher columns empty.
    /// </summary>
    [Fact]
    public void ExportSweep_ImdSweep_WritesEachOrderAboveFiveThatWasMeasured()
    {
        var detail = BuildSweepDetail();
        StoredSweepPoint At(int seq, double generatorVolt, int highestOrder)
        {
            var metrics = new Dictionary<string, double>
            {
                ["fundamental_hz"] = 60.0,
                ["generator_volt"] = generatorVolt,
                ["imd_percent"] = 0.02,
            };
            for (int order = 2; order <= highestOrder; order++)
                metrics[$"im{order}_percent"] = 0.001 * order;
            return new StoredSweepPoint(seq, 60.0, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });
        }

        string csv = CsvExporter.ExportSweep(detail, [At(0, 0.1, 9), At(1, 0.2, 7)]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')).ToArray();
        var header = dataLines[0].Split(',');

        string[] aboveFive = ["ch0_im6_percent", "ch0_im7_percent", "ch0_im8_percent", "ch0_im9_percent"];
        Assert.Equal(aboveFive, header.Where(aboveFive.Contains));
        // After the fixed set, in order.
        Assert.True(Array.IndexOf(header, "ch0_im6_percent") > Array.IndexOf(header, "ch0_noise_percent"));
        Assert.DoesNotContain("ch0_im10_percent", header);

        int im9 = Array.IndexOf(header, "ch0_im9_percent");
        Assert.Equal("0.009", dataLines[1].Split(',')[im9]);
        Assert.Equal("", dataLines[2].Split(',')[im9]);
    }

    /// <summary>
    /// A distortion figure is written to six significant figures, not six decimals. At this
    /// analyzer's level a loopback THD is 1e-4 % and below: six decimals kept two digits of
    /// 0.000091 %, and wrote anything under 5e-7 % as a zero that is not one. The other columns
    /// keep their six decimals.
    /// </summary>
    [Fact]
    public void ExportSweep_ASmallPercentage_KeepsItsSignificantFigures()
    {
        var metrics = SweepMetrics(-1.0);
        metrics["thd_percent"] = 0.0000912345678;
        metrics["h3_percent"] = 3.2e-7;
        var point = new StoredSweepPoint(0, 1000.0, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });

        string csv = CsvExporter.ExportSweep(BuildSweepDetail(), [point]);
        var fields = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Last(l => !l.StartsWith('#')).Split(',');

        Assert.Equal("-1.000000", fields[1]);      // magnitude_db: still six decimals
        Assert.Equal("9.12346E-05", fields[2]);    // thd_percent
        Assert.Equal("3.2E-07", fields[4]);        // d3_percent
        Assert.Equal(0.0000912346, double.Parse(fields[2], System.Globalization.CultureInfo.InvariantCulture), 10);
    }

    /// <summary>
    /// The stored kind decides which axis a sweep's file leads with. A level sweep the stop
    /// threshold ended on its first point has one level, so "does the level vary" -- the rule this
    /// used alone -- exported it as a frequency sweep: freq_hz leading, output and power gone.
    /// </summary>
    /// <summary>
    /// SINAD is THD+N turned over and is not stored: a THD sweep's file computes it from the
    /// <c>thd_n_percent</c> row of the same point, so the CSV and the chart's SINAD axis are one
    /// arithmetic. A point with no THD+N leaves it empty rather than writing an infinity, and an IMD
    /// file has no such column, an IMD point carrying no THD+N.
    /// </summary>
    [Fact]
    public void ExportSweep_WritesSinadFromThdN_AndLeavesItEmptyWhereThereIsNone()
    {
        var withThdN = SweepMetrics(-1.0);
        withThdN["thd_n_percent"] = 0.1;
        var without = SweepMetrics(-1.0).Where(kv => kv.Key != "thd_n_percent").ToDictionary(kv => kv.Key, kv => kv.Value);
        StoredSweepPoint At(int seq, double freqHz, Dictionary<string, double> metrics) =>
            new(seq, freqHz, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = metrics });

        string csv = CsvExporter.ExportSweep(BuildSweepDetail(), [At(0, 100.0, withThdN), At(1, 1000.0, without)]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')).ToArray();
        int sinad = Array.IndexOf(dataLines[0].Split(','), "ch0_sinad_db");

        Assert.True(sinad > 0);
        Assert.Equal(60.0, double.Parse(dataLines[1].Split(',')[sinad], System.Globalization.CultureInfo.InvariantCulture), 6);
        Assert.Equal("", dataLines[2].Split(',')[sinad]);
    }

    [Fact]
    public void ExportSweep_ALevelSweepOfOnePoint_StillLeadsWithTheGeneratorVoltage()
    {
        string csv = CsvExporter.ExportSweep(BuildAmplitudeSweepDetail(), [AmplitudePoint(0, -20.0)]);
        var dataLines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')).ToArray();

        Assert.StartsWith("generator_volt,ch0_output_dbv,ch0_power_w,", dataLines[0]);
        Assert.StartsWith("0.100000,", dataLines[1]);
    }

    [Fact]
    public void IsLevelStepped_FallsBackToTheLevelVaryingForAKindItDoesNotKnow()
    {
        Assert.True(CsvExporter.IsLevelStepped(null, imd: false, [AmplitudePoint(0, -40.0), AmplitudePoint(1, -20.0)]));
        Assert.False(CsvExporter.IsLevelStepped(null, imd: false, [AmplitudePoint(0, -20.0)]));
        Assert.False(CsvExporter.IsLevelStepped("ThdVsFrequency", imd: false, [AmplitudePoint(0, -40.0), AmplitudePoint(1, -20.0)]));
        Assert.True(CsvExporter.IsLevelStepped("ThdVsFrequency", imd: true, [AmplitudePoint(0, -20.0)]));
    }

    private static StoredSweepPoint SweepPoint(int seqIndex, double freqHz) =>
        new(seqIndex, freqHz, new Dictionary<int, IReadOnlyDictionary<string, double>> { [0] = SweepMetrics(-1.0) });

    /// <summary>Metric names as MeasurementSaveService.BuildSweepMetrics writes them.</summary>
    private static Dictionary<string, double> SweepMetrics(double gainDb) => new()
    {
        ["gain_db"] = gainDb,
        ["thd_percent"] = 0.01,
        ["h2_percent"] = 0.008,
        ["h3_percent"] = 0.004,
        ["h4_percent"] = 0.002,
        ["h5_percent"] = 0.001,
        ["d6plus_percent"] = 0.0005,
        ["noise_percent"] = 0.0001,
        ["thd_n_percent"] = 0.02,
        ["snr_db"] = 95.0,
    };

    /// <summary>One level-swept point: the frequency-sweep metrics plus the two that mark the axis.</summary>
    private static StoredSweepPoint AmplitudePoint(int seqIndex, double generatorDbv)
    {
        double volt = Math.Pow(10.0, generatorDbv / 20.0);
        var metrics = SweepMetrics(generatorDbv).ToDictionary(kv => kv.Key, kv => kv.Value);
        metrics["generator_dbv"] = generatorDbv;
        metrics["generator_volt"] = volt;
        metrics["fundamental_dbv"] = generatorDbv;
        metrics["power_watt"] = volt * volt / 8.0;

        return new StoredSweepPoint(seqIndex, 1000.0, new Dictionary<int, IReadOnlyDictionary<string, double>>
        {
            [0] = metrics,
        });
    }

    private static MeasurementDetail BuildAmplitudeSweepDetail() => BuildDetail() with
    {
        Kind = "ThdVsAmplitude",
        MeasurementTypeName = "THD vs amplitude",
        ParamsJson = """{"fixedFreqHz":1000}""",
    };

    private static MeasurementDetail BuildSweepDetail() => BuildDetail() with
    {
        Kind = "ThdVsFrequency",
        MeasurementTypeName = "THD vs frequency",
        ParamsJson = """{"startFreqHz":20}""",
    };

    private static MeasurementDetail BuildDetail() => new(
        ResultId: 1, MeasurementTypeId: 1, ProjectName: "GM70", MeasurementTypeName: "1 kHz THD",
        Kind: "FFTSpectrum",
        Name: "before mod", Notes: "smoke test", TimestampUtc: new DateTimeOffset(2026, 8, 9, 8, 31, 16, TimeSpan.Zero),
        ParamsJson: """{"fftSize":65536}""", CaptureId: 1, SampleRateHz: 48000, FftSize: 65536, Channels: 1,
        InRangeDbv: 0, OutRangeDbv: -2, GenJson: null,
        AvailableChannels: [0], MetricsByChannel: new Dictionary<int, IReadOnlyDictionary<string, double>>());


    /// <summary>
    /// An impedance export is in <b>ohms</b>, not in the dB the rows physically store. Nobody wants a
    /// loudspeaker's impedance in decibels, and a column headed <c>_db</c> holding dB relative to one
    /// ohm would be true and useless.
    /// </summary>
    [Fact]
    public void ExportImpedance_WritesOhmsRatherThanTheDbTheRowsStore()
    {
        // 18.0618 dB relative to 1 ohm is exactly 8 ohms.
        string csv = CsvExporter.ExportImpedance(BuildImpedanceDetail(), [BuildImpedanceTrace()]);
        string[] lines = csv.Split('\n');

        string header = lines.Single(l => l.StartsWith("freq_hz"));
        Assert.Contains("z_min_ohms", header);
        Assert.Contains("z_max_ohms", header);
        Assert.Contains("z_phase_deg", header);
        Assert.Contains("z_coherence", header);
        Assert.DoesNotContain("_db", header);

        // Parsed rather than matched as a substring: the magnitudes are stored as float32, so 8 ohms
        // makes the round trip as 7.999998 and an exact-text assertion would be testing float
        // precision rather than the export.
        Assert.Equal(8.0, Field(lines, "100.", header, "z_min_ohms"), 5);
        Assert.Equal(8.0, Field(lines, "100.", header, "z_max_ohms"), 5);
        Assert.Equal(0.0, Field(lines, "100.", header, "z_phase_deg"), 6);
    }

    /// <summary>
    /// R and X alongside, from the same magnitude and phase. Not extra information — but it is the
    /// form the numbers get used in, and recomputing them in a spreadsheet is where a degrees/radians
    /// slip happens.
    /// </summary>
    [Fact]
    public void ExportImpedance_AlsoWritesResistanceAndReactance()
    {
        string csv = CsvExporter.ExportImpedance(BuildImpedanceDetail(), [BuildImpedanceTrace()]);
        string[] lines = csv.Split('\n');

        string header = lines.Single(l => l.StartsWith("freq_hz"));
        Assert.Contains("z_resistance_ohms", header);
        Assert.Contains("z_reactance_ohms", header);

        // 8 ohms at +45 degrees is 8/sqrt(2) either way.
        double expected = 8.0 / Math.Sqrt(2.0);
        Assert.Equal(expected, Field(lines, "200.", header, "z_resistance_ohms"), 5);
        Assert.Equal(expected, Field(lines, "200.", header, "z_reactance_ohms"), 5);
    }

    /// <summary>
    /// An output-impedance result goes through the impedance exporter: its <c>zout</c> row is an
    /// impedance curve (ohms, R/X columns) and its two gain rows are plain dB, like a calibration
    /// standard's — so the file says what Zout was derived from.
    /// </summary>
    [Fact]
    public void ExportImpedance_WithZoutKind_EmitsOhmsColumns_AndTheGainRowsInDb()
    {
        var detail = BuildDetail() with { Kind = "OutputImpedance", MeasurementTypeName = "Damping factor", ParamsJson = """{"nominalOhms":8}""" };
        // -30 dB relative to 1 ohm is 0.0316 ohm.
        var zout = BuildImpedanceTrace() with { Kind = ResponseTraceKind.OutputImpedance, MagnitudeMinDb = [-30.0f, -30.0f], MagnitudeMaxDb = [-30.0f, -30.0f], PeakDb = -30.0 };
        var loaded = BuildOpenCalTrace() with { Kind = ResponseTraceKind.GainLoad1, MagnitudeMinDb = [28.0f, 28.0f], MagnitudeMaxDb = [28.0f, 28.0f] };
        var open = BuildOpenCalTrace() with { Kind = ResponseTraceKind.GainLoad2, MagnitudeMinDb = [28.034f, 28.034f], MagnitudeMaxDb = [28.034f, 28.034f] };

        string csv = CsvExporter.ExportImpedance(detail, [zout, loaded, open]);
        string[] lines = csv.Split('\n');
        string header = lines.Single(l => l.StartsWith("freq_hz"));

        Assert.Contains("zout_min_ohms", header);
        Assert.Contains("zout_resistance_ohms", header);
        Assert.Contains("gain_load1_min_db", header);
        Assert.Contains("gain_load2_max_db", header);
        Assert.DoesNotContain("gain_load1_min_ohms", header);
        Assert.Equal(0.0316, Field(lines, "100.", header, "zout_max_ohms"), 3);
        Assert.Equal(28.034, Field(lines, "100.", header, "gain_load2_max_db"), 3);
        Assert.Contains("# zout_peak_ohms: 0.031623", csv);
        Assert.Contains("# kind: OutputImpedance", csv);
    }

    /// <summary>
    /// The peak is a resonance, so it is a comment in ohms rather than the dB a response's peak is.
    /// </summary>
    [Fact]
    public void ExportImpedance_HeaderCarriesThePeakInOhmsAndTheParameters()
    {
        string csv = CsvExporter.ExportImpedance(BuildImpedanceDetail(), [BuildImpedanceTrace()]);

        const string prefix = "# z_peak_ohms: ";
        string peak = csv.Split('\n').Single(l => l.StartsWith(prefix))[prefix.Length..];
        Assert.Equal(8.0, double.Parse(peak, CultureInfo.InvariantCulture), 5);

        Assert.Contains("# z_peak_hz: 200.0000", csv);
        Assert.Contains("# kind: Impedance", csv);

        // Without the reference resistor and the calibration none of these numbers can be reproduced.
        Assert.Contains("\"referenceOhms\":100", csv);
    }

    /// <summary>
    /// A calibration standard is a ratio rather than an impedance, so its columns stay in dB and it
    /// gets no R and X. The kind prefix is what keeps the two readable in one table.
    /// </summary>
    [Fact]
    public void ExportImpedance_ACalibrationStandardKeepsItsDbColumns()
    {
        string csv = CsvExporter.ExportImpedance(
            BuildImpedanceDetail(), [BuildImpedanceTrace(), BuildOpenCalTrace()]);

        string header = csv.Split('\n').Single(l => l.StartsWith("freq_hz"));

        Assert.Contains("z_min_ohms", header);
        Assert.Contains("z_open_min_db", header);
        Assert.DoesNotContain("z_open_min_ohms", header);
        Assert.DoesNotContain("z_open_resistance_ohms", header);
    }

    /// <summary>
    /// A run's warning line is kept with its result, and the CSV gives it a header line of its own:
    /// inside params_json is somewhere a spreadsheet reader never looks.
    /// </summary>
    [Fact]
    public void ExportImpedance_WritesTheRunWarningOnItsOwnLine_AndNothingForACleanRun()
    {
        var warned = BuildImpedanceDetail() with
        {
            ParamsJson = """{"referenceOhms":100,"warning":"The sweep starts at 10 Hz rather than 2 Hz."}""",
        };

        Assert.Contains("# warning: The sweep starts at 10 Hz rather than 2 Hz.\n",
            CsvExporter.ExportImpedance(warned, [BuildImpedanceTrace()]));
        Assert.DoesNotContain("# warning:", CsvExporter.ExportImpedance(BuildImpedanceDetail(), [BuildImpedanceTrace()]));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("[1,2]")]
    [InlineData("""{"warning":null}""")]
    [InlineData("""{"warning":"   "}""")]
    [InlineData("""{"warning":3}""")]
    public void RunWarningOf_IsNullForAnythingThatIsNotAWarning(string? paramsJson) =>
        Assert.Null(CsvExporter.RunWarningOf(paramsJson));

    [Fact]
    public void RunWarningOf_ReadsTheKeyWhateverItsCase() =>
        Assert.Equal("w", CsvExporter.RunWarningOf("""{"Warning":"w"}"""));

    [Theory]
    [InlineData("""{"outputBalanced":true}""", true)]
    [InlineData("""{"outputBalanced":false}""", false)]
    [InlineData("""{"outputBalanced":null}""", null)]
    [InlineData("""{}""", null)]
    [InlineData("not json", null)]
    [InlineData(null, null)]
    public void OutputBalancedOf_ReadsTheStoredConnection_AndNothingElse(string? paramsJson, bool? expected) =>
        Assert.Equal(expected, CsvExporter.OutputBalancedOf(paramsJson));

    [Theory]
    [InlineData(null, "16384")]
    [InlineData("not json", "16384")]
    [InlineData("""{"fftSizeMin":16384,"fftSizeMax":16384}""", "16384")]
    [InlineData("""{"fftSizeMin":2048}""", "16384")]
    [InlineData("""{"fftSizeMin":2048,"fftSizeMax":131072}""", "adaptive 2048-131072")]
    [InlineData("""{"FftSizeMin":2048,"FftSizeMax":131072}""", "adaptive 2048-131072")]
    public void FftSizeText_ReadsAnAdaptiveRunsRange_AndOtherwiseTheRowsSize(string? paramsJson, string expected) =>
        Assert.Equal(expected, CsvExporter.FftSizeText(16384, paramsJson));

    [Fact]
    public void ExportImpedance_NoTraces_Throws() =>
        Assert.Throws<ArgumentException>(() => CsvExporter.ExportImpedance(BuildImpedanceDetail(), []));

    /// <summary>
    /// A crosstalk result is response rows under its own kinds and goes through the response
    /// renderer unchanged: the magnitude columns are the crosstalk in dB, one curve per direction,
    /// and the (meaningless, zero) bandwidth comments are carried like any response trace's.
    /// </summary>
    [Fact]
    public void ExportResponse_WithCrosstalkKinds_EmitsXtalkColumns()
    {
        var detail = BuildDetail() with { Kind = "Crosstalk", MeasurementTypeName = "Crosstalk", ParamsJson = """{"direction":"Both"}""" };
        string csv = CsvExporter.ExportResponse(detail, [BuildCrosstalkTrace(ResponseTraceKind.CrosstalkLeftToRight, -70f), BuildCrosstalkTrace(ResponseTraceKind.CrosstalkRightToLeft, -80f)]);
        string[] lines = csv.Split('\n');

        string header = lines.Single(l => l.StartsWith("freq_hz"));
        Assert.Equal(
            "freq_hz,xtalk_l2r_min_db,xtalk_l2r_max_db,xtalk_l2r_phase_deg,xtalk_l2r_coherence,xtalk_r2l_min_db,xtalk_r2l_max_db,xtalk_r2l_phase_deg,xtalk_r2l_coherence",
            header);
        Assert.Equal(-70.0, Field(lines, "100.", header, "xtalk_l2r_max_db"), 3);
        Assert.Equal(-80.0, Field(lines, "100.", header, "xtalk_r2l_max_db"), 3);
        Assert.Contains("# xtalk_l2r_peak_db: -70.0000", csv);
        Assert.Contains("# kind: Crosstalk", csv);
    }

    /// <summary>
    /// The delays are written in microseconds, per trace, only when the row carries them: a row
    /// saved before migration 012 has none and gets no columns rather than empty ones.
    /// </summary>
    [Fact]
    public void ExportResponse_WritesDelayColumnsInMicroseconds()
    {
        var gain = BuildCrosstalkTrace(ResponseTraceKind.Gain, 0f) with
        {
            GroupDelayS = [2.083e-3f, 12.5e-6f],
            PhaseDelayS = [2.100e-3f, -3.0e-6f],
        };

        string csv = CsvExporter.ExportResponse(BuildDetail() with { Kind = "FrequencyResponse" }, [gain]);
        string[] lines = csv.Split('\n');
        string header = lines.Single(l => l.StartsWith("freq_hz"));

        Assert.Equal("freq_hz,gain_min_db,gain_max_db,gain_phase_deg,gain_coherence,gain_group_delay_us,gain_phase_delay_us", header);
        Assert.Equal(2083.0, Field(lines, "100.", header, "gain_group_delay_us"), 2);
        Assert.Equal(12.5, Field(lines, "200.", header, "gain_group_delay_us"), 2);
        Assert.Equal(-3.0, Field(lines, "200.", header, "gain_phase_delay_us"), 2);
    }

    [Fact]
    public void ExportResponse_OmitsDelayColumnsForARowThatNeverRecordedThem()
    {
        var left = BuildCrosstalkTrace(ResponseTraceKind.Left, -20f);
        var gain = BuildCrosstalkTrace(ResponseTraceKind.Gain, 0f) with { GroupDelayS = [1e-6f, 1e-6f], PhaseDelayS = [1e-6f, 1e-6f] };

        string csv = CsvExporter.ExportResponse(BuildDetail() with { Kind = "FrequencyResponse" }, [left, gain]);
        string header = csv.Split('\n').Single(l => l.StartsWith("freq_hz"));

        Assert.Equal(
            "freq_hz,left_min_db,left_max_db,left_phase_deg,left_coherence,gain_min_db,gain_max_db,gain_phase_deg,gain_coherence,gain_group_delay_us,gain_phase_delay_us",
            header);
        Assert.Equal(1.0, Field(csv.Split('\n'), "100.", header, "gain_group_delay_us"), 3);
    }

    private static StoredResponseTrace BuildCrosstalkTrace(string kind, float db) =>
        new(kind, StartHz: 100.0, EndHz: 200.0,
            PeakDb: db, PeakHz: 100.0,
            new ResponseBandwidth(0, 0, false, false), new ResponseBandwidth(0, 0, false, false),
            FreqHz: [100.0f, 200.0f],
            MagnitudeMinDb: [db, db],
            MagnitudeMaxDb: [db, db],
            PhaseDeg: [0.0f, 0.0f],
            Coherence: [1.0f, 1.0f]);

    /// <summary>One named column of the row starting with <paramref name="rowPrefix"/>, by header position.</summary>
    private static double Field(string[] lines, string rowPrefix, string header, string column)
    {
        int index = Array.IndexOf(header.Split(','), column);
        Assert.True(index >= 0, $"no column named {column} in: {header}");

        string row = lines.First(l => l.StartsWith(rowPrefix));
        return double.Parse(row.Split(',')[index], CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// The one thing a reader cannot get wrong by accident, and the reason
    /// <c>impulse_result.peak_index</c> is stored at all: a band-limited impulse rings on both sides
    /// of its peak, so the samples before it must read as negative time. A renderer that started the
    /// clock at index 0 would report every bit of that pre-ringing as post-ringing.
    /// </summary>
    [Fact]
    public void ExportImpulse_TimesEverySampleFromThePeak_SoPreRingingIsNegative()
    {
        string csv = CsvExporter.ExportImpulse(BuildImpulseDetail(), BuildImpulseResult());
        string[] lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        string[] data = lines.Where(l => !l.StartsWith('#')).ToArray();

        Assert.Equal("time_ms,left_volts", data[0]);

        // Five samples at 48 kHz with the peak at index 2: -2, -1, 0, +1, +2 sample periods, i.e.
        // 1/48 ms apart.
        Assert.Equal(5, data.Length - 1);
        Assert.Equal(-2.0 / 48.0, Field(data, "-0.0416", data[0], "time_ms"), 6);
        Assert.Equal(0.0, Field(data, "0.000000", data[0], "time_ms"), 9);

        // The peak sample itself, at t = 0.
        Assert.Equal(1.0, Field(data, "0.000000", data[0], "left_volts"), 6);
    }

    /// <summary>
    /// The settings a gated impulse cannot be interpreted without — the gate, the reference it was
    /// taken against and the resolution it leaves — are properties of the whole curve, so they are
    /// header comments rather than columns, the way the response export's corners are.
    /// </summary>
    [Fact]
    public void ExportImpulse_HeaderCarriesTheGateTheReferenceAndTheResolution()
    {
        string csv = CsvExporter.ExportImpulse(BuildImpulseDetail(), BuildImpulseResult());

        Assert.Contains("# kind: ImpulseResponse", csv);
        Assert.Contains("# left_gate_pre_ms: 1.0000", csv);
        Assert.Contains("# left_gate_post_ms: 10.0000", csv);
        Assert.Contains("# left_gate_window: Hann", csv);
        Assert.Contains("# left_resolution_limit_hz: 90.9091", csv);
        Assert.Contains("# left_reference_mode: RightChannel", csv);
        Assert.Contains("# left_peak_index: 2", csv);
        Assert.Contains("# left_latency_samples: 12.5000", csv);
        Assert.Contains("# params_json:", csv);
    }

    /// <summary>
    /// The policy every other renderer here follows for a field that was never recorded: omitted,
    /// not written empty. A measurement against the synthetic chirp removed no delay, and a blank
    /// <c>latency_samples</c> would read as "zero samples", which is a measurement it never made.
    /// </summary>
    [Fact]
    public void ExportImpulse_WithNoMeasuredReference_OmitsTheLatencyRatherThanWritingItEmpty()
    {
        var result = BuildImpulseResult(latencySamples: null, referenceName: null);

        string csv = CsvExporter.ExportImpulse(BuildImpulseDetail(), result);

        Assert.DoesNotContain("latency_samples", csv);
        Assert.DoesNotContain("reference_name", csv);
    }

    /// <summary>
    /// Long format, one row per (order, point), because each order has its own grid: the k-th
    /// harmonic is only observable for fundamentals up to the sweep's end over k, so the curves are
    /// genuinely different lengths. Columns side by side would need the shortest grid and would
    /// throw away the top of every lower order.
    /// </summary>
    [Fact]
    public void ExportImpulseHarmonics_IsLongFormat_SoOrdersMayHaveDifferentLengths()
    {
        string csv = CsvExporter.ExportImpulseHarmonics(BuildImpulseDetail(), BuildImpulseResult());
        string[] lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        string[] data = lines.Where(l => !l.StartsWith('#')).ToArray();

        Assert.Equal("order,fundamental_hz,level_dbc", data[0]);

        // H2 has three points and H3 two, which is the whole point of the shape.
        Assert.Equal(3, data.Count(l => l.StartsWith("2,")));
        Assert.Equal(2, data.Count(l => l.StartsWith("3,")));

        // Orders ascending, whatever order the rows came back in.
        Assert.StartsWith("2,", data[1]);
        Assert.StartsWith("3,", data[4]);

        // Per order, and not derivable from the rows: where that harmonic stopped being observable.
        Assert.Contains("# h2_upper_valid_hz: 10000.0000", csv);
        Assert.Contains("# h3_upper_valid_hz: 6666.0000", csv);
    }

    [Fact]
    public void ExportImpulse_WithNothingMeasured_IsRejectedRatherThanWritingAnEmptyTable()
    {
        var empty = new StoredImpulseResult([], []);

        Assert.Throws<ArgumentException>(() => CsvExporter.ExportImpulse(BuildImpulseDetail(), empty));
        Assert.Throws<ArgumentException>(() => CsvExporter.ExportImpulseHarmonics(BuildImpulseDetail(), empty));
    }

    [Fact]
    public void ExportImpulse_WritesTheDecayToNineSignificantFigures_NotNineDecimals()
    {
        // A decay's tail is microvolts and below. As F9 these two samples were written as
        // 0.000000123 and 0.000000000 -- the second a decay reaching the floor, read back as zero.
        var result = BuildImpulseResult() with
        {
            Impulses =
            [
                BuildImpulseResult().Impulses[0] with { Ir = [-0.01f, 0.25f, 1.0f, 1.23456e-7f, 4.5e-11f] },
            ],
        };

        string csv = CsvExporter.ExportImpulse(BuildImpulseDetail(), result);
        string[] data = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries).Where(l => !l.StartsWith('#')).ToArray();

        double tail1 = double.Parse(data[4].Split(',')[1], CultureInfo.InvariantCulture);
        double tail2 = double.Parse(data[5].Split(',')[1], CultureInfo.InvariantCulture);
        Assert.Equal(1.23456e-7, tail1, 1e-7 * 1e-5);
        Assert.Equal(4.5e-11, tail2, 1e-11 * 1e-5);
    }

    private static MeasurementDetail BuildImpulseDetail() => BuildDetail() with
    {
        Kind = "ImpulseResponse",
        MeasurementTypeName = "Driver impulse",
        ParamsJson = """{"gatePreMs":1,"gatePostMs":10}""",
    };

    /// <summary>
    /// Five samples with the peak in the middle, so the time column has to run negative; two
    /// harmonic curves of deliberately different lengths.
    /// </summary>
    private static StoredImpulseResult BuildImpulseResult(
        double? latencySamples = 12.5, string? referenceName = "bench loopback") =>
        new(
            [
                new StoredImpulseTrace(
                    ImpulseTraceKind.Left, SampleRateHz: 48000.0, PeakIndex: 2, PeakVolts: 1.0,
                    GatePreMs: 1.0, GatePostMs: 10.0, GateWindow: "Hann", ResolutionLimitHz: 90.9091,
                    ReferenceMode: "RightChannel", ReferenceName: referenceName,
                    LatencySamples: latencySamples,
                    Ir: [-0.01f, 0.25f, 1.0f, 0.25f, -0.01f]),
            ],
            [
                new StoredHarmonicCurve(
                    Order: 3, UpperValidHz: 6666.0, FundamentalHz: [100.0f, 200.0f], LevelDbc: [-80.0f, -82.0f]),
                new StoredHarmonicCurve(
                    Order: 2, UpperValidHz: 10000.0,
                    FundamentalHz: [100.0f, 200.0f, 400.0f], LevelDbc: [-60.0f, -62.0f, -64.0f]),
            ]);

    private static MeasurementDetail BuildImpedanceDetail() => BuildDetail() with
    {
        Kind = "Impedance",
        MeasurementTypeName = "Woofer impedance",
        ParamsJson = """{"referenceOhms":100,"openCal":null}""",
    };

    /// <summary>Two columns: 8 ohms purely resistive, then 8 ohms at +45 degrees.</summary>
    private static StoredResponseTrace BuildImpedanceTrace()
    {
        const float eightOhmsDb = 18.061799f;
        return new StoredResponseTrace(
            ResponseTraceKind.Impedance, StartHz: 100.0, EndHz: 200.0,
            PeakDb: 18.061799, PeakHz: 200.0,
            new ResponseBandwidth(0, 0, false, false), new ResponseBandwidth(0, 0, false, false),
            FreqHz: [100.0f, 200.0f],
            MagnitudeMinDb: [eightOhmsDb, eightOhmsDb],
            MagnitudeMaxDb: [eightOhmsDb, eightOhmsDb],
            PhaseDeg: [0.0f, 45.0f],
            Coherence: [1.0f, 1.0f]);
    }

    private static StoredResponseTrace BuildOpenCalTrace() =>
        new(ResponseTraceKind.ImpedanceOpen, StartHz: 100.0, EndHz: 200.0,
            PeakDb: 0.0, PeakHz: 100.0,
            new ResponseBandwidth(0, 0, false, false), new ResponseBandwidth(0, 0, false, false),
            FreqHz: [100.0f, 200.0f],
            MagnitudeMinDb: [0.0f, 0.0f],
            MagnitudeMaxDb: [0.0f, 0.0f],
            PhaseDeg: [0.0f, 0.1f],
            Coherence: [1.0f, 1.0f]);

    private static StoredSpectrum BuildSpectrum(int channel, int binCount)
    {
        var dbv = new double[binCount];
        Array.Fill(dbv, -100.0);
        return new StoredSpectrum(
            channel, WindowType.Hann, S1: 32768.0, S2: 24576.0, EnbwHz: 1.098,
            BinSizeHz: 48000.0 / 65536.0, SpectrumNorm.Amplitude, dbv);
    }
}
