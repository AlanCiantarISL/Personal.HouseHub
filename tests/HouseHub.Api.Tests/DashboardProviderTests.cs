using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.GoogleCalendar;
using HouseHub.Api.Features.HomeAssistant;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class DashboardProviderTests
{
    [Fact]
    public async Task CalendarWithoutGoogleIsExplicitlyNotConfigured()
    {
        var provider = new CalendarSummaryProvider(new NotConnectedGoogleCalendarService());
        var today = DateOnly.FromDateTime(TimeProvider.System.GetLocalNow().Date);

        var summary = await provider.GetAsync(today, CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, summary.State);
        Assert.False(summary.IsLiveData);
        Assert.Empty(summary.Events);
    }

    [Fact]
    public async Task KitchenProviderNeverInventsStock()
    {
        var provider = new KitchenCheckProvider();

        var summary = await provider.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, summary.State);
        Assert.Empty(summary.Items);
        Assert.Equal(0, summary.LowItemCount);
    }

    [Fact]
    public async Task WeatherWithoutHomeAssistantIsExplicitlyNotConfigured()
    {
        var provider = new WeatherSummaryProvider(new NotConfiguredWeatherClient());

        var summary = await provider.GetCurrentAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, summary.State);
        Assert.Empty(summary.Forecast);
        Assert.False(summary.IsLiveData);
    }

    [Fact]
    public async Task ConnectedGoogleCalendarReplacesCalendarPreviewData()
    {
        var googleCalendar = new ConnectedGoogleCalendarService();
        var provider = new CalendarSummaryProvider(googleCalendar);
        var date = DateOnly.FromDateTime(TimeProvider.System.GetLocalNow().Date);

        var summary = await provider.GetAsync(date, CancellationToken.None);

        Assert.True(summary.IsLiveData);
        Assert.Single(summary.Events);
        Assert.Equal("Real Google event", summary.Events[0].Title);
    }

    [Fact]
    public async Task CalendarRangeUsesOneRangeRequestInsteadOfDailyRequests()
    {
        var googleCalendar = new ConnectedGoogleCalendarService();
        var provider = new CalendarSummaryProvider(googleCalendar);
        var start = new DateOnly(2026, 6, 29);
        var end = start.AddDays(42);

        var summary = await provider.GetAsync(start, end, CancellationToken.None);

        Assert.True(summary.IsLiveData);
        Assert.Single(summary.Events);
        Assert.Equal(1, googleCalendar.RangeRequestCount);
        Assert.Equal(0, googleCalendar.DayRequestCount);
    }

    [Fact]
    public async Task ConnectedCalendarProfilePictureFlowsToDashboardFamily()
    {
        var provider = new FamilySummaryProvider(new ConnectedGoogleCalendarService());

        var family = await provider.GetAsync(CancellationToken.None);

        var yanica = Assert.Single(family);
        Assert.Equal("Yanica", yanica.Name);
        Assert.Equal("/demo/family/yanica.png", yanica.AvatarUrl);
    }

    private sealed class NotConfiguredWeatherClient : IHomeAssistantWeatherClient
    {
        public Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken) =>
            Task.FromResult(new WeatherSummary(
                IntegrationState.NotConfigured,
                "Not configured.",
                false,
                null,
                null,
                null,
                null,
                null,
                null,
                []));
    }

    private sealed class NotConnectedGoogleCalendarService : IGoogleCalendarService
    {
        public Task<GoogleCalendarStatus> GetStatusAsync(CancellationToken cancellationToken) =>
            Task.FromResult(new GoogleCalendarStatus(false, false, null, null, null, []));

        public string CreateAuthorizationUrl() => throw new NotSupportedException();
        public Task CompleteAuthorizationAsync(string code, string state, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task UpdateSourcesAsync(UpdateGoogleCalendarSourcesRequest update, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DisconnectAsync(CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyList<GoogleCalendarSourceSummary>> GetEnabledSourcesAsync(CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<GoogleCalendarDay> GetDayAsync(DateOnly date, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<GoogleCalendarRange> GetRangeAsync(DateOnly startDateInclusive, DateOnly endDateExclusive, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<CreatedGoogleCalendarEvent> CreateEventAsync(CreateGoogleCalendarEventRequest request, CancellationToken cancellationToken) => throw new NotSupportedException();
        public string GetSettingsRedirectUrl(bool connected, string? error = null) => throw new NotSupportedException();
    }

    private sealed class ConnectedGoogleCalendarService : IGoogleCalendarService
    {
        public int DayRequestCount { get; private set; }
        public int RangeRequestCount { get; private set; }

        public Task<GoogleCalendarStatus> GetStatusAsync(CancellationToken cancellationToken) =>
            Task.FromResult(new GoogleCalendarStatus(true, true, "family@example.com", null, DateTimeOffset.UtcNow, []));

        public Task<GoogleCalendarDay> GetDayAsync(DateOnly date, CancellationToken cancellationToken)
        {
            DayRequestCount++;
            IReadOnlyList<GoogleCalendarEvent> events =
            [
                new(
                    "google-test",
                    "Real Google event",
                    "Family",
                    "#3978a6",
                    new DateTimeOffset(date.ToDateTime(new TimeOnly(9, 0)), TimeSpan.Zero),
                    null,
                    false,
                    null,
                    null)
            ];
            return Task.FromResult(new GoogleCalendarDay(events, 0, DateTimeOffset.UtcNow));
        }

        public Task<GoogleCalendarRange> GetRangeAsync(
            DateOnly startDateInclusive,
            DateOnly endDateExclusive,
            CancellationToken cancellationToken)
        {
            RangeRequestCount++;
            IReadOnlyList<GoogleCalendarEvent> events =
            [
                new(
                    "google-range-test",
                    "Real Google range event",
                    "Family",
                    "#3978a6",
                    new DateTimeOffset(startDateInclusive.ToDateTime(new TimeOnly(9, 0)), TimeSpan.Zero),
                    null,
                    false,
                    null,
                    null)
            ];
            return Task.FromResult(new GoogleCalendarRange(
                startDateInclusive,
                endDateExclusive,
                events,
                DateTimeOffset.UtcNow));
        }

        public string CreateAuthorizationUrl() => throw new NotSupportedException();
        public Task CompleteAuthorizationAsync(string code, string state, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task UpdateSourcesAsync(UpdateGoogleCalendarSourcesRequest update, CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task DisconnectAsync(CancellationToken cancellationToken) => throw new NotSupportedException();
        public Task<IReadOnlyList<GoogleCalendarSourceSummary>> GetEnabledSourcesAsync(CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<GoogleCalendarSourceSummary>>(
            [
                new(10, "Personal", "Yanica", "#8a5cd1", null, "owner", true, true),
                new(11, "Office", "Yanica", "#8a5cd1", "/demo/family/yanica.png", "reader", false, true)
            ]);
        public Task<CreatedGoogleCalendarEvent> CreateEventAsync(CreateGoogleCalendarEventRequest request, CancellationToken cancellationToken) => throw new NotSupportedException();
        public string GetSettingsRedirectUrl(bool connected, string? error = null) => throw new NotSupportedException();
    }
}
