using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.Search;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class SharedHouseholdSearchProviderTests
{
    [Fact]
    public async Task Search_EmptyDatabaseDoesNotSurfaceFrontendDemoFallbacks()
    {
        await using var fixture = await SearchFixture.CreateAsync();

        var results = await fixture.Provider.SearchAsync("bolognese", CancellationToken.None);

        Assert.Empty(results);
    }

    [Fact]
    public async Task Search_ReturnsSavedInventoryShoppingAndPetCareWithUsefulContext()
    {
        await using var fixture = await SearchFixture.CreateAsync();
        fixture.AddDocument(
            "inventory",
            """
            {
              "items": [
                { "id": "milk", "name": "Chocolate milk", "brand": "Benna", "packageSize": "1 litre", "barcode": "5350123456789", "category": "Dairy", "quantity": 2, "unit": "bottles", "note": "Jamie's favourite" },
                { "id": 123, "name": false }
              ],
              "shopping": [
                { "id": "oat-milk", "name": "Oat milk", "quantity": 1, "checked": false }
              ]
            }
            """);
        fixture.AddDocument(
            "pets",
            """
            {
              "pets": [
                { "id": "luna", "name": "Luna", "species": "Dog", "breed": "Maltese" }
              ],
              "records": [
                { "id": "annual", "petId": "luna", "kind": "appointment", "title": "Annual vet check", "date": "2026-09-02", "provider": "Family Vet" }
              ],
              "reminders": [
                { "id": "sandfly", "petId": "luna", "title": "Sandfly injection", "intervalMonths": 3, "nextDueDate": "2026-10-01" }
              ]
            }
            """);
        await fixture.SaveAsync();

        var milk = await fixture.Provider.SearchAsync("milk", CancellationToken.None);
        var brand = await fixture.Provider.SearchAsync("Benna", CancellationToken.None);
        var packSize = await fixture.Provider.SearchAsync("litre", CancellationToken.None);
        var barcode = await fixture.Provider.SearchAsync("5350123456789", CancellationToken.None);
        var sandfly = await fixture.Provider.SearchAsync("sandfly", CancellationToken.None);
        var vet = await fixture.Provider.SearchAsync("Family Vet", CancellationToken.None);

        Assert.Collection(
            milk,
            first =>
            {
                Assert.Equal("Chocolate milk", first.Title);
                Assert.Equal("Dairy · 2 bottles in stock", first.Subtitle);
                Assert.Equal("/inventory", first.Destination);
            },
            second =>
            {
                Assert.Equal("Oat milk", second.Title);
                Assert.Equal("Shopping list · 1 needed", second.Subtitle);
                Assert.Equal("/inventory?view=shopping", second.Destination);
            });
        Assert.Equal("Chocolate milk", Assert.Single(brand).Title);
        Assert.Equal("Chocolate milk", Assert.Single(packSize).Title);
        Assert.Equal("Chocolate milk", Assert.Single(barcode).Title);
        var treatment = Assert.Single(sandfly);
        Assert.Equal("Sandfly injection", treatment.Title);
        Assert.Contains("Luna", treatment.Subtitle);
        Assert.Contains("Every 3 months", treatment.Subtitle);
        Assert.Equal("/pet", treatment.Destination);
        Assert.Equal("Annual vet check", Assert.Single(vet).Title);
    }

    [Fact]
    public async Task Search_IgnoresMalformedDocumentsAndSchemaFragments()
    {
        await using var fixture = await SearchFixture.CreateAsync();
        fixture.AddDocument("notes", "{ definitely-not-json");
        fixture.AddDocument("recipes", """{"not": "an array"}""");
        fixture.AddDocument(
            "upkeep",
            """
            [
              null,
              "not an object",
              { "id": "filter", "name": "Replace water filter", "area": "Kitchen", "intervalDays": "wrong type", "notes": 42 }
            ]
            """);
        await fixture.SaveAsync();

        var results = await fixture.Provider.SearchAsync("filter", CancellationToken.None);

        var result = Assert.Single(results);
        Assert.Equal("Replace water filter", result.Title);
        Assert.Equal("Kitchen", result.Subtitle);
    }

    [Fact]
    public async Task Search_RequiresTwoCharactersAndLimitsSharedResults()
    {
        await using var fixture = await SearchFixture.CreateAsync();
        var notes = string.Join(
            ',',
            Enumerable.Range(1, 20).Select(index =>
                $$"""{"id":"note-{{index}}","text":"School reminder number {{index}}","author":"Yanica","pinned":false}"""));
        fixture.AddDocument("notes", $"[{notes}]");
        await fixture.SaveAsync();

        var tooShort = await fixture.Provider.SearchAsync("s", CancellationToken.None);
        var results = await fixture.Provider.SearchAsync("school", CancellationToken.None);

        Assert.Empty(tooShort);
        Assert.Equal(12, results.Count);
        Assert.All(results, result => Assert.Equal("/notes", result.Destination));
    }

    private sealed class SearchFixture : IAsyncDisposable
    {
        private readonly SqliteConnection connection;

        private SearchFixture(SqliteConnection connection, HouseHubDbContext dbContext)
        {
            this.connection = connection;
            DbContext = dbContext;
            Provider = new SharedHouseholdSearchProvider(dbContext);
        }

        public HouseHubDbContext DbContext { get; }
        public SharedHouseholdSearchProvider Provider { get; }

        public static async Task<SearchFixture> CreateAsync()
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var options = new DbContextOptionsBuilder<HouseHubDbContext>()
                .UseSqlite(connection)
                .Options;
            var dbContext = new HouseHubDbContext(options);
            await dbContext.Database.EnsureCreatedAsync();
            return new SearchFixture(connection, dbContext);
        }

        public void AddDocument(string key, string json)
        {
            DbContext.HouseholdDataDocuments.Add(new HouseholdDataDocument
            {
                Key = key,
                JsonPayload = json,
                Revision = 1,
                UpdatedAtUtc = DateTimeOffset.UtcNow
            });
        }

        public Task SaveAsync() => DbContext.SaveChangesAsync();

        public async ValueTask DisposeAsync()
        {
            await DbContext.DisposeAsync();
            await connection.DisposeAsync();
        }
    }
}
