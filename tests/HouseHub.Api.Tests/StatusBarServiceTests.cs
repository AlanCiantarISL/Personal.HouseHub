using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.HomeAssistant;
using HouseHub.Api.Features.StatusBar;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class StatusBarServiceTests
{
    [Fact]
    public async Task MapsHomeBatteryAndEveryConfiguredDevice()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.home_battery"] = new("sensor.home_battery", "64.4", DateTimeOffset.UtcNow),
            ["sensor.phone"] = new("sensor.phone", "34", DateTimeOffset.UtcNow),
            ["sensor.watch"] = new("sensor.watch", "88", DateTimeOffset.UtcNow),
            ["sensor.ipad"] = new("sensor.ipad", "72", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.HomeBattery.State);
        Assert.Equal("Home battery", snapshot.HomeBattery.DisplayName);
        Assert.Equal(64, snapshot.HomeBattery.Percentage);
        Assert.False(snapshot.HomeBattery.IsLow);
        Assert.Equal(IntegrationState.Connected, snapshot.Devices.State);
        Assert.Equal(3, snapshot.Devices.Devices.Count);
        Assert.Equal(["phone", "watch", "tablet"], snapshot.Devices.Devices.Select(device => device.Kind));
    }

    [Fact]
    public async Task CollapsedChipReportsTheLowestDevice()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.home_battery"] = new("sensor.home_battery", "64", DateTimeOffset.UtcNow),
            ["sensor.phone"] = new("sensor.phone", "34", DateTimeOffset.UtcNow),
            ["sensor.watch"] = new("sensor.watch", "88", DateTimeOffset.UtcNow),
            ["sensor.ipad"] = new("sensor.ipad", "72", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(34, snapshot.Devices.LowestPercentage);
        Assert.Equal(0, snapshot.Devices.LowCount);
    }

    [Fact]
    public async Task CountsDevicesUnderTheirLowThreshold()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.home_battery"] = new("sensor.home_battery", "12", DateTimeOffset.UtcNow),
            ["sensor.phone"] = new("sensor.phone", "8", DateTimeOffset.UtcNow),
            ["sensor.watch"] = new("sensor.watch", "19", DateTimeOffset.UtcNow),
            ["sensor.ipad"] = new("sensor.ipad", "72", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.True(snapshot.HomeBattery.IsLow);
        Assert.Equal(2, snapshot.Devices.LowCount);
        Assert.Equal(8, snapshot.Devices.LowestPercentage);
    }

    [Fact]
    public async Task ReadsEveryEntityWithOneBulkRequest()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.home_battery"] = new("sensor.home_battery", "64", DateTimeOffset.UtcNow),
            ["sensor.phone"] = new("sensor.phone", "34", DateTimeOffset.UtcNow),
            ["sensor.watch"] = new("sensor.watch", "88", DateTimeOffset.UtcNow),
            ["sensor.ipad"] = new("sensor.ipad", "72", DateTimeOffset.UtcNow)
        });
        var service = createService(client);

        await service.GetAsync(CancellationToken.None);

        Assert.Equal(1, client.BulkReadCount);
        Assert.Empty(client.RequestedSingleEntityIds);
    }

    [Fact]
    public async Task ReportsUnavailableWhenHomeAssistantCannotBeReached()
    {
        var service = createService(new ThrowingHomeAssistantClient());

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, snapshot.HomeBattery.State);
        Assert.Equal(IntegrationState.Unavailable, snapshot.Devices.State);
        Assert.Null(snapshot.HomeBattery.Percentage);
        Assert.Empty(snapshot.Devices.Devices);
    }

    [Fact]
    public async Task ReportsNotConfiguredWithoutCallingHomeAssistant()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var service = createService(client, new HomeAssistantOptions());

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, snapshot.HomeBattery.State);
        Assert.Equal(IntegrationState.NotConfigured, snapshot.Devices.State);
        Assert.Equal(0, client.BulkReadCount);
    }

    [Fact]
    public async Task UnreadableDeviceStateBecomesAnEmptyReadingRatherThanZero()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.home_battery"] = new("sensor.home_battery", "64", DateTimeOffset.UtcNow),
            ["sensor.phone"] = new("sensor.phone", "unavailable", DateTimeOffset.UtcNow),
            ["sensor.watch"] = new("sensor.watch", "88", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        var phone = snapshot.Devices.Devices.Single(device => device.DisplayName == "Phone");
        Assert.Null(phone.Percentage);
        Assert.False(phone.IsLow);
        Assert.Equal(88, snapshot.Devices.LowestPercentage);
    }

    [Theory]
    [InlineData("2432", "W", 2432d)]
    [InlineData("2.432", "kW", 2432d)]
    [InlineData("0.0024", "MW", 2400d)]
    [InlineData("940", null, 940d)]
    public async Task NormalisesSolarGenerationToWattsUsingTheReportedUnit(
        string state,
        string? unit,
        double expectedWatts)
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.solar"] = new("sensor.solar", state, DateTimeOffset.UtcNow, unit)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.Solar.State);
        Assert.Equal(expectedWatts, snapshot.Solar.Watts!.Value, 3);
    }

    [Fact]
    public async Task SolarReportsUnavailableWhenHomeAssistantHasNoReading()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.solar"] = new("sensor.solar", "unavailable", DateTimeOffset.UtcNow, "W")
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, snapshot.Solar.State);
        Assert.Null(snapshot.Solar.Watts);
    }

    [Fact]
    public async Task SolarStaysNotConfiguredWhenNoEntityIsSet()
    {
        var options = configuredOptions();
        options.Solar = new HomeAssistantSolarOptions();
        var service = createService(
            new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>()),
            options);

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, snapshot.Solar.State);
        Assert.Equal("Solar", snapshot.Solar.DisplayName);
    }

    [Fact]
    public async Task RunningApplianceReportsWhenTheStartAutomationLastFired()
    {
        var startedAt = DateTimeOffset.Parse("2026-07-22T14:59:23Z");
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["binary_sensor.washing"] = new("binary_sensor.washing", "on", DateTimeOffset.UtcNow),
            ["automation.washing_start"] = new(
                "automation.washing_start", "on", DateTimeOffset.UtcNow, null, startedAt)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.Appliance.State);
        Assert.True(snapshot.Appliance.IsRunning);
        Assert.Equal(startedAt, snapshot.Appliance.StartedAt);
    }

    [Fact]
    public async Task StoppedApplianceReportsNoStartTime()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["binary_sensor.washing"] = new("binary_sensor.washing", "off", DateTimeOffset.UtcNow),
            ["automation.washing_start"] = new(
                "automation.washing_start", "on", DateTimeOffset.UtcNow, null, DateTimeOffset.UtcNow.AddHours(-3))
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.Appliance.State);
        Assert.False(snapshot.Appliance.IsRunning);
        Assert.Null(snapshot.Appliance.StartedAt);
    }

    [Fact]
    public async Task RunningApplianceWithoutAStartTimeStaysConnected()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["binary_sensor.washing"] = new("binary_sensor.washing", "on", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.Appliance.State);
        Assert.True(snapshot.Appliance.IsRunning);
        Assert.Null(snapshot.Appliance.StartedAt);
    }

    [Fact]
    public async Task UnknownApplianceSensorStateIsUnavailableRatherThanOff()
    {
        var service = createService(new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["binary_sensor.washing"] = new("binary_sensor.washing", "unavailable", DateTimeOffset.UtcNow)
        }));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, snapshot.Appliance.State);
        Assert.False(snapshot.Appliance.IsRunning);
    }

    private static StatusBarService createService(
        IHomeAssistantClient client,
        HomeAssistantOptions? options = null) => new(
        client,
        new StubWeatherProvider(),
        Options.Create(options ?? configuredOptions()),
        TimeProvider.System);

    private static HomeAssistantOptions configuredOptions() => new()
    {
        BaseUrl = "http://homeassistant.test:8123",
        AccessToken = "test-access-token",
        HomeBattery = new HomeAssistantHomeBatteryOptions
        {
            Enabled = true,
            DisplayName = "Home battery",
            StateOfChargeEntityId = "sensor.home_battery",
            LowAtPercent = 20
        },
        Solar = new HomeAssistantSolarOptions
        {
            Enabled = true,
            DisplayName = "Solar",
            PowerEntityId = "sensor.solar"
        },
        Appliance = new HomeAssistantApplianceOptions
        {
            Enabled = true,
            DisplayName = "Washing",
            RunningEntityId = "binary_sensor.washing",
            StartAutomationEntityId = "automation.washing_start"
        },
        DeviceBatteries =
        [
            new() { DisplayName = "Phone", EntityId = "sensor.phone", Kind = "phone", LowAtPercent = 20 },
            new() { DisplayName = "Watch", EntityId = "sensor.watch", Kind = "watch", LowAtPercent = 20 },
            new() { DisplayName = "iPad", EntityId = "sensor.ipad", Kind = "tablet", LowAtPercent = 20 }
        ]
    };

    private sealed class StubVehicleProvider : IVehicleSummaryProvider
    {
        public Task<VehicleSummary> GetAsync(CancellationToken cancellationToken) =>
            Task.FromResult(new VehicleSummary(
                IntegrationState.NotConfigured, "paused", "Audi Q4",
                null, null, null, null, null, null, false, false));
    }

    private sealed class StubWeatherProvider : IWeatherSummaryProvider
    {
        public Task<WeatherSummary> GetCurrentAsync(CancellationToken cancellationToken) =>
            Task.FromResult(new WeatherSummary(
                IntegrationState.Connected, null, true, 31, "Sunny", 33, 24, 0, "Home", []));
    }

    private sealed class StubHomeAssistantClient(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states) : IHomeAssistantClient
    {
        public int BulkReadCount { get; private set; }
        public List<string> RequestedSingleEntityIds { get; } = [];

        public Task<HomeAssistantEntityState> GetStateAsync(string entityId, CancellationToken cancellationToken)
        {
            RequestedSingleEntityIds.Add(entityId);
            return Task.FromResult(states[entityId]);
        }

        public Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
            IReadOnlyCollection<string> entityIds,
            CancellationToken cancellationToken)
        {
            BulkReadCount += 1;
            IReadOnlyDictionary<string, HomeAssistantEntityState> found = entityIds
                .Where(states.ContainsKey)
                .ToDictionary(entityId => entityId, entityId => states[entityId], StringComparer.Ordinal);
            return Task.FromResult(found);
        }

        public Task RunScriptAsync(string scriptEntityId, CancellationToken cancellationToken) =>
            Task.CompletedTask;

        public Task SetClimateAsync(string entityId, bool enabled, CancellationToken cancellationToken) =>
            Task.CompletedTask;

        public Task SetVacuumAsync(string entityId, bool enabled, CancellationToken cancellationToken) =>
            Task.CompletedTask;
    }

    private sealed class ThrowingHomeAssistantClient : IHomeAssistantClient
    {
        public Task<HomeAssistantEntityState> GetStateAsync(string entityId, CancellationToken cancellationToken) =>
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");

        public Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
            IReadOnlyCollection<string> entityIds,
            CancellationToken cancellationToken) =>
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");

        public Task RunScriptAsync(string scriptEntityId, CancellationToken cancellationToken) =>
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");

        public Task SetClimateAsync(string entityId, bool enabled, CancellationToken cancellationToken) =>
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");

        public Task SetVacuumAsync(string entityId, bool enabled, CancellationToken cancellationToken) =>
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");
    }
}
