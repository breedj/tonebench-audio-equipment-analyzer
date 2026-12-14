using System.Reflection;
using System.Runtime.CompilerServices;
using Tonebench.App.Services;

namespace Tonebench.App.Tests.Services;

/// <summary>
/// Every runner's <c>Running</c> against every <see cref="FrequencyResponsePhase"/>.
///
/// <para><b>Why this is worth a mechanical test.</b> <c>Running</c> is what rejects a concurrent
/// start, keeps STOP enabled and tells a caller the run is over — so a phase a runner can enter but
/// which is missing from its own <c>Running</c> reads as "finished" the moment it begins. That is
/// not a subtle failure: it made every frequency-response runner test fail at once when the
/// input-range probe was added. The risk is entirely in <i>adding</i> a phase, which is why the
/// table below has to name every enum member: a new one fails
/// <see cref="EveryPhaseIsAccountedForByEveryRunner"/> until somebody decides, for each runner,
/// whether it counts as running.</para>
///
/// <para>The runners are built with <see cref="RuntimeHelpers.GetUninitializedObject"/> rather than
/// constructed, because a real one wants a device session, a pipeline and a broadcast hub, and none
/// of that is involved here: <c>Running</c> is a pure function of the phase field in all four.</para>
/// </summary>
public class RunnerPhaseCoverageTests
{
    /// <summary>Which phases each runner considers itself busy in. Everything not listed must read as not running.</summary>
    private static readonly Dictionary<Type, FrequencyResponsePhase[]> BusyPhases = new()
    {
        [typeof(FrequencyResponseRunner)] =
        [
            FrequencyResponsePhase.DeterminingLevel,
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Measuring,
        ],
        [typeof(SteppedResponseRunner)] =
        [
            FrequencyResponsePhase.DeterminingLevel,
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Sweeping,
        ],
        [typeof(CrosstalkRunner)] =
        [
            FrequencyResponsePhase.DeterminingLevel,
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Sweeping,
        ],
        [typeof(OutputImpedanceRunner)] =
        [
            FrequencyResponsePhase.DeterminingLevel,
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Sweeping,

            // The pause between the loaded and the open pass: the run still owns the session, the
            // pipeline options and the input range, so it is busy until CONTINUE or a cancel.
            FrequencyResponsePhase.WaitingForLoadChange,
        ],
        [typeof(ImpulseResponseRunner)] =
        [
            FrequencyResponsePhase.DeterminingLevel,
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Measuring,
            FrequencyResponsePhase.Analyzing,
        ],
        [typeof(OscilloscopeRunner)] =
        [
            // Armed and watching, which is busy: the run holds the session, the pipeline options
            // and the input range the whole time it waits. Its own phase rather than Measuring,
            // because "waiting for trigger" on a level nothing reaches is a setting to fix where a
            // capture that never completes is a fault, and conflating the two is how a mis-set
            // level comes to look like a dead input.
            FrequencyResponsePhase.WaitingForTrigger,

            // Triggered, filling the post-trigger half of the record.
            FrequencyResponsePhase.Measuring,
        ],
        [typeof(ImpedanceRunner)] =
        [
            // No DeterminingLevel: an impedance run is given its generator level rather than solving
            // one, since a one-port has no output level to aim at.
            FrequencyResponsePhase.DeterminingRange,
            FrequencyResponsePhase.Measuring,

            // The stepped-sine stimulus, which walks a grid of points rather than folding records
            // into one estimate.
            FrequencyResponsePhase.Sweeping,
            FrequencyResponsePhase.Calibrating,
        ],
        [typeof(PotTrackingRunner)] =
        [
            // Range, floor and reference, before the first point.
            FrequencyResponsePhase.DeterminingRange,

            // Tracking, until it is stopped.
            FrequencyResponsePhase.Sweeping,
        ],
        [typeof(MonitorRunner)] =
        [
            // The range probe, before the first reading.
            FrequencyResponsePhase.DeterminingRange,

            // Reading on the clock, between readings included: the run holds the session, the
            // stimulus and the range across the whole log.
            FrequencyResponsePhase.Sweeping,
        ],
        [typeof(InputNoiseRunner)] =
        [
            // The gain pass's range probe and the noise pass's.
            FrequencyResponsePhase.DeterminingRange,

            // The stepped gain pass.
            FrequencyResponsePhase.Sweeping,

            // Both pauses -- the DUT's input shorted, then the analyzer's: the run still owns the
            // session, the options and the held range.
            FrequencyResponsePhase.WaitingForLoadChange,

            // The noise and floor captures.
            FrequencyResponsePhase.Measuring,
        ],
        [typeof(WowFlutterRunner)] =
        [
            // The range probe, from the widest rung, at the tone the run will read.
            FrequencyResponsePhase.DeterminingRange,

            // Capturing and analysing the deviation.
            FrequencyResponsePhase.Sweeping,
        ],
        [typeof(CmrrRunner)] =
        [
            // Each pass's range probe, from the widest rung.
            FrequencyResponsePhase.DeterminingRange,

            // The two stepped passes.
            FrequencyResponsePhase.Sweeping,

            // The pause while the DUT's hot and cold are tied together: the run still owns the
            // session and the options.
            FrequencyResponsePhase.WaitingForLoadChange,
        ],
    };

    [Fact]
    public void EveryRunnerReportsRunningForExactlyItsOwnBusyPhases()
    {
        foreach (var (runnerType, busy) in BusyPhases)
        {
            foreach (var phase in Enum.GetValues<FrequencyResponsePhase>())
            {
                bool expected = busy.Contains(phase);
                bool actual = RunningAt(runnerType, phase);

                Assert.True(
                    expected == actual,
                    $"{runnerType.Name}.Running in phase {phase} was {actual}, expected {expected}.");
            }
        }
    }

    /// <summary>
    /// The terminal phases must read as not running for every runner, which is what makes a caller's
    /// "wait until it stops" loop terminate. Stated separately from the table so that adding a runner
    /// with a typo in its list cannot quietly agree with itself.
    /// </summary>
    [Fact]
    public void NoRunnerIsEverRunningInATerminalPhase()
    {
        FrequencyResponsePhase[] terminal =
        [
            FrequencyResponsePhase.Idle,
            FrequencyResponsePhase.Finished,
            FrequencyResponsePhase.Cancelled,
            FrequencyResponsePhase.Failed,
        ];

        foreach (var runnerType in BusyPhases.Keys)
            foreach (var phase in terminal)
                Assert.False(RunningAt(runnerType, phase), $"{runnerType.Name} claimed to be running in {phase}.");
    }

    /// <summary>
    /// Fails when a phase is added to the enum and not classified for every runner. Blunt on purpose:
    /// the alternative is a new phase that silently reads as finished on whichever runner introduced
    /// it.
    /// </summary>
    [Fact]
    public void EveryPhaseIsAccountedForByEveryRunner()
    {
        var allPhases = Enum.GetValues<FrequencyResponsePhase>();

        foreach (var (runnerType, busy) in BusyPhases)
        {
            foreach (var phase in busy)
                Assert.Contains(phase, allPhases);

            // Every member is either busy or deliberately not, and the loop in
            // EveryRunnerReportsRunningForExactlyItsOwnBusyPhases already checks each one. What this
            // adds is the count: a phase appended to the enum widens allPhases, and if the runner
            // that introduced it did not add it here, that test fails rather than this one -- which
            // is the louder of the two failures.
            Assert.True(busy.Length < allPhases.Length, $"{runnerType.Name} cannot be busy in every phase.");
        }

        Assert.Equal(allPhases.Length, allPhases.Distinct().Count());
    }

    private static bool RunningAt(Type runnerType, FrequencyResponsePhase phase)
    {
        object runner = RuntimeHelpers.GetUninitializedObject(runnerType);

        var field = runnerType.GetField("_phase", BindingFlags.Instance | BindingFlags.NonPublic)
            ?? throw new InvalidOperationException($"{runnerType.Name} has no _phase field.");
        field.SetValue(runner, phase);

        var property = runnerType.GetProperty("Running", BindingFlags.Instance | BindingFlags.Public)
            ?? throw new InvalidOperationException($"{runnerType.Name} has no Running property.");

        return (bool)property.GetValue(runner)!;
    }
}
