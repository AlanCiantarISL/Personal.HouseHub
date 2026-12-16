using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.InventoryBarcodes;

public sealed class BarcodeLookupClient(
    HttpClient httpClient,
    IOptions<BarcodeLookupOptions> options) : IBarcodeLookupClient
{
    private const int MaximumResponseBytes = 2 * 1024 * 1024;

    public async Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        var apiKey = options.Value.ApiKey.Trim();
        if (apiKey.Length == 0)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Barcode Lookup API is not configured.");
        }

        var uri = $"v3/products?barcode={Uri.EscapeDataString(barcode)}&formatted=y&key={Uri.EscapeDataString(apiKey)}";
        try
        {
            using var response = await httpClient.GetAsync(
                uri,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return BarcodeProviderLookupResult.NotFound();
            }
            if (!response.IsSuccessStatusCode)
            {
                return BarcodeProviderLookupResult.Unavailable(
                    response.StatusCode == HttpStatusCode.TooManyRequests
                        ? "Barcode Lookup API's request allowance is temporarily exhausted."
                        : $"Barcode Lookup API is temporarily unavailable (HTTP {(int)response.StatusCode}).");
            }

            using var json = await readJsonAsync(response, cancellationToken);
            if (!json.RootElement.TryGetProperty("products", out var products)
                || products.ValueKind != JsonValueKind.Array)
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var product = products.EnumerateArray()
                .FirstOrDefault(candidate => candidate.ValueKind == JsonValueKind.Object);
            if (product.ValueKind != JsonValueKind.Object)
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var title = getText(product, "title");
            var brand = getText(product, "brand") ?? getText(product, "manufacturer");
            if (string.IsNullOrWhiteSpace(title) && string.IsNullOrWhiteSpace(brand))
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var imageUri = firstSecureUri(product, "images");
            return BarcodeProviderLookupResult.Found(new BarcodeProviderProduct(
                barcode,
                title ?? brand!,
                brand,
                getText(product, "size") ?? getText(product, "weight"),
                HouseHubInventoryCategorySuggester.Suggest(getText(product, "category")),
                imageUri,
                BarcodeProviders.BarcodeLookup,
                $"https://www.barcodelookup.com/{barcode}",
                "Barcode Lookup product catalogue"));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable("Barcode Lookup API timed out.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable("Barcode Lookup API could not be reached.");
        }
        catch (JsonException)
        {
            return BarcodeProviderLookupResult.Unavailable("Barcode Lookup API returned an unreadable response.");
        }
        catch (InvalidDataException exception)
        {
            return BarcodeProviderLookupResult.Unavailable(exception.Message);
        }
    }

    private static async Task<JsonDocument> readJsonAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        if (response.Content.Headers.ContentLength is > MaximumResponseBytes)
        {
            throw new InvalidDataException("Barcode Lookup API returned an unexpectedly large response.");
        }

        await using var source = await response.Content.ReadAsStreamAsync(cancellationToken);
        await using var destination = new MemoryStream();
        var buffer = new byte[16 * 1024];
        while (true)
        {
            var read = await source.ReadAsync(buffer, cancellationToken);
            if (read == 0) break;
            if (destination.Length + read > MaximumResponseBytes)
            {
                throw new InvalidDataException("Barcode Lookup API returned an unexpectedly large response.");
            }
            await destination.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
        destination.Position = 0;
        return await JsonDocument.ParseAsync(destination, cancellationToken: cancellationToken);
    }

    private static Uri? firstSecureUri(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var images)
            || images.ValueKind != JsonValueKind.Array) return null;
        foreach (var image in images.EnumerateArray())
        {
            if (image.ValueKind == JsonValueKind.String
                && Uri.TryCreate(image.GetString(), UriKind.Absolute, out var uri)
                && uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) return uri;
        }
        return null;
    }

    private static string? getText(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var property)
            || property.ValueKind != JsonValueKind.String) return null;
        var value = property.GetString()?.Trim();
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }
}
