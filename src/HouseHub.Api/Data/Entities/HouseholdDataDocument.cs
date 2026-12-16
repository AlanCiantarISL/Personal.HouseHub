namespace HouseHub.Api.Data.Entities;

public sealed class HouseholdDataDocument
{
    public string Key { get; set; } = string.Empty;
    public string JsonPayload { get; set; } = "{}";
    public long Revision { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
}
