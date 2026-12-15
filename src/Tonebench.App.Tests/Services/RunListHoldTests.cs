using Tonebench.App.Services;

namespace Tonebench.App.Tests.Services;

public class RunListHoldTests
{
    private sealed class ManualClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 15, 9, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public void AHold_LastsALeaseFromItsLastRenewal_AndNoLonger()
    {
        var clock = new ManualClock();
        var hold = new RunListHold(clock);
        Assert.False(hold.Active);

        Assert.True(hold.Renew());
        clock.Now += RunListHold.Lease - TimeSpan.FromSeconds(1);
        Assert.True(hold.Active);

        // A renewal pushes the end out again, and says it was already held.
        Assert.False(hold.Renew());
        clock.Now += RunListHold.Lease - TimeSpan.FromSeconds(1);
        Assert.True(hold.Active);

        clock.Now += TimeSpan.FromSeconds(2);
        Assert.False(hold.Active);
    }

    [Fact]
    public void Releasing_EndsTheHoldAtOnce_AndSaysWhetherThereWasOne()
    {
        var hold = new RunListHold(new ManualClock());
        Assert.False(hold.Release());
        hold.Renew();
        Assert.True(hold.Release());
        Assert.False(hold.Active);
    }
}
