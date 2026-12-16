using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.InventoryBarcodes;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class BarcodeLookupServiceTests
{
    [Theory]
    [InlineData("12345670")]
    [InlineData("123456789012")]
    [InlineData("1234567890123")]
    [InlineData("12345678901234")]
    public void ValidatorAcceptsCommonNumericGtinLengths(string barcode) =>
        Assert.Equal(barcode, BarcodeValidator.Validate($" {barcode} "));

    [Theory]
    [InlineData("")]
    [InlineData("1234567")]
    [InlineData("123456789")]
    [InlineData("12345678901A")]
    [InlineData("123456789012345")]
    public void ValidatorRejectsUnsupportedBarcodes(string barcode) =>
        Assert.Throws<BarcodeLookupValidationException>(() =>
            BarcodeValidator.Validate(barcode));

    [Fact]
    public void EquivalentUpcAndEanFormsCanonicalizeForDuplicateDetection()
    {
        Assert.True(BarcodeValidator.AreEquivalent("012345678905", "0012345678905"));
        Assert.True(BarcodeValidator.AreEquivalent("12345670", "00000012345670"));
        Assert.False(BarcodeValidator.AreEquivalent("012345678905", "112345678905"));
    }

    [Fact]
    public async Task ExistingHouseholdItemWinsWithoutAnyExternalCall()
    {
        await using var fixture = await BarcodeServiceFixture.CreateAsync();
        fixture.DbContext.HouseholdDataDocuments.Add(new HouseholdDataDocument
        {
            Key = "inventory",
            JsonPayload =
                """
                {
                  "items":[{
                    "id":"milk",
                    "name":"Milk",
                    "category":"Fridge",
                    "barcode":"012345678905",
                    "brand":42,
                    "photoUrl":"/uploads/our-groceries/milk.jpg"
                  }],
                  "shopping":[]
                }
                """,
            Revision = 1,
            UpdatedAtUtc = DateTimeOffset.UtcNow
        });
        await fixture.DbContext.SaveChangesAsync();

        var result = await fixture.Service.LookupAsync(
            "0012345678905",
            CancellationToken.None);

        Assert.Equal(BarcodeLookupStatuses.Existing, result.Status);
        Assert.Equal("milk", result.ExistingItemId);
        Assert.Equal("Milk", result.Product?.Name);
        Assert.Equal("/uploads/our-groceries/milk.jpg", result.Product?.PhotoUrl);
        Assert.Equal("0012345678905", result.Barcode);
        Assert.Equal(0, fixture.OpenFoodFacts.CallCount);
        Assert.Equal(0, fixture.UpcItemDb.CallCount);
        Assert.Equal(0, fixture.ImageCache.CallCount);
    }

    [Fact]
    public async Task Preview_DoesNotSendUnknownBarcodesToProviders()
    {
        await using var fixture = await BarcodeServiceFixture.CreateAsync(allowExternal: false);
        var result = await fixture.Service.LookupAsync("5053990183197", CancellationToken.None);

        Assert.Equal(BarcodeLookupStatuses.NotFound, result.Status);
        Assert.Empty(result.Providers);
        Assert.Single(result.Warnings);
        Assert.Equal(0, fixture.OpenFoodFacts.CallCount);
        Assert.Equal(0, fixture.UpcItemDb.CallCount);
        Assert.Equal(0, fixture.ImageCache.CallCount);
    }

    [Fact]
    public async Task UpcItemDbIsUsedOnlyAfterOpenFoodFactsMisses()
    {
        var openFoodFacts = new FakeOpenFoodFactsClient(
            BarcodeProviderLookupResult.NotFound());
        var upcItemDb = new FakeUpcItemDbClient(
            BarcodeProviderLookupResult.Found(new BarcodeProviderProduct(
                "5053990183197",
                "Pringles Hot Paprika",
                "Pringles",
                "160 g",
                "Snacks",
                new Uri("https://m.media-amazon.com/product.jpg"),
                BarcodeProviders.UpcItemDb,
                "https://www.upcitemdb.com/upc/5053990183197",
                "UPCitemdb product catalogue")));
        var imageCache = new FakeImageCache(
            new BarcodeProductImageResult(
                "/uploads/barcodes/product.jpg",
                null));
        await using var fixture = await BarcodeServiceFixture.CreateAsync(
            openFoodFacts,
            upcItemDb,
            imageCache);

        var result = await fixture.Service.LookupAsync(
            "5053990183197",
            CancellationToken.None);

        Assert.Equal(BarcodeLookupStatuses.Found, result.Status);
        Assert.Equal(BarcodeProviders.UpcItemDb, result.Product?.Provider);
        Assert.Equal("/uploads/barcodes/product.jpg", result.Product?.PhotoUrl);
        Assert.Equal(1, openFoodFacts.CallCount);
        Assert.Equal(1, upcItemDb.CallCount);
        Assert.Equal(1, imageCache.CallCount);
        Assert.Collection(
            result.Providers,
            provider =>
            {
                Assert.Equal(BarcodeProviders.OpenFoodFacts, provider.Provider);
                Assert.True(provider.Available);
            },
            provider =>
            {
                Assert.Equal(BarcodeProviders.UpcItemDb, provider.Provider);
                Assert.True(provider.Available);
            });
    }

    [Fact]
    public async Task ExternalOutagesBecomeCachedNotFoundResponseWithWarnings()
    {
        var openFoodFacts = new FakeOpenFoodFactsClient(
            BarcodeProviderLookupResult.Unavailable("Open Food Facts is unavailable."));
        var upcItemDb = new FakeUpcItemDbClient(
            BarcodeProviderLookupResult.Unavailable("UPCitemdb is rate limited."));
        await using var fixture = await BarcodeServiceFixture.CreateAsync(
            openFoodFacts,
            upcItemDb);

        var first = await fixture.Service.LookupAsync(
            "5053990183197",
            CancellationToken.None);
        var second = await fixture.Service.LookupAsync(
            "5053990183197",
            CancellationToken.None);

        Assert.Equal(BarcodeLookupStatuses.NotFound, first.Status);
        Assert.Null(first.Product);
        // Open Food Facts, UPCitemdb, and Barcode Lookup reporting that it has no API key.
        Assert.Equal(3, first.Warnings.Count);
        Assert.All(first.Providers, provider => Assert.False(provider.Available));
        Assert.Equal(first, second);
        Assert.Equal(1, openFoodFacts.CallCount);
        Assert.Equal(1, upcItemDb.CallCount);
    }

    [Fact]
    public async Task ImageSafetyFailureKeepsProductAndReturnsWarning()
    {
        var openFoodFacts = new FakeOpenFoodFactsClient(
            BarcodeProviderLookupResult.Found(new BarcodeProviderProduct(
                "5053990183197",
                "Pringles",
                null,
                null,
                "Snacks",
                new Uri("https://untrusted.example/product.jpg"),
                BarcodeProviders.OpenFoodFacts,
                "https://world.openfoodfacts.org/product/5053990183197",
                "Open Food Facts")));
        var imageCache = new FakeImageCache(
            new BarcodeProductImageResult(
                null,
                "The provider's product image host is not trusted."));
        await using var fixture = await BarcodeServiceFixture.CreateAsync(
            openFoodFacts,
            imageCache: imageCache);

        var result = await fixture.Service.LookupAsync(
            "5053990183197",
            CancellationToken.None);

        Assert.Equal(BarcodeLookupStatuses.Found, result.Status);
        Assert.Equal("Pringles", result.Product?.Name);
        Assert.Null(result.Product?.PhotoUrl);
        Assert.Single(result.Warnings);
        Assert.Equal(0, fixture.UpcItemDb.CallCount);
    }

    private sealed class BarcodeServiceFixture : IAsyncDisposable
    {
        private readonly SqliteConnection connection;
        private readonly MemoryCache memoryCache;

        private BarcodeServiceFixture(
            SqliteConnection connection,
            HouseHubDbContext dbContext,
            MemoryCache memoryCache,
            FakeOpenFoodFactsClient openFoodFacts,
            FakeUpcItemDbClient upcItemDb,
            FakeImageCache imageCache,
            bool allowExternal)
        {
            this.connection = connection;
            this.memoryCache = memoryCache;
            DbContext = dbContext;
            OpenFoodFacts = openFoodFacts;
            UpcItemDb = upcItemDb;
            ImageCache = imageCache;
            Service = new BarcodeLookupService(
                dbContext,
                openFoodFacts,
                upcItemDb,
                new FakeBarcodeLookupClient(),
                // No API key, so the service skips the Barcode Lookup provider entirely.
                Microsoft.Extensions.Options.Options.Create(new BarcodeLookupOptions { AllowExternal = allowExternal }),
                imageCache,
                memoryCache);
        }

        public HouseHubDbContext DbContext { get; }
        public FakeOpenFoodFactsClient OpenFoodFacts { get; }
        public FakeUpcItemDbClient UpcItemDb { get; }
        public FakeImageCache ImageCache { get; }
        public BarcodeLookupService Service { get; }

        public static async Task<BarcodeServiceFixture> CreateAsync(
            FakeOpenFoodFactsClient? openFoodFacts = null,
            FakeUpcItemDbClient? upcItemDb = null,
            FakeImageCache? imageCache = null,
            bool allowExternal = true)
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var options = new DbContextOptionsBuilder<HouseHubDbContext>()
                .UseSqlite(connection)
                .Options;
            var dbContext = new HouseHubDbContext(options);
            await dbContext.Database.EnsureCreatedAsync();
            return new BarcodeServiceFixture(
                connection,
                dbContext,
                new MemoryCache(new MemoryCacheOptions()),
                openFoodFacts ?? new FakeOpenFoodFactsClient(
                    BarcodeProviderLookupResult.NotFound()),
                upcItemDb ?? new FakeUpcItemDbClient(
                    BarcodeProviderLookupResult.NotFound()),
                imageCache ?? new FakeImageCache(
                    new BarcodeProductImageResult(null, null)),
                allowExternal);
        }

        public async ValueTask DisposeAsync()
        {
            await DbContext.DisposeAsync();
            memoryCache.Dispose();
            await connection.DisposeAsync();
        }
    }

    private sealed class FakeOpenFoodFactsClient(
        BarcodeProviderLookupResult result) : IOpenFoodFactsClient
    {
        public int CallCount { get; private set; }

        public Task<BarcodeProviderLookupResult> LookupAsync(
            string barcode,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(result);
        }
    }

    private sealed class FakeUpcItemDbClient(
        BarcodeProviderLookupResult result) : IUpcItemDbClient
    {
        public int CallCount { get; private set; }

        public Task<BarcodeProviderLookupResult> LookupAsync(
            string barcode,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(result);
        }
    }

    private sealed class FakeBarcodeLookupClient : IBarcodeLookupClient
    {
        public Task<BarcodeProviderLookupResult> LookupAsync(
            string barcode,
            CancellationToken cancellationToken) =>
            Task.FromResult(BarcodeProviderLookupResult.NotFound());
    }

    private sealed class FakeImageCache(
        BarcodeProductImageResult result) : IBarcodeProductImageCache
    {
        public int CallCount { get; private set; }

        public Task<BarcodeProductImageResult> CacheAsync(
            Uri imageUri,
            CancellationToken cancellationToken)
        {
            CallCount++;
            return Task.FromResult(result);
        }
    }
}
