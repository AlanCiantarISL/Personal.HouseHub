namespace HouseHub.Api.Data.Entities;

public sealed class GoogleCalendarConnection
{
    public int Id { get; set; }
    public string EncryptedRefreshToken { get; set; } = string.Empty;
    public string? AccountLabel { get; set; }
    public DateTimeOffset ConnectedAtUtc { get; set; }
    public DateTimeOffset? LastSuccessfulSyncAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
}
