using HouseHub.Api.Features.GoogleCalendar;
using HouseHub.Api.Features.HomeAssistant;

namespace HouseHub.Api.Features.Dashboard;

public sealed class FamilySummaryProvider(
    IGoogleCalendarService googleCalendar) : IFamilySummaryProvider
{
    public async Task<IReadOnlyList<FamilyMemberSummary>> GetAsync(CancellationToken cancellationToken)
    {
        var status = await googleCalendar.GetStatusAsync(cancellationToken);
        if (!status.Connected)
        {
            return [];
        }

        var sources = await googleCalendar.GetEnabledSourcesAsync(cancellationToken);
        return sources
            .GroupBy(source => source.FamilyMemberName, StringComparer.OrdinalIgnoreCase)
            .Select(group => new FamilyMemberSummary(
                $"google-{group.First().Id}",
                group.Key,
                group.First().Colour,
                group.Select(source => source.AvatarUrl)
                    .FirstOrDefault(avatarUrl => !string.IsNullOrWhiteSpace(avatarUrl))))
            .ToArray();
    }
}

public sealed class CalendarSummaryProvider(
    IGoogleCalendarService googleCalendar) : ICalendarSummaryProvider, ICalendarRangeSummaryProvider
{
    public async Task<CalendarSummary> GetAsync(DateOnly date, CancellationToken cancellationToken)
    {
        var googleStatus = await googleCalendar.GetStatusAsync(cancellationToken);
        if (!googleStatus.Connected)
        {
            return notConfiguredCalendar(googleStatus);
        }

        try
        {
            var day = await googleCalendar.GetDayAsync(date, cancellationToken);
            return new CalendarSummary(
                IntegrationState.Connected,
                true,
                null,
                toSummaries(day.Events),
                day.AdditionalEventCount,
                day.LastSyncedAt);
        }
        catch (GoogleCalendarIntegrationException exception)
        {
            return unavailableCalendar(exception.Message, googleStatus.LastSuccessfulSyncAtUtc);
        }
    }

    public async Task<CalendarSummary> GetAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken)
    {
        var googleStatus = await googleCalendar.GetStatusAsync(cancellationToken);
        if (!googleStatus.Connected)
        {
            return notConfiguredCalendar(googleStatus);
        }

        try
        {
            var range = await googleCalendar.GetRangeAsync(
                startDateInclusive,
                endDateExclusive,
                cancellationToken);
            return new CalendarSummary(
                IntegrationState.Connected,
                true,
                null,
                toSummaries(range.Events),
                0,
                range.LastSyncedAt);
        }
        catch (GoogleCalendarIntegrationException exception)
        {
            return unavailableCalendar(exception.Message, googleStatus.LastSuccessfulSyncAtUtc);
        }
    }

    private static CalendarSummary notConfiguredCalendar(GoogleCalendarStatus status) =>
        new(
            IntegrationState.NotConfigured,
            false,
            status.Message ?? "Connect Google Calendar in Settings to show the family schedule.",
            [],
            0,
            null);

    private static CalendarSummary unavailableCalendar(string message, DateTimeOffset? lastSuccessfulSyncAtUtc) =>
        new(
            IntegrationState.Unavailable,
            true,
            message,
            [],
            0,
            lastSuccessfulSyncAtUtc);

    private static IReadOnlyList<CalendarEventSummary> toSummaries(
        IReadOnlyList<GoogleCalendarEvent> events) =>
        events.Select(item => new CalendarEventSummary(
            item.Id,
            item.Title,
            item.FamilyMemberName,
            item.Colour,
            item.StartsAt,
            item.EndsAt,
            item.IsAllDay,
            item.Location,
            item.Description)).ToArray();
}

public sealed class WeatherSummaryProvider(
    IHomeAssistantWeatherClient homeAssistantWeather) : IWeatherSummaryProvider
{
    public async Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken)
    {
        var liveWeather = await homeAssistantWeather.GetCurrentAsync(cancellationToken);
        if (liveWeather.State is IntegrationState.Connected or IntegrationState.Unavailable)
        {
            return liveWeather;
        }

        return new WeatherSummary(
            IntegrationState.NotConfigured,
            liveWeather.Message ?? "Configure a Home Assistant weather entity in the local settings.",
            false,
            null,
            null,
            null,
            null,
            null,
            null,
            []);
    }
}

public sealed class KitchenCheckProvider : IKitchenCheckProvider
{
    public Task<KitchenCheckSummary> GetAsync(CancellationToken cancellationToken) =>
        Task.FromResult(new KitchenCheckSummary(
            IntegrationState.NotConfigured,
            "Add inventory items to show a compact kitchen check here.",
            [],
            0));
}
