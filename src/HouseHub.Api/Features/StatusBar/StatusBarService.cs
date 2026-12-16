using System.Globalization;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.HomeAssistant;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.StatusBar;

public interface IStatusBarService
{
    Task<StatusBarSnapshot> GetAsync(CancellationToken cancellationToken);
}

public sealed class StatusBarService(
    IHomeAssistantClient client,
    IWeatherSummaryProvider weather,
    IOptions<HomeAssistantOptions> options,
    TimeProvider timeProvider) : IStatusBarService
{
    public async Task<StatusBarSnapshot> GetAsync(CancellationToken cancellationToken)
    {
        var weatherTask = weather.GetCurrentAsync(cancellationToken);
        var readingsTask = getBatteriesAsync(cancellationToken);

        await Task.WhenAll(weatherTask, readingsTask);

        var readings = await readingsTask;
        return new StatusBarSnapshot(
            readings.Appliance,
            await weatherTask,
            readings.HomeBattery,
            readings.AudiBattery,
            readings.Solar,
            readings.Devices);
    }

    private async Task<HomeAssistantReadings> getBatteriesAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        var homeBattery = settings.HomeBattery;
        var vehicle = settings.Vehicle;
        var solar = settings.Solar;
        var appliance = settings.Appliance;
        var configuredDevices = settings.DeviceBatteries.Where(device => device.IsConfigured).ToArray();

        if (!settings.IsConfigured)
        {
            const string message = "Home Assistant is not configured.";
            return new HomeAssistantReadings(
                emptyBattery(IntegrationState.NotConfigured, message, homeBattery.DisplayName),
                emptyBattery(IntegrationState.NotConfigured, message, vehicle.DisplayName),
                emptySolar(IntegrationState.NotConfigured, message, solar.DisplayName),
                emptyAppliance(IntegrationState.NotConfigured, message, appliance.DisplayName),
                emptyDevices(IntegrationState.NotConfigured, message));
        }

        if (!homeBattery.IsConfigured && !vehicle.Enabled && !solar.IsConfigured && !appliance.IsConfigured && configuredDevices.Length == 0)
        {
            return new HomeAssistantReadings(
                emptyBattery(IntegrationState.NotConfigured, "No home battery entity is configured.", homeBattery.DisplayName),
                emptyBattery(IntegrationState.NotConfigured, "No Audi battery entity is configured.", vehicle.DisplayName),
                emptySolar(IntegrationState.NotConfigured, "No solar entity is configured.", solar.DisplayName),
                emptyAppliance(IntegrationState.NotConfigured, "No appliance automation is configured.", appliance.DisplayName),
                emptyDevices(IntegrationState.NotConfigured, "No device battery entities are configured."));
        }

        var entityIds = configuredDevices
            .Select(device => device.EntityId)
            .Append(homeBattery.StateOfChargeEntityId)
            .Append(vehicle.BatteryEntityId)
            .Append(solar.PowerEntityId)
            .Append(appliance.RunningEntityId)
            .Append(appliance.ReadyEntityId)
            .Append(appliance.StartAutomationEntityId)
            .Where(entityId => !string.IsNullOrWhiteSpace(entityId))
            .ToArray();

        IReadOnlyDictionary<string, HomeAssistantEntityState> states;
        try
        {
            states = await client.GetStatesAsync(entityIds, cancellationToken);
        }
        catch (HomeAssistantIntegrationException exception)
        {
            return new HomeAssistantReadings(
                emptyBattery(IntegrationState.Unavailable, exception.Message, homeBattery.DisplayName),
                emptyBattery(IntegrationState.Unavailable, exception.Message, vehicle.DisplayName),
                emptySolar(IntegrationState.Unavailable, exception.Message, solar.DisplayName),
                emptyAppliance(IntegrationState.Unavailable, exception.Message, appliance.DisplayName),
                emptyDevices(IntegrationState.Unavailable, exception.Message));
        }

        return new HomeAssistantReadings(
            mapHomeBattery(homeBattery, states),
            mapAudiBattery(vehicle, states),
            mapSolar(solar, states),
            mapAppliance(appliance, states),
            mapDevices(configuredDevices, states));
    }

    private static ApplianceStatus mapAppliance(
        HomeAssistantApplianceOptions appliance,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        var displayName = string.IsNullOrWhiteSpace(appliance.DisplayName) ? "Washing" : appliance.DisplayName.Trim();
        if (!appliance.IsConfigured)
        {
            return emptyAppliance(IntegrationState.NotConfigured, "No appliance running sensor is configured.", displayName);
        }

        var running = getState(states, appliance.RunningEntityId);
        if (running is null)
        {
            return emptyAppliance(
                IntegrationState.Unavailable,
                "Home Assistant does not know the configured appliance sensor.",
                displayName);
        }

        var ready = getState(states, appliance.ReadyEntityId);
        var isReady = ready?.State?.Trim().ToLowerInvariant() is "on" or "ready" or "complete" or "completed" or "clean";
        return running.State?.Trim().ToLowerInvariant() switch
        {
            // Only a running appliance has a start time worth showing.
            "on" => new ApplianceStatus(
                IntegrationState.Connected,
                null,
                displayName,
                true,
                false,
                getState(states, appliance.StartAutomationEntityId)?.LastTriggeredAt),
            "off" => new ApplianceStatus(IntegrationState.Connected, null, displayName, false, isReady, null),
            _ => emptyAppliance(
                IntegrationState.Unavailable,
                "Home Assistant is not currently reporting whether the appliance is running.",
                displayName)
        };
    }

    private static SolarStatus mapSolar(
        HomeAssistantSolarOptions solar,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        var displayName = string.IsNullOrWhiteSpace(solar.DisplayName) ? "Solar" : solar.DisplayName.Trim();
        if (!solar.IsConfigured)
        {
            return emptySolar(IntegrationState.NotConfigured, "No solar entity is configured.", displayName);
        }

        var state = getState(states, solar.PowerEntityId);
        var watts = parseWatts(state?.State, state?.UnitOfMeasurement);
        return watts is null
            ? emptySolar(
                IntegrationState.Unavailable,
                "Home Assistant is not currently reporting solar generation.",
                displayName)
            : new SolarStatus(IntegrationState.Connected, null, displayName, watts, state?.LastUpdatedAt);
    }

    /// <summary>
    /// Home Assistant reports solar power in W, kW, or MW depending on the integration, so the unit
    /// is normalised here rather than left for the client to infer from the magnitude.
    /// </summary>
    private static double? parseWatts(string? value, string? unitOfMeasurement)
    {
        if (!decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number))
        {
            return null;
        }

        var multiplier = unitOfMeasurement?.Trim().ToLowerInvariant() switch
        {
            "kw" => 1_000d,
            "mw" => 1_000_000d,
            _ => 1d
        };
        return (double)number * multiplier;
    }

    private sealed record HomeAssistantReadings(
        BatteryStatus HomeBattery,
        BatteryStatus AudiBattery,
        SolarStatus Solar,
        ApplianceStatus Appliance,
        DeviceBatteryGroup Devices);

    private static BatteryStatus mapHomeBattery(
        HomeAssistantHomeBatteryOptions homeBattery,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        var displayName = string.IsNullOrWhiteSpace(homeBattery.DisplayName)
            ? "Home battery"
            : homeBattery.DisplayName.Trim();
        if (!homeBattery.IsConfigured)
        {
            return emptyBattery(IntegrationState.NotConfigured, "No home battery entity is configured.", displayName);
        }

        var state = getState(states, homeBattery.StateOfChargeEntityId);
        var percentage = parsePercentage(state?.State);
        return percentage is null
            ? emptyBattery(
                IntegrationState.Unavailable,
                "Home Assistant is not currently reporting the home battery level.",
                displayName)
            : new BatteryStatus(
                IntegrationState.Connected,
                null,
                displayName,
                percentage,
                percentage <= homeBattery.LowAtPercent,
                state?.LastUpdatedAt);
    }

    private static BatteryStatus mapAudiBattery(
        HomeAssistantVehicleOptions vehicle,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        var displayName = string.IsNullOrWhiteSpace(vehicle.DisplayName) ? "Audi Q4" : vehicle.DisplayName.Trim();
        if (!vehicle.Enabled || string.IsNullOrWhiteSpace(vehicle.BatteryEntityId))
        {
            return emptyBattery(IntegrationState.NotConfigured, "No Audi battery entity is configured.", displayName);
        }

        var state = getState(states, vehicle.BatteryEntityId);
        var percentage = parsePercentage(state?.State);
        return percentage is null
            ? emptyBattery(IntegrationState.Unavailable, "Home Assistant is not currently reporting the Audi battery level.", displayName)
            : new BatteryStatus(IntegrationState.Connected, null, displayName, percentage, false, state?.LastUpdatedAt);
    }

    private DeviceBatteryGroup mapDevices(
        IReadOnlyList<HomeAssistantDeviceBatteryOptions> configuredDevices,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        if (configuredDevices.Count == 0)
        {
            return emptyDevices(IntegrationState.NotConfigured, "No device battery entities are configured.");
        }

        var devices = configuredDevices
            .Select(device =>
            {
                var state = getState(states, device.EntityId);
                var percentage = state is not null && state.LastUpdatedAt is not null && timeProvider.GetUtcNow() - state.LastUpdatedAt > TimeSpan.FromDays(1)
                    ? null
                    : parsePercentage(state?.State);
                return new DeviceBattery(
                    device.EntityId,
                    device.DisplayName.Trim(),
                    normaliseKind(device.Kind),
                    percentage,
                    percentage is not null && percentage <= device.LowAtPercent,
                    state?.LastUpdatedAt);
            })
            .ToArray();
        var readable = devices.Where(device => device.Percentage is not null).ToArray();

        return readable.Length == 0
            ? new DeviceBatteryGroup(
                IntegrationState.Unavailable,
                "Home Assistant is not currently reporting any device battery levels.",
                devices,
                null,
                0)
            : new DeviceBatteryGroup(
                IntegrationState.Connected,
                null,
                devices,
                readable.Min(device => device.Percentage),
                devices.Count(device => device.IsLow));
    }

    private static HomeAssistantEntityState? getState(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        string entityId) =>
        !string.IsNullOrWhiteSpace(entityId) && states.TryGetValue(entityId, out var state)
            ? state
            : null;

    private static int? parsePercentage(string? value)
    {
        if (!decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out var number))
        {
            return null;
        }

        return Math.Clamp((int)Math.Round(number, MidpointRounding.AwayFromZero), 0, 100);
    }

    private static string normaliseKind(string? kind) => kind?.Trim().ToLowerInvariant() switch
    {
        "phone" => "phone",
        "watch" => "watch",
        "tablet" or "ipad" => "tablet",
        "laptop" => "laptop",
        _ => "device"
    };

    private static BatteryStatus emptyBattery(IntegrationState state, string message, string displayName) =>
        new(state, message, string.IsNullOrWhiteSpace(displayName) ? "Home battery" : displayName, null, false, null);

    private static SolarStatus emptySolar(IntegrationState state, string message, string displayName) =>
        new(state, message, string.IsNullOrWhiteSpace(displayName) ? "Solar" : displayName, null, null);

    private static ApplianceStatus emptyAppliance(IntegrationState state, string message, string displayName) =>
        new(state, message, string.IsNullOrWhiteSpace(displayName) ? "Washing" : displayName, false, false, null);

    private static DeviceBatteryGroup emptyDevices(IntegrationState state, string message) =>
        new(state, message, [], null, 0);
}
