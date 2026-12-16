using System.Net.Http.Headers;

namespace HouseHub.Api.Features.InventoryBarcodes;

public static class InventoryBarcodeFeatureExtensions
{
    public static IServiceCollection AddInventoryBarcodeFeature(
        this IServiceCollection services,
        BarcodeProductImageStorageOptions storageOptions)
    {
        services.AddMemoryCache();
        services.AddSingleton(storageOptions);

        services.AddHttpClient<IOpenFoodFactsClient, OpenFoodFactsClient>(client =>
        {
            client.BaseAddress = new Uri("https://world.openfoodfacts.org/", UriKind.Absolute);
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd(
                "HouseHub/1.0 (self-hosted household inventory)");
            client.DefaultRequestHeaders.Accept.Add(
                new MediaTypeWithQualityHeaderValue("application/json"));
        });

        services.AddHttpClient<IUpcItemDbClient, UpcItemDbClient>(client =>
        {
            client.BaseAddress = new Uri("https://api.upcitemdb.com/", UriKind.Absolute);
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd(
                "HouseHub/1.0 (self-hosted household inventory)");
            client.DefaultRequestHeaders.Accept.Add(
                new MediaTypeWithQualityHeaderValue("application/json"));
        });

        services.AddHttpClient<IBarcodeLookupClient, BarcodeLookupClient>(client =>
        {
            client.BaseAddress = new Uri("https://api.barcodelookup.com/", UriKind.Absolute);
            client.Timeout = TimeSpan.FromSeconds(10);
            client.DefaultRequestHeaders.UserAgent.ParseAdd(
                "HouseHub/1.0 (self-hosted household inventory)");
            client.DefaultRequestHeaders.Accept.Add(
                new MediaTypeWithQualityHeaderValue("application/json"));
        });

        services.AddHttpClient("BarcodeProductImages", client =>
        {
            client.Timeout = TimeSpan.FromSeconds(12);
            client.DefaultRequestHeaders.UserAgent.ParseAdd(
                "HouseHub/1.0 (self-hosted household inventory)");
        })
        .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false
        });

        services.AddSingleton<IBarcodeProductImageCache>(provider =>
            new BarcodeProductImageCache(
                provider.GetRequiredService<IHttpClientFactory>()
                    .CreateClient("BarcodeProductImages"),
                provider.GetRequiredService<BarcodeProductImageStorageOptions>()));
        services.AddScoped<IBarcodeLookupService, BarcodeLookupService>();
        return services;
    }

    public static IEndpointRouteBuilder MapInventoryBarcodeEndpoints(
        this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet(
            "/api/inventory/barcodes/{barcode}",
            async (
                string barcode,
                IBarcodeLookupService lookup,
                CancellationToken cancellationToken) =>
            {
                try
                {
                    return Results.Ok(await lookup.LookupAsync(barcode, cancellationToken));
                }
                catch (BarcodeLookupValidationException exception)
                {
                    return Results.ValidationProblem(
                        exception.Errors.ToDictionary(
                            error => error.Key,
                            error => error.Value));
                }
            })
            .WithName("LookupInventoryBarcode");

        return endpoints;
    }
}
