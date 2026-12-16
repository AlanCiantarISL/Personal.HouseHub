using System.Globalization;
using HouseHub.Api.Data;
using HouseHub.Api.Features.ParentMode;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.Medicine;

internal static class MedicineAccess
{
    internal static async ValueTask<object?> RequireParent(
        EndpointFilterInvocationContext invocation, EndpointFilterDelegate next)
    {
        var http = invocation.HttpContext;
        http.Response.Headers.CacheControl = "private, no-store";
        var parent = http.RequestServices.GetRequiredService<IParentModeService>();
        var tokens = http.Request.Headers["X-Parent-Mode"];
        var read = HttpMethods.IsGet(http.Request.Method) || HttpMethods.IsHead(http.Request.Method);
        if (tokens.Count != 1 || !(read ? parent.IsActive(tokens.ToString())
            : parent.ValidateAndTouch(tokens.ToString()) is not null))
        {
            return Results.Problem("Parent Mode is required.", statusCode: StatusCodes.Status401Unauthorized);
        }

        // Pin the original version in this request's EF context. UpdatedAtUtc is
        // also a concurrency token so a second save during an upload cannot win.
        if (!read && Guid.TryParse(http.Request.RouteValues["id"]?.ToString(), out var id))
        {
            var match = http.Request.Headers.IfMatch.ToString();
            if (string.IsNullOrEmpty(match))
                return Results.Problem("Reload this item before saving.", statusCode: StatusCodes.Status428PreconditionRequired);
            var db = http.RequestServices.GetRequiredService<HouseHubDbContext>();
            var current = await db.Medicines.FindAsync([id], http.RequestAborted);
            if (current is null)
                return Results.NotFound();
            if (match.Length < 3 || match[0] != '"' || match[^1] != '"'
                || !DateTimeOffset.TryParse(match[1..^1], CultureInfo.InvariantCulture, DateTimeStyles.None, out var version)
                || version != current.UpdatedAtUtc)
                return changed();
        }

        try
        {
            return await next(invocation);
        }
        catch (DbUpdateConcurrencyException)
        {
            return changed();
        }
    }

    private static IResult changed() => Results.Problem(
        "This medicine changed on another device. Review the latest details before saving.",
        statusCode: StatusCodes.Status412PreconditionFailed);

    public static void MapMedicineFiles(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/uploads/medicines/{file}", async Task<IResult> (
            string file, MedicinePhotoStorageOptions storage, HouseHubDbContext db, CancellationToken token) =>
        {
            var type = Path.GetExtension(file).ToLowerInvariant() switch
            {
                ".jpg" or ".jpeg" => "image/jpeg",
                ".png" => "image/png",
                ".webp" => "image/webp",
                ".pdf" => "application/pdf",
                _ => null
            };
            if (type is null || file.IndexOfAny(['/', '\\', ':']) >= 0)
                return Results.NotFound();

            var url = "/uploads/medicines/" + file;
            var path = Path.Combine(storage.RootPath, file);
            if (!File.Exists(path) || !await db.Medicines.AnyAsync(
                    row => row.PhotoUrl == url || row.PrescriptionDocumentUrl == url, token))
                return Results.NotFound();

            return Results.File(path, type);
        }).AddEndpointFilter(RequireParent);
    }
}
