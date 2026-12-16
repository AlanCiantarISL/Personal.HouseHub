namespace HouseHub.Api.Data.Entities;

public sealed class GoogleCalendarSource
{
    public int Id { get; set; }
    public string CalendarId { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string FamilyMemberName { get; set; } = string.Empty;
    public string Colour { get; set; } = "#3978a6";
    public string? AvatarUrl { get; set; }
    public string AccessRole { get; set; } = "reader";
    public bool IsPrimary { get; set; }
    public bool Enabled { get; set; }
}
