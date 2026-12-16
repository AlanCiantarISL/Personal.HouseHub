using System.Globalization;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.HomeAssistant;

public enum HomeAssistantQuickControlKind
{
    Climate,
    Vacuum
}

public sealed record HomeAssistantQuickControlSummary(
    string Id,
    string DisplayName,
    HomeAssistantQuickControlKind Kind,
    string State,
    bool IsOn,
    bool IsAvailable,
    double? CurrentTemperatureC,
    double? TargetTemperatureC,
    int? BatteryPercentage,
    DateTimeOffset? LastUpdatedAt);

public sealed record HomeAssistantQuickControlsSnapshot(
    IntegrationState State,
    string? Message,
    IReadOnlyList<HomeAssistantQuickControlSummary> Controls);

public interface IHomeAssistantQuickControlsService
{
    Task<HomeAssistantQuickControlsSnapshot> GetAsync(CancellationToken cancellationToken);
    Task SetAsync(string controlId, bool enabled, CancellationToken cancellationToken);
}

public sealed class HomeAssistantQuickControlsService(
    IHomeAssistantClient client,
    IOptions<HomeAssistantOptions> options) : IHomeAssistantQuickControlsService
{
    public async Task<HomeAssistantQuickControlsSnapshot> GetAsync(CancellationToken cancellationToken)
    {
        var settings = options.Value;
        var configuredControls = getConfiguredControls(settings.QuickControls);
        if (!settings.IsConfigured || configuredControls.Count == 0)
        {
            return new HomeAssistantQuickControlsSnapshot(
                IntegrationState.NotConfigured,
                "Configure the Home Assistant quick controls to use this menu.",
                createUnavailableControls(configuredControls));
        }

        try
        {
            var entityIds = configuredControls
                .Select(control => control.Options.EntityId)
                .Concat(configuredControls.Select(control => control.Options.BatteryEntityId))
                .Where(entityId => !string.IsNullOrWhiteSpace(entityId))
                .Distinct(StringComparer.Ordinal)
                .ToArray();
            var states = await client.GetStatesAsync(entityIds, cancellationToken);
            var controls = configuredControls
                .Select(control => mapControl(control, states))
                .ToArray();
            var unavailableCount = controls.Count(control => !control.IsAvailable);

            return new HomeAssistantQuickControlsSnapshot(
                IntegrationState.Connected,
                unavailableCount > 0
                    ? $"{unavailableCount} quick control{(unavailableCount == 1 ? " is" : "s are")} currently unavailable."
                    : null,
                controls);
        }
        catch (HomeAssistantIntegrationException exception)
        {
            return new HomeAssistantQuickControlsSnapshot(
                IntegrationState.Unavailable,
                exception.Message,
                createUnavailableControls(configuredControls));
        }
    }

    public async Task SetAsync(
        string controlId,
        bool enabled,
        CancellationToken cancellationToken)
    {
        var settings = options.Value;
        if (!settings.IsConfigured || !settings.QuickControls.IsConfigured)
        {
            throw new HomeAssistantNotConfiguredException();
        }

        var climate = findControl(settings.QuickControls.Climate, controlId);
        if (climate is not null)
        {
            await client.SetClimateAsync(climate.EntityId, enabled, cancellationToken);
            return;
        }

        var vacuum = findControl(settings.QuickControls.Vacuums, controlId);
        if (vacuum is not null)
        {
            await client.SetVacuumAsync(vacuum.EntityId, enabled, cancellationToken);
            return;
        }

        throw new HomeAssistantQuickControlNotFoundException();
    }

    private static IReadOnlyList<ConfiguredQuickControl> getConfiguredControls(
        HomeAssistantQuickControlsOptions quickControls) =>
        quickControls.Climate
            .Where(control => control.IsConfigured)
            .Select(control => new ConfiguredQuickControl(HomeAssistantQuickControlKind.Climate, control))
            .Concat(quickControls.Vacuums
                .Where(control => control.IsConfigured)
                .Select(control => new ConfiguredQuickControl(HomeAssistantQuickControlKind.Vacuum, control)))
            .ToArray();

    private static HomeAssistantQuickControlOptions? findControl(
        IReadOnlyList<HomeAssistantQuickControlOptions> controls,
        string controlId) => controls.FirstOrDefault(control =>
            control.IsConfigured
            && string.Equals(control.Id, controlId.Trim(), StringComparison.OrdinalIgnoreCase));

    private static HomeAssistantQuickControlSummary mapControl(
        ConfiguredQuickControl control,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        states.TryGetValue(control.Options.EntityId, out var entity);
        var state = normalizeState(entity?.State);
        var available = entity is not null && state is not "unavailable" and not "unknown";
        var battery = control.Kind == HomeAssistantQuickControlKind.Vacuum
            ? getBatteryPercentage(control.Options, entity, states)
            : null;

        return new HomeAssistantQuickControlSummary(
            control.Options.Id.Trim(),
            control.Options.DisplayName.Trim(),
            control.Kind,
            state,
            available && isOn(control.Kind, state),
            available,
            control.Kind == HomeAssistantQuickControlKind.Climate ? entity?.CurrentTemperatureC : null,
            control.Kind == HomeAssistantQuickControlKind.Climate ? entity?.TargetTemperatureC : null,
            battery,
            entity?.LastUpdatedAt);
    }

    private static IReadOnlyList<HomeAssistantQuickControlSummary> createUnavailableControls(
        IReadOnlyList<ConfiguredQuickControl> controls) => controls
        .Select(control => new HomeAssistantQuickControlSummary(
            control.Options.Id.Trim(),
            control.Options.DisplayName.Trim(),
            control.Kind,
            "unavailable",
            false,
            false,
            null,
            null,
            null,
            null))
        .ToArray();

    private static int? getBatteryPercentage(
        HomeAssistantQuickControlOptions options,
        HomeAssistantEntityState? entity,
        IReadOnlyDictionary<string, HomeAssistantEntityState> states)
    {
        if (entity?.BatteryPercentage is double attributeBattery)
        {
            return clampPercentage(attributeBattery);
        }

        if (string.IsNullOrWhiteSpace(options.BatteryEntityId)
            || !states.TryGetValue(options.BatteryEntityId, out var batteryEntity)
            || !double.TryParse(
                batteryEntity.State,
                NumberStyles.Float,
                CultureInfo.InvariantCulture,
                out var sensorBattery))
        {
            return null;
        }

        return clampPercentage(sensorBattery);
    }

    private static int clampPercentage(double value) =>
        Math.Clamp((int)Math.Round(value, MidpointRounding.AwayFromZero), 0, 100);

    private static bool isOn(HomeAssistantQuickControlKind kind, string state) => kind switch
    {
        HomeAssistantQuickControlKind.Climate => state is not "off" and not "unavailable" and not "unknown",
        HomeAssistantQuickControlKind.Vacuum => state is "cleaning" or "paused",
        _ => false
    };

    private static string normalizeState(string? state) =>
        string.IsNullOrWhiteSpace(state) ? "unavailable" : state.Trim().ToLowerInvariant();

    private sealed record ConfiguredQuickControl(
        HomeAssistantQuickControlKind Kind,
        HomeAssistantQuickControlOptions Options);
}

public sealed class HomeAssistantQuickControlNotFoundException()
    : Exception("That Home Assistant quick control is not configured.");
