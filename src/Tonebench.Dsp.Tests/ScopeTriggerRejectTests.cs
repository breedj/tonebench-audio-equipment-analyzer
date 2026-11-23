using Tonebench.Dsp;

namespace Tonebench.Dsp.Tests;

/// <summary>
/// The trigger coupling's own arithmetic: what each leg does to a frequency, and what it costs in
/// delay.
///
/// <para>Every expectation is against the one-pole response's closed form rather than against a
/// previous run — a first-order high-pass is <c>(f/fc)/sqrt(1+(f/fc)^2)</c> and its low-pass
/// counterpart is <c>1/sqrt(1+(f/fc)^2)</c>, so −3.01 dB at the corner and 6 dB an octave beyond
/// it are claims arithmetic can check.</para>
/// </summary>
public class ScopeTriggerRejectTests
{
    private const double RateHz = 192_000.0;

    private static double MagnitudeDb(ScopeTriggerReject reject, double freqHz)
    {
        var sections = reject.Sections(RateHz);
        return sections.Length == 0 ? 0.0 : Biquad.ResponseAt(sections, freqHz, RateHz).MagnitudeDb;
    }

    /// <summary>
    /// Within <paramref name="toleranceDb"/> of the one-pole closed form.
    ///
    /// <para>An explicit residue rather than <c>Assert.Equal(double, double, int)</c>, which
    /// <b>rounds</b> both values rather than bounding their difference — this project's own
    /// documented trap, and it bites here because the bilinear transform's warping puts the
    /// sampled filter a few thousandths of a decibel off the analog figure.</para>
    /// </summary>
    private static void AssertDb(double expected, double actual, double toleranceDb = 0.02)
    {
        Assert.True(
            Math.Abs(expected - actual) < toleranceDb,
            $"expected {expected:0.####} dB, read {actual:0.####} dB");
    }

    // ----------------------------------------------------------------- what each leg does

    [Fact]
    public void WithNeitherLegOn_NothingIsInThePath()
    {
        Assert.False(ScopeTriggerReject.None.IsActive);
        Assert.Empty(ScopeTriggerReject.None.Sections(RateHz));
        Assert.Empty(default(ScopeTriggerReject).Sections(RateHz));
        Assert.Equal(0.0, ScopeTriggerReject.None.WorstCaseDelaySeconds());
    }

    /// <summary>
    /// The LF reject is a one-pole high-pass: −3.01 dB at its corner, 6 dB an octave below it, and
    /// nothing above.
    /// </summary>
    [Fact]
    public void TheLfRejectIsAOnePoleHighPass()
    {
        var reject = new ScopeTriggerReject(LfReject: true, LfHz: 1000.0);

        Assert.Single(reject.Sections(RateHz));
        AssertDb(-3.0103, MagnitudeDb(reject, 1000.0));
        AssertDb(-6.9897, MagnitudeDb(reject, 500.0));
        AssertDb(-12.3045, MagnitudeDb(reject, 250.0));
        // Well above the corner it is through: 0.03 dB at four octaves up.
        Assert.True(MagnitudeDb(reject, 16000.0) > -0.05);
    }

    /// <summary>And the HF reject is its mirror.</summary>
    [Fact]
    public void TheHfRejectIsAOnePoleLowPass()
    {
        var reject = new ScopeTriggerReject(HfReject: true, HfHz: 1000.0);

        Assert.Single(reject.Sections(RateHz));
        AssertDb(-3.0103, MagnitudeDb(reject, 1000.0));
        AssertDb(-6.9897, MagnitudeDb(reject, 2000.0));
        AssertDb(-12.3045, MagnitudeDb(reject, 4000.0));
        Assert.True(MagnitudeDb(reject, 62.5) > -0.05);
    }

    /// <summary>
    /// Both legs together are a band-pass, and the two sections are in series — so what each does
    /// at a frequency adds in dB.
    /// </summary>
    [Fact]
    public void BothLegsTogetherAreABandPass()
    {
        var both = new ScopeTriggerReject(LfReject: true, LfHz: 100.0, HfReject: true, HfHz: 10000.0);

        Assert.Equal(2, both.Sections(RateHz).Length);
        AssertDb(-3.0103, MagnitudeDb(both, 100.0));
        AssertDb(-3.0103, MagnitudeDb(both, 10000.0));
        // In between it is through, which is the whole point of a band for the trigger to see.
        Assert.True(MagnitudeDb(both, 1000.0) > -0.1);
    }

    /// <summary>
    /// One leg off contributes nothing, so switching the other on is the same filter either way —
    /// the corner of a leg that is not in the path must not reach the coefficients.
    /// </summary>
    [Fact]
    public void ALegThatIsOffContributesNothing()
    {
        var onlyLf = new ScopeTriggerReject(LfReject: true, LfHz: 500.0, HfReject: false, HfHz: 50.0);

        Assert.Single(onlyLf.Sections(RateHz));
        AssertDb(-3.0103, MagnitudeDb(onlyLf, 500.0));
    }

    // ----------------------------------------------------------------- the delay

    /// <summary>
    /// The worst-case delay is a one-pole's group delay at DC, and the two legs add — which is the
    /// figure the panel shows, as a bound rather than as the shift any particular signal gets.
    /// </summary>
    [Theory]
    [InlineData(50.0, 3183.1)]
    [InlineData(100.0, 1591.5)]
    [InlineData(20000.0, 7.96)]
    public void TheWorstCaseDelayIsOneOverTwoPiFc(double cornerHz, double microseconds)
    {
        Assert.Equal(
            microseconds,
            new ScopeTriggerReject(LfReject: true, LfHz: cornerHz).WorstCaseDelaySeconds() * 1e6,
            1);

        Assert.Equal(
            microseconds,
            new ScopeTriggerReject(HfReject: true, HfHz: cornerHz).WorstCaseDelaySeconds() * 1e6,
            1);
    }

    [Fact]
    public void TheTwoLegsDelaysAdd()
    {
        var both = new ScopeTriggerReject(LfReject: true, LfHz: 100.0, HfReject: true, HfHz: 20000.0);

        Assert.Equal(1591.5 + 7.96, both.WorstCaseDelaySeconds() * 1e6, 1);
    }

    // ----------------------------------------------------------------- the defaults

    /// <summary>
    /// The literal defaults on the record are the constants beside it — a positional parameter's
    /// default cannot name a constant declared in the record's own body, so the two are written
    /// twice and this is what keeps them one figure.
    /// </summary>
    [Fact]
    public void TheLiteralDefaultsAreTheConstantsBesideThem()
    {
        var reject = default(ScopeTriggerReject);

        Assert.Equal(ScopeTriggerReject.DefaultLfHz, new ScopeTriggerReject(LfReject: true).LfHz);
        Assert.Equal(ScopeTriggerReject.DefaultHfHz, new ScopeTriggerReject(HfReject: true).HfHz);
        Assert.False(reject.LfReject);
        Assert.False(reject.HfReject);
    }

    /// <summary>
    /// An unstated corner reads as the default rather than as zero — the source-generated
    /// serializer's own trap, which <c>GraphicEqSettings.ResolvedStartHz</c> carries the reasoning
    /// for. Zero would answer an empty cascade, so a reject stored before the field existed would
    /// come back switched on and doing nothing.
    /// </summary>
    [Fact]
    public void AnUnstatedCornerReadsAsTheDefaultRatherThanAsZero()
    {
        var lf = new ScopeTriggerReject(LfReject: true, LfHz: 0.0);
        var hf = new ScopeTriggerReject(HfReject: true, HfHz: 0.0);

        Assert.Equal(ScopeTriggerReject.DefaultLfHz, lf.ResolvedLfHz);
        Assert.Equal(ScopeTriggerReject.DefaultHfHz, hf.ResolvedHfHz);
        Assert.Single(lf.Sections(RateHz));
        Assert.Single(hf.Sections(RateHz));
        AssertDb(-3.0103, MagnitudeDb(lf, ScopeTriggerReject.DefaultLfHz));
    }

    /// <summary>
    /// The default LF corner is above mains rather than on it, which is a decision: a one-pole
    /// corner at 50 Hz only halves the hum, and what makes a trigger ignore it is getting it well
    /// down.
    /// </summary>
    [Fact]
    public void TheDefaultLfCornerPutsMainsWellDown()
    {
        var reject = new ScopeTriggerReject(LfReject: true);

        AssertDb(-6.9897, MagnitudeDb(reject, 50.0));
        // And well below it, which is where a drifting baseline lives.
        AssertDb(-10.8318, MagnitudeDb(reject, 30.0));
        // While a signal a decade above is untouched.
        AssertDb(-0.0432, MagnitudeDb(reject, 1000.0));
    }

    /// <summary>
    /// A record's equality is by value, which is what lets the engine ask "has the coupling
    /// changed" — and what keeps a retune that leaves it alone from restarting the filter.
    /// </summary>
    [Fact]
    public void TwoRejectsWithTheSameSettingsAreEqual()
    {
        Assert.Equal(
            new ScopeTriggerReject(LfReject: true, LfHz: 120.0),
            new ScopeTriggerReject(LfReject: true, LfHz: 120.0));

        Assert.NotEqual(
            new ScopeTriggerReject(LfReject: true, LfHz: 120.0),
            new ScopeTriggerReject(LfReject: true, LfHz: 130.0));

        Assert.NotEqual(
            new ScopeTriggerReject(LfReject: true, LfHz: 120.0),
            new ScopeTriggerReject(LfReject: true, LfHz: 120.0, HfReject: true));
    }
}
