using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using HouseHub.Api.Data;
using HouseHub.Api.Features.HouseholdAttachments;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class HouseholdAttachmentTests
{
    [Fact]
    public async Task Service_PersistsListsDownloadsAndDeletesRealFiles()
    {
        var temporaryRoot = Path.Combine(Path.GetTempPath(), $"househub-attachment-service-{Guid.NewGuid():N}");
        Directory.CreateDirectory(temporaryRoot);
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<HouseHubDbContext>().UseSqlite(connection).Options;
        await using var dbContext = new HouseHubDbContext(options);
        await dbContext.Database.EnsureCreatedAsync();
        var service = new HouseholdAttachmentService(
            dbContext,
            TimeProvider.System,
            new HouseholdAttachmentStorageOptions(temporaryRoot));

        try
        {
            await using var source = new MemoryStream("%PDF-1.4\nwarranty"u8.ToArray());
            var uploaded = await service.UploadAsync(
                "warranty",
                "dishwasher",
                "..%2FInvoice July.pdf",
                "application/pdf",
                source.Length,
                source,
                CancellationToken.None);

            Assert.Equal("Invoice July.pdf", uploaded.FileName);
            Assert.Equal(source.Length, uploaded.SizeBytes);
            Assert.Single(await service.ListAsync("warranty", "dishwasher", CancellationToken.None));

            var stored = await service.GetFileAsync(uploaded.Id, CancellationToken.None);
            Assert.True(File.Exists(stored.FilePath));
            Assert.StartsWith(Path.GetFullPath(temporaryRoot), Path.GetFullPath(stored.FilePath), StringComparison.OrdinalIgnoreCase);

            await service.DeleteAsync(uploaded.Id, CancellationToken.None);

            Assert.False(File.Exists(stored.FilePath));
            Assert.Empty(await service.ListAsync("warranty", "dishwasher", CancellationToken.None));
        }
        finally
        {
            if (Directory.Exists(temporaryRoot))
            {
                Directory.Delete(temporaryRoot, recursive: true);
            }
        }
    }

    [Fact]
    public async Task Service_RejectsUnsupportedModulesTypesSignaturesAndOversizedFiles()
    {
        var temporaryRoot = Path.Combine(Path.GetTempPath(), $"househub-attachment-validation-{Guid.NewGuid():N}");
        Directory.CreateDirectory(temporaryRoot);
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<HouseHubDbContext>().UseSqlite(connection).Options;
        await using var dbContext = new HouseHubDbContext(options);
        await dbContext.Database.EnsureCreatedAsync();
        var service = new HouseholdAttachmentService(
            dbContext,
            TimeProvider.System,
            new HouseholdAttachmentStorageOptions(temporaryRoot));

        try
        {
            await Assert.ThrowsAsync<HouseholdAttachmentValidationException>(() => service.UploadAsync(
                "calendar", "event", "event.pdf", "application/pdf", 9,
                new MemoryStream("%PDF-1.4"u8.ToArray()), CancellationToken.None));
            await Assert.ThrowsAsync<HouseholdAttachmentValidationException>(() => service.UploadAsync(
                "pet", "luna", "record.exe", "application/octet-stream", 4,
                new MemoryStream([1, 2, 3, 4]), CancellationToken.None));
            await Assert.ThrowsAsync<HouseholdAttachmentValidationException>(() => service.UploadAsync(
                "pet", "luna", "fake.pdf", "application/pdf", 8,
                new MemoryStream("not-pdf!"u8.ToArray()), CancellationToken.None));
            await Assert.ThrowsAsync<HouseholdAttachmentTooLargeException>(() => service.UploadAsync(
                "vehicle", "service", "large.pdf", "application/pdf",
                HouseholdAttachmentService.MaxFileBytes + 1,
                new MemoryStream("%PDF-1.4"u8.ToArray()), CancellationToken.None));

            Assert.Empty(dbContext.HouseholdAttachments);
            Assert.Empty(Directory.EnumerateFiles(temporaryRoot, "*", SearchOption.AllDirectories));
        }
        finally
        {
            if (Directory.Exists(temporaryRoot))
            {
                Directory.Delete(temporaryRoot, recursive: true);
            }
        }
    }

    [Fact]
    public async Task Endpoints_RequireParentModeForUploadAndDeleteButAllowHouseholdReading()
    {
        await using var application = new AttachmentApiFactory();
        using var client = application.CreateClient();
        using var document = new ByteArrayContent("%PDF-1.4\npet health record"u8.ToArray());
        document.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        document.Headers.Add("X-File-Name", Uri.EscapeDataString("Luna health record.pdf"));

        var unauthorised = await client.PutAsync("/api/attachments/pet/luna-record", document);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorised.StatusCode);

        var unlockResponse = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var unlock = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        Assert.NotNull(unlock);
        client.DefaultRequestHeaders.Add("X-Parent-Mode", unlock.Token);
        using var authorisedDocument = new ByteArrayContent("%PDF-1.4\npet health record"u8.ToArray());
        authorisedDocument.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        authorisedDocument.Headers.Add("X-File-Name", Uri.EscapeDataString("Luna health record.pdf"));

        var upload = await client.PutAsync("/api/attachments/pet/luna-record", authorisedDocument);
        Assert.Equal(HttpStatusCode.Created, upload.StatusCode);
        var attachment = await upload.Content.ReadFromJsonAsync<HouseholdAttachmentResponse>();
        Assert.NotNull(attachment);
        Assert.Equal("Luna health record.pdf", attachment.FileName);

        client.DefaultRequestHeaders.Remove("X-Parent-Mode");
        var listed = await client.GetFromJsonAsync<HouseholdAttachmentResponse[]>(
            "/api/attachments?module=pet&recordId=luna-record");
        Assert.NotNull(listed);
        Assert.Single(listed);
        var downloaded = await client.GetAsync(attachment.ContentUrl);
        downloaded.EnsureSuccessStatusCode();
        Assert.Equal("application/pdf", downloaded.Content.Headers.ContentType?.MediaType);
        Assert.Equal("%PDF-1.4\npet health record", await downloaded.Content.ReadAsStringAsync());
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await client.DeleteAsync($"/api/attachments/{attachment.Id}")).StatusCode);

        var secondUnlock = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
        var secondSession = await secondUnlock.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", secondSession!.Token);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await client.DeleteAsync($"/api/attachments/{attachment.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(attachment.ContentUrl)).StatusCode);
    }

    [Fact]
    public async Task Endpoints_StoreInventoryImagesBehindParentModeAndServeThemInline()
    {
        await using var application = new AttachmentApiFactory();
        using var client = application.CreateClient();
        using var unauthorisedImage = createJpeg();

        var unauthorised = await client.PutAsync(
            "/api/attachments/inventory/inventory-1",
            unauthorisedImage);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorised.StatusCode);

        var unlockResponse = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var session = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);
        using var authorisedImage = createJpeg();

        var upload = await client.PutAsync(
            "/api/attachments/inventory/inventory-1",
            authorisedImage);

        Assert.Equal(HttpStatusCode.Created, upload.StatusCode);
        var attachment = await upload.Content.ReadFromJsonAsync<HouseholdAttachmentResponse>();
        Assert.NotNull(attachment);
        Assert.Equal("inventory", attachment.Module);

        client.DefaultRequestHeaders.Remove("X-Parent-Mode");
        var displayed = await client.GetAsync(attachment.ContentUrl);
        displayed.EnsureSuccessStatusCode();
        Assert.Equal("image/jpeg", displayed.Content.Headers.ContentType?.MediaType);
        Assert.Null(displayed.Content.Headers.ContentDisposition);
    }

    private static ByteArrayContent createJpeg()
    {
        var image = new ByteArrayContent([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
        image.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        image.Headers.Add("X-File-Name", Uri.EscapeDataString("product.jpg"));
        return image;
    }

    private sealed record ParentSessionResponse(string Token, DateTimeOffset ExpiresAt);

    private sealed class AttachmentApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-attachment-api-tests-{Guid.NewGuid():N}");

        public AttachmentApiFactory() => Directory.CreateDirectory(temporaryRoot);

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
