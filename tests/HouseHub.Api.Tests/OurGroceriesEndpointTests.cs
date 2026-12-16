using System.Net;
using System.Net.Http.Json;
using HouseHub.Api.Features.OurGroceries;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class OurGroceriesEndpointTests
{
    [Fact]
    public async Task ConnectionTestVerifiesEveryConfiguredPurposeAndLeavesOtherListsDiscoverable()
    {
        await using var application = new OurGroceriesApiFactory();
        using var client = application.CreateClient();

        var status = await client.GetFromJsonAsync<OurGroceriesStatus>(
            "/api/integrations/our-groceries/status");

        Assert.NotNull(status);
        Assert.Equal("ReadyToTest", status.State);
        Assert.Collection(
            status.ConfiguredLists,
            list => Assert.Equal(new OurGroceriesConfiguredList("Supermarket", "Supermarket"), list),
            list => Assert.Equal(new OurGroceriesConfiguredList("Pharmacy", "Pharmacy"), list),
            list => Assert.Equal(new OurGroceriesConfiguredList("Hardware", "Homemate"), list));

        var unlockResponse = await client.PostAsJsonAsync(
            "/api/parent-mode/unlock",
            new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var session = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);

        var testResponse = await client.PostAsync(
            "/api/integrations/our-groceries/test",
            content: null);
        testResponse.EnsureSuccessStatusCode();
        var result = await testResponse.Content.ReadFromJsonAsync<OurGroceriesConnectionTest>();

        Assert.NotNull(result);
        Assert.Equal("Connected", result.State);
        Assert.Equal(4, result.ListCount);
        Assert.Equal(3, result.ListMatches.Count);
        Assert.All(result.ListMatches, match => Assert.NotNull(match.List));
        Assert.DoesNotContain(result.ListMatches, match => match.List?.Name == "Christmas");
    }

    [Fact]
    public async Task CategoriesAreAvailableAndPhotoImportRequiresParentModeThenUsesTheCache()
    {
        await using var application = new OurGroceriesApiFactory();
        using var client = application.CreateClient();

        var categories = await client.GetFromJsonAsync<IReadOnlyList<OurGroceriesCategory>>(
            "/api/integrations/our-groceries/categories");

        Assert.Equal(
            [
                new OurGroceriesCategory("ambient", "Ambient"),
                new OurGroceriesCategory("dairy", "Dairy"),
                new OurGroceriesCategory("frozen", "Frozen Food"),
                new OurGroceriesCategory("household", "Household")
            ],
            categories);

        var unauthorized = await client.PostAsync(
            "/api/integrations/our-groceries/photos/photo-1/import",
            content: null);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
        Assert.Equal(0, application.FakeClient.PhotoDownloadCount);

        var unlockResponse = await client.PostAsJsonAsync(
            "/api/parent-mode/unlock",
            new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var session = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);

        var firstResponse = await client.PostAsync(
            "/api/integrations/our-groceries/photos/photo-1/import",
            content: null);
        firstResponse.EnsureSuccessStatusCode();
        var first = await firstResponse.Content.ReadFromJsonAsync<OurGroceriesPhotoImportResult>();

        var secondResponse = await client.PostAsync(
            "/api/integrations/our-groceries/photos/photo-1/import",
            content: null);
        secondResponse.EnsureSuccessStatusCode();
        var second = await secondResponse.Content.ReadFromJsonAsync<OurGroceriesPhotoImportResult>();

        Assert.NotNull(first);
        Assert.Equal(first, second);
        Assert.StartsWith("/uploads/our-groceries/", first.PhotoUrl, StringComparison.Ordinal);
        Assert.EndsWith(".jpg", first.PhotoUrl, StringComparison.Ordinal);
        Assert.True(File.Exists(application.GetUploadPath(first.PhotoUrl)));
        Assert.Equal(1, application.FakeClient.PhotoDownloadCount);

        var invalidId = await client.PostAsync(
            "/api/integrations/our-groceries/photos/bad.photo/import",
            content: null);
        Assert.Equal(HttpStatusCode.BadRequest, invalidId.StatusCode);
        Assert.Equal(1, application.FakeClient.PhotoDownloadCount);

        var invalidContent = await client.PostAsync(
            "/api/integrations/our-groceries/photos/invalid-content/import",
            content: null);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, invalidContent.StatusCode);
        Assert.Equal(2, application.FakeClient.PhotoDownloadCount);
        Assert.Single(Directory.GetFiles(application.GetPhotoUploadDirectory()));
    }

    private sealed record ParentSessionResponse(string Token, DateTimeOffset ExpiresAt);

    private sealed class OurGroceriesApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-our-groceries-api-tests-{Guid.NewGuid():N}");

        public FakeOurGroceriesClient FakeClient { get; } = new();

        public OurGroceriesApiFactory() => Directory.CreateDirectory(temporaryRoot);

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
                    ["ParentMode:SessionMinutes"] = "5",
                    ["OurGroceries:Enabled"] = "true",
                    ["OurGroceries:Email"] = "family@example.test",
                    ["OurGroceries:Password"] = "private-password",
                    ["OurGroceries:Lists:Supermarket"] = "Supermarket",
                    ["OurGroceries:Lists:Pharmacy"] = "Pharmacy",
                    ["OurGroceries:Lists:Hardware"] = "Homemate"
                });
            });
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IOurGroceriesClient>();
                services.AddSingleton<IOurGroceriesClient>(FakeClient);
            });
        }

        public string GetUploadPath(string photoUrl) => Path.Combine(
            temporaryRoot,
            photoUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));

        public string GetPhotoUploadDirectory() =>
            Path.Combine(temporaryRoot, "uploads", "our-groceries");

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

    private sealed class FakeOurGroceriesClient : IOurGroceriesClient
    {
        private static readonly IReadOnlyList<OurGroceriesListSummary> Lists =
        [
            new("supermarket", "Supermarket", 4, "v1"),
            new("pharmacy", "Pharmacy", 2, "v2"),
            new("homemate", "Homemate", 1, "v3"),
            new("christmas", "Christmas", 0, "v4")
        ];

        private static readonly IReadOnlyList<OurGroceriesCategory> Categories =
        [
            new("ambient", "Ambient"),
            new("dairy", "Dairy"),
            new("frozen", "Frozen Food"),
            new("household", "Household")
        ];

        public int PhotoDownloadCount { get; private set; }

        public Task<IReadOnlyList<OurGroceriesListSummary>> GetListsAsync(
            CancellationToken cancellationToken) => Task.FromResult(Lists);

        public Task<OurGroceriesListDetail> GetListAsync(
            string listId,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<IReadOnlyList<OurGroceriesCategory>> GetCategoriesAsync(
            CancellationToken cancellationToken) => Task.FromResult(Categories);

        public Task<OurGroceriesPhoto> GetPhotoAsync(
            string photoId,
            CancellationToken cancellationToken)
        {
            PhotoDownloadCount++;
            return Task.FromResult(new OurGroceriesPhoto(
                photoId == "invalid-content"
                    ? [0x4e, 0x6f, 0x74, 0x20, 0x4a, 0x50, 0x45, 0x47]
                    : [0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02],
                "image/jpeg"));
        }

        public Task<string> AddItemAsync(
            string listId,
            string value,
            int quantity,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task SetItemCrossedOffAsync(
            string listId,
            string itemId,
            bool crossedOff,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task DeleteItemAsync(
            string listId,
            string itemId,
            CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
