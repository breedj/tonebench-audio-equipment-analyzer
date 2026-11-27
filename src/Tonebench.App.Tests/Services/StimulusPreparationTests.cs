using Tonebench.App.Services;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// What the status poll reports while the generator is building a stimulus.
///
/// <para>Small, and the cases are the three ways it could be wrong in a way nobody would notice: a
/// label nothing clears, a cache hit that reports anyway, and a fraction that is not a fraction.
/// All three end the same way — a badge in the status bar that is either stale or wrong — which is
/// worse than the nothing it replaced.</para>
/// </summary>
public class StimulusPreparationTests
{
    [Fact]
    public void WithNothingHappening_ThereIsNothingToShow()
    {
        Assert.Null(new StimulusPreparation().Current);
    }

    /// <summary>
    /// A window that reports nothing shows nothing, which is the ordinary configure: every stimulus
    /// but one is arithmetic on a handful of parameters, and a cached waveform is a dictionary
    /// lookup. A badge that flickered on every generator write would be worse than none.
    /// </summary>
    [Fact]
    public void AWindowThatReportsNothingShowsNothing()
    {
        var preparation = new StimulusPreparation();
        using (preparation.Begin())
            Assert.Null(preparation.Current);

        Assert.Null(preparation.Current);
    }

    [Fact]
    public void WhatIsReportedIsWhatIsRead_AndTheWindowClearsIt()
    {
        var preparation = new StimulusPreparation();
        using (var window = preparation.Begin())
        {
            window.Report("Reading amp.wav", 0.25);

            var state = Assert.IsType<StimulusPreparationState>(preparation.Current);
            Assert.Equal("Reading amp.wav", state.What);
            Assert.Equal(0.25, state.Fraction);
        }

        Assert.Null(preparation.Current);
    }

    /// <summary>
    /// <b>Outside a window nothing is reported at all</b>, rather than a label nothing will clear.
    /// The cost of getting that wrong is not a stale badge for a moment — it is one for the life of
    /// the session, since a window closing is the only thing that ever clears it.
    /// </summary>
    [Fact]
    public void AReportOutsideAWindowIsIgnored()
    {
        var preparation = new StimulusPreparation();
        preparation.Report("Reading amp.wav", 0.5);
        Assert.Null(preparation.Current);
    }

    /// <summary>
    /// And a nested window does not take the outer one's label away when it closes — there is only
    /// one writer today, inside <c>ConfigureGeneratorCoreAsync</c>, but a second one nested inside
    /// it would otherwise leave the rest of the configure reporting nothing.
    /// </summary>
    [Fact]
    public void ANestedWindowDoesNotClearTheOuterOne()
    {
        var preparation = new StimulusPreparation();
        using (var outer = preparation.Begin())
        {
            outer.Report("Reading amp.wav");
            using (preparation.Begin())
            {
                // Nothing: an inner window that reports nothing leaves what is already there.
            }

            Assert.NotNull(preparation.Current);
            outer.Report("Filtering the stimulus", 0.75);
            Assert.Equal(0.75, preparation.Current!.Fraction);
        }

        Assert.Null(preparation.Current);
    }

    /// <summary>
    /// A fraction is clamped and a non-finite one is <b>absent</b>, never written through: the whole
    /// point of the null is that a reader can tell "no bar to draw" from "a bar at nothing", and a
    /// NaN on a status response would truncate the response itself — the rule
    /// <c>ImpedanceStatusJsonTests</c> exists for.
    /// </summary>
    [Theory]
    [InlineData(-0.5, 0.0)]
    [InlineData(1.5, 1.0)]
    [InlineData(0.4, 0.4)]
    public void AFractionIsClamped(double reported, double expected)
    {
        var preparation = new StimulusPreparation();
        using var window = preparation.Begin();
        window.Report("Reading amp.wav", reported);
        Assert.Equal(expected, preparation.Current!.Fraction);
    }

    [Fact]
    public void ANonFiniteFractionIsAbsentRatherThanWritten()
    {
        var preparation = new StimulusPreparation();
        using var window = preparation.Begin();

        window.Report("Reading amp.wav", double.NaN);
        Assert.Null(preparation.Current!.Fraction);

        window.Report("Reading amp.wav", double.PositiveInfinity);
        Assert.Null(preparation.Current!.Fraction);

        window.Report("Reading amp.wav");
        Assert.Null(preparation.Current!.Fraction);
    }
}
