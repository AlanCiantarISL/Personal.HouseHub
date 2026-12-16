using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.Medicine;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Xunit;
using MedicineEntity = HouseHub.Api.Data.Entities.Medicine;

namespace HouseHub.Api.Tests;

public sealed class MedicineServiceTests
{
    [Fact]
    public async Task Catalog_DerivesEarliestExpiryAndExcludesFinishedFromExpiryCounts()
    {
        await using var fixture = await MedicineFixture.CreateAsync(new DateTimeOffset(2026, 7, 22, 8, 0, 0, TimeSpan.Zero));
        fixture.DbContext.Medicines.AddRange(
            createEntity("Calpol", MedicineStatus.InStock, "Jamie, Chloe", new DateOnly(2026, 8, 30), new DateOnly(2026, 8, 10)),
            createEntity("Nurofen", MedicineStatus.Low, "jamie", new DateOnly(2026, 7, 21), null),
            createEntity("Old prescription", MedicineStatus.Finished, "Chloe", new DateOnly(2026, 7, 20), null),
            createEntity("Plasters", MedicineStatus.InStock, null, null, null));
        await fixture.DbContext.SaveChangesAsync();

        var catalog = await fixture.Service.GetCatalogAsync(CancellationToken.None);

        Assert.Equal(2, catalog.InStockCount);
        Assert.Equal(1, catalog.LowCount);
        Assert.Equal(1, catalog.FinishedCount);
        Assert.Equal(1, catalog.ExpiringSoonCount);
        Assert.Equal(1, catalog.ExpiredCount);
        Assert.Equal(["Chloe", "Jamie"], catalog.Recipients);

        var calpol = Assert.Single(catalog.Items, item => item.Name == "Calpol");
        Assert.Equal(new DateOnly(2026, 8, 10), calpol.EffectiveExpiryDate);
        Assert.Equal(19, calpol.DaysUntilExpiry);
        Assert.Equal(MedicineExpiryState.Soon, calpol.ExpiryState);

        var finished = Assert.Single(catalog.Items, item => item.Status == MedicineStatus.Finished);
        Assert.Equal(MedicineExpiryState.Expired, finished.ExpiryState);
    }

    [Fact]
    public async Task Create_TrimsValuesAndPersistsTheMedicine()
    {
        await using var fixture = await MedicineFixture.CreateAsync();

        var created = await fixture.Service.CreateAsync(
            validRequest() with
            {
                Name = "  Calpol  ",
                PrescribedFor = "  Jamie ",
                Reason = "  Fever after vaccination  ",
                StorageLocation = "  Kitchen cupboard "
            },
            CancellationToken.None);

        Assert.NotEqual(Guid.Empty, created.Id);
        Assert.Equal("Calpol", created.Name);
        Assert.Equal("Jamie", created.PrescribedFor);
        Assert.Equal("Fever after vaccination", created.Reason);
        Assert.Equal("Kitchen cupboard", created.StorageLocation);
        Assert.Equal(fixture.Clock.GetUtcNow(), created.CreatedAtUtc);
        Assert.Equal(created.CreatedAtUtc, created.UpdatedAtUtc);
        Assert.Equal(1, await fixture.DbContext.Medicines.CountAsync());
    }

    [Fact]
    public async Task Save_RejectsMissingNameInvalidDateOrderAndFutureOpenedDate()
    {
        await using var fixture = await MedicineFixture.CreateAsync();
        var request = validRequest() with
        {
            Name = " ",
            OpenedDate = new DateOnly(2026, 7, 23),
            DiscardAfterDate = new DateOnly(2026, 7, 20)
        };

        var exception = await Assert.ThrowsAsync<MedicineValidationException>(() =>
            fixture.Service.CreateAsync(request, CancellationToken.None));

        Assert.Contains("name", exception.Errors.Keys, StringComparer.OrdinalIgnoreCase);
        Assert.Contains("openedDate", exception.Errors.Keys, StringComparer.OrdinalIgnoreCase);
        Assert.Contains("discardAfterDate", exception.Errors.Keys, StringComparer.OrdinalIgnoreCase);
        Assert.Empty(fixture.DbContext.Medicines);
    }

    [Fact]
    public async Task UpdateStatusAndDelete_PersistChanges()
    {
        await using var fixture = await MedicineFixture.CreateAsync();
        var created = await fixture.Service.CreateAsync(validRequest(), CancellationToken.None);
        fixture.Clock.Advance(TimeSpan.FromMinutes(5));

        var updated = await fixture.Service.UpdateStatusAsync(
            created.Id,
            MedicineStatus.Finished,
            CancellationToken.None);

        Assert.Equal(MedicineStatus.Finished, updated.Status);
        Assert.Equal(fixture.Clock.GetUtcNow(), updated.UpdatedAtUtc);
        Assert.True(await fixture.Service.DeleteAsync(created.Id, CancellationToken.None));
        Assert.False(await fixture.Service.DeleteAsync(created.Id, CancellationToken.None));
        Assert.Null(await fixture.Service.GetAsync(created.Id, CancellationToken.None));
    }

    [Fact]
    public async Task PhotoUpload_ReplacesAndDeletesStoredFiles()
    {
        await using var fixture = await MedicineFixture.CreateAsync();
        var created = await fixture.Service.CreateAsync(validRequest(), CancellationToken.None);

        var first = await fixture.Service.UpdatePhotoAsync(
            created.Id,
            new MemoryStream(validPng()),
            "image/png",
            validPng().Length,
            CancellationToken.None);
        var firstPath = fixture.GetPhotoPath(first.PhotoUrl!);
        Assert.True(File.Exists(firstPath));

        var second = await fixture.Service.UpdatePhotoAsync(
            created.Id,
            new MemoryStream(validPng()),
            "image/png",
            null,
            CancellationToken.None);
        var secondPath = fixture.GetPhotoPath(second.PhotoUrl!);
        Assert.False(File.Exists(firstPath));
        Assert.True(File.Exists(secondPath));

        var withoutPhoto = await fixture.Service.DeletePhotoAsync(created.Id, CancellationToken.None);
        Assert.Null(withoutPhoto.PhotoUrl);
        Assert.False(File.Exists(secondPath));
    }

    [Fact]
    public async Task PhotoUpload_RejectsWrongSignatureAndCleansPartialFile()
    {
        await using var fixture = await MedicineFixture.CreateAsync();
        var created = await fixture.Service.CreateAsync(validRequest(), CancellationToken.None);

        var exception = await Assert.ThrowsAsync<MedicineValidationException>(() =>
            fixture.Service.UpdatePhotoAsync(
                created.Id,
                new MemoryStream([1, 2, 3, 4]),
                "image/png",
                4,
                CancellationToken.None));

        Assert.Contains("photo", exception.Errors.Keys, StringComparer.OrdinalIgnoreCase);
        Assert.Empty(Directory.EnumerateFiles(fixture.PhotoRoot));
    }

    [Fact]
    public async Task PrescriptionUpload_AcceptsPdfReplacesAndDeletesStoredFiles()
    {
        await using var fixture = await MedicineFixture.CreateAsync();
        var created = await fixture.Service.CreateAsync(validRequest(), CancellationToken.None);

        var first = await fixture.Service.UpdatePrescriptionAsync(
            created.Id,
            new MemoryStream(validPdf()),
            "application/pdf",
            validPdf().Length,
            CancellationToken.None);
        var firstPath = fixture.GetPhotoPath(first.PrescriptionDocumentUrl!);
        Assert.EndsWith(".pdf", firstPath, StringComparison.OrdinalIgnoreCase);
        Assert.True(File.Exists(firstPath));

        var second = await fixture.Service.UpdatePrescriptionAsync(
            created.Id,
            new MemoryStream(validPng()),
            "image/png",
            validPng().Length,
            CancellationToken.None);
        var secondPath = fixture.GetPhotoPath(second.PrescriptionDocumentUrl!);
        Assert.False(File.Exists(firstPath));
        Assert.True(File.Exists(secondPath));

        var withoutPrescription = await fixture.Service.DeletePrescriptionAsync(created.Id, CancellationToken.None);
        Assert.Null(withoutPrescription.PrescriptionDocumentUrl);
        Assert.False(File.Exists(secondPath));
    }

    private static SaveMedicineRequest validRequest() => new(
        "Calpol",
        MedicineStatus.InStock,
        "120 mg / 5 ml suspension",
        "Pain relief",
        new DateOnly(2027, 6, 1),
        null,
        null,
        "Jamie",
        "Fever",
        new DateOnly(2026, 7, 1),
        "As written on the label",
        "Follow the prescriber's instructions",
        "Kitchen cupboard",
        "5012345678900");

    private static MedicineEntity createEntity(
        string name,
        MedicineStatus status,
        string? prescribedFor,
        DateOnly? manufacturerExpiry,
        DateOnly? discardAfter) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Status = status,
        PrescribedFor = prescribedFor,
        ManufacturerExpiryDate = manufacturerExpiry,
        DiscardAfterDate = discardAfter,
        CreatedAtUtc = new DateTimeOffset(2026, 7, 1, 0, 0, 0, TimeSpan.Zero),
        UpdatedAtUtc = new DateTimeOffset(2026, 7, 1, 0, 0, 0, TimeSpan.Zero)
    };

    private static byte[] validPng() =>
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];

    private static byte[] validPdf() => "%PDF-1.4\n"u8.ToArray();

    private sealed class MedicineFixture : IAsyncDisposable
    {
        private readonly SqliteConnection connection;
        private readonly string temporaryRoot;

        private MedicineFixture(
            SqliteConnection connection,
            HouseHubDbContext dbContext,
            TestTimeProvider clock,
            string temporaryRoot)
        {
            this.connection = connection;
            temporaryRoot = Path.GetFullPath(temporaryRoot);
            this.temporaryRoot = temporaryRoot;
            DbContext = dbContext;
            Clock = clock;
            PhotoRoot = Path.Combine(temporaryRoot, "medicines");
            Directory.CreateDirectory(PhotoRoot);
            Service = new MedicineService(DbContext, Clock, new MedicinePhotoStorageOptions(PhotoRoot));
        }

        public HouseHubDbContext DbContext { get; }
        public TestTimeProvider Clock { get; }
        public MedicineService Service { get; }
        public string PhotoRoot { get; }

        public static async Task<MedicineFixture> CreateAsync(DateTimeOffset? now = null)
        {
            var connection = new SqliteConnection("Data Source=:memory:");
            await connection.OpenAsync();
            var options = new DbContextOptionsBuilder<HouseHubDbContext>()
                .UseSqlite(connection)
                .Options;
            var context = new HouseHubDbContext(options);
            await context.Database.EnsureCreatedAsync();
            var root = Path.Combine(Path.GetTempPath(), $"househub-medicine-tests-{Guid.NewGuid():N}");
            return new MedicineFixture(
                connection,
                context,
                new TestTimeProvider(now ?? new DateTimeOffset(2026, 7, 22, 8, 0, 0, TimeSpan.Zero)),
                root);
        }

        public string GetPhotoPath(string photoUrl) =>
            Path.Combine(PhotoRoot, Path.GetFileName(photoUrl));

        public async ValueTask DisposeAsync()
        {
            await DbContext.DisposeAsync();
            await connection.DisposeAsync();
            if (Directory.Exists(temporaryRoot))
            {
                Directory.Delete(temporaryRoot, recursive: true);
            }
        }
    }

    private sealed class TestTimeProvider(DateTimeOffset now) : TimeProvider
    {
        private DateTimeOffset current = now;
        public override DateTimeOffset GetUtcNow() => current;
        public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
        public void Advance(TimeSpan duration) => current = current.Add(duration);
    }
}
