using System.Net;
using System.Text;
using HouseHub.Api.Features.InventoryBarcodes;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class BarcodeProviderClientTests
{
    [Fact]
    public async Task OpenFoodFactsUsesUniversalV3LookupAndMapsProduct()
    {
        Uri? requestedUri = null;
        var handler = new StubHttpMessageHandler(request =>
        {
            requestedUri = request.RequestUri;
            return jsonResponse(
                """
                {
                  "status":"success",
                  "result":{"id":"product_found"},
                  "product":{
                    "code":"5053990183197",
                    "product_name":"Pringles Hot & Fiery Paprika Flavour",
                    "brands":"Pringles",
                    "quantity":"160 g",
                    "categories":"Stacked extruded potato crisps",
                    "categories_tags":["en:plant-based-foods-and-beverages","en:snacks","en:crisps"],
                    "image_front_url":"https://images.openfoodfacts.org/images/products/505/399/018/3197/front_en.1.400.jpg",
                    "product_type":"food"
                  }
                }
                """);
        });
        using var httpClient = createClient(handler, "https://world.openfoodfacts.org/");
        var client = new OpenFoodFactsClient(httpClient);

        var result = await client.LookupAsync("5053990183197", CancellationToken.None);

        Assert.Equal(BarcodeProviderLookupState.Found, result.State);
        Assert.NotNull(result.Product);
        Assert.Equal("Pringles Hot & Fiery Paprika Flavour", result.Product.Name);
        Assert.Equal("Pringles", result.Product.Brand);
        Assert.Equal("160 g", result.Product.PackageSize);
        Assert.Equal("Snacks", result.Product.SuggestedCategory);
        Assert.Equal(BarcodeProviders.OpenFoodFacts, result.Product.Provider);
        Assert.NotNull(requestedUri);
        Assert.Contains("/api/v3/product/5053990183197", requestedUri.AbsoluteUri);
        Assert.Contains("product_type=all", requestedUri.Query);
        Assert.Contains("fields=", requestedUri.Query);
    }

    [Fact]
    public async Task ProviderClientsTreatMissesAndOutagesAsResults()
    {
        using var notFoundHttp = createClient(
            new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.NotFound)),
            "https://world.openfoodfacts.org/");
        using var limitedHttp = createClient(
            new StubHttpMessageHandler(_ => new HttpResponseMessage(HttpStatusCode.TooManyRequests)),
            "https://api.upcitemdb.com/");

        var missing = await new OpenFoodFactsClient(notFoundHttp)
            .LookupAsync("5053990183197", CancellationToken.None);
        var limited = await new UpcItemDbClient(limitedHttp)
            .LookupAsync("5053990183197", CancellationToken.None);

        Assert.Equal(BarcodeProviderLookupState.NotFound, missing.State);
        Assert.Equal(BarcodeProviderLookupState.Unavailable, limited.State);
        Assert.Contains("allowance", limited.Warning, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task UpcItemDbMapsFirstLookupResult()
    {
        using var httpClient = createClient(
            new StubHttpMessageHandler(_ => jsonResponse(
                """
                {
                  "code":"OK",
                  "total":1,
                  "items":[{
                    "ean":"5053990183197",
                    "title":"Pringles Hot Paprika 160g",
                    "brand":"Pringles",
                    "weight":"160 g",
                    "category":"Grocery > Snacks > Potato Chips",
                    "images":["https://m.media-amazon.com/images/test.jpg"]
                  }]
                }
                """)),
            "https://api.upcitemdb.com/");
        var client = new UpcItemDbClient(httpClient);

        var result = await client.LookupAsync("5053990183197", CancellationToken.None);

        Assert.Equal(BarcodeProviderLookupState.Found, result.State);
        Assert.NotNull(result.Product);
        Assert.Equal("Pringles Hot Paprika 160g", result.Product.Name);
        Assert.Equal("Snacks", result.Product.SuggestedCategory);
        Assert.Equal("https://m.media-amazon.com/images/test.jpg", result.Product.ImageUri?.AbsoluteUri);
    }

    private static HttpClient createClient(HttpMessageHandler handler, string baseAddress) =>
        new(handler) { BaseAddress = new Uri(baseAddress) };

    private static HttpResponseMessage jsonResponse(string json) =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };

    private sealed class StubHttpMessageHandler(
        Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken) =>
            Task.FromResult(respond(request));
    }
}
