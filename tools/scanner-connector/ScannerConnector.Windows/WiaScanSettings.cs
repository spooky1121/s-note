using System.Runtime.InteropServices;
using Snote.ScannerConnector.Core;

namespace Snote.ScannerConnector.Windows;

// Kept independent of COM so the same production settings decisions can be
// exercised with generated properties on Linux and Windows. No acquisition is
// performed here and no requested source, resolution or color is substituted.
internal interface IWiaScanProperties
{
    IWiaScanProperty? Find(int id);
}

internal interface IWiaScanProperty
{
    int Value { get; set; }
    bool IsReadOnly { get; }
}

internal static class WiaScanSettings
{
    internal const int HandlingSelect = 3088, Pages = 3096, DataType = 4103,
        Intent = 6146, XResolution = 6147, YResolution = 6148;

    internal static void SelectLegacySource(IWiaScanProperties root, string source)
    {
        var selector = root.Find(HandlingSelect);
        // A flatbed-only WIA 1.0 device can omit document handling entirely.
        if (selector is null && source == "flatbed") return;
        var wanted = source == "feeder" ? 1 : 2;
        // Reuse only a clean selection. Do not retain back-side, duplex,
        // automatic-advance or prefeed flags left by another application.
        Require(selector, wanted, value => value == wanted || value == (wanted | 0x20), "SOURCE_UNSUPPORTED");
    }

    internal static void SelectFeederFront(IWiaScanProperties item) =>
        Require(item.Find(HandlingSelect), 0x20, value => value is 0x20 or 0x21, "SCAN_SETTINGS_UNSUPPORTED");

    internal static void ValidateSource(IWiaScanProperties root, IWiaScanProperties item, string source, bool legacy)
    {
        if (legacy)
        {
            var selector = root.Find(HandlingSelect);
            if (selector is null && source == "flatbed") return;
            var wanted = source == "feeder" ? 1 : 2;
            if (selector is null || (selector.Value != wanted && selector.Value != (wanted | 0x20)))
                throw new ConnectorException("SOURCE_UNSUPPORTED");
        }
        else if (source == "feeder" && item.Find(HandlingSelect)?.Value is not (0x20 or 0x21))
            throw new ConnectorException("SCAN_SETTINGS_UNSUPPORTED");
    }

    internal static void SinglePage(IWiaScanProperties item, IWiaScanProperties? legacyRoot = null)
    {
        // WIA 1.0 puts DPS_PAGES on the root; WIA 2.0 puts IPS_PAGES on
        // the feeder. A missing counter retains the single-image Transfer
        // contract. Never set ALL_PAGES (0) or relax a present counter.
        var pages = item.Find(Pages) ?? legacyRoot?.Find(Pages);
        if (pages is not null) Require(pages, 1, value => value == 1, "SCAN_SETTINGS_UNSUPPORTED");
    }

    internal static void Color(IWiaScanProperties item, string color)
    {
        var intent = color == "color" ? 1 : color == "gray" ? 2 : 4;
        var dataType = color == "color" ? 3 : color == "gray" ? 2 : 0;
        var actual = item.Find(DataType);
        var preset = item.Find(Intent);
        if (preset is not null)
        {
            try { Require(preset, intent, value => (value & 7) == intent, "COLOR_UNSUPPORTED"); }
            catch (ConnectorException error) when (actual is not null && error.Code == "COLOR_UNSUPPORTED")
            {
                // CUR_INTENT is a preset which may alter multiple properties.
                // DATATYPE, when exposed, is the actual transferred image type.
            }
        }
        if (actual is not null) Require(actual, dataType, value => value == dataType, "COLOR_UNSUPPORTED");
        else if (preset is null) throw new ConnectorException("COLOR_UNSUPPORTED");
    }

    internal static void ValidateColor(IWiaScanProperties item, string color)
    {
        var actual = item.Find(DataType);
        var dataType = color == "color" ? 3 : color == "gray" ? 2 : 0;
        var intent = color == "color" ? 1 : color == "gray" ? 2 : 4;
        if (actual is not null)
        {
            if (actual.Value != dataType) throw new ConnectorException("COLOR_UNSUPPORTED");
        }
        else if (item.Find(Intent) is not { } preset || (preset.Value & 7) != intent)
            throw new ConnectorException("COLOR_UNSUPPORTED");
    }

    internal static void ValidateResolution(IWiaScanProperties item, int dpi)
    {
        if (item.Find(XResolution)?.Value != dpi || item.Find(YResolution)?.Value != dpi)
            throw new ConnectorException("RESOLUTION_UNSUPPORTED");
    }

    internal static void Resolution(IWiaScanProperties item, int dpi)
    {
        var x = item.Find(XResolution) ?? throw new ConnectorException("RESOLUTION_UNSUPPORTED");
        var y = item.Find(YResolution) ?? throw new ConnectorException("RESOLUTION_UNSUPPORTED");
        // WIA explicitly permits read-only axes and dependent X/Y settings.
        // A successful X write may already set a read-only Y (or vice versa).
        // Attempt each writable axis once and verify both after the changes.
        SetAxis(x, dpi);
        SetAxis(y, dpi);
        if (x.Value != dpi || y.Value != dpi) throw new ConnectorException("RESOLUTION_UNSUPPORTED");
    }

    private static void SetAxis(IWiaScanProperty property, int dpi)
    {
        if (property.Value == dpi || property.IsReadOnly) return;
        try { property.Value = dpi; }
        catch (COMException error)
        {
            var known = WiaScanErrors.From(error, "RESOLUTION_UNSUPPORTED");
            // The other axis may establish this setting; final readback is
            // authoritative. Device/driver faults still propagate immediately.
            if (known.Code != "RESOLUTION_UNSUPPORTED") throw known;
        }
    }

    private static void Require(IWiaScanProperty? property, int desired, Func<int, bool> matches, string code)
    {
        if (property is null) throw new ConnectorException(code);
        if (matches(property.Value)) return;
        if (property.IsReadOnly) throw new ConnectorException(code);
        try { property.Value = desired; }
        catch (COMException error) { throw WiaScanErrors.From(error, code); }
        if (!matches(property.Value)) throw new ConnectorException(code);
    }
}

internal static class WiaScanErrors
{
    internal static ConnectorException From(Exception error, string settingsCode = "DRIVER_ERROR")
    {
        if (error is ConnectorException known) return known;
        if (error is OperationCanceledException) return new ConnectorException("CANCELLED");
        return new ConnectorException(unchecked((uint)error.HResult) switch
        {
            0x80210003 => "NO_PAPER",
            0x80210006 or 0x80210007 or 0x8021000D => "BUSY",
            0x80210005 or 0x80210009 or 0x8021000A or 0x80210015 => "NO_DEVICE",
            0x80210002 => "PAPER_JAM",
            0x80210004 or 0x80210010 or 0x80210016 or 0x80210020 => "SCAN_FAILED",
            // Invalid/unsupported settings differ from an unknown driver fault.
            0x80070057 or 0x80070005 or 0x80004001 or 0x8021000B or 0x8021000C => settingsCode,
            _ => "DRIVER_ERROR"
        });
    }
}
