using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using HouseHub.Api.Configuration;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;

namespace HouseHub.Api.Features.HomeAssistant;

public sealed record HomeAssistantEntityState(
    string EntityId,
    string State,
    DateTimeOffset? LastUpdatedAt,
    string? UnitOfMeasurement = null,
    DateTimeOffset? LastTriggeredAt = null,
    string? FriendlyName = null,
    double? TargetTemperatureC = null,
    double? CurrentTemperatureC = null,
    double? BatteryPercentage = null);

public interface IHomeAssistantClient
{
    Task<HomeAssistantEntityState> GetStateAsync(string entityId, CancellationToken cancellationToken);

    /// <summary>
    /// Reads several entities using a single Home Assistant request. Entities that Home Assistant
    /// does not know about are simply absent from the result rather than raising an error.
    /// </summary>
    Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
        IReadOnlyCollection<string> entityIds,
        CancellationToken cancellationToken);

    Task RunScriptAsync(string scriptEntityId, CancellationToken cancellationToken);

    Task SetClimateAsync(string entityId, bool enabled, CancellationToken cancellationToken);

    Task SetVacuumAsync(string entityId, bool enabled, CancellationToken cancellationToken);
}

public sealed partial class HomeAssistantClient(
    HttpClient httpClient,
    IMemoryCache cache,
    IOptions<HomeAssistantOptions> options) : IHomeAssistantClient
{
    private const string AllStatesCacheKey = "home-assistant.states";
    private static readonly TimeSpan AllStatesCacheDuration = TimeSpan.FromSeconds(15);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task<HomeAssistantEntityState> GetStateAsync(
        string entityId,
        CancellationToken cancellationToken)
    {
        validateEntityId(entityId);
        var settings = getConfiguredOptions();
        using var request = createRequest(
            HttpMethod.Get,
            settings,
            $"api/states/{Uri.EscapeDataString(entityId)}");

        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw response.StatusCode == System.Net.HttpStatusCode.NotFound
                ? new HomeAssistantIntegrationException("A configured Home Assistant entity could not be found.")
                : new HomeAssistantIntegrationException("Home Assistant could not provide the requested vehicle state.");
        }

        HomeAssistantStateResponse? state;
        try
        {
            state = await response.Content.ReadFromJsonAsync<HomeAssistantStateResponse>(
                JsonOptions,
                cancellationToken);
        }
        catch (JsonException)
        {
            throw new HomeAssistantIntegrationException("Home Assistant returned an unreadable vehicle state.");
        }

        if (state is null || string.IsNullOrWhiteSpace(state.EntityId))
        {
            throw new HomeAssistantIntegrationException("Home Assistant returned an empty vehicle state.");
        }

        return new HomeAssistantEntityState(
            state.EntityId,
            state.State,
            state.LastUpdatedAt,
            state.Attributes?.UnitOfMeasurement,
            state.Attributes?.LastTriggeredAt,
            state.Attributes?.FriendlyName,
            state.Attributes?.Temperature,
            state.Attributes?.CurrentTemperature,
            state.Attributes?.BatteryLevel);
    }

    public async Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> GetStatesAsync(
        IReadOnlyCollection<string> entityIds,
        CancellationToken cancellationToken)
    {
        var wanted = entityIds
            .Where(entityId => !string.IsNullOrWhiteSpace(entityId))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        if (wanted.Length == 0)
        {
            return new Dictionary<string, HomeAssistantEntityState>(StringComparer.Ordinal);
        }

        foreach (var entityId in wanted)
        {
            validateEntityId(entityId);
        }

        var all = await getAllStatesAsync(cancellationToken);
        return wanted
            .Where(all.ContainsKey)
            .ToDictionary(entityId => entityId, entityId => all[entityId], StringComparer.Ordinal);
    }

    /// <summary>
    /// Home Assistant returns every entity from one endpoint, so a single request serves the whole
    /// dashboard. The short cache stops a page refresh fanning out into repeated identical reads.
    /// </summary>
    private async Task<IReadOnlyDictionary<string, HomeAssistantEntityState>> getAllStatesAsync(
        CancellationToken cancellationToken)
    {
        if (cache.TryGetValue(AllStatesCacheKey, out IReadOnlyDictionary<string, HomeAssistantEntityState>? cached)
            && cached is not null)
        {
            return cached;
        }

        var settings = getConfiguredOptions();
        using var request = createRequest(HttpMethod.Get, settings, "api/states");
        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantIntegrationException("Home Assistant could not provide its entity states.");
        }

        HomeAssistantStateResponse[]? states;
        try
        {
            states = await response.Content.ReadFromJsonAsync<HomeAssistantStateResponse[]>(
                JsonOptions,
                cancellationToken);
        }
        catch (JsonException)
        {
            throw new HomeAssistantIntegrationException("Home Assistant returned unreadable entity states.");
        }

        var mapped = (states ?? [])
            .Where(state => !string.IsNullOrWhiteSpace(state.EntityId))
            .GroupBy(state => state.EntityId, StringComparer.Ordinal)
            .ToDictionary(
                group => group.Key,
                group => new HomeAssistantEntityState(
                    group.First().EntityId,
                    group.First().State,
                    group.First().LastUpdatedAt,
                    group.First().Attributes?.UnitOfMeasurement,
                    group.First().Attributes?.LastTriggeredAt,
                    group.First().Attributes?.FriendlyName,
                    group.First().Attributes?.Temperature,
                    group.First().Attributes?.CurrentTemperature,
                    group.First().Attributes?.BatteryLevel),
                StringComparer.Ordinal);

        cache.Set(AllStatesCacheKey, (IReadOnlyDictionary<string, HomeAssistantEntityState>)mapped, AllStatesCacheDuration);
        return mapped;
    }

    public async Task RunScriptAsync(string scriptEntityId, CancellationToken cancellationToken)
    {
        validateScriptEntityId(scriptEntityId);
        var settings = getConfiguredOptions();
        using var request = createRequest(
            HttpMethod.Post,
            settings,
            "api/services/script/turn_on");
        request.Content = JsonContent.Create(new { entity_id = scriptEntityId });

        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantIntegrationException("Home Assistant could not run the configured vehicle command.");
        }
    }

    public Task SetClimateAsync(
        string entityId,
        bool enabled,
        CancellationToken cancellationToken) => callServiceAsync(
            "climate",
            enabled ? "turn_on" : "turn_off",
            entityId,
            cancellationToken);

    public Task SetVacuumAsync(
        string entityId,
        bool enabled,
        CancellationToken cancellationToken) => callServiceAsync(
            "vacuum",
            enabled ? "start" : "return_to_base",
            entityId,
            cancellationToken);

    private async Task callServiceAsync(
        string domain,
        string service,
        string entityId,
        CancellationToken cancellationToken)
    {
        validateEntityId(entityId);
        if (!entityId.StartsWith($"{domain}.", StringComparison.Ordinal))
        {
            throw new HomeAssistantIntegrationException(
                $"The configured {domain} control does not match its Home Assistant domain.");
        }

        var settings = getConfiguredOptions();
        using var request = createRequest(
            HttpMethod.Post,
            settings,
            $"api/services/{domain}/{service}");
        request.Content = JsonContent.Create(new { entity_id = entityId });

        using var response = await sendAsync(request, cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new HomeAssistantIntegrationException(
                "Home Assistant could not complete the requested household control.");
        }

        cache.Remove(AllStatesCacheKey);
    }

    private async Task<HttpResponseMessage> sendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken)
    {
        try
        {
            return await httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new HomeAssistantIntegrationException("Home Assistant did not respond in time.");
        }
        catch (HttpRequestException)
        {
            throw new HomeAssistantIntegrationException("House Hub could not reach Home Assistant.");
        }
    }

    private HomeAssistantOptions getConfiguredOptions()
    {
        var settings = options.Value;
        if (!settings.IsConfigured)
        {
            throw new HomeAssistantNotConfiguredException();
        }

        return settings;
    }

    private static HttpRequestMessage createRequest(
        HttpMethod method,
        HomeAssistantOptions settings,
        string relativePath)
    {
        var baseUri = new Uri($"{settings.BaseUrl.TrimEnd('/')}/", UriKind.Absolute);
        var request = new HttpRequestMessage(method, new Uri(baseUri, relativePath));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.AccessToken);
        return request;
    }

    private static void validateEntityId(string entityId)
    {
        if (string.IsNullOrWhiteSpace(entityId) || !EntityIdPattern().IsMatch(entityId))
        {
            throw new HomeAssistantIntegrationException("A configured Home Assistant entity ID is invalid.");
        }
    }

    private static void validateScriptEntityId(string entityId)
    {
        validateEntityId(entityId);
        if (!entityId.StartsWith("script.", StringComparison.Ordinal))
        {
            throw new HomeAssistantIntegrationException("The configured vehicle command must be a Home Assistant script.");
        }
    }

    [GeneratedRegex("^[a-z0-9_]+\\.[a-z0-9_]+$", RegexOptions.CultureInvariant)]
    private static partial Regex EntityIdPattern();

    private sealed class HomeAssistantStateResponse
    {
        [JsonPropertyName("entity_id")]
        public string EntityId { get; init; } = string.Empty;

        public string State { get; init; } = string.Empty;

        [JsonPropertyName("last_updated")]
        public DateTimeOffset? LastUpdatedAt { get; init; }

        public HomeAssistantStateAttributes? Attributes { get; init; }
    }

    /// <summary>
    /// Only the attributes House Hub displays are read. Home Assistant attributes can carry
    /// unrelated household detail, so the rest is deliberately not deserialised.
    /// </summary>
    private sealed class HomeAssistantStateAttributes
    {
        [JsonPropertyName("unit_of_measurement")]
        public string? UnitOfMeasurement { get; init; }

        /// <summary>Automation entities report when they last ran.</summary>
        [JsonPropertyName("last_triggered")]
        public DateTimeOffset? LastTriggeredAt { get; init; }

        [JsonPropertyName("friendly_name")]
        public string? FriendlyName { get; init; }

        public double? Temperature { get; init; }

        [JsonPropertyName("current_temperature")]
        public double? CurrentTemperature { get; init; }

        [JsonPropertyName("battery_level")]
        public double? BatteryLevel { get; init; }
    }
}

public class HomeAssistantIntegrationException(string message) : Exception(message);

public sealed class HomeAssistantNotConfiguredException()
    : HomeAssistantIntegrationException("Home Assistant is not configured.");
