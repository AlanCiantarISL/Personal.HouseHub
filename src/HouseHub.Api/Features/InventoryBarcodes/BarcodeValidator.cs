namespace HouseHub.Api.Features.InventoryBarcodes;

public static class BarcodeValidator
{
    private static readonly HashSet<int> SupportedLengths = [8, 12, 13, 14];

    public static string Validate(string? barcode)
    {
        var clean = barcode?.Trim() ?? string.Empty;
        if (clean.Length == 0)
        {
            throw validationError("A barcode is required.");
        }

        if (!clean.All(character => character is >= '0' and <= '9'))
        {
            throw validationError("Use a numeric UPC, EAN or GTIN barcode.");
        }

        if (!SupportedLengths.Contains(clean.Length))
        {
            throw validationError("Use an 8, 12, 13 or 14 digit UPC, EAN or GTIN barcode.");
        }

        return clean;
    }

    public static bool AreEquivalent(string? first, string? second) =>
        tryCanonicalize(first, out var firstGtin)
        && tryCanonicalize(second, out var secondGtin)
        && string.Equals(firstGtin, secondGtin, StringComparison.Ordinal);

    private static bool tryCanonicalize(string? barcode, out string canonical)
    {
        var clean = barcode?.Trim() ?? string.Empty;
        if (SupportedLengths.Contains(clean.Length)
            && clean.All(character => character is >= '0' and <= '9'))
        {
            canonical = clean.PadLeft(14, '0');
            return true;
        }

        canonical = string.Empty;
        return false;
    }

    private static BarcodeLookupValidationException validationError(string message) =>
        new(new Dictionary<string, string[]> { ["barcode"] = [message] });
}
