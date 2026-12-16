using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.Energy;
using HouseHub.Api.Features.HomeAssistant;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class EnergyServiceTests
{
    [Fact]
    public async Task LiveSnapshotMapsConfiguredReadingsAndNormalizesUnits()
    {
        var settings = configuredOptions();
        var firstUpdate = DateTimeOffset.Parse("2026-07-23T09:00:00Z");
        var latestUpdate = firstUpdate.AddSeconds(8);
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            [settings.GridPowerEntityId] = state(settings.GridPowerEntityId, "1.25", "kW", firstUpdate),
            [settings.HomeLoadPowerEntityId] = state(settings.HomeLoadPowerEntityId, "760", "W", firstUpdate.AddSeconds(1)),
            [settings.SolarPowerEntityId] = state(settings.SolarPowerEntityId, "2.4", "kW", firstUpdate.AddSeconds(2)),
            [settings.BatteryPowerEntityId] = state(settings.BatteryPowerEntityId, "-420", "W", firstUpdate.AddSeconds(3)),
            [settings.BatteryStateOfChargeEntityId] = state(settings.BatteryStateOfChargeEntityId, "68.4", "%", firstUpdate.AddSeconds(4)),
            [settings.SolarEnergyTodayEntityId] = state(settings.SolarEnergyTodayEntityId, "12.6", "kWh", firstUpdate.AddSeconds(5)),
            [settings.GridImportTodayEntityId] = state(settings.GridImportTodayEntityId, "800", "Wh", firstUpdate.AddSeconds(6)),
            [settings.FeedInTodayEntityId] = state(settings.FeedInTodayEntityId, "1.3", "kWh", firstUpdate.AddSeconds(7)),
            [settings.SelfUsedTodayEntityId] = state(settings.SelfUsedTodayEntityId, "0.0113", "MWh", latestUpdate)
        });
        var service = new EnergyService(client, Options.Create(settings));

        var snapshot = await service.GetLiveAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.State);
        Assert.Null(snapshot.Message);
        Assert.Equal(1_250, snapshot.GridPowerW);
        Assert.Equal(760, snapshot.HomeLoadPowerW);
        Assert.Equal(2_400, snapshot.SolarPowerW);
        Assert.Equal(-420, snapshot.BatteryPowerW);
        Assert.Equal(68.4, snapshot.BatteryStateOfChargePercent);
        Assert.Equal(12.6, snapshot.SolarEnergyTodayKwh);
        Assert.Equal(0.8, snapshot.GridImportTodayKwh);
        Assert.Equal(1.3, snapshot.FeedInTodayKwh);
        Assert.Equal(11.3, snapshot.SelfUsedTodayKwh!.Value, 6);
        Assert.Equal(latestUpdate, snapshot.LastUpdatedAt);
        Assert.Equal(settings.GetEntityIds(), client.RequestedEntityIds);
    }

    [Fact]
    public async Task MissingReadingKeepsAvailableLiveValuesWithoutInventingZeroes()
    {
        var settings = configuredOptions();
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            [settings.SolarPowerEntityId] = state(
                settings.SolarPowerEntityId,
                "1875",
                "W",
                DateTimeOffset.Parse("2026-07-23T09:00:00Z")),
            [settings.BatteryStateOfChargeEntityId] = state(
                settings.BatteryStateOfChargeEntityId,
                "unavailable",
                "%",
                DateTimeOffset.Parse("2026-07-23T09:00:00Z"))
        });
        var service = new EnergyService(client, Options.Create(settings));

        var snapshot = await service.GetLiveAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.State);
        Assert.Equal(1_875, snapshot.SolarPowerW);
        Assert.Null(snapshot.GridPowerW);
        Assert.Null(snapshot.BatteryStateOfChargePercent);
        Assert.Contains("temporarily unavailable", snapshot.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task InvalidOrUnavailableReadingsReturnAnHonestUnavailableSnapshot()
    {
        var settings = configuredOptions();
        var client = new StubHomeAssistantClient(settings.GetEntityIds().ToDictionary(
            entityId => entityId,
            entityId => state(entityId, "unavailable", "W", DateTimeOffset.UtcNow),
            StringComparer.Ordinal));
        var service = new EnergyService(client, Options.Create(settings));

        var snapshot = await service.GetLiveAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, snapshot.State);
        Assert.Null(snapshot.HomeLoadPowerW);
        Assert.Null(snapshot.SolarEnergyTodayKwh);
        Assert.Contains("currently unavailable", snapshot.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task DisabledEnergyDoesNotQueryHomeAssistant()
    {
        var settings = configuredOptions();
        settings.Enabled = false;
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var service = new EnergyService(client, Options.Create(settings));

        var snapshot = await service.GetLiveAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, snapshot.State);
        Assert.Empty(client.RequestedEntityIds);
    }

    [Fact]
    public async Task HomeAssistantFailureDoesNotLeakConfigurationOrEntityIds()
    {
        var settings = configuredOptions();
        var client = new StubHomeAssistantClient(
            new Dictionary<string, HomeAssistantEntityState>(),
            new HomeAssistantIntegrationException(
                $"Private entity {settings.GridPowerEntityId} failed."));
        var service = new EnergyService(client, Options.Create(settings));

        var snapshot = await service.GetLiveAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, snapshot.State);
        Assert.DoesNotContain(settings.GridPowerEntityId, snapshot.Message);
        Assert.DoesNotContain(
            typeof(EnergyLiveSnapshot).GetProperties(),
            property => property.Name.Contains("EntityId", StringComparison.OrdinalIgnoreCase));
    }

    private static HomeAssistantEntityState state(
        string entityId,
        string value,
        string unit,
        DateTimeOffset updatedAt) => new(
        entityId,
        value,
        updatedAt,
        UnitOfMeasurement: unit);

    private static HomeAssistantEnergyOptions configuredOptions() => new()
    {
        Enabled = true,
        GridPowerEntityId = "sensor.grid_power",
        HomeLoadPowerEntityId = "sensor.home_load",
        SolarPowerEntityId = "sensor.solar_power",
        BatteryPowerEntityId = "sensor.battery_power",
        BatteryStateOfChargeEntityId = "sensor.battery_state_of_charge",
        SolarEnergyTodayEntityId = "sensor.solar_energy_today",
        GridImportTodayEntityId = "sensor.grid_import_today",
        FeedInTodayEntityId = "sensor.feed_in_today",
        SelfUsedTodayEntityId = "sensor.self_used_today"
    };

    private sealed class StubHomeAssistantClient(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states,
        Exception? exception = null) : IHomeAssistantClient
    {
        public List<string> RequestedEntityIds { get; } = [];

        public Task<HomeAssistantEntityState> GetStateAsync(
            string entityId,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
            IReadOnlyCollection<string> entityIds,
            CancellationToken cancellationToken)
        {
            RequestedEntityIds.AddRange(entityIds);
            if (exception is not null)
            {
                throw exception;
            }

            IReadOnlyDictionary<string, HomeAssistantEntityState> result = entityIds
                .Where(states.ContainsKey)
                .ToDictionary(
                    entityId => entityId,
                    entityId => states[entityId],
                    StringComparer.Ordinal);
            return Task.FromResult(result);
        }

        public Task RunScriptAsync(
            string scriptEntityId,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task SetClimateAsync(
            string entityId,
            bool enabled,
            CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task SetVacuumAsync(
            string entityId,
            bool enabled,
            CancellationToken cancellationToken) => throw new NotSupportedException();
    }
}
