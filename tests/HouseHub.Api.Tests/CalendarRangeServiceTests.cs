using HouseHub.Api.Features.Calendar;
using HouseHub.Api.Features.Dashboard;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class CalendarRangeServiceTests
{
    [Fact]
    public async Task RangeUsesInclusiveStartAndExclusiveEnd()
    {
        var start = new DateOnly(2026, 7, 20);
        var end = new DateOnly(2026, 7, 27);
        var lastSync = new DateTimeOffset(2026, 7, 22, 12, 0, 0, TimeSpan.Zero);
        IReadOnlyList<CalendarEventSummary> events =
        [
            createEvent("start", start, 8),
            createEvent("last-visible-day", end.AddDays(-1), 17)
        ];
        IReadOnlyList<FamilyMemberSummary> familyMembers =
        [
            new("alan", "Alan", "#2fa06a", "/demo/family/alan.png")
        ];
        var calendar = new StubCalendarRangeSummaryProvider(new CalendarSummary(
            IntegrationState.Connected,
            true,
            null,
            events,
            0,
            lastSync));
        var service = new CalendarRangeService(
            calendar,
            new StubFamilySummaryProvider(familyMembers));

        var result = await service.GetAsync(start, end, CancellationToken.None);

        Assert.Equal(start, result.StartDateInclusive);
        Assert.Equal(end, result.EndDateExclusive);
        Assert.Equal(start, calendar.RequestedStartDateInclusive);
        Assert.Equal(end, calendar.RequestedEndDateExclusive);
        Assert.Equal(["start", "last-visible-day"], result.Events.Select(item => item.Id));
        Assert.Equal(familyMembers, result.FamilyMembers);
        Assert.Equal(lastSync, result.LastSyncedAt);
        Assert.True(result.IsLiveData);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(43)]
    public async Task InvalidOrExcessiveRangesAreRejected(int dayCount)
    {
        var start = new DateOnly(2026, 7, 20);
        var calendar = new StubCalendarRangeSummaryProvider(new CalendarSummary(
            IntegrationState.Connected,
            true,
            null,
            [],
            0,
            null));
        var service = new CalendarRangeService(calendar, new StubFamilySummaryProvider([]));

        await Assert.ThrowsAsync<CalendarRangeValidationException>(() =>
            service.GetAsync(start, start.AddDays(dayCount), CancellationToken.None));

        Assert.Null(calendar.RequestedStartDateInclusive);
    }

    [Fact]
    public async Task FortyTwoDayMonthGridIsAllowed()
    {
        var start = new DateOnly(2026, 6, 29);
        var end = start.AddDays(CalendarRangeService.MaximumRangeDays);
        var calendar = new StubCalendarRangeSummaryProvider(new CalendarSummary(
            IntegrationState.Connected,
            true,
            null,
            [],
            0,
            null));
        var service = new CalendarRangeService(calendar, new StubFamilySummaryProvider([]));

        var result = await service.GetAsync(start, end, CancellationToken.None);

        Assert.Equal(end, result.EndDateExclusive);
        Assert.Equal(end, calendar.RequestedEndDateExclusive);
    }

    private static CalendarEventSummary createEvent(string id, DateOnly date, int hour) =>
        new(
            id,
            id,
            "Alan",
            "#2fa06a",
            new DateTimeOffset(date.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.Zero),
            null,
            false,
            null,
            null);

    private sealed class StubCalendarRangeSummaryProvider(CalendarSummary summary) : ICalendarRangeSummaryProvider
    {
        public DateOnly? RequestedStartDateInclusive { get; private set; }
        public DateOnly? RequestedEndDateExclusive { get; private set; }

        public Task<CalendarSummary> GetAsync(
            DateOnly startDateInclusive,
            DateOnly endDateExclusive,
            CancellationToken cancellationToken)
        {
            RequestedStartDateInclusive = startDateInclusive;
            RequestedEndDateExclusive = endDateExclusive;
            return Task.FromResult(summary);
        }
    }

    private sealed class StubFamilySummaryProvider(IReadOnlyList<FamilyMemberSummary> familyMembers) : IFamilySummaryProvider
    {
        public Task<IReadOnlyList<FamilyMemberSummary>> GetAsync(CancellationToken cancellationToken) =>
            Task.FromResult(familyMembers);
    }
}
