namespace HouseHub.Api.Features.Dashboard;

public sealed record DashboardSnapshot(
    DateOnly Date,
    string Greeting,
    IReadOnlyList<FamilyMemberSummary> FamilyMembers,
    CalendarSummary Today,
    CalendarSummary Tomorrow,
    WeatherSummary Weather,
    VehicleSummary Vehicle,
    KitchenCheckSummary KitchenCheck,
    IReadOnlyList<AttentionItem> NeedsAttention);

public sealed record FamilyMemberSummary(
    string Id,
    string Name,
    string Colour,
    string? AvatarUrl);

public sealed record CalendarSummary(
    IntegrationState State,
    bool IsLiveData,
    string? Message,
    IReadOnlyList<CalendarEventSummary> Events,
    int AdditionalEventCount,
    DateTimeOffset? LastSyncedAt);

public sealed record CalendarEventSummary(
    string Id,
    string Title,
    string FamilyMember,
    string Colour,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    string? Location,
    string? Description);

public sealed record WeatherSummary(
    IntegrationState State,
    string? Message,
    bool IsLiveData,
    int? TemperatureC,
    string? Condition,
    int? HighC,
    int? LowC,
    int? RainChancePercent,
    string? Location,
    IReadOnlyList<WeatherForecastDaySummary> Forecast);

public sealed record WeatherForecastDaySummary(
    DateOnly Date,
    string Condition,
    int HighC,
    int LowC,
    int? RainChancePercent);

public sealed record VehicleSummary(
    IntegrationState State,
    string? Message,
    string DisplayName,
    int? BatteryPercentage,
    int? RangeKm,
    string? ChargingState,
    bool? IsPluggedIn,
    string? ClimateState,
    DateTimeOffset? LastUpdatedAt,
    bool CanStartClimate,
    bool CanStopClimate);

public sealed record KitchenCheckSummary(
    IntegrationState State,
    string? Message,
    IReadOnlyList<KitchenCheckItem> Items,
    int LowItemCount);

public sealed record KitchenCheckItem(
    string Id,
    string Name,
    int? Quantity,
    string Status,
    string? ImageUrl);

public sealed record AttentionItem(
    string Id,
    string Kind,
    string Title,
    string Detail,
    string Severity,
    string? Destination);

public enum IntegrationState
{
    Connected,
    NotConfigured,
    Unavailable
}
