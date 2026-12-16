using HouseHub.Api.Features.Calendar;
using HouseHub.Api.Features.Dashboard;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class CalendarDayServiceTests
{
    [Fact]
    public async Task SelectedDayReturnsEveryEventAndFamilyProfile()
    {
        var date = new DateOnly(2026, 7, 23);
        var lastSync = new DateTimeOffset(2026, 7, 22, 16, 30, 0, TimeSpan.Zero);
        IReadOnlyList<CalendarEventSummary> events =
        [
            createEvent("event-1", "Breakfast", "Alan", date, 7),
            createEvent("event-2", "School run", "Alan", date, 8),
            createEvent("event-3", "Appointment", "Alan", date, 9),
            createEvent("event-4", "Lunch", "Alan", date, 12),
            createEvent("event-5", "Swimming", "Jamie", date, 15)
        ];
        IReadOnlyList<FamilyMemberSummary> familyMembers =
        [
            new("alan", "Alan", "#2fa06a", "/demo/family/alan.png"),
            new("jamie", "Jamie", "#2f8fd6", "/demo/family/jamie.png")
        ];
        var calendarProvider = new StubCalendarSummaryProvider(new CalendarSummary(
            IntegrationState.Connected,
            true,
            null,
            events,
            2,
            lastSync));
        var service = new CalendarDayService(
            calendarProvider,
            new StubFamilySummaryProvider(familyMembers));

        var result = await service.GetAsync(date, CancellationToken.None);

        Assert.Equal(date, result.Date);
        Assert.Equal(IntegrationState.Connected, result.State);
        Assert.True(result.IsLiveData);
        Assert.Null(result.Message);
        Assert.Equal(lastSync, result.LastSyncedAt);
        Assert.Equal(5, result.Events.Count);
        Assert.Equal(["event-1", "event-2", "event-3", "event-4", "event-5"], result.Events.Select(item => item.Id));
        Assert.Equal("/demo/family/alan.png", result.FamilyMembers.Single(item => item.Name == "Alan").AvatarUrl);
        Assert.Equal(date, calendarProvider.RequestedDate);
    }

    [Fact]
    public async Task UnavailableIntegrationDetailsFlowToSelectedDay()
    {
        var date = new DateOnly(2026, 7, 24);
        var lastSync = new DateTimeOffset(2026, 7, 23, 18, 0, 0, TimeSpan.Zero);
        var service = new CalendarDayService(
            new StubCalendarSummaryProvider(new CalendarSummary(
                IntegrationState.Unavailable,
                true,
                "Google Calendar could not be refreshed.",
                [],
                0,
                lastSync)),
            new StubFamilySummaryProvider([]));

        var result = await service.GetAsync(date, CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, result.State);
        Assert.True(result.IsLiveData);
        Assert.Equal("Google Calendar could not be refreshed.", result.Message);
        Assert.Empty(result.Events);
        Assert.Equal(lastSync, result.LastSyncedAt);
    }

    private static CalendarEventSummary createEvent(
        string id,
        string title,
        string familyMember,
        DateOnly date,
        int hour) =>
        new(
            id,
            title,
            familyMember,
            "#2fa06a",
            new DateTimeOffset(date.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.Zero),
            null,
            false,
            null,
            null);

    private sealed class StubCalendarSummaryProvider(CalendarSummary summary) : ICalendarSummaryProvider
    {
        public DateOnly? RequestedDate { get; private set; }

        public Task<CalendarSummary> GetAsync(DateOnly date, CancellationToken cancellationToken)
        {
            RequestedDate = date;
            return Task.FromResult(summary);
        }
    }

    private sealed class StubFamilySummaryProvider(IReadOnlyList<FamilyMemberSummary> familyMembers) : IFamilySummaryProvider
    {
        public Task<IReadOnlyList<FamilyMemberSummary>> GetAsync(CancellationToken cancellationToken) =>
            Task.FromResult(familyMembers);
    }
}
