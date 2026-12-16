using System.Net;
using System.Net.Http.Json;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using HouseHub.Api.Data.Entities;
using HouseHub.Api.Features.Medicine;
using Microsoft.Data.Sqlite;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class MedicineEndpointTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(allowIntegerValues: false) }
    };

    [Fact]
    public async Task WriteEndpoints_RequireParentModeAndReturnStringEnumContract()
    {
        await using var application = new MedicineApiFactory();
        using var client = application.CreateClient();
        var command = validRequest();

        var unauthorised = await client.PostAsync("/api/medicines", jsonContent(command));

        Assert.Equal(HttpStatusCode.Unauthorized, unauthorised.StatusCode);

        var unlockResponse = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
        unlockResponse.EnsureSuccessStatusCode();
        var unlock = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        Assert.NotNull(unlock);
        client.DefaultRequestHeaders.Add("X-Parent-Mode", unlock.Token);

        var invalid = await client.PostAsync("/api/medicines", jsonContent(command with { Name = " " }));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

        var createdResponse = await client.PostAsync("/api/medicines", jsonContent(command));
        Assert.Equal(HttpStatusCode.Created, createdResponse.StatusCode);
        var created = await createdResponse.Content.ReadFromJsonAsync<MedicineDto>(JsonOptions);
        Assert.NotNull(created);
        Assert.Equal(MedicineStatus.InStock, created.Status);

        var catalogResponse = await client.GetAsync("/api/medicines");
        catalogResponse.EnsureSuccessStatusCode();
        var responseJson = await catalogResponse.Content.ReadAsStringAsync();
        Assert.Contains("\"status\":\"InStock\"", responseJson);
        var catalog = JsonSerializer.Deserialize<MedicineCatalogSnapshot>(responseJson, JsonOptions);
        Assert.NotNull(catalog);
        Assert.Single(catalog.Items);
        Assert.Equal(1, catalog.InStockCount);

        using var photoContent = new ByteArrayContent(
            [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
        photoContent.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        using var lockedClient = application.CreateClient();
        client.DefaultRequestHeaders.IfMatch.ParseAdd(JsonSerializer.Serialize(created.UpdatedAtUtc));
        var photoResponse = await client.PutAsync($"/api/medicines/{created.Id}/photo", photoContent);
        photoResponse.EnsureSuccessStatusCode();
        var withPhoto = await photoResponse.Content.ReadFromJsonAsync<MedicineDto>(JsonOptions);
        Assert.NotNull(withPhoto?.PhotoUrl);
        var storedPhotoResponse = await client.GetAsync(withPhoto.PhotoUrl);
        Assert.Equal(HttpStatusCode.OK, storedPhotoResponse.StatusCode);
        Assert.Equal("image/png", storedPhotoResponse.Content.Headers.ContentType?.MediaType);

        using var prescriptionContent = new ByteArrayContent("%PDF-1.4\n"u8.ToArray());
        prescriptionContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        Assert.True(storedPhotoResponse.Headers.CacheControl?.NoStore);
        Assert.Equal(HttpStatusCode.Unauthorized, (await lockedClient.GetAsync(withPhoto.PhotoUrl)).StatusCode);

        client.DefaultRequestHeaders.IfMatch.Clear();
        client.DefaultRequestHeaders.IfMatch.ParseAdd(JsonSerializer.Serialize(withPhoto.UpdatedAtUtc));
        var prescriptionResponse = await client.PutAsync($"/api/medicines/{created.Id}/prescription", prescriptionContent);
        prescriptionResponse.EnsureSuccessStatusCode();
        var withPrescription = await prescriptionResponse.Content.ReadFromJsonAsync<MedicineDto>(JsonOptions);
        Assert.NotNull(withPrescription?.PrescriptionDocumentUrl);
        var storedPrescriptionResponse = await client.GetAsync(withPrescription.PrescriptionDocumentUrl);
        Assert.Equal(HttpStatusCode.OK, storedPrescriptionResponse.StatusCode);
        Assert.Equal("application/pdf", storedPrescriptionResponse.Content.Headers.ContentType?.MediaType);

        Assert.Equal(HttpStatusCode.Unauthorized, (await lockedClient.GetAsync(withPrescription.PrescriptionDocumentUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed,
            (await client.DeleteAsync($"/api/medicines/{created.Id}/photo")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(withPhoto.PhotoUrl)).StatusCode);

        client.DefaultRequestHeaders.IfMatch.Clear();
        client.DefaultRequestHeaders.IfMatch.ParseAdd(JsonSerializer.Serialize(withPrescription.UpdatedAtUtc));
        var deleteResponse = await client.DeleteAsync($"/api/medicines/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(withPhoto.PhotoUrl)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(withPrescription.PrescriptionDocumentUrl)).StatusCode);
    }

    [Fact]
    public async Task InvalidNumericStatus_IsRejectedByTheApiContract()
    {
        await using var application = new MedicineApiFactory();
        using var client = application.CreateClient();
        var unlockResponse = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
        var unlock = await unlockResponse.Content.ReadFromJsonAsync<ParentSessionResponse>();
        client.DefaultRequestHeaders.Add("X-Parent-Mode", unlock!.Token);

        using var content = JsonContent.Create(new { name = "Calpol", status = 0 });
        var response = await client.PostAsync("/api/medicines", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Cabinet_ShowsOnlyCountsOutsideParentModeAndChecksConcurrentDeviceEdits()
    {
        await using var application = new MedicineApiFactory();
        using var phone = application.CreateClient();
        using var tablet = application.CreateClient();
        foreach (var client in new[] { phone, tablet })
        {
            var unlock = await client.PostAsJsonAsync("/api/parent-mode/unlock", new { pin = "1357" });
            var session = await unlock.Content.ReadFromJsonAsync<ParentSessionResponse>();
            client.DefaultRequestHeaders.Add("X-Parent-Mode", session!.Token);
        }

        const string privateName = "TestPrivateLabel";
        var created = await phone.PostAsync("/api/medicines", jsonContent(validRequest() with
        {
            Name = privateName, Status = MedicineStatus.Low, ManufacturerExpiryDate = new DateOnly(2020, 1, 1)
        }));
        var record = (await created.Content.ReadFromJsonAsync<MedicineDto>(JsonOptions))!;
        var path = $"/api/medicines/{record.Id}";
        var oldTag = JsonSerializer.Serialize(record.UpdatedAtUtc);
        Assert.Equal(HttpStatusCode.PreconditionRequired, (await tablet.DeleteAsync(path)).StatusCode);
        phone.DefaultRequestHeaders.IfMatch.ParseAdd(oldTag);
        tablet.DefaultRequestHeaders.IfMatch.ParseAdd(oldTag);
        var saved = await phone.PatchAsJsonAsync(path + "/status", new { status = "Finished" });
        saved.EnsureSuccessStatusCode();
        var stale = await tablet.PutAsync(path, jsonContent(validRequest()));
        Assert.Equal(HttpStatusCode.PreconditionFailed, stale.StatusCode);
        Assert.Equal(HttpStatusCode.PreconditionFailed, (await tablet.DeleteAsync(path)).StatusCode);
        var current = await tablet.GetFromJsonAsync<MedicineDto>(path, JsonOptions);
        Assert.Equal(MedicineStatus.Finished, current!.Status);
        Assert.Equal(privateName, current.Name);

        (await tablet.PostAsync("/api/parent-mode/lock", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await tablet.GetAsync("/api/medicines")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await tablet.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await phone.GetAsync(path)).StatusCode);
        var summary = await tablet.GetFromJsonAsync<MedicineOverview>("/api/medicines/summary");
        Assert.Equal(new MedicineOverview(1, 1, 0, 1), summary);
        foreach (var route in new[] { "/api/search?q=TestPrivate", "/api/medicines/summary", "/api/household-sync" })
            Assert.DoesNotContain(privateName, await tablet.GetStringAsync(route));

        phone.DefaultRequestHeaders.IfMatch.Clear();
        phone.DefaultRequestHeaders.IfMatch.ParseAdd(JsonSerializer.Serialize(current.UpdatedAtUtc));
        (await phone.PatchAsJsonAsync(path + "/hidden", new { hidden = true })).EnsureSuccessStatusCode();
        Assert.Equal(new MedicineOverview(0, 0, 0, 0),
            await tablet.GetFromJsonAsync<MedicineOverview>("/api/medicines/summary"));
    }

    private static JsonContent jsonContent<T>(T value) => JsonContent.Create(value, options: JsonOptions);

    private static SaveMedicineRequest validRequest() => new(
        "Calpol",
        MedicineStatus.InStock,
        null,
        null,
        new DateOnly(2027, 6, 1),
        null,
        null,
        "Jamie",
        null,
        null,
        null,
        null,
        "Kitchen cupboard",
        null);

    private sealed record ParentSessionResponse(string Token, DateTimeOffset ExpiresAt);

    private sealed class MedicineApiFactory : WebApplicationFactory<Program>
    {
        private readonly string temporaryRoot = Path.Combine(
            Path.GetTempPath(),
            $"househub-medicine-api-tests-{Guid.NewGuid():N}");

        public MedicineApiFactory() => Directory.CreateDirectory(temporaryRoot);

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
