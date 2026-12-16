using System.Text.Json;
using HouseHub.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace HouseHub.Api.Features.InventoryBarcodes;

public sealed class BarcodeLookupService(
    HouseHubDbContext dbContext,
    IOpenFoodFactsClient openFoodFacts,
    IUpcItemDbClient upcItemDb,
    IBarcodeLookupClient barcodeLookup,
    Microsoft.Extensions.Options.IOptions<BarcodeLookupOptions> barcodeLookupOptions,
    IBarcodeProductImageCache imageCache,
    IMemoryCache memoryCache) : IBarcodeLookupService
{
    public async Task<BarcodeLookupResponse> LookupAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        var cleanBarcode = BarcodeValidator.Validate(barcode);
        var existing = await findExistingItemAsync(cleanBarcode, cancellationToken);
        if (existing is not null)
        {
            return existing;
        }

        if (!barcodeLookupOptions.Value.AllowExternal)
        {
            return new BarcodeLookupResponse(cleanBarcode, BarcodeLookupStatuses.NotFound, null, null, [],
                ["Online product lookup is disabled. Add the item manually."]);
        }

        var cacheKey = $"inventory-barcode:{cleanBarcode}";
        if (memoryCache.TryGetValue<ExternalLookupOutcome>(cacheKey, out var cached)
            && cached is not null)
        {
            return toResponse(cleanBarcode, cached);
        }

        var outcome = await lookupExternallyAsync(cleanBarcode, cancellationToken);
        memoryCache.Set(
            cacheKey,
            outcome,
            getCacheLifetime(outcome));
        return toResponse(cleanBarcode, outcome);
    }

    private async Task<BarcodeLookupResponse?> findExistingItemAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        var document = await dbContext.HouseholdDataDocuments
            .AsNoTracking()
            .Where(candidate => candidate.Key == "inventory")
            .Select(candidate => candidate.JsonPayload)
            .SingleOrDefaultAsync(cancellationToken);
        if (string.IsNullOrWhiteSpace(document))
        {
            return null;
        }

        try
        {
            using var json = JsonDocument.Parse(document);
            if (!json.RootElement.TryGetProperty("items", out var items)
                || items.ValueKind != JsonValueKind.Array)
            {
                return null;
            }

            foreach (var item in items.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object
                    || !BarcodeValidator.AreEquivalent(
                        getBarcodeText(item),
                        barcode))
                {
                    continue;
                }

                var itemId = getText(item, "id");
                var name = getText(item, "name") ?? $"Inventory item {barcode}";
                var category = getText(item, "category") ?? "Pantry";
                return new BarcodeLookupResponse(
                    barcode,
                    BarcodeLookupStatuses.Existing,
                    itemId,
                    new BarcodeProduct(
                        barcode,
                        name,
                        getText(item, "brand"),
                        getText(item, "packageSize"),
                        category,
                        getText(item, "photoUrl"),
                        BarcodeProviders.HouseHub,
                        null,
                        "House Hub household inventory"),
                    [],
                    []);
            }
        }
        catch (JsonException)
        {
            // A legacy or damaged inventory document must not block external barcode lookup.
        }
        catch (InvalidOperationException)
        {
            // Unexpected legacy JSON types are treated as absent fields.
        }

        return null;
    }

    private async Task<ExternalLookupOutcome> lookupExternallyAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        var providers = new List<BarcodeProviderStatus>();
        var warnings = new List<string>();

        var openFoodFactsResult = await lookupOpenFoodFactsAsync(barcode, cancellationToken);
        addProviderStatus(
            providers,
            warnings,
            BarcodeProviders.OpenFoodFacts,
            openFoodFactsResult);
        if (openFoodFactsResult.Product is not null)
        {
            return new ExternalLookupOutcome(
                await materializeProductAsync(
                    openFoodFactsResult.Product,
                    warnings,
                    cancellationToken),
                providers,
                warnings);
        }

        var upcItemDbResult = await lookupUpcItemDbAsync(barcode, cancellationToken);
        addProviderStatus(
            providers,
            warnings,
            BarcodeProviders.UpcItemDb,
            upcItemDbResult);
        if (upcItemDbResult.Product is not null)
        {
            return new ExternalLookupOutcome(
                await materializeProductAsync(
                    upcItemDbResult.Product,
                    warnings,
                    cancellationToken),
                providers,
                warnings);
        }

        var barcodeLookupResult = await lookupBarcodeLookupAsync(barcode, cancellationToken);
        addProviderStatus(providers, warnings, BarcodeProviders.BarcodeLookup, barcodeLookupResult);
        if (barcodeLookupResult.Product is not null)
        {
            return new ExternalLookupOutcome(
                await materializeProductAsync(barcodeLookupResult.Product, warnings, cancellationToken),
                providers,
                warnings);
        }

        return new ExternalLookupOutcome(null, providers, warnings);
    }

    private async Task<BarcodeProviderLookupResult> lookupBarcodeLookupAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(barcodeLookupOptions.Value.ApiKey))
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Barcode Lookup API is not configured.");
        }
        try
        {
            return await barcodeLookup.LookupAsync(barcode, cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable("Barcode Lookup API timed out.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable("Barcode Lookup API could not be reached.");
        }
    }

    private async Task<BarcodeProviderLookupResult> lookupOpenFoodFactsAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        try
        {
            return await openFoodFacts.LookupAsync(barcode, cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable("Open Food Facts timed out.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable("Open Food Facts could not be reached.");
        }
    }

    private async Task<BarcodeProviderLookupResult> lookupUpcItemDbAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        try
        {
            return await upcItemDb.LookupAsync(barcode, cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable("UPCitemdb timed out.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable("UPCitemdb could not be reached.");
        }
    }

    private async Task<BarcodeProduct> materializeProductAsync(
        BarcodeProviderProduct source,
        List<string> warnings,
        CancellationToken cancellationToken)
    {
        string? imageUrl = null;
        if (source.ImageUri is not null)
        {
            var imageResult = await imageCache.CacheAsync(source.ImageUri, cancellationToken);
            imageUrl = imageResult.LocalUrl;
            addWarning(warnings, imageResult.Warning);
        }

        return new BarcodeProduct(
            source.Barcode,
            source.Name,
            source.Brand,
            source.PackageSize,
            source.SuggestedCategory,
            imageUrl,
            source.Provider,
            source.SourceUrl,
            source.Attribution);
    }

    private static void addProviderStatus(
        List<BarcodeProviderStatus> providers,
        List<string> warnings,
        string provider,
        BarcodeProviderLookupResult result)
    {
        providers.Add(new BarcodeProviderStatus(
            provider,
            true,
            result.State != BarcodeProviderLookupState.Unavailable,
            result.Warning));
        addWarning(warnings, result.Warning);
    }

    private static void addWarning(List<string> warnings, string? warning)
    {
        if (!string.IsNullOrWhiteSpace(warning)
            && !warnings.Contains(warning, StringComparer.Ordinal))
        {
            warnings.Add(warning);
        }
    }

    private static BarcodeLookupResponse toResponse(
        string barcode,
        ExternalLookupOutcome outcome) =>
        new(
            barcode,
            outcome.Product is null
                ? BarcodeLookupStatuses.NotFound
                : BarcodeLookupStatuses.Found,
            null,
            outcome.Product,
            outcome.Providers,
            outcome.Warnings);

    private static TimeSpan getCacheLifetime(ExternalLookupOutcome outcome)
    {
        if (outcome.Product is not null)
        {
            return TimeSpan.FromHours(12);
        }

        return outcome.Providers.Any(provider => !provider.Available)
            ? TimeSpan.FromMinutes(2)
            : TimeSpan.FromMinutes(30);
    }

    private static string? getBarcodeText(JsonElement item)
    {
        if (!item.TryGetProperty("barcode", out var value))
        {
            return null;
        }

        return value.ValueKind switch
        {
            JsonValueKind.String => value.GetString()?.Trim(),
            JsonValueKind.Number => value.GetRawText(),
            _ => null
        };
    }

    private static string? getText(JsonElement item, string propertyName)
    {
        if (!item.TryGetProperty(propertyName, out var value)
            || value.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        var text = value.GetString()?.Trim();
        return string.IsNullOrWhiteSpace(text) ? null : text;
    }

    private sealed record ExternalLookupOutcome(
        BarcodeProduct? Product,
        IReadOnlyList<BarcodeProviderStatus> Providers,
        IReadOnlyList<string> Warnings);
}
