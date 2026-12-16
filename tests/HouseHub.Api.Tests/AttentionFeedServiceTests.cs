using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.Dashboard;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Xunit;
using MedicineEntity = HouseHub.Api.Data.Entities.Medicine;

namespace HouseHub.Api.Tests;

public sealed class AttentionFeedServiceTests
{
    [Fact]
    public async Task FeedSummarisesRealMedicineAndHouseholdRecords()
    {
        await using var fixture = await AttentionFixture.createAsync();
        fixture.DbContext.Medicines.Add(new MedicineEntity
        {
            Id = Guid.NewGuid(),
            Name = "Calpol",
            Status = MedicineStatus.Low,
            ManufacturerExpiryDate = new DateOnly(2026, 8, 2),
            CreatedAtUtc = fixture.Clock.GetUtcNow(),
            UpdatedAtUtc = fixture.Clock.GetUtcNow()
        });
        fixture.DbContext.HouseholdDataDocuments.AddRange(
            createDocument("upkeep", """
                [
                  {
                    "id": "filter",
                    "name": "Change water filter",
                    "area": "Kitchen",
                    "lastCompleted": "2026-07-01",
                    "intervalDays": 24
                  }
                ]
                """),
            createDocument("pets", """
                {
                  "pets": [{ "id": "bailey", "name": "Bailey" }],
                  "records": [],
                  "reminders": [
                    {
                      "id": "sandfly",
                      "petId": "bailey",
                      "title": "Sand-fly vaccine",
                      "intervalMonths": null,
                      "nextDueDate": null,
                      "notes": ""
                    }
                  ]
                }
                """),
            createDocument("kids", """
                {
                  "version": 1,
                  "kids": [
                    {
                      "id": "jamie",
                      "missions": [{ "id": "teeth", "status": "pending" }]
                    }
                  ]
                }
                """));
        await fixture.DbContext.SaveChangesAsync();

        var items = await fixture.Service.GetTodayAsync(CancellationToken.None);

        Assert.Contains(items, item =>
            item.Kind == "medicine"
            && item.Title.Contains("running low", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(items, item =>
            item.Kind == "medicine"
            && item.Title.Contains("expiry", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(items, item =>
            item.Kind == "upkeep"
            && item.Title.Contains("due today", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(items, item =>
            item.Kind == "pet"
            && item.Title.Contains("schedule", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(items, item =>
            item.Kind == "kids"
            && item.Title.Contains("waiting", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(items, item => item.Id.StartsWith("demo-", StringComparison.Ordinal));
    }

    [Fact]
    public async Task EmptyLiveHouseholdDoesNotInventAttention()
    {
        await using var fixture = await AttentionFixture.createAsync();

        var items = await fixture.Service.GetTodayAsync(CancellationToken.None);

        Assert.Empty(items);
    }

    private static HouseholdDataDocument createDocument(string key, string json) => new()
    {
        Key = key,
        JsonPayload = json,
        Revision = 1,
        UpdatedAtUtc = new DateTimeOffset(2026, 7, 25, 8, 0, 0, TimeSpan.Zero)
    };

    private sealed class AttentionFixture(
        SqliteConnection connection,
        HouseHubDbContext dbContext,
        FixedTimeProvider clock) : IAsyncDisposable
    {
        public HouseHubDbContext DbContext { get; } = dbContext;
        public FixedTimeProvider Clock { get; } = clock;
        public AttentionFeedService Service { get; } = new(
            dbContext,
            clock);

        public static async Task<AttentionFixture> createAsync()
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var options = new DbContextOptionsBuilder<HouseHubDbContext>()
                .UseSqlite(connection)
                .Options;
            var dbContext = new HouseHubDbContext(options);
            await dbContext.Database.EnsureCreatedAsync();
            return new AttentionFixture(
                connection,
                dbContext,
                new FixedTimeProvider(new DateTimeOffset(2026, 7, 25, 8, 0, 0, TimeSpan.Zero)));
        }

        public async ValueTask DisposeAsync()
        {
            await DbContext.DisposeAsync();
            await connection.DisposeAsync();
        }
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
