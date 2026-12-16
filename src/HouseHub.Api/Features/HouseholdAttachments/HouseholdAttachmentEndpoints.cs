using HouseHub.Api.Data;
using HouseHub.Api.Features.ParentMode;
using Microsoft.Data.Sqlite;

namespace HouseHub.Api.Features.HouseholdAttachments;

public static class HouseholdAttachmentEndpoints
{
    private const string ParentModeHeader = "X-Parent-Mode";
    private const string FileNameHeader = "X-File-Name";

    public static IEndpointRouteBuilder MapHouseholdAttachmentEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var attachments = endpoints.MapGroup("/attachments");

        attachments.MapGet("/", async (
            string module,
            string? recordId,
            HouseHubDbContext dbContext,
            IConfiguration configuration,
            IWebHostEnvironment environment,
            CancellationToken cancellationToken) =>
        {
            try
            {
                var service = createService(dbContext, configuration, environment);
                return Results.Ok(await service.ListAsync(module, recordId, cancellationToken));
            }
            catch (HouseholdAttachmentValidationException exception)
            {
                return validationProblem(exception);
            }
        });

        attachments.MapPut("/{module}/{recordId}", async (
            string module,
            string recordId,
            HttpRequest request,
            IParentModeService parentMode,
            HouseHubDbContext dbContext,
            IConfiguration configuration,
            IWebHostEnvironment environment,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }
            if (!request.Headers.TryGetValue(FileNameHeader, out var fileName)
                || fileName.Count != 1)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["fileName"] = ["The X-File-Name header is required."]
                });
            }

            try
            {
                var service = createService(dbContext, configuration, environment);
                var attachment = await service.UploadAsync(
                    module,
                    recordId,
                    fileName.ToString(),
                    request.ContentType,
                    request.ContentLength,
                    request.Body,
                    cancellationToken);
                return Results.Created(attachment.ContentUrl, attachment);
            }
            catch (HouseholdAttachmentTooLargeException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status413PayloadTooLarge);
            }
            catch (HouseholdAttachmentValidationException exception)
            {
                return validationProblem(exception);
            }
        });

        attachments.MapGet("/{id:guid}/content", async (
            Guid id,
            HouseHubDbContext dbContext,
            IConfiguration configuration,
            IWebHostEnvironment environment,
            CancellationToken cancellationToken) =>
        {
            try
            {
                var service = createService(dbContext, configuration, environment);
                var file = await service.GetFileAsync(id, cancellationToken);
                return string.Equals(file.Attachment.Module, "inventory", StringComparison.Ordinal)
                    ? Results.File(
                        file.FilePath,
                        file.Attachment.ContentType,
                        enableRangeProcessing: true)
                    : Results.File(
                        file.FilePath,
                        file.Attachment.ContentType,
                        file.Attachment.FileName,
                        enableRangeProcessing: true);
            }
            catch (HouseholdAttachmentNotFoundException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status404NotFound);
            }
        });

        attachments.MapDelete("/{id:guid}", async (
            Guid id,
            HttpRequest request,
            IParentModeService parentMode,
            HouseHubDbContext dbContext,
            IConfiguration configuration,
            IWebHostEnvironment environment,
            CancellationToken cancellationToken) =>
        {
            if (!hasParentMode(request, parentMode))
            {
                return parentModeRequired();
            }

            try
            {
                var service = createService(dbContext, configuration, environment);
                await service.DeleteAsync(id, cancellationToken);
                return Results.NoContent();
            }
            catch (HouseholdAttachmentNotFoundException exception)
            {
                return Results.Problem(exception.Message, statusCode: StatusCodes.Status404NotFound);
            }
        });

        return endpoints;
    }

    private static HouseholdAttachmentService createService(
        HouseHubDbContext dbContext,
        IConfiguration configuration,
        IWebHostEnvironment environment)
    {
        var connectionString = configuration.GetConnectionString("HouseHub")
            ?? throw new InvalidOperationException("The HouseHub database connection string is missing.");
        var sqlite = new SqliteConnectionStringBuilder(connectionString);
        var databasePath = Path.IsPathRooted(sqlite.DataSource)
            ? sqlite.DataSource
            : Path.GetFullPath(Path.Combine(environment.ContentRootPath, sqlite.DataSource));
        var dataDirectory = Path.GetDirectoryName(databasePath)
            ?? throw new InvalidOperationException("The HouseHub database path has no parent directory.");
        var root = Path.Combine(dataDirectory, "uploads", "household");
        return new HouseholdAttachmentService(
            dbContext,
            TimeProvider.System,
            new HouseholdAttachmentStorageOptions(root));
    }

    private static bool hasParentMode(HttpRequest request, IParentModeService parentMode) =>
        request.Headers.TryGetValue(ParentModeHeader, out var token)
        && token.Count == 1
        && parentMode.ValidateAndTouch(token.ToString()) is not null;

    private static IResult parentModeRequired() =>
        Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);

    private static IResult validationProblem(HouseholdAttachmentValidationException exception) =>
        Results.ValidationProblem(new Dictionary<string, string[]>
        {
            ["attachment"] = [exception.Message]
        });
}
