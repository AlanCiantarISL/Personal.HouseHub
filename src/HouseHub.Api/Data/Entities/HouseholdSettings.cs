namespace HouseHub.Api.Data.Entities;

public sealed class HouseholdSettings
{
    public int Id { get; set; }
    public required string HomeTitle { get; set; }
    public required string Locale { get; set; }
    public required string TimeZone { get; set; }
    public int ParentSessionMinutes { get; set; }
    public bool ShowChores { get; set; } = true;
    public DateTimeOffset UpdatedAtUtc { get; set; }
}
