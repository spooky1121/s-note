namespace Snote.ScannerConnector.Core;

public sealed record ScanDevice(string Id, string Name, IReadOnlyList<string> Sources);
public sealed record ScanRequest(Guid Id, string DeviceId, string Source, int Dpi, string Color, bool MultiPage = false, int MaxPages = 10);
public sealed record ScanImage(byte[] Data, int Width, int Height, string MimeType = "image/jpeg");
public sealed record ScanBatch(IReadOnlyList<ScanImage> Images, string? Warning = null);
public sealed record ScanPage(int Index, int Size, string MimeType, int Width, int Height, string Sha256);
public interface IScannerAdapter
{
    Task<IReadOnlyList<ScanDevice>> GetDevicesAsync(CancellationToken cancellationToken);
    Task<ScanImage> ScanAsync(ScanRequest request, CancellationToken cancellationToken);
}
public interface IScannerBatchAdapter : IScannerAdapter
{
    Task<ScanBatch> ScanBatchAsync(ScanRequest request, CancellationToken cancellationToken);
}
public sealed class ConnectorException(string code, int? statusCode = null) : Exception(code)
{
    public string Code { get; } = code;
    public int? StatusCode { get; } = statusCode;
}
public sealed class ConnectorOptions
{
    public int Port { get; init; } = 17426;
    public TimeProvider TimeProvider { get; init; } = TimeProvider.System;
    public IScannerTrustStore? TrustStore { get; init; }
    public IScannerConnectionApproval? ConnectionApproval { get; init; }
    // Migration tests may opt into the old code protocol. Production never
    // exposes a parallel consent-free path around native browser approval.
    public bool AllowLegacyPairing { get; init; }
}
