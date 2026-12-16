namespace HouseHub.Api.Data.Entities;

public sealed class HouseholdAttachment
{
    public Guid Id { get; set; }
    public string Module { get; set; } = string.Empty;
    public string RecordId { get; set; } = string.Empty;
    public string OriginalFileName { get; set; } = string.Empty;
    public string StoredFileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public DateTimeOffset UploadedAtUtc { get; set; }
}
