using System.Globalization;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.HomeAssistant;

public interface IHomeAssistantVehicleService
{
    Task<VehicleSummary> GetAsync(CancellationToken cancellationToken);
    Task SetClimateAsync(bool enabled, CancellationToken cancellationToken);
}

public sealed class HomeAssistantVehicleService(
    IHomeAssistantClient client,
    IOptions<HomeAssistantOptions> options) : IHomeAssistantVehicleService, IVehicleSummaryProvider
{
    public async Task<VehicleSummary> GetAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        var vehicle = settings.Vehicle;
        var displayName = getDisplayName(vehicle);
        if (!vehicle.Enabled)
        {
            return emptySummary(
                IntegrationState.NotConfigured,
                "Audi Q4 integration is paused until Home Assistant support is working again.",
                displayName);
        }

        if (!settings.IsConfigured || string.IsNullOrWhiteSpace(vehicle.BatteryEntityId))
        {
            return emptySummary(
                IntegrationState.NotConfigured,
                "Configure the Audi Q4 Home Assistant entities to show its battery level.",
                displayName);
        }

        try
        {
            var states = await getStatesAsync(vehicle, cancellationToken);
            var battery = getState(states, vehicle.BatteryEntityId);
            var range = getState(states, vehicle.RangeEntityId);
            var charging = getState(states, vehicle.ChargingStateEntityId);
            var pluggedIn = getState(states, vehicle.PluggedInEntityId);
            var climate = getState(states, vehicle.ClimateStateEntityId);
            var batteryPercentage = parseRoundedNumber(battery?.State, 0, 100);
            if (batteryPercentage is null)
            {
                return emptySummary(
                    IntegrationState.Unavailable,
                    "Home Assistant is not currently reporting the Audi Q4 battery level.",
                    displayName,
                    vehicle);
            }

            return new VehicleSummary(
                IntegrationState.Connected,
                null,
                displayName,
                batteryPercentage,
                parseRoundedNumber(range?.State, 0, int.MaxValue),
                emptyToNull(charging?.State),
                parseBooleanState(pluggedIn?.State),
                emptyToNull(climate?.State),
                states.Values
                    .Where(state => state.LastUpdatedAt.HasValue)
                    .Select(state => state.LastUpdatedAt!.Value)
                    .DefaultIfEmpty()
                    .Max() is var latest && latest != default ? latest : null,
                !string.IsNullOrWhiteSpace(vehicle.ClimateStartScriptEntityId),
                !string.IsNullOrWhiteSpace(vehicle.ClimateStopScriptEntityId));
        }
        catch (HomeAssistantIntegrationException exception)
        {
            return emptySummary(
                IntegrationState.Unavailable,
                exception.Message,
                displayName,
                vehicle);
        }
    }

    public async Task SetClimateAsync(bool enabled, CancellationToken cancellationToken)
    {
        var settings = options.Value;
        if (!settings.IsConfigured)
        {
            throw new HomeAssistantNotConfiguredException();
        }

        var scriptEntityId = enabled
            ? settings.Vehicle.ClimateStartScriptEntityId
            : settings.Vehicle.ClimateStopScriptEntityId;
        if (string.IsNullOrWhiteSpace(scriptEntityId))
        {
            throw new HomeAssistantIntegrationException(
                enabled
                    ? "The vehicle climate start command is not configured."
                    : "The vehicle climate stop command is not configured.");
        }

        await client.RunScriptAsync(scriptEntityId, cancellationToken);
    }

    private async Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> getStatesAsync(
        HomeAssistantVehicleOptions vehicle,
        CancellationToken cancellationToken)
    {
        var entityIds = new[]
        {
            vehicle.BatteryEntityId,
            vehicle.RangeEntityId,
            vehicle.ChargingStateEntityId,
            vehicle.PluggedInEntityId,
            vehicle.ClimateStateEntityId
        }
            .Where(entityId => !string.IsNullOrWhiteSpace(entityId))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        return await client.GetStatesAsync(entityIds, cancellationToken);
    }

    private static HomeAssistantEntityState? getState(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId) =>
        !string.IsNullOrWhiteSpace(entityId) && states.TryGetValue(entityId, out var state)
            ? state
            : null;

    private static int? parseRoundedNumber(string? value, int minimum, int maximum)
    {
        if (!decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number))
        {
            return null;
        }

        return Math.Clamp((int)Math.Round(number, MidpointRounding.AwayFromZero), minimum, maximum);
    }

    private static bool? parseBooleanState(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        "on" or "true" or "connected" or "plugged_in" or "plugged in" => true,
        "off" or "false" or "disconnected" or "unplugged" => false,
        _ => null
    };

    private static string getDisplayName(HomeAssistantVehicleOptions vehicle) =>
        string.IsNullOrWhiteSpace(vehicle.DisplayName) ? "Audi Q4" : vehicle.DisplayName.Trim();

    private static string? emptyToNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static VehicleSummary emptySummary(
        IntegrationState state,
        string message,
        string displayName,
        HomeAssistantVehicleOptions? vehicle = null) => new(
        state,
        message,
        displayName,
        null,
        null,
        null,
        null,
        null,
        null,
        vehicle is not null && !string.IsNullOrWhiteSpace(vehicle.ClimateStartScriptEntityId),
        vehicle is not null && !string.IsNullOrWhiteSpace(vehicle.ClimateStopScriptEntityId));
}
