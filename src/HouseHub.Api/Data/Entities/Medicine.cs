namespace HouseHub.Api.Data.Entities;

public enum MedicineStatus
{
    InStock,
    Low,
    Finished
}

public sealed class Medicine
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public MedicineStatus Status { get; set; } = MedicineStatus.InStock;
    public bool IsHidden { get; set; }
    public string? StrengthOrForm { get; set; }
    public string? Category { get; set; }
    public DateOnly? ManufacturerExpiryDate { get; set; }
    public DateOnly? OpenedDate { get; set; }
    public DateOnly? DiscardAfterDate { get; set; }
    public string? PrescribedFor { get; set; }
    public string? Reason { get; set; }
    public DateOnly? PrescriptionDate { get; set; }
    public string? Dosage { get; set; }
    public string? DoctorInstructions { get; set; }
    public string? StorageLocation { get; set; }
    public string? Barcode { get; set; }
    public string? PhotoUrl { get; set; }
    public string? PrescriptionDocumentUrl { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
}
