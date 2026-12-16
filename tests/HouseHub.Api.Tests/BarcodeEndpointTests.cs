using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HouseHub.Api.Features.InventoryBarcodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class BarcodeEndpointTests
{
    [Fact]
    public async Task InvalidBarcodeReturnsValidationProblemWithoutProviderCalls()
    {
        await using var application = new BarcodeApiFactory();
        using var client = application.CreateClient();

        var response = await client.GetAsync("/api/inventory/barcodes/not-a-barcode");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(problem.RootElement.GetProperty("errors").TryGetProperty("barcode", out _));
        Assert.Equal(0, application.OpenFoodFacts.CallCount);
        Assert.Equal(0, application.UpcItemDb.CallCount);
    }

    [Fact]
    public async Task ExistingInventoryBarcodeReturnsExistingAndSkipsProviders()
    {
        await using var application = new BarcodeApiFactory();
        using var client = application.CreateClient();
        var save = await client.PutAsJsonAsync(
            "/api/household-data/inventory",
            new
            {
                data = new
                {
                    items = new[]
                    {
                        new
                        {
                            id = "local-milk",
                            name = "Milk",
                            category = "Fridge",
                            barcode = "012345678905"
                        }
                    },
                    shopping = Array.Empty<object>()
                },
                expectedRevision = 0
            });
        save.EnsureSuccessStatusCode();

        var response = await client.GetAsync(
            "/api/inventory/barcodes/0012345678905");
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal("existing", json.RootElement.GetProperty("status").GetString());
        Assert.Equal("local-milk", json.RootElement.GetProperty("existingItemId").GetString());
        Assert.Equal("Milk", json.RootElement.GetProperty("product").GetProperty("name").GetString());
        Assert.Equal(0, application.OpenFoodFacts.CallCount);
        Assert.Equal(0, application.UpcItemDb.CallCount);
    }

    [Fact]
    public async Task FoundResponseUsesInventoryFriendlyContract()
    {
        await using var application = new BarcodeApiFactory();
        using var client = application.CreateClient();

        var response = await client.GetAsync(
            "/api/inventory/barcodes/5053990183197");
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = json.RootElement;
        var product = root.GetProperty("product");

        Assert.Equal("found", root.GetProperty("status").GetString());
        Assert.Equal("5053990183197", root.GetProperty("barcode").GetString());
        Assert.Equal("Pringles Hot & Fiery", product.GetProperty("name").GetString());
        Assert.Equal("Snacks", product.GetProperty("suggestedCategory").GetString());
        Assert.Equal("/uploads/barcodes/pringles.jpg", product.GetProperty("photoUrl").GetString());
        Assert.Equal("Open Food Facts", product.GetProperty("provider").GetString());
        Assert.Equal(1, application.OpenFoodFacts.CallCount);
        Assert.Equal(0, application.UpcItemDb.CallCount);
    }

    private sealed class BarcodeApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-barcode-api-tests-{Guid.NewGuid():N}");

        public FakeOpenFoodFactsClient OpenFoodFacts { get; } = new();
        public FakeUpcItemDbClient UpcItemDb { get; } = new();

        public BarcodeApiFactory() => Directory.CreateDirectory(temporaryRoot);

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            var connectionString = $"Data Source={Path.Combine(temporaryRoot, "househub.db")}";
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:HouseHub", connectionString);
            builder.ConfigureAppConfiguration((_, configuration) =>
            {
                configuration.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:HouseHub"] = connectionString,
                    ["DataProtection:KeysPath"] = Path.Combine(temporaryRoot, "keys"),
                    ["ParentMode:Pin"] = "1357",
                    ["ParentMode:SessionMinutes"] = "5"
                });
            });
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IOpenFoodFactsClient>();
                services.RemoveAll<IUpcItemDbClient>();
                services.RemoveAll<IBarcodeProductImageCache>();
                services.AddSingleton<IOpenFoodFactsClient>(OpenFoodFacts);
                services.AddSingleton<IUpcItemDbClient>(UpcItemDb);
                services.AddSingleton<IBarcodeProductImageCache>(
                    new FakeImageCache());
            });
        }

        public override async ValueTask DisposeAsync()
        {
            await base.DisposeAsync();
            SqliteConnection.ClearAllPools();
            if (Directory.Exists(temporaryRoot))
            {
                Directory.Delete(temporaryRoot, recursive: true);
            }
        }
    }

    private sealed class FakeOpenFoodFactsClient : IOpenFoodFactsClient
    {
        public int CallCount { get; private set; }

        public Task<BarcodeProviderLookupResult> LookupAsync(
            string barcode,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(BarcodeProviderLookupResult.Found(
                new BarcodeProviderProduct(
                    barcode,
                    "Pringles Hot & Fiery",
                    "Pringles",
                    "160 g",
                    "Snacks",
                    new Uri("https://images.openfoodfacts.org/pringles.jpg"),
                    BarcodeProviders.OpenFoodFacts,
                    $"https://world.openfoodfacts.org/product/{barcode}",
                    "Open Food Facts contributors")));
        }
    }

    private sealed class FakeUpcItemDbClient : IUpcItemDbClient
    {
        public int CallCount { get; private set; }

        public Task<BarcodeProviderLookupResult> LookupAsync(
            string barcode,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(BarcodeProviderLookupResult.NotFound());
        }
    }

    private sealed class FakeImageCache : IBarcodeProductImageCache
    {
        public Task<BarcodeProductImageResult> CacheAsync(
            Uri imageUri,
            CancellationToken cancellationToken) =>
            Task.FromResult(new BarcodeProductImageResult(
                "/uploads/barcodes/pringles.jpg",
                null));
    }
}
