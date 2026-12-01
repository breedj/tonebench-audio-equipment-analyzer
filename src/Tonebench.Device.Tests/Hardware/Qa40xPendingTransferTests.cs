using LibUsbDotNet;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// What the transfer pump is told about one bulk transfer, with the library's completion stood in for
/// by a <see cref="TaskCompletionSource{TResult}"/> built the way LibUsbDotNet builds its own —
/// <see cref="TaskCreationOptions.RunContinuationsAsynchronously"/> included, since that option is
/// the whole reason <see cref="Qa40xTransport.PendingTransfer"/> exists.
///
/// <para>What is <b>not</b> tested here, and cannot honestly be: that a thread blocked in
/// <see cref="Qa40xTransport.PendingTransfer.Wait"/> is woken by the completing thread rather than
/// through the thread pool. That is a property of the runtime's own wait, visible only as latency
/// under a saturated pool, and it was measured rather than asserted — see
/// <c>docs/rules/performance-and-diagnostics.md</c>. These tests pin the half that is this code's:
/// which outcomes are a length, which are a lost device, and that nothing is reported early.</para>
/// </summary>
public class Qa40xPendingTransferTests
{
    private static (TaskCompletionSource<(Error Error, int Length)> Completion, Qa40xTransport.PendingTransfer Transfer) Submit(
        string phase = "data read")
    {
        var completion = new TaskCompletionSource<(Error Error, int Length)>(TaskCreationOptions.RunContinuationsAsynchronously);
        return (completion, new Qa40xTransport.PendingTransfer(completion.Task, phase));
    }

    [Fact]
    public void ATransferStillInFlight_IsNotCompleted_AndOneTheDeviceFinished_Is()
    {
        // The pump reads this off its newest queued read to tell whether the queue has run dry, so
        // "completed" must mean the device is done with it and nothing sooner.
        var (completion, transfer) = Submit();
        Assert.False(transfer.IsCompleted);

        completion.SetResult((Error.Success, 4096));
        Assert.True(transfer.IsCompleted);
    }

    [Fact]
    public void Wait_ReturnsTheBytesMoved()
    {
        var (completion, transfer) = Submit();
        completion.SetResult((Error.Success, 4096));

        Assert.Equal(4096, transfer.Wait());
    }

    [Fact]
    public void Wait_BlocksUntilTheTransferCompletes()
    {
        // Completed from another thread after the waiter is already inside Wait, which is the
        // ordinary case on a healthy stream: the pump arrives early and the device is the clock.
        var (completion, transfer) = Submit();
        int result = -1;
        var waiter = new Thread(() => result = transfer.Wait());
        waiter.Start();

        Assert.False(waiter.Join(TimeSpan.FromMilliseconds(100)), "Wait returned before the transfer had completed");

        completion.SetResult((Error.Success, 2048));
        Assert.True(waiter.Join(TimeSpan.FromSeconds(10)), "Wait did not return after the transfer completed");
        Assert.Equal(2048, result);
    }

    [Fact]
    public void ATimeout_IsALength_NotAnException()
    {
        // Deliberately not fatal, as it never was: a timed-out bulk transfer is a hiccup on a device
        // that is still there, and the short count is what tells the pump that frames are missing --
        // TransferPumpDiagnostics.RecordShortRead / RecordShortWrite take it from there.
        var (completion, transfer) = Submit();
        completion.SetResult((Error.Timeout, 0));

        Assert.Equal(0, transfer.Wait());
    }

    [Fact]
    public void AShortTransfer_ReportsItsOwnLength_SoTheCallerCanSeeItWasShort()
    {
        var (completion, transfer) = Submit("data write");
        completion.SetResult((Error.Success, 1024));

        Assert.Equal(1024, transfer.Wait());
    }

    [Theory]
    [InlineData((int)Error.NoDevice)]
    [InlineData((int)Error.Io)]
    [InlineData((int)Error.Pipe)]
    public void ACompletionThatSaysTheDeviceIsGone_IsTheDeviceLostException_NamingThePhase(int errorCode)
    {
        // The first of the library's two failure channels: a transfer that was submitted and then
        // completed unsuccessfully. The pump's own catch turns this into DeviceLost and a clean end
        // of the stream, so it has to arrive as this exception and no other.
        var error = (Error)errorCode;
        var (completion, transfer) = Submit("data write");
        completion.SetResult((error, 0));

        var thrown = Assert.Throws<Qa40xDeviceLostException>(() => transfer.Wait());
        Assert.Contains("data write", thrown.Message);
        Assert.Contains(error.ToString(), thrown.Message);
    }

    [Theory]
    [InlineData((int)Error.Overflow)]
    [InlineData((int)Error.Busy)]
    [InlineData((int)Error.Other)]
    public void AnErrorOnADeviceThatIsStillThere_IsNotReportedAsAnUnplug(int errorCode)
    {
        // Tearing the session down over one of these would be worse than the fault: the transfer
        // loop counts the missing bytes and carries on.
        var (completion, transfer) = Submit();
        completion.SetResult(((Error)errorCode, 512));

        Assert.Equal(512, transfer.Wait());
    }
}
