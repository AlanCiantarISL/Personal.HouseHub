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
}
