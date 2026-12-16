using HouseHub.Api.Features.Dashboard;

namespace HouseHub.Api.Features.Calendar;

public sealed record CalendarRangeSnapshot(
    DateOnly StartDateInclusive,
    DateOnly EndDateExclusive,
    IntegrationState State,
    bool IsLiveData,
    string? Message,
    IReadOnlyList<CalendarEventSummary> Events,
    IReadOnlyList<FamilyMemberSummary> FamilyMembers,
    DateTimeOffset? LastSyncedAt);

public interface ICalendarRangeService
{
    Task<CalendarRangeSnapshot> GetAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken);
}

public sealed class CalendarRangeService(
    ICalendarRangeSummaryProvider calendar,
    IFamilySummaryProvider family) : ICalendarRangeService
{
    public const int MaximumRangeDays = 42;

    public async Task<CalendarRangeSnapshot> GetAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken)
    {
        validateRange(startDateInclusive, endDateExclusive);

        // Both providers can use the same scoped EF Core context, so keep them sequential.
        var summary = await calendar.GetAsync(startDateInclusive, endDateExclusive, cancellationToken);
        var familyMembers = await family.GetAsync(cancellationToken);

        return new CalendarRangeSnapshot(
            startDateInclusive,
            endDateExclusive,
            summary.State,
            summary.IsLiveData,
            summary.Message,
            summary.Events,
            familyMembers,
            summary.LastSyncedAt);
    }

    private static void validateRange(DateOnly startDateInclusive, DateOnly endDateExclusive)
    {
        var dayCount = endDateExclusive.DayNumber - startDateInclusive.DayNumber;
        if (dayCount < 1)
        {
            throw new CalendarRangeValidationException("The end date must be after the start date.");
        }

        if (dayCount > MaximumRangeDays)
        {
            throw new CalendarRangeValidationException(
                $"Calendar ranges can include at most {MaximumRangeDays} days.");
        }
    }
}

public sealed class CalendarRangeValidationException(string message) : Exception(message);
