using System.Buffers.Binary;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http.Json;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Tonebench.App.Endpoints;
using Tonebench.App.Streaming;
using Tonebench.App.Services;
using Tonebench.Data;
using Tonebench.Dsp;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// The LTspice simulation import, end to end: a synthesized <c>.raw</c> in, a stored measurement
/// result out.
///
/// <para>The anchor is
/// <see cref="Import_OfAToneWithOnePerCentSecondHarmonic_ReadsThdOfOnePerCent"/>. It is the same
/// golden case the live analysis path has to satisfy (CLAUDE.md's "Fundamental + 1% H2 -> THD reads
/// 1.000%"), asserted through the parser, the uniform regrid, the anti-alias decimation, the
/// analysis and the database -- so the one number that matters cannot be quietly wrong at any step
/// in between.</para>
/// </summary>
public class SimulationImportServiceTests : IDisposable
{
    private const double NativeRateHz = 1_000_000.0;
    private const int Points = 95_000;      // 95 ms at 1 us, the reference run's own shape
    private const double FundamentalHz = 1_000.0;

    private readonly string _dir = Directory.CreateTempSubdirectory("tonebench-sim-").FullName;

    public void Dispose()
    {
        try
        {
            Directory.Delete(_dir, recursive: true);
        }
        catch (IOException)
        {
        }
        GC.SuppressFinalize(this);
    }

    [Fact]
    public async Task Import_OfAToneWithOnePerCentSecondHarmonic_ReadsThdOfOnePerCent()
    {
        string raw = WriteTransient("thd.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            double thd = detail.MetricsByChannel[0]["thd_percent"];
            double fundamental = detail.MetricsByChannel[0]["fundamental_hz"];

            Assert.Equal(1.0, thd, 0.01);
            Assert.Equal(FundamentalHz, fundamental, 12.0); // within one bin of a 10.5 Hz grid
        });
    }

    /// <summary>
    /// The level offset is applied at analysis time, which is what makes it changeable later. It
    /// must move the measured level by exactly itself and leave the distortion alone -- it is a
    /// claim about the probe, not about the circuit.
    /// </summary>
    [Fact]
    public async Task Import_WithALevelOffset_MovesTheLevelByExactlyThatAndLeavesThdAlone()
    {
        string raw = WriteTransient("offset.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long plain = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);
            long shifted = await ImportOneAsync(h.Import, 
                typeId, Request(raw, levelOffsetDb: -20.0, name: "shifted"), CancellationToken.None);

            var a = (await h.Measurements.GetResultAsync(plain, CancellationToken.None))!.MetricsByChannel[0];
            var b = (await h.Measurements.GetResultAsync(shifted, CancellationToken.None))!.MetricsByChannel[0];

            Assert.Equal(a["fundamental_dbv"] - 20.0, b["fundamental_dbv"], 0.001);
            Assert.Equal(a["thd_percent"], b["thd_percent"], 0.0001);
        });
    }

    /// <summary>
    /// A tube plate node carries its operating point -- a few hundred volts under a signal of a
    /// few -- and both halves of handling that are measured rather than assumed.
    ///
    /// <para>Left on, the DC leaks out of any window far enough to swamp the bottom of the
    /// measurement band: the same capture reads <b>THD+N 8373 % and SNR -38.5 dB</b>, which is
    /// arithmetically correct and describes nothing anyone wants to know. And because f32 precision
    /// is relative to the largest value present, storing the rail costs the signal its resolution:
    /// the distortion floor goes from <b>0.00000029 % to 0.00015 %</b>, a factor of 517, which is
    /// why the mean comes off before the quantisation rather than after it.</para>
    /// </summary>
    [Fact]
    public async Task Import_OfATraceOnALargeDcRail_RemovesTheRailAndStillMeasuresTheSignal()
    {
        var onRail = Tone(h2: 0.01);
        for (int i = 0; i < onRail.Length; i++)
            onRail[i] += 300.0;

        string raw = WriteTransient("plate.raw", onRail);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            var m = detail.MetricsByChannel[0];

            // The signal is measured as if it sat around zero.
            Assert.Equal(1.0, m["thd_percent"], 0.01);
            Assert.Equal(-3.01, m["fundamental_dbv"], 0.05);

            // And the noise figures mean something again -- they are nowhere near the 8373 % and
            // -38.5 dB the rail produced.
            Assert.InRange(m["thd_n_percent"], 0.0, 5.0);
            Assert.InRange(m["snr_db"], 20.0, 200.0);

            // The operating point is recorded rather than discarded.
            var simulation = Deserialize(detail.ParamsJson).Simulation!;
            Assert.Equal(300.0, Assert.Single(simulation.RemovedDcV!), 0.001);
        });
    }

    [Fact]
    public async Task Import_OfBothChannels_StoresTwoSpectraAndTwoSetsOfMetrics()
    {
        string raw = WriteTransient("stereo.raw", Tone(h2: 0.01), Tone(h2: 0.05));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, 
                typeId, Request(raw, rightTraceIndex: 2), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal([0, 1], detail.AvailableChannels);
            Assert.Equal(1.0, detail.MetricsByChannel[0]["thd_percent"], 0.01);
            Assert.Equal(5.0, detail.MetricsByChannel[1]["thd_percent"], 0.05);
        });
    }

    /// <summary>
    /// QSpice writes the same container as LTspice, and a <c>.qraw</c> has to import exactly as a
    /// <c>.raw</c> does. Three differences, all measured on real QSpice files and all reproduced by
    /// this fixture: the header is plain ASCII rather than UTF-16; there is an <c>Abscissa:</c>
    /// line and a block of <c>.param</c>/<c>.alias</c> lines LTspice never writes; and -- the one
    /// that matters -- <b>every column is float64 while the flags say only <c>real</c></b>, so a
    /// reader that trusts the <c>double</c> flag takes each value from four bytes into the wrong
    /// field and hands back plausible-looking nonsense.
    /// </summary>
    [Fact]
    public async Task Import_OfAQSpiceFile_ReadsItExactlyAsAnLtspiceOne()
    {
        string raw = WriteTransient("AudioAmp.qraw", Tone(h2: 0.01), qspice: true);

        await WithHarnessAsync(async h =>
        {
            var info = h.Import.Inspect(raw);
            Assert.Equal("Transient Analysis", info.Plotname);
            Assert.Equal(["V(out)"], info.Traces.Select(t => t.Name));

            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal(1.0, detail.MetricsByChannel[0]["thd_percent"], 0.01);
            Assert.Equal(MeasurementSource.Simulation, detail.Source);
        });
    }

    /// <summary>
    /// A simulator left to choose its own steps takes picosecond ones through an edge and tens of
    /// microseconds through a quiet stretch -- measured on QSpice's own AudioAmp example, 6.25 ps
    /// against 42.5 us, seven orders of magnitude apart. Resampling at 1/median there is 160 GHz,
    /// i.e. sixteen billion samples for a tenth of a second: an allocation that cannot succeed, for
    /// detail a hundred thousand times above the audio band. The rate is bounded against the
    /// <i>coarsest</i> step instead.
    /// </summary>
    [Fact]
    public void ResampleRate_OnAnAdaptiveRun_IsBoundedByTheCoarsestStepRatherThanTheMedian()
    {
        var axis = new TimeAxis(
            StartS: 0.0, EndS: 0.1,
            MinStepS: 2.05e-12, MedianStepS: 6.25e-12, MaxStepS: 42.5e-6,
            IsMonotonic: true, FirstNonMonotonicIndex: -1);

        Assert.Equal(160e9, axis.NativeRateHz, 1e9);   // what the median alone would ask for
        Assert.True(axis.IsAdaptive(20_000.0));

        double rate = axis.ResampleRateHz(20_000.0);
        Assert.InRange(rate, 1e6, 2e6);                // 64 / 42.5 us
        Assert.InRange(rate * 0.1, 0, 5e6);            // and an affordable sample count

        // A uniform run is untouched: 1 us steps stay at 1 MHz.
        var uniform = axis with { MinStepS = 1e-6, MedianStepS = 1e-6, MaxStepS = 1e-6 };
        Assert.Equal(1e6, uniform.ResampleRateHz(20_000.0), 1.0);
        Assert.False(uniform.IsAdaptive(20_000.0));
    }

    /// <summary>
    /// The refusal that earns its place. Measured on a real run saved without
    /// <c>.options plotwinsize=0</c>: 5.7 % of the points survive and THD reads 0.626 % against a
    /// true 0.378 %. It does not look broken, it looks like a worse amplifier -- so the message has
    /// to name the directive rather than let a plausible number through.
    /// </summary>
    [Fact]
    public void Inspect_OfACompressedRun_IsRefusedAndNamesTheDirective()
    {
        // 95 ms in 1600 points, with the worst gap at 537 us -- the real compressed file's shape.
        string raw = WriteTransient("compressed.raw", Tone(h2: 0.0), compressed: true);

        WithService(service =>
        {
            var ex = Assert.Throws<FormatException>(() => service.Inspect(raw));
            Assert.Contains("plotwinsize", ex.Message, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("too coarsely sampled", ex.Message, StringComparison.OrdinalIgnoreCase);
        });
    }

    // ---- stepped runs ----

    /// <summary>
    /// A `.step`ped transient holds one run per step with the time axis restarting at each, and the
    /// runs need not be the same length — measured, 5353 / 5682 / 5964 points from one
    /// `.step param freq 1k 3k 1k`. The header's own `stepped` flag is what says it is one.
    /// </summary>
    [Fact]
    public void Inspect_OfASteppedTransient_ListsEveryRun()
    {
        string raw = WriteSteppedTransient("stepped-tones.raw", [1_000.0, 2_000.0, 3_000.0], h2: 0.01);

        WithService(service =>
        {
            var info = service.Inspect(raw);

            Assert.Equal(3, info.Sweeps.Count);
            Assert.All(info.Sweeps, sw => Assert.Equal(30_000, sw.PointCount));
            Assert.Equal([0, 30_000, 60_000], info.Sweeps.Select(sw => sw.FirstPoint));

            // The file's own figures describe the first run, not the concatenation -- a duration of
            // three runs would read as three times the resolution this measurement actually has.
            Assert.Equal(30_000, info.PointCount);
            // The last sample of 30 000 at 1 us sits at 29.999 ms, not 30 -- the run is one step
            // shorter than its point count suggests, which is what DurationS has to mean.
            Assert.Equal(0.029999, info.EndTimeS, 1e-9);
            Assert.Contains(info.Warnings, w => w.Contains("3 runs", StringComparison.Ordinal));
        });
    }

    /// <summary>
    /// On an FFT measurement each run becomes a spectrum of its own, and each one measures its own
    /// tone — which is the thing that proves the runs were cut apart rather than analysed as one
    /// long record with three tones in it.
    /// </summary>
    [Fact]
    public async Task Import_OfASteppedTransient_MakesOneResultPerRun()
    {
        string raw = WriteSteppedTransient("stepped-each.raw", [1_000.0, 2_000.0, 3_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            var ids = await h.Import.ImportAsync(typeId, Request(raw, name: "amp"), CancellationToken.None);

            Assert.Equal(3, ids.Count);

            var measured = new List<double>();
            foreach (long id in ids)
            {
                var detail = (await h.Measurements.GetResultAsync(id, CancellationToken.None))!;
                measured.Add(detail.MetricsByChannel[0]["fundamental_hz"]);
                Assert.Equal(1.0, detail.MetricsByChannel[0]["thd_percent"], 0.02);
            }

            Assert.Equal([1_000.0, 2_000.0, 3_000.0], measured.Select(f => Math.Round(f / 100.0) * 100.0));
        });
    }

    /// <summary>
    /// The one this exists for: a tone stepped across the band <i>is</i> a THD-vs-frequency
    /// measurement written in another form, so it becomes one sweep result rather than a stack of
    /// spectra to compare by eye.
    ///
    /// <para>Each point's x is the fundamental the analysis located, which is why no `.log` is
    /// needed and why a QSpice run (which writes none) works identically. 1 % of second harmonic
    /// reads 1.000 % THD at every point — the same golden figure the single-run import is held to,
    /// now asserted through the sweep's own stored shape.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_OfASteppedTransient_IsOnePointPerRunAtItsOwnTone()
    {
        string raw = WriteSteppedTransient("sweep.raw", [1_000.0, 2_000.0, 4_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            long resultId = (await h.Import.ImportSweepAsync(
                typeId, Request(raw, name: "simulated sweep"), CancellationToken.None)).ResultId;

            var points = await h.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);

            Assert.Equal(3, points.Count);
            Assert.Equal([0, 1, 2], points.Select(p => p.SeqIndex));
            Assert.Equal(
                [1_000.0, 2_000.0, 4_000.0],
                points.Select(p => Math.Round(p.FreqHz / 100.0) * 100.0));

            foreach (var point in points)
            {
                var metrics = point.MetricsByChannel[0];
                Assert.Equal(1.0, metrics["thd_percent"], 0.02);
                Assert.Equal(100.0 * 0.01, metrics["h2_percent"], 0.02);
                Assert.Equal(point.FreqHz, metrics["fundamental_hz"], point.FreqHz * 1e-3);

                // A simulation has no generator, so the gain is 0 dB rather than a figure derived
                // from a level that does not exist.
                Assert.Equal(0.0, metrics["gain_db"], 1e-9);
            }

            // The points carry their own spectra, so clicking one on the sweep chart shows what it
            // was measured from -- the same capture_preview rows a measured sweep writes.
            Assert.NotNull(points[0].PreviewsByChannel);
            Assert.True(points[0].PreviewsByChannel![0].ContainsKey("fft"));
        });
    }

    /// <summary>
    /// The level axis: a `.step` over the source's amplitude is a THD-vs-amplitude measurement
    /// written in another form, exactly as a tone step is a THD-vs-frequency one. Asked for
    /// 2026-10-19 with a real 46-step EL84 run in hand.
    ///
    /// <para>Each point sits at its own measured level, and <b>the drive trace is the x axis
    /// rather than a second channel</b>: an amplitude sweep's x is the level going in, so a second
    /// trace is read as that and no right-hand curve is stored. Here the fixture's drive is half
    /// the output, so a point's gain reads 6.02 dB and the points march up the ladder they were
    /// stepped along.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_AlongTheLevelAxis_IsOnePointPerRunAtItsOwnDriveLevel()
    {
        // Four octaves of drive, which is a span no component step could counterfeit.
        string raw = WriteSteppedAmplitude("levels.raw", [0.05, 0.1, 0.2, 0.4]);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync("ThdVsAmplitude");
            long resultId = (await h.Import.ImportSweepAsync(
                typeId, Request(raw, rightTraceIndex: 2, name: "level sweep") with
                {
                    SweepAxis = SimulationSweepAxis.Amplitude,
                    LoadOhms = 8.0,
                },
                CancellationToken.None)).ResultId;

            var points = await h.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);
            Assert.Equal(4, points.Count);

            // One channel: the drive trace was read as the x axis, not stored as a curve.
            Assert.All(points, p => Assert.Single(p.MetricsByChannel));

            double[] generator = [.. points.Select(p => p.MetricsByChannel[0]["generator_dbv"])];
            double[] measured = [.. points.Select(p => p.MetricsByChannel[0]["fundamental_dbv"])];

            // The drive ladder, in order, read off the drive node itself: 0.05 V peak is
            // -29.03 dBV rms, and each step doubles it.
            Assert.Equal(-29.03, generator[0], 0.05);
            for (int i = 1; i < generator.Length; i++)
                Assert.Equal(6.02, generator[i] - generator[i - 1], 0.05);

            // The DUT's own gain, which is what makes the two ladders different curves.
            for (int i = 0; i < measured.Length; i++)
                Assert.Equal(6.02, measured[i] - generator[i], 0.05);

            // Distortion that grows with level is the whole point of the measurement: the fixture's
            // second harmonic is proportional to the output, so each doubling doubles the THD.
            double[] thd = [.. points.Select(p => p.MetricsByChannel[0]["thd_percent"])];
            for (int i = 1; i < thd.Length; i++)
                Assert.Equal(2.0, thd[i] / thd[i - 1], 0.05);

            // The power axis needs the load the screen was set to; without it the chart drops the
            // points on a log scale rather than drawing them at zero watts.
            double[] watts = [.. points.Select(p => p.MetricsByChannel[0]["power_watt"])];
            Assert.All(watts, w => Assert.True(w > 0.0));
            // Power goes as the square, so a doubled level is four times the watts.
            Assert.Equal(4.0, watts[^1] / watts[^2], 0.1);

            var stored = JsonSerializer.Deserialize<ThdVsAmplitudeParameters>(
                (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!.ParamsJson!,
                SerializerOptionsForTest)!;
            Assert.Equal(8.0, stored.LoadOhms);
            Assert.False(stored.ProcessRight);
            Assert.Equal(FundamentalHz, stored.FixedFreqHz, 1.0);
            Assert.NotNull(stored.Simulation);
            Assert.Equal(raw, stored.Simulation!.Source.Path);
        });
    }

    /// <summary>
    /// The level axis' own counterpart of the "no sweep here" refusal: a `.step` over a component
    /// value plays every run at the same drive, so the points would stack on one x.
    ///
    /// <para>The <i>span</i> rather than pairwise distinctness, deliberately — an amplifier
    /// compressing at the top of its range really does deliver two steps at nearly the same level,
    /// and refusing that would throw away the most interesting point of the curve.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_AlongTheLevelAxis_WhenNothingSteppedTheLevel_SaysSoRatherThanStoringIt()
    {
        string raw = WriteSteppedAmplitude("flat.raw", [0.2, 0.2, 0.2]);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync("ThdVsAmplitude");
            var ex = await Assert.ThrowsAsync<FormatException>(
                () => h.Import.ImportSweepAsync(
                    typeId,
                    Request(raw, rightTraceIndex: 2) with { SweepAxis = SimulationSweepAxis.Amplitude },
                    CancellationToken.None));

            Assert.Contains("same level", ex.Message, StringComparison.Ordinal);
            Assert.Contains("FFT analysis measurement", ex.Message, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// Without a drive trace the output axes still work — which is the common case, since a power
    /// amplifier's distortion is quoted against its output — and the input-voltage axis repeats
    /// the output rather than claiming a drive level the file does not hold.
    /// </summary>
    [Fact]
    public async Task ImportSweep_AlongTheLevelAxis_WithNoDriveTrace_StillStepsTheOutput()
    {
        string raw = WriteSteppedAmplitude("noDrive.raw", [0.05, 0.1, 0.2, 0.4]);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync("ThdVsAmplitude");
            long resultId = (await h.Import.ImportSweepAsync(
                typeId, Request(raw) with { SweepAxis = SimulationSweepAxis.Amplitude }, CancellationToken.None)).ResultId;

            var points = await h.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);
            Assert.Equal(4, points.Count);

            double[] measured = [.. points.Select(p => p.MetricsByChannel[0]["fundamental_dbv"])];
            for (int i = 1; i < measured.Length; i++)
                Assert.Equal(6.02, measured[i] - measured[i - 1], 0.05);

            // Gain 0 dB: the generator level is the measured one, so the input-voltage axis is the
            // output axis over again rather than a fabricated drive.
            Assert.All(points, p => Assert.Equal(0.0, p.MetricsByChannel[0]["gain_db"], 0.01));
        });
    }

    /// <summary>
    /// <b>A run is a sweep point by construction; the frequency is a reading.</b> Two runs can
    /// read the same one, and grouping the points by frequency then builds a capture holding two
    /// points per channel — which surfaces as "UNIQUE constraint failed: capture_preview" from the
    /// save, long after the import, naming nothing the user did.
    ///
    /// <para>Grouping by run is what makes that shape impossible. The later of the two is then
    /// <i>left out</i> rather than the import refused: two runs on one x are one point, and at the
    /// bottom of a `.step oct param freq 10 40k 5` the steps are 1.5 Hz apart where a 200 ms run's
    /// bins are 5 Hz — a resolution limit, not a mistake (Joost, 2026-10-19). What was dropped
    /// comes back with the result.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_WhereTwoRunsReadTheSameFrequency_LeavesTheLaterOneOut()
    {
        // Three runs, two of them genuinely at the same tone: the shape that used to crash, and
        // then refused.
        string raw = WriteSteppedTransient("collide.raw", [1_000.0, 2_000.0, 1_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            var imported = await h.Import.ImportSweepAsync(typeId, Request(raw), CancellationToken.None);

            var points = await h.Measurements.GetSweepPointsAsync(imported.ResultId, CancellationToken.None);
            Assert.Equal(2, points.Count);
            Assert.Equal([1_000.0, 2_000.0], points.Select(p => Math.Round(p.FreqHz / 100.0) * 100.0));

            Assert.Contains("step 3 of 3", imported.Note, StringComparison.Ordinal);
            Assert.Contains("same frequency", imported.Note, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// A run with no tone in it cannot be a sweep point, and is <i>left out</i> rather than
    /// refusing the whole import — with every one of them named afterwards, not just the first the
    /// loop reached.
    ///
    /// <para>A silent run is the unambiguous case — a step where the circuit produced nothing. The
    /// subtler one is a tone the analysis could not lock onto: SNR is the located fundamental
    /// against everything else in the band, so at or below 0 dB something louder is in there and
    /// the wrong thing was picked. Measured on the run that prompted that check, a 50 Hz step read
    /// at a 200 Hz search floor: <c>-86.07 dBV, SNR -95.4 dB</c> at 250 Hz.</para>
    ///
    /// <para>Refusing over them was reported 2026-10-19: a `.step` past the band's top takes every
    /// run up there with it — six of the reported file's sixty-one — and the import threw away the
    /// fifty-five that were good, naming one of the six, in a message that rendered above the fold
    /// of a dialog 1300 px tall.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_WithRunsThatHaveNoTone_LeavesThemOutAndNamesThemAll()
    {
        // Two silent steps, not adjacent, so "all of them" cannot be mistaken for "the first two".
        string raw = WriteSteppedTransient("silent-two.raw", [1_000.0, 0.0, 3_000.0, 0.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            var imported = await h.Import.ImportSweepAsync(typeId, Request(raw), CancellationToken.None);

            var points = await h.Measurements.GetSweepPointsAsync(imported.ResultId, CancellationToken.None);
            Assert.Equal(2, points.Count);
            Assert.Equal([1_000.0, 3_000.0], points.Select(p => Math.Round(p.FreqHz / 100.0) * 100.0));

            Assert.Contains("Left out 2 of the 4 runs", imported.Note, StringComparison.Ordinal);
            Assert.Contains("step 2 of 4", imported.Note, StringComparison.Ordinal);
            Assert.Contains("step 4 of 4", imported.Note, StringComparison.Ordinal);
            Assert.Contains("no tone inside the measurement band", imported.Note, StringComparison.Ordinal);
            // The band it means, in figures a reader writes rather than G4's "2E+04".
            Assert.Contains("20 kHz", imported.Note, StringComparison.Ordinal);
            Assert.DoesNotContain("E+0", imported.Note, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// A run whose tone is above the band is the commonest case of that, and the note travels with
    /// the result as well as back to the dialog: a stored sweep that is not the whole file has to
    /// be able to say which runs are missing.
    /// </summary>
    [Fact]
    public async Task ImportSweep_WithARunAboveTheBand_RecordsWhatItLeftOut()
    {
        // 30 kHz is past the 20 kHz band this imports with, and well inside the analysis rate.
        string raw = WriteSteppedTransient("above.raw", [1_000.0, 2_000.0, 30_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            var imported = await h.Import.ImportSweepAsync(
                typeId, Request(raw, fftSize: 16_384), CancellationToken.None);

            Assert.Contains("step 3 of 3", imported.Note, StringComparison.Ordinal);

            var stored = JsonSerializer.Deserialize<ThdVsFrequencyParameters>(
                (await h.Measurements.GetResultAsync(imported.ResultId, CancellationToken.None))!.ParamsJson!,
                SerializerOptionsForTest)!;
            Assert.Contains(
                stored.Simulation!.Source.Warnings,
                warning => warning.Contains("step 3 of 3", StringComparison.Ordinal));
        });
    }

    /// <summary>
    /// What is left when nothing can be placed on the axis: a refusal, because there is no sweep
    /// to import — and there the second analysis is worth its cost, since where the tones actually
    /// are is the whole of what the user needs to know.
    /// </summary>
    [Fact]
    public async Task ImportSweep_WhereNothingCanBePlacedOnTheAxis_IsRefusedAndSaysWhereTheTonesAre()
    {
        // Both runs above the 20 kHz band: nothing is left to sweep.
        string raw = WriteSteppedTransient("all-above.raw", [30_000.0, 35_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            var ex = await Assert.ThrowsAsync<FormatException>(
                () => h.Import.ImportSweepAsync(typeId, Request(raw, fftSize: 16_384), CancellationToken.None));

            Assert.Contains("Only 0 of the 2 runs", ex.Message, StringComparison.Ordinal);
            // The tone itself, to the bin it landed on -- the analysis grid rather than a rounding
            // of the step.
            Assert.Matches(@"30\.\d+ kHz", ex.Message);
        });
    }

    /// <summary>
    /// The progress reading is cleared when the import ends, whichever way it ends.
    ///
    /// <para>It is what the dialog polls while its own POST is in flight, so a count left behind by
    /// a finished import would draw a bar that is already part way along the moment the next one
    /// starts — and one left behind by a <i>refused</i> import would draw it with no import running
    /// at all. Hence the <c>finally</c> in <see cref="SimulationImportService.ImportSweepAsync"/>,
    /// which is the only reason the refusing path is covered here too.</para>
    /// </summary>
    [Fact]
    public async Task ImportSweep_WhenItEnds_LeavesNoProgressReadingBehind()
    {
        string good = WriteSteppedTransient("progress-ok.raw", [1_000.0, 2_000.0], h2: 0.01);
        // Every run above the band, so nothing can be placed and the import refuses.
        string bad = WriteSteppedTransient("progress-refused.raw", [30_000.0, 35_000.0], h2: 0.01);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            Assert.Null(h.Progress.Current);

            await h.Import.ImportSweepAsync(typeId, Request(good), CancellationToken.None);
            Assert.Null(h.Progress.Current);

            await Assert.ThrowsAsync<FormatException>(
                () => h.Import.ImportSweepAsync(typeId, Request(bad, fftSize: 16_384), CancellationToken.None));
            Assert.Null(h.Progress.Current);
        });
    }

    /// <summary>
    /// The fundamental search floor follows the analysed band, so a tone below 200 Hz is found
    /// rather than mistaken for whatever noise sits above it.
    ///
    /// <para>The 200 Hz default is a defence against mains hum being picked as the fundamental, and
    /// a simulation has none. Without this, a <c>.step</c> starting at 50 Hz read −86 dBV at 250 Hz
    /// with SNR −95 dB — and then collided with the step that really was 250 Hz.</para>
    /// </summary>
    [Fact]
    public async Task Import_OfAToneBelowTwoHundredHertz_FindsItRatherThanTheNoiseAboveIt()
    {
        string raw = WriteSteppedTransient("low.raw", [50.0, 150.0, 1_000.0], h2: 0.01, pointsPerRun: 100_000);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            long resultId = (await h.Import.ImportSweepAsync(
                typeId, Request(raw, fftSize: 16384), CancellationToken.None)).ResultId;

            var points = await h.Measurements.GetSweepPointsAsync(resultId, CancellationToken.None);

            Assert.Equal(
                [50.0, 150.0, 1_000.0],
                points.Select(p => Math.Round(p.FreqHz / 10.0) * 10.0));
            Assert.All(points, p => Assert.True(p.MetricsByChannel[0]["snr_db"] > 0.0));
        });
    }

    /// <summary>
    /// A sweep needs points. An unstepped file has one run, and the message says what would make it
    /// a sweep rather than leaving the user with a one-point chart.
    /// </summary>
    [Fact]
    public async Task ImportSweep_OfAFileWithOneRun_IsRefusedAndSaysWhatWouldMakeItASweep()
    {
        string raw = WriteTransient("single.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateSweepTypeAsync();
            var ex = await Assert.ThrowsAsync<ArgumentException>(
                () => h.Import.ImportSweepAsync(typeId, Request(raw), CancellationToken.None));

            Assert.Contains(".step", ex.Message, StringComparison.Ordinal);
            Assert.Contains("FFT analysis measurement", ex.Message, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// A time axis that restarts in a file that does not claim to be stepped is a damaged or
    /// rewritten file, and the flag is what tells the two apart. Both simulators write it.
    /// </summary>
    [Fact]
    public void Inspect_OfAnAxisThatRestartsWithoutTheSteppedFlag_IsRefused()
    {
        double[] tone = Tone(h2: 0.0, points: 2_000);
        var time = new double[4_000];
        for (int n = 0; n < 4_000; n++)
            time[n] = (n % 2_000) / NativeRateHz;

        // Explicitly *not* flagged, which is the whole case: a restarting axis in a file that does
        // not say it holds several runs.
        string raw = WriteTransient("not-stepped.raw", [.. tone, .. tone], timeAxis: time, stepped: false);

        WithService(service =>
        {
            var ex = Assert.Throws<FormatException>(() => service.Inspect(raw));
            Assert.Contains("stepped` flag", ex.Message, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// A stepped run that is <i>also</i> too coarsely sampled is refused for the coarseness, which
    /// is now the only thing wrong with it — being stepped is no longer a refusal at all.
    ///
    /// <para>This test used to assert the opposite, and the change of answer is the feature: when a
    /// `.step`ped file could not be read, both refusals applied and the ordering decided which one
    /// the user saw. What survives of that concern is the <i>unflagged</i> restart, which is still
    /// checked before the timestep — see
    /// <see cref="Inspect_OfAnAxisThatRestartsWithoutTheSteppedFlag_IsRefused"/>.</para>
    /// </summary>
    [Fact]
    public void Inspect_OfASteppedRunThatIsAlsoCoarse_IsRefusedForTheCoarseness()
    {
        string raw = WriteTransient("stepped-coarse.raw", Tone(h2: 0.0), compressed: true, stepped: true);

        WithService(service =>
        {
            var ex = Assert.Throws<FormatException>(() => service.Inspect(raw));
            Assert.Contains("too coarsely sampled", ex.Message, StringComparison.OrdinalIgnoreCase);
            Assert.Contains("plotwinsize", ex.Message, StringComparison.OrdinalIgnoreCase);
        });
    }

    [Theory]
    [InlineData("Operating Point", "operating-point")]
    [InlineData("AC Analysis", "AC analysis")]
    [InlineData("FFT of time domain data", "FFT export")]
    public void Inspect_OfSomethingThatIsNotATransientRun_SaysWhatItIs(string plotname, string expected)
    {
        string raw = WriteTransient($"wrong-{plotname.GetHashCode(StringComparison.Ordinal)}.raw",
            Tone(h2: 0.0), plotname: plotname);

        WithService(service =>
        {
            var ex = Assert.Throws<FormatException>(() => service.Inspect(raw));
            Assert.Contains(expected, ex.Message, StringComparison.OrdinalIgnoreCase);
        });
    }

    [Fact]
    public void Inspect_ListsEveryTraceWithItsUnit_AndReportsTheTimeAxis()
    {
        string raw = WriteTransient("inspect.raw", Tone(h2: 0.01), Tone(h2: 0.0), withCurrent: true);

        WithService(service =>
        {
            var info = service.Inspect(raw);

            Assert.Equal(LtspiceAnalysisNames.Transient, info.Plotname);
            Assert.Equal(Points, info.PointCount);
            Assert.Equal((Points - 1) / NativeRateHz, info.DurationS, 1e-9);
            Assert.Equal(NativeRateHz, info.NativeRateHz, 1.0);
            Assert.Equal(["V(out)", "V(in)", "I(R1)"], info.Traces.Select(t => t.Name));
            Assert.Equal(["V", "V", "A"], info.Traces.Select(t => t.Unit));

            // Nothing wrong with the file itself -- it is uncompressed and double precision. The
            // one warning is about its *length*: 95 ms is 10.5 Hz bins, which is coarse against a
            // 20 Hz band edge. Asserted as exactly that rather than relaxed to "some warnings", so
            // a compression or precision warning appearing here would still fail.
            string only = Assert.Single(info.Warnings);
            Assert.Contains("resolution", only, StringComparison.OrdinalIgnoreCase);
        });
    }

    /// <summary>
    /// Resolution is 1 divided by the saved length and nothing in the app can improve it, so a run
    /// too short for the band has to say so while the fix -- simulate for longer -- is still
    /// available. Judged against the <em>bottom</em> of the band, which is what binds: at 10.5 Hz
    /// bins a 20 Hz band edge is two bins in, while 1 kHz is ninety-five.
    /// </summary>
    [Theory]
    // 95 ms -> 10.5 Hz bins. Against a 20 Hz band edge that is 1.9 bins: too coarse.
    [InlineData(95_000, 20.0, true, "too coarse")]
    // The same run against a band starting at 100 Hz is 9.5 bins in: nothing to say.
    [InlineData(95_000, 100.0, false, null)]
    // 400 ms -> 2.5 Hz bins, 8 bins below 20 Hz: comfortable.
    [InlineData(400_000, 20.0, false, null)]
    // 250 ms -> 4 Hz bins, 5 bins in: still comfortable.
    [InlineData(250_000, 20.0, false, null)]
    public void Inspect_WhenTheRunIsTooShortForTheBand_SaysSoAndSaysWhatWouldBeEnough(
        int points, double bandLoHz, bool expectWarning, string? expectedPhrase)
    {
        string raw = WriteTransient($"res{points}-{bandLoHz}.raw", Tone(h2: 0.0, points: points));

        WithService(service =>
        {
            var info = service.Inspect(raw, measurementHiFreqHz: 20_000.0, measurementLoFreqHz: bandLoHz);
            string? warning = info.Warnings.FirstOrDefault(w => w.Contains("resolution", StringComparison.OrdinalIgnoreCase));

            if (!expectWarning)
            {
                Assert.Null(warning);
                return;
            }

            Assert.NotNull(warning);
            Assert.Contains(expectedPhrase!, warning, StringComparison.OrdinalIgnoreCase);
            // It has to name the length that would do, not just complain.
            Assert.Contains("200 ms", warning, StringComparison.Ordinal);
        });
    }

    /// <summary>
    /// A coarse run is a warning, never a refusal: a short simulation is perfectly good for looking
    /// at harmonics of a 1 kHz tone, which is most of what these are used for.
    /// </summary>
    [Fact]
    public async Task Import_OfAShortRun_StillSucceeds_WithTheWarningRecordedOnTheResult()
    {
        string raw = WriteTransient("short.raw", Tone(h2: 0.01, points: 95_000));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal(1.0, detail.MetricsByChannel[0]["thd_percent"], 0.01);

            var warnings = Deserialize(detail.ParamsJson).Simulation!.Source.Warnings;
            Assert.Contains(warnings, w => w.Contains("resolution", StringComparison.OrdinalIgnoreCase));
        });
    }

    /// <summary>
    /// The test that catches the level offset or the analysis rate having been baked into the
    /// stored samples by mistake: re-analysing at the settings it was imported with has to produce
    /// the identical spectrum, bin for bin.
    /// </summary>
    [Fact]
    public async Task Reanalyze_AtTheSameSettings_ReproducesTheStoredSpectrumExactly()
    {
        string raw = WriteTransient("reanalyze-same.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, 
                typeId, Request(raw, levelOffsetDb: -6.0), CancellationToken.None);

            var before = await ReadSpectrumAsync(h, resultId);
            bool ok = await h.Import.ReanalyzeAsync(resultId, new SimulationReanalyzeRequest(), CancellationToken.None);
            var after = await ReadSpectrumAsync(h, resultId);

            Assert.True(ok);
            Assert.Equal(before.Length, after.Length);
            for (int i = 0; i < before.Length; i++)
                Assert.Equal(before[i], after[i]);
        });
    }

    [Fact]
    public async Task Reanalyze_WithADifferentWindow_RewritesTheSpectrumAndSaysSoInParamsJson()
    {
        string raw = WriteTransient("reanalyze-window.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var before = await ReadSpectrumAsync(h, resultId);
            await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(Window: WindowType.BlackmanHarris), CancellationToken.None);
            var after = await ReadSpectrumAsync(h, resultId);

            Assert.NotEqual(before, after);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            var parameters = Deserialize(detail.ParamsJson);
            Assert.Equal(WindowType.BlackmanHarris, parameters.Window);
            Assert.NotNull(parameters.Simulation);

            // Still 1 % of H2: a different window is a different estimate of the same circuit.
            Assert.Equal(1.0, detail.MetricsByChannel[0]["thd_percent"], 0.02);
        });
    }

    /// <summary>The samples are the durable part, so re-analysis must not touch them.</summary>
    [Fact]
    public async Task Reanalyze_LeavesTheStoredSamplesAlone()
    {
        string raw = WriteTransient("reanalyze-pcm.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);
            long captureId = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!.CaptureId;

            var before = await h.Measurements.GetCapturePcmAsync(captureId, CancellationToken.None);
            await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(FftSize: 4096), CancellationToken.None);
            var after = await h.Measurements.GetCapturePcmAsync(captureId, CancellationToken.None);

            Assert.NotNull(before);
            Assert.NotNull(after);
            Assert.Equal(before.SampleRateHz, after.SampleRateHz);
            Assert.Equal(before.Channels[0], after.Channels[0]);
        });
    }

    [Fact]
    public async Task Reanalyze_OfAMeasuredResult_IsRefusedRatherThanGuessed()
    {
        await WithHarnessAsync(async h =>
        {
            Assert.False(await h.Import.ReanalyzeAsync(4242, new SimulationReanalyzeRequest(), CancellationToken.None));
        });
    }

    /// <summary>
    /// Moving the start time on a re-analysis has to <i>skip into</i> the stored samples, not
    /// merely shorten the record it takes from their front.
    ///
    /// <para>This is the one re-appliable setting that cannot be read off the arithmetic alone.
    /// The analysis rate is derived from the remaining duration, so a later start produces a
    /// shorter record and a correct-looking bin width either way -- while reading from the first
    /// stored sample trims the <i>end</i> of the run, which is the opposite of what "analyse from"
    /// says and would quietly keep the startup settling it exists to remove.</para>
    ///
    /// <para>So the fixture's two halves carry different tones rather than different levels: the
    /// fundamental the analysis reports names which half it read, with no arithmetic in
    /// between.</para>
    /// </summary>
    [Fact]
    public async Task Reanalyze_FromALaterStart_AnalysesTheLaterPartOfTheRun()
    {
        string raw = WriteTransient("reanalyze-start.raw", TwoHalves());

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var imported = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal(FundamentalHz, imported.MetricsByChannel[0]["fundamental_hz"], 25.0);

            Assert.True(await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(StartTimeS: 0.050), CancellationToken.None));

            var after = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal(3.0 * FundamentalHz, after.MetricsByChannel[0]["fundamental_hz"], 25.0);
        });
    }

    /// <summary>
    /// The samples begin where the import left them, so a start time earlier than that asks for
    /// audio nothing has. Refused naming where they do begin, rather than clamped -- a clamp
    /// answers a different question than the one asked and says nothing about it.
    /// </summary>
    [Fact]
    public async Task Reanalyze_FromBeforeTheImportsOwnStart_IsRefusedNamingWhereTheSamplesBegin()
    {
        string raw = WriteTransient("reanalyze-early.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, 
                typeId, Request(raw, startTimeS: 0.020), CancellationToken.None);

            var refused = await Assert.ThrowsAsync<ArgumentException>(() => h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(StartTimeS: 0.0), CancellationToken.None));

            Assert.Contains("20.000 ms", refused.Message);
        });
    }

    /// <summary>
    /// A prefilled dialog sends the stored start time straight back, and that must never be read
    /// as asking for something earlier than the samples -- the stored figure is the samples' own
    /// start, so the comparison has to carry at least the rounding it was written with.
    /// </summary>
    [Fact]
    public async Task Reanalyze_AtTheStoredStartTime_IsAccepted()
    {
        string raw = WriteTransient("reanalyze-same-start.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, 
                typeId, Request(raw, startTimeS: 0.020), CancellationToken.None);

            Assert.True(await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(StartTimeS: 0.020), CancellationToken.None));
        });
    }

    /// <summary>
    /// Where the samples begin is recorded separately from where the analysis starts, and only the
    /// second one moves. Asserted by going <i>back</i>: a stored start that drifted forward with
    /// each re-analysis would refuse the second call here, having forgotten that the earlier
    /// samples are still there.
    /// </summary>
    [Fact]
    public async Task Reanalyze_DoesNotMoveWhereTheStoredSamplesBegin()
    {
        string raw = WriteTransient("reanalyze-pcmstart.raw", TwoHalves());

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(StartTimeS: 0.050), CancellationToken.None);

            var moved = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            var simulation = Deserialize(moved.ParamsJson).Simulation!;
            Assert.Equal(0.050, simulation.StartTimeS, 1e-9);
            Assert.Equal(0.0, simulation.PcmStartS!.Value, 1e-9);

            // And back, which only the separate figure makes possible.
            Assert.True(await h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(StartTimeS: 0.0), CancellationToken.None));

            var back = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal(FundamentalHz, back.MetricsByChannel[0]["fundamental_hz"], 25.0);
        });
    }

    /// <summary>
    /// The import bounds the FFT size against the file; a re-analysis has no file, so it bounds it
    /// against what is left of the samples after the start time. Beyond that the record would be
    /// interpolating past the simulator's own resolution rather than measuring it.
    /// </summary>
    [Fact]
    public async Task Reanalyze_AtAnFftSizeTheSamplesCannotFill_IsRefusedNamingTheLargest()
    {
        string raw = WriteTransient("reanalyze-toobig.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var refused = await Assert.ThrowsAsync<ArgumentException>(() => h.Import.ReanalyzeAsync(
                resultId, new SimulationReanalyzeRequest(FftSize: 1 << 20), CancellationToken.None));

            // 95 000 samples, so 65536 is the largest power of two they can fill.
            Assert.Contains("65536", refused.Message);
        });
    }

    /// <summary>
    /// An imported simulation writes no <c>generator_dbv</c> metric, so a measurement holding only
    /// simulations makes that correlated subquery NULL for every row of the listing -- the
    /// documented Dapper trap, which materialises an untyped NULL column as <c>byte[]</c> and fails
    /// with "a parameterless default constructor ... is required", naming nothing that is wrong.
    /// The IFNULL sentinel already covers it; this is what keeps it covered.
    /// </summary>
    [Fact]
    public async Task ListResults_OfATypeHoldingOnlySimulations_DoesNotTripTheDapperNullColumnTrap()
    {
        string raw = WriteTransient("listing.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var items = await h.Measurements.ListResultsAsync(
                new MeasurementFilter(MeasurementTypeId: typeId), CancellationToken.None);

            var only = Assert.Single(items);
            Assert.Equal(MeasurementSource.Simulation, only.Source);
            Assert.Equal(1.0, only.ChannelHeadlines[0].ThdPercent, 0.01);
        });
    }

    /// <summary>
    /// The endpoint's own DTO has to carry <c>source</c>, not just the domain record and the
    /// repository. Threading a field through the data layer and forgetting the response record is
    /// a silent default rather than an error -- the list simply renders every imported simulation
    /// as a measured run, with no badge and no section, and nothing anywhere says why. Found
    /// exactly that way in the browser.
    ///
    /// <para>Asserted by mapping through <c>ToSummaryResponse</c>/<c>BuildDetailResponse</c>'s own
    /// record shapes rather than by reading the repository, because the repository was never the
    /// half that was wrong.</para>
    /// </summary>
    [Fact]
    public async Task TheResponseRecords_CarryTheSimulationMarker_NotJustTheDatabaseRow()
    {
        string raw = WriteTransient("wire.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw), CancellationToken.None);

            var summary = Assert.Single(await h.Measurements.ListResultsAsync(
                new MeasurementFilter(MeasurementTypeId: typeId), CancellationToken.None));
            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;

            var summaryResponse = new MeasurementSummaryResponse(
                summary.ResultId, summary.ProjectName, summary.MeasurementTypeName, summary.Name,
                summary.Notes, summary.TimestampUtc, summary.SampleRateHz, summary.FftSize,
                summary.Channels, summary.ChannelHeadlines, summary.Source);
            Assert.Equal(MeasurementSource.Simulation, summaryResponse.Source);

            // Through the endpoint's own builder, so the *mapping* is covered and not only the
            // record's shape: the first attempt at this added the fields to the record and left
            // the constructor call passing none of them, and `source` came back null on the wire
            // while the summary carried it correctly.
            var pipeline = new SpectrumPipeline(
                new SpectrumBroadcastHub(), NullLogger<SpectrumPipeline>.Instance);
            var built = (await MeasurementsEndpoints.BuildDetailResponseAsync(
                resultId, h.Measurements, pipeline, CancellationToken.None))!;
            Assert.Equal(MeasurementSource.Simulation, built.Source);
            Assert.NotNull(built.PcmSampleRateHz);

            var detailResponse = new MeasurementDetailResponse(
                detail.ResultId, detail.MeasurementTypeId, detail.ProjectName, detail.MeasurementTypeName,
                detail.Kind, detail.Name, detail.Notes, detail.TimestampUtc, detail.ParamsJson,
                detail.SampleRateHz, detail.FftSize, detail.Channels,
                detail.InRangeDbv, detail.OutRangeDbv, detail.GenJson, [],
                detail.Source, detail.PcmSampleRateHz);
            Assert.Equal(MeasurementSource.Simulation, detailResponse.Source);
            Assert.NotNull(detailResponse.PcmSampleRateHz);
        });
    }

    [Fact]
    public async Task Import_NamesTheResultAfterTheFileAndTheTrace_WhenNoNameIsGiven()
    {
        string raw = WriteTransient("EL84 PP.raw", Tone(h2: 0.01));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateFftTypeAsync();
            long resultId = await ImportOneAsync(h.Import, typeId, Request(raw, name: null), CancellationToken.None);

            var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
            Assert.Equal("EL84 PP - V(out)", detail.Name);
            Assert.Equal(MeasurementSource.Simulation, detail.Source);
            Assert.Equal(NativeRateHz, detail.PcmSampleRateHz!.Value, 1.0);
        });
    }

    /// <summary>
    /// The bin width follows the simulation's duration and nothing else, which is the one thing
    /// about this measurement a user has to understand: a bigger FFT raises the analysis rate and
    /// computes more empty spectrum above the band, and buys no resolution at all.
    /// </summary>
    [Theory]
    [InlineData(4096)]
    [InlineData(8192)]
    [InlineData(16384)]
    public void BinWidth_FollowsTheDurationAndNotTheFftSize(int fftSize)
    {
        var source = new SimulationSource(
            "x.raw", "t", null, "Transient Analysis", [], "V(out)", "V", null, null,
            NativeRateHz, Points, 0.0, 0.095, []);
        var spec = new SimulationAnalysis(source, 0.0, 0.0, fftSize, WindowType.Hann, 20.0, 20_000.0, false);

        Assert.Equal(1.0 / 0.095, spec.BinWidthHz, 1e-9);
        Assert.Equal(fftSize / 0.095, spec.BaseAnalysisRateHz, 1e-6);
        // The point of the theory: three FFT sizes, one bin width.
    }

    // ---- helpers ----

    // ---- the oscilloscope import: a transient run as a stored waveform ----

    private const string ScopeTrigger =
        """{"triggerKind":"Edge","triggerSource":"ChannelA","triggerSlope":"Rising","triggerLevelV":0.5,"triggerHysteresisV":0.01}""";

    /// <summary>A 1 kHz, 1 V sine riding on <paramref name="dcV"/>, 20 ms on the 1 us grid.</summary>
    private static double[] ScopeSine(double dcV = 0.0, double amplitudeV = 1.0, int points = 20_000)
    {
        var x = new double[points];
        for (int n = 0; n < x.Length; n++)
            x[n] = dcV + (amplitudeV * Math.Sin(2 * Math.PI * FundamentalHz * n / NativeRateHz));
        return x;
    }

    private static WaveformSimulationImportRequest WaveformRequest(
        string path, double startTimeS = 0.0003, double? stopTimeS = null, int? right = null) =>
        new(path, LeftTraceIndex: 1, RightTraceIndex: right, StartTimeS: startTimeS, StopTimeS: stopTimeS,
            LevelOffsetDb: 0.0, Name: null, Notes: null);

    private static async Task<(MeasurementDetail Detail, StoredPcm Pcm, int TriggerIndex)> ReadWaveformAsync(
        Harness h, long resultId)
    {
        var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
        var pcm = (await h.Measurements.GetCapturePcmAsync(detail.CaptureId, CancellationToken.None))!;
        var facts = MeasurementsEndpoints.ReadStoredWaveformFacts(detail.ParamsJson);

        // The read-back's own arithmetic, so the test asserts where the chart will put t = 0.
        double offsetS = MeasurementsEndpoints.WaveformTriggerOffsetS(facts, pcm);
        return (detail, pcm, (int)Math.Round(offsetS * pcm.SampleRateHz));
    }

    [Fact]
    public async Task ImportWaveform_PutsTZeroOnTheMeasurementsOwnTriggerCrossing_AtTheSimulatorsRate()
    {
        string raw = WriteTransient("scope.raw", ScopeSine());

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(ScopeTrigger);
            // A window of 19 cycles, so the mean the scan removes is all but zero and the level is
            // the sine's own 0.5 V -- "all but" because 19 ms at 1 MHz floors to 18 999 samples,
            // one short, which leaves a mean of 5e-5 V; hence three places rather than more.
            long resultId = Assert.Single(await h.Import.ImportWaveformAsync(
                typeId, ScopeTrigger, WaveformRequest(raw, stopTimeS: 0.0193), CancellationToken.None));

            var (detail, pcm, k) = await ReadWaveformAsync(h, resultId);

            Assert.Equal(MeasurementSource.Simulation, detail.Source);
            // Exactly, not to six places: one over a summed median step is 999999.9999998673 Hz, which
            // the CSV and the record would print.
            Assert.Equal(NativeRateHz, pcm.SampleRateHz);
            Assert.Single(pcm.Channels);

            // The first rising crossing of 0.5 V after 0.3 ms: sin(2 pi f t) = 0.5 at t = 1/12 ms,
            // so the next one is at 1 + 1/12 ms. The stored sample there IS the level, the grid
            // having been put through the crossing; the one before it is below.
            double[] left = pcm.Channels[0];
            Assert.Equal(0.5, left[k], 3);
            Assert.True(left[k - 1] < 0.5);
            double expectedS = (1.0 / 1000) + (1.0 / 12_000);
            Assert.InRange(0.0003 + (k / NativeRateHz), expectedS - 1.5e-6, expectedS + 0.5e-6);
        });
    }

    [Fact]
    public async Task ImportWaveform_TriggersOnTheTraceWithItsMeanRemoved_AndStoresTheDcItHad()
    {
        // A plate at 250 V: a 0.5 V trigger level is never crossed by the raw samples, and is by
        // the AC-coupled view a live input would have.
        string raw = WriteTransient("plate.raw", ScopeSine(dcV: 250.0));

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(ScopeTrigger);
            long resultId = Assert.Single(await h.Import.ImportWaveformAsync(
                typeId, ScopeTrigger, WaveformRequest(raw), CancellationToken.None));

            var (_, pcm, k) = await ReadWaveformAsync(h, resultId);
            double[] left = pcm.Channels[0];
            double mean = left.Average();

            Assert.InRange(mean, 249.9, 250.1);
            Assert.Equal(0.5, left[k] - mean, 2);
            Assert.True(left[k - 1] < left[k]);
        });
    }

    [Fact]
    public async Task ImportWaveform_ALevelNothingCrosses_FallsBackToTheFiftyPercentLevelAndSaysSo()
    {
        const string unreachable =
            """{"triggerKind":"Edge","triggerSource":"ChannelA","triggerSlope":"Rising","triggerLevelV":5.0,"triggerHysteresisV":0.0}""";
        string raw = WriteTransient("high.raw", ScopeSine());

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(unreachable);
            long resultId = Assert.Single(await h.Import.ImportWaveformAsync(
                typeId, unreachable, WaveformRequest(raw), CancellationToken.None));

            var (detail, pcm, k) = await ReadWaveformAsync(h, resultId);
            double[] left = pcm.Channels[0];
            double mid = (left.Max() + left.Min()) / 2.0;

            Assert.Equal(mid, left[k], 2);
            Assert.True(left[k - 1] < left[k]);
            Assert.Contains("50 %", detail.ParamsJson, StringComparison.Ordinal);
        });
    }

    [Fact]
    public async Task ImportWaveform_AFlatTrace_PutsTZeroAtTheStartOfTheWindowAndSaysSo()
    {
        string raw = WriteTransient("flat.raw", new double[20_000]);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(ScopeTrigger);
            long resultId = Assert.Single(await h.Import.ImportWaveformAsync(
                typeId, ScopeTrigger, WaveformRequest(raw), CancellationToken.None));

            var (detail, _, k) = await ReadWaveformAsync(h, resultId);
            Assert.Equal(0, k);
            Assert.Contains("start of the window", detail.ParamsJson, StringComparison.Ordinal);
        });
    }

    [Fact]
    public async Task ImportWaveform_AWindowPastTheFrameCap_IsRefusedNamingTheStopTime()
    {
        // An adaptive run whose median step is 1 ns and whose coarsest is 20 us, so it is regridded
        // at 64 / 20 us = 3.2 MHz -- over 1.4 s that is 4.48 M frames, past the cap, from a file
        // of only 140 k points.
        const int coarse = 70_000;
        var time = new double[(2 * coarse) + 2];
        for (int i = 1; i < time.Length; i++)
            time[i] = time[i - 1] + (i % 2 == 1 ? 1e-9 : 20e-6);
        string raw = WriteTransient("long.raw", new double[time.Length], timeAxis: time);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(ScopeTrigger);
            var ex = await Assert.ThrowsAsync<ArgumentException>(() => h.Import.ImportWaveformAsync(
                typeId, ScopeTrigger, WaveformRequest(raw, startTimeS: 0.0), CancellationToken.None));
            Assert.Contains("Stop time", ex.Message, StringComparison.Ordinal);
        });
    }

    [Fact]
    public async Task ImportWaveform_ASteppedRun_IsAResultPerRun_EachNamedForItsStep()
    {
        string raw = WriteSteppedTransient("stepped-scope.raw", [1_000.0, 2_000.0], h2: 0.0, pointsPerRun: 20_000);

        await WithHarnessAsync(async h =>
        {
            long typeId = await h.CreateScopeTypeAsync(ScopeTrigger);
            var ids = await h.Import.ImportWaveformAsync(
                typeId, ScopeTrigger, WaveformRequest(raw), CancellationToken.None);

            Assert.Equal(2, ids.Count);
            var names = new List<string>();
            foreach (long id in ids)
                names.Add((await h.Measurements.GetResultAsync(id, CancellationToken.None))!.Name);
            Assert.Contains("step 1 of 2", names[0], StringComparison.Ordinal);
            Assert.Contains("step 2 of 2", names[1], StringComparison.Ordinal);
        });
    }

    [Fact]
    public void ScopeTriggerSettings_ReadTheTypesOwnTrigger_AndFallBackOnADocumentWithout()
    {
        var read = SimulationImportService.ScopeTriggerSettings.Read(
            """{"TriggerKind":"Runt","triggerSource":"ChannelB","triggerSlope":"Falling","triggerLevelV":-0.25,"triggerHysteresisV":0.02}""");
        Assert.Equal(TriggerKind.Runt, read.Kind);
        Assert.Equal(TriggerSource.ChannelB, read.Source);
        Assert.Equal(TriggerSlope.Falling, read.Slope);
        Assert.Equal(-0.25, read.LevelV);
        Assert.Equal(0.02, read.HysteresisV);

        Assert.Equal(SimulationImportService.ScopeTriggerSettings.Default, SimulationImportService.ScopeTriggerSettings.Read("{}"));
        Assert.Equal(SimulationImportService.ScopeTriggerSettings.Default, SimulationImportService.ScopeTriggerSettings.Read("not json"));

        // What the screen sends wins field by field, and a field it leaves out is the stored one.
        var laid = read.With(new ScopeTriggerOverride(LevelV: 0.75, Source: TriggerSource.ChannelA));
        Assert.Equal(0.75, laid.LevelV);
        Assert.Equal(TriggerSource.ChannelA, laid.Source);
        Assert.Equal(TriggerSlope.Falling, laid.Slope);
        Assert.Equal(0.02, laid.HysteresisV);
        Assert.Equal(read, read.With(null));
    }

    [Fact]
    public void Inspect_ForAWaveform_GivesNoResolutionWarning()
    {
        // 2 ms is far too short to resolve 20 Hz in a spectrum, and says nothing about a waveform.
        string raw = WriteTransient("short.raw", ScopeSine(points: 2_000));

        WithService(import =>
        {
            var spectrum = import.Inspect(raw);
            var waveform = import.Inspect(raw, target: SimulationTarget.Waveform);

            Assert.Contains(spectrum.Warnings, w => w.Contains("resolution", StringComparison.Ordinal));
            Assert.DoesNotContain(waveform.Warnings, w => w.Contains("resolution", StringComparison.Ordinal));
            Assert.Equal(SimulationImportService.MaxWaveformFrames / waveform.NativeRateHz, waveform.MaxWaveformSeconds, 9);
        });
    }

    private static SimulationImportRequest Request(
        string path,
        int? rightTraceIndex = null,
        double levelOffsetDb = 0.0,
        string? name = "sim",
        int fftSize = 8192,
        double startTimeS = 0.0) =>
        new(path, LeftTraceIndex: 1, RightTraceIndex: rightTraceIndex, StartTimeS: startTimeS,
            LevelOffsetDb: levelOffsetDb, FftSize: fftSize, Window: WindowType.Hann,
            MeasurementLoFreqHz: 20.0, MeasurementHiFreqHz: 20_000.0, Name: name, Notes: null);

    /// <summary>
    /// A run whose two halves hold different tones -- 1 kHz for the first 50 ms, 3 kHz a tenth as
    /// loud for the remaining 45 ms. Different <i>frequencies</i> rather than different levels, so
    /// the reported fundamental names which half an analysis read with no arithmetic in between;
    /// and the second one quieter, so an analysis of the whole run still reports the first.
    /// </summary>
    private static double[] TwoHalves(int points = Points)
    {
        var x = new double[points];
        int split = (points / 2) + (points % 2);
        for (int n = 0; n < x.Length; n++)
        {
            double t = n / NativeRateHz;
            x[n] = n < split
                ? Math.Sin(2 * Math.PI * FundamentalHz * t)
                : 0.1 * Math.Sin(2 * Math.PI * 3.0 * FundamentalHz * t);
        }
        return x;
    }

    /// <summary>
    /// A <c>.step</c>ped transient: one run per tone, written end to end with the time axis
    /// restarting at each — which is what both simulators do, measured. Every run carries the same
    /// 1 % second harmonic, so each becomes a sweep point whose THD is known in advance.
    /// </summary>
    /// <summary>
    /// A `.step`ped run over the source's <i>amplitude</i>: one tone throughout, a ladder of
    /// levels, and a second harmonic that grows with drive — which is what an amplifier does and
    /// what makes the resulting curve a THD-vs-amplitude one. The drive node is written as a
    /// second trace so the import can read the level going in as well as the one coming out.
    /// </summary>
    private string WriteSteppedAmplitude(
        string name, double[] amplitudes, double gain = 2.0, double h2PerVolt = 0.01, int pointsPerRun = 30_000)
    {
        var time = new List<double>(amplitudes.Length * pointsPerRun);
        var output = new List<double>(amplitudes.Length * pointsPerRun);
        var drive = new List<double>(amplitudes.Length * pointsPerRun);

        foreach (double amplitude in amplitudes)
        {
            double outAmplitude = amplitude * gain;
            for (int n = 0; n < pointsPerRun; n++)
            {
                double t = n / NativeRateHz;
                time.Add(t);
                drive.Add(amplitude * Math.Sin(2 * Math.PI * FundamentalHz * t));
                output.Add(
                    (outAmplitude * Math.Sin(2 * Math.PI * FundamentalHz * t))
                    + (outAmplitude * h2PerVolt * outAmplitude * Math.Sin(2 * Math.PI * 2 * FundamentalHz * t)));
            }
        }

        return WriteTransient(name, [.. output], right: [.. drive], timeAxis: [.. time], stepped: true);
    }

    private string WriteSteppedTransient(string name, double[] toneHz, double h2, int pointsPerRun = 30_000)
    {
        var time = new List<double>(toneHz.Length * pointsPerRun);
        var signal = new List<double>(toneHz.Length * pointsPerRun);

        foreach (double f in toneHz)
        {
            for (int n = 0; n < pointsPerRun; n++)
            {
                double t = n / NativeRateHz;
                time.Add(t);
                signal.Add(Math.Sin(2 * Math.PI * f * t) + (h2 * Math.Sin(2 * Math.PI * 2 * f * t)));
            }
        }

        return WriteTransient(name, [.. signal], timeAxis: [.. time], stepped: true);
    }

    private static double[] Tone(double h2, int points = Points)
    {
        var x = new double[points];
        for (int n = 0; n < x.Length; n++)
        {
            double t = n / NativeRateHz;
            x[n] = Math.Sin(2 * Math.PI * FundamentalHz * t)
                 + (h2 * Math.Sin(2 * Math.PI * 2 * FundamentalHz * t));
        }
        return x;
    }

    private static async Task<double[]> ReadSpectrumAsync(Harness h, long resultId)
    {
        var detail = (await h.Measurements.GetResultAsync(resultId, CancellationToken.None))!;
        var spectrum = await h.Measurements.GetSpectrumAsync(detail.CaptureId, 0, CancellationToken.None);
        return spectrum!.Dbv;
    }

    private static FftSpectrumParameters Deserialize(string json) =>
        JsonSerializer.Deserialize<FftSpectrumParameters>(json, SerializerOptionsForTest)!;

    /// <summary>The options the service itself writes with, so a stored document reads back the same way.</summary>
    private static JsonSerializerOptions SerializerOptionsForTest { get; } = BuildSerializerOptions();

    private static JsonSerializerOptions BuildSerializerOptions()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        options.Converters.Add(new JsonStringEnumConverter());
        return options;
    }

    /// <summary>
    /// Writes a transient <c>.raw</c> in the layout measured off real LTspice output: a UTF-16LE
    /// header, then f64 time plus f64 values interleaved (the <c>double</c> flag).
    /// </summary>
    /// <summary>
    /// The single result an ordinary file produces — and <see cref="Assert.Single{T}(IEnumerable{T})"/>
    /// is doing a second job: every fixture here holds one run, so a file that unexpectedly split
    /// into several fails here rather than quietly having its first run asserted.
    /// </summary>
    private static async Task<long> ImportOneAsync(
        SimulationImportService import, long typeId, SimulationImportRequest request, CancellationToken ct) =>
        Assert.Single(await import.ImportAsync(typeId, request, ct));

    private string WriteTransient(
        string name,
        double[] left,
        double[]? right = null,
        string plotname = "Transient Analysis",
        bool compressed = false,
        bool withCurrent = false,
        bool qspice = false,
        bool stepped = false,
        double[]? timeAxis = null)
    {
        var columns = new List<(string Name, string Type, double[] Values)>();
        double[] time;

        if (timeAxis is not null)
        {
            // A caller that built its own axis: a stepped run whose steps are *different* tones,
            // where the shape of the file is the point rather than the shape of one run. Whether
            // the header carries the `stepped` flag stays the caller's to say, because a restarting
            // axis without it is its own case and has its own refusal.
            time = timeAxis;
            columns.Add(("V(out)", "voltage", left));
        }
        else if (compressed)
        {
            // The same 95 ms, but with the step distribution a compressed run has: mostly coarse,
            // with the worst gap far too wide to carry the audio band.
            var t = new List<double>();
            double at = 0.0;
            var random = new Random(7);
            while (at < 0.095)
            {
                t.Add(at);
                at += 1e-5 + (random.NextDouble() * 527e-6);
            }
            time = [.. t];
            var resampled = new double[time.Length];
            for (int i = 0; i < time.Length; i++)
                resampled[i] = left[Math.Min(left.Length - 1, (int)(time[i] * NativeRateHz))];
            columns.Add(("V(out)", "voltage", resampled));
        }
        else
        {
            time = new double[left.Length];
            for (int i = 0; i < time.Length; i++)
                time[i] = i / NativeRateHz;
            columns.Add(("V(out)", "voltage", left));
        }

        // Only for the "same run twice" shorthand; a caller that supplied its own axis has already
        // built whatever shape it wanted.
        if (stepped && timeAxis is null)
        {
            // What a `.step`ped run writes: the same sweep twice, end to end, so the time axis
            // restarts at the seam. Only the abscissa matters to the checks this exercises.
            time = [.. time, .. time];
            for (int c = 0; c < columns.Count; c++)
                columns[c] = (columns[c].Name, columns[c].Type, [.. columns[c].Values, .. columns[c].Values]);
        }

        if (right is not null)
            columns.Add(("V(in)", "voltage", right));
        if (withCurrent)
            columns.Add(("I(R1)", "device_current", new double[time.Length]));

        int variables = columns.Count + 1;
        int points = time.Length;

        var header = new StringBuilder();
        header.Append(CultureInfo.InvariantCulture, $"Title: * {name}\n");
        header.Append("Date: Sun Oct 11 11:34:26 2026\n");
        header.Append(CultureInfo.InvariantCulture, $"Plotname: {plotname}\n");
        // A stepped fixture has to carry the flag both simulators write, or it exercises the
        // "restarts but does not say it is stepped" refusal instead of the thing under test.
        string steppedFlag = stepped ? " stepped" : "";
        header.Append(qspice
            ? $"Flags: real{steppedFlag}\n"
            : $"Flags: real double forward{(compressed ? "" : " nocompression")}{steppedFlag}\n");
        header.Append(CultureInfo.InvariantCulture, $"No. Variables: {variables}\n");
        header.Append(CultureInfo.InvariantCulture, $"No. Points: {points,12}\n");
        header.Append("Offset:   0.0000000000000000e+00\n");
        if (qspice)
        {
            // Lines LTspice never writes, which the reader has to step over.
            header.Append(CultureInfo.InvariantCulture,
                $"Abscissa: {0.0:0.000000000000000e+00} {(points - 1) / NativeRateHz:0.000000000000000e+00}\n");
            header.Append("Command: QSPICE64, Build Oct  6 2026 12:09:27\n");
            header.Append(".param X=15\n");
            header.Append(".alias I(R26) (0.1mho*V(sgnd,0))\n");
        }
        else
        {
            header.Append("Command: Linear Technology Corporation LTspice\n");
        }
        header.Append("Variables:\n");
        header.Append("\t0\ttime\ttime\n");
        for (int v = 0; v < columns.Count; v++)
            header.Append(CultureInfo.InvariantCulture, $"\t{v + 1}\t{columns[v].Name}\t{columns[v].Type}\n");
        header.Append("Binary:\n");

        string path = Path.Combine(_dir, name);
        using var stream = File.Create(path);
        stream.Write((qspice ? Encoding.Latin1 : Encoding.Unicode).GetBytes(header.ToString()));

        var point = new byte[variables * 8];
        for (int p = 0; p < points; p++)
        {
            BinaryPrimitives.WriteDoubleLittleEndian(point.AsSpan(0), time[p]);
            for (int v = 0; v < columns.Count; v++)
                BinaryPrimitives.WriteDoubleLittleEndian(point.AsSpan((v + 1) * 8), columns[v].Values[p]);
            stream.Write(point);
        }

        return path;
    }

    private sealed class Harness(
        SimulationImportService import, MeasurementRepository measurements, ProjectRepository projects,
        SimulationImportProgress progress)
    {
        public SimulationImportService Import { get; } = import;
        public MeasurementRepository Measurements { get; } = measurements;
        public ProjectRepository Projects { get; } = projects;

        /// <summary>The same instance the service writes to, so a test can read what the dialog polls.</summary>
        public SimulationImportProgress Progress { get; } = progress;

        private long? _projectId;

        public async Task<long> CreateFftTypeAsync()
        {
            _projectId ??= await Projects.CreateProjectAsync("sim", null, CancellationToken.None);
            return await Projects.CreateTypeAsync(
                _projectId.Value, "FFTSpectrum", "fft", null, "{}", CancellationToken.None);
        }

        public async Task<long> CreateScopeTypeAsync(string paramsJson)
        {
            _projectId ??= await Projects.CreateProjectAsync("sim", null, CancellationToken.None);
            return await Projects.CreateTypeAsync(
                _projectId.Value, MeasurementSaveService.OscilloscopeKind, $"scope {Guid.NewGuid():N}", null,
                paramsJson, CancellationToken.None);
        }

        public async Task<long> CreateSweepTypeAsync(string kind = "ThdVsFrequency")
        {
            _projectId ??= await Projects.CreateProjectAsync("sim", null, CancellationToken.None);
            return await Projects.CreateTypeAsync(
                _projectId.Value, kind, $"sweep {Guid.NewGuid():N}", null, "{}", CancellationToken.None);
        }
    }

    private static void WithService(Action<SimulationImportService> body)
    {
        var jsonOptions = new JsonOptions();
        jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
        body(new SimulationImportService(
            new MeasurementRepository(new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = ":memory:" })),
            new SimulationImportProgress(),
            Options.Create(jsonOptions),
            NullLogger<SimulationImportService>.Instance));
    }

    private static async Task WithHarnessAsync(Func<Harness, Task> body)
    {
        string path = Path.Combine(Path.GetTempPath(), $"tonebench-sim-{Guid.NewGuid():N}.db");
        try
        {
            var factory = new SqliteConnectionFactory(new TonebenchDatabaseOptions { Path = path });
            await using (var connection = await factory.OpenAsync(CancellationToken.None))
                await new MigrationRunner().RunAsync(connection, CancellationToken.None);

            var jsonOptions = new JsonOptions();
            jsonOptions.SerializerOptions.Converters.Add(new JsonStringEnumConverter());

            var measurements = new MeasurementRepository(factory);
            var progress = new SimulationImportProgress();
            var import = new SimulationImportService(
                measurements, progress, Options.Create(jsonOptions),
                NullLogger<SimulationImportService>.Instance);

            await body(new Harness(import, measurements, new ProjectRepository(factory), progress));
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            foreach (string candidate in new[] { path, path + "-wal", path + "-shm" })
            {
                if (File.Exists(candidate))
                    File.Delete(candidate);
            }
        }
    }
}

internal static class LtspiceAnalysisNames
{
    internal const string Transient = "Transient Analysis";
}
