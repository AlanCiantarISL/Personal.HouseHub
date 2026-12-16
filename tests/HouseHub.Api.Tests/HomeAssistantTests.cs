using System.Net;
using System.Net.Http.Headers;
using System.Text;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.Dashboard;
using HouseHub.Api.Features.HomeAssistant;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class HomeAssistantTests
{
    [Fact]
    public async Task ClientReadsConfiguredEntityWithBearerAuthentication()
    {
        Uri? requestedUri = null;
        AuthenticationHeaderValue? authorization = null;
        var handler = new StubHttpHandler((request, _) =>
        {
            requestedUri = request.RequestUri;
            authorization = request.Headers.Authorization;
            return Task.FromResult(jsonResponse(
                """
                {
                  "entity_id": "sensor.audi_q4_battery",
                  "state": "78",
                  "last_updated": "2026-07-22T07:15:00+00:00"
                }
                """));
        });
        var client = createClient(handler);

        var state = await client.GetStateAsync("sensor.audi_q4_battery", CancellationToken.None);

        Assert.Equal("http://homeassistant.test:8123/api/states/sensor.audi_q4_battery", requestedUri?.ToString());
        Assert.Equal("Bearer", authorization?.Scheme);
        Assert.Equal("test-access-token", authorization?.Parameter);
        Assert.Equal("78", state.State);
        Assert.Equal(DateTimeOffset.Parse("2026-07-22T07:15:00Z"), state.LastUpdatedAt);
    }

    [Fact]
    public async Task ClientRunsOnlyConfiguredScriptThroughScriptService()
    {
        string? requestBody = null;
        Uri? requestedUri = null;
        var handler = new StubHttpHandler(async (request, cancellationToken) =>
        {
            requestedUri = request.RequestUri;
            requestBody = await request.Content!.ReadAsStringAsync(cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK);
        });
        var client = createClient(handler);

        await client.RunScriptAsync("script.audi_q4_start_climate", CancellationToken.None);

        Assert.Equal("http://homeassistant.test:8123/api/services/script/turn_on", requestedUri?.ToString());
        Assert.Contains("\"entity_id\":\"script.audi_q4_start_climate\"", requestBody);
        await Assert.ThrowsAsync<HomeAssistantIntegrationException>(() =>
            client.RunScriptAsync("climate.audi_q4", CancellationToken.None));
    }

    [Fact]
    public async Task ClientUsesDomainSpecificClimateAndVacuumServices()
    {
        var requestedUris = new List<string>();
        var requestBodies = new List<string>();
        var handler = new StubHttpHandler(async (request, cancellationToken) =>
        {
            requestedUris.Add(request.RequestUri!.ToString());
            requestBodies.Add(await request.Content!.ReadAsStringAsync(cancellationToken));
            return new HttpResponseMessage(HttpStatusCode.OK);
        });
        var client = createClient(handler);

        await client.SetClimateAsync("climate.bedroom_ac", true, CancellationToken.None);
        await client.SetClimateAsync("climate.bedroom_ac", false, CancellationToken.None);
        await client.SetVacuumAsync("vacuum.cleany_robot", true, CancellationToken.None);
        await client.SetVacuumAsync("vacuum.cleany_robot", false, CancellationToken.None);

        Assert.Equal(
            [
                "http://homeassistant.test:8123/api/services/climate/turn_on",
                "http://homeassistant.test:8123/api/services/climate/turn_off",
                "http://homeassistant.test:8123/api/services/vacuum/start",
                "http://homeassistant.test:8123/api/services/vacuum/return_to_base"
            ],
            requestedUris);
        Assert.All(requestBodies, body => Assert.Contains("\"entity_id\"", body));
        await Assert.ThrowsAsync<HomeAssistantIntegrationException>(() =>
            client.SetClimateAsync("vacuum.cleany_robot", true, CancellationToken.None));
    }

    [Fact]
    public async Task ClientFailureDoesNotExposeTokenOrResponseBody()
    {
        const string secret = "test-access-token";
        var handler = new StubHttpHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.InternalServerError)
        {
            Content = new StringContent($"upstream accidentally echoed {secret}")
        }));
        var client = createClient(handler);

        var exception = await Assert.ThrowsAsync<HomeAssistantIntegrationException>(() =>
            client.GetStateAsync("sensor.audi_q4_battery", CancellationToken.None));

        Assert.DoesNotContain(secret, exception.Message);
        Assert.DoesNotContain("upstream", exception.Message);
    }

    [Fact]
    public async Task VehicleServiceMapsConfiguredHomeAssistantStates()
    {
        var updatedAt = DateTimeOffset.Parse("2026-07-22T07:15:00Z");
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.battery"] = new("sensor.battery", "77.6", updatedAt.AddMinutes(-4)),
            ["sensor.range"] = new("sensor.range", "246.4", updatedAt.AddMinutes(-3)),
            ["sensor.charging"] = new("sensor.charging", "charging", updatedAt.AddMinutes(-2)),
            ["binary_sensor.plugged_in"] = new("binary_sensor.plugged_in", "on", updatedAt.AddMinutes(-1)),
            ["sensor.climate"] = new("sensor.climate", "off", updatedAt)
        });
        var service = new HomeAssistantVehicleService(client, Options.Create(configuredOptions()));

        var summary = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, summary.State);
        Assert.Equal("Audi Q4", summary.DisplayName);
        Assert.Equal(78, summary.BatteryPercentage);
        Assert.Equal(246, summary.RangeKm);
        Assert.Equal("charging", summary.ChargingState);
        Assert.True(summary.IsPluggedIn);
        Assert.Equal("off", summary.ClimateState);
        Assert.Equal(updatedAt, summary.LastUpdatedAt);
        Assert.True(summary.CanStartClimate);
        Assert.True(summary.CanStopClimate);
    }

    [Fact]
    public async Task VehicleServiceReturnsNotConfiguredWithoutCallingHomeAssistant()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var service = new HomeAssistantVehicleService(client, Options.Create(new HomeAssistantOptions()));

        var summary = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, summary.State);
        Assert.Empty(client.RequestedEntityIds);
    }

    [Fact]
    public async Task DisabledVehicleKeepsPlaceholderWithoutCallingHomeAssistant()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var options = configuredOptions();
        options.Vehicle.Enabled = false;
        var service = new HomeAssistantVehicleService(client, Options.Create(options));

        var summary = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.NotConfigured, summary.State);
        Assert.Contains("paused", summary.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Empty(client.RequestedEntityIds);
    }

    [Fact]
    public async Task VehicleServiceReportsUnavailableWhenBatteryStateCannotBeRead()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["sensor.battery"] = new("sensor.battery", "unavailable", DateTimeOffset.UtcNow),
            ["sensor.range"] = new("sensor.range", "246", DateTimeOffset.UtcNow),
            ["sensor.charging"] = new("sensor.charging", "not_charging", DateTimeOffset.UtcNow),
            ["binary_sensor.plugged_in"] = new("binary_sensor.plugged_in", "off", DateTimeOffset.UtcNow),
            ["sensor.climate"] = new("sensor.climate", "off", DateTimeOffset.UtcNow)
        });
        var service = new HomeAssistantVehicleService(client, Options.Create(configuredOptions()));

        var summary = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Unavailable, summary.State);
        Assert.Null(summary.BatteryPercentage);
        Assert.Contains("battery level", summary.Message, StringComparison.OrdinalIgnoreCase);
        Assert.True(summary.CanStartClimate);
        Assert.True(summary.CanStopClimate);
    }

    [Fact]
    public async Task VehicleClimateUsesOnlyTheConfiguredStartAndStopScripts()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var service = new HomeAssistantVehicleService(client, Options.Create(configuredOptions()));

        await service.SetClimateAsync(true, CancellationToken.None);
        await service.SetClimateAsync(false, CancellationToken.None);

        Assert.Equal(
            ["script.audi_start_climate", "script.audi_stop_climate"],
            client.RanScriptEntityIds);
    }

    [Fact]
    public async Task QuickControlsMapLiveStateTemperatureAndVacuumBattery()
    {
        var updatedAt = DateTimeOffset.Parse("2026-07-22T21:15:00Z");
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>
        {
            ["climate.living_room_ac"] = new(
                "climate.living_room_ac",
                "off",
                updatedAt,
                TargetTemperatureC: 26,
                CurrentTemperatureC: 30.5),
            ["climate.bedroom_ac"] = new(
                "climate.bedroom_ac",
                "cool",
                updatedAt,
                TargetTemperatureC: 26,
                CurrentTemperatureC: 27.2),
            ["vacuum.cleany_robot"] = new("vacuum.cleany_robot", "docked", updatedAt),
            ["sensor.cleany_robot_battery"] = new("sensor.cleany_robot_battery", "100", updatedAt),
            ["vacuum.washy_robot"] = new("vacuum.washy_robot", "unavailable", updatedAt)
        });
        var service = new HomeAssistantQuickControlsService(client, Options.Create(configuredOptions()));

        var snapshot = await service.GetAsync(CancellationToken.None);

        Assert.Equal(IntegrationState.Connected, snapshot.State);
        Assert.Equal(5, snapshot.Controls.Count);
        var bedroom = Assert.Single(snapshot.Controls, control => control.Id == "bedroom-ac");
        Assert.True(bedroom.IsOn);
        Assert.True(bedroom.IsAvailable);
        Assert.Equal(27.2, bedroom.CurrentTemperatureC);
        Assert.Equal(26, bedroom.TargetTemperatureC);
        var cleany = Assert.Single(snapshot.Controls, control => control.Id == "cleany-robot");
        Assert.False(cleany.IsOn);
        Assert.Equal(100, cleany.BatteryPercentage);
        var washy = Assert.Single(snapshot.Controls, control => control.Id == "washy-robot");
        Assert.False(washy.IsAvailable);
        Assert.Contains("2 quick controls", snapshot.Message);
    }

    [Fact]
    public async Task QuickControlsUseOnlyConfiguredEntities()
    {
        var client = new StubHomeAssistantClient(new Dictionary<string, HomeAssistantEntityState>());
        var service = new HomeAssistantQuickControlsService(client, Options.Create(configuredOptions()));

        await service.SetAsync("living-room-ac", true, CancellationToken.None);
        await service.SetAsync("cleany-robot", false, CancellationToken.None);

        Assert.Equal([("climate.living_room_ac", true)], client.ClimateCommands);
        Assert.Equal([("vacuum.cleany_robot", false)], client.VacuumCommands);
        await Assert.ThrowsAsync<HomeAssistantQuickControlNotFoundException>(() =>
            service.SetAsync("unconfigured-device", true, CancellationToken.None));
    }

    private static HomeAssistantClient createClient(HttpMessageHandler handler) => new(
        new HttpClient(handler),
        new MemoryCache(new MemoryCacheOptions()),
        Options.Create(configuredOptions()));

    private static HomeAssistantOptions configuredOptions() => new()
    {
        BaseUrl = "http://homeassistant.test:8123",
        AccessToken = "test-access-token",
        Vehicle = new HomeAssistantVehicleOptions
        {
            Enabled = true,
            DisplayName = "Audi Q4",
            BatteryEntityId = "sensor.battery",
            RangeEntityId = "sensor.range",
            ChargingStateEntityId = "sensor.charging",
            PluggedInEntityId = "binary_sensor.plugged_in",
            ClimateStateEntityId = "sensor.climate",
            ClimateStartScriptEntityId = "script.audi_start_climate",
            ClimateStopScriptEntityId = "script.audi_stop_climate"
        },
        QuickControls = new HomeAssistantQuickControlsOptions
        {
            Climate =
            [
                new() { Id = "living-room-ac", DisplayName = "Living Room AC", EntityId = "climate.living_room_ac" },
                new() { Id = "bedroom-ac", DisplayName = "Bedroom AC", EntityId = "climate.bedroom_ac" },
                new() { Id = "jamie-ac", DisplayName = "Jamie AC", EntityId = "climate.jamie_ac" }
            ],
            Vacuums =
            [
                new()
                {
                    Id = "cleany-robot",
                    DisplayName = "Cleany Robot",
                    EntityId = "vacuum.cleany_robot",
                    BatteryEntityId = "sensor.cleany_robot_battery"
                },
                new() { Id = "washy-robot", DisplayName = "Washy Robot", EntityId = "vacuum.washy_robot" }
            ]
        }
    };

    private static HttpResponseMessage jsonResponse(string json) => new(HttpStatusCode.OK)
    {
        Content = new StringContent(json, Encoding.UTF8, "application/json")
    };

    private sealed class StubHttpHandler(
        Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken) => send(request, cancellationToken);
    }

    private sealed class StubHomeAssistantClient(
        IReadOnlyDictionary<string, HomeAssistantEntityState> states) : IHomeAssistantClient
    {
        public List<string> RequestedEntityIds { get; } = [];
        public List<string> RanScriptEntityIds { get; } = [];
        public List<(string EntityId, bool Enabled)> ClimateCommands { get; } = [];
        public List<(string EntityId, bool Enabled)> VacuumCommands { get; } = [];

        public Task<HomeAssistantEntityState> GetStateAsync(
            string entityId,
            CancellationToken cancellationToken)
        {
            RequestedEntityIds.Add(entityId);
            return Task.FromResult(states[entityId]);
        }

        public Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
            IReadOnlyCollection<string> entityIds,
            CancellationToken cancellationToken)
        {
            RequestedEntityIds.AddRange(entityIds);
            IReadOnlyDictionary<string, HomeAssistantEntityState> found = entityIds
                .Where(states.ContainsKey)
                .ToDictionary(entityId => entityId, entityId => states[entityId], StringComparer.Ordinal);
            return Task.FromResult(found);
        }

        public Task RunScriptAsync(string scriptEntityId, CancellationToken cancellationToken)
        {
            RanScriptEntityIds.Add(scriptEntityId);
            return Task.CompletedTask;
        }

        public Task SetClimateAsync(
            string entityId,
            bool enabled,
            CancellationToken cancellationToken)
        {
            ClimateCommands.Add((entityId, enabled));
            return Task.CompletedTask;
        }

        public Task SetVacuumAsync(
            string entityId,
            bool enabled,
            CancellationToken cancellationToken)
        {
            VacuumCommands.Add((entityId, enabled));
            return Task.CompletedTask;
        }
    }
}
