using System.Security.Cryptography;

namespace Snote.ScannerConnector.Core;

public sealed record ScanStatus(Guid Id, string State, string? Code = null, IReadOnlyList<ScanPage>? Pages = null, string? Warning = null);
public sealed class ScanJobs(IScannerAdapter adapter, PairingState pairing, TimeProvider clock) : IDisposable
{
    public const int MaxPages = 10, MaxTotalBytes = 30 * 1024 * 1024;
    private sealed class Job(ScanRequest request, LocalCapability owner)
    {
        public ScanRequest Request { get; } = request;
        public LocalCapability Owner { get; } = owner;
        public string State = "running";
        public string? Code, Warning;
        public IReadOnlyList<ScanImage>? Images;
        public IReadOnlyList<ScanPage>? Pages;
        public DateTimeOffset? Finished;
        public bool Cancelled;
        public CancellationTokenSource AcquisitionCancellation { get; } = new();
    }
    private readonly object gate = new();
    private readonly Dictionary<Guid, Job> jobs = new();
    private readonly CancellationTokenSource stopping = new();
    private Job? running;
    private bool disposed;
    private static void DropImages(Job job)
    {
        if (job.Images is { } images) foreach (var image in images) CryptographicOperations.ZeroMemory(image.Data);
        job.Images = null; job.Pages = null;
    }
    private void Prune()
    {
        foreach (var item in jobs.ToArray())
        {
            var job = item.Value;
            if (!pairing.IsCurrent(job.Owner))
            {
                job.Cancelled = true; job.AcquisitionCancellation.Cancel(); DropImages(job);
                if (!ReferenceEquals(running, job)) { jobs.Remove(item.Key); job.AcquisitionCancellation.Dispose(); }
            }
            else if (job.Finished is { } finished && clock.GetUtcNow() >= finished.AddMinutes(5))
            {
                DropImages(job); if (job.State == "complete") job.State = "expired";
            }
        }
    }
    private Job Owned(Guid id, LocalCapability owner)
    {
        Prune();
        if (!jobs.TryGetValue(id, out var job) || job.Owner.Key != owner.Key || job.Owner.Origin != owner.Origin) throw new ConnectorException("NOT_FOUND", 404);
        if (job.State == "expired") throw new ConnectorException("EXPIRED", 410);
        return job;
    }
    private static ScanStatus Status(Job job) => new(job.Request.Id, job.State, job.Code, job.Request.MultiPage ? job.Pages : null, job.Warning);
    public ScanStatus Start(ScanRequest request, LocalCapability owner)
    {
        lock (gate)
        {
            ObjectDisposedException.ThrowIf(disposed, this);
            if (request.MaxPages is < 1 or > MaxPages || request.MultiPage && request.Source != "feeder") throw new ConnectorException("INVALID_REQUEST", 400);
            Prune();
            if (jobs.TryGetValue(request.Id, out var existing))
            {
                if (existing.Owner.Key != owner.Key) throw new ConnectorException("NOT_FOUND", 404);
                if (existing.Request != request) throw new ConnectorException("INVALID_REQUEST", 409);
                if (existing.State == "expired") throw new ConnectorException("EXPIRED", 410);
                return Status(existing);
            }
            if (running is not null) throw new ConnectorException("BUSY", 409);
            if (jobs.Count(p => p.Value.Owner.Key == owner.Key) >= 128) { pairing.Revoke(owner); Prune(); throw new ConnectorException("PAIRING_REQUIRED", 401); }
            var job = new Job(request, owner); jobs.Add(request.Id, job); running = job; _ = Run(job); return Status(job);
        }
    }
    private static bool ValidImage(ScanImage image) => image.MimeType == "image/jpeg" && image.Data.Length is >= 4 and <= 5242880 &&
        image.Width >= 1 && image.Height >= 1 && (long)image.Width * image.Height <= 40_000_000 &&
        image.Data[0] == 0xff && image.Data[1] == 0xd8 && image.Data[^2] == 0xff && image.Data[^1] == 0xd9;
    private async Task Run(Job job)
    {
        IReadOnlyList<ScanImage>? acquired = null;
        try
        {
            var devices = await adapter.GetDevicesAsync(stopping.Token);
            var device = devices.FirstOrDefault(d => d.Id == job.Request.DeviceId);
            if (device is null) throw new ConnectorException("NO_DEVICE");
            if (!device.Sources.Contains(job.Request.Source)) throw new ConnectorException("SOURCE_UNSUPPORTED");
            Task<ScanBatch> acquisition;
            lock (gate)
            {
                if (job.Cancelled || disposed || !pairing.IsCurrent(job.Owner)) throw new ConnectorException("CANCELLED");
                acquisition = job.Request.MultiPage
                    ? adapter is IScannerBatchAdapter batch ? batch.ScanBatchAsync(job.Request, job.AcquisitionCancellation.Token) : throw new ConnectorException("BATCH_UNSUPPORTED")
                    : Single(adapter.ScanAsync(job.Request, job.AcquisitionCancellation.Token));
            }
            var result = await acquisition; acquired = result.Images;
            if (acquired.Count < 1 || acquired.Count > (job.Request.MultiPage ? job.Request.MaxPages : 1) || acquired.Any(image => !ValidImage(image)) || acquired.Sum(image => (long)image.Data.Length) > MaxTotalBytes) throw new ConnectorException("SCAN_FAILED");
            if (result.Warning is not (null or "PAGE_LIMIT" or "BYTE_LIMIT" or "PAPER_JAM" or "NO_PAPER" or "CANCELLED" or "DRIVER_ERROR" or "SOURCE_UNSUPPORTED" or "RESOLUTION_UNSUPPORTED" or "COLOR_UNSUPPORTED" or "SCAN_SETTINGS_UNSUPPORTED" or "SCAN_FAILED")) throw new ConnectorException("SCAN_FAILED");
            lock (gate)
            {
                if (!job.Cancelled && !disposed && pairing.IsCurrent(job.Owner))
                {
                    foreach (var old in jobs.Values.Where(x => x.Images is not null)) { DropImages(old); old.State = "expired"; }
                    // Copy adapter buffers so a driver cannot mutate retained results.
                    job.Images = acquired.Select(image => image with { Data = image.Data.ToArray() }).ToArray();
                    job.Pages = job.Images.Select((image, index) => new ScanPage(index, image.Data.Length, image.MimeType, image.Width, image.Height, Convert.ToHexString(SHA256.HashData(image.Data)).ToLowerInvariant())).ToArray();
                    job.Warning = result.Warning; job.State = "complete";
                }
                else { job.State = "cancelled"; DropImages(job); }
            }
        }
        catch (Exception error)
        {
            lock (gate)
            {
                DropImages(job); job.State = job.Cancelled || disposed || error is ConnectorException { Code: "CANCELLED" } ? "cancelled" : "failed";
                job.Code = error is ConnectorException known && known.Code is "NO_DEVICE" or "DRIVER_ERROR" or "NO_PAPER" or "PAPER_JAM" or "CANCELLED" or "BUSY" or "BATCH_UNSUPPORTED" or "SOURCE_UNSUPPORTED" or "RESOLUTION_UNSUPPORTED" or "COLOR_UNSUPPORTED" or "SCAN_SETTINGS_UNSUPPORTED" ? known.Code : "SCAN_FAILED";
            }
        }
        finally
        {
            // Batch adapters hand off private buffers; destroy source copies.
            if (acquired is not null && adapter is IScannerBatchAdapter) foreach (var image in acquired) CryptographicOperations.ZeroMemory(image.Data);
            lock (gate) { job.Finished = clock.GetUtcNow(); if (ReferenceEquals(running, job)) running = null; Prune(); }
        }
    }
    private static async Task<ScanBatch> Single(Task<ScanImage> acquisition) => new([await acquisition]);
    public ScanStatus Get(Guid id, LocalCapability owner) { lock (gate) return Status(Owned(id, owner)); }
    public void Sweep() { lock (gate) { if (!disposed) Prune(); } }
    public ScanImage Image(Guid id, LocalCapability owner, int index = 0)
    {
        lock (gate)
        {
            var job = Owned(id, owner);
            if (job.State != "complete" || job.Images is null) throw new ConnectorException(job.State == "cancelled" ? "CANCELLED" : "BUSY", 409);
            if (index < 0 || index >= job.Images.Count) throw new ConnectorException("NOT_FOUND", 404);
            return job.Images[index];
        }
    }
    public ScanStatus Stop(Guid id, LocalCapability owner)
    {
        lock (gate) { var job = Owned(id, owner); if (!job.Request.MultiPage) throw new ConnectorException("INVALID_REQUEST", 409); if (job.State == "running") job.AcquisitionCancellation.Cancel(); return Status(job); }
    }
    public ScanStatus Cancel(Guid id, LocalCapability owner)
    {
        lock (gate) { var job = Owned(id, owner); job.Cancelled = true; job.AcquisitionCancellation.Cancel(); DropImages(job); job.State = "cancelled"; job.Code = null; job.Warning = null; return Status(job); }
    }
    public void Dispose()
    {
        lock (gate)
        {
            if (disposed) return; disposed = true; stopping.Cancel();
            foreach (var job in jobs.Values) { job.Cancelled = true; job.AcquisitionCancellation.Cancel(); DropImages(job); }
            jobs.Clear();
        }
    }
}
