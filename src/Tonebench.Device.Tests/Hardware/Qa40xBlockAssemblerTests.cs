using System.Buffers;
using System.Buffers.Binary;
using System.Threading.Channels;
using Microsoft.Extensions.Logging.Abstractions;
using Tonebench.Device.Hardware;

namespace Tonebench.Device.Tests.Hardware;

/// <summary>
/// What the block assembler does with an RX transfer that came back short.
///
/// <para>A short bulk read is reported by the transport as a length and not as an error, so the
/// frames it failed to bring are simply absent. The pump has always counted and logged one. What
/// it did not do is tell anything downstream: the assembler appended exactly the frames it was
/// handed, the block sequence numbers stayed contiguous, and the record spanning the gap was
/// analysed as though it were continuous — a tone smeared into a skirt on a lifted floor, with no
/// flag on any block to say why and no way to tell it from a noisy DUT.</para>
///
/// <para>No device is needed for this: the assembler reads a channel of chunks, so a test can be
/// the pump.</para>
/// </summary>
public class Qa40xBlockAssemblerTests
{
    private const int ChunkFrames = 512;
    private const int BytesPerFrame = 8;
    private const double RangeDbv = 6.0;
    private const double SampleRateHz = 48_000.0;

    private static readonly Qa40xCalibration Calibration =
        Qa40xCalibration.FromPage(new byte[Qa40xRegisters.CalibrationPageBytes]);

    /// <summary>
    /// A chunk whose left slot counts frames from <paramref name="firstFrame"/>, so every sample
    /// that comes out says which captured frame it was.
    /// </summary>
    private static Qa40xUsbDevice.RxChunk Chunk(long firstFrame, int frames, bool endsShort = false)
    {
        byte[] buffer = ArrayPool<byte>.Shared.Rent(ChunkFrames * BytesPerFrame);
        for (int i = 0; i < frames; i++)
        {
            int raw = Raw(firstFrame + i);
            BinaryPrimitives.WriteInt32LittleEndian(buffer.AsSpan(i * BytesPerFrame), raw);
            BinaryPrimitives.WriteInt32LittleEndian(buffer.AsSpan((i * BytesPerFrame) + 4), -raw);
        }

        return new Qa40xUsbDevice.RxChunk(buffer, frames * BytesPerFrame, RangeDbv, SettleFrames: 0, endsShort);
    }

    /// <summary>The raw count standing for a frame index: large enough to survive float32, and never zero.</summary>
    private static int Raw(long frame) => (int)((frame + 1) * 100_000);

    private static float Volts(long frame) => (float)Calibration.AdcScaleFor(RangeDbv, 0).ToVolts(Raw(frame));

    /// <summary>Runs the assembler over the chunks and returns every block it produced: its first left sample, and its flag.</summary>
    private static List<(float FirstLeft, float LastLeft, bool AfterBreak, long Sequence)> Assemble(
        int blockFrames, params Qa40xUsbDevice.RxChunk[] chunks)
    {
        var source = Channel.CreateUnbounded<Qa40xUsbDevice.RxChunk>();
        foreach (var chunk in chunks)
            Assert.True(source.Writer.TryWrite(chunk));
        source.Writer.Complete();

        var assembler = new Qa40xUsbDevice.BlockAssembler(
            source.Reader, Calibration, new AcquisitionConfig(SampleRateHz, 2, blockFrames),
            NullLogger.Instance, adcChannelsSwapped: false);
        assembler.Start();

        var blocks = new List<(float, float, bool, long)>();
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (DateTime.UtcNow < deadline)
        {
            if (assembler.Reader.TryRead(out PcmBlock? block))
            {
                using (block)
                {
                    blocks.Add((
                        block.Samples[0], block.Samples[^2], block.StartsAfterDiscontinuity,
                        block.SequenceNumber));
                }

                continue;
            }

            if (assembler.Reader.Completion.IsCompleted)
                break;

            Thread.Sleep(1);
        }

        Assert.True(assembler.Reader.Completion.IsCompleted, "the assembler never finished the chunks it was given");
        assembler.StopAndJoin();
        return blocks;
    }

    /// <summary>The control: whole chunks make whole, unflagged blocks, each starting where the last ended.</summary>
    [Fact]
    public void WholeChunks_AssembleIntoContiguousUnflaggedBlocks()
    {
        var blocks = Assemble(
            blockFrames: 1024,
            Chunk(0, ChunkFrames), Chunk(512, ChunkFrames), Chunk(1024, ChunkFrames), Chunk(1536, ChunkFrames));

        Assert.Equal(2, blocks.Count);
        Assert.All(blocks, b => Assert.False(b.AfterBreak));
        Assert.Equal(Volts(0), blocks[0].FirstLeft);
        Assert.Equal(Volts(1023), blocks[0].LastLeft);
        Assert.Equal(Volts(1024), blocks[1].FirstLeft);
        Assert.Equal(Volts(2047), blocks[1].LastLeft);
    }

    /// <summary>
    /// The case the change exists for. 512 good frames, then a read that brought 100 of its 512:
    /// the 612 frames in hand end at a hole, so they are not joined to what follows, and the first
    /// block after it says the stream broke.
    /// </summary>
    [Fact]
    public void AShortRead_DropsTheHalfBuiltBlock_AndFlagsTheNextOne()
    {
        // Frames 612..1023 are the ones the short read did not bring.
        var blocks = Assemble(
            blockFrames: 1024,
            Chunk(0, ChunkFrames),
            Chunk(512, 100, endsShort: true),
            Chunk(1024, ChunkFrames), Chunk(1536, ChunkFrames),
            Chunk(2048, ChunkFrames), Chunk(2560, ChunkFrames));

        Assert.Equal(2, blocks.Count);

        // Starts on the first frame after the hole: nothing captured before it leaked in. Against
        // the old assembler this block began at frame 0, held the hole 612 frames in, and was
        // unflagged.
        Assert.Equal(Volts(1024), blocks[0].FirstLeft);
        Assert.Equal(Volts(2047), blocks[0].LastLeft);
        Assert.True(blocks[0].AfterBreak, "the block after a short read did not say the stream broke");

        // Once, not for ever.
        Assert.Equal(Volts(2048), blocks[1].FirstLeft);
        Assert.False(blocks[1].AfterBreak);

        // The numbering stays the consumer's own count of blocks, as it does across a range step.
        Assert.Equal([0L, 1L], blocks.Select(b => b.Sequence));
    }

    /// <summary>
    /// A block that the short read's own frames <i>completed</i> is whole — the hole is after it —
    /// so it goes out as it is and only its successor is across the gap.
    /// </summary>
    [Fact]
    public void ABlockCompletedByTheShortReadsOwnFrames_IsWhole_AndItsSuccessorIsFlagged()
    {
        var blocks = Assemble(
            blockFrames: 256,
            Chunk(0, 256, endsShort: true),
            Chunk(512, ChunkFrames));

        Assert.Equal(3, blocks.Count);

        Assert.Equal(Volts(0), blocks[0].FirstLeft);
        Assert.Equal(Volts(255), blocks[0].LastLeft);
        Assert.False(blocks[0].AfterBreak, "a block that ended before the hole was flagged as following it");

        Assert.Equal(Volts(512), blocks[1].FirstLeft);
        Assert.True(blocks[1].AfterBreak);

        Assert.Equal(Volts(768), blocks[2].FirstLeft);
        Assert.False(blocks[2].AfterBreak);
    }

    /// <summary>
    /// A read that timed out brings nothing at all — the transport reports that as a length of
    /// zero, deliberately not as an error — and that is a whole chunk missing.
    /// </summary>
    [Fact]
    public void AReadThatBroughtNothing_IsAHoleToo()
    {
        var blocks = Assemble(
            blockFrames: 512,
            Chunk(0, ChunkFrames),
            Chunk(512, 0, endsShort: true),
            Chunk(1024, ChunkFrames));

        Assert.Equal(2, blocks.Count);
        Assert.False(blocks[0].AfterBreak);
        Assert.Equal(Volts(1024), blocks[1].FirstLeft);
        Assert.True(blocks[1].AfterBreak);
    }
}
