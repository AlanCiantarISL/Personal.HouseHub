using System.Text;
using System.Text.Json;
using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.HouseholdData;

public static class HouseholdDataKeys
{
    private static readonly HashSet<string> AllowedKeys =
    [
        "chores",
        "expenses",
        "inventory",
        "kids",
        "lists",
        "meal-plan",
        "notes",
        "pets",
        "recipes",
        "shops",
        "upkeep",
        "vehicle-history",
        "warranties"
    ];

    public static IReadOnlyList<string> All { get; } = AllowedKeys.Order(StringComparer.Ordinal).ToArray();

    public static bool IsAllowed(string key) => AllowedKeys.Contains(key);
}

public sealed record HouseholdDataDocumentDto(
    string Key,
    JsonElement Data,
    long Revision,
    DateTimeOffset UpdatedAt);

public sealed record SaveHouseholdDataDocumentRequest(
    JsonElement Data,
    long? ExpectedRevision);

public sealed class HouseholdDataValidationException(
    IReadOnlyDictionary<string, string[]> errors)
    : Exception("The household data document was not valid.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;
}

public sealed class HouseholdDataTooLargeException(long maximumBytes)
    : Exception($"Household data documents must be no larger than {maximumBytes / 1024 / 1024} MB.");

public sealed class HouseholdDataConflictException(string key, long? currentRevision)
    : Exception(currentRevision is null
        ? $"Household data '{key}' was created by another device."
        : $"Household data '{key}' changed on another device. Its current revision is {currentRevision}.")
{
    public long? CurrentRevision { get; } = currentRevision;
}

public interface IHouseholdDataService
{
    Task<HouseholdDataDocumentDto?> GetAsync(string key, CancellationToken cancellationToken);
    Task<HouseholdDataDocumentDto> SaveAsync(
        string key,
        SaveHouseholdDataDocumentRequest request,
        CancellationToken cancellationToken);
}

public sealed class HouseholdDataService(
    HouseHubDbContext dbContext,
    TimeProvider timeProvider) : IHouseholdDataService
{
    public const long MaximumPayloadBytes = 2 * 1024 * 1024;

    public async Task<HouseholdDataDocumentDto?> GetAsync(
        string key,
        CancellationToken cancellationToken)
    {
        validateKey(key);
        var document = await dbContext.HouseholdDataDocuments
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.Key == key, cancellationToken);
        return document is null ? null : map(document);
    }

    public async Task<HouseholdDataDocumentDto> SaveAsync(
        string key,
        SaveHouseholdDataDocumentRequest request,
        CancellationToken cancellationToken)
    {
        validateKey(key);
        var jsonPayload = validateAndGetPayload(request.Data);
        var document = await dbContext.HouseholdDataDocuments
            .SingleOrDefaultAsync(item => item.Key == key, cancellationToken);

        if (document is null)
        {
            if (request.ExpectedRevision is not (null or 0))
            {
                throw new HouseholdDataConflictException(key, null);
            }

            document = new HouseholdDataDocument
            {
                Key = key,
                JsonPayload = jsonPayload,
                Revision = 1,
                UpdatedAtUtc = timeProvider.GetUtcNow()
            };
            dbContext.HouseholdDataDocuments.Add(document);
        }
        else
        {
            // Null/zero means "create if absent", never "replace whatever is there".
            if (request.ExpectedRevision != document.Revision)
            {
                throw new HouseholdDataConflictException(key, document.Revision);
            }

            document.JsonPayload = jsonPayload;
            document.Revision++;
            document.UpdatedAtUtc = timeProvider.GetUtcNow();
        }

        try
        {
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new HouseholdDataConflictException(
                key,
                await getCurrentRevisionAsync(key, cancellationToken));
        }
        catch (DbUpdateException ex) when (document.Revision == 1
            && ex.InnerException is Microsoft.Data.Sqlite.SqliteException { SqliteErrorCode: 19 })
        {
            throw new HouseholdDataConflictException(
                key,
                await getCurrentRevisionAsync(key, cancellationToken));
        }

        return map(document);
    }

    private async Task<long?> getCurrentRevisionAsync(
        string key,
        CancellationToken cancellationToken) =>
        await dbContext.HouseholdDataDocuments
            .AsNoTracking()
            .Where(item => item.Key == key)
            .Select(item => (long?)item.Revision)
            .SingleOrDefaultAsync(cancellationToken);

    private static void validateKey(string key)
    {
        if (HouseholdDataKeys.IsAllowed(key))
        {
            return;
        }

        throw validationError(
            "key",
            $"Unknown household data key. Allowed keys: {string.Join(", ", HouseholdDataKeys.All)}.");
    }

    private static string validateAndGetPayload(JsonElement data)
    {
        if (data.ValueKind is not (JsonValueKind.Array or JsonValueKind.Object))
        {
            throw validationError("data", "Data must be a JSON object or array.");
        }

        var jsonPayload = data.GetRawText();
        if (Encoding.UTF8.GetByteCount(jsonPayload) > MaximumPayloadBytes)
        {
            throw new HouseholdDataTooLargeException(MaximumPayloadBytes);
        }

        return jsonPayload;
    }

    private static HouseholdDataDocumentDto map(HouseholdDataDocument document)
    {
        using var json = JsonDocument.Parse(document.JsonPayload);
        return new HouseholdDataDocumentDto(
            document.Key,
            json.RootElement.Clone(),
            document.Revision,
            document.UpdatedAtUtc);
    }

    private static HouseholdDataValidationException validationError(string key, string message) =>
        new(new Dictionary<string, string[]> { [key] = [message] });
}
