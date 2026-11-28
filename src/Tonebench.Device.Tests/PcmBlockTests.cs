using System.Buffers;

namespace Tonebench.Device.Tests;

/// <summary>
/// The block's ownership contract, which is the one thing about it that cannot be read off its own
/// surface: the buffer is rented, exactly one owner returns it, and a second return hands the same
/// array to two unrelated callers.
/// </summary>
public class PcmBlockTests
{
    private static PcmBlock Build(int frames = 4, int channels = 2, bool flagged = false)
    {
        int samples = frames * channels;
        float[] buffer = ArrayPool<float>.Shared.Rent(samples);
        for (int i = 0; i < samples; i++)
            buffer[i] = i + 1;

        return new PcmBlock(buffer, samples, 48_000.0, channels, sequenceNumber: 7, timestampTicks: 11, flagged);
    }

    /// <summary>
    /// <b>Flagging moves the buffer rather than copying it</b>, so the original must be left holding
    /// nothing. Two blocks over one rented array is the double-return this type's contract is about.
    /// </summary>
    [Fact]
    public void FlaggingTakesTheBufferWithIt_SoThereIsStillExactlyOneOwner()
    {
        PcmBlock original = Build();

        PcmBlock flagged = original.FlaggedAfterDiscontinuity();

        Assert.NotSame(original, flagged);
        Assert.True(flagged.StartsAfterDiscontinuity);
        Assert.False(original.StartsAfterDiscontinuity);

        // The original is spent: reading it throws rather than handing out an array that now has
        // another owner.
        Assert.Throws<ObjectDisposedException>(() => original.Samples.Length);

        // And its Dispose is a no-op, so the usual `block.Dispose()` in a consumer's loop cannot
        // return the array out from under the block that was yielded in its place.
        original.Dispose();
        Assert.Equal([1f, 2f, 3f, 4f, 5f, 6f, 7f, 8f], flagged.Samples.ToArray());

        flagged.Dispose();
    }

    [Fact]
    public void FlaggingCarriesEverythingElseAcrossUnchanged()
    {
        PcmBlock flagged = Build(frames: 3, channels: 2).FlaggedAfterDiscontinuity();

        Assert.Equal(48_000.0, flagged.SampleRateHz);
        Assert.Equal(2, flagged.ChannelCount);
        Assert.Equal(6, flagged.SampleCount);
        Assert.Equal(3, flagged.FrameCount);
        Assert.Equal(7, flagged.SequenceNumber);
        Assert.Equal(11, flagged.TimestampTicks);

        flagged.Dispose();
    }

    /// <summary>
    /// A block that already says the stream broke is returned as it is — no second instance, so no
    /// second owner, and a caller that flags unconditionally cannot leak.
    /// </summary>
    [Fact]
    public void FlaggingOneThatIsAlreadyFlagged_IsTheSameBlock()
    {
        PcmBlock block = Build(flagged: true);

        Assert.Same(block, block.FlaggedAfterDiscontinuity());
        Assert.Equal(8, block.Samples.Length);

        block.Dispose();
    }

    [Fact]
    public void FlaggingADisposedBlock_Throws()
    {
        PcmBlock block = Build();
        block.Dispose();

        Assert.Throws<ObjectDisposedException>(() => block.FlaggedAfterDiscontinuity());
    }
}
