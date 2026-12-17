using System.Runtime.InteropServices;
using Snote.ScannerConnector.Core;
using Snote.ScannerConnector.Windows;

// These are generated driver property behaviors, not a physical WIA session.
internal static class WiaScanSettingsTests
{
    internal static IReadOnlyList<string> Run()
    {
        var passed = new List<string>();
        void Case(string name, Action run) { run(); passed.Add(name); Console.WriteLine("PASS " + name); }

        Case("WIA accepts matching read-only X/Y resolution without invoking either setter", () =>
        {
            var x = new Property(300, readOnly: true); var y = new Property(300, readOnly: true);
            WiaScanSettings.Resolution(Axes(x, y), 300); Equal(0, x.Writes + y.Writes);
        });
        Case("WIA accepts a read-only Y resolution established by changing X", () =>
        {
            var y = new Property(150, readOnly: true); var x = new Property(150) { Changed = value => y.Current = value };
            WiaScanSettings.Resolution(Axes(x, y), 300); Equal(300, y.Current); Equal(1, x.Writes); Equal(0, y.Writes);
        });
        Case("WIA accepts a read-only X resolution established by changing Y", () =>
        {
            var x = new Property(150, readOnly: true); var y = new Property(150) { Changed = value => x.Current = value };
            WiaScanSettings.Resolution(Axes(x, y), 300); Equal(300, x.Current); Equal(0, x.Writes); Equal(1, y.Writes);
        });
        Case("WIA rejects mismatching fixed or missing resolution instead of substituting DPI", () =>
        {
            var x = new Property(200, readOnly: true); var y = new Property(200, readOnly: true);
            Error("RESOLUTION_UNSUPPORTED", () => WiaScanSettings.Resolution(Axes(x, y), 300)); Equal(0, x.Writes + y.Writes);
            Error("RESOLUTION_UNSUPPORTED", () => WiaScanSettings.Resolution(new Properties { [6147] = new Property(300) }, 300));
        });
        Case("WIA verifies both axes after a dependent driver write", () =>
        {
            var x = new Property(300); var y = new Property(150) { Changed = _ => x.Current = 150 };
            Error("RESOLUTION_UNSUPPORTED", () => WiaScanSettings.Resolution(Axes(x, y), 300)); Equal(0, x.Writes); Equal(1, y.Writes);
        });
        Case("WIA may satisfy an initially rejected axis through the other writable axis", () =>
        {
            var x = new Property(150) { Failure = Com(0x80070057) };
            var y = new Property(150) { Changed = value => x.Current = value };
            WiaScanSettings.Resolution(Axes(x, y), 300); Equal(1, x.Writes); Equal(1, y.Writes);
        });
        Case("WIA preserves hardware faults encountered while applying resolution", () =>
        {
            var x = new Property(150) { Failure = Com(0x80210003) }; var y = new Property(150);
            Error("NO_PAPER", () => WiaScanSettings.Resolution(Axes(x, y), 300)); Equal(0, y.Writes);
            x.Failure = Com(0x81234567); Error("DRIVER_ERROR", () => WiaScanSettings.Resolution(Axes(x, y), 300));
        });
        Case("WIA color preset rejection is acceptable only when actual data type is satisfied", () =>
        {
            var preset = new Property(0) { Failure = Com(0x80070057) }; var actual = new Property(3, readOnly: true);
            WiaScanSettings.Color(new Properties { [6146] = preset, [4103] = actual }, "color"); Equal(0, actual.Writes);
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.Color(new Properties { [6146] = preset }, "color"));
        });
        Case("WIA verifies actual data type even when the intent claims requested color", () =>
        {
            var actual = new Property(2, readOnly: true);
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.Color(new Properties { [6146] = new Property(1), [4103] = actual }, "color"));
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.Color(new Properties(), "color"));
        });
        Case("WIA applies the exact requested actual color mode and accepts a matching preset without a setter", () =>
        {
            foreach (var (color, intent, dataType) in new[] { ("color", 1, 3), ("gray", 2, 2), ("bw", 4, 0) })
            {
                var preset = new Property(intent, readOnly: true); var actual = new Property(99);
                WiaScanSettings.Color(new Properties { [6146] = preset, [4103] = actual }, color);
                Equal(dataType, actual.Current); Equal(1, actual.Writes); Equal(0, preset.Writes);
            }
        });
        Case("WIA actual data type writes reject ignored values and preserve hardware and unknown failures", () =>
        {
            foreach (var (hr, code) in new[] { (0x80070057u, "COLOR_UNSUPPORTED"), (0x80210006u, "BUSY"), (0x80210003u, "NO_PAPER"), (0x81234567u, "DRIVER_ERROR") })
            {
                var actual = new Property(2) { Failure = Com(hr) };
                Error(code, () => WiaScanSettings.Color(new Properties { [6146] = new Property(1), [4103] = actual }, "color"));
                Equal(1, actual.Writes);
            }
            var ignored = new Property(2) { KeepValue = true };
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.Color(new Properties { [4103] = ignored }, "color"));
        });
        Case("WIA preserves hardware faults from the color preset instead of bypassing them", () =>
        {
            var preset = new Property(0) { Failure = Com(0x80210006) };
            Error("BUSY", () => WiaScanSettings.Color(new Properties { [6146] = preset, [4103] = new Property(3) }, "color"));
        });
        Case("WIA final color validation detects mode changes caused by resolution without resetting the driver", () =>
        {
            var actual = new Property(3); var preset = new Property(1);
            var x = new Property(150) { Changed = _ => actual.Current = 2 }; var y = new Property(300, readOnly: true);
            var item = Axes(x, y); item[6146] = preset; item[4103] = actual;
            WiaScanSettings.Color(item, "color"); WiaScanSettings.Resolution(item, 300);
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.ValidateColor(item, "color")); Equal(0, actual.Writes);
            item.Remove(4103); preset.Current = 2;
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.ValidateColor(item, "color")); Equal(0, preset.Writes);
            x.Current = 200; Error("RESOLUTION_UNSUPPORTED", () => WiaScanSettings.ValidateResolution(item, 300));
        });
        Case("WIA accepts existing read-only front-only selection and refuses duplex readback", () =>
        {
            var selector = new Property(0x21, readOnly: true);
            WiaScanSettings.SelectFeederFront(new Properties { [3088] = selector }); Equal(0, selector.Writes);
            var duplex = new Property(4) { Changed = _ => { } }; duplex.KeepValue = true;
            Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.SelectFeederFront(new Properties { [3088] = duplex }));
            Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.SelectFeederFront(new Properties()));
            var fixedDuplex = new Property(4, readOnly: true);
            Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.SelectFeederFront(new Properties { [3088] = fixedDuplex })); Equal(0, fixedDuplex.Writes);
        });
        Case("WIA verifies legacy source and never substitutes a flatbed for a feeder", () =>
        {
            var selected = new Property(1, readOnly: true);
            WiaScanSettings.SelectLegacySource(new Properties { [3088] = selected }, "feeder"); Equal(0, selected.Writes);
            WiaScanSettings.SelectLegacySource(new Properties(), "flatbed");
            Error("SOURCE_UNSUPPORTED", () => WiaScanSettings.SelectLegacySource(new Properties(), "feeder"));
            var wrong = new Property(2) { KeepValue = true };
            Error("SOURCE_UNSUPPORTED", () => WiaScanSettings.SelectLegacySource(new Properties { [3088] = wrong }, "feeder"));
            Equal(1, wrong.Writes);
        });
        Case("WIA clears incompatible feeder flags or rejects fixed back-side and prefeed selections before acquisition", () =>
        {
            foreach (var flags in new[] { 0x41, 0x11, 0x09, 0x201 })
            {
                var fixedLegacy = new Property(flags, readOnly: true);
                Error("SOURCE_UNSUPPORTED", () => WiaScanSettings.SelectLegacySource(new Properties { [3088] = fixedLegacy }, "feeder")); Equal(0, fixedLegacy.Writes);
                var legacy = new Property(flags); WiaScanSettings.SelectLegacySource(new Properties { [3088] = legacy }, "feeder");
                Equal(1, legacy.Current); Equal(1, legacy.Writes);
            }
            foreach (var flags in new[] { 0x60, 0x30, 0x28, 0x420 })
            {
                var fixedModern = new Property(flags, readOnly: true);
                Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.SelectFeederFront(new Properties { [3088] = fixedModern })); Equal(0, fixedModern.Writes);
                var modern = new Property(flags); WiaScanSettings.SelectFeederFront(new Properties { [3088] = modern });
                Equal(0x20, modern.Current); Equal(1, modern.Writes);
            }
        });
        Case("WIA reasserts one page between transfers and supports a legacy root page counter", () =>
        {
            var pages = new Property(1, readOnly: true); WiaScanSettings.SinglePage(new Properties { [3096] = pages }); Equal(0, pages.Writes);
            var rootPages = new Property(0); var root = new Properties { [3096] = rootPages };
            WiaScanSettings.SinglePage(new Properties(), root); Equal(1, rootPages.Current);
            rootPages.Current = 0; WiaScanSettings.SinglePage(new Properties(), root); Equal(2, rootPages.Writes);
            var fixedPages = new Property(0, readOnly: true);
            Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.SinglePage(new Properties { [3096] = fixedPages })); Equal(0, fixedPages.Writes);
            WiaScanSettings.SinglePage(new Properties());
        });
        Case("WIA per-page validation detects driver changes to source and mode without writing or acquiring", () =>
        {
            var rootSource = new Property(1); var itemSource = new Property(0x20); var actual = new Property(3);
            var root = new Properties { [3088] = rootSource };
            var item = Axes(new Property(300, readOnly: true), new Property(300, readOnly: true));
            item[3088] = itemSource; item[4103] = actual;
            var pages = new Property(0) { Changed = _ => { rootSource.Current = 2; itemSource.Current = 0x60; actual.Current = 2; } };
            item[3096] = pages; WiaScanSettings.SinglePage(item);
            Error("SOURCE_UNSUPPORTED", () => WiaScanSettings.ValidateSource(root, item, "feeder", legacy: true));
            Error("SCAN_SETTINGS_UNSUPPORTED", () => WiaScanSettings.ValidateSource(root, item, "feeder", legacy: false));
            Error("COLOR_UNSUPPORTED", () => WiaScanSettings.ValidateColor(item, "color"));
            Equal(0, rootSource.Writes + itemSource.Writes + actual.Writes);
        });
        Case("WIA maps only known setting rejections to setup errors and never exposes COM text", () =>
        {
            foreach (var (hr, code) in new[] { (0x80070057u, "COLOR_UNSUPPORTED"), (0x8021000Bu, "COLOR_UNSUPPORTED"), (0x8021000Cu, "COLOR_UNSUPPORTED"), (0x80210002u, "PAPER_JAM"), (0x80210003u, "NO_PAPER"), (0x8021000Au, "NO_DEVICE"), (0x8021000Du, "BUSY"), (0x80210016u, "SCAN_FAILED"), (0x81234567u, "DRIVER_ERROR") })
            {
                var error = WiaScanErrors.From(Com(hr), "COLOR_UNSUPPORTED"); Equal(code, error.Code); Equal(code, error.Message);
            }
            Equal("CANCELLED", WiaScanErrors.From(new OperationCanceledException()).Code);
        });
        return passed;
    }

    private static Properties Axes(Property x, Property y) => new() { [6147] = x, [6148] = y };
    private static COMException Com(uint hr) => new("SYNTHETIC_PRIVATE_DRIVER_TEXT_MUST_NOT_LEAK", unchecked((int)hr));
    private static void Error(string code, Action action)
    {
        try { action(); } catch (ConnectorException error) { Equal(code, error.Code); return; }
        throw new InvalidOperationException("Expected " + code);
    }
    private static void Equal<T>(T wanted, T actual)
    {
        if (!EqualityComparer<T>.Default.Equals(wanted, actual)) throw new InvalidOperationException($"Expected {wanted}; got {actual}");
    }
    private sealed class Properties : Dictionary<int, IWiaScanProperty>, IWiaScanProperties
    {
        public IWiaScanProperty? Find(int id) => TryGetValue(id, out var property) ? property : null;
    }
    private sealed class Property(int initial, bool readOnly = false) : IWiaScanProperty
    {
        public int Current = initial, Writes;
        public COMException? Failure;
        public Action<int>? Changed;
        public bool KeepValue;
        public bool IsReadOnly => readOnly;
        public int Value
        {
            get => Current;
            set
            {
                Writes++;
                if (readOnly) throw Com(0x80070005);
                if (Failure is not null) throw Failure;
                if (!KeepValue) Current = value;
                Changed?.Invoke(value);
            }
        }
    }
}
