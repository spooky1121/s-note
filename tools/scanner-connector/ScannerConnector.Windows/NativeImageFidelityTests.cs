using System.Buffers.Binary;
using System.Drawing.Imaging;
using System.Security.Cryptography;

namespace Snote.ScannerConnector.Windows;

// Generated fixtures only. BMP rows and palettes are built independently of
// GDI+ so decoder/encoder agreement alone cannot establish pixel correctness.
internal static class NativeImageFidelityTests
{
    private static readonly Color[] Colors =
    [
        Color.FromArgb(224, 32, 32), Color.FromArgb(32, 192, 32),
        Color.FromArgb(32, 32, 224), Color.White, Color.Black,
        Color.FromArgb(224, 192, 32)
    ];
    // Deliberately non-grayscale/non-default palette order.
    private static readonly int[] PaletteOrder = [2, 3, 0, 4, 1, 5];

    internal static void Run()
    {
        var failures = new List<string>();
        var completed = 0;
        void Case(string name, Func<byte[]> create, int width, int height, bool monochrome, bool qualityRetry = false)
        {
            byte[]? bytes = null;
            try
            {
                bytes = create();
                Check(name, bytes, width, height, monochrome, qualityRetry);
            }
            catch (Exception error)
            {
                failures.Add(name);
                if (bytes is null)
                    Console.Error.WriteLine($"FAIL native pixel fidelity {name}; stage=fixture generation; {error.GetType().Name}: {error.Message}");
            }
            finally { completed++; }
        }
        // A correctly shaped white image must fail the actual pixel detector.
        using (var blank = new Bitmap(257, 193))
        {
            using (var graphics = Graphics.FromImage(blank)) graphics.Clear(Color.White);
            Require(!PixelsMatch(blank, null, false, 40));
        }
        // 257 exercises 24/8/1-bit row padding and partial monochrome bytes.
        // 2480 x 3507 is the current requested A4 raster at 300 DPI.
        foreach (var (width, height) in new[] { (257, 193), (2480, 3507) })
        {
            foreach (var bits in new[] { 24, 8, 1 })
            foreach (var topDown in new[] { false, true })
                Case($"BMP {bits}bpp {(topDown ? "top-down" : "bottom-up")} {width}x{height}",
                    () => Bmp(width, height, bits, topDown), width, height, bits == 1);

            // Exercise the complete encoded-file inputs accepted by the
            // unchanged production codec, including non-BMP driver fallback.
            foreach (var format in new[] { ImageFormat.Png, ImageFormat.Jpeg, ImageFormat.Tiff })
                Case($"{format} RGB {width}x{height}", () => EncodedFixture(width, height, format), width, height, false);
        }
        Case("BMP high-entropy A4 bounded JPEG quality retry", EntropyBmp, 2480, 3507, false, true);
        if (failures.Count > 0)
            throw new InvalidOperationException($"GENERATED_FIXTURE_FAILURES {failures.Count}/{completed}: {string.Join("; ", failures)}");
        Console.WriteLine("PASS native pixel detector rejects a blank same-size image; generated odd-width/A4 BMP, PNG, JPEG and TIFF pixels preserve colors, contrast and row order");
    }

    private static byte[] EncodedFixture(int width, int height, ImageFormat format)
    {
        var bmp = Bmp(width, height, 24, false);
        try
        {
            using var stream = new MemoryStream(bmp, false);
            using var source = Image.FromStream(stream, false, true);
            Require(ImageCodecInfo.GetImageEncoders().Any(encoder => encoder.FormatID == format.Guid));
            using var encoded = new MemoryStream();
            source.Save(encoded, format);
            return encoded.ToArray();
        }
        finally { CryptographicOperations.ZeroMemory(bmp); }
    }

    private static void Check(string name, byte[] bytes, int width, int height, bool monochrome, bool requireQualityRetry = false)
    {
        var stage = "decode source";
        var observed = "JPEG not decoded";
        var pixelStatus = "not evaluated";
        try
        {
            using var input = new MemoryStream(bytes, false);
            using var source = (Bitmap)Image.FromStream(input, false, true);
            Console.WriteLine($"CHECK native pixel fidelity {name}; source={source.Width}x{source.Height}, format={source.PixelFormat}, bytes={bytes.Length}");
            Require(source.Width == width && source.Height == height && PixelsMatch(source, null, monochrome, 36, true));
            if (requireQualityRetry)
            {
                stage = "q90 size";
                // Establish that production cannot return its first q90
                // encoding for this exact input. Only existing pixels retry.
                using var firstQuality = new MemoryStream();
                using var parameters = new EncoderParameters(1);
                parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 90L);
                try
                {
                    source.Save(firstQuality, ImageCodecInfo.GetImageEncoders().Single(encoder => encoder.FormatID == ImageFormat.Jpeg.Guid), parameters);
                    Console.WriteLine($"CHECK generated q90 bytes={firstQuality.Length}; production limit={NativeImageCodec.MaxBytes}");
                    Require(firstQuality.Length > NativeImageCodec.MaxBytes);
                }
                finally { CryptographicOperations.ZeroMemory(firstQuality.GetBuffer()); }
            }
            var owned = bytes.ToArray();
            stage = "production encode";
            var image = NativeImageCodec.Encode(owned, width, height, CancellationToken.None, 300);
            try
            {
                stage = "input cleanup";
                Require(owned.All(value => value == 0));
                stage = "decode encoded JPEG";
                using var output = new MemoryStream(image.Data, false);
                using var result = (Bitmap)Image.FromStream(output, false, true);
                observed = $"JPEG={result.Width}x{result.Height}, format={result.PixelFormat}, dpi={result.HorizontalResolution}/{result.VerticalResolution}, bytes={image.Data.Length}, MIME={image.MimeType}";
                Console.WriteLine("CHECK generated " + observed);
                stage = "encoded dimensions and bounds";
                Require(result.Width == width && result.Height == height && image.MimeType == "image/jpeg" && image.Data.Length <= NativeImageCodec.MaxBytes);
                // Check independently expected colors AND the actual decoded
                // source: headers/dimensions alone cannot pass this assertion.
                // Pixel truth is evaluated before unrelated DPI assertions.
                stage = "encoded pixels";
                pixelStatus = "failed";
                Require(PixelsMatch(result, source, monochrome, 40, true));
                pixelStatus = "passed";
                stage = "encoded DPI";
                Require(Math.Abs(result.HorizontalResolution - 300) < 1 && Math.Abs(result.VerticalResolution - 300) < 1);
            }
            finally { CryptographicOperations.ZeroMemory(image.Data); }
            Console.WriteLine("PASS native pixel fidelity " + name);
        }
        catch (Exception error)
        {
            // This entry point only handles generated fixtures. No scanner,
            // document, device identifier or private path can reach this log.
            Console.Error.WriteLine($"FAIL native pixel fidelity {name}; stage={stage}; pixels={pixelStatus}; {observed}; {error.GetType().Name}: {error.Message}");
            throw;
        }
        finally { CryptographicOperations.ZeroMemory(bytes); }
    }

    private static bool PixelsMatch(Bitmap actual, Bitmap? source, bool monochrome, int tolerance, bool reportMismatch = false)
    {
        // Forty-eight cell centers span the corners, every row band, and all
        // six color lanes. Average 5x5 pixels away from JPEG block boundaries.
        for (var row = 0; row < 8; row++)
        for (var column = 0; column < 6; column++)
        {
            var x = (2 * column + 1) * actual.Width / 12;
            var y = (2 * row + 1) * actual.Height / 16;
            var wanted = Expected(column, row, monochrome);
            var observed = Average(actual, x, y);
            var original = source is null ? (Color?)null : Average(source, x, y);
            if (!Near(observed, wanted, tolerance) || original is { } value && !Near(observed, value, 28))
            {
                if (reportMismatch)
                    Console.Error.WriteLine($"FAIL generated pixels row={row}, column={column}, x={x}, y={y}; expected={Rgb(wanted)}, actual={Rgb(observed)}, source={(original is { } sampled ? Rgb(sampled) : "none")}; expectedTolerance={tolerance}, sourceTolerance=28");
                return false;
            }
        }
        return true;
    }

    private static string Rgb(Color value) => $"({value.R},{value.G},{value.B})";

    private static Color Average(Bitmap bitmap, int x, int y)
    {
        var red = 0; var green = 0; var blue = 0;
        for (var dy = -2; dy <= 2; dy++)
        for (var dx = -2; dx <= 2; dx++)
        {
            var value = bitmap.GetPixel(x + dx, y + dy);
            red += value.R; green += value.G; blue += value.B;
        }
        return Color.FromArgb(red / 25, green / 25, blue / 25);
    }

    private static bool Near(Color actual, Color wanted, int tolerance) =>
        Math.Abs(actual.R - wanted.R) <= tolerance && Math.Abs(actual.G - wanted.G) <= tolerance && Math.Abs(actual.B - wanted.B) <= tolerance;

    private static Color Expected(int column, int row, bool monochrome) => monochrome
        ? ((column + row) % 2 == 0 ? Color.White : Color.Black)
        : Colors[(column + row * 5) % Colors.Length];

    private static byte[] Bmp(int width, int height, int bits, bool topDown)
    {
        var paletteSize = bits == 24 ? 0 : 1 << bits;
        var stride = ((width * bits + 31) / 32) * 4;
        var offset = 14 + 40 + paletteSize * 4;
        var bytes = new byte[offset + stride * height];
        bytes[0] = (byte)'B'; bytes[1] = (byte)'M';
        void Int32(int at, int value) => BinaryPrimitives.WriteInt32LittleEndian(bytes.AsSpan(at, 4), value);
        Int32(2, bytes.Length); Int32(10, offset); Int32(14, 40);
        Int32(18, width); Int32(22, topDown ? -height : height);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(26, 2), 1);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(28, 2), (ushort)bits);
        Int32(34, stride * height); Int32(38, 11811); Int32(42, 11811); Int32(46, paletteSize);
        for (var index = 0; index < paletteSize; index++)
        {
            // 1-bit index zero is white, the reverse of the common palette.
            var color = bits == 1 ? (index == 0 ? Color.White : Color.Black)
                : index < PaletteOrder.Length ? Colors[PaletteOrder[index]] : Color.Magenta;
            var at = 54 + index * 4;
            bytes[at] = color.B; bytes[at + 1] = color.G; bytes[at + 2] = color.R;
        }
        for (var fileRow = 0; fileRow < height; fileRow++)
        {
            var y = topDown ? fileRow : height - fileRow - 1;
            var row = y * 8 / height;
            var at = offset + fileRow * stride;
            for (var x = 0; x < width; x++)
            {
                var column = x * 6 / width;
                if (bits == 1)
                {
                    if ((column + row) % 2 != 0) bytes[at + x / 8] |= (byte)(0x80 >> (x % 8));
                }
                else
                {
                    var colorIndex = (column + row * 5) % Colors.Length;
                    if (bits == 8) bytes[at + x] = (byte)Array.IndexOf(PaletteOrder, colorIndex);
                    else
                    {
                        var color = Colors[colorIndex];
                        bytes[at + x * 3] = color.B; bytes[at + x * 3 + 1] = color.G; bytes[at + x * 3 + 2] = color.R;
                    }
                }
            }
            // Nonzero padding exposes accidental consumption as image pixels.
            var used = (width * bits + 7) / 8;
            bytes.AsSpan(at + used, stride - used).Fill(0xA5);
        }
        return bytes;
    }

    private static byte[] EntropyBmp()
    {
        const int width = 2480, height = 3507, offset = 54, stride = width * 3;
        var bytes = Bmp(width, height, 24, false);
        uint state = 0x6d2b79f5;
        byte Next()
        {
            state ^= state << 13; state ^= state >> 17; state ^= state << 5;
            return (byte)(state >> 24);
        }
        for (var y = 0; y < height; y++)
        {
            var row = y * 8 / height;
            var centerY = (2 * row + 1) * height / 16;
            for (var x = 0; x < width; x++)
            {
                var column = x * 6 / width;
                var centerX = (2 * column + 1) * width / 12;
                // Leave 65x65 solid reference patches inside the noise. Their
                // centers test color fidelity after bounded quality fallback.
                // More than a full 16px JPEG chroma block separates samples
                // from noise even when the patch and block grids differ.
                if (Math.Abs(x - centerX) <= 32 && Math.Abs(y - centerY) <= 32) continue;
                var at = offset + (height - y - 1) * stride + x * 3;
                bytes[at] = Next(); bytes[at + 1] = Next(); bytes[at + 2] = Next();
            }
        }
        return bytes;
    }

    private static void Require(bool value) { if (!value) throw new InvalidOperationException("GENERATED_PIXEL_FIDELITY_FAILED"); }
}
