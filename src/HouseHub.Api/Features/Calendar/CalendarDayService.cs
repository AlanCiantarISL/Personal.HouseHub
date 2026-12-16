using HouseHub.Api.Features.Dashboard;

namespace HouseHub.Api.Features.Calendar;

public sealed record CalendarDaySnapshot(
    DateOnly Date,
    IntegrationState State,
    bool IsLiveData,
    string? Message,
    IReadOnlyList<CalendarEventSummary> Events,
    IReadOnlyList<FamilyMemberSummary> FamilyMembers,
    DateTimeOffset? LastSyncedAt);

public interface ICalendarDayService
{
    Task<CalendarDaySnapshot> GetAsync(DateOnly date, CancellationToken cancellationToken);
}

public sealed class CalendarDayService(
    ICalendarSummaryProvider calendar,
    IFamilySummaryProvider family) : ICalendarDayService
{
    public async Task<CalendarDaySnapshot> GetAsync(DateOnly date, CancellationToken cancellationToken)
    {
        // These providers can share the scoped EF Core context through the Google integration,
        // so keep the calls sequential rather than running them concurrently.
        var summary = await calendar.GetAsync(date, cancellationToken);
        var familyMembers = await family.GetAsync(cancellationToken);

        return new CalendarDaySnapshot(
            date,
            summary.State,
            summary.IsLiveData,
            summary.Message,
            summary.Events,
            familyMembers,
            summary.LastSyncedAt);
    }
}
