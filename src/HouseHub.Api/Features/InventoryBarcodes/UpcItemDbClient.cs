using System.Net;
using System.Text.Json;

namespace HouseHub.Api.Features.InventoryBarcodes;

public sealed class UpcItemDbClient(HttpClient httpClient) : IUpcItemDbClient
{
    private const int MaximumResponseBytes = 1024 * 1024;

    public async Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        try
        {
            using var response = await httpClient.GetAsync(
                $"prod/trial/lookup?upc={barcode}",
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            if (!response.IsSuccessStatusCode)
            {
                return BarcodeProviderLookupResult.Unavailable(
                    providerUnavailableMessage(response.StatusCode));
            }

            using var json = await readJsonAsync(response, cancellationToken);
            if (!json.RootElement.TryGetProperty("items", out var items)
                || items.ValueKind != JsonValueKind.Array)
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var item = items.EnumerateArray()
                .FirstOrDefault(candidate => candidate.ValueKind == JsonValueKind.Object);
            if (item.ValueKind != JsonValueKind.Object)
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var title = getText(item, "title");
            var brand = getText(item, "brand");
            var rawCategory = getText(item, "category");
            var imageUri = firstSecureUri(item, "images");
            var packageSize = getText(item, "weight") ?? getText(item, "dimension");

            return BarcodeProviderLookupResult.Found(new BarcodeProviderProduct(
                barcode,
                title ?? brand ?? $"Product {barcode}",
                brand,
                packageSize,
                HouseHubInventoryCategorySuggester.Suggest(rawCategory),
                imageUri,
                BarcodeProviders.UpcItemDb,
                $"https://www.upcitemdb.com/upc/{barcode}",
                "UPCitemdb product catalogue"));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "UPCitemdb timed out. You can still enter the product manually.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "UPCitemdb could not be reached. You can still enter the product manually.");
        }
        catch (JsonException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "UPCitemdb returned an unreadable response.");
        }
        catch (InvalidDataException exception)
        {
            return BarcodeProviderLookupResult.Unavailable(exception.Message);
        }
        catch (IOException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "UPCitemdb could not be read completely.");
        }
    }

    private static async Task<JsonDocument> readJsonAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        if (response.Content.Headers.ContentLength is > MaximumResponseBytes)
        {
            throw new InvalidDataException("UPCitemdb returned an unexpectedly large response.");
        }

        await using var source = await response.Content.ReadAsStreamAsync(cancellationToken);
        await using var destination = new MemoryStream();
        var buffer = new byte[16 * 1024];
        while (true)
        {
            var read = await source.ReadAsync(buffer, cancellationToken);
            if (read == 0)
            {
                break;
            }

            if (destination.Length + read > MaximumResponseBytes)
            {
                throw new InvalidDataException("UPCitemdb returned an unexpectedly large response.");
            }

            await destination.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }

        destination.Position = 0;
        return await JsonDocument.ParseAsync(destination, cancellationToken: cancellationToken);
    }

    private static string providerUnavailableMessage(HttpStatusCode statusCode) =>
        statusCode == HttpStatusCode.TooManyRequests
            ? "UPCitemdb's free lookup allowance is temporarily exhausted."
            : $"UPCitemdb is temporarily unavailable (HTTP {(int)statusCode}).";

    private static Uri? firstSecureUri(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var images)
            || images.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var image in images.EnumerateArray())
        {
            if (image.ValueKind == JsonValueKind.String
                && Uri.TryCreate(image.GetString(), UriKind.Absolute, out var uri)
                && uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            {
                return uri;
            }
        }

        return null;
    }

    private static string? getText(JsonElement element, string propertyName)
    {
        if (!element.TryGetProperty(propertyName, out var property)
            || property.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        var value = property.GetString()?.Trim();
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }
}
