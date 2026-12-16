using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.HouseholdAttachments;

public sealed record HouseholdAttachmentResponse(
    Guid Id,
    string Module,
    string RecordId,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTimeOffset UploadedAtUtc,
    string ContentUrl);

public sealed record HouseholdAttachmentFile(
    HouseholdAttachmentResponse Attachment,
    string FilePath);

public sealed record HouseholdAttachmentStorageOptions(string RootPath);

public sealed class HouseholdAttachmentValidationException(string message) : Exception(message);
public sealed class HouseholdAttachmentTooLargeException(string message) : Exception(message);
public sealed class HouseholdAttachmentNotFoundException(string message) : Exception(message);

public sealed class HouseholdAttachmentService(
    HouseHubDbContext dbContext,
    TimeProvider timeProvider,
    HouseholdAttachmentStorageOptions storageOptions)
{
    public const long MaxFileBytes = 15 * 1024 * 1024;

    private static readonly HashSet<string> AllowedModules =
        ["warranty", "pet", "vehicle", "inventory"];

    private static readonly Dictionary<string, string> AllowedContentTypes =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ["application/pdf"] = ".pdf",
            ["image/jpeg"] = ".jpg",
            ["image/png"] = ".png",
            ["image/webp"] = ".webp",
            ["image/heic"] = ".heic",
            ["image/heif"] = ".heif"
        };

    private readonly string storageRoot = Path.GetFullPath(storageOptions.RootPath);

    public async Task<IReadOnlyList<HouseholdAttachmentResponse>> ListAsync(
        string module,
        string? recordId,
        CancellationToken cancellationToken)
    {
        var cleanModule = validateModule(module);
        var cleanRecordId = recordId is null ? null : validateRecordId(recordId);
        var query = dbContext.HouseholdAttachments
            .AsNoTracking()
            .Where(attachment => attachment.Module == cleanModule);
        if (cleanRecordId is not null)
        {
            query = query.Where(attachment => attachment.RecordId == cleanRecordId);
        }

        return (await query.ToArrayAsync(cancellationToken))
            .OrderByDescending(attachment => attachment.UploadedAtUtc)
            .Select(toResponse)
            .ToArray();
    }

    public async Task<HouseholdAttachmentResponse> UploadAsync(
        string module,
        string recordId,
        string originalFileName,
        string? contentType,
        long? contentLength,
        Stream content,
        CancellationToken cancellationToken)
    {
        var cleanModule = validateModule(module);
        var cleanRecordId = validateRecordId(recordId);
        var cleanFileName = validateFileName(originalFileName);
        var cleanContentType = validateContentType(contentType);
        if (contentLength is > MaxFileBytes)
        {
            throw new HouseholdAttachmentTooLargeException("Attachments must be 15 MB or smaller.");
        }
        if (contentLength is 0)
        {
            throw new HouseholdAttachmentValidationException("The selected attachment is empty.");
        }

        await using var buffered = new MemoryStream();
        await copyWithLimitAsync(content, buffered, cancellationToken);
        if (buffered.Length == 0)
        {
            throw new HouseholdAttachmentValidationException("The selected attachment is empty.");
        }

        buffered.Position = 0;
        validateSignature(cleanContentType, buffered);
        buffered.Position = 0;

        var extension = AllowedContentTypes[cleanContentType];
        var storedFileName = $"{Guid.NewGuid():N}{extension}";
        var moduleDirectory = Path.Combine(storageRoot, cleanModule);
        Directory.CreateDirectory(moduleDirectory);
        var finalPath = ensureContainedPath(moduleDirectory, storedFileName);
        var temporaryPath = $"{finalPath}.uploading";

        try
        {
            await using (var destination = new FileStream(
                temporaryPath,
                FileMode.CreateNew,
                FileAccess.Write,
                FileShare.None,
                64 * 1024,
                FileOptions.Asynchronous | FileOptions.SequentialScan))
            {
                await buffered.CopyToAsync(destination, cancellationToken);
            }
            File.Move(temporaryPath, finalPath);

            var attachment = new HouseholdAttachment
            {
                Id = Guid.NewGuid(),
                Module = cleanModule,
                RecordId = cleanRecordId,
                OriginalFileName = cleanFileName,
                StoredFileName = storedFileName,
                ContentType = cleanContentType,
                SizeBytes = buffered.Length,
                UploadedAtUtc = timeProvider.GetUtcNow()
            };
            dbContext.HouseholdAttachments.Add(attachment);
            await dbContext.SaveChangesAsync(cancellationToken);
            return toResponse(attachment);
        }
        catch
        {
            deleteIfPresent(temporaryPath);
            deleteIfPresent(finalPath);
            throw;
        }
    }

    public async Task<HouseholdAttachmentFile> GetFileAsync(
        Guid id,
        CancellationToken cancellationToken)
    {
        var attachment = await dbContext.HouseholdAttachments
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new HouseholdAttachmentNotFoundException("Attachment was not found.");
        var filePath = getStoredPath(attachment);
        if (!File.Exists(filePath))
        {
            throw new HouseholdAttachmentNotFoundException("The attachment file is no longer available.");
        }

        return new HouseholdAttachmentFile(toResponse(attachment), filePath);
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var attachment = await dbContext.HouseholdAttachments
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new HouseholdAttachmentNotFoundException("Attachment was not found.");
        var filePath = getStoredPath(attachment);

        dbContext.HouseholdAttachments.Remove(attachment);
        await dbContext.SaveChangesAsync(cancellationToken);
        deleteIfPresent(filePath);
    }

    private async Task copyWithLimitAsync(
        Stream source,
        Stream destination,
        CancellationToken cancellationToken)
    {
        var buffer = new byte[64 * 1024];
        long totalBytes = 0;
        while (true)
        {
            var read = await source.ReadAsync(buffer, cancellationToken);
            if (read == 0)
            {
                break;
            }

            totalBytes += read;
            if (totalBytes > MaxFileBytes)
            {
                throw new HouseholdAttachmentTooLargeException("Attachments must be 15 MB or smaller.");
            }
            await destination.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
    }

    private string getStoredPath(HouseholdAttachment attachment)
    {
        var moduleDirectory = Path.Combine(storageRoot, validateModule(attachment.Module));
        return ensureContainedPath(moduleDirectory, attachment.StoredFileName);
    }

    private static string validateModule(string module)
    {
        var clean = module.Trim().ToLowerInvariant();
        if (!AllowedModules.Contains(clean))
        {
            throw new HouseholdAttachmentValidationException(
                "Attachments are supported for warranty, pet, vehicle and inventory records.");
        }
        return clean;
    }

    private static string validateRecordId(string recordId)
    {
        var clean = recordId.Trim();
        if (clean.Length is < 1 or > 128 || clean.Any(char.IsControl))
        {
            throw new HouseholdAttachmentValidationException("A valid record ID is required.");
        }
        return clean;
    }

    private static string validateFileName(string fileName)
    {
        string decoded;
        try
        {
            decoded = Uri.UnescapeDataString(fileName);
        }
        catch (UriFormatException)
        {
            throw new HouseholdAttachmentValidationException("A valid attachment filename is required.");
        }
        var clean = Path.GetFileName(decoded).Trim();
        clean = new string(clean
            .Where(character => !char.IsControl(character)
                && character is not '<' and not '>' and not ':' and not '"' and not '/'
                and not '\\' and not '|' and not '?' and not '*')
            .ToArray());
        if (clean.Length > 180)
        {
            var extension = Path.GetExtension(clean);
            clean = $"{Path.GetFileNameWithoutExtension(clean)[..Math.Max(1, 180 - extension.Length)]}{extension}";
        }
        if (string.IsNullOrWhiteSpace(clean) || clean is "." or "..")
        {
            throw new HouseholdAttachmentValidationException("A valid attachment filename is required.");
        }
        return clean;
    }

    private static string validateContentType(string? contentType)
    {
        var clean = contentType?.Split(';', 2)[0].Trim().ToLowerInvariant();
        if (clean is null || !AllowedContentTypes.ContainsKey(clean))
        {
            throw new HouseholdAttachmentValidationException(
                "Use a PDF, JPEG, PNG, WebP, HEIC or HEIF attachment.");
        }
        return clean;
    }

    private static void validateSignature(string contentType, MemoryStream content)
    {
        Span<byte> header = stackalloc byte[16];
        var length = content.Read(header);
        var matches = contentType switch
        {
            "application/pdf" => length >= 5 && header[..5].SequenceEqual("%PDF-"u8),
            "image/jpeg" => length >= 3 && header[0] == 0xff && header[1] == 0xd8 && header[2] == 0xff,
            "image/png" => length >= 8 && header[..8].SequenceEqual(
                new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }),
            "image/webp" => length >= 12
                && header[..4].SequenceEqual("RIFF"u8)
                && header.Slice(8, 4).SequenceEqual("WEBP"u8),
            "image/heic" or "image/heif" => length >= 12
                && header.Slice(4, 4).SequenceEqual("ftyp"u8)
                && isHeifBrand(header.Slice(8, 4)),
            _ => false
        };
        if (!matches)
        {
            throw new HouseholdAttachmentValidationException(
                "The attachment contents do not match the selected file type.");
        }
    }

    private static bool isHeifBrand(ReadOnlySpan<byte> brand) =>
        brand.SequenceEqual("heic"u8)
        || brand.SequenceEqual("heix"u8)
        || brand.SequenceEqual("hevc"u8)
        || brand.SequenceEqual("hevx"u8)
        || brand.SequenceEqual("heim"u8)
        || brand.SequenceEqual("heis"u8)
        || brand.SequenceEqual("mif1"u8)
        || brand.SequenceEqual("msf1"u8);

    private static string ensureContainedPath(string directory, string fileName)
    {
        var cleanFileName = Path.GetFileName(fileName);
        if (!string.Equals(cleanFileName, fileName, StringComparison.Ordinal))
        {
            throw new HouseholdAttachmentValidationException("The stored attachment path is invalid.");
        }

        var root = Path.GetFullPath(directory);
        var path = Path.GetFullPath(Path.Combine(root, cleanFileName));
        if (!path.StartsWith($"{root}{Path.DirectorySeparatorChar}", StringComparison.OrdinalIgnoreCase))
        {
            throw new HouseholdAttachmentValidationException("The stored attachment path is invalid.");
        }
        return path;
    }

    private static void deleteIfPresent(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // Metadata remains authoritative; a later housekeeping pass can remove orphaned files.
        }
        catch (UnauthorizedAccessException)
        {
            // Do not turn a successful metadata deletion into a failed request.
        }
    }

    private static HouseholdAttachmentResponse toResponse(HouseholdAttachment attachment) => new(
        attachment.Id,
        attachment.Module,
        attachment.RecordId,
        attachment.OriginalFileName,
        attachment.ContentType,
        attachment.SizeBytes,
        attachment.UploadedAtUtc,
        $"/api/attachments/{attachment.Id:D}/content");
}
