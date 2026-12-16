using HouseHub.Api.Data;
using HouseHub.Api.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace HouseHub.Api.Features.Medicine;

public enum MedicineExpiryState
{
    None,
    Okay,
    Soon,
    Expired
}

public sealed record MedicineDto(
    Guid Id,
    string Name,
    MedicineStatus Status,
    bool IsHidden,
    string? StrengthOrForm,
    string? Category,
    DateOnly? ManufacturerExpiryDate,
    DateOnly? OpenedDate,
    DateOnly? DiscardAfterDate,
    string? PrescribedFor,
    string? Reason,
    DateOnly? PrescriptionDate,
    string? Dosage,
    string? DoctorInstructions,
    string? StorageLocation,
    string? Barcode,
    string? PhotoUrl,
    string? PrescriptionDocumentUrl,
    DateOnly? EffectiveExpiryDate,
    int? DaysUntilExpiry,
    MedicineExpiryState ExpiryState,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc);

public sealed record MedicineCatalogSnapshot(
    IReadOnlyList<MedicineDto> Items,
    IReadOnlyList<string> Recipients,
    int InStockCount,
    int LowCount,
    int FinishedCount,
    int ExpiringSoonCount,
    int ExpiredCount,
    int HiddenCount);

public sealed record SaveMedicineRequest(
    string Name,
    MedicineStatus Status,
    string? StrengthOrForm,
    string? Category,
    DateOnly? ManufacturerExpiryDate,
    DateOnly? OpenedDate,
    DateOnly? DiscardAfterDate,
    string? PrescribedFor,
    string? Reason,
    DateOnly? PrescriptionDate,
    string? Dosage,
    string? DoctorInstructions,
    string? StorageLocation,
    string? Barcode);

public sealed record UpdateMedicineStatusRequest(MedicineStatus Status);
public sealed record UpdateMedicineHiddenRequest(bool Hidden);

public sealed record MedicinePhotoStorageOptions(string RootPath);

public interface IMedicineService
{
    Task<MedicineCatalogSnapshot> GetCatalogAsync(CancellationToken cancellationToken);
    Task<MedicineDto?> GetAsync(Guid id, CancellationToken cancellationToken);
    Task<MedicineDto> CreateAsync(SaveMedicineRequest request, CancellationToken cancellationToken);
    Task<MedicineDto> UpdateAsync(Guid id, SaveMedicineRequest request, CancellationToken cancellationToken);
    Task<MedicineDto> UpdateStatusAsync(Guid id, MedicineStatus status, CancellationToken cancellationToken);
    Task<MedicineDto> UpdateHiddenAsync(Guid id, bool hidden, CancellationToken cancellationToken);
    Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken);
    Task<MedicineDto> UpdatePhotoAsync(
        Guid id,
        Stream content,
        string? contentType,
        long? contentLength,
        CancellationToken cancellationToken);
    Task<MedicineDto> DeletePhotoAsync(Guid id, CancellationToken cancellationToken);
    Task<MedicineDto> UpdatePrescriptionAsync(
        Guid id,
        Stream content,
        string? contentType,
        long? contentLength,
        CancellationToken cancellationToken);
    Task<MedicineDto> DeletePrescriptionAsync(Guid id, CancellationToken cancellationToken);
}

public sealed class MedicineValidationException(IReadOnlyDictionary<string, string[]> errors)
    : Exception("The medicine details were not valid.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;
}

public sealed class MedicinePhotoTooLargeException()
    : Exception("Medicine photos must be no larger than 8 MB.");

public sealed class MedicinePrescriptionTooLargeException()
    : Exception("Prescription attachments must be no larger than 12 MB.");

public sealed class MedicineNotFoundException(Guid id)
    : Exception($"Medicine '{id}' was not found.");

public sealed class MedicineService(
    HouseHubDbContext dbContext,
    TimeProvider timeProvider,
    MedicinePhotoStorageOptions photoStorage) : IMedicineService
{
    private const long MaximumPhotoBytes = 8 * 1024 * 1024;
    private const long MaximumPrescriptionBytes = 12 * 1024 * 1024;
    private const string PhotoUrlPrefix = "/uploads/medicines/";

    public async Task<MedicineCatalogSnapshot> GetCatalogAsync(CancellationToken cancellationToken)
    {
        var medicines = await dbContext.Medicines
            .AsNoTracking()
            .OrderBy(medicine => medicine.Name)
            .ThenBy(medicine => medicine.Id)
            .ToListAsync(cancellationToken);
        var today = getToday();
        var items = medicines.Select(medicine => map(medicine, today)).ToList();
        var activeItems = items.Where(item => !item.IsHidden && item.Status != MedicineStatus.Finished).ToList();
        var recipients = medicines
            .SelectMany(medicine => splitRecipients(medicine.PrescribedFor))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(recipient => recipient, StringComparer.OrdinalIgnoreCase)
            .ToList();

        return new MedicineCatalogSnapshot(
            items,
            recipients,
            items.Count(item => !item.IsHidden && item.Status == MedicineStatus.InStock),
            items.Count(item => !item.IsHidden && item.Status == MedicineStatus.Low),
            items.Count(item => !item.IsHidden && item.Status == MedicineStatus.Finished),
            activeItems.Count(item => item.ExpiryState == MedicineExpiryState.Soon),
            activeItems.Count(item => item.ExpiryState == MedicineExpiryState.Expired),
            items.Count(item => item.IsHidden));
    }

    public async Task<MedicineDto?> GetAsync(Guid id, CancellationToken cancellationToken)
    {
        var medicine = await dbContext.Medicines.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        return medicine is null ? null : map(medicine, getToday());
    }

    public async Task<MedicineDto> CreateAsync(
        SaveMedicineRequest request,
        CancellationToken cancellationToken)
    {
        validate(request);
        var now = timeProvider.GetUtcNow();
        var medicine = new Data.Entities.Medicine
        {
            Id = Guid.NewGuid(),
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        apply(medicine, request);
        dbContext.Medicines.Add(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> UpdateAsync(
        Guid id,
        SaveMedicineRequest request,
        CancellationToken cancellationToken)
    {
        validate(request);
        var medicine = await getRequiredAsync(id, cancellationToken);
        apply(medicine, request);
        touch(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> UpdateStatusAsync(
        Guid id,
        MedicineStatus status,
        CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(status))
        {
            throw validationError("status", "Status must be InStock, Low, or Finished.");
        }

        var medicine = await getRequiredAsync(id, cancellationToken);
        medicine.Status = status;
        touch(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> UpdateHiddenAsync(Guid id, bool hidden, CancellationToken cancellationToken)
    {
        var medicine = await getRequiredAsync(id, cancellationToken);
        medicine.IsHidden = hidden;
        touch(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        return map(medicine, getToday());
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var medicine = await dbContext.Medicines.FindAsync([id], cancellationToken);
        if (medicine is null)
        {
            return false;
        }

        var photoUrl = medicine.PhotoUrl;
        var prescriptionUrl = medicine.PrescriptionDocumentUrl;
        dbContext.Medicines.Remove(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        deleteStoredPhoto(photoUrl);
        deleteStoredPhoto(prescriptionUrl);
        return true;
    }

    public async Task<MedicineDto> UpdatePhotoAsync(
        Guid id,
        Stream content,
        string? contentType,
        long? contentLength,
        CancellationToken cancellationToken)
    {
        var extension = getPhotoExtension(contentType);
        if (contentLength is > MaximumPhotoBytes)
        {
            throw new MedicinePhotoTooLargeException();
        }

        var medicine = await getRequiredAsync(id, cancellationToken);
        Directory.CreateDirectory(photoStorage.RootPath);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var filePath = Path.Combine(photoStorage.RootPath, fileName);
        var oldPhotoUrl = medicine.PhotoUrl;

        try
        {
            await writePhotoAsync(content, filePath, cancellationToken);
            if (!hasExpectedFileSignature(filePath, extension))
            {
                throw validationError("photo", "The uploaded file does not match its image type.");
            }

            medicine.PhotoUrl = $"{PhotoUrlPrefix}{fileName}";
            touch(medicine);
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            tryDeleteFile(filePath);
            throw;
        }

        deleteStoredPhoto(oldPhotoUrl);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> DeletePhotoAsync(Guid id, CancellationToken cancellationToken)
    {
        var medicine = await getRequiredAsync(id, cancellationToken);
        var photoUrl = medicine.PhotoUrl;
        medicine.PhotoUrl = null;
        touch(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        deleteStoredPhoto(photoUrl);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> UpdatePrescriptionAsync(
        Guid id,
        Stream content,
        string? contentType,
        long? contentLength,
        CancellationToken cancellationToken)
    {
        var extension = getPrescriptionExtension(contentType);
        if (contentLength is > MaximumPrescriptionBytes)
        {
            throw new MedicinePrescriptionTooLargeException();
        }

        var medicine = await getRequiredAsync(id, cancellationToken);
        Directory.CreateDirectory(photoStorage.RootPath);
        var fileName = $"{Guid.NewGuid():N}-prescription{extension}";
        var filePath = Path.Combine(photoStorage.RootPath, fileName);
        var oldUrl = medicine.PrescriptionDocumentUrl;

        try
        {
            await writePrescriptionAsync(content, filePath, cancellationToken);
            if (!hasExpectedFileSignature(filePath, extension))
            {
                throw validationError("prescription", "The uploaded file does not match its image or PDF type.");
            }

            medicine.PrescriptionDocumentUrl = $"{PhotoUrlPrefix}{fileName}";
            touch(medicine);
            await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            tryDeleteFile(filePath);
            throw;
        }

        deleteStoredPhoto(oldUrl);
        return map(medicine, getToday());
    }

    public async Task<MedicineDto> DeletePrescriptionAsync(Guid id, CancellationToken cancellationToken)
    {
        var medicine = await getRequiredAsync(id, cancellationToken);
        var documentUrl = medicine.PrescriptionDocumentUrl;
        medicine.PrescriptionDocumentUrl = null;
        touch(medicine);
        await dbContext.SaveChangesAsync(cancellationToken);
        deleteStoredPhoto(documentUrl);
        return map(medicine, getToday());
    }

    private async Task<Data.Entities.Medicine> getRequiredAsync(Guid id, CancellationToken cancellationToken) =>
        await dbContext.Medicines.FindAsync([id], cancellationToken)
        ?? throw new MedicineNotFoundException(id);

    // Keep an edit distinguishable even if two devices save inside the same clock tick.
    private void touch(Data.Entities.Medicine medicine)
    {
        var now = timeProvider.GetUtcNow();
        medicine.UpdatedAtUtc = now > medicine.UpdatedAtUtc ? now : medicine.UpdatedAtUtc.AddTicks(1);
    }

    private static void apply(Data.Entities.Medicine medicine, SaveMedicineRequest request)
    {
        medicine.Name = request.Name.Trim();
        medicine.Status = request.Status;
        medicine.StrengthOrForm = normalizeOptional(request.StrengthOrForm);
        medicine.Category = normalizeOptional(request.Category);
        medicine.ManufacturerExpiryDate = request.ManufacturerExpiryDate;
        medicine.OpenedDate = request.OpenedDate;
        medicine.DiscardAfterDate = request.DiscardAfterDate;
        medicine.PrescribedFor = normalizeOptional(request.PrescribedFor);
        medicine.Reason = normalizeOptional(request.Reason);
        medicine.PrescriptionDate = request.PrescriptionDate;
        medicine.Dosage = normalizeOptional(request.Dosage);
        medicine.DoctorInstructions = normalizeOptional(request.DoctorInstructions);
        medicine.StorageLocation = normalizeOptional(request.StorageLocation);
        medicine.Barcode = normalizeOptional(request.Barcode);
    }

    private void validate(SaveMedicineRequest request)
    {
        var errors = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        validateRequiredText(errors, "name", request.Name, 160);
        validateOptionalText(errors, "strengthOrForm", request.StrengthOrForm, 120);
        validateOptionalText(errors, "category", request.Category, 80);
        validateOptionalText(errors, "prescribedFor", request.PrescribedFor, 80);
        validateOptionalText(errors, "reason", request.Reason, 500);
        validateOptionalText(errors, "dosage", request.Dosage, 500);
        validateOptionalText(errors, "doctorInstructions", request.DoctorInstructions, 4000);
        validateOptionalText(errors, "storageLocation", request.StorageLocation, 160);
        validateOptionalText(errors, "barcode", request.Barcode, 128);

        if (!Enum.IsDefined(request.Status))
        {
            addError(errors, "status", "Status must be InStock, Low, or Finished.");
        }

        validateDate(errors, "manufacturerExpiryDate", request.ManufacturerExpiryDate);
        validateDate(errors, "openedDate", request.OpenedDate);
        validateDate(errors, "discardAfterDate", request.DiscardAfterDate);
        validateDate(errors, "prescriptionDate", request.PrescriptionDate);

        var today = getToday();
        if (request.OpenedDate > today)
        {
            addError(errors, "openedDate", "Opened date cannot be in the future.");
        }

        if (request.PrescriptionDate > today)
        {
            addError(errors, "prescriptionDate", "Prescription date cannot be in the future.");
        }

        if (request.OpenedDate is not null
            && request.DiscardAfterDate is not null
            && request.DiscardAfterDate < request.OpenedDate)
        {
            addError(errors, "discardAfterDate", "Discard-after date cannot be before the opened date.");
        }

        if (errors.Count > 0)
        {
            throw new MedicineValidationException(errors.ToDictionary(error => error.Key, error => error.Value.ToArray()));
        }
    }

    private static MedicineDto map(Data.Entities.Medicine medicine, DateOnly today)
    {
        var effectiveExpiry = getEffectiveExpiry(medicine.ManufacturerExpiryDate, medicine.DiscardAfterDate);
        var daysUntilExpiry = effectiveExpiry?.DayNumber - today.DayNumber;
        var expiryState = daysUntilExpiry switch
        {
            null => MedicineExpiryState.None,
            < 0 => MedicineExpiryState.Expired,
            <= 30 => MedicineExpiryState.Soon,
            _ => MedicineExpiryState.Okay
        };

        return new MedicineDto(
            medicine.Id,
            medicine.Name,
            medicine.Status,
            medicine.IsHidden,
            medicine.StrengthOrForm,
            medicine.Category,
            medicine.ManufacturerExpiryDate,
            medicine.OpenedDate,
            medicine.DiscardAfterDate,
            medicine.PrescribedFor,
            medicine.Reason,
            medicine.PrescriptionDate,
            medicine.Dosage,
            medicine.DoctorInstructions,
            medicine.StorageLocation,
            medicine.Barcode,
            medicine.PhotoUrl,
            medicine.PrescriptionDocumentUrl,
            effectiveExpiry,
            daysUntilExpiry,
            expiryState,
            medicine.CreatedAtUtc,
            medicine.UpdatedAtUtc);
    }

    private static DateOnly? getEffectiveExpiry(DateOnly? manufacturerExpiryDate, DateOnly? discardAfterDate)
    {
        if (manufacturerExpiryDate is null)
        {
            return discardAfterDate;
        }

        if (discardAfterDate is null)
        {
            return manufacturerExpiryDate;
        }

        return manufacturerExpiryDate < discardAfterDate ? manufacturerExpiryDate : discardAfterDate;
    }

    private DateOnly getToday() => DateOnly.FromDateTime(timeProvider.GetLocalNow().DateTime);

    private static string getPhotoExtension(string? contentType) => contentType?.ToLowerInvariant() switch
    {
        "image/jpeg" => ".jpg",
        "image/png" => ".png",
        "image/webp" => ".webp",
        _ => throw validationError("photo", "Photo type must be JPEG, PNG, or WebP.")
    };

    private static string getPrescriptionExtension(string? contentType) => contentType?.ToLowerInvariant() switch
    {
        "image/jpeg" => ".jpg",
        "image/png" => ".png",
        "image/webp" => ".webp",
        "application/pdf" => ".pdf",
        _ => throw validationError("prescription", "Prescription type must be JPEG, PNG, WebP, or PDF.")
    };

    private static async Task writePhotoAsync(
        Stream source,
        string destinationPath,
        CancellationToken cancellationToken)
    {
        await using var destination = new FileStream(
            destinationPath,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            81920,
            FileOptions.Asynchronous);
        var buffer = new byte[81920];
        long totalBytes = 0;

        while (true)
        {
            var bytesRead = await source.ReadAsync(buffer, cancellationToken);
            if (bytesRead == 0)
            {
                break;
            }

            totalBytes += bytesRead;
            if (totalBytes > MaximumPhotoBytes)
            {
                throw new MedicinePhotoTooLargeException();
            }

            await destination.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
        }

        if (totalBytes == 0)
        {
            throw validationError("photo", "Photo content cannot be empty.");
        }
    }

    private static bool hasExpectedFileSignature(string path, string extension)
    {
        Span<byte> signature = stackalloc byte[12];
        using var stream = File.OpenRead(path);
        var bytesRead = stream.Read(signature);

        return extension switch
        {
            ".jpg" => bytesRead >= 3 && signature[0] == 0xff && signature[1] == 0xd8 && signature[2] == 0xff,
            ".png" => bytesRead >= 8
                && signature[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }),
            ".webp" => bytesRead >= 12
                && signature[..4].SequenceEqual("RIFF"u8)
                && signature[8..12].SequenceEqual("WEBP"u8),
            ".pdf" => bytesRead >= 5 && signature[..5].SequenceEqual("%PDF-"u8),
            _ => false
        };
    }

    private static async Task writePrescriptionAsync(
        Stream source,
        string destinationPath,
        CancellationToken cancellationToken)
    {
        await using var destination = new FileStream(
            destinationPath,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            81920,
            FileOptions.Asynchronous);
        var buffer = new byte[81920];
        long totalBytes = 0;

        while (true)
        {
            var bytesRead = await source.ReadAsync(buffer, cancellationToken);
            if (bytesRead == 0)
            {
                break;
            }

            totalBytes += bytesRead;
            if (totalBytes > MaximumPrescriptionBytes)
            {
                throw new MedicinePrescriptionTooLargeException();
            }

            await destination.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
        }

        if (totalBytes == 0)
        {
            throw validationError("prescription", "Prescription content cannot be empty.");
        }
    }

    private void deleteStoredPhoto(string? photoUrl)
    {
        if (string.IsNullOrWhiteSpace(photoUrl)
            || !photoUrl.StartsWith(PhotoUrlPrefix, StringComparison.Ordinal))
        {
            return;
        }

        var fileName = photoUrl[PhotoUrlPrefix.Length..];
        if (!string.Equals(fileName, Path.GetFileName(fileName), StringComparison.Ordinal))
        {
            return;
        }

        tryDeleteFile(Path.Combine(photoStorage.RootPath, fileName));
    }

    private static void tryDeleteFile(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // A failed cleanup should not undo an otherwise valid medicine update.
        }
        catch (UnauthorizedAccessException)
        {
            // A failed cleanup should not undo an otherwise valid medicine update.
        }
    }

    private static void validateRequiredText(
        IDictionary<string, List<string>> errors,
        string key,
        string? value,
        int maximumLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            addError(errors, key, "Name is required.");
            return;
        }

        validateOptionalText(errors, key, value, maximumLength);
    }

    private static void validateOptionalText(
        IDictionary<string, List<string>> errors,
        string key,
        string? value,
        int maximumLength)
    {
        if (value?.Trim().Length > maximumLength)
        {
            addError(errors, key, $"Must be {maximumLength} characters or fewer.");
        }
    }

    private static void validateDate(
        IDictionary<string, List<string>> errors,
        string key,
        DateOnly? value)
    {
        if (value is not null && (value.Value.Year < 1900 || value.Value.Year > 2200))
        {
            addError(errors, key, "Date must be between 1900 and 2200.");
        }
    }

    private static void addError(IDictionary<string, List<string>> errors, string key, string message)
    {
        if (!errors.TryGetValue(key, out var messages))
        {
            messages = [];
            errors[key] = messages;
        }

        messages.Add(message);
    }

    private static MedicineValidationException validationError(string key, string message) =>
        new(new Dictionary<string, string[]> { [key] = [message] });

    private static string? normalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static IEnumerable<string> splitRecipients(string? value) =>
        string.IsNullOrWhiteSpace(value)
            ? []
            : value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
}
