using System.Buffers.Binary;
using System.Diagnostics;
using LibUsbDotNet;
using LibUsbDotNet.LibUsb;
using LibUsbDotNet.Main;

namespace Tonebench.Device.Hardware;

/// <summary>
/// Raised internally when a transfer fails with an error that indicates the physical device is
/// gone (<see cref="Error.NoDevice"/>, or an IO/pipe error on the data plane consistent with an
/// unplug). Caught inside <see cref="Qa40xUsbDevice"/> and translated into
/// <see cref="IAnalyzerDevice.DeviceLost"/> plus a clean end of the stream — never allowed to
/// propagate out of <see cref="IAnalyzerDevice.StreamAsync"/>.
///
/// Public because it also escapes the *non*-streaming paths (a register write from
/// <c>SetOutputRangeAsync</c>, the liveness ping), where there is no stream to end cleanly and the
/// app has to turn it into a "device was unplugged" answer rather than a 500.
/// </summary>
public sealed class Qa40xDeviceLostException(string message) : Exception(message);

/// <summary>
/// Thrown by <see cref="Qa40xTransport.Open"/> when no QA40x analyzer is found. Public, unlike its two
/// siblings here, because "nothing plugged in" is an ordinary state the app has to handle rather
/// than a transport-internal failure: <c>DeviceLifecycleHostedService</c> catches this one to keep
/// startup going, and logs it without a stack trace since there is nothing to diagnose.
/// </summary>
public sealed class Qa40xDeviceNotFoundException(string message) : Exception(message);

/// <summary>
/// Thrown by <see cref="Qa40xTransport.Open"/> when a QA40x analyzer is present but its interface cannot be
/// claimed — i.e. another process still holds the handle. Distinct from
/// <see cref="Qa40xDeviceNotFoundException"/> and from any later protocol failure so the log says
/// which of the two "device unreachable after exit" causes is in play.
/// </summary>
internal sealed class Qa40xDeviceBusyException(string message, Exception inner) : Exception(message, inner);

/// <summary>
/// LibUsbDotNet 3.x plumbing for the QA40x family: device open/claim/close, the 5-byte big-endian
/// register read/write framing (docs/protocol.md §2.1/§2.2), and queued bulk data transfers on
/// the streaming endpoint pair. No protocol semantics beyond raw framing live here — register
/// meanings are in <see cref="Qa40xRegisters"/>, calibration in <see cref="Qa40xCalibration"/>.
///
/// Endpoint addresses/transfer type: EP1 (register channel) and EP2 (data channel), both bulk —
/// reference/PyQa40x-main/PyQa40x-main/src/PyQa40x/registers.py:15-16 and stream.py:22-23,58,64
/// (usb1.ENDPOINT_IN|OUT, setBulk), corroborated by
/// reference/qa40x-rs-main/qa40x-rs-main/src-tauri/src/qa40x/transport.rs:10,136. In LibUsbDotNet
/// 3.x terms these are <see cref="ReadEndpointID.Ep01"/>/<see cref="WriteEndpointID.Ep01"/>
/// (registers) and <see cref="ReadEndpointID.Ep02"/>/<see cref="WriteEndpointID.Ep02"/> (data) —
/// the same enum members reference/qa40x-baremetal/QA40x_BareMetal/Usb.cs:111-115 uses.
/// </summary>
internal sealed class Qa40xTransport : IDisposable
{
    /// <summary>Register channel read/write timeout (Usb.cs:74: <c>RegReadWriteTimeout = 20</c>).</summary>
    private const int RegisterTimeoutMs = 20;

    /// <summary>Data channel read/write timeout (Usb.cs:75: <c>MainI2SReadWriteTimeout = 1000</c>).</summary>
    private const int DataTimeoutMs = 1000;

    private readonly UsbContext _context = new();
    private readonly SemaphoreSlim _registerLock = new(1, 1);

    /// <summary>
    /// Teardown tracing. Every step below can block in native code with no timeout reachable from
    /// managed code, so the only way to know which one hung is a log line before and after each.
    /// Set by <see cref="Qa40xUsbDevice"/> right after construction.
    /// </summary>
    public Action<string>? TraceTeardown { get; set; }

    private IUsbDevice? _device;
    private UsbEndpointWriter? _regWriter;
    private UsbEndpointReader? _regReader;
    private DataWriter? _dataWriter;
    private DataReader? _dataReader;

    /// <summary>
    /// The streaming endpoint pair, as subclasses of the library's own reader and writer whose one
    /// addition is to hand out the task the library completes a transfer with —
    /// <see cref="BeginDataRead"/> and <see cref="PendingTransfer"/> say why that task and not the
    /// one <c>ReadAsync</c>/<c>WriteAsync</c> return.
    ///
    /// <para>Built with <c>new</c> rather than <c>IUsbDevice.OpenEndpointReader</c>, which is all
    /// that method does itself (LibUsbDotNet 3.0.224, <c>UsbDevice.OpenEndpointReader</c>: a
    /// disposed check, then <c>new UsbEndpointReader(this, size, alt, id, type)</c>) — there is no
    /// registry of open endpoints to be missing from. The alternate-interface argument is 0, the
    /// only setting interface 0 has; the library uses it for the <c>EndpointInfo</c> descriptor
    /// lookup and for nothing on the transfer path.</para>
    /// </summary>
    private sealed class DataReader(IUsbDevice device)
        : UsbEndpointReader(device, DefReadBufferSize, 0, ReadEndpointID.Ep02, EndpointType.Bulk)
    {
        public Task<(Error Error, int Length)> Submit(Memory<byte> buffer, int timeoutMs) =>
            TransferAsync(buffer, timeoutMs);
    }

    /// <inheritdoc cref="DataReader"/>
    private sealed class DataWriter(IUsbDevice device)
        : UsbEndpointWriter(device, 0, WriteEndpointID.Ep02, EndpointType.Bulk)
    {
        public Task<(Error Error, int Length)> Submit(Memory<byte> buffer, int timeoutMs) =>
            TransferAsync(buffer, timeoutMs);
    }

    /// <summary>
    /// Which model answered, available only once <see cref="Open"/> has succeeded.
    ///
    /// <para>This is the <i>only</i> place the model can be established, which is why it is detected
    /// here rather than configured: the product id that opened is the one fact on the bus that names
    /// the hardware. <c>Qa40xUsbDevice</c> reads it for its capabilities, its generator ceiling and
    /// the name it reports.</para>
    /// </summary>
    public Qa40xModel? Model { get; private set; }

    /// <summary>
    /// Opens a QA40x analyzer, claims interface 0 (Usb.cs:104-109), and opens all four endpoints.
    /// Synchronous: every LibUsbDotNet call it makes (Find/Open/SetConfiguration/ClaimInterface/
    /// OpenEndpoint*) is itself synchronous.
    ///
    /// <para><b>Each known product id is tried in turn, and the VID is never matched on its own.</b>
    /// 0x16c0 is a shared "free" VID block rather than QuantAsylum's own, so it identifies neither
    /// the model nor the vendor: the QA451 programmable load is 0x16c0:0x4e35
    /// (<see cref="Qa451Protocol.Qa451ProductId"/>) and a great many unrelated V-USB devices share
    /// the block too. A VID-only finder would therefore claim interface 0 of whatever answered
    /// first — see <see cref="Qa40xModel.All"/> for the order and why the QA403 leads it.</para>
    /// </summary>
    public void Open()
    {
        IUsbDevice? device = null;
        Qa40xModel? model = null;
        foreach (var candidate in Qa40xModel.All)
        {
            device = _context.Find(new UsbDeviceFinder { Vid = Qa40xRegisters.Qa40xVendorId, Pid = candidate.ProductId });
            if (device is not null)
            {
                model = candidate;
                break;
            }
        }

        if (device is null || model is null)
        {
            var tried = string.Join(", ", Qa40xModel.All.Select(m => $"{m.ProductName} 0x{m.ProductId:x4}"));
            throw new Qa40xDeviceNotFoundException(
                $"No QA40x analyzer found (VID 0x{Qa40xRegisters.Qa40xVendorId:x4}; tried {tried}).");
        }

        // Open/claim failures are reported distinctly from every later failure because they separate
        // the two very different reasons a QA403 goes unreachable after this app exits, which
        // otherwise look identical from the outside ("can't connect, must power-cycle"):
        //
        //   * claim fails  -> the handle is still held. Some process still has the interface — most
        //                     likely a previous instance of this app that never exited (libusb_close
        //                     can block forever in native code; see Qa40xUsbDevice.StreamAsync's
        //                     remarks). Power-cycling "fixes" it only because re-enumeration
        //                     invalidates the zombie's handle. Killing that process is the real fix.
        //   * claim succeeds, register exchange then fails -> the handle is free but the *device* is
        //                     still streaming from a previous session. That is what ConnectAsync's
        //                     StreamingStop + EP2 drain recovery exists for.
        //
        // Guessing between these is what made the first two attempts at this bug miss.
        try
        {
            device.Open();
            device.SetConfiguration(1);
            device.ClaimInterface(0);
        }
        // There is a third reason, and until 2026-11-08 it wore the first one's message: the handle
        // is free and nothing is streaming, but this process is not *allowed* to open the device.
        // LIBUSB_ERROR_ACCESS is its own code, so it need not be guessed at — and "another process
        // still holds it" sends the reader hunting for a zombie that is not there. The commonest
        // cause by far is a Linux bench with no udev rule installed (or a user not in plugdev),
        // which is the one setup step the .deb cannot perform for you; on Windows it is a device
        // with no WinUSB/libusbK driver bound. The platform's own fix is named because the three
        // are different, and the message is the only thing a remote tester has to go on.
        catch (Exception ex)
        {
            try { device.Dispose(); } catch { /* best-effort */ }

            string cause = ex is UsbException { ErrorCode: Error.Access }
                ? "This process is not allowed to open it. "
                    + (OperatingSystem.IsLinux()
                        ? "On Linux that is the udev rule: install packaging/udev/99-qa403.rules into "
                            + "/etc/udev/rules.d, reload with `udevadm control --reload-rules && udevadm trigger`, "
                            + "and make sure your user is in the plugdev group (a group change needs a new login)."
                        : OperatingSystem.IsMacOS()
                            ? "On macOS a vendor-specific interface normally needs no driver or entitlement, so this "
                                + "is unexpected — something else may have claimed the device."
                            : "On Windows that usually means no WinUSB or libusbK driver is bound to it.")
                : "Another process still holds it — check for a leftover Tonebench.App process and end it. ";

            throw new Qa40xDeviceBusyException(
                $"Found a {model.ProductName} but could not open and claim interface 0. {cause}"
                    + $" Underlying error: {ex.Message}",
                ex);
        }

        _device = device;
        Model = model;
        _regWriter = device.OpenEndpointWriter(WriteEndpointID.Ep01);
        _regReader = device.OpenEndpointReader(ReadEndpointID.Ep01);
        _dataWriter = new DataWriter(device);
        _dataReader = new DataReader(device);
    }

    // LibUsbDotNet's event-handling thread is deliberately left at the priority the library gives
    // it. Raising it was tried (2026-12-01): it is the one thread every completion passes through,
    // it is unnamed and at Normal priority, and the only handle on it is a private field of
    // UsbContext. Measured on a QA403 at 192 kHz with every core kept busy by pool work, seven
    // 60 s runs each way: raised, two runs had 123 and 141 iterations more than 20 ms late and the
    // other five had 1794-2003; not raised, all seven had 1397-2009. A gain that appears in two
    // runs of seven for no known reason is not one to reach into a library's private state for.
    // See docs/rules/performance-and-diagnostics.md.

    /// <summary>
    /// Writes a register (Usb.cs:247-261,276-284): 5-byte frame <c>[reg][value:4 big-endian]</c>.
    /// Serialized against <see cref="ReadRegisterAsync"/> via <see cref="_registerLock"/> so a
    /// two-step read can't be interleaved with a write from another caller (Usb.cs:69,
    /// "so a two-step register read can't be interleaved with a write").
    /// </summary>
    public async Task WriteRegisterAsync(byte reg, uint value, CancellationToken ct)
    {
        if (reg >= Qa40xRegisters.ReadFlag)
            throw new ArgumentOutOfRangeException(nameof(reg), reg, "Register values >= 0x80 are reserved for reads.");

        var writer = _regWriter ?? throw new InvalidOperationException("Transport not open.");
        byte[] frame = BuildRegisterFrame(reg, value);

        await _registerLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            var (error, _) = await TransferAsync(
                () => writer.WriteAsync(frame, 0, frame.Length, RegisterTimeoutMs), "register write").ConfigureAwait(false);
            ThrowIfDeviceLost(error, "register write");
        }
        finally
        {
            _registerLock.Release();
        }
    }

    /// <summary>
    /// Reads a register (Usb.cs:211-240, protocol.md §2.2): write <c>0x80+reg</c> with value 0,
    /// then read 4 bytes back and reassemble big-endian.
    /// </summary>
    public async Task<uint> ReadRegisterAsync(byte reg, CancellationToken ct)
    {
        var writer = _regWriter ?? throw new InvalidOperationException("Transport not open.");
        var reader = _regReader ?? throw new InvalidOperationException("Transport not open.");
        byte[] frame = BuildRegisterFrame((byte)(Qa40xRegisters.ReadFlag + reg), 0);
        byte[] readBuffer = new byte[4];

        await _registerLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            var (writeError, _) = await TransferAsync(
                () => writer.WriteAsync(frame, 0, frame.Length, RegisterTimeoutMs), "register read (write phase)").ConfigureAwait(false);
            ThrowIfDeviceLost(writeError, "register read (write phase)");

            var (readError, readLength) = await TransferAsync(
                () => reader.ReadAsync(readBuffer, 0, readBuffer.Length, RegisterTimeoutMs), "register read (read phase)").ConfigureAwait(false);
            ThrowIfDeviceLost(readError, "register read (read phase)");
            if (readLength == 0)
                throw new InvalidOperationException($"Register {reg} read returned no data.");

            return BinaryPrimitives.ReadUInt32BigEndian(readBuffer);
        }
        finally
        {
            _registerLock.Release();
        }
    }

    /// <summary>
    /// One bulk transfer in flight on the data endpoint: something to ask whether the device has
    /// finished with it, and something to block on until it has.
    ///
    /// <para><b>Why this exists instead of a <see cref="Task{TResult}"/> from an <c>async</c>
    /// method, which is what the pump held until 2026-12-01.</b> LibUsbDotNet completes a transfer
    /// on its own event-handling thread by setting a <see cref="TaskCompletionSource{TResult}"/>
    /// created with <see cref="TaskCreationOptions.RunContinuationsAsynchronously"/>
    /// (<c>AsyncTransfer.TransferAsync</c>, 3.0.224). With that option the first <c>await</c>
    /// continuation is always <i>queued to the thread pool</i> — and the pump was waiting three
    /// <c>await</c>s deep: the library's own <c>ReadAsync</c>, then this class's
    /// <c>TransferAsync</c> wrapper, then <c>ReadDataAsync</c>. So the dedicated, AboveNormal
    /// transfer thread — created precisely so that it would not depend on the pool — was woken by
    /// a Normal-priority pool work item on every single transfer, and every measured pump stall
    /// was time spent in exactly that wait ("read wait"). It is what the 128 ms queue and the
    /// raised pool floor were both sized against.</para>
    ///
    /// <para>A thread that <i>blocks</i> on that same task is not a continuation in that sense: its
    /// wake-up is an internal completion action that the runtime invokes inline whatever the option
    /// says, so the event thread sets the waiter's event directly and the pool is not involved.
    /// That is all <see cref="Wait"/> does — block on the library's task itself. Measured, 3000
    /// wake-ups per case with the pool kept busy: through the wrappers, mean 3.1 ms and worst
    /// 86.5 ms at the app's pool floor (mean 21 ms at the runtime's default floor); blocked
    /// directly, mean 0.8 ms and worst 28 ms. See <c>docs/rules/performance-and-diagnostics.md</c>
    /// for what it measured on the device.</para>
    ///
    /// <para><b>What it bought on the device, and what it did not.</b> Half the transport's idle
    /// cost together with the inline hand-off to the assembler — 8.5 % of a core to 4.2 % at
    /// 192 kHz — and 60 % less allocation, the wrappers having been three state machines and tasks
    /// per transfer. It did <b>not</b> shorten a stall: with every core kept busy the worst pump
    /// iteration is 50–70 ms before and after, and 7–8 % of iterations still run more than 20 ms
    /// late. That delay is upstream of this wait, in the library's event thread or below it, so the
    /// 128 ms queue is still what absorbs it and must not be shortened on the strength of this.</para>
    ///
    /// <para>The other thing it removes is a copy: <c>UsbEndpointWriter.WriteAsync</c> takes a
    /// <see cref="ReadOnlyMemory{T}"/>, and the library's only path for one rents a second buffer
    /// and copies the whole chunk into it. The non-copying overload is the one this goes
    /// through.</para>
    /// </summary>
    internal readonly struct PendingTransfer
    {
        private readonly Task<(Error Error, int Length)> _completion;
        private readonly string _phase;

        internal PendingTransfer(Task<(Error Error, int Length)> completion, string phase)
        {
            _completion = completion;
            _phase = phase;
        }

        /// <summary>
        /// Whether the transfer has completed, without waiting. True the moment the library's event
        /// thread has seen the completion — there is no pool hop between that and this any more,
        /// which is what lets the pump use it to tell whether its queue has run dry
        /// (<see cref="TransferPumpDiagnostics.OverrunIterations"/>).
        /// </summary>
        public bool IsCompleted => _completion.IsCompleted;

        /// <summary>
        /// Blocks the calling thread until the transfer completes and returns the number of bytes
        /// moved. <b>For a dedicated thread only</b>: this is a synchronous wait, which is the point
        /// of it and exactly what a pool thread must not do.
        ///
        /// <para>A short count is not an error here, and neither is a timeout — only
        /// <see cref="Error.NoDevice"/>/Io/Pipe are fatal, as <see cref="ThrowIfDeviceLost"/> says —
        /// so a caller that cares whether the DAC received what it was sent, or the capture what it
        /// asked for, has to compare the result with the length it submitted. Discarding it hides a
        /// completely dead direction behind a healthy-looking loop.</para>
        /// </summary>
        public int Wait()
        {
            var (error, length) = _completion.GetAwaiter().GetResult();
            ThrowIfDeviceLost(error, _phase);
            return length;
        }
    }

    /// <summary>
    /// Submits one bulk read on the data endpoint (Usb.cs:341-346,352-364 shape) and returns at once
    /// with a handle on it. Takes an explicit <paramref name="count"/> rather than always reading
    /// <c>buffer.Length</c> so callers can pass an <see cref="System.Buffers.ArrayPool{T}"/>-rented
    /// buffer, which is commonly larger than requested.
    ///
    /// <para><b>The buffer belongs to the transfer until it completes.</b> The library pins it and
    /// hands the pointer to libusb, so it must not be returned to a pool, reused or read before
    /// <see cref="PendingTransfer.Wait"/> has returned (or thrown).</para>
    ///
    /// <para>A submit that fails because the device has gone throws
    /// <see cref="Qa40xDeviceLostException"/> from here, not from <see cref="PendingTransfer.Wait"/>
    /// — the second of the library's two failure channels, see <see cref="TransferAsync"/>.</para>
    /// </summary>
    public PendingTransfer BeginDataRead(byte[] buffer, int count)
    {
        var reader = _dataReader ?? throw new InvalidOperationException("Transport not open.");
        try
        {
            return new PendingTransfer(reader.Submit(buffer.AsMemory(0, count), DataTimeoutMs), "data read");
        }
        catch (UsbException ex) when (IsDisconnect(ex))
        {
            throw new Qa40xDeviceLostException($"QA40x data read failed with {ex.ErrorCode} — device appears disconnected.");
        }
    }

    /// <summary>
    /// Submits one bulk write on the data endpoint (Usb.cs:304-320 shape) and returns at once with a
    /// handle on it. Everything <see cref="BeginDataRead"/> says applies, and the buffer rule
    /// matters more here than there: the bytes are sent from the caller's own buffer, with no copy
    /// in between, so returning it to the pool before the transfer completes would put another
    /// renter's data on the DAC.
    /// </summary>
    public PendingTransfer BeginDataWrite(byte[] buffer, int length)
    {
        var writer = _dataWriter ?? throw new InvalidOperationException("Transport not open.");
        try
        {
            return new PendingTransfer(writer.Submit(buffer.AsMemory(0, length), DataTimeoutMs), "data write");
        }
        catch (UsbException ex) when (IsDisconnect(ex))
        {
            throw new Qa40xDeviceLostException($"QA40x data write failed with {ex.ErrorCode} — device appears disconnected.");
        }
    }

    /// <summary>
    /// Reads and discards whatever the device has already queued on the data endpoint, until a read
    /// comes back empty or times out. Used once at connect, right after StreamingStop, to clear a
    /// device left mid-stream by a host that died — the stale bytes would otherwise be interpreted
    /// as the first samples of the next acquisition, and can keep the register channel out of step.
    /// Bounded by <paramref name="maxChunks"/> as well as by the empty-read exit so a device that
    /// genuinely will not stop can never spin here forever. Returns the byte count discarded.
    /// </summary>
    public async Task<int> DrainDataEndpointAsync(CancellationToken ct, int maxChunks = 64)
    {
        var reader = _dataReader ?? throw new InvalidOperationException("Transport not open.");
        byte[] scratch = new byte[4096];
        int total = 0;

        for (int i = 0; i < maxChunks; i++)
        {
            ct.ThrowIfCancellationRequested();

            // Short timeout on purpose: on an idle device every one of these costs the full wait, so
            // the drain must not use the 1000 ms DataTimeoutMs the streaming path needs.
            var (error, length) = await TransferAsync(
                () => reader.ReadAsync(scratch, 0, scratch.Length, 50), "data-endpoint drain").ConfigureAwait(false);
            if (error is Error.NoDevice)
                throw new Qa40xDeviceLostException("QA40x data-endpoint drain failed with NoDevice — device appears disconnected.");
            if (length <= 0)
                break;

            total += length;
        }

        return total;
    }

    /// <summary>
    /// Runs one LibUsbDotNet transfer, normalising the *second* way it reports a vanished device.
    ///
    /// Every transfer here has two failure channels, and only one of them was being watched.
    /// <c>WriteAsync</c>/<c>ReadAsync</c> hand back an <see cref="Error"/> for a transfer that
    /// completed unsuccessfully — that is what <see cref="ThrowIfDeviceLost"/> covers — but when the
    /// submit itself fails, <c>AsyncTransfer.TransferAsync</c> calls <c>ErrorExtensions.ThrowOnError</c>
    /// and a <see cref="UsbException"/> comes out instead. Unplugging a connected QA403 and then
    /// writing a register takes exactly that path: <c>UsbException: Input/Output Error</c> escaped the
    /// transport untranslated, so <see cref="Qa40xUsbDevice"/> never saw a device-lost signal, never
    /// raised <see cref="IAnalyzerDevice.DeviceLost"/>, and the app answered the user's Run press with
    /// a 500 and a stack trace.
    /// </summary>
    private static async Task<(Error Error, int Length)> TransferAsync(
        Func<Task<(Error, int)>> transfer, string phase)
    {
        try
        {
            var (error, length) = await transfer().ConfigureAwait(false);
            return (error, length);
        }
        catch (UsbException ex) when (IsDisconnect(ex))
        {
            throw new Qa40xDeviceLostException($"QA40x {phase} failed with {ex.ErrorCode} — device appears disconnected.");
        }
    }

    /// <summary>
    /// Whether a failed <i>submit</i> means the device has gone. The same three codes as
    /// <see cref="ThrowIfDeviceLost"/>, plus NotFound: a handle whose device has been removed.
    /// Anything else (Timeout, Busy, Overflow...) is a transfer problem on a device that is still
    /// there, and must keep its own exception rather than being reported as an unplug.
    /// </summary>
    private static bool IsDisconnect(UsbException ex) =>
        ex.ErrorCode is Error.NoDevice or Error.Io or Error.Pipe or Error.NotFound;

    /// <summary><see cref="Error.NoDevice"/> is documented by LibUsbDotNet itself as "it may have been disconnected" — the one unambiguous disconnect signal. Io/Pipe are also treated as disconnect since a freshly-unplugged bulk endpoint on Windows/Linux commonly surfaces as one of those instead of NoDevice.</summary>
    private static void ThrowIfDeviceLost(Error error, string phase)
    {
        if (error is Error.NoDevice or Error.Io or Error.Pipe)
            throw new Qa40xDeviceLostException($"QA40x {phase} failed with {error} — device appears disconnected.");
    }

    /// <summary>5-byte register frame: [reg][value:4 big-endian] (Extensions.cs:11-16, Usb.cs:276-284).</summary>
    private static byte[] BuildRegisterFrame(byte reg, uint value)
    {
        byte[] frame = new byte[5];
        frame[0] = reg;
        BinaryPrimitives.WriteUInt32BigEndian(frame.AsSpan(1), value);
        return frame;
    }

    public void Dispose()
    {
        var stopwatch = Stopwatch.StartNew();
        void Trace(string step) => TraceTeardown?.Invoke($"{step} at {stopwatch.ElapsedMilliseconds} ms");

        Trace("transport dispose: begin");

        try
        {
            if (_device is { IsOpen: true } openDevice)
                openDevice.ReleaseInterface(0);

            Trace("transport dispose: interface released");
        }
        catch (Exception ex)
        {
            // Best-effort on teardown — the device may already be gone.
            Trace($"transport dispose: interface release failed ({ex.GetType().Name})");
        }

        try
        {
            // Dispose, not just Close(). These are different operations in LibUsbDotNet 3.0.224 and
            // only Close() was being called, which is the whole cause of the 0xC0000005 crash in
            // NativeMethods.UnrefDevice seen on the finalizer thread. Two distinct native resources
            // are in play: Close() releases the *device handle* (libusb_close), while the underlying
            // *device reference* (libusb_unref_device) is released by the Device SafeHandle, which
            // only UsbDevice.Dispose() disposes (UsbDevice.cs:231-239). UsbContext.Find() hands back
            // its match via Clone() — `new UsbDevice(NativeMethods.RefDevice(device), ...)`
            // (UsbDevice.cs:219-222) — so that reference is ours to release. Left undisposed it stays
            // reachable through _device, survives any GC we force here, and is finalized only once
            // this transport itself becomes garbage — by which point _context.Dispose() below has
            // already freed the libusb context out from under it, and the unref faults.
            _device?.Dispose();
            Trace("transport dispose: device disposed (libusb_close returned)");
        }
        catch (Exception ex)
        {
            // Best-effort on teardown — the device may already be gone.
            Trace($"transport dispose: device dispose failed ({ex.GetType().Name})");
        }
        finally
        {
            _device = null;
        }

        _registerLock.Dispose();

        // Backstop only, now that the device above is released deterministically: Find() scans the
        // whole bus and builds a Device SafeHandle per device, though it does dispose that collection
        // itself (UsbContext.cs, Find -> `using (List())`). Anything the library still leaks must be
        // finalized while the context is alive, since finalizing it afterwards is the crash above.
        GC.Collect();
        GC.WaitForPendingFinalizers();
        Trace("transport dispose: finalizers drained");

        try
        {
            _context.Dispose();
        }
        catch
        {
            // Observed with LibUsbDotNet 3.0.224: UsbContext.Dispose() can throw
            // NullReferenceException when the context never successfully found/opened a device
            // (e.g. Open() failed before any device was claimed). Swallow it — we're already in
            // best-effort teardown — but still suppress the finalizer below regardless: without
            // that, the same bug fires again later from the finalizer thread and crashes the
            // whole process, which is strictly worse than a leaked native handle here.
        }
        finally
        {
            GC.SuppressFinalize(_context);
            Trace("transport dispose: done");
        }
    }
}
