using System.Net;
using System.Text.Json;

namespace HouseHub.Api.Features.InventoryBarcodes;

public sealed class OpenFoodFactsClient(HttpClient httpClient) : IOpenFoodFactsClient
{
    private const int MaximumResponseBytes = 1024 * 1024;
    private const string RequestedFields =
        "code,product_name,generic_name,abbreviated_product_name,brands,quantity,"
        + "categories,categories_tags,image_front_url,image_url,product_type";

    public async Task<BarcodeProviderLookupResult> LookupAsync(
        string barcode,
        CancellationToken cancellationToken)
    {
        try
        {
            using var response = await httpClient.GetAsync(
                $"api/v3/product/{barcode}?product_type=all&lc=en&tags_lc=en&fields={RequestedFields}",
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
            if (!tryGetObject(json.RootElement, "product", out var product))
            {
                return BarcodeProviderLookupResult.NotFound();
            }

            var name = firstText(
                product,
                "product_name",
                "generic_name",
                "abbreviated_product_name");
            var brand = getText(product, "brands");
            var productType = getText(product, "product_type");
            var categories = joinCategories(product);
            var imageUri = firstUri(product, "image_front_url", "image_url");

            return BarcodeProviderLookupResult.Found(new BarcodeProviderProduct(
                barcode,
                name ?? brand ?? $"Product {barcode}",
                brand,
                getText(product, "quantity"),
                HouseHubInventoryCategorySuggester.Suggest(categories, productType),
                imageUri,
                BarcodeProviders.OpenFoodFacts,
                getSourceUrl(barcode, productType),
                "Open Food Facts contributors — database ODbL; images CC BY-SA"));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Open Food Facts timed out. You can still enter the product manually.");
        }
        catch (HttpRequestException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Open Food Facts could not be reached. You can still enter the product manually.");
        }
        catch (JsonException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Open Food Facts returned an unreadable response.");
        }
        catch (InvalidDataException exception)
        {
            return BarcodeProviderLookupResult.Unavailable(exception.Message);
        }
        catch (IOException)
        {
            return BarcodeProviderLookupResult.Unavailable(
                "Open Food Facts could not be read completely.");
        }
    }

    private static async Task<JsonDocument> readJsonAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        if (response.Content.Headers.ContentLength is > MaximumResponseBytes)
        {
            throw new InvalidDataException("Open Food Facts returned an unexpectedly large response.");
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
                throw new InvalidDataException("Open Food Facts returned an unexpectedly large response.");
            }

            await destination.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }

        destination.Position = 0;
        return await JsonDocument.ParseAsync(destination, cancellationToken: cancellationToken);
    }

    private static string providerUnavailableMessage(HttpStatusCode statusCode) =>
        statusCode == HttpStatusCode.TooManyRequests
            ? "Open Food Facts is temporarily rate limited."
            : $"Open Food Facts is temporarily unavailable (HTTP {(int)statusCode}).";

    private static string getSourceUrl(string barcode, string? productType)
    {
        var host = productType?.ToLowerInvariant() switch
        {
            "beauty" => "world.openbeautyfacts.org",
            "petfood" => "world.openpetfoodfacts.org",
            "product" => "world.openproductsfacts.org",
            _ => "world.openfoodfacts.org"
        };
        return $"https://{host}/product/{barcode}";
    }

    private static string? joinCategories(JsonElement product)
    {
        var parts = new List<string>();
        var categories = getText(product, "categories");
        if (categories is not null)
        {
            parts.Add(categories);
        }

        if (product.TryGetProperty("categories_tags", out var tags)
            && tags.ValueKind == JsonValueKind.Array)
        {
            foreach (var tag in tags.EnumerateArray())
            {
                if (tag.ValueKind == JsonValueKind.String
                    && !string.IsNullOrWhiteSpace(tag.GetString()))
                {
                    parts.Add(tag.GetString()!);
                }
            }
        }

        return parts.Count == 0 ? null : string.Join(' ', parts);
    }

    private static Uri? firstUri(JsonElement element, params string[] propertyNames)
    {
        foreach (var propertyName in propertyNames)
        {
            var value = getText(element, propertyName);
            if (Uri.TryCreate(value, UriKind.Absolute, out var uri))
            {
                return uri;
            }
        }

        return null;
    }

    private static string? firstText(JsonElement element, params string[] propertyNames)
    {
        foreach (var propertyName in propertyNames)
        {
            var value = getText(element, propertyName);
            if (value is not null)
            {
                return value;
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

    private static bool tryGetObject(
        JsonElement element,
        string propertyName,
        out JsonElement value)
    {
        if (element.TryGetProperty(propertyName, out value)
            && value.ValueKind == JsonValueKind.Object)
        {
            return true;
        }

        value = default;
        return false;
    }
}
