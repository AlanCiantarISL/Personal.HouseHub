using System.Globalization;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.HomeAssistant;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.Energy;

public sealed record EnergyLiveSnapshot(
    IntegrationState State,
    string? Message,
    double? GridPowerW,
    double? HomeLoadPowerW,
    double? SolarPowerW,
    double? BatteryPowerW,
    double? BatteryStateOfChargePercent,
    double? SolarEnergyTodayKwh,
    double? GridImportTodayKwh,
    double? FeedInTodayKwh,
    double? SelfUsedTodayKwh,
    DateTimeOffset? LastUpdatedAt);

public interface IEnergyService
{
    Task<EnergyLiveSnapshot> GetLiveAsync(CancellationToken cancellationToken);
}

public sealed class EnergyService(
    IHomeAssistantClient homeAssistant,
    IOptions<HomeAssistantEnergyOptions> options) : IEnergyService
{
    public async Task<EnergyLiveSnapshot> GetLiveAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        if (!settings.IsConfigured)
        {
            return emptySnapshot(
                IntegrationState.NotConfigured,
                "Configure the household energy entities to show live solar, battery, grid and home usage.");
        }

        try
        {
            var states = await homeAssistant.GetStatesAsync(
                settings.GetEntityIds(),
                cancellationToken);
            var gridPower = readPower(states, settings.GridPowerEntityId);
            var homeLoadPower = readPower(states, settings.HomeLoadPowerEntityId);
            var solarPower = readPower(states, settings.SolarPowerEntityId);
            var batteryPower = readPower(states, settings.BatteryPowerEntityId);
            var batteryStateOfCharge = readPercentage(
                states,
                settings.BatteryStateOfChargeEntityId);
            var solarEnergyToday = readEnergy(
                states,
                settings.SolarEnergyTodayEntityId);
            var gridImportToday = readEnergy(
                states,
                settings.GridImportTodayEntityId);
            var feedInToday = readEnergy(
                states,
                settings.FeedInTodayEntityId);
            var selfUsedToday = readEnergy(
                states,
                settings.SelfUsedTodayEntityId);
            double?[] readings =
            [
                gridPower,
                homeLoadPower,
                solarPower,
                batteryPower,
                batteryStateOfCharge,
                solarEnergyToday,
                gridImportToday,
                feedInToday,
                selfUsedToday
            ];
            var availableCount = readings.Count(reading => reading is not null);
            if (availableCount == 0)
            {
                return emptySnapshot(
                    IntegrationState.Unavailable,
                    "Home Assistant is connected, but the configured energy readings are currently unavailable.");
            }

            var latestUpdate = settings.GetEntityIds()
                .Select(entityId => getState(states, entityId)?.LastUpdatedAt)
                .Where(updatedAt => updatedAt is not null)
                .Max();

            return new EnergyLiveSnapshot(
                IntegrationState.Connected,
                availableCount == readings.Length
                    ? null
                    : "Some Home Assistant energy readings are temporarily unavailable.",
                gridPower,
                homeLoadPower,
                solarPower,
                batteryPower,
                batteryStateOfCharge,
                solarEnergyToday,
                gridImportToday,
                feedInToday,
                selfUsedToday,
                latestUpdate);
        }
        catch (HomeAssistantNotConfiguredException)
        {
            return emptySnapshot(
                IntegrationState.NotConfigured,
                "Connect Home Assistant before enabling the household energy page.");
        }
        catch (HomeAssistantIntegrationException)
        {
            return emptySnapshot(
                IntegrationState.Unavailable,
                "House Hub could not read the live energy values from Home Assistant.");
        }
    }

    private static double? readPower(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId)
    {
        var state = getState(states, entityId);
        var value = parseNumber(state?.State);
        if (value is null)
        {
            return null;
        }

        return normalizeUnit(state?.UnitOfMeasurement) switch
        {
            "kw" => value * 1_000,
            "mw" => value * 1_000_000,
            "w" or "" => value,
            _ => null
        };
    }

    private static double? readEnergy(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId)
    {
        var state = getState(states, entityId);
        var value = parseNumber(state?.State);
        if (value is null || value < 0)
        {
            return null;
        }

        return normalizeUnit(state?.UnitOfMeasurement) switch
        {
            "wh" => value / 1_000,
            "mwh" => value * 1_000,
            "kwh" or "" => value,
            _ => null
        };
    }

    private static double? readPercentage(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId)
    {
        var value = parseNumber(getState(states, entityId)?.State);
        return value is >= 0 and <= 100 ? value : null;
    }

    private static HomeAssistantEntityState? getState(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId) =>
        states.TryGetValue(entityId, out var state) ? state : null;

    private static double? parseNumber(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)
            || value.Equals("unknown", StringComparison.OrdinalIgnoreCase)
            || value.Equals("unavailable", StringComparison.OrdinalIgnoreCase)
            || !double.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed)
            || !double.IsFinite(parsed))
        {
            return null;
        }

        return parsed;
    }

    private static string normalizeUnit(string? unit) =>
        unit?.Trim().ToLowerInvariant().Replace(" ", string.Empty) ?? string.Empty;

    private static EnergyLiveSnapshot emptySnapshot(
        IntegrationState state,
        string message) => new(
        state,
        message,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null);
}
