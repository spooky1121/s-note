using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Snote.ScannerConnector.Core;

internal static class BatchScanTests
{
    const string Site = "https://s-note.kr";
    private static readonly List<string> Passed = [];
    public static async Task<IReadOnlyList<string>> RunAsync()
    {
        await Case("batch protocol keeps legacy one-image requests backward compatible", async h =>
        {
            var health = await h.Get("/v1/health");
            Check(health.Body.GetProperty("capabilities").EnumerateArray().Any(x => x.GetString() == "multi-page-adf"));
            Equal(10, health.Body.GetProperty("maxPages").GetInt32());
            var id = Guid.NewGuid(); await h.Start(id, batch: false); var done = await h.Final(id);
            Check(!done.Body.TryGetProperty("pages", out _)); Equal(1, h.Adapter.SingleCalls); Equal(0, h.Adapter.BatchCalls);
            Equal(200, (await h.Get($"/v1/scans/{id}/image")).Status);
        });
        await Case("ordered batch descriptors bind each native page to its bytes and digest", async h =>
        {
            var id = Guid.NewGuid(); await h.Start(id); var done = await h.Final(id);
            var pages = done.Body.GetProperty("pages").EnumerateArray().ToArray(); Equal(2, pages.Length); Equal("complete", done.Text("state"));
            for (int i = 0; i < pages.Length; i++)
            {
                Equal(i, pages[i].GetProperty("index").GetInt32());
                var image = await h.Get($"/v1/scans/{id}/pages/{i}/image"); Equal(200, image.Status);
                var digest = Convert.ToHexString(SHA256.HashData(image.Bytes)).ToLowerInvariant();
                Equal(digest, pages[i].GetProperty("sha256").GetString()); Equal(digest, image.Headers["X-Snote-Scan-Sha256"]);
                Equal(i.ToString(), image.Headers["X-Snote-Scan-Page"]); Equal(image.Bytes.Length, pages[i].GetProperty("size").GetInt32());
            }
            Equal(404, (await h.Get($"/v1/scans/{id}/pages/2/image")).Status);
            Equal(404, (await h.Get($"/v1/scans/{id}/pages/00/image")).Status);
            var legacyImage = await h.Get($"/v1/scans/{id}/image"); var firstPage = await h.Get($"/v1/scans/{id}/pages/0/image"); Check(legacyImage.Bytes.SequenceEqual(firstPage.Bytes));
            await h.Start(id); Equal(1, h.Adapter.BatchCalls);
            Equal(409, (await h.Post("/v1/scans", Body(id, max: 3))).Status); Equal(1, h.Adapter.BatchCalls);
        });
        await Case("batch settings are bounded and cannot silently use a flatbed", async h =>
        {
            foreach (var body in new object[] { Body(Guid.NewGuid(), source: "flatbed"), Body(Guid.NewGuid(), max: 11), Body(Guid.NewGuid(), max: 0), new { id = Guid.NewGuid(), deviceId = "fake-batch", source = "feeder", dpi = 300, color = "color", multiPage = "true", maxPages = 10 } })
                Equal(400, (await h.Post("/v1/scans", body)).Status);
            Equal(0, h.Adapter.BatchCalls); Equal(0, h.Adapter.SingleCalls);
        });
        await Case("partial feeder jams and page/byte limits preserve completed native pages", async h =>
        {
            foreach (var warning in new[] { "PAPER_JAM", "PAGE_LIMIT", "BYTE_LIMIT", "DRIVER_ERROR", "SOURCE_UNSUPPORTED", "RESOLUTION_UNSUPPORTED", "COLOR_UNSUPPORTED", "SCAN_SETTINGS_UNSUPPORTED" })
            {
                h.Adapter.Warning = warning; var id = Guid.NewGuid(); await h.Start(id); var done = await h.Final(id);
                Equal("complete", done.Text("state")); Equal(warning, done.Text("warning")); Equal(2, done.Body.GetProperty("pages").GetArrayLength());
            }
        });
        await Case("empty feeders and first-page jams fail without inventing a completed page", async h =>
        {
            foreach (var code in new[] { "NO_PAPER", "PAPER_JAM", "DRIVER_ERROR" })
            {
                h.Adapter.ErrorCode = code; var id = Guid.NewGuid(); await h.Start(id); var done = await h.Final(id);
                Equal("failed", done.Text("state")); Equal(code, done.Text("code")); Check(!done.Body.TryGetProperty("pages", out _));
                Equal(409, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status);
            }
        });
        await Case("precise native setting failures survive job polling without exposing driver details", async h =>
        {
            foreach (var code in new[] { "SOURCE_UNSUPPORTED", "RESOLUTION_UNSUPPORTED", "COLOR_UNSUPPORTED", "SCAN_SETTINGS_UNSUPPORTED" })
            {
                h.Adapter.ErrorCode = code; var id = Guid.NewGuid(); await h.Start(id); var done = await h.Final(id);
                Equal("failed", done.Text("state")); Equal(code, done.Text("code")); Check(!done.Body.TryGetProperty("pages", out _));
                Equal(409, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status);
            }
        });
        await Case("stop preserves completed feeder pages but DELETE discards them permanently", async h =>
        {
            h.Adapter.WaitForStop = true; var id = Guid.NewGuid(); await h.Start(id); await h.Adapter.Started.Task;
            Equal(200, (await h.Post($"/v1/scans/{id}/stop", new { })).Status);
            var done = await h.Final(id); Equal("complete", done.Text("state")); Equal("CANCELLED", done.Text("warning"));
            Equal(1, done.Body.GetProperty("pages").GetArrayLength());
            Equal(200, (await h.Send(HttpMethod.Delete, $"/v1/scans/{id}")).Status);
            Equal(409, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status);
            await h.Start(id); Equal(1, h.Adapter.BatchCalls); Equal("cancelled", (await h.Get($"/v1/scans/{id}")).Text("state"));
        });
        await Case("a cancelled blocking acquisition cannot publish late pages or free the device early", async h =>
        {
            h.Adapter.Hold = true; var id = Guid.NewGuid(); await h.Start(id); await h.Adapter.Started.Task;
            await h.Send(HttpMethod.Delete, $"/v1/scans/{id}");
            Equal(409, (await h.Post("/v1/scans", Body(Guid.NewGuid()))).Status);
            h.Adapter.Release.TrySetResult(); await Until(async () => (await h.Post("/v1/scans", Body(id))).Status == 202);
            await Task.Delay(20); Equal("cancelled", (await h.Get($"/v1/scans/{id}")).Text("state")); Equal(409, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status);
            h.Adapter.Hold = false; var next = Guid.NewGuid(); await Until(async () => (await h.Post("/v1/scans", Body(next))).Status == 202); await h.Final(next);
            Equal(2, h.Adapter.BatchCalls);
        });
        await Case("cross-origin owners cannot read, stop or cancel another login batch", async h =>
        {
            var id = Guid.NewGuid(); await h.Start(id); await h.Final(id);
            var alternate = "https://s-note.pages.dev"; var paired = await h.Post("/v1/pair", new { code = h.Pairing.CurrentCode }, origin: alternate, token: "");
            var token = paired.Text("token");
            Equal(404, (await h.Get($"/v1/scans/{id}/pages/0/image", token, alternate)).Status);
            Equal(404, (await h.Post($"/v1/scans/{id}/stop", new { }, token, alternate)).Status);
            Equal(404, (await h.Send(HttpMethod.Delete, $"/v1/scans/{id}", token, alternate)).Status);
        });
        await Case("bad, oversized or overcount batch adapter output cannot escape JSON or image routes", async h =>
        {
            foreach (var mode in new[] { "too-many", "too-large", "aggregate-large", "invalid-mime", "private-warning", "empty" })
            {
                h.Adapter.Bad = mode; var id = Guid.NewGuid(); await h.Start(id); var done = await h.Final(id); Equal("failed", done.Text("state"));
                Equal(409, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status); Check(!done.Raw.Contains("PRIVATE"));
            }
        });
        await Case("expired batch pages are wiped while its UUID remains spent", async h =>
        {
            var id = Guid.NewGuid(); await h.Start(id); await h.Final(id); h.Clock.Advance(TimeSpan.FromMinutes(6));
            Equal(410, (await h.Get($"/v1/scans/{id}/pages/0/image")).Status); Equal(410, (await h.Post("/v1/scans", Body(id))).Status); Equal(1, h.Adapter.BatchCalls);
        });
        await Case("retained native byte arrays are zeroed on cancellation, expiry and ownership revocation", async h =>
        {
            var pairing = new PairingState(h.Clock); var owner = pairing.Authenticate(pairing.Pair(pairing.CurrentCode, Site).Token, Site);
            using var jobs = new ScanJobs(new Adapter(), pairing, h.Clock);
            foreach (var action in new[] { "cancel", "expire", "revoke" })
            {
                var id = Guid.NewGuid(); jobs.Start(new(id, "fake-batch", "feeder", 300, "color", true, 10), owner);
                await Until(() => Task.FromResult(jobs.Get(id, owner).State == "complete"));
                var bytes = jobs.Image(id, owner, 1).Data; Check(bytes.Any(x => x != 0));
                if (action == "cancel") jobs.Cancel(id, owner);
                else if (action == "expire") { h.Clock.Advance(TimeSpan.FromMinutes(6)); jobs.Sweep(); }
                else { pairing.Revoke(owner); jobs.Sweep(); }
                Check(bytes.All(x => x == 0));
            }
        });
        return Passed;
    }
    static object Body(Guid id, int max = 10, string source = "feeder") => new { id, deviceId = "fake-batch", source, dpi = 300, color = "color", multiPage = true, maxPages = max };
    static async Task Case(string name, Func<Harness, Task> test) { await using var h = await Harness.Create(); await test(h); Passed.Add(name); Console.WriteLine("PASS " + name); }
    static void Check(bool value) { if (!value) throw new InvalidOperationException("Batch invariant failed"); }
    static void Equal<T>(T expected, T actual) { if (!EqualityComparer<T>.Default.Equals(expected, actual)) throw new InvalidOperationException($"Expected {expected}; got {actual}"); }
    static async Task Until(Func<Task<bool>> predicate) { for (int i = 0; i < 400; i++) { if (await predicate()) return; await Task.Delay(5); } throw new TimeoutException("Synthetic batch did not settle"); }
    sealed record Result(int Status, JsonElement Body, byte[] Bytes, Dictionary<string, string> Headers)
    {
        public string Raw => System.Text.Encoding.UTF8.GetString(Bytes);
        public string Text(string name) => Body.ValueKind == JsonValueKind.Object && Body.TryGetProperty(name, out var value) ? value.GetString() ?? "" : "";
    }
    sealed class FakeClock : TimeProvider
    {
        DateTimeOffset now = new(2026, 11, 29, 0, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => now;
        public void Advance(TimeSpan span) => now += span;
    }
    sealed class Adapter : IScannerBatchAdapter
    {
        public int SingleCalls, BatchCalls;
        public bool Hold, WaitForStop;
        public string? Warning, Bad, ErrorCode;
        public TaskCompletionSource Started = new(TaskCreationOptions.RunContinuationsAsynchronously), Release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public Task<IReadOnlyList<ScanDevice>> GetDevicesAsync(CancellationToken token) => Task.FromResult<IReadOnlyList<ScanDevice>>([new("fake-batch", "가상 급지 스캐너", ["flatbed", "feeder"])]);
        public Task<ScanImage> ScanAsync(ScanRequest request, CancellationToken token) { SingleCalls++; return Task.FromResult(Image()); }
        private static ScanImage Image() => new(ProtocolTests.SyntheticJpeg.ToArray(), 2, 2);
        private static ScanImage LargeImage() { var bytes = new byte[5 * 1024 * 1024]; bytes[0] = 255; bytes[1] = 216; bytes[^2] = 255; bytes[^1] = 217; return new(bytes, 2, 2); }
        public async Task<ScanBatch> ScanBatchAsync(ScanRequest request, CancellationToken token)
        {
            BatchCalls++; Started.TrySetResult();
            if (ErrorCode is not null) throw new ConnectorException(ErrorCode);
            if (Hold) await Release.Task;
            if (WaitForStop) { try { await Task.Delay(Timeout.Infinite, token); } catch (OperationCanceledException) { } return new([Image()], "CANCELLED"); }
            return Bad switch
            {
                "too-many" => new(Enumerable.Range(0, 11).Select(_ => Image()).ToArray()),
                "too-large" => new([new ScanImage(new byte[5242881], 2, 2)]),
                "aggregate-large" => new(Enumerable.Range(0, 7).Select(_ => LargeImage()).ToArray()),
                "invalid-mime" => new([Image() with { MimeType = "text/html" }]),
                "private-warning" => new([Image()], "PRIVATE_TOKEN_OR_PATH"),
                "empty" => new([]),
                _ => new([Image(), Image()], Warning)
            };
        }
    }
    sealed class Harness : IAsyncDisposable
    {
        public FakeClock Clock = new(); public Adapter Adapter = new(); public PairingState Pairing;
        readonly WebApplication app; readonly HttpClient http = new(); string token = "";
        Harness() { Pairing = new(Clock); app = ConnectorHost.Create(Adapter, Pairing, new ConnectorOptions { Port = 0, TimeProvider = Clock, AllowLegacyPairing = true }); }
        public static async Task<Harness> Create() { var h = new Harness(); await h.app.StartAsync(); h.http.BaseAddress = new(h.app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single()); h.token = (await h.Post("/v1/pair", new { code = h.Pairing.CurrentCode }, token: "")).Text("token"); return h; }
        public Task<Result> Get(string path, string? key = null, string origin = Site) => Send(HttpMethod.Get, path, key, origin);
        public Task<Result> Post(string path, object body, string? token = null, string origin = Site) => Send(HttpMethod.Post, path, token, origin, body);
        public async Task<Result> Send(HttpMethod method, string path, string? key = null, string origin = Site, object? body = null)
        {
            using var request = new HttpRequestMessage(method, path); request.Headers.Add("Origin", origin); if ((key ?? token).Length > 0) request.Headers.Add("X-Snote-Scanner-Token", key ?? token); if (body is not null) request.Content = JsonContent.Create(body);
            using var response = await http.SendAsync(request); var bytes = await response.Content.ReadAsByteArrayAsync(); JsonElement parsed = default;
            if (response.Content.Headers.ContentType?.MediaType == "application/json") using (var d = JsonDocument.Parse(bytes)) parsed = d.RootElement.Clone();
            return new((int)response.StatusCode, parsed, bytes, response.Headers.Concat(response.Content.Headers).ToDictionary(x => x.Key, x => string.Join(",", x.Value), StringComparer.OrdinalIgnoreCase));
        }
        public async Task Start(Guid id, bool batch = true) { object body = batch ? Body(id) : new { id, deviceId = "fake-batch", source = "feeder", dpi = 300, color = "color" }; Equal(202, (await Post("/v1/scans", body)).Status); }
        public async Task<Result> Final(Guid id) { Result? r = null; await Until(async () => { r = await Get($"/v1/scans/{id}"); return r.Text("state") is "complete" or "failed" or "cancelled"; }); return r!; }
        public async ValueTask DisposeAsync() { Adapter.Release.TrySetResult(); await app.StopAsync(); await app.DisposeAsync(); http.Dispose(); }
    }
}
