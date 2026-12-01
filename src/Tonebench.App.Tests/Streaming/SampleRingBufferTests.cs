using Tonebench.App.Streaming;

namespace Tonebench.App.Tests.Streaming;

/// <summary>
/// <see cref="SampleRingBuffer.Reset"/> rewinds the write index and does not clear the storage.
///
/// <para>The clear cost time inside two locks at once — the buffer's own, and the pipeline's
/// set lock, which a flush holds across both channels and the acquisition drain loop blocks on:
/// 1.04 ms median and 2.7 ms worst per flush at 1,048,576 points, against 0.3 µs without it. It was
/// never needed, and these are the two properties that make that true: the buffer does not report
/// itself full until a whole window of <i>new</i> samples has landed, and by then every slot has
/// been overwritten — wherever the write head stood when the reset came.</para>
/// </summary>
public class SampleRingBufferTests
{
    private const int Capacity = 64;

    private static void Append(SampleRingBuffer buffer, float value, int count)
    {
        float[] samples = new float[count];
        Array.Fill(samples, value);
        buffer.AppendInterleaved(samples, channelIndex: 0, channelCount: 1);
    }

    /// <summary>
    /// The old epoch's samples never appear in a snapshot, from any write position — including the
    /// ones that leave the head part way round the storage, where an unwrapped copy would start in
    /// the middle of the stale data.
    /// </summary>
    [Theory]
    [InlineData(64)]
    [InlineData(65)]
    [InlineData(100)]
    [InlineData(127)]
    [InlineData(1000)]
    public void AfterAReset_ASnapshotHoldsOnlyWhatArrivedSinceIt(int writtenBeforeReset)
    {
        var buffer = new SampleRingBuffer(Capacity);
        Append(buffer, value: 9.0f, writtenBeforeReset);
        Assert.True(buffer.IsFull);

        buffer.Reset();

        // One short of a window: not full, so nothing may read it yet -- which is the contract the
        // missing clear rests on.
        float[] ramp = [.. Enumerable.Range(0, Capacity).Select(i => (float)(i + 1))];
        buffer.AppendInterleaved(ramp.AsSpan(0, Capacity - 1), channelIndex: 0, channelCount: 1);
        Assert.False(buffer.IsFull, "the buffer called itself full while one slot still held the previous epoch's sample");
        Assert.Equal(Capacity - 1, buffer.SamplesWritten);

        buffer.AppendInterleaved(ramp.AsSpan(Capacity - 1, 1), channelIndex: 0, channelCount: 1);
        Assert.True(buffer.IsFull);

        double[] snapshot = new double[Capacity];
        buffer.SnapshotLatest(snapshot);

        // In order, oldest first, and not one 9.0 among them.
        Assert.Equal(ramp.Select(v => (double)v), snapshot);
    }

    /// <summary>
    /// The same with a discard booked: the discarded samples do not count towards the window, so
    /// the buffer still fills entirely from what came after them.
    /// </summary>
    [Fact]
    public void AfterAResetWithADiscard_TheWindowIsWhatFollowedTheDiscard()
    {
        var buffer = new SampleRingBuffer(Capacity);
        Append(buffer, value: 9.0f, count: 150);

        buffer.Reset(discardSamples: 40);
        Append(buffer, value: 5.0f, count: 40);
        Assert.Equal(0, buffer.SamplesWritten);

        Append(buffer, value: 1.0f, count: Capacity);
        Assert.True(buffer.IsFull);

        double[] snapshot = new double[Capacity];
        buffer.SnapshotLatest(snapshot);
        Assert.All(snapshot, v => Assert.Equal(1.0, v));
    }
}
