using System.Net;
using System.Net.Http.Json;
using HouseHub.Api.Features.HouseholdData;
using HouseHub.Api.Features.ParentMode;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class HouseholdDataMigrationTests
{
    [Fact]
    public async Task Migration_AddsDocumentTableWithoutChangingExistingMedicines()
    {
        var databasePath = Path.Combine(
            Path.GetTempPath(),
            $"househub-household-data-migration-{Guid.NewGuid():N}.db");
        var options = new DbContextOptionsBuilder<HouseHubDbContext>()
            .UseSqlite($"Data Source={databasePath}")
            .Options;
        var medicineId = Guid.NewGuid();

        try
        {
            await using (var before = new HouseHubDbContext(options))
            {
                var migrator = before.GetService<IMigrator>();
                await migrator.MigrateAsync("20260722191103_AddMedicinePrescriptionDocument");
                // Seed the historical schema directly: the current entity also
                // contains columns that did not exist before this migration.
                await before.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO Medicines
                        (Id, Name, Status, PhotoUrl, PrescriptionDocumentUrl, CreatedAtUtc, UpdatedAtUtc)
                    VALUES ({medicineId}, {"Existing family medicine"}, {MedicineStatus.InStock.ToString()},
                        {"/uploads/medicines/existing.jpg"}, {"/uploads/medicines/existing-prescription.pdf"},
                        {new DateTimeOffset(2026, 7, 22, 12, 0, 0, TimeSpan.Zero)},
                        {new DateTimeOffset(2026, 7, 22, 12, 0, 0, TimeSpan.Zero)})
                    """);
            }

            await using (var migrate = new HouseHubDbContext(options))
            {
                await migrate.Database.MigrateAsync();
            }

            await using (var after = new HouseHubDbContext(options))
            {
                var medicine = await after.Medicines.AsNoTracking().SingleAsync(item => item.Id == medicineId);
                Assert.Equal("Existing family medicine", medicine.Name);
                Assert.Equal(MedicineStatus.InStock, medicine.Status);
                Assert.Equal("/uploads/medicines/existing.jpg", medicine.PhotoUrl);
                Assert.Equal("/uploads/medicines/existing-prescription.pdf", medicine.PrescriptionDocumentUrl);
                Assert.Empty(await after.HouseholdDataDocuments.AsNoTracking().ToListAsync());
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            File.Delete(databasePath);
        }
    }

    [Fact]
    public async Task StartingWithAnOlderHousehold_PreservesListsImagesAndKeysOnRestart()
    {
        var root = Directory.CreateTempSubdirectory("househub-upgrade-test-");
        var db = $"Data Source={Path.Combine(root.FullName, "househub.db")};Pooling=False";
        var options = new DbContextOptionsBuilder<HouseHubDbContext>().UseSqlite(db).Options;
        var keys = root.CreateSubdirectory("keys");
        var photos = root.CreateSubdirectory("uploads/medicines");
        byte[] image = [0xff, 0xd8, 0xff, 0xd9];
        byte[] prescription = "%PDF-1.4\n%%EOF"u8.ToArray();
        const string inventory = """{"items":[{"id":"test","name":"Example","quantity":2,"pamaAisle":7}],"shopping":[]}""";
        try
        {
            await File.WriteAllBytesAsync(Path.Combine(photos.FullName, "prior.jpg"), image);
            await File.WriteAllBytesAsync(Path.Combine(photos.FullName, "prior.pdf"), prescription);
            var prior = DataProtectionProvider.Create(keys, options => options.SetApplicationName("HouseHub"));
            var marker = prior.CreateProtector("upgrade-fixture").Protect("synthetic-value");
            await using (var seed = new HouseHubDbContext(options))
            {
                await seed.GetService<IMigrator>().MigrateAsync("20260802170000_AddMedicineHidden");
                seed.Medicines.Add(new Medicine
                {
                    Id = Guid.NewGuid(), Name = "Synthetic label", Status = MedicineStatus.Low,
                    PhotoUrl = "/uploads/medicines/prior.jpg",
                    PrescriptionDocumentUrl = "/uploads/medicines/prior.pdf",
                    CreatedAtUtc = DateTimeOffset.UtcNow, UpdatedAtUtc = DateTimeOffset.UtcNow
                });
                seed.HouseholdDataDocuments.Add(new HouseholdDataDocument
                {
                    Key = "inventory", Revision = 14, JsonPayload = inventory, UpdatedAtUtc = DateTimeOffset.UtcNow
                });
                await seed.SaveChangesAsync();
            }

            // Start the actual entry point twice, just like upgrade then restart.
            for (var start = 0; start < 2; start++)
            {
                await using var application = new UpgradeFactory(db, keys.FullName);
                using var client = application.CreateClient();
                var stock = await client.GetFromJsonAsync<HouseholdDataDocumentDto>("/api/household-data/inventory");
                Assert.Equal(14, stock!.Revision);
                Assert.Equal(inventory, stock.Data.GetRawText());
                var protector = application.Services.GetRequiredService<IDataProtectionProvider>()
                    .CreateProtector("upgrade-fixture");
                Assert.Equal("synthetic-value", protector.Unprotect(marker));

                var photo = await client.GetAsync("/uploads/medicines/prior.jpg");
                Assert.Equal(HttpStatusCode.Unauthorized, photo.StatusCode);
                var unlock = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "123456" });
                var session = await unlock.Content.ReadFromJsonAsync<ParentModeSession>();
                client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);
                Assert.Equal(image, await client.GetByteArrayAsync("/uploads/medicines/prior.jpg"));
                Assert.Equal(prescription, await client.GetByteArrayAsync("/uploads/medicines/prior.pdf"));
            }
            await using var upgraded = new HouseHubDbContext(options);
            Assert.Empty(await upgraded.Database.GetPendingMigrationsAsync());
            Assert.True((await upgraded.HouseholdSettings.SingleAsync()).ShowChores);
        }
        finally
        {
            root.Delete(recursive: true);
        }
    }

    private sealed class UpgradeFactory(string db, string keys) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.UseSetting("ConnectionStrings:HouseHub", db);
            builder.UseSetting("DataProtection:KeysPath", keys);
            builder.UseSetting("ParentMode:Pin", "123456");
        }
    }
}
