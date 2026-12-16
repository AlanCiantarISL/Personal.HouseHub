using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HouseHub.Api.Features.HouseholdData;
using HouseHub.Api.Features.HouseholdSync;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class HouseholdDataEndpointTests
{
    [Fact]
    public async Task Document_IsSharedAcrossClientsAndUsesRevisionChecks()
    {
        await using var application = new HouseholdDataApiFactory();
        using var firstClient = application.CreateClient();
        using var secondClient = application.CreateClient();

        var missing = await firstClient.GetAsync("/api/household-data/inventory");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        var createdResponse = await firstClient.PutAsJsonAsync(
            "/api/household-data/inventory",
            new
            {
                data = new
                {
                    items = new[] { new { id = "milk", name = "Milk", quantity = 1 } },
                    shopping = Array.Empty<object>()
                },
                expectedRevision = 0
            });
        createdResponse.EnsureSuccessStatusCode();
        var created = await createdResponse.Content.ReadFromJsonAsync<HouseholdDataDocumentDto>();

        Assert.NotNull(created);
        Assert.Equal("inventory", created.Key);
        Assert.Equal(1, created.Revision);
        Assert.Equal("Milk", created.Data.GetProperty("items")[0].GetProperty("name").GetString());

        var shared = await secondClient.GetFromJsonAsync<HouseholdDataDocumentDto>(
            "/api/household-data/inventory");
        Assert.NotNull(shared);
        Assert.Equal(created.Revision, shared.Revision);
        Assert.Equal(created.UpdatedAt, shared.UpdatedAt);

        var updatedResponse = await secondClient.PutAsJsonAsync(
            "/api/household-data/inventory",
            new
            {
                data = new
                {
                    items = new[] { new { id = "milk", name = "Milk", quantity = 2 } },
                    shopping = Array.Empty<object>()
                },
                expectedRevision = shared.Revision
            });
        updatedResponse.EnsureSuccessStatusCode();
        var updated = await updatedResponse.Content.ReadFromJsonAsync<HouseholdDataDocumentDto>();
        Assert.NotNull(updated);
        Assert.Equal(2, updated.Revision);
        Assert.Equal(2, updated.Data.GetProperty("items")[0].GetProperty("quantity").GetInt32());

        var staleResponse = await firstClient.PutAsJsonAsync(
            "/api/household-data/inventory",
            new
            {
                data = new { items = Array.Empty<object>(), shopping = Array.Empty<object>() },
                expectedRevision = 1
            });
        Assert.Equal(HttpStatusCode.Conflict, staleResponse.StatusCode);
        using var staleProblem = JsonDocument.Parse(await staleResponse.Content.ReadAsStringAsync());
        Assert.Equal(2, staleProblem.RootElement.GetProperty("currentRevision").GetInt64());
    }

    [Fact]
    public async Task Cursor_ChangesAfterCommitButNotAStaleOrDuplicatedFirstWrite()
    {
        await using var application = new HouseholdDataApiFactory();
        using var phone = application.CreateClient();
        using var tablet = application.CreateClient();
        const string cursor = "/api/household-sync";
        const string key = "/api/household-data/lists";
        var before = await phone.GetFromJsonAsync<HouseholdCursor>(cursor);
        Assert.Empty(before!.Changes);
        using var created = await tablet.PutAsJsonAsync(key,
            new { data = new { text = "Private list contents" }, expectedRevision = (long?)null });
        created.EnsureSuccessStatusCode();
        foreach (var stale in new long?[] { null, 0, 7 })
        {
            using var conflict = await phone.PutAsJsonAsync(key,
                new { data = Array.Empty<string>(), expectedRevision = stale });
            Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        }
        var changes = await phone.GetAsync(cursor);
        Assert.True(changes.Headers.CacheControl?.NoStore);
        var json = await changes.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Private list contents", json);
        var after = await changes.Content.ReadFromJsonAsync<HouseholdCursor>();
        Assert.Equal(before.Epoch, after!.Epoch);
        Assert.Equal("lists", Assert.Single(after.Changes).Key);
        Assert.Equal(1, after.Changes["lists"]);
        Assert.Contains("Private list contents", await phone.GetStringAsync(key));
    }

    [Fact]
    public async Task Shops_IsAStoredHouseholdDocument()
    {
        await using var application = new HouseholdDataApiFactory();
        using var client = application.CreateClient();

        var savedResponse = await client.PutAsJsonAsync(
            "/api/household-data/shops",
            new
            {
                data = new
                {
                    groups = new[]
                    {
                        new
                        {
                            id = "supermarket",
                            name = "Supermarket",
                            destinations = new[]
                            {
                                new
                                {
                                    id = "pama",
                                    name = "PAMA",
                                    aisles = new[] { new { id = "pama-a40", number = 40, order = 0 } }
                                }
                            }
                        }
                    }
                },
                expectedRevision = 0
            });
        savedResponse.EnsureSuccessStatusCode();

        var saved = await client.GetFromJsonAsync<HouseholdDataDocumentDto>("/api/household-data/shops");
        Assert.NotNull(saved);
        Assert.Equal(
            40,
            saved.Data.GetProperty("groups")[0]
                .GetProperty("destinations")[0]
                .GetProperty("aisles")[0]
                .GetProperty("number")
                .GetInt32());
    }

    [Fact]
    public async Task Endpoint_RejectsUnknownKeysScalarDataAndOversizedDocuments()
    {
        await using var application = new HouseholdDataApiFactory();
        using var client = application.CreateClient();

        var unknown = await client.GetAsync("/api/household-data/not-a-household-feature");
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);

        var scalar = await client.PutAsJsonAsync(
            "/api/household-data/notes",
            new { data = "not a document", expectedRevision = 0 });
        Assert.Equal(HttpStatusCode.BadRequest, scalar.StatusCode);

        var oversized = await client.PutAsJsonAsync(
            "/api/household-data/notes",
            new
            {
                data = new { text = new string('x', checked((int)HouseholdDataService.MaximumPayloadBytes + 1)) },
                expectedRevision = 0
            });
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, oversized.StatusCode);
    }

    private sealed class HouseholdDataApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-household-data-api-tests-{Guid.NewGuid():N}");

        public HouseholdDataApiFactory() => Directory.CreateDirectory(temporaryRoot);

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
}
