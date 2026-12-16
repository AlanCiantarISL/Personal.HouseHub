namespace HouseHub.Api.Features.InventoryBarcodes;

public static class BarcodeLookupStatuses
{
    public const string Existing = "existing";
    public const string Found = "found";
    public const string NotFound = "notFound";
}

public static class BarcodeProviders
{
    public const string HouseHub = "House Hub";
    public const string OpenFoodFacts = "Open Food Facts";
    public const string UpcItemDb = "UPCitemdb";
    public const string BarcodeLookup = "Barcode Lookup";
}

public sealed class BarcodeLookupOptions
{
    public const string SectionName = "BarcodeLookup";

    public string ApiKey { get; set; } = string.Empty;
    public bool AllowExternal { get; set; } = true;
}

public sealed record BarcodeLookupResponse(
    string Barcode,
    string Status,
    string? ExistingItemId,
    BarcodeProduct? Product,
    IReadOnlyList<BarcodeProviderStatus> Providers,
    IReadOnlyList<string> Warnings);

public sealed record BarcodeProduct(
    string Barcode,
    string Name,
    string? Brand,
    string? PackageSize,
    string SuggestedCategory,
    string? PhotoUrl,
    string Provider,
    string? SourceUrl,
    string Attribution);

public sealed record BarcodeProviderStatus(
    string Provider,
    bool Attempted,
    bool Available,
    string? Warning);

public sealed class BarcodeLookupValidationException(
    IReadOnlyDictionary<string, string[]> errors)
    : Exception("The barcode was not valid.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;
}

public enum BarcodeProviderLookupState
{
    Found,
    NotFound,
    Unavailable
}

public sealed record BarcodeProviderProduct(
    string Barcode,
    string Name,
    string? Brand,
    string? PackageSize,
    string SuggestedCategory,
    Uri? ImageUri,
    string Provider,
    string SourceUrl,
    string Attribution);

public sealed record BarcodeProviderLookupResult(
    BarcodeProviderLookupState State,
    BarcodeProviderProduct? Product,
    string? Warning)
{
    public static BarcodeProviderLookupResult Found(BarcodeProviderProduct product) =>
        new(BarcodeProviderLookupState.Found, product, null);

    public static BarcodeProviderLookupResult NotFound() =>
        new(BarcodeProviderLookupState.NotFound, null, null);

    public static BarcodeProviderLookupResult Unavailable(string warning) =>
        new(BarcodeProviderLookupState.Unavailable, null, warning);
}

public sealed record BarcodeProductImageResult(
    string? LocalUrl,
    string? Warning);

public interface IOpenFoodFactsClient
{
    Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken);
}

public interface IUpcItemDbClient
{
    Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken);
}

public interface IBarcodeLookupClient
{
    Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken);
}

public interface IBarcodeProductImageCache
{
    Task<BarcodeProductImageResult> CacheAsync(
        Uri imageUri,
        CancellationToken cancellationToken);
}

public interface IBarcodeLookupService
{
    Task<BarcodeLookupResponse> LookupAsync(
        string barcode,
        CancellationToken cancellationToken);
}

public sealed record BarcodeProductImageStorageOptions(string RootPath);
