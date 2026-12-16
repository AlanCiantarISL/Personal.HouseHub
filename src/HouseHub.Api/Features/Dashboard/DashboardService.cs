namespace HouseHub.Api.Features.Dashboard;

public interface IDashboardService
{
    Task<DashboardSnapshot> GetTodayAsync(CancellationToken cancellationToken);
}

public interface ICalendarSummaryProvider
{
    Task<CalendarSummary> GetAsync(DateOnly date, CancellationToken cancellationToken);
}

public interface ICalendarRangeSummaryProvider
{
    Task<CalendarSummary> GetAsync(
        DateOnly startDateInclusive,
        DateOnly endDateExclusive,
        CancellationToken cancellationToken);
}

public interface IFamilySummaryProvider
{
    Task<IReadOnlyList<FamilyMemberSummary>> GetAsync(CancellationToken cancellationToken);
}

public interface IWeatherSummaryProvider
{
    Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken);
}

public interface IVehicleSummaryProvider
{
    Task<VehicleSummary> GetAsync(CancellationToken cancellationToken);
}

public interface IAttentionFeedService
{
    Task<IReadOnlyList<AttentionItem>> GetTodayAsync(CancellationToken cancellationToken);
}

public interface IKitchenCheckProvider
{
    Task<KitchenCheckSummary> GetAsync(CancellationToken cancellationToken);
}

public sealed class DashboardService(
    ICalendarSummaryProvider calendar,
    IFamilySummaryProvider family,
    IWeatherSummaryProvider weather,
    IVehicleSummaryProvider vehicle,
    IKitchenCheckProvider kitchenCheck,
    IAttentionFeedService attention,
    TimeProvider timeProvider) : IDashboardService
{
    public async Task<DashboardSnapshot> GetTodayAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetLocalNow();
        var date = DateOnly.FromDateTime(now.Date);
        var weatherTask = weather.GetCurrentAsync(cancellationToken);
        var vehicleTask = vehicle.GetAsync(cancellationToken);
        var kitchenTask = kitchenCheck.GetAsync(cancellationToken);
        var attentionTask = attention.GetTodayAsync(cancellationToken);
        var familySummary = await family.GetAsync(cancellationToken);
        var todaySummary = await calendar.GetAsync(date, cancellationToken);
        var tomorrowSummary = await calendar.GetAsync(date.AddDays(1), cancellationToken);

        await Task.WhenAll(weatherTask, vehicleTask, kitchenTask, attentionTask);

        return new DashboardSnapshot(
            date,
            getGreeting(now.Hour),
            familySummary,
            todaySummary,
            tomorrowSummary,
            await weatherTask,
            await vehicleTask,
            await kitchenTask,
            await attentionTask);
    }

    private static string getGreeting(int hour) => hour switch
    {
        < 12 => "Good morning",
        < 18 => "Good afternoon",
        _ => "Good evening"
    };
}
