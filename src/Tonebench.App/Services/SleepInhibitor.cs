using System.Runtime.InteropServices;

namespace Tonebench.App.Services;

/// <summary>
/// Keeps Windows from sleeping for as long as it is held — what a monitor run left going for an
/// hour needs, a sleeping PC ending it silently with nothing in the log to say why.
///
/// <para><b>System only, never the display</b>: the screen may go dark, which costs the measurement
/// nothing. And <b>a thread of its own</b>, because <c>SetThreadExecutionState</c> belongs to the
/// thread that calls it — set from an async method it would sit on whichever pool thread happened to
/// run that line, and be cleared or kept by whatever ran there next. The thread sets it, waits, and
/// clears it on the way out; a thread that ends clears it anyway, which makes a crash safe too.</para>
///
/// <para>A no-op off Windows: a Linux desktop's own inhibit is a D-Bus call to a session service this
/// app does not otherwise talk to, and the macOS build is run from source.</para>
/// </summary>
public sealed class SleepInhibitor : IDisposable
{
    private const uint EsContinuous = 0x80000000;
    private const uint EsSystemRequired = 0x00000001;

    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);

    private readonly ManualResetEventSlim _release = new(false);
    private readonly Thread? _thread;

    private SleepInhibitor(string reason, ILogger logger)
    {
        if (!OperatingSystem.IsWindows())
            return;

        _thread = new Thread(() =>
        {
            uint previous = SetThreadExecutionState(EsContinuous | EsSystemRequired);
            if (previous == 0)
                logger.LogWarning("Could not keep the system awake for {Reason}", reason);

            _release.Wait();
            SetThreadExecutionState(EsContinuous);
        })
        {
            IsBackground = true,
            Name = "Tonebench sleep inhibitor",
        };
        _thread.Start();
    }

    /// <summary>Holds the system awake until the returned object is disposed.</summary>
    public static SleepInhibitor Hold(string reason, ILogger logger) => new(reason, logger);

    public void Dispose()
    {
        _release.Set();
        _thread?.Join(TimeSpan.FromSeconds(1));
        _release.Dispose();
    }
}
